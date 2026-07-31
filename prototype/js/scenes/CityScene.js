// ===== CityScene — ночной цикл, город =====
// Мир 3x3 экрана, программерская графика.
// Содержит: фон + сетку, тёмные переулки, башню (точка возврата),
// и подготовленные группы для игрока, NPC и стражи (наполняются другими задачами).

import { GAME_CONFIG } from '../config.js';
import { gameState } from '../gameState.js';
import { Wizard } from '../entities/Wizard.js';
import { spawnCitizens } from '../entities/Citizen.js';
import { spawnIngredients } from '../entities/Ingredient.js';
import { CaptureSystem } from '../systems/CaptureSystem.js';
import { HUDController } from '../systems/HUDController.js';
import { AlarmManager } from '../systems/AlarmManager.js';
import { SpellSystem } from '../systems/SpellSystem.js';
import { tutorial } from '../systems/TutorialSystem.js';
import { CITY_01 } from '../levels/city_01.js';

export class CityScene extends Phaser.Scene {
  constructor() {
    super('CityScene');
  }

  create() {
    // Сбрасываем флаг защиты от повторного _returnToTower при каждом входе в сцену.
    // Без этого второй заход в город после башни не сможет завершить ночь.
    this._returning = false;

    const editorMap = this.cache.json.get('city-map4');
    this.level = editorMap ? this._levelFromEditorMap(editorMap) : CITY_01;
    const W = this.level.width || GAME_CONFIG.worldWidth;
    const H = this.level.height || GAME_CONFIG.worldHeight;

    // Границы мира
    this.physics.world.setBounds(0, 0, W, H);
    this.cameras.main.setBounds(0, 0, W, H);
    this.cameras.main.setBackgroundColor(this.level.backgroundColor || GAME_CONFIG.colors.bgCity);

    // ----- Фон + сетка -----
    this._drawBackground(W, H);
    this._drawGroundObjects();

    // ----- Тёмные переулки -----
    // Список зон, где конусы зрения NPC отключены и стража не патрулирует.
    // Доступен другим системам через this.alleys.
    this.alleys = this.level.alleys || [];
    this._drawAlleys();

    // Общая группа препятствий нужна до отрисовки специальных зданий:
    // башня и собор также добавляют в неё свои контуры основания.
    this.buildings = this.physics.add.staticGroup();
    this._visionObstacles = [];

    // ----- Башня (точка старта/возврата) -----
    this.towerPosition = {
      x: this.level.tower.x,
      y: this.level.tower.y,
    };
    this._drawTower();

    // ----- Собор (база священников) -----
    this.cathedralPosition = {
      x: this.level.cathedral.x,
      y: this.level.cathedral.y,
      radius: this.level.cathedral.radius,
    };
    this._drawCathedral();

    // ----- Здания-препятствия -----
    this._drawBuildings();
    this._drawMapDecor();

    // ----- Группы для будущих сущностей -----
    // Эти контейнеры наполняются задачами #3–#6.
    this.entities = {
      wizard: null,
      citizens: this.add.group(),
      guards: this.add.group(),
      ingredients: this.add.group(),
    };

    // ----- Игрок (волшебник) -----
    // Появляется у башни. Другие системы читают this.entities.wizard.
    this.entities.wizard = new Wizard(this, this.towerPosition.x, this.towerPosition.y);

    // ----- Жительницы (NPC-цели) -----
    // Расселяем по городу, избегая зоны вокруг башни и переулков.
    spawnCitizens(this, this.level.spawns?.citizens || GAME_CONFIG.night.citizenCount);

    // ----- Стража через AlarmManager -----
    // Раньше тут был хардкод трёх патрулей. Теперь состав и количество
    // (Guard/Priest/Mage) выбираются по текущему уровню тревоги, который
    // зависит от gameState.totalCaptured (baseLevelByTotal в config.alarm).
    // AlarmManager в конструкторе сам выставит уровень и заспавнит врагов.
    this.alarmManager = new AlarmManager(this);

    // ----- Система каста заклинания «поимка» -----
    // Сама вешает клавиатурные хендлеры (Space / E / ESC) и рисует прогресс-бар.
    this.captureSystem = new CaptureSystem(this);

    // ----- Ингредиенты (Этап 3) -----
    // Раскидываем по миру; подбираются автоматически в update по дистанции.
    spawnIngredients(this, this.level.spawns?.ingredients || GAME_CONFIG.night.ingredientCount);
    this._syncWorldDepths();

    // ----- Коллизии со зданиями -----
    // Игрок и все NPC arcade-collider'ятся о статичные стены зданий.
    // Граница мира уже включена. NPC и стража — обоим коллайдер.
    if (this.buildings) {
      this.physics.add.collider(this.entities.wizard, this.buildings);
      this.physics.add.collider(this.entities.citizens, this.buildings, (citizen) => {
        if (citizen && typeof citizen.handleObstacleCollision === 'function') {
          citizen.handleObstacleCollision();
        }
      });
      this.physics.add.collider(this.entities.guards, this.buildings);
    }

    // ----- Глобальный флаг "идёт ли каст волшебника" -----
    // CaptureSystem эмитит cast-started/cast-ended; флаг читают мужчины/дети
    // (свидетели), чтобы не подписываться индивидуально и не плодить утечки.
    this._wizardIsCasting = false;
    this.events.on('cast-started', () => { this._wizardIsCasting = true; });
    this.events.on('cast-ended',   () => { this._wizardIsCasting = false; });

    // ----- Время старта ночи (читается HUDController для таймера) -----
    this.nightStartedAt = this.time.now;

    // ----- HUD-оверлей (DOM поверх canvas) -----
    this.hud = new HUDController(this);

    // ----- Система рантайм-эффектов городских заклинаний -----
    // Слушает 'city-spell-activated', автоматически применяет biggerBag
    // на эту ночь (если есть заряд), реализует invisibility/forget/phantom.
    this.spellSystem = new SpellSystem(this);

    // ----- Туториал — подписываем после инициализации всех систем -----
    tutorial.onCityEntered(this);

    // ----- Подписка на событие поимки волшебника -----
    this.events.on('wizard-caught', (data) => { this._handleWizardCaught(data); });

    // ----- Подписки на события HUD -----
    this._isDawnPhase = false;
    this.events.on('night-dawn', () => {
      // Этап 4: GDD §4.9 — после рассвета 2 минуты «обескровливания»:
      // колдовать (поимка/Q) запрещено, но можно вернуться в башню.
      this._isDawnPhase = true;
      console.log('[CityScene] Рассвет — каст заблокирован, времени до возврата:',
        GAME_CONFIG.night.dawnGraceMs / 1000, 'с');
      this._showDawnBanner();
    });
    this.events.on('force-return-to-tower', () => {
      this._returnToTower('dawn-timeout');
    });

    // ----- Клавиша R — экстренный возврат в башню -----
    // (R-key больше не используется — возврат через касание башни.)
    // Trigger-зона возврата: радиус ~80px вокруг this.towerPosition.
    // Когда волшебник в зоне 1.5 секунды — ночь завершается.
    // Чтобы триггер не срабатывал ПРИ СПАВНЕ (игрок появляется у башни),
    // активируем зону только после того, как игрок хотя бы раз вышел.
    this._towerReturnRadius = this.level.tower.returnRadius || 80;
    this._towerReturnTimerMs = this.level.tower.returnTimeMs || 1500;
    this._inTowerZoneSince = 0;
    this._hasLeftTowerZone = false;
    this._returnHintText = null;

    // ----- Клавиша Q — активировать экипированное городское заклинание -----
    // Пока (задача #21) — только списываем заряд и эмитим событие.
    // Сам эффект подключит SpellSystem (задача #22). HUD-индикатор тоже там.
    this._keySpell = this.input.keyboard.addKey(Phaser.Input.Keyboard.KeyCodes.Q);
    this._keySpell.on('down', () => {
      // Этап 4: после рассвета колдовать нельзя.
      if (this._isDawnPhase) {
        this.events.emit('dawn-block');
        return;
      }
      if (!gameState.equippedCity) {
        console.log('[CityScene] Q: нет экипированного заклинания');
        return;
      }
      const spellId = gameState.equippedCity;
      const consumed = gameState.consumeEquippedCharge();
      if (!consumed) {
        console.log('[CityScene] Q: не удалось списать заряд', spellId);
        return;
      }
      console.log('[CityScene] Q: активация городского заклинания', spellId);
      this.events.emit('city-spell-activated', { spellId: consumed });
    });

    // ----- Очистка HUD при выключении сцены -----
    this.events.once('shutdown', () => {
      if (this.hud) {
        this.hud.destroy();
        this.hud = null;
      }
    });

    // ----- Камера следует за волшебником -----
    this.cameras.main.startFollow(this.entities.wizard, true, 0.1, 0.1);

    // ----- DEBUG-надпись о готовности этой задачи -----
    this._drawDebugInfo();
  }

  update(time, delta) {
    this._updateAlleyFog(delta);

    if (this.entities.wizard) {
      this.entities.wizard.update(delta);
    }

    // ----- Апдейт жительниц (AI блуждания) -----
    const citizens = this.entities.citizens.getChildren();
    for (let i = 0; i < citizens.length; i++) {
      citizens[i].update(time, delta);
    }

    // ----- Апдейт стражи (FSM + конусы зрения) -----
    const guards = this.entities.guards.getChildren();
    for (let i = 0; i < guards.length; i++) {
      guards[i].update(time, delta);
    }
    this._syncWorldDepths();

    // ----- Тик AlarmManager (события основная работа, тут — место под будущие тики) -----
    if (this.alarmManager) {
      this.alarmManager.update(time, delta);
    }

    // ----- Апдейт системы каста (после стражи, чтобы видеть актуальное зрение) -----
    if (this.captureSystem) {
      this.captureSystem.update(time, delta);
    }

    // ----- Trigger-зона возврата в башню -----
    // Игрок входит в радиус башни → начинается отсчёт _towerReturnTimerMs.
    // Если выходит — таймер сбрасывается. По истечении — возврат в TowerScene.
    if (this.entities.wizard && this.towerPosition && !this._returning) {
      const dx = this.entities.wizard.x - this.towerPosition.x;
      const dy = this.entities.wizard.y - this.towerPosition.y;
      const distSq = dx * dx + dy * dy;
      const rSqr = this._towerReturnRadius * this._towerReturnRadius;
      const inZone = distSq <= rSqr;

      // Пока игрок НЕ покинул зону хотя бы раз — триггер игнорируется.
      // Это предотвращает мгновенный «откат» в башню при спавне.
      if (!this._hasLeftTowerZone) {
        if (!inZone) this._hasLeftTowerZone = true;
      } else if (inZone) {
        if (!this._inTowerZoneSince) {
          this._inTowerZoneSince = time;
          this._showReturnHint();
        }
        const elapsed = time - this._inTowerZoneSince;
        if (this._returnHintText) {
          const remaining = Math.max(0, Math.ceil((this._towerReturnTimerMs - elapsed) / 1000));
          this._returnHintText.setText(`Возвращаюсь в башню... ${remaining}`);
        }
        if (elapsed >= this._towerReturnTimerMs) {
          this._returnToTower('manual');
        }
      } else if (this._inTowerZoneSince) {
        this._inTowerZoneSince = 0;
        this._hideReturnHint();
      }
    }

    // ----- Автоподбор ингредиентов -----
    // Простая дистанционная проверка: если волшебник в радиусе
    // GAME_CONFIG.ingredientPickup.autoPickupRadius — pickup().
    // Подбор разрешён даже во время каста (волшебник стоит на месте).
    if (this.entities.wizard && this.entities.ingredients) {
      const wx = this.entities.wizard.x;
      const wy = this.entities.wizard.y;
      const wizardBounds = typeof this.entities.wizard.getInteractionBounds === 'function'
        ? this.entities.wizard.getInteractionBounds(8)
        : null;
      const r = GAME_CONFIG.ingredientPickup.autoPickupRadius;
      const rSq = r * r;
      const list = this.entities.ingredients.getChildren();
      for (let i = 0; i < list.length; i++) {
        const ing = list[i];
        if (!ing || ing.pickedUp) continue;
        const dx = ing.x - wx;
        const dy = ing.y - wy;
        const touchesSprite = wizardBounds
          && Phaser.Geom.Rectangle.Contains(wizardBounds, ing.x, ing.y);
        if (touchesSprite || dx * dx + dy * dy <= rSq) {
          ing.pickup();
        }
      }
    }
  }

  // ===== Обработка поимки волшебника стражем =====
  _handleWizardCaught(data) {
    // Помечаем флаг ночи и показываем реакцию на удар перед переходом.
    gameState.currentNight.wasCaught = true;
    console.log('[CityScene] Wizard caught by guard, ending night.', data);
    const wizard = this.entities.wizard;
    if (wizard && typeof wizard.playHurt === 'function') {
      wizard.playHurt(() => this._returnToTower('caught'));
    } else {
      this._returnToTower('caught');
    }
  }

  // ===== Возврат в башню (единая точка выхода из ночи) =====
  // reason: 'manual' | 'dawn-timeout' | 'caught'
  _returnToTower(reason) {
    if (this._returning) return;
    this._returning = true;

    gameState.currentNight.endReason = reason;
    console.log('[CityScene] Возврат в башню, причина:', reason);
    this.scene.start('TowerScene');
  }

  // ===== Баннер «Рассвет» — большая надпись посередине экрана =====
  _showDawnBanner() {
    const cam = this.cameras.main;
    const centerX = cam.scrollX + cam.width / 2;
    const centerY = cam.scrollY + cam.height / 2 - 100;
    const banner = this.add.text(centerX, centerY,
      '☀ РАССВЕТ ☀\nКолдовать невозможно — возвращайся в башню', {
      fontFamily: 'Cinzel, Segoe UI, serif',
      fontSize: '28px',
      color: '#fbbf24',
      align: 'center',
      backgroundColor: 'rgba(11, 8, 20, 0.85)',
      padding: { x: 24, y: 18 },
    }).setOrigin(0.5).setDepth(50).setScrollFactor(0);

    // Удерживаем 4 сек и плавно гасим
    this.tweens.add({
      targets: banner,
      alpha: 0,
      delay: 4000,
      duration: 1500,
      onComplete: () => banner.destroy(),
    });
  }

  // ===== Подсказка «Возвращаюсь в башню» (рисуется в мире над башней) =====
  _showReturnHint() {
    if (this._returnHintText) return;
    const y = this.towerPosition.y - GAME_CONFIG.sizes.towerRadius - 28;
    this._returnHintText = this.add.text(this.towerPosition.x, y, '', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '16px',
      color: '#fbbf24',
      fontStyle: 'bold',
      backgroundColor: 'rgba(11, 8, 20, 0.85)',
      padding: { x: 10, y: 4 },
    }).setOrigin(0.5).setDepth(20);
  }
  _hideReturnHint() {
    if (this._returnHintText) {
      this._returnHintText.destroy();
      this._returnHintText = null;
    }
  }

  // ===== Вспомогательные методы =====

  _levelFromEditorMap(map) {
    const objects = Array.isArray(map?.objects) ? map.objects : [];
    const zones = Array.isArray(map?.zones) ? map.zones : [];
    const towerObject = objects.find((object) => object.asset === 'wizard-tower-v3');
    const cathedralObject = objects.find((object) => object.asset === 'cathedral');
    if (!towerObject || !cathedralObject) return CITY_01;

    const towerBounds = this._editorObjectBounds(towerObject);
    const cathedralBounds = this._editorObjectBounds(cathedralObject);
    const width = Number(map.world?.width) || GAME_CONFIG.worldWidth;
    const height = Number(map.world?.height) || GAME_CONFIG.worldHeight;
    const clampPoint = (x, y) => ({
      x: Phaser.Math.Clamp(x, 80, width - 80),
      y: Phaser.Math.Clamp(y, 80, height - 80),
    });
    const cx = cathedralBounds.centerX;
    const cy = cathedralBounds.centerY;

    return {
      id: 'city_04',
      title: 'Город — карта 4',
      width,
      height,
      backgroundColor: GAME_CONFIG.colors.bgCity,
      debugGrid: { enabled: false },
      paving: {
        asset: map.paving?.asset || 'cobblestone',
        scale: Phaser.Math.Clamp(Number(map.paving?.scale) || 1, .25, 2),
      },
      zones,
      alleys: zones.filter((zone) => zone.type === 'alley'),
      tower: {
        ...towerObject,
        asset: towerObject.asset,
        x: towerBounds.entranceX,
        y: towerBounds.entranceY,
        imageX: towerBounds.centerX,
        imageY: towerBounds.centerY,
        radius: GAME_CONFIG.sizes.towerRadius,
        returnRadius: 130,
        returnTimeMs: 1500,
      },
      cathedral: {
        ...cathedralObject,
        asset: cathedralObject.asset,
        x: cathedralBounds.centerX,
        y: cathedralBounds.centerY,
        radius: 480,
        color: 0xc7b8e0,
        outlineColor: 0xfafafa,
      },
      buildings: objects.filter((object) => /^building-\d+-1$/.test(object.asset)),
      groundObjects: objects.filter((object) => /^(?:road|land)-\d+$/.test(object.asset)),
      decor: objects.filter((object) => object.asset.startsWith('decor-')),
      guardCount: 10,
      nobleGuardCount: 7,
      spawns: {
        citizens: GAME_CONFIG.night.citizenCount,
        nobleCitizens: 4,
        ingredients: GAME_CONFIG.night.ingredientCount,
      },
      patrolZones: [
        { id: 'north_west', x: 120, y: 120, w: width / 2 - 180, h: height / 2 - 180 },
        { id: 'north_east', x: width / 2 + 60, y: 120, w: width / 2 - 180, h: height / 2 - 180 },
        { id: 'south_west', x: 120, y: height / 2 + 60, w: width / 2 - 180, h: height / 2 - 180 },
        { id: 'south_east', x: width / 2 + 60, y: height / 2 + 60, w: width / 2 - 180, h: height / 2 - 180 },
      ],
      patrolRoutes: [
        [clampPoint(120, height * .24), clampPoint(width - 120, height * .24)],
        [clampPoint(120, height * .52), clampPoint(width - 120, height * .52)],
        [clampPoint(120, height * .82), clampPoint(width - 120, height * .82)],
        [clampPoint(width * .25, 120), clampPoint(width * .25, height - 120)],
        [clampPoint(width * .72, 120), clampPoint(width * .72, height - 120)],
      ],
      cathedralPatrolRoutes: [
        [
          clampPoint(cx - 380, cy - 300),
          clampPoint(cx + 380, cy - 300),
          clampPoint(cx + 380, cy + 300),
          clampPoint(cx - 380, cy + 300),
        ],
        [
          clampPoint(cx - 300, cy + 360),
          clampPoint(cx, cy + 460),
          clampPoint(cx + 300, cy + 360),
        ],
      ],
    };
  }

  _editorObjectBounds(object) {
    const frame = this.textures.getFrame(object.asset);
    const nativeW = frame?.realWidth || frame?.width || 128;
    const nativeH = frame?.realHeight || frame?.height || 128;
    const scale = Number(object.scale) || 1;
    const radians = (Number(object.angle) || 0) * Math.PI / 180;
    const baseW = nativeW * scale;
    const baseH = nativeH * scale;
    const width = Math.abs(Math.cos(radians)) * baseW + Math.abs(Math.sin(radians)) * baseH;
    const height = Math.abs(Math.sin(radians)) * baseW + Math.abs(Math.cos(radians)) * baseH;
    const anchor = this._transformBuildingPoint(
      .5,
      Number.isFinite(Number(object.depthAnchorY)) ? Number(object.depthAnchorY) : .85,
      baseW,
      baseH,
      radians,
      !!object.flipX,
      !!object.flipY,
    );
    const entrance = this._transformBuildingPoint(
      .5, .98, baseW, baseH, radians, !!object.flipX, !!object.flipY,
    );
    return {
      width,
      height,
      centerX: Number(object.x) + width / 2,
      centerY: Number(object.y) + height / 2,
      anchorX: Number(object.x) + anchor.x,
      anchorY: Number(object.y) + anchor.y,
      entranceX: Number(object.x) + entrance.x,
      entranceY: Number(object.y) + entrance.y,
    };
  }

  _drawBackground(W, H) {
    // Нарисованный бесшовный WebP-тайл покрывает всю карту. TileSprite здесь
    // только повторяет готовую графику и не рисует поверхность кодом.
    this.add.tileSprite(0, 0, W, H, 'city-cobblestone')
      .setOrigin(0)
      .setTileScale(this.level?.paving?.scale || 1)
      .setDepth(-10);

    const debugGrid = this.level?.debugGrid || {};
    if (debugGrid.enabled === false) return;

    // Тёмный сплошной фон уже задан backgroundColor.
    // Поверх рисуем тонкую сетку для ориентации.
    const g = this.add.graphics();
    g.lineStyle(1, GAME_CONFIG.colors.grid, 0.6);
    const cell = debugGrid.cellSize || 80;
    for (let x = 0; x <= W; x += cell) {
      g.lineBetween(x, 0, x, H);
    }
    for (let y = 0; y <= H; y += cell) {
      g.lineBetween(0, y, W, y);
    }
    g.setDepth(-10);

    if (debugGrid.screenLines === false) return;

    // Жирные линии по границам экранов 1280x720, чтобы видеть «3х3»
    const g2 = this.add.graphics();
    g2.lineStyle(2, 0x3a2f55, 0.9);
    for (let x = GAME_CONFIG.viewWidth; x < W; x += GAME_CONFIG.viewWidth) {
      g2.lineBetween(x, 0, x, H);
    }
    for (let y = GAME_CONFIG.viewHeight; y < H; y += GAME_CONFIG.viewHeight) {
      g2.lineBetween(0, y, W, y);
    }
    g2.setDepth(-9);
  }

  _drawGroundObjects() {
    const cfg = this.level?.groundObjects || [];
    for (let index = 0; index < cfg.length; index++) {
      const item = cfg[index];
      const image = this.add.image(0, 0, item.asset);
      const scale = Number(item.scale) || 1;
      const radians = (Number(item.angle) || 0) * Math.PI / 180;
      const baseW = image.width * scale;
      const baseH = image.height * scale;
      const finalW = Math.abs(Math.cos(radians)) * baseW + Math.abs(Math.sin(radians)) * baseH;
      const finalH = Math.abs(Math.sin(radians)) * baseW + Math.abs(Math.cos(radians)) * baseH;
      image
        .setScale(scale)
        .setPosition(item.x + finalW / 2, item.y + finalH / 2)
        .setRotation(radians)
        .setFlip(!!item.flipX, !!item.flipY)
        .setDepth(-8 + index * .000001);
    }
  }

  _drawAlleys() {
    this._alleyMasks = [];
    this._alleyFogLayers = [];
    for (const a of this.alleys) {
      const points = Array.isArray(a.points) && a.points.length >= 3
        ? a.points
        : [
          { x: a.x, y: a.y },
          { x: a.x + a.w, y: a.y },
          { x: a.x + a.w, y: a.y + a.h },
          { x: a.x, y: a.y + a.h },
        ];
      const minX = Math.min(...points.map((point) => point.x));
      const maxX = Math.max(...points.map((point) => point.x));
      const minY = Math.min(...points.map((point) => point.y));
      const maxY = Math.max(...points.map((point) => point.y));

      const feather = 100;
      const maskInfo = this._createFeatheredAlleyMask(
        points,
        String(a.id || `alley-${this._alleyMasks.length}`),
        feather,
      );
      const left = minX - feather;
      const top = minY - feather;
      const width = maxX - minX + feather * 2;
      const height = maxY - minY + feather * 2;
      const hash = [...String(a.id || 'alley')]
        .reduce((value, char) => (value * 31 + char.charCodeAt(0)) >>> 0, 2166136261);
      const baseAlpha = Phaser.Math.Clamp(
        (Number(a.alpha) || .78) * 1.15,
        0,
        1,
      );

      const first = this.add.tileSprite(
        left, top, width, height, 'city-alley-fog',
      )
        .setOrigin(0)
        .setTileScale(1)
        .setTilePosition(hash % 1024, (hash >>> 8) % 1024)
        .setTint(0xdce6ef)
        .setAlpha(baseAlpha)
        .setDepth(4)
        .setMask(maskInfo.mask);

      // Второй слой начинается со смещения и увеличен на 25%.
      const second = this.add.tileSprite(
        left, top, width, height, 'city-alley-fog',
      )
        .setOrigin(0)
        .setTileScale(1.25)
        .setTilePosition((hash % 1024) + 397, ((hash >>> 8) % 1024) + 263)
        .setTint(0xa9bacb)
        .setAlpha(baseAlpha * .64)
        .setDepth(4.01)
        .setMask(maskInfo.mask);

      // Третий слой уменьшен на 90% и отражён по горизонтали.
      const third = this.add.tileSprite(
        left, top, width, height, 'city-alley-fog',
      )
        .setOrigin(0)
        .setTileScale(.1)
        .setTilePosition((hash % 1024) + 719, ((hash >>> 8) % 1024) + 541)
        .setFlipX(true)
        .setTint(0xc5d2df)
        .setAlpha(baseAlpha * .42)
        .setDepth(4.02)
        .setMask(maskInfo.mask);

      // Все три направления различаются и не противоположны друг другу.
      // Скорости указаны в пикселях текстуры за миллисекунду.
      this._alleyFogLayers.push(
        { sprite: first, velocityX: .004, velocityY: .0013 },
        { sprite: second, velocityX: -.0012, velocityY: .0031 },
        { sprite: third, velocityX: .0021, velocityY: -.0034 },
      );
      this._alleyMasks.push(maskInfo);
    }
  }

  _createFeatheredAlleyMask(points, id, feather) {
    const minX = Math.min(...points.map((point) => point.x));
    const maxX = Math.max(...points.map((point) => point.x));
    const minY = Math.min(...points.map((point) => point.y));
    const maxY = Math.max(...points.map((point) => point.y));
    // Маске не нужна полноразмерная детализация: четверть разрешения
    // значительно ускоряет загрузку больших зон, а плавность сохраняется.
    const maskResolution = .25;
    const width = Math.max(
      1,
      Math.ceil((maxX - minX + feather * 2) * maskResolution),
    );
    const height = Math.max(
      1,
      Math.ceil((maxY - minY + feather * 2) * maskResolution),
    );
    const safeId = id.replace(/[^a-z0-9_-]/gi, '-');
    const textureKey = `alley-soft-mask-${safeId}`;
    if (this.textures.exists(textureKey)) this.textures.remove(textureKey);

    const texture = this.textures.createCanvas(textureKey, width, height);
    const context = texture.getContext();
    context.clearRect(0, 0, width, height);
    const localPoints = points.map((point) => ({
      x: (point.x - minX + feather) * maskResolution,
      y: (point.y - minY + feather) * maskResolution,
    }));
    const pixels = context.createImageData(width, height);
    const transition = Math.max(1, feather * maskResolution * 2);

    // Рассчитываем альфа-маску напрямую: по 100 px растушёвки с каждой
    // стороны границы, как у blur(100px). Работает одинаково для
    // прямоугольных и произвольных многоугольных зон.
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        let inside = false;
        let closestSquared = Number.POSITIVE_INFINITY;

        for (let i = 0, j = localPoints.length - 1; i < localPoints.length; j = i, i += 1) {
          const a = localPoints[j];
          const b = localPoints[i];
          if (((a.y > y) !== (b.y > y))
            && (x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x)) {
            inside = !inside;
          }

          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const lengthSquared = dx * dx + dy * dy;
          const t = lengthSquared > 0
            ? Phaser.Math.Clamp(((x - a.x) * dx + (y - a.y) * dy) / lengthSquared, 0, 1)
            : 0;
          const offsetX = x - (a.x + t * dx);
          const offsetY = y - (a.y + t * dy);
          closestSquared = Math.min(
            closestSquared,
            offsetX * offsetX + offsetY * offsetY,
          );
        }

        const distance = Math.sqrt(closestSquared);
        const opacity = Phaser.Math.Clamp(
          .5 + (inside ? distance : -distance) / transition,
          0,
          1,
        );
        const offset = (y * width + x) * 4;
        pixels.data[offset] = 255;
        pixels.data[offset + 1] = 255;
        pixels.data[offset + 2] = 255;
        pixels.data[offset + 3] = Math.round(opacity * 255);
      }
    }
    context.putImageData(pixels, 0, 0);
    texture.refresh();

    const maskImage = this.add.image(
      minX - feather,
      minY - feather,
      textureKey,
    )
      .setOrigin(0)
      .setScale(1 / maskResolution)
      // BitmapMask должен быть доступен WebGL-рендереру. Если скрыть источник
      // через visible=false, в некоторых сборках Phaser маска становится
      // полностью прозрачной. Держим его активным, но глубоко под фоном.
      .setDepth(-1000);
    const mask = maskImage.createBitmapMask();
    return { mask, maskImage, textureKey };
  }

  _updateAlleyFog(delta) {
    const elapsed = Math.min(Math.max(Number(delta) || 0, 0), 100);
    for (const layer of this._alleyFogLayers || []) {
      if (!layer.sprite?.active) continue;
      layer.sprite.tilePositionX += layer.velocityX * elapsed;
      layer.sprite.tilePositionY += layer.velocityY * elapsed;
    }
  }

  _drawTower() {
    const { x, y } = this.towerPosition;
    const towerCfg = this.level?.tower || {};
    const tower = this.add.image(
      Number.isFinite(towerCfg.imageX) ? towerCfg.imageX : x,
      Number.isFinite(towerCfg.imageY) ? towerCfg.imageY : y,
      towerCfg.asset || 'city-tower',
    )
      .setScale(towerCfg.scale || 1)
      .setAngle(Number(towerCfg.angle) || 0)
      .setFlip(!!towerCfg.flipX, !!towerCfg.flipY)
      .setDepth(-4);

    if (towerCfg.asset) {
      const radians = (Number(towerCfg.angle) || 0) * Math.PI / 180;
      const baseW = tower.width * (towerCfg.scale || 1);
      const baseH = tower.height * (towerCfg.scale || 1);
      const finalW = Math.abs(Math.cos(radians)) * baseW + Math.abs(Math.sin(radians)) * baseH;
      const finalH = Math.abs(Math.sin(radians)) * baseW + Math.abs(Math.cos(radians)) * baseH;
      const left = tower.x - finalW / 2;
      const top = tower.y - finalH / 2;
      const profile = towerCfg.collision || [{ x: .16, y: .72, w: .68, h: .18 }];
      const quarterTurn = Math.round((Number(towerCfg.angle) || 0) / 90) % 4;
      const isQuarterTurn = Math.abs((Number(towerCfg.angle) || 0) - quarterTurn * 90) < .001;
      const obstacles = isQuarterTurn
        ? profile.map((rect) => this._transformBuildingRect(
          rect, baseW, baseH, quarterTurn, !!towerCfg.flipX, !!towerCfg.flipY,
        ))
        : profile.flatMap((rect) => this._rotatedBuildingRectStrips(
          rect, baseW, baseH, radians, !!towerCfg.flipX, !!towerCfg.flipY,
        ));
      for (const rect of obstacles) {
        this._addStaticObstacle(left + rect.x, top + rect.y, rect.w, rect.h, towerCfg.id || 'tower');
      }
    }

    // ----- Зона возврата (пунктирный круг радиуса _towerReturnRadius) -----
    // (Стиль зоны определяется ниже.)
    // Чтобы игрок видел, что нужно дойти до башни — а не R-key.
    const zoneR = this.level?.tower?.returnRadius || 80;
    const zg = this.add.graphics();
    zg.lineStyle(2, GAME_CONFIG.colors.tower, 0.35);
    // Имитация пунктира через короткие дуги
    const segments = 24;
    const arcLen = (Math.PI * 2) / segments;
    for (let i = 0; i < segments; i += 2) {
      zg.beginPath();
      zg.arc(x, y, zoneR, i * arcLen, (i + 1) * arcLen);
      zg.strokePath();
    }
    zg.setDepth(-5);
  }

  _drawBuildings() {
    const cfg = this.level?.buildings || GAME_CONFIG.buildings;
    for (let buildingIndex = 0; buildingIndex < cfg.length; buildingIndex++) {
      const b = cfg[buildingIndex];
      const asset = b.asset || 'building-house-small';
      const image = this.add.image(0, 0, asset);
      const scale = b.scale || 1;
      const legacyAngle = (Number(b.turn) || 0) * 90;
      const requestedAngle = Number(b.angle);
      const angle = ((Number.isFinite(requestedAngle) ? requestedAngle : legacyAngle) % 360 + 360) % 360;
      const radians = angle * Math.PI / 180;
      const baseW = image.width * scale;
      const baseH = image.height * scale;
      const finalW = Math.abs(Math.cos(radians)) * baseW + Math.abs(Math.sin(radians)) * baseH;
      const finalH = Math.abs(Math.sin(radians)) * baseW + Math.abs(Math.cos(radians)) * baseH;

      // Только равномерный scale: исходное соотношение сторон не меняется.
      image.setScale(scale);
      image.setPosition(b.x + finalW / 2, b.y + finalH / 2);
      image.setRotation(radians);
      image.setFlip(!!b.flipX, !!b.flipY);
      const depthAnchor = this._transformBuildingPoint(
        .5,
        Number.isFinite(Number(b.depthAnchorY)) ? Number(b.depthAnchorY) : .85,
        baseW,
        baseH,
        radians,
        !!b.flipX,
        !!b.flipY,
      );
      image.setDepth(this._worldDepthAt(
        b.y + depthAnchor.y,
        buildingIndex * .00001,
      ));

      // Физика и raycast получают один и тот же составной контур.
      const profile = b.collision || this._buildingCollisionProfile(asset);
      const quarterTurn = Math.round(angle / 90) % 4;
      const isQuarterTurn = Math.abs(angle - quarterTurn * 90) < 0.001;
      const obstacles = isQuarterTurn
        ? profile.map((c) => this._transformBuildingRect(
          c, baseW, baseH, quarterTurn, !!b.flipX, !!b.flipY,
        ))
        : profile.flatMap((c) => this._rotatedBuildingRectStrips(
          c, baseW, baseH, radians, !!b.flipX, !!b.flipY,
        ));
      for (const rect of obstacles) {
        this._addStaticObstacle(
          b.x + rect.x, b.y + rect.y, rect.w, rect.h, b.id,
        );
      }
    }
  }

  _drawMapDecor() {
    const cfg = this.level?.decor || [];
    for (let index = 0; index < cfg.length; index++) {
      const item = cfg[index];
      const image = this.add.image(0, 0, item.asset);
      const scale = Number(item.scale) || 1;
      const radians = (Number(item.angle) || 0) * Math.PI / 180;
      const baseW = image.width * scale;
      const baseH = image.height * scale;
      const finalW = Math.abs(Math.cos(radians)) * baseW + Math.abs(Math.sin(radians)) * baseH;
      const finalH = Math.abs(Math.sin(radians)) * baseW + Math.abs(Math.cos(radians)) * baseH;
      image.setScale(scale);
      image.setPosition(item.x + finalW / 2, item.y + finalH / 2);
      image.setRotation(radians);
      image.setFlip(!!item.flipX, !!item.flipY);

      if (item.asset.startsWith('decor-greenery-')) {
        image.setDepth(-1);
      } else {
        const anchor = this._transformBuildingPoint(
          .5, .9, baseW, baseH, radians, !!item.flipX, !!item.flipY,
        );
        image.setDepth(this._worldDepthAt(item.y + anchor.y, index * .000001));
      }
    }
  }

  _drawCathedral() {
    const cfg = this.level?.cathedral || GAME_CONFIG.cathedral;
    const { x, y } = this.cathedralPosition;

    // ----- Зона влияния (пунктирный круг) -----
    const zg = this.add.graphics();
    zg.lineStyle(1, cfg.outlineColor, 0.18);
    const segments = 32;
    const arcLen = (Math.PI * 2) / segments;
    for (let i = 0; i < segments; i += 2) {
      zg.beginPath();
      zg.arc(x, y, cfg.radius, i * arcLen, (i + 1) * arcLen);
      zg.strokePath();
    }
    zg.setDepth(-7);

    // ----- Нарисованный Собор -----
    const cathedral = this.add.image(x, y, cfg.asset || 'city-cathedral')
      .setScale(cfg.scale || 1)
      .setAngle(Number(cfg.angle) || 0)
      .setFlip(!!cfg.flipX, !!cfg.flipY);
    const radians = (Number(cfg.angle) || 0) * Math.PI / 180;
    const baseW = cathedral.width * (cfg.scale || 1);
    const baseH = cathedral.height * (cfg.scale || 1);
    const finalW = Math.abs(Math.cos(radians)) * baseW + Math.abs(Math.sin(radians)) * baseH;
    const finalH = Math.abs(Math.sin(radians)) * baseW + Math.abs(Math.cos(radians)) * baseH;
    const anchor = this._transformBuildingPoint(
      .5,
      Number.isFinite(Number(cfg.depthAnchorY)) ? Number(cfg.depthAnchorY) : .85,
      baseW,
      baseH,
      radians,
      !!cfg.flipX,
      !!cfg.flipY,
    );
    cathedral.setDepth(this._worldDepthAt(y - finalH / 2 + anchor.y, -.0001));

    const bw = cathedral.displayWidth;
    const bh = cathedral.displayHeight;
    const profile = cfg.collision || [{ x: .15, y: .72, w: .7, h: .2 }];
    for (const c of profile) {
      this._addStaticObstacle(
        x - bw / 2 + c.x * bw,
        y - bh / 2 + c.y * bh,
        c.w * bw,
        c.h * bh,
        'cathedral',
      );
    }
  }

  _drawDebugInfo() {
    // Надпись в начале координат — для ориентации
    this.add.text(10, 10, `${this.level?.title || 'CITY'} · ${this.level?.id || 'level'}`, {
      fontFamily: 'monospace',
      fontSize: '14px',
      color: '#5a526e',
    }).setDepth(-3);
  }

  // ===== Утилиты для других систем =====

  _addStaticObstacle(x, y, w, h, id = 'building') {
    const rect = this.add.zone(x + w / 2, y + h / 2, w, h);
    this.physics.add.existing(rect, true);
    this.buildings.add(rect);
    this._visionObstacles.push({ id, x, y, w, h });
  }

  _buildingCollisionProfile(asset) {
    switch (asset) {
      case 'building-house-l':
        // Две пересекающиеся части L-образного здания, пустой внутренний
        // угол остаётся проходимым и не блокирует свет.
        return [
          { x: 0.03, y: 0.02, w: 0.38, h: 0.96 },
          { x: 0.32, y: 0.64, w: 0.65, h: 0.34 },
        ];
      case 'building-guildhall':
        // Основной корпус, боковые крылья и выступающая центральная башня.
        return [
          { x: 0.08, y: 0.18, w: 0.84, h: 0.70 },
          { x: 0.02, y: 0.30, w: 0.12, h: 0.50 },
          { x: 0.86, y: 0.30, w: 0.12, h: 0.50 },
          { x: 0.43, y: 0.03, w: 0.14, h: 0.94 },
        ];
      default:
        if (/^building-\d+-1$/.test(asset)) {
          return [{ x: .12, y: .72, w: .76, h: .22 }];
        }
        return [{ x: 0.03, y: 0.06, w: 0.94, h: 0.88 }];
    }
  }

  _transformBuildingRect(rect, baseW, baseH, turn, flipX, flipY) {
    let x = rect.x * baseW;
    let y = rect.y * baseH;
    let w = rect.w * baseW;
    let h = rect.h * baseH;

    if (flipX) x = baseW - x - w;
    if (flipY) y = baseH - y - h;

    switch (turn) {
      case 1:
        return { x: baseH - y - h, y: x, w: h, h: w };
      case 2:
        return { x: baseW - x - w, y: baseH - y - h, w, h };
      case 3:
        return { x: y, y: baseW - x - w, w: h, h: w };
      default:
        return { x, y, w, h };
    }
  }

  _transformBuildingPoint(normalizedX, normalizedY, baseW, baseH, radians, flipX, flipY) {
    let x = Phaser.Math.Clamp(normalizedX, 0, 1) * baseW;
    let y = Phaser.Math.Clamp(normalizedY, 0, 1) * baseH;
    if (flipX) x = baseW - x;
    if (flipY) y = baseH - y;

    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const finalW = Math.abs(cos) * baseW + Math.abs(sin) * baseH;
    const finalH = Math.abs(sin) * baseW + Math.abs(cos) * baseH;
    const dx = x - baseW / 2;
    const dy = y - baseH / 2;
    return {
      x: dx * cos - dy * sin + finalW / 2,
      y: dx * sin + dy * cos + finalH / 2,
    };
  }

  _worldDepthAt(feetY, offset = 0) {
    const height = this.level?.height || GAME_CONFIG.worldHeight || 1;
    return .05 + Phaser.Math.Clamp(feetY / height, 0, 1) * .9 + offset;
  }

  _syncWorldDepths() {
    if (!this.entities) return;
    const syncActor = (actor, offset = 0) => {
      if (!actor?.active) return;
      const depth = this._worldDepthAt(actor.y, offset);
      actor.setDepth(depth);
      if (actor._coneGfx?.active) actor._coneGfx.setDepth(depth - .002);
    };

    syncActor(this.entities.wizard, .0003);
    for (const citizen of this.entities.citizens?.getChildren?.() || []) {
      syncActor(citizen, .0002);
    }
    for (const guard of this.entities.guards?.getChildren?.() || []) {
      syncActor(guard, .0004);
    }
    for (const ingredient of this.entities.ingredients?.getChildren?.() || []) {
      syncActor(ingredient, -.0003);
    }
  }

  // Arcade Physics не поддерживает повёрнутые статические тела. Для углов,
  // не кратных 90°, раскладываем каждый прямоугольник профиля на узкие
  // горизонтальные полосы. Эти же полосы используются raycast-системой,
  // поэтому физическая коллизия и геометрия видимости совпадают.
  _rotatedBuildingRectStrips(rect, baseW, baseH, radians, flipX, flipY) {
    let x = rect.x * baseW;
    let y = rect.y * baseH;
    const w = rect.w * baseW;
    const h = rect.h * baseH;
    if (flipX) x = baseW - x - w;
    if (flipY) y = baseH - y - h;

    const cos = Math.cos(radians);
    const sin = Math.sin(radians);
    const finalW = Math.abs(cos) * baseW + Math.abs(sin) * baseH;
    const finalH = Math.abs(sin) * baseW + Math.abs(cos) * baseH;
    const cx = baseW / 2;
    const cy = baseH / 2;
    const rotatePoint = (px, py) => ({
      x: (px - cx) * cos - (py - cy) * sin + finalW / 2,
      y: (px - cx) * sin + (py - cy) * cos + finalH / 2,
    });
    const polygon = [
      rotatePoint(x, y),
      rotatePoint(x + w, y),
      rotatePoint(x + w, y + h),
      rotatePoint(x, y + h),
    ];
    const minY = Math.min(...polygon.map((p) => p.y));
    const maxY = Math.max(...polygon.map((p) => p.y));
    const stripHeight = 10;
    const strips = [];

    const intersectionsAt = (sampleY) => {
      const xs = [];
      for (let i = 0; i < polygon.length; i++) {
        const a = polygon[i];
        const b = polygon[(i + 1) % polygon.length];
        const edgeMinY = Math.min(a.y, b.y);
        const edgeMaxY = Math.max(a.y, b.y);
        if (sampleY < edgeMinY || sampleY >= edgeMaxY || edgeMaxY - edgeMinY < 0.0001) continue;
        const t = (sampleY - a.y) / (b.y - a.y);
        xs.push(a.x + (b.x - a.x) * t);
      }
      return xs;
    };

    for (let top = minY; top < maxY; top += stripHeight) {
      const bottom = Math.min(top + stripHeight, maxY);
      const epsilon = Math.min(0.01, (bottom - top) * 0.1);
      const sampleYs = [top + epsilon, (top + bottom) / 2, bottom - epsilon];
      const xs = sampleYs.flatMap(intersectionsAt);
      if (xs.length < 2) continue;
      const left = Math.min(...xs);
      const right = Math.max(...xs);
      if (right - left > 0.5) strips.push({ x: left, y: top, w: right - left, h: bottom - top });
    }
    return strips;
  }

  /** Проверка: точка в тёмном переулке? */
  isInAlley(x, y) {
    for (const a of this.alleys) {
      if (Array.isArray(a.points) && a.points.length >= 3) {
        if (this.isPointInZone(a, x, y)) return true;
        continue;
      }
      if (x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h) {
        return true;
      }
    }
    return false;
  }

  _alleyIntersectsRect(alley, left, top, right, bottom) {
    if (!Array.isArray(alley.points) || alley.points.length < 3) {
      return left < alley.x + alley.w && right > alley.x
        && top < alley.y + alley.h && bottom > alley.y;
    }
    const rect = new Phaser.Geom.Rectangle(left, top, right - left, bottom - top);
    if (alley.points.some((point) => rect.contains(point.x, point.y))) return true;
    const corners = [
      { x: left, y: top }, { x: right, y: top },
      { x: right, y: bottom }, { x: left, y: bottom },
    ];
    if (corners.some((point) => this.isPointInZone(alley, point.x, point.y))) return true;
    for (let i = 0; i < alley.points.length; i++) {
      const a = alley.points[i];
      const b = alley.points[(i + 1) % alley.points.length];
      if (Phaser.Geom.Intersects.LineToRectangle(
        new Phaser.Geom.Line(a.x, a.y, b.x, b.y),
        rect,
      )) return true;
    }
    return false;
  }

  /** Проверка: точка пересекает здание-препятствие (с небольшим запасом). */
  isInBuilding(x, y, margin = 8) {
    const list = this._visionObstacles || [];
    for (const b of list) {
      if (x >= b.x - margin && x <= b.x + b.w + margin &&
          y >= b.y - margin && y <= b.y + b.h + margin) {
        return true;
      }
    }
    return false;
  }

  /** Возвращает расстояние до ближайшей стены вдоль луча. */
  getRaycastDistance(x, y, angle, maxDistance) {
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    let nearest = maxDistance;
    const list = this._visionObstacles || [];
    for (const rect of list) {
      const hit = this._rayRectDistance(x, y, dx, dy, rect, nearest);
      if (hit !== null && hit < nearest) nearest = hit;
    }
    return nearest;
  }

  /** Истина, если от наблюдателя до цели нет стены здания. */
  hasLineOfSight(x1, y1, x2, y2) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.001) return true;
    const wallDistance = this.getRaycastDistance(x1, y1, Math.atan2(dy, dx), distance);
    return wallDistance >= distance - 2;
  }

  hasClearPath(x1, y1, x2, y2, clearance = 0) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const distance = Math.hypot(dx, dy);
    if (distance < 0.001) return true;
    const nx = dx / distance;
    const ny = dy / distance;
    for (const rect of this._visionObstacles || []) {
      const inflated = {
        x: rect.x - clearance,
        y: rect.y - clearance,
        w: rect.w + clearance * 2,
        h: rect.h + clearance * 2,
      };
      const hit = this._rayRectDistance(x1, y1, nx, ny, inflated, distance);
      if (hit !== null && hit < distance - 2) return false;
    }
    return true;
  }

  getNavigationWaypoint(x1, y1, x2, y2, clearance = 24) {
    if (this.hasClearPath(x1, y1, x2, y2, clearance)) return { x: x2, y: y2 };
    let best = null;
    let bestScore = Infinity;
    const pad = clearance + 10;
    for (const rect of this._visionObstacles || []) {
      const candidates = [
        { x: rect.x - pad, y: rect.y - pad },
        { x: rect.x + rect.w + pad, y: rect.y - pad },
        { x: rect.x - pad, y: rect.y + rect.h + pad },
        { x: rect.x + rect.w + pad, y: rect.y + rect.h + pad },
      ];
      for (const p of candidates) {
        if (this.isInBuilding(p.x, p.y, clearance)) continue;
        if (!this.hasClearPath(x1, y1, p.x, p.y, clearance)) continue;
        const first = Phaser.Math.Distance.Between(x1, y1, p.x, p.y);
        const second = Phaser.Math.Distance.Between(p.x, p.y, x2, y2);
        const score = first + second
          + (this.hasClearPath(p.x, p.y, x2, y2, clearance) ? 0 : 1000);
        if (score < bestScore) {
          bestScore = score;
          best = p;
        }
      }
    }
    return best || { x: x2, y: y2 };
  }

  /**
   * A* по сетке улиц. В отличие от локального "отскока" от стены строит
   * полный маршрут вокруг здания и поэтому не выбирает ту же стену снова.
   */
  findNavigationPath(
    x1, y1, x2, y2, clearance = 22, avoidAlleys = true, pointAllowed = null,
  ) {
    const cell = 48;
    const W = this.level?.width || GAME_CONFIG.worldWidth;
    const H = this.level?.height || GAME_CONFIG.worldHeight;
    const cols = Math.ceil(W / cell);
    const rows = Math.ceil(H / cell);
    const toCell = (x, y) => ({
      x: Phaser.Math.Clamp(Math.floor(x / cell), 0, cols - 1),
      y: Phaser.Math.Clamp(Math.floor(y / cell), 0, rows - 1),
    });
    const toWorld = (p) => ({
      x: Phaser.Math.Clamp(p.x * cell + cell / 2, clearance, W - clearance),
      y: Phaser.Math.Clamp(p.y * cell + cell / 2, clearance, H - clearance),
    });
    const key = (x, y) => y * cols + x;
    const blocked = (cx, cy) => {
      if (cx < 0 || cy < 0 || cx >= cols || cy >= rows) return true;
      const cellLeft = cx * cell;
      const cellTop = cy * cell;
      const cellRight = Math.min(W, cellLeft + cell);
      const cellBottom = Math.min(H, cellTop + cell);
      if (pointAllowed && !pointAllowed(
        (cellLeft + cellRight) / 2,
        (cellTop + cellBottom) / 2,
      )) return true;
      for (const rect of this._visionObstacles || []) {
        const left = rect.x - clearance;
        const top = rect.y - clearance;
        const right = rect.x + rect.w + clearance;
        const bottom = rect.y + rect.h + clearance;
        if (cellLeft < right && cellRight > left
            && cellTop < bottom && cellBottom > top) return true;
      }
      if (avoidAlleys) {
        for (const alley of this.alleys || []) {
          if (this._alleyIntersectsRect(
            alley, cellLeft, cellTop, cellRight, cellBottom,
          )) return true;
        }
      }
      return false;
    };
    const nearestFree = (origin) => {
      if (!blocked(origin.x, origin.y)) return origin;
      for (let radius = 1; radius <= 4; radius++) {
        for (let oy = -radius; oy <= radius; oy++) {
          for (let ox = -radius; ox <= radius; ox++) {
            if (Math.abs(ox) !== radius && Math.abs(oy) !== radius) continue;
            const candidate = { x: origin.x + ox, y: origin.y + oy };
            if (!blocked(candidate.x, candidate.y)) return candidate;
          }
        }
      }
      return null;
    };

    const start = nearestFree(toCell(x1, y1));
    const goal = nearestFree(toCell(x2, y2));
    if (!start || !goal) return [];
    if (start.x === goal.x && start.y === goal.y
        && this.hasClearPath(x1, y1, x2, y2, clearance)) {
      return [{ x: x2, y: y2 }];
    }

    const open = [{ ...start, g: 0, f: 0 }];
    const cameFrom = new Map();
    const bestG = new Map([[key(start.x, start.y), 0]]);
    const closed = new Set();
    const directions = [
      { x: 1, y: 0 }, { x: -1, y: 0 },
      { x: 0, y: 1 }, { x: 0, y: -1 },
    ];
    let reached = null;
    let iterations = 0;

    while (open.length && iterations++ < cols * rows) {
      let bestIndex = 0;
      for (let i = 1; i < open.length; i++) {
        if (open[i].f < open[bestIndex].f) bestIndex = i;
      }
      const current = open.splice(bestIndex, 1)[0];
      const currentKey = key(current.x, current.y);
      if (closed.has(currentKey)) continue;
      if (current.x === goal.x && current.y === goal.y) {
        reached = current;
        break;
      }
      closed.add(currentKey);

      for (const d of directions) {
        const nx = current.x + d.x;
        const ny = current.y + d.y;
        if (blocked(nx, ny)) continue;
        const nk = key(nx, ny);
        const nextG = current.g + 1;
        if (nextG >= (bestG.get(nk) ?? Infinity)) continue;
        bestG.set(nk, nextG);
        cameFrom.set(nk, currentKey);
        const h = Math.abs(goal.x - nx) + Math.abs(goal.y - ny);
        open.push({ x: nx, y: ny, g: nextG, f: nextG + h });
      }
    }
    if (!reached) return [];

    const cells = [];
    let cursorKey = key(reached.x, reached.y);
    const startKey = key(start.x, start.y);
    while (cursorKey !== startKey) {
      cells.push({ x: cursorKey % cols, y: Math.floor(cursorKey / cols) });
      cursorKey = cameFrom.get(cursorKey);
      if (cursorKey === undefined) return [];
    }
    cells.reverse();

    // Удаляем лишние промежуточные клетки, сохраняя только повороты.
    const turns = [];
    let lastDirection = null;
    let previous = start;
    for (let i = 0; i < cells.length; i++) {
      const current = cells[i];
      const direction = { x: current.x - previous.x, y: current.y - previous.y };
      if (lastDirection && (direction.x !== lastDirection.x || direction.y !== lastDirection.y)) {
        turns.push(toWorld(previous));
      }
      lastDirection = direction;
      previous = current;
    }
    if (cells.length) turns.push(toWorld(cells[cells.length - 1]));
    if ((!pointAllowed || pointAllowed(x2, y2))
        && !this.isInBuilding(x2, y2, clearance)
        && (!avoidAlleys || !this.isInAlley(x2, y2))) {
      turns.push({ x: x2, y: y2 });
    }
    return turns;
  }

  /**
   * Короткий гарантированно свободный шаг. Используется как fallback, если
   * цель оказалась в другом изолированном участке навигационной сетки.
   */
  findSafeRoamStep(
    x, y, clearance = 22, avoidAlleys = true, pointAllowed = null,
  ) {
    const W = this.level?.width || GAME_CONFIG.worldWidth;
    const H = this.level?.height || GAME_CONFIG.worldHeight;
    const startAngle = Math.random() * Math.PI * 2;
    const clearances = [...new Set([
      clearance,
      Math.max(4, Math.floor(clearance * 0.5)),
      2,
    ])];
    for (const safeMargin of clearances) {
      for (const distance of [144, 104, 72, 48, 28]) {
        for (let i = 0; i < 16; i++) {
          const angle = startAngle + (Math.PI * 2 * i / 16);
          const tx = Phaser.Math.Clamp(x + Math.cos(angle) * distance, safeMargin, W - safeMargin);
          const ty = Phaser.Math.Clamp(y + Math.sin(angle) * distance, safeMargin, H - safeMargin);
          if (pointAllowed && !pointAllowed(tx, ty)) continue;
          if (this.isInBuilding(tx, ty, safeMargin)) continue;
          if (avoidAlleys && this.isInAlley(tx, ty)) continue;
          if (!this.hasClearPath(x, y, tx, ty, safeMargin)) continue;
          return { x: tx, y: ty };
        }
      }
    }
    return null;
  }

  getZone(idOrType) {
    return (this.level?.zones || []).find((zone) =>
      zone.id === idOrType || zone.type === idOrType) || null;
  }

  isPointInZone(zoneOrId, x, y, margin = 0) {
    const zone = typeof zoneOrId === 'string' ? this.getZone(zoneOrId) : zoneOrId;
    const points = zone?.points;
    if (!Array.isArray(points) || points.length < 3) return false;

    let inside = false;
    for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
      const a = points[i];
      const b = points[j];
      const crosses = ((a.y > y) !== (b.y > y))
        && x < ((b.x - a.x) * (y - a.y)) / ((b.y - a.y) || .000001) + a.x;
      if (crosses) inside = !inside;
    }
    if (!inside || margin <= 0) return inside;

    for (let i = 0; i < points.length; i++) {
      const a = points[i];
      const b = points[(i + 1) % points.length];
      const abX = b.x - a.x;
      const abY = b.y - a.y;
      const lengthSq = abX * abX + abY * abY || 1;
      const t = Phaser.Math.Clamp(((x - a.x) * abX + (y - a.y) * abY) / lengthSq, 0, 1);
      const dx = x - (a.x + abX * t);
      const dy = y - (a.y + abY * t);
      if (dx * dx + dy * dy < margin * margin) return false;
    }
    return true;
  }

  isCitizenPositionAllowed(type, x, y, margin = 0) {
    const zone = this.getZone('zone_nobles') || this.getZone('noble');
    if (!zone) return true;
    if (type === 'nobleWoman') return this.isPointInZone(zone, x, y, margin);
    // Остальные жители не заходят в дворянский район. Для внешней стороны
    // достаточно проверки самой границы: навигационная сетка даёт запас.
    return !this.isPointInZone(zone, x, y);
  }

  // Slab ray/AABB intersection. Возвращает параметр луча в пикселях.
  _rayRectDistance(ox, oy, dx, dy, rect, limit) {
    let tMin = 0;
    let tMax = limit;
    const axes = [
      { o: ox, d: dx, min: rect.x, max: rect.x + rect.w },
      { o: oy, d: dy, min: rect.y, max: rect.y + rect.h },
    ];
    for (const axis of axes) {
      if (Math.abs(axis.d) < 0.000001) {
        if (axis.o < axis.min || axis.o > axis.max) return null;
        continue;
      }
      let near = (axis.min - axis.o) / axis.d;
      let far = (axis.max - axis.o) / axis.d;
      if (near > far) [near, far] = [far, near];
      tMin = Math.max(tMin, near);
      tMax = Math.min(tMax, far);
      if (tMin > tMax) return null;
    }
    return tMin >= 0 && tMin <= limit ? tMin : null;
  }
}
