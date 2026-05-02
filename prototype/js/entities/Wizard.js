// ===== Wizard — игровая сущность волшебника =====
// Управляется игроком: WASD или стрелки, Shift = крадётся, Alt/Ctrl = бежит.
// Визуал — программерская графика (круг + индикатор направления + подпись),
// собранная в Phaser.Container, чтобы двигалась как одно целое.
//
// Публичный API (используется другими системами — каст, AI стражи):
//   wizard.x, wizard.y          — координаты контейнера
//   wizard.movementMode         — 'sneak' | 'walk' | 'run'
//   wizard.facing               — { x, y } единичный вектор последнего направления
//   wizard.canMove              — bool, при false update() игнорирует ввод
//   wizard.setCastingMode(bool) — переключает каст: блокирует движение
//                                 и рисует жёлтое кольцо зарядки

import { GAME_CONFIG } from '../config.js';

export class Wizard extends Phaser.GameObjects.Container {
  constructor(scene, x, y) {
    super(scene, x, y);
    scene.add.existing(this);

    // ----- Состояние -----
    this.movementMode = 'walk';
    this.facing = { x: 0, y: 1 };       // по умолчанию смотрит вниз
    this.canMove = true;
    this._isCasting = false;

    // ----- Этап 3: невидимость (заклинание Invisibility) -----
    // SpellSystem выставляет invisibleUntil = scene.time.now + 5000,
    // Guard._canSeeWizard() проверяет isInvisible() и пропускает детект.
    this.invisibleUntil = 0;

    const r = GAME_CONFIG.sizes.wizard;
    this._radius = r;

    // ----- Визуал: круг + обводка -----
    this._body = scene.add.graphics();
    this._body.fillStyle(GAME_CONFIG.colors.wizard, 1);
    this._body.fillCircle(0, 0, r);
    this._body.lineStyle(2, GAME_CONFIG.colors.wizardOutline, 1);
    this._body.strokeCircle(0, 0, r);
    this.add(this._body);

    // ----- Индикатор направления -----
    // Перерисовывается каждый кадр, когда меняется facing.
    this._facingGfx = scene.add.graphics();
    this.add(this._facingGfx);
    this._drawFacingIndicator();

    // ----- Кольцо зарядки заклинания (по умолчанию скрыто) -----
    this._castRing = scene.add.graphics();
    this._castRing.setVisible(false);
    this.add(this._castRing);

    // ----- Подпись «Wizard» под кругом -----
    this._label = scene.add.text(0, r + 6, 'Wizard', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '11px',
      color: '#a78bfa',
    }).setOrigin(0.5, 0);
    this.add(this._label);

    // Размер контейнера — чтобы корректно работала камера/глубина
    this.setSize(r * 2, r * 2);
    this.setDepth(1);

    // ----- Физика: arcade body на контейнере -----
    scene.physics.add.existing(this);
    /** @type {Phaser.Physics.Arcade.Body} */
    const body = this.body;
    body.setCircle(r, -r, -r);          // смещение, чтобы круг совпал с визуалом
    body.setCollideWorldBounds(true);

    // ----- Клавиши: WASD + стрелки + модификаторы -----
    const K = Phaser.Input.Keyboard.KeyCodes;
    this._keys = scene.input.keyboard.addKeys({
      up:    K.W,
      down:  K.S,
      left:  K.A,
      right: K.D,
      upArr:    K.UP,
      downArr:  K.DOWN,
      leftArr:  K.LEFT,
      rightArr: K.RIGHT,
      sneak:    K.SHIFT,
      runSpace: K.SPACE,
    });
  }

  // ===== Главный апдейт (вызывается из CityScene.update) =====
  update(delta) {
    const body = /** @type {Phaser.Physics.Arcade.Body} */ (this.body);

    if (!this.canMove) {
      body.setVelocity(0, 0);
      return;
    }

    const k = this._keys;

    // ----- Считываем направление (WASD ИЛИ стрелки) -----
    let dx = 0, dy = 0;
    if (k.left.isDown  || k.leftArr.isDown)  dx -= 1;
    if (k.right.isDown || k.rightArr.isDown) dx += 1;
    if (k.up.isDown    || k.upArr.isDown)    dy -= 1;
    if (k.down.isDown  || k.downArr.isDown)  dy += 1;

    // ----- Режим движения -----
    if (k.sneak.isDown) {
      this.movementMode = 'sneak';
    } else if (k.runSpace.isDown) {
      this.movementMode = 'run';
    } else {
      this.movementMode = 'walk';
    }

    // ----- Скорость по режиму -----
    const speed = this._currentSpeed();

    // ----- Нормализация диагонали -----
    if (dx !== 0 || dy !== 0) {
      const len = Math.hypot(dx, dy);
      const nx = dx / len;
      const ny = dy / len;

      body.setVelocity(nx * speed, ny * speed);

      // Обновляем facing только когда реально двигаемся
      if (this.facing.x !== nx || this.facing.y !== ny) {
        this.facing = { x: nx, y: ny };
        this._drawFacingIndicator();
      }
    } else {
      body.setVelocity(0, 0);
    }
  }

  // ===== Публичный метод: жив ли сейчас эффект невидимости? =====
  // Сравниваем по времени сцены — корректно при паузе/смене сцен.
  isInvisible() {
    const now = (this.scene && this.scene.time) ? this.scene.time.now : 0;
    return now < (this.invisibleUntil || 0);
  }

  // ===== Публичный метод: переключение режима каста =====
  setCastingMode(isCasting) {
    this._isCasting = !!isCasting;
    this.canMove = !this._isCasting;

    if (this._isCasting) {
      this._drawCastRing();
      this._castRing.setVisible(true);
      // Останавливаем тело сразу, чтобы не «проскальзывало»
      if (this.body) this.body.setVelocity(0, 0);
    } else {
      this._castRing.clear();
      this._castRing.setVisible(false);
    }
  }

  // ===== Внутренние утилиты =====

  _currentSpeed() {
    const cfg = GAME_CONFIG.wizard;
    switch (this.movementMode) {
      case 'sneak': return cfg.speedSneak;
      case 'run':   return cfg.speedRun;
      default:      return cfg.speedWalk;
    }
  }

  _drawFacingIndicator() {
    // Короткая линия от центра в сторону facing — чуть выходит за круг.
    const r = this._radius;
    const lineLen = r + 6;
    this._facingGfx.clear();
    this._facingGfx.lineStyle(2, GAME_CONFIG.colors.wizardOutline, 1);
    this._facingGfx.lineBetween(
      0, 0,
      this.facing.x * lineLen,
      this.facing.y * lineLen,
    );
  }

  _drawCastRing() {
    // Жёлтое кольцо зарядки вокруг волшебника (визуал каста).
    const r = this._radius + 6;
    this._castRing.clear();
    this._castRing.lineStyle(3, GAME_CONFIG.colors.spellCharge, 0.9);
    this._castRing.strokeCircle(0, 0, r);
  }
}
