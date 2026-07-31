// ===== BootScene — стартовая сцена =====
// Загрузка нарисованных ассетов города и переход во вводную сцену.

import { GAME_CONFIG } from '../config.js';

const WIZARD_SPRITESHEETS = [
  ['assassin-back-attacking',       'back_attacking.png'],
  ['assassin-back-hurt',            'back_hurt.png'],
  ['assassin-back-idle',            'back_idle.png'],
  ['assassin-back-running',         'back_running.png'],
  ['assassin-back-walking',         'back_walking.png'],
  ['assassin-front-attacking',      'front_attacking.png'],
  ['assassin-front-hurt',           'front_hurt.png'],
  ['assassin-front-idle',           'front_idle.png'],
  ['assassin-front-idle-blinking',  'front_idle_blinking.png'],
  ['assassin-front-running',        'front_running.png'],
  ['assassin-front-walking',        'front_walking.png'],
  ['assassin-left-attacking',       'left_attacking.png'],
  ['assassin-left-hurt',            'left_hurt.png'],
  ['assassin-left-idle',            'left_idle.png'],
  ['assassin-left-idle-blinking',   'left_idle_blinking.png'],
  ['assassin-left-running',         'left_running.png'],
  ['assassin-left-walking',         'left_walking.png'],
  ['assassin-right-attacking',      'right_attacking.png'],
  ['assassin-right-hurt',           'right_hurt.png'],
  ['assassin-right-idle',           'right_idle.png'],
  ['assassin-right-idle-blinking',  'right_idle_blinking.png'],
  ['assassin-right-running',        'right_running.png'],
  ['assassin-right-walking',        'right_walking.png'],
  ['assassin-dying',                'dying.png'],
];

const TOWNSWOMAN_DIRECTIONS = ['front', 'back', 'left', 'right'];
const CIVILIAN_SPRITE_TYPES = ['townsman', 'child'];
const ENEMY_DIRECTIONS = ['front', 'back', 'left', 'right'];
const ENEMY_TYPES = ['guard', 'priest'];
const ENEMY_ANIMATIONS = {
  walking:   { frames: 16, frameRate: 12 },
  running:   { frames: 12, frameRate: 18 },
  attacking: { frames: 10, frameRate: 12 },
};
const CITY_MAP_BUILDINGS = [1, 2, 3, 4, 6, 7, 8, 9, 14, 16, 17, 18];
const CITY_MAP_DECOR = [
  ...[1, 2, 3, 4, 5, 6, 7, 10, 14, 15]
    .map((n) => [`decor-decor-${n}`, `decor_${n}.png`]),
  ...[1, 2, 3, 4, 6, 7]
    .map((n) => [`decor-greenery-${n}`, `greenery_${n}.png`]),
  ...[1, 2, 3, 4, 5, 6, 7]
    .map((n) => [`decor-stones-${n}`, `stones_${n}.png`]),
  ...[1, 2].map((n) => [`decor-tree-${n}`, `tree_${n}.png`]),
];
const CITY_MAP_GROUND = [
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => [`road-${n}`, `road/road_${n}.png`]),
  ...[1, 2, 5, 12, 14, 15, 20].map((n) => [`land-${n}`, `land/land_${n}.png`]),
];

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  preload() {
    for (const [key, file] of WIZARD_SPRITESHEETS) {
      this.load.spritesheet(key, `assets/characters/assassin/${file}`, {
        frameWidth: 120,
        frameHeight: 120,
      });
    }

    for (const direction of TOWNSWOMAN_DIRECTIONS) {
      this.load.spritesheet(
        `townswoman-${direction}-walking`,
        `assets/characters/townswoman/${direction}_walking.png`,
        {
          frameWidth: 480,
          frameHeight: 480,
        },
      );
    }

    for (const civilian of CIVILIAN_SPRITE_TYPES) {
      for (const direction of TOWNSWOMAN_DIRECTIONS) {
        this.load.spritesheet(
          `${civilian}-${direction}-walking`,
          `assets/characters/${civilian}/${direction}_walking.png`,
          {
            frameWidth: 480,
            frameHeight: 480,
          },
        );
      }
    }

    for (const enemy of ENEMY_TYPES) {
      for (const direction of ENEMY_DIRECTIONS) {
        for (const action of Object.keys(ENEMY_ANIMATIONS)) {
          this.load.spritesheet(
            `${enemy}-${direction}-${action}`,
            `assets/characters/${enemy}/${direction}_${action}.png`,
            {
              frameWidth: 480,
              frameHeight: 480,
            },
          );
        }
      }
    }

    this.load.image('city-cobblestone', 'assets/city/terrain/cobblestone.webp');
    this.load.image('city-alley-fog', 'assets/city/terrain/alley_fog_perlin.webp');
    this.load.image('building-house-small', 'assets/city/buildings/building_house_small.webp');
    this.load.image('building-house-l', 'assets/city/buildings/building_house_l.webp');
    this.load.image('building-guildhall', 'assets/city/buildings/building_guildhall.webp');
    this.load.image('city-cathedral', 'assets/city/buildings/cathedral.webp');
    this.load.image('city-tower', 'assets/city/buildings/tower.webp');

    for (const ingredient of Object.values(GAME_CONFIG.ingredients)) {
      if (typeof ingredient.textureKey === 'string' && ingredient.textureKey
          && typeof ingredient.icon === 'string' && ingredient.icon) {
        this.load.image(ingredient.textureKey, ingredient.icon);
      }
    }

    // Карта 4 хранится в формате редактора и загружается напрямую, чтобы
    // расстановка объектов не дублировалась вручную в level-файле.
    this.load.json('city-map4', '../Concept%20Art/Assets/Maps/map4.json?v=fog3');
    for (const building of CITY_MAP_BUILDINGS) {
      this.load.image(
        `building-${building}-1`,
        `../Town/craftpix-435261-autumn-medieval-city-2d-tileset/PNG/buildings/building_${building}/building_1.png`,
      );
    }
    for (const [key, file] of CITY_MAP_DECOR) {
      this.load.image(
        key,
        `../Town/craftpix-435261-autumn-medieval-city-2d-tileset/PNG/decor/${file}`,
      );
    }
    for (const [key, file] of CITY_MAP_GROUND) {
      this.load.image(
        key,
        `../Town/craftpix-435261-autumn-medieval-city-2d-tileset/PNG/${file}`,
      );
    }
    this.load.image('cathedral', '../Town/generated_buildings/cathedral.png');
    this.load.image('wizard-tower-v3', '../Town/generated_buildings/wizard_tower_v3.png');
  }

  create() {
    for (const direction of TOWNSWOMAN_DIRECTIONS) {
      const animationKey = `citizen-woman-${direction}-walking`;
      if (this.anims.exists(animationKey)) continue;

      this.anims.create({
        key: animationKey,
        frames: this.anims.generateFrameNumbers(
          `townswoman-${direction}-walking`,
          {
            start: 0,
            end: 19,
          },
        ),
        frameRate: 14,
        repeat: -1,
      });
    }

    for (const civilian of CIVILIAN_SPRITE_TYPES) {
      for (const direction of TOWNSWOMAN_DIRECTIONS) {
        const textureKey = `${civilian}-${direction}-walking`;
        const animationKey = `citizen-${civilian}-${direction}-walking`;
        if (this.anims.exists(animationKey)) continue;

        this.anims.create({
          key: animationKey,
          frames: this.anims.generateFrameNumbers(textureKey, {
            start: 0,
            end: 15,
          }),
          frameRate: 12,
          repeat: -1,
        });
      }
    }

    for (const enemy of ENEMY_TYPES) {
      for (const direction of ENEMY_DIRECTIONS) {
        for (const [action, definition] of Object.entries(ENEMY_ANIMATIONS)) {
          const animationKey = `${enemy}-${direction}-${action}`;
          if (this.anims.exists(animationKey)) continue;

          this.anims.create({
            key: animationKey,
            frames: this.anims.generateFrameNumbers(animationKey, {
              start: 0,
              end: definition.frames - 1,
            }),
            frameRate: definition.frameRate,
            repeat: -1,
          });
        }
      }
    }

    // После загрузки переходим в IntroScene (вводной экран).
    this.scene.start('IntroScene');
  }
}
