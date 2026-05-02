// ===== Priest — священник города =====
// Подкласс Guard. Делит всю FSM/механику преследования и захвата,
// отличается:
//   - параметрами (GAME_CONFIG.priest: дальше зрение, чуть медленнее);
//   - видит сквозь маскировку (sneak не помогает — _sneakModifier = 1.0);
//   - визуально: белый квадрат с крестом «+», подпись «Priest».
//
// Спавн — функцией spawnPriests, аналогичной spawnGuards.
// В CityScene спавн произойдёт через AlarmManager (задача #18),
// здесь — только класс и фабрика.

import { GAME_CONFIG } from '../config.js';
import { Guard } from './Guard.js';

export class Priest extends Guard {
  constructor(scene, waypoints) {
    // Передаём в базовый класс конфиг священника — оттуда читаются
    // visionRange/visionAngle/captureRadius/captureTime/speedPatrol/speedChase.
    super(scene, waypoints, GAME_CONFIG.priest);
  }

  // Видит крадущегося так же, как обычного — флаг seesThroughSneak.
  _sneakModifier(/* wizard */) {
    return 1.0;
  }

  // Свой цвет конуса зрения (белый из палитры).
  _visionConeColor() {
    return GAME_CONFIG.colors.priestVisionCone;
  }

  // Священник всегда подозрителен — даже идущий волшебник его раздражает.
  _ignoresWalking() {
    return false;
  }

  // ===== Визуал священника =====
  // Белый квадрат с тонкой обводкой и крестом «+» в центре.
  _buildVisual(scene, r, side) {
    this._body = scene.add.graphics();
    // Тело — белый квадрат.
    this._body.fillStyle(GAME_CONFIG.colors.priest, 1);
    this._body.fillRect(-r, -r, side, side);
    // Обводка — тёмная, чтобы белое тело читалось на светлом фоне.
    this._body.lineStyle(2, 0x1a1428, 1);
    this._body.strokeRect(-r, -r, side, side);

    // Крест «+» внутри. Тёмные линии шириной 3px,
    // длина — около половины стороны квадрата.
    const armLen = Math.floor(r * 0.7);
    this._body.lineStyle(3, 0x1a1428, 1);
    this._body.lineBetween(-armLen, 0, armLen, 0);   // горизонталь
    this._body.lineBetween(0, -armLen, 0, armLen);   // вертикаль

    this.add(this._body);

    // Подпись.
    this._label = scene.add.text(0, r + 6, 'Priest', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '11px',
      color: '#fafafa',
    }).setOrigin(0.5, 0);
    this.add(this._label);
  }
}

// ===== Фабрика: расставить N священников по маршрутам =====
// patrols — массив маршрутов: [ [{x,y},{x,y},...], ... ]
// Возвращает массив созданных Priest. AlarmManager будет вызывать
// этот хелпер с маршрутами, выбранными по уровню тревоги.
export function spawnPriests(scene, patrols) {
  const created = [];
  for (let i = 0; i < patrols.length; i++) {
    const priest = new Priest(scene, patrols[i]);
    scene.entities.guards.add(priest);
    created.push(priest);
  }
  return created;
}
