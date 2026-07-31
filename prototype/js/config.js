// ===== Конфигурация прототипа =====
// Все числовые параметры собраны здесь, чтобы балансировать в одном месте.

export const GAME_CONFIG = {
  // Размер видимой области (камера)
  viewWidth: 1280,
  viewHeight: 720,

  // Размер мира города (3x3 экрана от viewport)
  worldWidth: 1280 * 3,
  worldHeight: 720 * 3,

  // Цвета сущностей (программерская графика)
  colors: {
    bgCity: 0x1a1428,
    bgAlley: 0x080510,
    grid: 0x2a223e,
    wizard: 0x8b5cf6,
    wizardOutline: 0xa78bfa,
    citizenWoman: 0xe879a8,
    citizenYoung: 0xf472b6,
    citizenCommon: 0xe879a8,
    citizenOld: 0x9ca3af,
    citizenNoble: 0xfbbf24,
    citizenMan: 0x60a5fa,
    citizenChild: 0x4ade80,
    guard: 0xdc2626,
    guardVisionCone: 0xff4444,
    priest: 0xfafafa,
    priestVisionCone: 0xfafafa,
    mage: 0x06b6d4,
    mageVisionCone: 0x06b6d4,
    spellCharge: 0xfbbf24,
    tower: 0xd4af37,
    waypoint: 0x4a3a6e,
    ingredient: 0x10b981,
    ingredientGlow: 0x6ee7b7,
    alleyOutline: 0x1e3a8a,
  },

  // Размеры сущностей
  sizes: {
    wizard: 22,    // увеличены под новый масштаб архитектуры
    citizen: 18,
    guard: 22,
    towerRadius: 140,
  },

  // Скорости волшебника (px/sec)
  wizard: {
    speedSneak: 80,
    speedWalk: 160,
    speedRun: 280,
  },

  // Скорости NPC (общие настройки блуждания)
  citizen: {
    speedWander: 60,
    pauseMin: 0,
    pauseMax: 0,
    wanderRadius: 200,
    hpMax: 100,                  // дефолтное HP (используется для совместимости)
  },

  // ----- Типы NPC (Этап 3) -----
  // Женские типы — цели охоты. Caвсе ловятся одинаково (5-сек каст),
  // отличаются HP (живут в клетке) и сценарным флавором.
  npcTypes: {
    youngWoman:  { kind: 'woman', label: 'молодая',   hpMax: 120, speed: 60, color: 0xf472b6 },
    commonWoman: { kind: 'woman', label: 'горожанка', hpMax: 100, speed: 60, color: 0xe879a8 },
    oldWoman:    { kind: 'woman', label: 'старуха',   hpMax: 60,  speed: 35, color: 0x9ca3af },
    nobleWoman:  { kind: 'woman', label: 'дворянка',  hpMax: 100, speed: 55, color: 0xfbbf24 },
    man:         { kind: 'man',   label: 'горожанин', hpMax: 0,   speed: 65, color: 0x60a5fa },
    child:       { kind: 'child', label: 'ребёнок',   hpMax: 0,   speed: 90, color: 0x4ade80 },
  },

  // Распределение типов при спавне в городе.
  // Сумма весов = 100 для удобства восприятия.
  // Женщин ~35%, мужчин/детей ~65% — чтобы охота была выборочной,
  // а не «иди и хватай каждого второго».
  citizenSpawnWeights: {
    youngWoman: 12,
    commonWoman: 15,
    oldWoman: 5,
    nobleWoman: 3,
    man: 45,
    child: 20,
  },

  // ----- Враги -----
  guard: {
    speedPatrol: 90,
    speedChase: 200,
    visionAngle: Math.PI / 3,   // 60° полный угол
    visionRange: 280,
    captureRadius: 44,
    captureTime: 3000,         // ms
  },

  // Священник: видит сквозь маскировку (sneak не помогает),
  // в остальном — как стражник, но с большей дальностью обзора.
  priest: {
    speedPatrol: 80,
    speedChase: 180,
    visionAngle: Math.PI / 3,
    visionRange: 340,           // дальше стражника
    captureRadius: 44,
    captureTime: 3000,
    seesThroughSneak: true,
  },

  // Маг: меньше дальности на поимку, но прерывает каст волшебника
  // на расстоянии (если волшебник в его конусе во время каста — каст ломается).
  mage: {
    speedPatrol: 70,
    speedChase: 160,
    visionAngle: Math.PI / 4,   // 45° — узкий конус
    visionRange: 380,
    captureRadius: 44,
    captureTime: 3000,
    interruptsRangedSpells: true,
  },

  // Поимка девушки
  capture: {
    castTime: 5000,            // ms
    castRadius: 40,            // fallback для старых/невидимых спрайтов
    castGap: 10,               // допустимый зазор между видимыми спрайтами
    bagSize: 5,
  },

  // Ночь (Этап 4: фазовая модель GDD §4.9)
  night: {
    durationMs: 5 * 60 * 1000, // 5 минут — основная фаза ночи
    dawnGraceMs: 2 * 60 * 1000, // +2 минуты после рассвета: нельзя колдовать, стража быстрее, но вернуться можно
    citizenCount: 12,
    ingredientCount: 6,
  },

  // ----- Здания-препятствия на карте (Этап 4 фидбэк) -----
  // Статичные прямоугольники: блокируют движение волшебника, стражи, NPC.
  // Размещены вручную, чтобы не пересекаться с переулками, башней, Собором.
  buildings: [
    { x: 1500, y: 400,  w: 220, h: 140 },
    { x: 200,  y: 1200, w: 220, h: 200 },
    { x: 1100, y: 1000, w: 200, h: 160 },
    { x: 3200, y: 1500, w: 220, h: 180 },
    { x: 2200, y: 1700, w: 260, h: 160 },
    { x: 3500, y: 800,  w: 180, h: 220 },
    { x: 1700, y: 600,  w: 140, h: 100 },   // маленький дом
  ],
  buildingColors: {
    fill: 0x3a2f55,
    roof: 0x2a223e,
    outline: 0x1a1428,
    label: 0x6b6385,
  },

  // ----- Собор (Этап 3 фидбэк): база священников -----
  // Священники привязаны к нему — патрулируют только в радиусе.
  cathedral: {
    x: 2400,
    y: 600,
    radius: 480,        // ~1/4 поля по ширине
    buildingW: 140,
    buildingH: 100,
    color: 0xc7b8e0,
    outlineColor: 0xfafafa,
  },

  // ----- Тревога (GDD §4.6 / §6.2) -----
  // Базовый уровень в начале ночи зависит от totalCaptured.
  // Уровень 0..5; 5 = осада города.
  alarm: {
    // Шаги повышения по событиям внутри ночи
    deltaOnDisappearance: 0.3,   // факт пропажи (с задержкой ~10c)
    deltaOnWitness: 1.0,         // свидетель добежал до стражи
    deltaOnCaught: 1.0,          // поймали волшебника
    disappearanceDelayMs: 10000, // через сколько после поимки растёт уровень
    maxLevel: 5,

    // Базовый уровень тревоги по числу всего пойманных за игру
    // (читается в начале каждой ночи)
    baseLevelByTotal: [
      { upTo: 4,   level: 0 },
      { upTo: 9,   level: 1 },
      { upTo: 14,  level: 2 },
      { upTo: 19,  level: 3 },
      { upTo: 24,  level: 4 },
      { upTo: Infinity, level: 5 },
    ],

    // Священник появляется на уровне 1 (со 2-й ночи).
    // Маг — на уровне 2 (с 3-й ночи).
    effects: {
      0: { guards: 5, priests: 0, mages: 0, patrolPairs: false, dawnSpeedMul: 1.0,  guardSpeedMul: 0.85 },
      1: { guards: 5, priests: 1, mages: 0, patrolPairs: false, dawnSpeedMul: 1.0,  guardSpeedMul: 1.0  },
      2: { guards: 5, priests: 1, mages: 1, patrolPairs: false, dawnSpeedMul: 1.0,  guardSpeedMul: 1.0  },
      3: { guards: 6, priests: 1, mages: 1, patrolPairs: false, dawnSpeedMul: 1.05, guardSpeedMul: 1.1  },
      4: { guards: 7, priests: 1, mages: 1, patrolPairs: true,  dawnSpeedMul: 1.1,  guardSpeedMul: 1.15 },
      5: { guards: 8, priests: 2, mages: 2, patrolPairs: true,  dawnSpeedMul: 1.3,  guardSpeedMul: 1.25 },
    },
  },

  // ----- Лаборатория (день) -----
  lab: {
    cellSlots: 10,                 // 10 клеток (этап 2 баланс — было 3)
    hpDrainPerMin: 5,              // 5 hp/мин — пассивная капля заметна (было 1)
    essencePerHp: 1,               // 1 hp = 1 единица эссенции
    essenceGoal: 1000,             // цель для ритуала призыва
    essenceTickMs: 1000,           // как часто тикает пассивная капля (мс)
  },

  // Ритуалы экзекуции (общие настройки клика и таймингов)
  ritual: {
    durationMs: 25000,             // длительность активной фазы кликера
    essencePerClick: 2,            // базовая эссенция за клик
    hpCostBase: 15,                // базовый hp-урон
    cooldownMs: 60000,             // базовый кулдаун
    multiplierBase: 1.0,           // x1 — для совместимости

    // ----- Типы ритуалов (Этап 3 фикс: выбор перед стартом) -----
    // Каждый тип переопределяет multiplier (на эссенцию) и hpCost.
    // unlock — если задан, требует labUpgrades.<unlock> === true.
    types: {
      base: {
        id: 'base',
        label: 'Базовая экзекуция',
        desc: 'Стандартная процедура, ×1 эссенции.',
        multiplier: 1.0,
        hpCost: 15,
        color: 0xfbbf24,
      },
      blood: {
        id: 'blood',
        label: 'Ритуал крови',
        desc: '×1.5 эссенции, −20 hp.',
        multiplier: 1.5,
        hpCost: 20,
        color: 0xb91c1c,
        unlock: 'bloodRitualUnlocked',
      },
      // В будущих этапах: moon, fire, forbidden — пока стабы.
    },
  },

  // ----- Ингредиенты (GDD §4.8) -----
  // 6 типов; ключ используется как идентификатор в инвентаре gameState.ingredients.
  ingredients: {
    salt: {
      label: 'Соль',
      short: 'Сол',
      color: 0xfafafa,
      glow: 0xffffff,
      textureKey: 'ingredient-salt',
      icon: 'assets/ingredients/salt.webp',
    },
    moonstone: {
      label: 'Лунный камень',
      short: 'Лун',
      color: 0xa5b4fc,
      glow: 0xc7d2fe,
      textureKey: 'ingredient-moonstone',
      icon: 'assets/ingredients/moonstone.webp',
    },
    willow: {
      label: 'Ветка вербы',
      short: 'Вер',
      color: 0x84cc16,
      glow: 0xa3e635,
      textureKey: 'ingredient-willow',
      icon: 'assets/ingredients/willow.webp',
    },
    batBlood: {
      label: 'Кровь летучей мыши',
      short: 'Кр',
      color: 0x991b1b,
      glow: 0xef4444,
      textureKey: 'ingredient-bat-blood',
      icon: 'assets/ingredients/bat-blood.webp',
    },
    blackCandle: {
      label: 'Чёрная свеча',
      short: 'Свч',
      color: 0x1f2937,
      glow: 0x6b7280,
      textureKey: 'ingredient-black-candle',
      icon: 'assets/ingredients/black-candle.webp',
    },
    mercury: {
      label: 'Ртуть',
      short: 'Рт',
      color: 0xc0c0c0,
      glow: 0xe5e7eb,
      textureKey: 'ingredient-mercury',
      icon: 'assets/ingredients/mercury.webp',
    },
  },

  ingredientPickup: {
    autoPickupRadius: 56,     // fallback; основная зона равна спрайту игрока
    minSpacing: 200,          // мин дистанция между двумя при спавне
  },

  // ----- Дерево заклинаний (GDD §5.5) -----
  // 8 заклинаний: 4 лабораторных (пассивные апгрейды) + 4 городских (активные).
  // recipe — нужное количество ингредиентов.
  // category: 'lab' (мгновенный пассивный эффект) | 'city' (активный заряд на ночь, Q).
  // effect: ключ для SpellSystem; реализация — в нём.
  spells: {
    extraCell: {
      id: 'extraCell',
      label: 'Новая клетка',
      desc: '+1 клетка для пленницы. Перманентно.',
      category: 'lab',
      effect: 'addCell',
      recipe: { salt: 2, willow: 1, blackCandle: 1 },
    },
    drainBoost: {
      id: 'drainBoost',
      label: 'Усиленная капля',
      desc: 'Пассивная капля эссенции +50%. Перманентно.',
      category: 'lab',
      effect: 'drainBoost',
      recipe: { moonstone: 2, willow: 1 },
    },
    quickerRituals: {
      id: 'quickerRituals',
      label: 'Скорый ритуал',
      desc: 'Кулдаун ритуала −30%. Перманентно.',
      category: 'lab',
      effect: 'cooldownCut',
      recipe: { mercury: 1, batBlood: 1, blackCandle: 1 },
    },
    bloodRitual: {
      id: 'bloodRitual',
      label: 'Ритуал крови',
      desc: 'Открывает ритуал ×1.5 эссенции, −20% hp пленнице.',
      category: 'lab',
      effect: 'unlockBloodRitual',
      recipe: { batBlood: 3, blackCandle: 1 },
    },

    invisibility: {
      id: 'invisibility',
      label: 'Невидимость',
      desc: 'В городе [Q]: 5 секунд невидим для всех. Один заряд.',
      category: 'city',
      effect: 'invisibility',
      recipe: { moonstone: 1, willow: 1, mercury: 1 },
    },
    biggerBag: {
      id: 'biggerBag',
      label: 'Расширенный мешок',
      desc: 'Мешок +1 на следующую ночь. Один заряд.',
      category: 'city',
      effect: 'biggerBag',
      recipe: { salt: 2, willow: 2 },
    },
    forget: {
      id: 'forget',
      label: 'Забыть',
      desc: 'В городе [Q]: ближайший стражник теряет память (alarm 0).',
      category: 'city',
      effect: 'forgetGuard',
      recipe: { mercury: 2, moonstone: 1 },
    },
    phantom: {
      id: 'phantom',
      label: 'Фантом-двойник',
      desc: 'В городе [Q]: 8 секунд двойник отвлекает стражу.',
      category: 'city',
      effect: 'phantom',
      recipe: { blackCandle: 2, batBlood: 1, moonstone: 1 },
    },
  },

  // Цвета лаборатории
  labColors: {
    bgLab: 0x0d0a18,
    bgWall: 0x1a1428,
    cellBars: 0x4a3a6e,
    cellEmpty: 0x161221,
    cellOccupied: 0x2a1f3d,
    captiveAlive: 0xe879a8,
    captiveLow: 0xb91c1c,
    ritualTable: 0x3a2f55,
    ritualGlow: 0xfbbf24,
    altar: 0xd4af37,
    altarBar: 0x8b5cf6,
  },
};
