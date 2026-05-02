// ===== Глобальное состояние игры =====
// Сохраняется между сценами (день/ночь). Растёт по мере добавления этапов.

import { GAME_CONFIG } from './config.js';

let _captiveIdCounter = 1;

export const gameState = {
  // ----- Прогресс -----
  totalCaptured: 0,           // всего пойманных за игру
  alarmLevel: 0,              // 0..5
  essence: 0,
  essenceGoal: GAME_CONFIG.lab.essenceGoal,
  victoryAchieved: false,

  // ----- Лаборатория -----
  // Пленницы: массив объектов { id, hp, hpMax, type, state, cooldownEndsAt }
  // state: 'inCell' | 'onRitual' | 'cooldown' | 'dead'
  captives: [],

  // Клетки: массив длиной (cellSlots + extraCells), каждый слот — captiveId или null.
  // Длина может расти через апгрейд "Новая клетка" (заклинание extraCell).
  cells: new Array(GAME_CONFIG.lab.cellSlots).fill(null),

  // ----- Этап 3: Ингредиенты -----
  // { salt: N, moonstone: N, ... }
  ingredients: {
    salt: 0, moonstone: 0, willow: 0, batBlood: 0, blackCandle: 0, mercury: 0,
  },

  // ----- Этап 3: Заклинания -----
  // crafting: { spellId, finishesAt } | null — текущий крафт (готовится 1 ночь)
  // labUpgrades: { extraCells, drainBoost, cooldownCut, bloodRitualUnlocked }
  //   — пассивные апгрейды лаборатории
  // cityCharges: { invisibility: N, biggerBag: N, forgetGuard: N, phantom: N }
  //   — заряды активных заклинаний для города
  // equippedCity: spellId | null — какое из city-заклинаний экипировано на ночь (Q)
  crafting: null,
  labUpgrades: {
    extraCells: 0,
    drainBoost: false,
    cooldownCut: false,
    bloodRitualUnlocked: false,
    bagSizeBonus: 0,        // временный бонус мешка на ночь (biggerBag)
  },
  cityCharges: {
    invisibility: 0,
    biggerBag: 0,
    forgetGuard: 0,
    phantom: 0,
  },
  equippedCity: null,

  // ----- Состояние текущей ночи -----
  // captured — счётчик (для HUD); capturedList — массив типов для финализации.
  // ingredients — что собрано в эту ночь (отображается в HUD).
  currentNight: {
    captured: 0,
    capturedList: [],         // массив строк-типов, по одному на пойманную
    ingredients: {},          // отдельный счётчик ингредиентов за эту ночь (для HUD)
    spellInterrupted: 0,
    wasCaught: false,
    endReason: null,
  },

  // ===== Методы для лаборатории =====

  /** Добавить пленницу из ночной охоты. Возвращает true если попала в клетку.
   *  type — ключ из GAME_CONFIG.npcTypes (только женские); используется чтобы
   *  HP пленницы зависел от типа жертвы. */
  addCaptiveFromCity(type = 'youngWoman') {
    const freeIdx = this.cells.findIndex((c) => c === null);
    if (freeIdx === -1) return false;

    const def = GAME_CONFIG.npcTypes[type] || GAME_CONFIG.npcTypes.commonWoman;
    const captive = {
      id: _captiveIdCounter++,
      hp: def.hpMax,
      hpMax: def.hpMax,
      type,
      state: 'inCell',
      cooldownEndsAt: 0,
    };
    this.captives.push(captive);
    this.cells[freeIdx] = captive.id;
    return true;
  },

  /** Получить объект пленницы по id. */
  getCaptive(id) {
    return this.captives.find((c) => c.id === id) || null;
  },

  /** Получить пленницу из конкретной клетки. */
  getCaptiveInCell(slotIdx) {
    const id = this.cells[slotIdx];
    return id ? this.getCaptive(id) : null;
  },

  /** Освободить клетку (пленница умерла или удалена). */
  removeCaptive(id) {
    const idx = this.cells.indexOf(id);
    if (idx !== -1) this.cells[idx] = null;
    this.captives = this.captives.filter((c) => c.id !== id);
  },

  /** Применить урон пленнице. Возвращает true если умерла. */
  damageCaptive(id, dmg) {
    const c = this.getCaptive(id);
    if (!c || c.state === 'dead') return false;
    c.hp = Math.max(0, c.hp - dmg);
    if (c.hp <= 0) {
      c.state = 'dead';
      this.removeCaptive(id);
      return true;
    }
    return false;
  },

  /** Добавить эссенцию к общему счёту. */
  addEssence(amount) {
    this.essence += amount;
    if (this.essence >= this.essenceGoal && !this.victoryAchieved) {
      // Сама по себе цифра не вызывает победу — игрок жмёт кнопку алтаря.
      // Но мы можем эмитить событие через scene.events позже.
    }
  },

  /** Доступна ли кнопка призыва? */
  isVictoryReady() {
    return this.essence >= this.essenceGoal;
  },

  // ===== Методы цикла ночь/день =====

  /** Полный сброс прогресса (вызывается из VictoryScene «Начать заново»). */
  resetGame() {
    this.essence = 0;
    this.victoryAchieved = false;
    this.captives = [];
    this.cells = new Array(GAME_CONFIG.lab.cellSlots).fill(null);
    this.totalCaptured = 0;
    this.alarmLevel = 0;
    this.ingredients = { salt: 0, moonstone: 0, willow: 0, batBlood: 0, blackCandle: 0, mercury: 0 };
    this.crafting = null;
    this.labUpgrades = { extraCells: 0, drainBoost: false, cooldownCut: false, bloodRitualUnlocked: false, bagSizeBonus: 0 };
    this.cityCharges = { invisibility: 0, biggerBag: 0, forgetGuard: 0, phantom: 0 };
    this.equippedCity = null;
    this.resetNight();
  },

  resetNight() {
    this.currentNight = {
      captured: 0,
      capturedList: [],
      ingredients: {},
      spellInterrupted: 0,
      wasCaught: false,
      endReason: null,
    };
  },

  /** Финализация после ночи: переносим пойманных в клетки + ингредиенты + крафт. */
  finalizeNight() {
    this.totalCaptured += this.currentNight.captured;

    // Раскидываем пойманных по свободным клеткам, используя их типы.
    // Если capturedList пуст (старый код), фоллбэк к 'commonWoman'.
    let placed = 0;
    let lost = 0;
    const list = this.currentNight.capturedList && this.currentNight.capturedList.length
      ? this.currentNight.capturedList
      : new Array(this.currentNight.captured).fill('commonWoman');
    for (const type of list) {
      const ok = this.addCaptiveFromCity(type);
      if (ok) placed++;
      else lost++;
    }
    this.currentNight.placed = placed;
    this.currentNight.lost = lost;

    // Финализация крафта: если за прошедшую ночь время крафта истекло,
    // применяем эффект и очищаем слот.
    this._finalizeCrafting();
  },

  // ===== Этап 3: Ингредиенты =====

  /** Подобрать ингредиент в городе. Кладёт в общий инвентарь и в счётчик ночи. */
  addIngredient(key, amount = 1) {
    if (typeof this.ingredients[key] !== 'number') this.ingredients[key] = 0;
    this.ingredients[key] += amount;
    if (typeof this.currentNight.ingredients[key] !== 'number') {
      this.currentNight.ingredients[key] = 0;
    }
    this.currentNight.ingredients[key] += amount;
  },

  /** Хватает ли ингредиентов на рецепт. */
  canAfford(recipe) {
    for (const k of Object.keys(recipe)) {
      if ((this.ingredients[k] || 0) < recipe[k]) return false;
    }
    return true;
  },

  /** Списать ингредиенты по рецепту. Возвращает false если не хватает. */
  spendIngredients(recipe) {
    if (!this.canAfford(recipe)) return false;
    for (const k of Object.keys(recipe)) {
      this.ingredients[k] -= recipe[k];
    }
    return true;
  },

  // ===== Этап 3: Поимка (вызывается из CaptureSystem при успехе) =====

  /** Зарегистрировать поимку: счётчик + тип в список для финализации. */
  recordCapture(type = 'commonWoman') {
    this.currentNight.captured += 1;
    this.currentNight.capturedList.push(type);
  },

  // ===== Этап 3: Крафт заклинаний =====

  /** Запустить крафт. Возвращает true при успехе.
   *  Готовится 1 ночь — finalize применит эффект при возврате в башню. */
  startCrafting(spellId) {
    if (this.crafting) return false;
    const spell = GAME_CONFIG.spells[spellId];
    if (!spell) return false;
    if (!this.spendIngredients(spell.recipe)) return false;
    this.crafting = { spellId, startedAt: Date.now() };
    return true;
  },

  /** Применить эффект готового заклинания. Внутреннее. */
  _applySpellEffect(spellId) {
    const spell = GAME_CONFIG.spells[spellId];
    if (!spell) return;

    if (spell.category === 'lab') {
      switch (spell.effect) {
        case 'addCell':
          this.cells.push(null);
          this.labUpgrades.extraCells += 1;
          break;
        case 'drainBoost':
          this.labUpgrades.drainBoost = true;
          break;
        case 'cooldownCut':
          this.labUpgrades.cooldownCut = true;
          break;
        case 'unlockBloodRitual':
          this.labUpgrades.bloodRitualUnlocked = true;
          break;
      }
    } else if (spell.category === 'city') {
      // Городские заклинания идут в инвентарь зарядов.
      switch (spell.effect) {
        case 'invisibility':  this.cityCharges.invisibility   += 1; break;
        case 'biggerBag':     this.cityCharges.biggerBag      += 1; break;
        case 'forgetGuard':   this.cityCharges.forgetGuard    += 1; break;
        case 'phantom':       this.cityCharges.phantom        += 1; break;
      }
    }
  },

  /** Завершить крафт по возврату в башню — применить эффект. */
  _finalizeCrafting() {
    if (!this.crafting) return;
    this._applySpellEffect(this.crafting.spellId);
    this.crafting = null;
  },

  /** Экипировать одно из активных (city) заклинаний на ночь. spellId или null. */
  equipCitySpell(spellId) {
    if (spellId === null) {
      this.equippedCity = null;
      return true;
    }
    const spell = GAME_CONFIG.spells[spellId];
    if (!spell) return false;
    // Заряды живут под effect-ключом (invisibility, biggerBag, ...).
    if ((this.cityCharges[spell.effect] || 0) <= 0) return false;
    this.equippedCity = spellId;
    return true;
  },

  /** Списать заряд экипированного активного заклинания (когда применяется). */
  consumeEquippedCharge() {
    if (!this.equippedCity) return null;
    const spell = GAME_CONFIG.spells[this.equippedCity];
    if (!spell) return null;
    if ((this.cityCharges[spell.effect] || 0) <= 0) return null;
    this.cityCharges[spell.effect] -= 1;
    const id = this.equippedCity;
    if (this.cityCharges[spell.effect] <= 0) this.equippedCity = null;
    return id;
  },

  // ===== Этап 3: Геттеры эффективных параметров (учёт апгрейдов) =====

  getEffectiveDrainPerMin() {
    const base = GAME_CONFIG.lab.hpDrainPerMin;
    return this.labUpgrades.drainBoost ? base * 1.5 : base;
  },

  getEffectiveRitualCooldownMs() {
    const base = GAME_CONFIG.ritual.cooldownMs;
    return this.labUpgrades.cooldownCut ? base * 0.7 : base;
  },

  getBagSize() {
    return GAME_CONFIG.capture.bagSize +
      (this.labUpgrades.bagSizeBonus || 0);  // зарезервировано на будущее
  },
};
