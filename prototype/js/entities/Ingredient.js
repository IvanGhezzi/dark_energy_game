// ===== Ingredient — собираемый ингредиент в городе (Этап 3) =====
// Контейнер с нарисованной иконкой и пульсирующим ореолом, чтобы
// ингредиент был заметен издалека. Подписей на карте нет.
// Без физики — подбор реализован в CityScene.update через простую
// проверку дистанции до волшебника (config.ingredientPickup.autoPickupRadius).
//
// Публичный API:
//   ingredient.ingredientKey   — ключ типа из GAME_CONFIG.ingredients
//   ingredient.pickedUp        — флаг подбора (защита от двойного pickup)
//   ingredient.pickup()        — кладёт в инвентарь, эмитит событие, разрушается

import { GAME_CONFIG } from '../config.js';
import { gameState } from '../gameState.js';

export class Ingredient extends Phaser.GameObjects.Container {
  constructor(scene, x, y, key) {
    super(scene, x, y);
    scene.add.existing(this);

    // ----- Тип -----
    const cfg = GAME_CONFIG.ingredients[key];
    if (!cfg) {
      console.warn('[Ingredient] неизвестный ключ:', key);
    }
    this.ingredientKey = key;
    this.pickedUp = false;

    // ----- Ореол (нижний слой, пульсирует) -----
    const glowColor = (cfg && cfg.glow) || 0xffffff;
    this._glow = scene.add.graphics();
    this._glow.fillStyle(glowColor, 1);
    this._glow.fillCircle(0, 0, 21);
    this._glow.setAlpha(0.3);
    this.add(this._glow);

    // ----- Нарисованная иконка (без подписи) -----
    this._icon = scene.add.image(0, 0, cfg.textureKey);
    this._icon.setDisplaySize(44, 44);
    this.add(this._icon);

    // ----- Размер контейнера и слой -----
    this.setSize(44, 44);
    this.setDepth(0);

    // ----- Пульс ореола: alpha 0.2 ↔ 0.5, ~1.5s, infinite -----
    this._pulseTween = scene.tweens.add({
      targets: this._glow,
      alpha: { from: 0.2, to: 0.5 },
      duration: 750,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }

  // ===== Подбор: вызывается из CityScene.update при дистанции < autoPickupRadius =====
  pickup() {
    if (this.pickedUp) return;
    this.pickedUp = true;

    // Кладём в инвентарь (ingredients + currentNight.ingredients).
    gameState.addIngredient(this.ingredientKey, 1);

    // Сообщаем сцене — HUD ловит событие и обновляет панель.
    if (this.scene && this.scene.events) {
      this.scene.events.emit('ingredient-picked', { key: this.ingredientKey });
    }

    // Останавливаем пульс — иначе твин будет продолжать дёргать alpha
    // во время фейда.
    if (this._pulseTween) {
      this._pulseTween.stop();
      this._pulseTween = null;
    }

    // Анимация исчезновения и удаление контейнера.
    if (this.scene && this.scene.tweens) {
      this.scene.tweens.add({
        targets: this,
        alpha: 0,
        scale: 1.6,
        duration: 220,
        ease: 'Quad.easeOut',
        onComplete: () => this.destroy(),
      });
    } else {
      this.destroy();
    }
  }

  // Подчищаем твин, если объект уничтожают раньше времени.
  destroy(fromScene) {
    if (this._pulseTween) {
      this._pulseTween.stop();
      this._pulseTween = null;
    }
    super.destroy(fromScene);
  }
}

// ===== Утилита: расселить N ингредиентов по городу =====
// Точка спавна должна:
//   • не попадать в переулок (scene.isInAlley);
//   • быть вне зоны башни (towerRadius + 80);
//   • соблюдать minSpacing относительно уже размещённых.
// Тип выбирается равновероятно из 6 ключей GAME_CONFIG.ingredients.
// До 30 попыток на каждый ингредиент; если все провалились — берём
// последнюю выборку (fallback, чтобы не зависнуть на «битой» конфигурации).
export function spawnIngredients(scene, count) {
  const margin = 50;
  const W = scene?.level?.width || GAME_CONFIG.worldWidth;
  const H = scene?.level?.height || GAME_CONFIG.worldHeight;
  const tower = scene.towerPosition || { x: 0, y: 0 };
  const exclusion = GAME_CONFIG.sizes.towerRadius + 80;
  const exclusionSq = exclusion * exclusion;

  const minSpacing = GAME_CONFIG.ingredientPickup.minSpacing;
  const minSpacingSq = minSpacing * minSpacing;

  // Группа для всех ингредиентов сцены (создаём, если не было).
  if (!scene.entities) scene.entities = {};
  if (!scene.entities.ingredients) {
    scene.entities.ingredients = scene.add.group();
  }

  // Список ключей — равномерное распределение.
  const keys = Object.keys(GAME_CONFIG.ingredients);

  const created = [];
  for (let i = 0; i < count; i++) {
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
      // Этап 4: не в здании.
      if (typeof scene.isInBuilding === 'function' && scene.isInBuilding(x, y, 12)) continue;

      // Соблюдаем minSpacing к уже созданным.
      let tooClose = false;
      for (let j = 0; j < created.length; j++) {
        const o = created[j];
        const ox = x - o.x;
        const oy = y - o.y;
        if (ox * ox + oy * oy < minSpacingSq) {
          tooClose = true;
          break;
        }
      }
      if (tooClose) continue;

      break;
    }

    // Случайный ключ типа.
    const key = keys[Phaser.Math.Between(0, keys.length - 1)];

    const ing = new Ingredient(scene, x, y, key);
    scene.entities.ingredients.add(ing);
    created.push(ing);
  }
  return created;
}
