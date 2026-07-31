// ===== city_01 — первый район ночной охоты =====
// Данные карты вынесены из CityScene, чтобы новые районы добавлялись как
// отдельные level-файлы, а не правкой логики сцены.

import { GAME_CONFIG } from '../config.js';

export const CITY_01 = {
  id: 'city_01',
  title: 'Старый город',

  width: GAME_CONFIG.viewWidth * 3,
  height: GAME_CONFIG.viewHeight * 3,

  backgroundColor: GAME_CONFIG.colors.bgCity,
  debugGrid: {
    enabled: false,
    cellSize: 80,
    screenLines: true,
  },

  tower: {
    x: 526,
    y: 1732,
    radius: GAME_CONFIG.sizes.towerRadius,
    scale: 2.027,
    returnRadius: 130,
    returnTimeMs: 1500,
  },

  // Расстановка импортирована из Concept Art/Assets/Maps/map1.json.
  alleys: [
    { id: 'alley_mrknxuav_15', x: 1404, y: 440,  w: 130, h: 600, alpha: 0.48 },
    { id: 'alley_mrknxyk5_16', x: 2319, y: 1156, w: 130, h: 600, alpha: 0.48 },
    { id: 'alley_mrkny1nf_17', x: 3277, y: 427,  w: 130, h: 600, alpha: 0.48 },
    { id: 'alley_mrkny7dj_18', x: 212,  y: 397,  w: 130, h: 600, alpha: 0.48 },
    { id: 'alley_mrknzj3n_22', x: 1,    y: 842,  w: 211, h: 149, alpha: 0.48 },
  ],

  cathedral: {
    x: 2250,
    y: 613,
    radius: 480,
    scale: 1.418,
    color: 0xc7b8e0,
    outlineColor: 0xfafafa,
  },

  // x/y — верхний левый угол габаритов уже повёрнутого изображения.
  // Размер задаётся только равномерным scale: пропорции ассетов сохраняются.
  buildings: [
    { id: 'west_04', asset: 'building-house-l', x: 1434, y: 1191, scale: 1.531, angle: 90, flipY: true },
    { id: 'guildhall_mrknks3j_2', asset: 'building-guildhall', x: 1536, y: 391, scale: 1.506, angle: 90 },
    { id: 'house-small_mrknseii_2', asset: 'building-house-small', x: 2060, y: 1159, scale: 1.87, angle: 90 },
    { id: 'house-l_mrknsx6c_3', asset: 'building-house-l', x: 2700, y: 1167, scale: 1.74, angle: 270 },
    { id: 'building_mrknt8ll_4', asset: 'building-house-l', x: 2460, y: 1165, scale: 1.744, angle: 90 },
    { id: 'building_mrknu116_5', asset: 'building-house-small', x: 3391, y: 1171, scale: 1.87, angle: 90 },
    { id: 'building_mrknu6tw_6', asset: 'building-house-small', x: 3407, y: 428, scale: 1.87, angle: 90 },
    { id: 'building_mrknugwi_7', asset: 'building-house-small', x: 2704, y: 429, scale: 1.768, angle: 0 },
    { id: 'building_mrknut0b_8', asset: 'building-house-small', x: 2701, y: 690, scale: 1.768, angle: 0 },
    { id: 'building_mrknuyjw_9', asset: 'building-house-small', x: 947, y: 1250, scale: 1.462, angle: 330 },
    { id: 'building_mrknv8z0_10', asset: 'building-house-l', x: 854, y: 409, scale: 1.676, angle: 90 },
    { id: 'building_mrknvzqv_12', asset: 'building-house-small', x: 1026, y: 1440, scale: 1.462, angle: 330 },
    { id: 'building_mrknws5r_13', asset: 'building-house-small', x: 747, y: 930, scale: 1.403, angle: 330 },
    { id: 'building_mrknx5cw_14', asset: 'building-house-small', x: 1221, y: 646, scale: 1.403, angle: 90 },
    { id: 'building_mrknye9l_19', asset: 'building-guildhall', x: 322, y: 376, scale: 1.373, angle: 90 },
    { id: 'building_mrknyjdw_20', asset: 'building-guildhall', x: 19, y: 988, scale: 1.341, angle: 0 },
    { id: 'building_mrknyxie_21', asset: 'building-house-small', x: 18, y: 385, scale: 1.403, angle: 90 },
    { id: 'building_mrko0csh_23', asset: 'building-guildhall', x: 1322, y: 1862, scale: 1.24, angle: 0 },
    { id: 'building_mrko0ow9_24', asset: 'building-guildhall', x: 2022, y: 1862, scale: 1.24, angle: 0 },
    { id: 'building_mrko0s0s_25', asset: 'building-guildhall', x: 2597, y: 1862, scale: 1.24, angle: 0 },
    { id: 'building_mrko1guh_26', asset: 'building-house-small', x: 3324, y: 1917, scale: 1.478, angle: 0 },
    { id: 'building_mrko1q1p_27', asset: 'building-guildhall', x: 2578, y: 0, scale: 1.24, angle: 0 },
    { id: 'building_mrko1vy5_28', asset: 'building-guildhall', x: 3294, y: 0, scale: 1.24, angle: 0 },
    { id: 'building_mrko210a_29', asset: 'building-guildhall', x: 1121, y: 0, scale: 1.24, angle: 0 },
    { id: 'building_mrko279o_30', asset: 'building-house-small', x: 0, y: 0, scale: 1.955, angle: 0 },
  ],

  spawns: {
    citizens: GAME_CONFIG.night.citizenCount,
    ingredients: GAME_CONFIG.night.ingredientCount,
  },

  patrolZones: [
    { id: 'top_left',      x: 200,  y: 200,  w: 1528, h: 664 },
    { id: 'top_right',     x: 2112, y: 200,  w: 1528, h: 664 },
    { id: 'center',        x: 1152, y: 756,  w: 1536, h: 648 },
    { id: 'bottom_left',   x: 691,  y: 1296, w: 1152, h: 556 },
    { id: 'bottom_right',  x: 2112, y: 1296, w: 1613, h: 664 },
    { id: 'center_bottom', x: 1152, y: 1404, w: 1536, h: 448 },
  ],

  // Ручные маршруты идут по широким улицам и не режут здания/переулки.
  patrolRoutes: [
    [{ x: 100, y: 300 }, { x: 1400, y: 300 }],
    [{ x: 1600, y: 300 }, { x: 2600, y: 300 }],
    [{ x: 2700, y: 300 }, { x: 3700, y: 300 }],
    [{ x: 100, y: 1110 }, { x: 3700, y: 1110 }],
    [{ x: 700, y: 300 }, { x: 700, y: 1110 }],
    [{ x: 1350, y: 300 }, { x: 1350, y: 1110 }],
    [{ x: 2600, y: 300 }, { x: 2600, y: 1110 }],
    [{ x: 700, y: 1810 }, { x: 2300, y: 1810 }],
    [{ x: 2500, y: 1830 }, { x: 3700, y: 1830 }],
  ],

  cathedralPatrolRoutes: [
    [{ x: 2000, y: 300 }, { x: 2560, y: 300 }, { x: 2560, y: 920 }, { x: 2000, y: 920 }],
    [{ x: 1980, y: 950 }, { x: 2280, y: 1060 }, { x: 2580, y: 950 }],
  ],
};
