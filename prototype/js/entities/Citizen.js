// ===== Citizen — мирный житель города (Этап 3: 6 типов NPC) =====
// Один класс на все типы (youngWoman/commonWoman/oldWoman/nobleWoman/man/child),
// логика ветвится по this.type / this.kind. Стиль соответствует прототипу:
// программерская графика, Phaser.Container + arcade physics.
//
// Публичный API (используется системами каста и AI стражи):
//   citizen.x, citizen.y          — координаты контейнера
//   citizen.type                  — ключ из GAME_CONFIG.npcTypes
//   citizen.kind                  — 'woman' | 'man' | 'child'
//   citizen.state                 — для женщин: 'wandering' | 'charmed' | 'captured'
//                                   для мужчин/детей: 'wandering' | 'witnessed' | 'fleeing'
//   citizen.hp / citizen.hpMax    — для женщин; 0 у мужчин/детей
//   citizen.setCharmed(bool)      — переключение состояния (только для женщин)
//   citizen.capture()             — финальная поимка (только для женщин)

import { GAME_CONFIG } from '../config.js';

const CITIZEN_SPRITES = {
  woman: {
    texturePrefix: 'townswoman',
    animationPrefix: 'citizen-woman',
    displaySize: 96 * 1.3,
  },
  man: {
    texturePrefix: 'townsman',
    animationPrefix: 'citizen-townsman',
    displaySize: 112,
  },
  child: {
    texturePrefix: 'child',
    animationPrefix: 'citizen-child',
    displaySize: 90,
  },
};

export class Citizen extends Phaser.GameObjects.Container {
  constructor(scene, x, y, type = 'commonWoman') {
    super(scene, x, y);
    scene.add.existing(this);

    // ----- Тип и базовая конфигурация -----
    const npcCfg = GAME_CONFIG.npcTypes[type] || GAME_CONFIG.npcTypes.commonWoman;
    this.type = type;
    this.kind = npcCfg.kind;          // 'woman' | 'man' | 'child'
    this.hpMax = npcCfg.hpMax || 0;
    this.hp = this.hpMax;
    this._speed = npcCfg.speed;
    this._color = npcCfg.color;
    this._labelText = npcCfg.label;

    // ----- Состояние -----
    // Женщины — стандартный жизненный цикл цели; мужчины/дети — свой.
    this.state = 'wandering';

    // ----- Радиус по типу -----
    let r = GAME_CONFIG.sizes.citizen;
    if (type === 'child') r = 13;
    else if (type === 'nobleWoman') r = 21;
    this._radius = r;
    this._pointAllowed = (px, py) =>
      typeof this.scene?.isCitizenPositionAllowed !== 'function'
      || this.scene.isCitizenPositionAllowed(this.type, px, py, this._radius + 3);

    // ----- Параметры блуждания (общие) -----
    this._target = null;                   // { x, y } следующая точка для wander
    this._path = [];
    this._pathIndex = 0;
    this._pauseUntil = 0;                  // ms (scene time), до этого момента стоим
    this._progressCheckAt = 0;
    this._lastProgressPos = { x, y };
    this._lastObstacleRerouteAt = 0;

    // ----- Поля для свидетелей (мужчины/дети) -----
    this._witnessCheckAccum = 0;           // ms-аккумулятор для проверок раз в 500мс
    this._witnessCheckInterval = 500;
    this._fleeTargetGuard = null;          // ссылка на Guard, к которому бежим
    this._reportedThisCast = false;        // не докладывать дважды за один каст

    // ----- Визуал: тело-круг -----
    this._body = scene.add.graphics();
    this._body.fillStyle(this._color, 1);
    this._body.fillCircle(0, 0, r);
    this.add(this._body);

    // Каждый мирный тип использует свой комплект ходьбы в четырёх направлениях.
    // Точка контейнера остаётся у ног, поэтому физика и дистанции не меняются.
    this._walkSprite = null;
    this._walkDirection = 'front';
    this._spriteConfig = CITIZEN_SPRITES[this.kind] || null;
    if (this._spriteConfig) {
      this._body.setVisible(false);
      if (this.kind === 'woman') {
        const texture = `${this._spriteConfig.texturePrefix}-front-walking`;
        this._castGlowSprite = scene.add.sprite(0, 0, texture, 0)
          .setOrigin(0.5, 0.8)
          .setDisplaySize(this._spriteConfig.displaySize + 14, this._spriteConfig.displaySize + 14)
          .setTintFill(0xffffff)
          .setAlpha(0.22)
          .setVisible(false);
        this.add(this._castGlowSprite);
        this._castOutlineSprite = scene.add.sprite(0, 0, texture, 0)
          .setOrigin(0.5, 0.8)
          .setDisplaySize(this._spriteConfig.displaySize + 6, this._spriteConfig.displaySize + 6)
          .setTintFill(0xffffff)
          .setAlpha(0.92)
          .setVisible(false);
        this.add(this._castOutlineSprite);
      }
      this._walkSprite = scene.add.sprite(
        0,
        0,
        `${this._spriteConfig.texturePrefix}-front-walking`,
        0,
      );
      this._walkSprite.setOrigin(0.5, 0.8);
      this._walkSprite.setDisplaySize(
        this._spriteConfig.displaySize,
        this._spriteConfig.displaySize,
      );
      this._walkSprite.play(this._walkAnimationKey());
      this.add(this._walkSprite);
    }

    // ----- Дополнительные маркеры по типу -----
    this._drawTypeMarker(scene, type, r);

    // ----- Halo «очарования» (только для женщин, по умолчанию скрыт) -----
    this._charmHalo = scene.add.graphics();
    this._charmHalo.setVisible(false);
    this.add(this._charmHalo);

    // ----- Подпись типа под кругом -----
    this._label = scene.add.text(0, r + 6, this._labelText, {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '13px',
      color: this._cssColor(this._color),
    }).setOrigin(0.5, 0);
    this.add(this._label);

    // Размер контейнера — для камеры/глубины
    this.setSize(r * 2, r * 2);
    this.setDepth(1);

    // ----- Физика: arcade body на контейнере -----
    scene.physics.add.existing(this);
    /** @type {Phaser.Physics.Arcade.Body} */
    const body = this.body;
    body.setCircle(r, 0, -r);               // по X центрирован, по Y расположен над точкой ног
    body.setCollideWorldBounds(true);

    // Сразу выбираем первую точку, чтобы AI стартовал с движения.
    this._pickNewTarget();
  }

  // ===== Главный апдейт (вызывается из CityScene.update) =====
  update(time, delta) {
    /** @type {Phaser.Physics.Arcade.Body} */
    const body = this.body;
    if (!body) return;

    // Любой свободный горожанин, включая других девушек, может заметить каст.
    if (this.state === 'wandering') {
      this._witnessCheckAccum += delta;
      if (this._witnessCheckAccum >= this._witnessCheckInterval) {
        this._witnessCheckAccum = 0;
        this._checkWitness();
      }
    }

    // ----- Поведение по состоянию -----
    if (this.state === 'wandering') {
      this._updateWander(time, body);
    } else if (this.state === 'charmed') {
      // Женщина «заморожена» — стоит на месте.
      body.setVelocity(0, 0);
    } else if (this.state === 'fleeing' || this.state === 'witnessed') {
      // Мужчина бежит к ближайшему стражнику.
      this._updateFlee(time, body);
    }

    this._syncWalkAnimation(body);
    this._syncCastOutlineFrame();
    this._recoverIfStuck(time, body);
    // captured — тело уже отключено в capture(), update ничего не делает.
  }

  // ===== Публичный метод: переключение состояния «очарована» (только женщины) =====
  setCharmed(isCharmed) {
    if (this.kind !== 'woman') return;          // на мужчин/детей не действует
    if (this.state === 'captured') return;      // из «пойманной» обратно не вытащить

    if (isCharmed) {
      this.state = 'charmed';
      this._drawCharmHalo();
      this._charmHalo.setVisible(true);
      if (this.body) this.body.setVelocity(0, 0);
      this._syncWalkAnimation(this.body);
    } else {
      this.state = 'wandering';
      this._charmHalo.clear();
      this._charmHalo.setVisible(false);
      // После «отпускания» сразу выбираем новую цель.
      this._pickNewTarget();
    }
  }

  // ===== Публичный метод: финальная поимка (только женщины) =====
  capture() {
    if (this.kind !== 'woman') return;
    this.state = 'captured';
    this._charmHalo.clear();
    this._charmHalo.setVisible(false);
    this.setVisible(false);
    if (this.body) {
      this.body.setVelocity(0, 0);
      this.body.enable = false;
    }
  }

  getInteractionBounds(padding = 0) {
    if (!this._walkSprite || typeof this._walkSprite.getBounds !== 'function') {
      const r = this._radius + padding;
      return new Phaser.Geom.Rectangle(this.x - r, this.y - r, r * 2, r * 2);
    }
    const b = this._walkSprite.getBounds();
    return new Phaser.Geom.Rectangle(
      b.x - padding,
      b.y - padding,
      b.width + padding * 2,
      b.height + padding * 2,
    );
  }

  setCastProximity(isNear) {
    const visible = !!isNear && this.kind === 'woman'
      && this.state === 'wandering' && this.visible;
    if (this._castGlowSprite) this._castGlowSprite.setVisible(visible);
    if (this._castOutlineSprite) this._castOutlineSprite.setVisible(visible);
  }

  handleObstacleCollision() {
    const now = this.scene?.time?.now || 0;
    if (now - this._lastObstacleRerouteAt < 180) return;
    this._lastObstacleRerouteAt = now;
    this._pickNewTarget(true);
  }

  // ===== Внутренние утилиты =====

  _syncWalkAnimation(body) {
    if (!this._walkSprite || !body) return;

    const vx = body.velocity.x;
    const vy = body.velocity.y;
    const absX = Math.abs(vx);
    const absY = Math.abs(vy);
    const movingState = this.state === 'wandering'
      || this.state === 'fleeing'
      || this.state === 'witnessed';
    const isWalking = movingState && (absX > 0.5 || absY > 0.5);

    if (isWalking) {
      if (absX > absY) {
        this._walkDirection = vx < 0 ? 'left' : 'right';
      } else {
        this._walkDirection = vy < 0 ? 'back' : 'front';
      }

      this._walkSprite.play(this._walkAnimationKey(), true);
    } else if (this._walkSprite.anims.isPlaying) {
      this._walkSprite.stop();
    }
  }

  _walkAnimationKey() {
    return `${this._spriteConfig.animationPrefix}-${this._walkDirection}-walking`;
  }

  _syncCastOutlineFrame() {
    if (!this._walkSprite) return;
    for (const outline of [this._castGlowSprite, this._castOutlineSprite]) {
      if (!outline) continue;
      if (outline.texture.key !== this._walkSprite.texture.key) {
        outline.setTexture(this._walkSprite.texture.key);
      }
      outline.setFrame(this._walkSprite.frame.name);
    }
  }

  _recoverIfStuck(time, body) {
    if (this.state !== 'wandering') {
      this._progressCheckAt = time + 600;
      this._lastProgressPos = { x: this.x, y: this.y };
      return;
    }
    if (time < this._progressCheckAt) return;
    const moved = Phaser.Math.Distance.Between(
      this.x, this.y, this._lastProgressPos.x, this._lastProgressPos.y,
    );
    this._lastProgressPos = { x: this.x, y: this.y };
    this._progressCheckAt = time + 600;
    if (moved < 5) {
      body.setVelocity(0, 0);
      this._pickNewTarget(true);
    }
  }

  _updateWander(time, body) {
    // За один кадр пропускаем уже достигнутые узлы и сразу начинаем
    // движение к следующему — состояния wandering с нулевой скоростью нет.
    let waypoint = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      if (!this._target || !this._path.length || this._pathIndex >= this._path.length) {
        this._pickNewTarget(attempt > 0);
      }
      waypoint = this._path[this._pathIndex];
      if (!waypoint) continue;
      if (Phaser.Math.Distance.Between(this.x, this.y, waypoint.x, waypoint.y) >= 12) break;
      this._pathIndex++;
      waypoint = null;
    }
    if (!waypoint) {
      const emergency = this.scene.findSafeRoamStep?.(
        this.x, this.y, Math.max(2, this._radius * 0.25), true, this._pointAllowed,
      );
      if (!emergency) {
        body.setVelocity(this._speed, 0);
        return;
      }
      this._target = emergency;
      this._path = [emergency];
      this._pathIndex = 0;
      waypoint = emergency;
    }

    // Идём к цели на типовой скорости.
    const dx = waypoint.x - this.x;
    const dy = waypoint.y - this.y;
    const dist = Math.hypot(dx, dy);
    const speed = this._speed;
    const inv = 1 / dist;
    body.setVelocity(dx * inv * speed, dy * inv * speed);
  }

  _pickNewTarget(forceDifferent = false) {
    const cfg = GAME_CONFIG.citizen;
    const radius = cfg.wanderRadius;
    const margin = 50;
    const scene = this.scene;
    const W = scene?.level?.width || GAME_CONFIG.worldWidth;
    const H = scene?.level?.height || GAME_CONFIG.worldHeight;

    let chosenTarget = null;
    let chosenPath = null;
    const maxAttempts = 36;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const minDistance = forceDifferent ? radius * 0.55 : radius * 0.25;
      const dist = minDistance + Math.random() * (radius - minDistance);
      let tx = this.x + Math.cos(angle) * dist;
      let ty = this.y + Math.sin(angle) * dist;

      // Зажимаем в границах мира с отступом в 50px от краёв.
      tx = Phaser.Math.Clamp(tx, margin, W - margin);
      ty = Phaser.Math.Clamp(ty, margin, H - margin);

      // Если точка не в переулке И не в здании — годится, выходим.
      if (!scene) break;
      const inAlley = typeof scene.isInAlley === 'function' && scene.isInAlley(tx, ty);
      const inBldg  = typeof scene.isInBuilding === 'function' && scene.isInBuilding(tx, ty, 4);
      if (inAlley || inBldg || !this._pointAllowed(tx, ty)) continue;
      const path = typeof scene.findNavigationPath === 'function'
        ? scene.findNavigationPath(
          this.x, this.y, tx, ty, this._radius + 3, true, this._pointAllowed,
        )
        : [{ x: tx, y: ty }];
      if (path.length) {
        chosenTarget = { x: tx, y: ty };
        chosenPath = path;
        break;
      }
    }

    if (!chosenPath && typeof scene.findSafeRoamStep === 'function') {
      const step = scene.findSafeRoamStep(
        this.x, this.y, this._radius + 2, true, this._pointAllowed,
      );
      if (step) {
        chosenTarget = step;
        chosenPath = [step];
      }
    }
    if (!chosenPath) return;
    this._target = chosenTarget;
    this._path = chosenPath;
    this._pathIndex = 0;
  }

  _drawCharmHalo() {
    // Жёлтый полупрозрачный ореол вокруг жертвы — визуальная подсказка «заморожена».
    const r = this._radius + 6;
    this._charmHalo.clear();
    this._charmHalo.fillStyle(GAME_CONFIG.colors.spellCharge, 0.25);
    this._charmHalo.fillCircle(0, 0, r);
    this._charmHalo.lineStyle(2, GAME_CONFIG.colors.spellCharge, 0.8);
    this._charmHalo.strokeCircle(0, 0, r);
  }

  // ===== Дополнительные маркеры визуала по типу =====
  _drawTypeMarker(scene, type, r) {
    const g = scene.add.graphics();
    if (type === 'oldWoman') {
      // Маленькая белая точка сверху — намёк на платок.
      g.fillStyle(0xffffff, 0.9);
      g.fillCircle(0, -r * 0.6, 2.5);
    } else if (type === 'nobleWoman') {
      // Маленькая золотая «корона» — треугольник на макушке.
      g.fillStyle(0xfbbf24, 1);
      g.beginPath();
      g.moveTo(-r * 0.5, -r * 0.7);
      g.lineTo(0, -r * 1.15);
      g.lineTo(r * 0.5, -r * 0.7);
      g.closePath();
      g.fillPath();
      g.lineStyle(1, 0x7a4f00, 0.9);
      g.strokeTriangle(-r * 0.5, -r * 0.7, 0, -r * 1.15, r * 0.5, -r * 0.7);
    }
    // youngWoman / commonWoman / child — без маркера.
    this.add(g);
  }

  // ===== Свидетели: проверка реакции на каст волшебника =====
  _checkWitness() {
    // Только в состоянии 'wandering' инициируется реакция.
    if (this.state !== 'wandering') return;

    const scene = this.scene;
    if (!scene || !scene._wizardIsCasting) {
      // Каст не идёт — сбрасываем флаг "уже доложили", чтобы реакция работала
      // на следующий каст.
      this._reportedThisCast = false;
      return;
    }

    const wizard = scene.entities && scene.entities.wizard;
    if (!wizard) return;

    const dx = wizard.x - this.x;
    const dy = wizard.y - this.y;
    const distSq = dx * dx + dy * dy;

    // Радиус заметности зависит от типа: ребёнок «любопытнее».
    const radius = this.kind === 'child' ? 400 : 320;
    if (distSq > radius * radius) return;
    if (typeof scene.hasLineOfSight === 'function'
        && !scene.hasLineOfSight(this.x, this.y, wizard.x, wizard.y)) return;

    if (this._reportedThisCast) return;

    // Крик свидетеля сразу оповещает весь гарнизон. Сам горожанин не
    // прокладывает путь к патрулю и продолжает обычное движение.
    this._reportedThisCast = true;
    this._showWitnessMarker();
    scene.time.delayedCall(1500, () => this._hideWitnessMarker());
    scene.events.emit('witness-spotted', { x: this.x, y: this.y, kind: this.kind });
    scene.events.emit('witness-reported', {
      witnessId: this.type + '-' + Math.floor(this.x) + ',' + Math.floor(this.y),
      x: this.x, y: this.y,
    });
  }

  // ===== Маркер свидетеля: красный «!» над головой =====
  _showWitnessMarker() {
    if (this._witnessMarker) return;
    this._witnessMarker = this.scene.add.text(0, -28, '!', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '22px',
      color: '#ef4444',
      fontStyle: 'bold',
      stroke: '#1a0a0a',
      strokeThickness: 3,
    }).setOrigin(0.5);
    this.add(this._witnessMarker);

    // Пульсирующий тween: мягкий вверх-вниз и яркость
    this.scene.tweens.add({
      targets: this._witnessMarker,
      y: -36,
      duration: 400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  _hideWitnessMarker() {
    if (this._witnessMarker) {
      this._witnessMarker.destroy();
      this._witnessMarker = null;
    }
  }

  // ===== Поиск ближайшего стражника =====
  _findClosestGuard() {
    const scene = this.scene;
    if (!scene || !scene.entities || !scene.entities.guards) return null;

    const list = scene.entities.guards.getChildren();
    let best = null;
    let bestSq = Infinity;
    for (let i = 0; i < list.length; i++) {
      const g = list[i];
      if (!g) continue;
      const dx = g.x - this.x;
      const dy = g.y - this.y;
      const dSq = dx * dx + dy * dy;
      if (dSq < bestSq) {
        bestSq = dSq;
        best = g;
      }
    }
    return best;
  }

  // ===== Бегство к стражнику =====
  _updateFlee(time, body) {
    const guard = this._fleeTargetGuard;
    if (!guard || guard.active === false) {
      // Цель пропала — возвращаемся к блужданию.
      this._fleeTargetGuard = null;
      this.state = 'wandering';
      this._hideWitnessMarker();
      this._pickNewTarget();
      return;
    }

    const dx = guard.x - this.x;
    const dy = guard.y - this.y;
    const dist = Math.hypot(dx, dy);

    if (dist <= 50) {
      // Добежал — рапортует и возвращается к блужданию.
      this.scene.events.emit('witness-reported', {
        witnessId: this.type + '-' + Math.floor(this.x) + ',' + Math.floor(this.y),
        guardId: guard.id || null,
        x: this.x, y: this.y,
      });
      this._fleeTargetGuard = null;
      this.state = 'wandering';
      this._reportedThisCast = true;
      this._hideWitnessMarker();
      this._pickNewTarget();
      body.setVelocity(0, 0);
      return;
    }

    // Бежим в 1.4x скорости типа.
    const speed = this._speed * 1.4;
    const inv = 1 / dist;
    body.setVelocity(dx * inv * speed, dy * inv * speed);
  }

  // ===== Утилита: 24-битный цвет → CSS-строка для текста -----
  _cssColor(c) {
    return '#' + (c & 0xffffff).toString(16).padStart(6, '0');
  }
}

// ===== Утилита: расселить N жителей по городу =====
// Распределение по типам — из GAME_CONFIG.citizenSpawnWeights (взвешенный рандом).
// Точку выбираем случайно в границах мира, избегая зону башни И переулки.
// Дворянки создаются отдельно, чтобы на каждой загрузке карты они точно были
// в zone_nobles. Остальные жители не появляются и не гуляют в этой зоне.
export function spawnCitizens(scene, count) {
  const margin = 50;
  const W = scene?.level?.width || GAME_CONFIG.worldWidth;
  const H = scene?.level?.height || GAME_CONFIG.worldHeight;
  const tower = scene.towerPosition;
  const exclusion = GAME_CONFIG.sizes.towerRadius + 80;
  const exclusionSq = exclusion * exclusion;

  // ----- Заранее заготавливаем кумулятивные веса для рулетки -----
  const weights = GAME_CONFIG.citizenSpawnWeights;
  const keys = Object.keys(weights).filter((key) => key !== 'nobleWoman');
  let total = 0;
  const cumulative = [];
  for (const k of keys) {
    total += weights[k] || 0;
    cumulative.push(total);
  }

  const created = [];
  const nobleCount = Math.min(
    count,
    Math.max(0, Number(scene?.level?.spawns?.nobleCitizens) || 0),
  );
  for (let i = 0; i < count; i++) {
    // ----- Тип по взвешенному рандому -----
    let typeKey = 'nobleWoman';
    if (i >= nobleCount) {
      const r = Math.random() * total;
      typeKey = keys[keys.length - 1];
      for (let j = 0; j < cumulative.length; j++) {
        if (r <= cumulative[j]) { typeKey = keys[j]; break; }
      }
    }

    // ----- Точка спавна -----
    let spawnPoint = null;
    for (let attempt = 0; attempt < 500; attempt++) {
      const x = Phaser.Math.Between(margin, W - margin);
      const y = Phaser.Math.Between(margin, H - margin);

      // Не в зоне башни.
      const dx = x - tower.x;
      const dy = y - tower.y;
      if (dx * dx + dy * dy < exclusionSq) continue;

      // Не в переулке.
      if (typeof scene.isInAlley === 'function' && scene.isInAlley(x, y)) continue;
      // Не в здании-препятствии.
      if (typeof scene.isInBuilding === 'function' && scene.isInBuilding(x, y, 28)) continue;
      if (typeof scene.isCitizenPositionAllowed === 'function'
          && !scene.isCitizenPositionAllowed(typeKey, x, y, 28)) continue;

      spawnPoint = { x, y };
      break;
    }
    // Никогда не используем последнюю невалидную выборку: если свободной точки
    // нет, NPC лучше пропустить, чем создать внутри здания.
    if (!spawnPoint) continue;

    const citizen = new Citizen(scene, spawnPoint.x, spawnPoint.y, typeKey);
    scene.entities.citizens.add(citizen);
    created.push(citizen);
  }
  return created;
}
