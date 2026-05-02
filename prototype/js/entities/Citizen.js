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
    let r = GAME_CONFIG.sizes.citizen;     // 14 по умолчанию
    if (type === 'child') r = 10;
    else if (type === 'nobleWoman') r = 16;
    this._radius = r;

    // ----- Параметры блуждания (общие) -----
    this._target = null;                   // { x, y } следующая точка для wander
    this._pauseUntil = 0;                  // ms (scene time), до этого момента стоим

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

    // ----- Дополнительные маркеры по типу -----
    this._drawTypeMarker(scene, type, r);

    // ----- Halo «очарования» (только для женщин, по умолчанию скрыт) -----
    this._charmHalo = scene.add.graphics();
    this._charmHalo.setVisible(false);
    this.add(this._charmHalo);

    // ----- Подпись типа под кругом -----
    this._label = scene.add.text(0, r + 6, this._labelText, {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '11px',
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
    body.setCircle(r, -r, -r);              // смещение, чтобы круг совпал с визуалом
    body.setCollideWorldBounds(true);

    // Сразу выбираем первую точку, чтобы AI стартовал с движения.
    this._pickNewTarget();
  }

  // ===== Главный апдейт (вызывается из CityScene.update) =====
  update(time, delta) {
    /** @type {Phaser.Physics.Arcade.Body} */
    const body = this.body;
    if (!body) return;

    // ----- Только мужчины/дети: проверяем «видим ли каст» раз в 500мс -----
    if (this.kind === 'man' || this.kind === 'child') {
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

  // ===== Внутренние утилиты =====

  _updateWander(time, body) {
    // На паузе стоим.
    if (time < this._pauseUntil) {
      body.setVelocity(0, 0);
      return;
    }

    // Если цели нет — выберем.
    if (!this._target) {
      this._pickNewTarget();
    }

    const dx = this._target.x - this.x;
    const dy = this._target.y - this.y;
    const dist = Math.hypot(dx, dy);

    // Прибыли — встаём на паузу и сбрасываем цель.
    if (dist < 10) {
      body.setVelocity(0, 0);
      const cfg = GAME_CONFIG.citizen;
      this._pauseUntil = time + Phaser.Math.Between(cfg.pauseMin, cfg.pauseMax);
      this._target = null;
      return;
    }

    // Идём к цели на типовой скорости.
    const speed = this._speed;
    const inv = 1 / dist;
    body.setVelocity(dx * inv * speed, dy * inv * speed);
  }

  _pickNewTarget() {
    const cfg = GAME_CONFIG.citizen;
    const radius = cfg.wanderRadius;
    const margin = 50;
    const W = GAME_CONFIG.worldWidth;
    const H = GAME_CONFIG.worldHeight;
    const scene = this.scene;

    // ----- До 6 попыток выбрать точку, не попадающую в переулок -----
    // GDD: горожане избегают тёмных переулков. Ограничиваем число
    // ре-роллов, чтобы не уходить в дорогие циклы; если не повезло —
    // принимаем последнюю выборку (fallback).
    let tx = this.x;
    let ty = this.y;
    const maxAttempts = 6;       // первая попытка + 5 ре-роллов
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.random() * radius;
      tx = this.x + Math.cos(angle) * dist;
      ty = this.y + Math.sin(angle) * dist;

      // Зажимаем в границах мира с отступом в 50px от краёв.
      tx = Phaser.Math.Clamp(tx, margin, W - margin);
      ty = Phaser.Math.Clamp(ty, margin, H - margin);

      // Если точка не в переулке И не в здании — годится, выходим.
      if (!scene) break;
      const inAlley = typeof scene.isInAlley === 'function' && scene.isInAlley(tx, ty);
      const inBldg  = typeof scene.isInBuilding === 'function' && scene.isInBuilding(tx, ty, 4);
      if (!inAlley && !inBldg) break;
      // Иначе — ре-ролл (последняя итерация всё равно примет результат).
    }

    this._target = { x: tx, y: ty };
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
    } else if (type === 'man') {
      // Тонкая вертикальная линия через круг — «трость».
      g.lineStyle(2, 0x1e3a8a, 0.9);
      g.lineBetween(0, -r, 0, r);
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

    if (this.kind === 'child') {
      // Ребёнок — просто сообщает событие, состояние не меняет.
      if (!this._reportedThisCast) {
        this._reportedThisCast = true;
        scene.events.emit('child-spotted-wizard', {
          childId: this.type + '-' + Math.floor(this.x) + ',' + Math.floor(this.y),
          x: this.x, y: this.y,
        });
      }
      return;
    }

    // Мужчина: переходит к свидетелю → бегству к ближайшему стражнику.
    if (this.kind === 'man') {
      const guard = this._findClosestGuard();
      if (!guard) return;
      this._fleeTargetGuard = guard;
      this.state = 'fleeing';
      this._showWitnessMarker();
      // Уведомление в HUD «Тебя заметил горожанин!»
      this.scene.events.emit('witness-spotted', { x: this.x, y: this.y });
    }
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
// До 30 попыток на спавн; иначе — берём последнюю выборку.
export function spawnCitizens(scene, count) {
  const margin = 50;
  const W = GAME_CONFIG.worldWidth;
  const H = GAME_CONFIG.worldHeight;
  const tower = scene.towerPosition;
  const exclusion = GAME_CONFIG.sizes.towerRadius + 80;
  const exclusionSq = exclusion * exclusion;

  // ----- Заранее заготавливаем кумулятивные веса для рулетки -----
  const weights = GAME_CONFIG.citizenSpawnWeights;
  const keys = Object.keys(weights);
  let total = 0;
  const cumulative = [];
  for (const k of keys) {
    total += weights[k] || 0;
    cumulative.push(total);
  }

  const created = [];
  for (let i = 0; i < count; i++) {
    // ----- Тип по взвешенному рандому -----
    const r = Math.random() * total;
    let typeKey = keys[keys.length - 1];
    for (let j = 0; j < cumulative.length; j++) {
      if (r <= cumulative[j]) { typeKey = keys[j]; break; }
    }

    // ----- Точка спавна -----
    let x = 0, y = 0;
    for (let attempt = 0; attempt < 30; attempt++) {
      x = Phaser.Math.Between(margin, W - margin);
      y = Phaser.Math.Between(margin, H - margin);

      // Не в зоне башни.
      const dx = x - tower.x;
      const dy = y - tower.y;
      if (dx * dx + dy * dy < exclusionSq) continue;

      // Не в переулке.
      if (typeof scene.isInAlley === 'function' && scene.isInAlley(x, y)) continue;
      // Не в здании-препятствии.
      if (typeof scene.isInBuilding === 'function' && scene.isInBuilding(x, y, 12)) continue;

      break;
    }

    const citizen = new Citizen(scene, x, y, typeKey);
    scene.entities.citizens.add(citizen);
    created.push(citizen);
  }
  return created;
}
