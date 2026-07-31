// ===== Priest — священник города =====
// Подкласс Guard. Делит всю FSM/механику преследования и захвата,
// отличается:
//   - параметрами (GAME_CONFIG.priest: дальше зрение, чуть медленнее);
//   - видит сквозь маскировку (sneak не помогает — _sneakModifier = 1.0);
//   - визуально: собственные четырёхнаправленные анимации.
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

  _animationPrefix() {
    return 'priest';
  }

  _buildVisual(scene) {
    super._buildVisual(scene);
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
