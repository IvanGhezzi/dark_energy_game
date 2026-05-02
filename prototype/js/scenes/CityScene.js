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

export class CityScene extends Phaser.Scene {
  constructor() {
    super('CityScene');
  }

  create() {
    // Сбрасываем флаг защиты от повторного _returnToTower при каждом входе в сцену.
    // Без этого второй заход в город после башни не сможет завершить ночь.
    this._returning = false;

    const W = GAME_CONFIG.worldWidth;
    const H = GAME_CONFIG.worldHeight;

    // Границы мира
    this.physics.world.setBounds(0, 0, W, H);
    this.cameras.main.setBounds(0, 0, W, H);
    this.cameras.main.setBackgroundColor(GAME_CONFIG.colors.bgCity);

    // ----- Фон + сетка -----
    this._drawBackground(W, H);

    // ----- Тёмные переулки -----
    // Список зон, где конусы зрения NPC отключены и стража не патрулирует.
    // Доступен другим системам через this.alleys.
    this.alleys = [
      { x: 400,  y: 300,  w: 200, h: 600 },
      { x: 1700, y: 1200, w: 700, h: 200 },
      { x: 2900, y: 400,  w: 200, h: 700 },
      { x: 800,  y: 1800, w: 600, h: 200 },
    ];
    this._drawAlleys();

    // ----- Башня (точка старта/возврата) -----
    this.towerPosition = { x: 300, y: H - 300 };
    this._drawTower();

    // ----- Собор (база священников) -----
    this.cathedralPosition = {
      x: GAME_CONFIG.cathedral.x,
      y: GAME_CONFIG.cathedral.y,
      radius: GAME_CONFIG.cathedral.radius,
    };
    this._drawCathedral();

    // ----- Здания-препятствия -----
    // Создаём static physics-группу. Игрок и враги physics-collider'ятся
    // о неё; NPC тоже (они на той же arcade-физике).
    this.buildings = this.physics.add.staticGroup();
    this._drawBuildings();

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
    spawnCitizens(this, GAME_CONFIG.night.citizenCount);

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
    spawnIngredients(this, GAME_CONFIG.night.ingredientCount);

    // ----- Коллизии со зданиями -----
    // Игрок и все NPC arcade-collider'ятся о статичные стены зданий.
    // Граница мира уже включена. NPC и стража — обоим коллайдер.
    if (this.buildings) {
      this.physics.add.collider(this.entities.wizard, this.buildings);
      this.physics.add.collider(this.entities.citizens, this.buildings);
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
    this._towerReturnRadius = 80;
    this._towerReturnTimerMs = 1500;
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
      const r = GAME_CONFIG.ingredientPickup.autoPickupRadius;
      const rSq = r * r;
      const list = this.entities.ingredients.getChildren();
      for (let i = 0; i < list.length; i++) {
        const ing = list[i];
        if (!ing || ing.pickedUp) continue;
        const dx = ing.x - wx;
        const dy = ing.y - wy;
        if (dx * dx + dy * dy <= rSq) {
          ing.pickup();
        }
      }
    }
  }

  // ===== Обработка поимки волшебника стражем =====
  _handleWizardCaught(data) {
    // Помечаем флаг ночи и форсируем рассвет — переход к башне.
    gameState.currentNight.wasCaught = true;
    console.log('[CityScene] Wizard caught by guard, ending night.', data);
    this._returnToTower('caught');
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

  _drawBackground(W, H) {
    // Тёмный сплошной фон уже задан backgroundColor.
    // Поверх рисуем тонкую сетку для ориентации.
    const g = this.add.graphics();
    g.lineStyle(1, GAME_CONFIG.colors.grid, 0.6);
    const cell = 80;
    for (let x = 0; x <= W; x += cell) {
      g.lineBetween(x, 0, x, H);
    }
    for (let y = 0; y <= H; y += cell) {
      g.lineBetween(0, y, W, y);
    }
    g.setDepth(-10);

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

  _drawAlleys() {
    const g = this.add.graphics();
    g.fillStyle(GAME_CONFIG.colors.bgAlley, 1);
    g.lineStyle(2, 0x1a1428, 1);
    for (const a of this.alleys) {
      g.fillRect(a.x, a.y, a.w, a.h);
      g.strokeRect(a.x, a.y, a.w, a.h);
    }
    g.setDepth(-8);

    // ----- Внутренняя голубая обводка ("safe zone") -----
    // Чуть внутри основной границы, alpha ~0.4, тонкая линия —
    // подсказка игроку: тут конусы стражи укорочены, можно прятаться.
    const glow = this.add.graphics();
    glow.lineStyle(1, GAME_CONFIG.colors.alleyOutline, 0.4);
    const inset = 3;
    for (const a of this.alleys) {
      glow.strokeRect(a.x + inset, a.y + inset, a.w - inset * 2, a.h - inset * 2);
    }
    glow.setDepth(-8);

    // Подписи переулков
    for (const a of this.alleys) {
      const t = this.add.text(a.x + a.w / 2, a.y + a.h / 2, 'переулок', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '12px',
        color: '#5a526e',
        fontStyle: 'italic',
      }).setOrigin(0.5);
      t.setDepth(-7);
    }
  }

  _drawTower() {
    const { x, y } = this.towerPosition;
    const r = GAME_CONFIG.sizes.towerRadius;
    const g = this.add.graphics();
    g.fillStyle(0x3a2f55, 1);
    g.fillCircle(x, y, r + 8);
    g.fillStyle(GAME_CONFIG.colors.tower, 1);
    g.fillCircle(x, y, r);
    g.lineStyle(2, 0xfde68a, 0.8);
    g.strokeCircle(x, y, r);
    g.setDepth(-5);

    this.add.text(x, y, '🜂 БАШНЯ', {
      fontFamily: 'Segoe UI, serif',
      fontSize: '14px',
      color: '#0b0814',
      fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(-4);

    // ----- Зона возврата (пунктирный круг радиуса _towerReturnRadius) -----
    // (Стиль зоны определяется ниже.)
    // Чтобы игрок видел, что нужно дойти до башни — а не R-key.
    const zoneR = 80;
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
    const cfg = GAME_CONFIG.buildings;
    const colors = GAME_CONFIG.buildingColors;
    for (const b of cfg) {
      // Создаём невидимый static-rectangle для физики (Phaser умеет это
      // через staticGroup.create). Используем zone-rectangle, чтобы тело
      // совпало с прямоугольником.
      const cx = b.x + b.w / 2;
      const cy = b.y + b.h / 2;
      const rect = this.add.zone(cx, cy, b.w, b.h);
      this.physics.add.existing(rect, true); // static
      this.buildings.add(rect);

      // Визуал — обычная graphics поверх. Приподнимаем над землёй (depth=-3).
      const g = this.add.graphics();
      // Базовое тело (двор) — чуть темнее
      g.fillStyle(colors.fill, 1);
      g.fillRect(b.x, b.y, b.w, b.h);
      // «Крыша» сверху как тёмная полоса (~30% высоты)
      g.fillStyle(colors.roof, 1);
      g.fillRect(b.x, b.y, b.w, Math.max(20, b.h * 0.3));
      // Окантовка
      g.lineStyle(2, colors.outline, 1);
      g.strokeRect(b.x, b.y, b.w, b.h);
      // Несколько «окон» — мелкие квадратики
      g.fillStyle(0x111018, 1);
      const winSize = 12;
      const winsPerRow = Math.max(2, Math.floor(b.w / 50));
      const rows = Math.max(1, Math.floor(b.h / 50));
      const winY0 = b.y + 30;
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < winsPerRow; c++) {
          const wx = b.x + 18 + c * ((b.w - 36) / Math.max(1, winsPerRow - 1)) - winSize / 2;
          const wy = winY0 + r * 30;
          if (wy + winSize > b.y + b.h - 10) break;
          g.fillRect(wx, wy, winSize, winSize);
        }
      }
      g.setDepth(-3);
    }
  }

  _drawCathedral() {
    const cfg = GAME_CONFIG.cathedral;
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

    // ----- Здание Собора (прямоугольник с крестом и шпилем) -----
    const bw = cfg.buildingW;
    const bh = cfg.buildingH;
    const g = this.add.graphics();
    // Тело
    g.fillStyle(cfg.color, 1);
    g.fillRect(x - bw / 2, y - bh / 2, bw, bh);
    g.lineStyle(2, cfg.outlineColor, 0.9);
    g.strokeRect(x - bw / 2, y - bh / 2, bw, bh);
    // Шпиль (треугольник сверху)
    g.fillStyle(cfg.outlineColor, 0.9);
    g.fillTriangle(
      x - 22, y - bh / 2,
      x + 22, y - bh / 2,
      x,      y - bh / 2 - 38,
    );
    // Крест на шпиле
    g.lineStyle(3, cfg.outlineColor, 1);
    g.lineBetween(x, y - bh / 2 - 50, x, y - bh / 2 - 30);
    g.lineBetween(x - 6, y - bh / 2 - 44, x + 6, y - bh / 2 - 44);
    g.setDepth(-5);

    // Подпись
    this.add.text(x, y, 'СОБОР', {
      fontFamily: 'Cinzel, Segoe UI, serif',
      fontSize: '14px',
      color: '#1a1428',
      fontStyle: 'bold',
    }).setOrigin(0.5).setDepth(-4);
  }

  _drawDebugInfo() {
    // Надпись в начале координат — для ориентации
    this.add.text(10, 10, 'CITY · 3×3 view · Этап 1', {
      fontFamily: 'monospace',
      fontSize: '14px',
      color: '#5a526e',
    }).setDepth(-3);
  }

  // ===== Утилиты для других систем =====

  /** Проверка: точка в тёмном переулке? */
  isInAlley(x, y) {
    for (const a of this.alleys) {
      if (x >= a.x && x <= a.x + a.w && y >= a.y && y <= a.y + a.h) {
        return true;
      }
    }
    return false;
  }

  /** Проверка: точка пересекает здание-препятствие (с небольшим запасом). */
  isInBuilding(x, y, margin = 8) {
    const list = GAME_CONFIG.buildings || [];
    for (const b of list) {
      if (x >= b.x - margin && x <= b.x + b.w + margin &&
          y >= b.y - margin && y <= b.y + b.h + margin) {
        return true;
      }
    }
    return false;
  }
}
