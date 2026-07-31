// ===== Guard — стражник города =====
// Патрулирует заданный маршрут, видит волшебника в конусе зрения,
// преследует и пытается схватить. При успехе бросает событие 'wizard-caught'.
//
// Визуал — четырёхнаправленные спрайтовые циклы ходьбы, погони и атаки.
// Сам страж собран в Phaser.Container, а конус зрения рисуется отдельным
// Graphics-объектом в МИРОВЫХ координатах (направление конуса не зависит
// от поворота контейнера и проще пересчитывается каждый кадр).
//
// Конечный автомат состояний:
//   'patrol'    — движение между waypoints, пауза в каждой точке
//   'chase'     — преследование волшебника по прямой
//   'capturing' — стоит вплотную к волшебнику, копит таймер захвата
//   'returning' — возврат к ближайшей точке маршрута
//
// Публичный API:
//   guard.x, guard.y    — координаты контейнера
//   guard.state         — текущее состояние FSM
//   guard.facing        — { x, y } единичный вектор взгляда
//   guard.update(t,dt)  — вызывается из CityScene.update

import { GAME_CONFIG } from '../config.js';
import { gameState } from '../gameState.js';

const ENEMY_DISPLAY_SIZE = 112;

export class Guard extends Phaser.GameObjects.Container {
  constructor(scene, waypoints, cfg = GAME_CONFIG.guard, patrolConstraint = null) {
    // Стартуем в первой точке маршрута.
    const start = waypoints[0];
    super(scene, start.x, start.y);
    scene.add.existing(this);

    this.scene = scene;

    // ----- Конфиг класса (для подклассов — Priest/Mage) -----
    // Хранится в инстансе, чтобы общая логика читала параметры
    // именно своего типа врага, а не всегда GAME_CONFIG.guard.
    this._cfg = cfg;

    // ----- Маршрут -----
    this._waypoints = waypoints.slice();
    this._wpIndex = 0;
    this._patrolConstraint = patrolConstraint;

    // ----- Состояние FSM -----
    this.state = 'patrol';
    this.facing = { x: 0, y: 1 };       // по умолчанию смотрит вниз
    this._pauseUntil = 0;               // ms (scene time)
    this._captureElapsed = 0;           // ms, набранное время захвата
    this._lostSightSince = 0;           // ms времени, когда последний раз видели цель
    this._alertUntil = 0;                // общая тревога от свидетеля
    this._navPath = [];
    this._navIndex = 0;
    this._navGoal = null;
    this._navRefreshAt = 0;
    this._lastProgressPos = { x: start.x, y: start.y };
    this._progressCheckAt = 0;
    this._lastNonAlleyPos = { x: start.x, y: start.y };
    this._direction = 'front';
    this._visualState = null;

    // ----- Множитель скорости от AlarmManager (level effects) -----
    // Используется в _updatePatrol/_updateChase/_updateReturning при выставлении
    // velocity. Базовые скорости (speedPatrol/speedChase) лежат в _cfg и не меняются.
    this._speedMul = 1.0;

    const r = GAME_CONFIG.sizes.guard;
    this._radius = r;
    const side = r * 2;

    // ----- Визуал: вынесен в виртуальный метод, чтобы подклассы
    // могли заменить тело и подпись, не трогая остальной конструктор.
    this._buildVisual(scene, r, side);

    // Размер контейнера — для камеры/глубины.
    this.setSize(side, side);
    this.setDepth(1);

    // ----- Конус зрения — ОТДЕЛЬНЫЙ объект в мировых координатах -----
    // Не вкладываем в контейнер: направление конуса меняется независимо,
    // и проще каждый кадр перерисовывать его в абсолютных координатах.
    this._coneGfx = scene.add.graphics();
    this._coneGfx.setDepth(0);          // под стражем, но над фоном

    // ----- Физика: arcade body на контейнере -----
    scene.physics.add.existing(this);
    /** @type {Phaser.Physics.Arcade.Body} */
    const body = this.body;
    body.setSize(side, side);
    body.setOffset(0, -r);              // по X центрирован, по Y расположен над точкой ног
    body.setCollideWorldBounds(true);
  }

  // ===== Визуал Guard/Priest =====
  // Mage по-прежнему переопределяет этот метод своей программерской графикой.
  _buildVisual(scene) {
    const prefix = this._animationPrefix();
    this._sprite = scene.add.sprite(0, 0, `${prefix}-front-walking`, 0);
    this._sprite.setOrigin(0.5, 0.82);
    this._sprite.setDisplaySize(ENEMY_DISPLAY_SIZE, ENEMY_DISPLAY_SIZE);
    this.add(this._sprite);
    this._playVisualState('walking');
  }

  _animationPrefix() {
    return 'guard';
  }

  // ===== Главный апдейт (вызывается из CityScene.update) =====
  update(time, delta) {
    /** @type {Phaser.Physics.Arcade.Body} */
    const body = this.body;
    if (!body) return;

    this._restoreIfInsideAlley(body);
    const wizard = this.scene.entities?.wizard;
    if ((this.state === 'chase' || this.state === 'capturing')
        && wizard && this._isPosInAlley(wizard.x, wizard.y)) {
      body.setVelocity(0, 0);
      this._enterReturning();
    }

    // ----- Диспетчер состояний -----
    switch (this.state) {
      case 'patrol':    this._updatePatrol(time, body); break;
      case 'chase':     this._updateChase(time, body); break;
      case 'capturing': this._updateCapturing(time, delta, body); break;
      case 'returning': this._updateReturning(time, body); break;
    }

    this._stopBeforeAlley(delta, body);
    this._recoverIfStuck(time, body);
    this._syncAnimation(body);

    // ----- Конус зрения — каждый кадр заново -----
    this._drawVisionCone();
  }

  // ===== Состояние: patrol =====
  _updatePatrol(time, body) {
    // На паузе у waypoint — стоим, проверяя зрение.
    if (time < this._pauseUntil) {
      body.setVelocity(0, 0);
      if (this._canSeeWizard()) this._enterChase();
      return;
    }

    // ----- Safety net: текущая позиция стража попала в переулок -----
    // Если впервые — advance, и ставим grace-период 2.5 сек, в течение
    // которого этот check skip-ается, чтобы стража успел физически
    // выйти из переулка к новому waypoint (иначе дёргается на 1 пиксель).
    if (this._isPosInAlley(this.x, this.y)) {
      if (!this._alleyGraceUntil || time >= this._alleyGraceUntil) {
        this._advanceWaypointSkippingAlleys();
        this._alleyGraceUntil = time + 2500;
      }
    } else if (this._alleyGraceUntil && time >= this._alleyGraceUntil) {
      // Вышел из переулка — сбросим grace.
      this._alleyGraceUntil = 0;
    }

    // ----- Перед движением: пропустить waypoint, если он в переулке -----
    // Эту проверку делаем только когда grace неактивен, чтобы не
    // конкурировать с safety net выше.
    if (!this._alleyGraceUntil && this._isWaypointInAlley(this._wpIndex)) {
      this._advanceWaypointSkippingAlleys();
    }

    const wp = this._waypoints[this._wpIndex];
    const dx = wp.x - this.x;
    const dy = wp.y - this.y;
    const dist = Math.hypot(dx, dy);

    // Прибыли в текущую точку — пауза, переход к следующей.
    if (dist < 8) {
      this._wpIndex = (this._wpIndex + 1) % this._waypoints.length;
      this._navPath = [];
      this._navIndex = 0;
      this._navRefreshAt = 0;
      return;
    }

    // Идём к точке.
    const speed = this._cfg.speedPatrol * this._speedMul;
    this._moveToward(wp.x, wp.y, speed, body, time);

    // Каждый тик — проверка зрения.
    if (this._canSeeWizard()) this._enterChase();
  }

  // ===== Хелперы маршрута: фильтрация переулков (только для патруля) =====

  // Точка лежит в переулке? (через scene.isInAlley с защитой).
  _isPosInAlley(x, y) {
    const scene = this.scene;
    return !!(scene && typeof scene.isInAlley === 'function' && scene.isInAlley(x, y));
  }

  _restoreIfInsideAlley(body) {
    if (this._isPosInAlley(this.x, this.y)) {
      body.reset(this._lastNonAlleyPos.x, this._lastNonAlleyPos.y);
      body.setVelocity(0, 0);
      this.state = 'returning';
      return;
    }
    this._lastNonAlleyPos = { x: this.x, y: this.y };
  }

  _stopBeforeAlley(delta, body) {
    const dt = Math.max(0.016, delta / 1000);
    const nextX = this.x + body.velocity.x * dt;
    const nextY = this.y + body.velocity.y * dt;
    if (!this._isPosInAlley(nextX, nextY)) return;

    body.setVelocity(0, 0);
    if (this.state === 'patrol' || this.state === 'returning') {
      this._advanceWaypointSkippingAlleys();
    } else if (this.state === 'chase') {
      // У входа в переулок враг теряет цель и возвращается к маршруту.
      this._enterReturning();
    }
  }

  // Waypoint по индексу — в переулке?
  _isWaypointInAlley(idx) {
    const wp = this._waypoints[idx];
    if (!wp) return false;
    return this._isPosInAlley(wp.x, wp.y);
  }

  // Перебираем точки маршрута, пропуская те, что в переулке.
  // Защита от бесконечного цикла: не больше N итераций (если все точки
  // оказались в переулках — что не должно случаться, AlarmManager фильтрует —
  // оставляем текущий индекс и выходим).
  _advanceWaypointSkippingAlleys() {
    const n = this._waypoints.length;
    if (n === 0) return;
    for (let i = 0; i < n; i++) {
      this._wpIndex = (this._wpIndex + 1) % n;
      if (!this._isWaypointInAlley(this._wpIndex)) return;
    }
    // Все точки в переулках — fallback: оставляем индекс как есть.
  }

  // ===== Состояние: chase =====
  _updateChase(time, body) {
    // Этап 3: если активен фантом-двойник — преследуем его, а не волшебника.
    // _canSeeWizard() в это время вернёт false для настоящего волшебника,
    // поэтому повторного входа в chase из патруля не будет, пока активна
    // подмена. Ниже же — если уже в chase, просто двигаемся к decoy.
    const decoy = this.scene._wizardDecoy;
    const wizard = (decoy && decoy.active !== false) ? decoy : this.scene.entities.wizard;
    if (!wizard) {
      this._enterReturning();
      return;
    }

    const dx = wizard.x - this.x;
    const dy = wizard.y - this.y;
    const dist = Math.hypot(dx, dy);

    // Достаточно близко — переходим к захвату.
    // Исключение: если цель — фантом-двойник, не захватываем (он пропадает сам).
    if (dist <= this._cfg.captureRadius) {
      if (decoy && wizard === decoy) {
        body.setVelocity(0, 0);
      } else {
        this._enterCapturing(body);
      }
      return;
    }

    // Двигаемся к волшебнику.
    const speed = this._cfg.speedChase * this._speedMul;
    this._moveToward(wizard.x, wizard.y, speed, body, time);

    // Потеря из вида: если не видим — копим таймер «забивания».
    // ВАЖНО: если волшебник крадётся (sneak), стражник теряет его быстро,
    // даже если расстояние небольшое — иначе sneak бесполезен в chase.
    const seen = this._canSeeWizard();
    const respondingToAlert = time < this._alertUntil;
    const visionRange = this._cfg.visionRange;
    const wizardSneaking = wizard.movementMode === 'sneak';
    if (seen) {
      this._lostSightSince = 0;
    } else if (!respondingToAlert) {
      // sneak — терять цель сразу при выходе из конуса/range; в обычном
      // случае — только если очень далеко (старая логика).
      const shouldStartLoss = wizardSneaking || (dist > visionRange * 1.4);
      if (shouldStartLoss) {
        if (this._lostSightSince === 0) {
          this._lostSightSince = time;
        } else if (time - this._lostSightSince > (wizardSneaking ? 1000 : 2000)) {
          this._enterReturning();
        }
      } else {
        this._lostSightSince = 0;
      }
    }
  }

  // ===== Состояние: capturing =====
  _updateCapturing(time, delta, body) {
    body.setVelocity(0, 0);

    const wizard = this.scene.entities.wizard;
    if (!wizard) {
      this._enterReturning();
      return;
    }

    const dx = wizard.x - this.x;
    const dy = wizard.y - this.y;
    const dist = Math.hypot(dx, dy);

    // Жертва выскользнула — обратно в погоню, таймер сбрасываем.
    if (dist > this._cfg.captureRadius) {
      this._captureElapsed = 0;
      this.state = 'chase';
      return;
    }

    // Копим время захвата.
    this._captureElapsed += delta;
    if (this._captureElapsed >= this._cfg.captureTime) {
      this.scene.events.emit('wizard-caught', { guard: this });
      this._captureElapsed = 0;
      this._enterReturning();
    }
  }

  // ===== Состояние: returning =====
  _updateReturning(time, body) {
    const wp = this._waypoints[this._wpIndex];
    const dx = wp.x - this.x;
    const dy = wp.y - this.y;
    const dist = Math.hypot(dx, dy);

    // Вернулись — продолжаем патруль.
    if (dist < 8) {
      this.state = 'patrol';
      this._wpIndex = (this._wpIndex + 1) % this._waypoints.length;
      this._navPath = [];
      this._navIndex = 0;
      this._navRefreshAt = 0;
      return;
    }

    const speed = this._cfg.speedPatrol * this._speedMul;
    this._moveToward(wp.x, wp.y, speed, body, time);

    // По дороге назад тоже зыркаем по сторонам — вдруг снова заметим.
    if (this._canSeeWizard()) this._enterChase();
  }

  // ===== Переходы между состояниями =====

  _enterChase() {
    this.state = 'chase';
    this._lostSightSince = 0;
  }

  alertToWizard() {
    this._alertUntil = this.scene.time.now + 12000;
    this._navPath = [];
    this._navIndex = 0;
    this._navGoal = null;
    this._enterChase();
  }

  _moveToward(targetX, targetY, speed, body, time) {
    const goalChanged = !this._navGoal
      || Phaser.Math.Distance.Between(targetX, targetY, this._navGoal.x, this._navGoal.y) > 28;
    let waypoint = this._navPath[this._navIndex];
    if (waypoint && Phaser.Math.Distance.Between(this.x, this.y, waypoint.x, waypoint.y) < 14) {
      this._navIndex++;
      waypoint = this._navPath[this._navIndex];
    }
    if (goalChanged || !waypoint || time >= this._navRefreshAt) {
      this._navGoal = { x: targetX, y: targetY };
      const pointAllowed = this.state === 'patrol' || this.state === 'returning'
        ? this._patrolConstraint
        : null;
      this._navPath = typeof this.scene.findNavigationPath === 'function'
        ? this.scene.findNavigationPath(
          this.x, this.y, targetX, targetY, this._radius + 4, true, pointAllowed,
        )
        : [{ x: targetX, y: targetY }];
      if (!this._navPath.length && typeof this.scene.findSafeRoamStep === 'function') {
        const step = this.scene.findSafeRoamStep(
          this.x, this.y, this._radius + 3, true, pointAllowed,
        );
        if (step) this._navPath = [step];
      }
      this._navIndex = 0;
      waypoint = this._navPath[0];
      this._navRefreshAt = time + (this.state === 'chase' ? 700 : 1400);
    }
    const p = waypoint;
    if (!p) {
      body.setVelocity(0, 0);
      this._navRefreshAt = 0;
      return;
    }
    const dx = p.x - this.x;
    const dy = p.y - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 0.001) {
      body.setVelocity(0, 0);
      return;
    }
    const nx = dx / dist;
    const ny = dy / dist;
    body.setVelocity(nx * speed, ny * speed);
    this.facing = { x: nx, y: ny };
  }

  _recoverIfStuck(time, body) {
    if (this.state === 'capturing' || time < this._pauseUntil) {
      this._progressCheckAt = time + 650;
      this._lastProgressPos = { x: this.x, y: this.y };
      return;
    }
    if (time < this._progressCheckAt) return;
    const moved = Phaser.Math.Distance.Between(
      this.x, this.y, this._lastProgressPos.x, this._lastProgressPos.y,
    );
    this._lastProgressPos = { x: this.x, y: this.y };
    this._progressCheckAt = time + 650;
    if (moved < 5) {
      this._navPath = [];
      this._navIndex = 0;
      this._navRefreshAt = 0;
      if (this.state === 'patrol' || this.state === 'returning') {
        this._advanceWaypointSkippingAlleys();
      }
    }
  }

  _enterCapturing(body) {
    this.state = 'capturing';
    this._captureElapsed = 0;
    body.setVelocity(0, 0);
  }

  _enterReturning() {
    this.state = 'returning';
    this._lostSightSince = 0;
    this._captureElapsed = 0;
    // Цель возврата — ближайшая точка маршрута.
    let bestI = 0;
    let bestD = Infinity;
    for (let i = 0; i < this._waypoints.length; i++) {
      const wp = this._waypoints[i];
      const ddx = wp.x - this.x;
      const ddy = wp.y - this.y;
      const d = ddx * ddx + ddy * ddy;
      if (d < bestD) { bestD = d; bestI = i; }
    }
    this._wpIndex = bestI;
  }

  // ===== Публичная обёртка для системы каста =====
  // CaptureSystem использует тот же тест зрения, чтобы не дублировать геометрию.
  // Возвращает true, если страж в данный момент видит волшебника.
  canSeeWizardForSpell() {
    return this._canSeeWizard();
  }

  // ===== Публичный API: множитель скорости =====
  // Вызывает AlarmManager при изменении уровня тревоги. Хранится в инстансе
  // и применяется в _updatePatrol/_updateChase/_updateReturning при выставлении
  // velocity (умножается на _cfg.speedPatrol/Chase). Подклассы Priest/Mage
  // наследуют автоматически — отдельной реализации им не нужно.
  setSpeedMul(mul) {
    this._speedMul = (typeof mul === 'number' && mul > 0) ? mul : 1.0;
  }

  // ===== Публичный API: «забыть» волшебника =====
  // Используется заклинанием forgetGuard. Сбрасывает FSM в patrol И
  // даёт врагу 5-секундный иммунитет «не вижу волшебника» — иначе он
  // в следующем тике снова обнаружит цель и продолжит погоню.
  // Подклассы (Priest/Mage) наследуют автоматически.
  forgetWizard() {
    this.state = 'patrol';
    this._captureElapsed = 0;
    this._lostSightSince = 0;
    this._pauseUntil = this.scene.time.now + 400;
    this._forgetUntil = this.scene.time.now + 5000; // 5 сек слепоты
    if (this.body) this.body.setVelocity(0, 0);
  }

  // ===== Детекция волшебника =====
  _canSeeWizard() {
    // ----- Этап 3: иммунитет после «Забыть» -----
    // 5 секунд после применения заклинания этот враг просто не видит
    // волшебника, что бы тот ни делал.
    if (this._forgetUntil && this.scene.time.now < this._forgetUntil) {
      return false;
    }

    // ----- Этап 4: на низкой тревоге (<3) обычная ходьба не подозрительна -----
    // Священник и Маг переопределяют _ignoresWalking (они всегда подозрительные).
    // Бегущий волшебник всегда привлекает внимание; крадущийся учитывается
    // через sneak-модификатор ниже.
    if (this._ignoresWalking()) {
      const wz = this.scene.entities.wizard;
      const lvl = gameState.alarmLevel || 0;
      if (wz && wz.movementMode === 'walk' && lvl < 3
          && !this.scene._wizardIsCasting) {
        return false;
      }
    }

    // ----- Этап 3: фантом-двойник -----
    // Пока активен фантом — он притягивает внимание стражи. Настоящий
    // волшебник «исчезает», вместо него под детект попадает фантом
    // (используется тем же тестом конуса/дальности).
    const decoy = this.scene._wizardDecoy;
    const target = (decoy && decoy.active !== false) ? decoy
                                                     : this.scene.entities.wizard;
    if (!target) return false;

    // ----- Этап 3: невидимость -----
    // Заклинание Invisibility: волшебник полностью пропадает из детекта
    // на время эффекта. Применяется только к настоящему волшебнику —
    // фантом всегда видим (decoy выбирается выше).
    if (target === this.scene.entities.wizard &&
        typeof target.isInvisible === 'function' && target.isInvisible()) {
      return false;
    }

    // Базовая дальность.
    let range = this._cfg.visionRange;

    // Тёмный переулок — полноценное укрытие. Враг не входит туда и не видит
    // находящуюся внутри цель даже через открытый вход.
    if (this.scene.isInAlley && this.scene.isInAlley(target.x, target.y)) {
      return false;
    }

    // Крадущийся волшебник — модификатор зависит от типа врага
    // (Guard: 0.5, Priest: 1.0, Mage: 0.7). Фантом по умолчанию не крадётся.
    if (target.movementMode === 'sneak') {
      range *= this._sneakModifier(target);
    }

    const dx = target.x - this.x;
    const dy = target.y - this.y;
    const dist = Math.hypot(dx, dy);
    if (dist > range) return false;
    if (dist < 0.0001) return true;     // цель внутри стража — точно видит

    // Проверка угла между facing и направлением на цель.
    const targetAngle = Math.atan2(dy, dx);
    const facingAngle = Math.atan2(this.facing.y, this.facing.x);
    let diff = targetAngle - facingAngle;
    // Нормализация в диапазон [-PI, PI].
    while (diff >  Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;

    const halfAngle = this._cfg.visionAngle * 0.5;
    if (Math.abs(diff) > halfAngle) return false;

    if (this.scene.hasLineOfSight &&
        !this.scene.hasLineOfSight(this.x, this.y, target.x, target.y)) {
      return false;
    }

    return true;
  }

  // ===== Хуки для подклассов =====

  // Множитель дальности при крадущемся волшебнике. Стражник видит
  // крадущегося хуже (×0.4 — было 0.5, усилено по фидбэку); священник —
  // насквозь (×1.0); маг — ×0.7.
  _sneakModifier(/* wizard */) {
    return 0.4;
  }

  // Этап 4: игнорировать обычную ходьбу при тревоге <3.
  // По умолчанию — да (стражник). Священник и Маг — возвращают false.
  _ignoresWalking() {
    return true;
  }

  // ===== Спрайтовая анимация =====

  _syncAnimation(body) {
    if (!this._sprite) return;

    const moving = Math.abs(body.velocity.x) > 0.01
      || Math.abs(body.velocity.y) > 0.01;
    this._direction = this._directionFromFacing();

    if (this.state === 'capturing') {
      this._playVisualState('attacking');
      return;
    }

    if (!moving) {
      this._visualState = null;
      this._sprite.anims.stop();
      return;
    }

    this._playVisualState(this.state === 'chase' ? 'running' : 'walking');
  }

  _playVisualState(state) {
    if (!this._sprite) return;
    const key = `${this._animationPrefix()}-${this._direction}-${state}`;
    if (this._visualState === key && this._sprite.anims.isPlaying) return;
    this._visualState = key;
    this._sprite.play(key, true);
  }

  _directionFromFacing() {
    const x = this.facing.x;
    const y = this.facing.y;
    const absX = Math.abs(x);
    const absY = Math.abs(y);

    if (absX > absY) return x < 0 ? 'left' : 'right';
    if (absY > absX) return y < 0 ? 'back' : 'front';
    if (this._direction === 'left' || this._direction === 'right') {
      return x < 0 ? 'left' : 'right';
    }
    return y < 0 ? 'back' : 'front';
  }

  // Цвет конуса зрения. Подклассы возвращают свой цвет из GAME_CONFIG.colors.
  _visionConeColor() {
    return GAME_CONFIG.colors.guardVisionCone;
  }

  // ===== Отрисовка конуса зрения =====
  _drawVisionCone() {
    const g = this._coneGfx;
    g.clear();

    // Эффективная дальность для отображения — берём базовую,
    // не пересчитываем по переулку/крадущемуся (это «потенциал» зрения).
    const range = this._cfg.visionRange;
    const halfAngle = this._cfg.visionAngle * 0.5;
    const facingAngle = Math.atan2(this.facing.y, this.facing.x);

    // Каждый луч обрезается ближайшей стеной. Благодаря этому визуальный
    // сектор и фактическая проверка зрения используют одну геометрию.
    const segments = 36;
    const points = [this.x, this.y];
    for (let i = 0; i <= segments; i++) {
      const a = facingAngle - halfAngle + (2 * halfAngle) * (i / segments);
      const rayRange = this.scene.getRaycastDistance
        ? this.scene.getRaycastDistance(this.x, this.y, a, range)
        : range;
      points.push(this.x + Math.cos(a) * rayRange);
      points.push(this.y + Math.sin(a) * rayRange);
    }

    g.fillStyle(this._visionConeColor(), 0.18);
    g.beginPath();
    g.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) {
      g.lineTo(points[i], points[i + 1]);
    }
    g.closePath();
    g.fillPath();
  }
}

// ===== Утилита: расставить N стражей по маршрутам =====
// patrols — массив маршрутов: [ [{x,y},{x,y},...], [{x,y},...], ... ]
// Возвращает массив созданных Guard.
export function spawnGuards(scene, patrols, patrolConstraints = []) {
  const created = [];
  for (let i = 0; i < patrols.length; i++) {
    const guard = new Guard(scene, patrols[i], GAME_CONFIG.guard, patrolConstraints[i] || null);
    scene.entities.guards.add(guard);
    created.push(guard);
  }
  return created;
}
