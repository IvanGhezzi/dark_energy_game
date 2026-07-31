// ===== AlarmManager — система тревоги ночного цикла =====
// Управляет уровнем тревоги (0..maxLevel) и составом стражи в городе.
//
// Обязанности:
//   - На старте ночи выставляет gameState.alarmLevel из baseLevelByTotal
//     по числу всего пойманных за игру (totalCaptured).
//   - Спавнит врагов (Guard/Priest/Mage) согласно effects[level].
//   - Слушает события поднимающие тревогу:
//       'witness-reported'  — мужчина-свидетель добежал до стражи (+deltaOnWitness)
//       'wizard-caught'     — волшебника поймали (+deltaOnCaught)
//       'citizen-captured'  — жертву утащили (через disappearanceDelayMs +deltaOnDisappearance)
//   - Ограничивает уровень maxLevel.
//   - Применяет эффекты уровня на стражу (guardSpeedMul) и на скорость рассвета
//     (через scene._dawnSpeedMul, читается HUDController).
//
// Уровень внутри хранится как float (для дельт по 0.3), а в gameState.alarmLevel
// и в HUD кладётся floor-rounded int 0..5 (HUDController._refreshAlarm берёт его).
//
// Спавн всех врагов идёт в общую группу scene.entities.guards — CaptureSystem
// уже итерирует её для canSeeWizardForSpell(), так что Priest/Mage детекция
// заработает «из коробки».

import { GAME_CONFIG } from '../config.js';
import { gameState } from '../gameState.js';
import { spawnGuards } from '../entities/Guard.js';
import { spawnPriests } from '../entities/Priest.js';
import { spawnMages } from '../entities/Mage.js';

export class AlarmManager {
  constructor(scene) {
    this.scene = scene;

    // Float-уровень внутри (gameState.alarmLevel — int).
    this._levelFloat = 0;

    // Подписки сохраняем в полях, чтобы корректно отписаться при shutdown.
    this._onWitness = (data) => {
      this.alertAllGuards(data);
      this.bump(GAME_CONFIG.alarm.deltaOnWitness, 'witness');
    };
    this._onCaught = (data) => {
      this.bump(GAME_CONFIG.alarm.deltaOnCaught, 'caught');
    };
    this._onCitizenCaptured = (data) => {
      // Пропажа замечается не сразу — через disappearanceDelayMs.
      const delay = GAME_CONFIG.alarm.disappearanceDelayMs;
      // delayedCall безопасен: при shutdown сцены таймеры удаляются.
      scene.time.delayedCall(delay, () => {
        this.bump(GAME_CONFIG.alarm.deltaOnDisappearance, 'disappearance');
      });
    };
    this._onCaptureSpotted = (data) => {
      this.alertAllGuards(data);
      this.bump(GAME_CONFIG.alarm.deltaOnWitness, 'capture-spotted');
    };

    scene.events.on('witness-reported', this._onWitness);
    scene.events.on('capture-spotted', this._onCaptureSpotted);
    scene.events.on('wizard-caught', this._onCaught);
    scene.events.on('citizen-captured', this._onCitizenCaptured);

    // Снятие подписок при выходе из сцены.
    scene.events.once('shutdown', () => this._teardown());

    // Инициализация: базовый уровень из totalCaptured + спавн врагов.
    this.applyBaseLevelFromTotal();
    this.spawnEnemiesForLevel();
  }

  // ===== Установка базового уровня из totalCaptured =====
  applyBaseLevelFromTotal() {
    const total = gameState.totalCaptured || 0;
    const table = GAME_CONFIG.alarm.baseLevelByTotal || [];
    let lvl = 0;
    for (let i = 0; i < table.length; i++) {
      if (total <= table[i].upTo) {
        lvl = table[i].level;
        break;
      }
    }
    this._levelFloat = lvl;
    this._writeLevelToGameState();
    this._applyEffects();
  }

  // ===== Спавн врагов под текущий уровень =====
  spawnEnemiesForLevel() {
    const lvl = this._intLevel();
    const eff = (GAME_CONFIG.alarm.effects || {})[lvl];
    if (!eff) return;

    const guardsN  = Number.isFinite(Number(this.scene.level?.guardCount))
      ? Number(this.scene.level.guardCount) | 0
      : eff.guards | 0;
    const priestsN = eff.priests | 0;
    const magesN   = eff.mages   | 0;
    const paired   = !!eff.patrolPairs;

    // Считаем общее число патрулей (один патруль = один враг).
    // patrolPairs не удваивает количество, а лишь располагает пары в одной зоне.
    const total = guardsN + priestsN + magesN;
    if (total <= 0) return;

    const nobleGuardCount = Math.min(
      guardsN,
      Math.max(0, Number(this.scene.level?.nobleGuardCount) || 0),
    );
    const guardSetup = nobleGuardCount > 0
      ? this._generateZonedGuardPatrols(guardsN, nobleGuardCount)
      : { patrols: this._generatePatrols(guardsN, { paired }), constraints: [] };
    const guardPatrols = guardSetup.patrols;
    const magePatrols = magesN > 0 ? this._generatePatrols(magesN, { paired }) : [];

    const priestPatrols = priestsN > 0 ? this._generateCathedralPatrols(priestsN) : [];

    if (guardPatrols.length)  spawnGuards(this.scene, guardPatrols, guardSetup.constraints);
    if (priestPatrols.length) spawnPriests(this.scene, priestPatrols);
    if (magePatrols.length)   spawnMages(this.scene, magePatrols);

    // Применяем guardSpeedMul на все только что заспавненные сущности.
    this._applyGuardSpeedMul();
  }

  // ===== Подъём уровня по событию =====
  bump(delta, reason) {
    if (!delta) return;
    const max = GAME_CONFIG.alarm.maxLevel;
    const prevInt = this._intLevel();
    this._levelFloat = Math.min(max, this._levelFloat + delta);
    this._writeLevelToGameState();

    // Если int-уровень изменился — переприменяем эффекты (скорость стражи, рассвет).
    const nowInt = this._intLevel();
    if (nowInt !== prevInt) {
      this._applyEffects();
    }

    this.scene.events.emit('alarm-changed', {
      level: nowInt,
      levelFloat: this._levelFloat,
      reason,
    });
  }

  // ===== Пассивный апдейт (зарезервировано на будущее) =====
  update(time, delta) {
    // Сейчас всё работает через события; место для будущих тиков
    // (например, постепенный спад тревоги).
  }

  alertAllGuards(data = {}) {
    const guards = this.scene.entities?.guards?.getChildren() || [];
    for (const guard of guards) {
      if (guard && typeof guard.alertToWizard === 'function') {
        guard.alertToWizard(data.x, data.y);
      }
    }
    this.scene.events.emit('guards-alerted', { count: guards.length });
  }

  // ===== Внутреннее: запись float→int в gameState =====
  _writeLevelToGameState() {
    gameState.alarmLevel = this._intLevel();
  }

  _intLevel() {
    return Math.max(0, Math.min(
      GAME_CONFIG.alarm.maxLevel,
      Math.floor(this._levelFloat),
    ));
  }

  // ===== Применение эффектов уровня =====
  // Ставит scene._dawnSpeedMul (читает HUDController) и обновляет скорости стражи.
  _applyEffects() {
    const lvl = this._intLevel();
    const eff = (GAME_CONFIG.alarm.effects || {})[lvl] || {};
    this.scene._dawnSpeedMul = eff.dawnSpeedMul || 1.0;
    this._applyGuardSpeedMul();
  }

  _applyGuardSpeedMul() {
    const lvl = this._intLevel();
    const eff = (GAME_CONFIG.alarm.effects || {})[lvl] || {};
    const mul = eff.guardSpeedMul || 1.0;
    if (!this.scene.entities || !this.scene.entities.guards) return;
    const arr = this.scene.entities.guards.getChildren();
    for (let i = 0; i < arr.length; i++) {
      const g = arr[i];
      if (typeof g.setSpeedMul === 'function') {
        g.setSpeedMul(mul);
      }
    }
  }

  // ===== Снятие подписок =====
  _teardown() {
    if (!this.scene || !this.scene.events) return;
    this.scene.events.off('witness-reported', this._onWitness);
    this.scene.events.off('capture-spotted', this._onCaptureSpotted);
    this.scene.events.off('wizard-caught', this._onCaught);
    this.scene.events.off('citizen-captured', this._onCitizenCaptured);
  }

  // ===== Генерация патрулей внутри зоны Собора =====
  // Священники не должны разбредаться по всему городу — они привязаны к
  // зданию Собора. Каждому священнику выдаётся 3-4 waypoint в круге радиуса
  // cathedral.radius вокруг здания (избегая переулков).
  _generateCathedralPatrols(count) {
    const authored = this.scene.level?.cathedralPatrolRoutes;
    if (authored && authored.length) {
      return Array.from({ length: count }, (_, i) =>
        authored[i % authored.length]
          .map((p) => this._nearestSafePatrolPoint(p))
          .filter(Boolean));
    }

    const cath = this.scene.cathedralPosition;
    if (!cath) {
      // Fallback: если в сцене нет Собора (старые сейвы) — раскидываем
      // как обычных стражников по городу.
      return this._generatePatrols(count, {});
    }
    const tower = this.scene.towerPosition || { x: 0, y: 0 };
    const towerSafe = 150;
    const r = cath.radius;
    const patrols = [];
    for (let i = 0; i < count; i++) {
      const wpCount = 3 + ((i % 2) === 0 ? 1 : 0);
      const route = [];
      // Раздаём точки равномерно по углам с небольшим случайным радиусом.
      for (let k = 0; k < wpCount; k++) {
        let pt = null;
        for (let attempt = 0; attempt < 30; attempt++) {
          // Точка в круге радиуса r, но не ближе 100px к зданию.
          const angle = Math.random() * Math.PI * 2;
          const dist = 100 + Math.random() * (r - 100);
          const x = cath.x + Math.cos(angle) * dist;
          const y = cath.y + Math.sin(angle) * dist;
          if (this.scene.isInAlley && this.scene.isInAlley(x, y)) continue;
          const dxT = x - tower.x, dyT = y - tower.y;
          if (dxT * dxT + dyT * dyT < towerSafe * towerSafe) continue;
          pt = { x, y };
          break;
        }
        if (!pt) pt = { x: cath.x + r * 0.5, y: cath.y };
        route.push(pt);
      }
      patrols.push(route);
    }
    return patrols;
  }

  // ===== Генерация патрулей =====
  // Делим мир на 6 зон и отдаём каждому патрулю свою зону (или пару — соседнюю).
  // Каждый патруль — 3-4 точки в пределах своей зоны, не попадающие в переулок
  // и не подходящие к башне ближе ~150 px.
  _generatePatrols(count, options = {}) {
    const authored = this.scene.level?.patrolRoutes;
    if (authored && authored.length) {
      return Array.from({ length: count }, (_, i) =>
        authored[i % authored.length]
          .map((p) => this._nearestSafePatrolPoint(p))
          .filter(Boolean));
    }

    const W = this.scene.level?.width || GAME_CONFIG.worldWidth;
    const H = this.scene.level?.height || GAME_CONFIG.worldHeight;
    const paired = !!options.paired;

    // Определяем зоны (прямоугольники), стараясь не залезать к границам мира.
    // Зона — это область, где будут разбросаны waypoints одного патруля.
    const margin = 200;
    const zones = this.scene.level?.patrolZones || [
      // top-left
      { x: margin,           y: margin,            w: W * 0.45 - margin, h: H * 0.4 - margin },
      // top-right
      { x: W * 0.55,         y: margin,            w: W * 0.45 - margin, h: H * 0.4 - margin },
      // center
      { x: W * 0.30,         y: H * 0.35,          w: W * 0.40,          h: H * 0.30 },
      // bottom-left (но дальше от башни — она в (300, H-300))
      { x: W * 0.18,         y: H * 0.6,           w: W * 0.30,          h: H * 0.35 - margin },
      // bottom-right
      { x: W * 0.55,         y: H * 0.6,           w: W * 0.42,          h: H * 0.4 - margin },
      // center-bottom
      { x: W * 0.30,         y: H * 0.65,          w: W * 0.40,          h: H * 0.30 - margin },
    ];

    const patrols = [];
    for (let i = 0; i < count; i++) {
      let zone;
      if (paired) {
        // В режиме пар каждые два патруля делят одну и ту же зону.
        const pairIdx = Math.floor(i / 2) % zones.length;
        zone = zones[pairIdx];
      } else {
        zone = zones[i % zones.length];
      }
      const wpCount = 3 + ((i % 2) === 0 ? 1 : 0); // 3 или 4 точки
      const route = this._sampleRouteInZone(zone, wpCount);
      patrols.push(route);
    }
    return patrols;
  }

  _generateZonedGuardPatrols(total, insideCount) {
    const nobleZone = this.scene.getZone?.('zone_nobles')
      || this.scene.getZone?.('noble');
    if (!nobleZone) {
      return { patrols: this._generatePatrols(total, {}), constraints: [] };
    }

    const inside = (x, y) => this.scene.isPointInZone(nobleZone, x, y, 30);
    const outside = (x, y) => !this.scene.isPointInZone(nobleZone, x, y);
    const patrols = [];
    const constraints = [];
    for (let i = 0; i < total; i++) {
      const constraint = i < insideCount ? inside : outside;
      patrols.push(this._sampleConstrainedRoute(constraint, 3 + (i % 2)));
      constraints.push(constraint);
    }
    return { patrols, constraints };
  }

  _sampleConstrainedRoute(pointAllowed, count) {
    const W = this.scene.level?.width || GAME_CONFIG.worldWidth;
    const H = this.scene.level?.height || GAME_CONFIG.worldHeight;
    const margin = 60;
    const tower = this.scene.towerPosition || { x: 0, y: 0 };
    const route = [];
    let center = null;

    for (let k = 0; k < count; k++) {
      let point = null;
      for (let attempt = 0; attempt < 600; attempt++) {
        const x = center
          ? Phaser.Math.Clamp(center.x + Phaser.Math.Between(-260, 260), margin, W - margin)
          : Phaser.Math.Between(margin, W - margin);
        const y = center
          ? Phaser.Math.Clamp(center.y + Phaser.Math.Between(-260, 260), margin, H - margin)
          : Phaser.Math.Between(margin, H - margin);
        if (!pointAllowed(x, y)) continue;
        if (this.scene.isInAlley?.(x, y)) continue;
        if (this.scene.isInBuilding?.(x, y, 30)) continue;
        const dx = x - tower.x;
        const dy = y - tower.y;
        if (dx * dx + dy * dy < 150 * 150) continue;
        point = { x, y };
        break;
      }
      if (!point) break;
      if (!center) center = point;
      route.push(point);
    }

    // При крайне плотной застройке добираем маршрут безопасной найденной
    // точкой. Она остаётся валидной и не создаёт NPC внутри здания.
    if (!route.length) {
      for (let attempt = 0; attempt < 2000; attempt++) {
        const x = Phaser.Math.Between(margin, W - margin);
        const y = Phaser.Math.Between(margin, H - margin);
        if (pointAllowed(x, y) && !this.scene.isInBuilding?.(x, y, 30)) {
          route.push({ x, y });
          break;
        }
      }
    }
    while (route.length && route.length < count) route.push({ ...route[0] });
    return route;
  }

  _nearestSafePatrolPoint(point, pointAllowed = null) {
    const W = this.scene.level?.width || GAME_CONFIG.worldWidth;
    const H = this.scene.level?.height || GAME_CONFIG.worldHeight;
    const isSafe = (x, y) =>
      x >= 40 && y >= 40 && x <= W - 40 && y <= H - 40
      && (!pointAllowed || pointAllowed(x, y))
      && !this.scene.isInAlley?.(x, y)
      && !this.scene.isInBuilding?.(x, y, 30);
    if (isSafe(point.x, point.y)) return { ...point };

    for (const radius of [48, 96, 144, 220, 320]) {
      for (let i = 0; i < 24; i++) {
        const angle = i * Math.PI * 2 / 24;
        const x = Phaser.Math.Clamp(point.x + Math.cos(angle) * radius, 40, W - 40);
        const y = Phaser.Math.Clamp(point.y + Math.sin(angle) * radius, 40, H - 40);
        if (isSafe(x, y)) return { x, y };
      }
    }
    return null;
  }

  // Сэмплируем waypoints в пределах прямоугольной зоны, отбрасывая точки
  // в переулках и слишком близко к башне. Если не нашли валидную точку
  // за N попыток — кладём точку в центре зоны (мир не сломается).
  _sampleRouteInZone(zone, count) {
    const route = [];
    const tower = this.scene.towerPosition || { x: 0, y: 0 };
    const towerSafe = 150;
    for (let k = 0; k < count; k++) {
      let pt = null;
      for (let attempt = 0; attempt < 30; attempt++) {
        const x = zone.x + Math.random() * zone.w;
        const y = zone.y + Math.random() * zone.h;
        // Отсекаем переулки.
        if (this.scene.isInAlley && this.scene.isInAlley(x, y)) continue;
        // Этап 4: отсекаем здания-препятствия (с запасом 16px).
        if (this.scene.isInBuilding && this.scene.isInBuilding(x, y, 16)) continue;
        // Отсекаем зону башни.
        const dxT = x - tower.x;
        const dyT = y - tower.y;
        if (dxT * dxT + dyT * dyT < towerSafe * towerSafe) continue;
        pt = { x, y };
        break;
      }
      if (!pt) {
        // Фоллбэк: центр зоны (если переулков и башни нет — точно валидно).
        pt = { x: zone.x + zone.w / 2, y: zone.y + zone.h / 2 };
      }
      route.push(pt);
    }
    return route;
  }
}
