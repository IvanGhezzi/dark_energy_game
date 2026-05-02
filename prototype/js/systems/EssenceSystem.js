// ===== EssenceSystem — пассивный сбор эссенции с пленниц =====
// GDD §5.3: каждая пленница в клетке медленно теряет HP, и каждая
// потерянная единица HP конвертируется в эссенцию. Базовая «капля»
// идёт даже когда игрок в городе (но обновляется только пока сцена
// активна — это упрощение прототипа).
//
// Тик считается по аккумулированной delta из update() — без setInterval,
// так что pause/scene-switch ведут себя корректно.
//
// События (через scene.events):
//   'captive-died' { captiveId, slotIdx } — пленница умерла во время дрена

import { GAME_CONFIG } from '../config.js';
import { gameState } from '../gameState.js';

export class EssenceSystem {
  constructor(scene) {
    this.scene = scene;

    const cfg = GAME_CONFIG.lab;
    this.essencePerHp = cfg.essencePerHp;
    this.tickMs = cfg.essenceTickMs;

    // Аккумулятор delta — копит миллисекунды до следующего тика
    this._acc = 0;
  }

  // ===== Эффективная капля HP за один тик =====
  // Читаем актуальное значение каждый тик через gameState — так работает
  // апгрейд drainBoost (применяется сразу после крафта, без рестарта сцены).
  _drainPerTick() {
    const perMin = gameState.getEffectiveDrainPerMin();
    return (perMin / 60) * (this.tickMs / 1000);
  }

  // ===== Главный апдейт (вызывается из TowerScene.update) =====
  update(time, delta) {
    this._acc += delta;
    while (this._acc >= this.tickMs) {
      this._acc -= this.tickMs;
      this._tick();
    }
  }

  // ===== Один тик: дренируем всех в клетках =====
  _tick() {
    const now = this.scene.time.now;

    // ----- Сначала: возврат пленниц из cooldown в inCell, если время вышло -----
    // Без этого после ритуала пленница залипает в 'cooldown' навсегда
    // и больше никогда не отдаёт пассивную эссенцию и не может попасть
    // на новый ритуал. Это починка реального бага из аудита Этапа 2.
    for (const c of gameState.captives) {
      if (c.state === 'cooldown' && now >= (c.cooldownEndsAt || 0)) {
        c.state = 'inCell';
        c.cooldownEndsAt = 0;
      }
    }

    // Копируем массив id, потому что damageCaptive может удалить пленницу
    // прямо из gameState.captives (массив сжимается на лету).
    const snapshot = gameState.captives.slice();
    const drainPerTick = this._drainPerTick();
    for (const c of snapshot) {
      if (c.state !== 'inCell') continue;

      // Аккумулируем дробный HP-долг на самой пленнице, чтобы не
      // терять копейки от деления — целые единицы списываем атомарно.
      if (typeof c.pendingHpLoss !== 'number') c.pendingHpLoss = 0;
      c.pendingHpLoss += drainPerTick;

      if (c.pendingHpLoss < 1) continue;

      const hpToDrain = Math.floor(c.pendingHpLoss);
      c.pendingHpLoss -= hpToDrain;

      // Запоминаем slotIdx ДО возможной смерти (removeCaptive обнулит cells)
      const slotIdx = gameState.cells.indexOf(c.id);

      const died = gameState.damageCaptive(c.id, hpToDrain);
      gameState.addEssence(hpToDrain * this.essencePerHp);

      if (died) {
        this.scene.events.emit('captive-died', {
          captiveId: c.id,
          slotIdx,
        });
      }
    }
  }

  // ===== Очистка (вызывается при shutdown сцены, если потребуется) =====
  destroy() {
    this.scene = null;
    this._acc = 0;
  }
}
