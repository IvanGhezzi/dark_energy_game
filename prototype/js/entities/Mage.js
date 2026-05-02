// ===== Mage — городской маг =====
// Подкласс Guard. Делит всю FSM, отличается:
//   - параметрами (GAME_CONFIG.mage: узкий, длинный конус, медленнее);
//   - крадущегося замечает чуть лучше стражника, но хуже священника
//     (_sneakModifier = 0.7);
//   - визуально: голубой круг (меньше стражника) с тремя точками-руной;
//   - СПЕЦСПОСОБНОСТЬ: если маг видит волшебника во время каста —
//     эмитит на сцене событие 'mage-interrupts-cast'. CaptureSystem
//     ловит его и прерывает каст. Дебаунс: одно событие на один каст.
//
// Спавн — функцией spawnMages. Подключение в CityScene произойдёт
// через AlarmManager (задача #18). Здесь — только класс и фабрика.

import { GAME_CONFIG } from '../config.js';
import { Guard } from './Guard.js';

export class Mage extends Guard {
  constructor(scene, waypoints) {
    super(scene, waypoints, GAME_CONFIG.mage);

    // Дебаунс прерывания каста: пока этот флаг true, повторно
    // событие не шлём; флаг сбрасывается, когда сцена сообщает,
    // что каст закончился (_wizardIsCasting = false).
    this._castInterruptSent = false;
  }

  // Маг немного лучше стражника видит крадущегося, но хуже священника.
  _sneakModifier(/* wizard */) {
    return 0.7;
  }

  _visionConeColor() {
    return GAME_CONFIG.colors.mageVisionCone;
  }

  // Маг тоже всегда подозрителен (как и священник).
  _ignoresWalking() {
    return false;
  }

  // ===== Визуал мага =====
  // Голубой круг (радиус меньше стражника) с тремя точками-руной
  // (равносторонний треугольник внутри).
  _buildVisual(scene, r, side) {
    // Маг немного меньше стражника визуально — берём 75% радиуса.
    const mr = Math.floor(r * 0.75);

    this._body = scene.add.graphics();
    // Тело — голубой круг.
    this._body.fillStyle(GAME_CONFIG.colors.mage, 1);
    this._body.fillCircle(0, 0, mr);
    // Тонкая белая обводка для читаемости.
    this._body.lineStyle(2, 0xffffff, 1);
    this._body.strokeCircle(0, 0, mr);

    // Три точки-«руна» — вершины равностороннего треугольника
    // внутри круга. Радиус расположения — 0.45 * mr, чтобы точки
    // не залезали на обводку.
    this._body.fillStyle(0xffffff, 1);
    const dotR = 2;
    const ringR = mr * 0.45;
    for (let i = 0; i < 3; i++) {
      const a = -Math.PI / 2 + i * (Math.PI * 2 / 3);
      const dx = Math.cos(a) * ringR;
      const dy = Math.sin(a) * ringR;
      this._body.fillCircle(dx, dy, dotR);
    }

    this.add(this._body);

    // Подпись (под кругом, на той же позиции, что и у стражника).
    this._label = scene.add.text(0, r + 6, 'Mage', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '11px',
      color: '#67e8f9',
    }).setOrigin(0.5, 0);
    this.add(this._label);
  }

  // ===== Главный апдейт =====
  // Базовая логика — у Guard. Добавляем проверку прерывания каста:
  // если маг видит волшебника И сцена помечена как «идёт каст» —
  // эмитим событие один раз за активный каст.
  update(time, delta) {
    super.update(time, delta);

    // Сцена уже не в касте — сбрасываем дебаунс, готовы стрелять
    // снова при следующем касте.
    if (!this.scene._wizardIsCasting) {
      this._castInterruptSent = false;
      return;
    }

    // Сцена в касте, но мы уже стрельнули — выходим.
    if (this._castInterruptSent) return;

    // Видим волшебника во время каста — прерываем дистанционно.
    if (this._canSeeWizard()) {
      this._castInterruptSent = true;
      this.scene.events.emit('mage-interrupts-cast', { mage: this });
    }
  }
}

// ===== Фабрика: расставить N магов по маршрутам =====
// patrols — массив маршрутов: [ [{x,y},{x,y},...], ... ]
// Возвращает массив созданных Mage. AlarmManager будет вызывать
// этот хелпер с маршрутами, выбранными по уровню тревоги.
export function spawnMages(scene, patrols) {
  const created = [];
  for (let i = 0; i < patrols.length; i++) {
    const mage = new Mage(scene, patrols[i]);
    scene.entities.guards.add(mage);
    created.push(mage);
  }
  return created;
}
