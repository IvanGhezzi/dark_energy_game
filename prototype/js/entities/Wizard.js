// ===== Wizard — игровая сущность волшебника =====
// Управляется игроком: WASD или стрелки, Shift = крадётся, Alt/Ctrl = бежит.
// Визуал — четырёхнаправленный Assassin со своими анимациями для покоя,
// ходьбы, бега, атаки/каста, получения урона и смерти.
//
// Публичный API (используется другими системами — каст, AI стражи):
//   wizard.x, wizard.y          — координаты контейнера
//   wizard.movementMode         — 'sneak' | 'walk' | 'run'
//   wizard.facing               — { x, y } единичный вектор последнего направления
//   wizard.canMove              — bool, при false update() игнорирует ввод
//   wizard.setCastingMode(bool) — переключает каст: блокирует движение
//                                 и рисует жёлтое кольцо зарядки

import { GAME_CONFIG } from '../config.js';

const WIZARD_DIRECTIONS = ['front', 'back', 'left', 'right'];
const WIZARD_DISPLAY_SIZE = 112;
const IDLE_BLINK_MIN_MS = 2500;
const IDLE_BLINK_MAX_MS = 5000;

const ANIMATION_DEFINITIONS = {
  idle:         { texture: 'idle',          frames: 16, frameRate: 8,  repeat: -1 },
  idleBlinking: { texture: 'idle-blinking', frames: 16, frameRate: 12, repeat: 0  },
  walking:      { texture: 'walking',       frames: 20, frameRate: 14, repeat: -1 },
  running:      { texture: 'running',       frames: 12, frameRate: 18, repeat: -1 },
  attacking:    { texture: 'attacking',     frames: 10, frameRate: 16, repeat: -1 },
  hurt:         { texture: 'hurt',          frames: 10, frameRate: 16, repeat: 0  },
};

export class Wizard extends Phaser.GameObjects.Container {
  constructor(scene, x, y) {
    super(scene, x, y);
    scene.add.existing(this);

    // ----- Состояние -----
    this.movementMode = 'walk';
    this.facing = { x: 0, y: 1 };       // по умолчанию смотрит вниз
    this.canMove = true;
    this._isCasting = false;
    this._direction = 'front';
    this._visualState = 'idle';
    this._lockedState = null;
    this._actionComplete = null;
    this._idleBlinkAt = 0;

    // ----- Этап 3: невидимость (заклинание Invisibility) -----
    // SpellSystem выставляет invisibleUntil = scene.time.now + 5000,
    // Guard._canSeeWizard() проверяет isInvisible() и пропускает детект.
    this.invisibleUntil = 0;

    const r = GAME_CONFIG.sizes.wizard;
    this._radius = r;

    // ----- Визуал: 4 направления, отдельные состояния -----
    // Точка контейнера остаётся у ног персонажа: так старая физика,
    // коллизии, дистанции заклинаний и слежение камеры не меняются.
    this._createAnimations(scene);
    this._sprite = scene.add.sprite(0, 0, 'assassin-front-idle', 0);
    this._sprite.setOrigin(0.5, 0.8);
    this._sprite.setDisplaySize(WIZARD_DISPLAY_SIZE, WIZARD_DISPLAY_SIZE);
    this._sprite.on(Phaser.Animations.Events.ANIMATION_COMPLETE,
      (animation) => this._onAnimationComplete(animation));
    this.add(this._sprite);
    this._scheduleIdleBlink();
    this._playAnimation('idle');

    // ----- Кольцо зарядки заклинания (по умолчанию скрыто) -----
    this._castRing = scene.add.graphics();
    this._castRing.setVisible(false);
    this.add(this._castRing);

    // Размер контейнера — чтобы корректно работала камера/глубина
    this.setSize(r * 2, r * 2);
    this.setDepth(1);

    // ----- Физика: arcade body на контейнере -----
    scene.physics.add.existing(this);
    /** @type {Phaser.Physics.Arcade.Body} */
    const body = this.body;
    body.setCircle(r, 0, -r);           // по X центрирован, по Y расположен над точкой ног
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

    if (this._lockedState) {
      body.setVelocity(0, 0);
      return;
    }

    if (!this.canMove) {
      body.setVelocity(0, 0);
      this._syncAnimation(false);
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
      }
      this._direction = this._directionFromInput(dx, dy);
      this._syncAnimation(true);
    } else {
      body.setVelocity(0, 0);
      this._syncAnimation(false);
      this._maybePlayIdleBlink();
    }
  }

  // ===== Публичный метод: жив ли сейчас эффект невидимости? =====
  // Сравниваем по времени сцены — корректно при паузе/смене сцен.
  isInvisible() {
    const now = (this.scene && this.scene.time) ? this.scene.time.now : 0;
    return now < (this.invisibleUntil || 0);
  }

  getInteractionBounds(padding = 0) {
    if (!this._sprite || typeof this._sprite.getBounds !== 'function') {
      const r = this._radius + padding;
      return new Phaser.Geom.Rectangle(this.x - r, this.y - r, r * 2, r * 2);
    }
    const b = this._sprite.getBounds();
    return new Phaser.Geom.Rectangle(
      b.x - padding,
      b.y - padding,
      b.width + padding * 2,
      b.height + padding * 2,
    );
  }

  // ===== Публичный метод: переключение режима каста =====
  setCastingMode(isCasting) {
    this._isCasting = !!isCasting;
    this.canMove = !this._isCasting && !this._lockedState;

    if (this._isCasting) {
      this._drawCastRing();
      this._castRing.setVisible(true);
      // Останавливаем тело сразу, чтобы не «проскальзывало»
      if (this.body) this.body.setVelocity(0, 0);
      this._syncAnimation(false);
    } else {
      this._castRing.clear();
      this._castRing.setVisible(false);
      this._syncAnimation(false);
    }
  }

  // Короткая реакция на поимку/урон. Callback вызывается после последнего кадра.
  playHurt(onComplete = null) {
    if (this._lockedState === 'dying') return;
    this._lockedState = 'hurt';
    this._actionComplete = onComplete;
    this.canMove = false;
    if (this.body) this.body.setVelocity(0, 0);
    this._playAnimation('hurt', true);
  }

  // Подготовлено для будущей механики смерти; состояние остаётся заблокированным.
  playDeath(onComplete = null) {
    this._lockedState = 'dying';
    this._actionComplete = onComplete;
    this.canMove = false;
    if (this.body) this.body.setVelocity(0, 0);
    this._sprite.play('wizard-dying', true);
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

  _createAnimations(scene) {
    for (const direction of WIZARD_DIRECTIONS) {
      for (const [state, definition] of Object.entries(ANIMATION_DEFINITIONS)) {
        // В паке нет отдельного моргания для вида со спины.
        if (direction === 'back' && state === 'idleBlinking') continue;

        const key = this._animationKey(direction, state);
        if (scene.anims.exists(key)) continue;

        const texture = `assassin-${direction}-${definition.texture}`;
        scene.anims.create({
          key,
          frames: scene.anims.generateFrameNumbers(texture, {
            start: 0,
            end: definition.frames - 1,
          }),
          frameRate: definition.frameRate,
          repeat: definition.repeat,
        });
      }
    }

    if (!scene.anims.exists('wizard-dying')) {
      scene.anims.create({
        key: 'wizard-dying',
        frames: scene.anims.generateFrameNumbers('assassin-dying', {
          start: 0,
          end: 9,
        }),
        frameRate: 12,
        repeat: 0,
      });
    }
  }

  _animationKey(direction, state) {
    return `wizard-${direction}-${state}`;
  }

  _directionFromInput(dx, dy) {
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);

    if (absX > absY) return dx < 0 ? 'left' : 'right';
    if (absY > absX) return dy < 0 ? 'back' : 'front';

    // На диагонали сохраняем текущую ось, чтобы персонаж не дёргался
    // между двумя направлениями при одновременном нажатии клавиш.
    if (this._direction === 'left' || this._direction === 'right') {
      return dx < 0 ? 'left' : 'right';
    }
    return dy < 0 ? 'back' : 'front';
  }

  _syncAnimation(isMoving) {
    if (!this._sprite || this._lockedState) return;

    let state = 'idle';
    if (this._isCasting) {
      state = 'attacking';
    } else if (isMoving) {
      state = this.movementMode === 'run' ? 'running' : 'walking';
    }

    const currentKey = this._sprite.anims.currentAnim?.key;
    const blinkKey = this._animationKey(this._direction, 'idleBlinking');
    if (state === 'idle' && currentKey === blinkKey) return;

    this._visualState = state;
    this._sprite.anims.timeScale = this.movementMode === 'sneak' ? 0.65 : 1;
    this._playAnimation(state);
  }

  _playAnimation(state, force = false) {
    if (!this._sprite) return;
    const key = this._animationKey(this._direction, state);
    if (force || this._sprite.anims.currentAnim?.key !== key) {
      this._sprite.play(key, true);
    }
  }

  _scheduleIdleBlink() {
    const delay = Phaser.Math.Between(IDLE_BLINK_MIN_MS, IDLE_BLINK_MAX_MS);
    this._idleBlinkAt = this.scene.time.now + delay;
  }

  _maybePlayIdleBlink() {
    if (this._direction === 'back' || this._visualState !== 'idle') return;
    if (this.scene.time.now < this._idleBlinkAt) return;
    this._sprite.play(this._animationKey(this._direction, 'idleBlinking'), true);
  }

  _onAnimationComplete(animation) {
    if (!animation) return;

    if (animation.key.endsWith('-idleBlinking')) {
      this._visualState = 'idle';
      this._scheduleIdleBlink();
      this._playAnimation('idle', true);
      return;
    }

    if (this._lockedState === 'hurt' && animation.key.endsWith('-hurt')) {
      const onComplete = this._actionComplete;
      this._actionComplete = null;
      this._lockedState = null;
      this.canMove = !this._isCasting;
      this._syncAnimation(false);
      if (onComplete) onComplete();
      return;
    }

    if (this._lockedState === 'dying' && animation.key === 'wizard-dying') {
      const onComplete = this._actionComplete;
      this._actionComplete = null;
      if (onComplete) onComplete();
    }
  }

  _drawCastRing() {
    // Жёлтое кольцо зарядки вокруг волшебника (визуал каста).
    const r = this._radius + 6;
    this._castRing.clear();
    this._castRing.lineStyle(3, GAME_CONFIG.colors.spellCharge, 0.9);
    this._castRing.strokeCircle(0, 0, r);
  }
}
