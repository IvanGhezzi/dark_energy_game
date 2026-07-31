// ===== RitualSystem — активная фаза кликер-ритуала =====
// GDD §5.4: игрок жмёт «На ритуал» из клетки — пленница перемещается на
// центральный стол на время durationMs. В это время игрок кликает на
// большую кнопку «Экзекуция», получая essencePerClick за клик. По итогу
// ритуала пленница теряет hpCostBase * multiplier hp и уходит в кулдаун.
//
// Урон применяется ОДНОЙ ПАЧКОЙ в конце (см. GDD §5.4: "после завершения
// ритуала пленница теряет 10–30 hp"). Per-click — только эссенция.
//
// События (через scene.events):
//   'ritual-started'  { captiveId }
//   'ritual-finished' { captiveId, totalEssence }

import { GAME_CONFIG } from '../config.js';
import { gameState } from '../gameState.js';

export class RitualSystem {
  constructor(scene) {
    this.scene = scene;
    this.tablePos = scene.ritualTablePosition; // { x, y, r }

    // ----- Состояние ритуала -----
    this.active = false;
    this.captiveId = null;
    this.slotIdx = null;
    this.elapsedMs = 0;
    this.clicks = 0;
    this.accumulatedEssence = 0;
    this.multiplier = GAME_CONFIG.ritual.multiplierBase;
    this.ritualType = 'base';

    // Список GameObjects, созданных под активный ритуал — для пакетного destroy
    this._uiObjects = [];

    // Графика прогресс-кольца (создаётся при старте, пересоздаётся каждый кадр)
    this._ringGfx = null;
  }

  // ===== Запуск ритуала =====
  startRitual(captiveId, slotIdx, ritualType = 'base') {
    // Гард: один ритуал за раз
    if (this.active) return false;

    const captive = gameState.getCaptive(captiveId);
    if (!captive || captive.state !== 'inCell') return false;

    this.active = true;
    this.captiveId = captiveId;
    this.slotIdx = slotIdx;
    this.ritualType = ritualType;
    this.elapsedMs = 0;
    this.clicks = 0;
    this.accumulatedEssence = 0;

    // Конфигурация выбранного типа ритуала (множитель + hp-цена).
    const typeCfg = (GAME_CONFIG.ritual.types && GAME_CONFIG.ritual.types[ritualType])
      || GAME_CONFIG.ritual.types.base;
    this.multiplier = typeCfg.multiplier;
    this._hpCost = typeCfg.hpCost;

    // Помечаем пленницу
    captive.state = 'onRitual';

    // Перерисовать клетку источника, чтобы статус "на ритуале" появился
    if (this.scene.cells && this.scene.cells[slotIdx]) {
      this.scene.cells[slotIdx].redraw();
    }

    // Скрыть подсказку-заглушку
    if (this.scene.ritualHint) this.scene.ritualHint.setVisible(false);

    // Переключаем сигил на столе на «активный» — gold для базы, blood для крови.
    if (this.scene.ritualCircleSprite) {
      const tex = ritualType === 'blood' ? 'ritual_circle_blood' : 'ritual_circle_gold';
      this.scene.ritualCircleSprite.setTexture(tex);
    }

    // Построить UI
    this._buildUI(captive);

    this.scene.events.emit('ritual-started', { captiveId });
    return true;
  }

  // ===== Завершение ритуала =====
  _finishRitual(success = true) {
    if (!this.active) return;

    const captiveId = this.captiveId;
    const slotIdx = this.slotIdx;
    const totalEssence = this.accumulatedEssence;
    const captive = gameState.getCaptive(captiveId);

    if (success && captive && captive.state !== 'dead') {
      // Финальный урон одной пачкой — берём из конфига выбранного типа.
      const dmg = Math.round(this._hpCost || GAME_CONFIG.ritual.hpCostBase);
      const died = gameState.damageCaptive(captiveId, dmg);

      // Бонус за завершение ритуала (поверх per-click эссенции)
      const bonus = Math.round(GAME_CONFIG.ritual.essencePerClick * 5 * this.multiplier);
      gameState.addEssence(bonus);

      if (!died) {
        // Уходит в кулдаун. Длительность — эффективная (учитывает апгрейд
        // cooldownCut: −30%). Применяется сразу после крафта.
        const fresh = gameState.getCaptive(captiveId);
        if (fresh) {
          fresh.state = 'cooldown';
          fresh.cooldownEndsAt = this.scene.time.now + gameState.getEffectiveRitualCooldownMs();
        }
      }
      // Если died — уже удалена из gameState, сцена услышит свой captive-died,
      // но так как _finishRitual может быть вызван по таймауту без эмита,
      // на всякий случай перерисуем клетку ниже.
    }

    // Снести UI
    this._teardownUI();

    // Перерисовать исходную клетку (статус — кулдаун или пусто)
    if (this.scene.cells && this.scene.cells[slotIdx]) {
      this.scene.cells[slotIdx].redraw();
    }

    // Показать заглушку обратно
    if (this.scene.ritualHint) this.scene.ritualHint.setVisible(true);

    // Возвращаем idle-сигил на столе
    if (this.scene.ritualCircleSprite) {
      this.scene.ritualCircleSprite.setTexture('ritual_circle_idle');
    }

    // Сброс состояния
    this.active = false;
    this.captiveId = null;
    this.slotIdx = null;
    this.elapsedMs = 0;
    this.clicks = 0;
    this.accumulatedEssence = 0;

    this.scene.events.emit('ritual-finished', { captiveId, totalEssence });
  }

  // ===== Главный апдейт (вызывается из TowerScene.update) =====
  update(time, delta) {
    if (!this.active) return;

    this.elapsedMs += delta;

    // Если пленница умерла мимо нас (пассивный дрен) — досрочно гасим ритуал
    const captive = gameState.getCaptive(this.captiveId);
    if (!captive || captive.state === 'dead') {
      this._finishRitual(false);
      return;
    }

    // Обновляем прогресс-кольцо и счётчики
    this._redrawProgressRing();
    if (this._clicksText) {
      this._clicksText.setText('Кликов: ' + this.clicks);
    }
    if (this._essenceText) {
      this._essenceText.setText('Эссенции: ' + Math.round(this.accumulatedEssence));
    }

    // Финиш по времени
    if (this.elapsedMs >= GAME_CONFIG.ritual.durationMs) {
      this._finishRitual(true);
    }
  }

  // ===== Сборка UI на ритуальном столе =====
  _buildUI(captive) {
    const scene = this.scene;
    const { x: cx, y: cy, r } = this.tablePos;

    // Заголовок над столом
    this._titleText = scene.add.text(cx, cy - r - 22, 'ПЛЕННИЦА #' + captive.id, {
      fontFamily: 'Cinzel, Segoe UI, serif',
      fontSize: '18px',
      color: '#fbbf24',
      fontStyle: 'bold',
    }).setOrigin(0.5);
    this._uiObjects.push(this._titleText);

    // Кольцо прогресса (Graphics, перерисовываем в update)
    this._ringGfx = scene.add.graphics();
    this._uiObjects.push(this._ringGfx);

    // Кнопка экзекуции по центру стола
    this._executionBtn = scene.add.text(cx, cy, '🩸 ЭКЗЕКУЦИЯ', {
      fontFamily: 'Cinzel, Segoe UI, serif',
      fontSize: '22px',
      color: '#ffffff',
      backgroundColor: '#7f1d1d',
      padding: { x: 22, y: 14 },
      align: 'center',
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    this._uiObjects.push(this._executionBtn);

    this._executionBtn.on('pointerover', () => {
      if (!this.active) return;
      this._executionBtn.setBackgroundColor('#b91c1c');
    });
    this._executionBtn.on('pointerout', () => {
      if (!this.active) return;
      this._executionBtn.setBackgroundColor('#7f1d1d');
    });
    this._executionBtn.on('pointerdown', () => this._onClick());

    // Счётчики под столом
    this._clicksText = scene.add.text(cx - 80, cy + r + 18, 'Кликов: 0', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '14px',
      color: '#a78bfa',
    }).setOrigin(0.5, 0);
    this._uiObjects.push(this._clicksText);

    this._essenceText = scene.add.text(cx + 80, cy + r + 18, 'Эссенции: 0', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '14px',
      color: '#fbbf24',
      fontStyle: 'bold',
    }).setOrigin(0.5, 0);
    this._uiObjects.push(this._essenceText);

    // Подсказка снизу
    this._hintText = scene.add.text(cx, cy + r + 44, 'Кликай как можно быстрее!', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '12px',
      color: '#5a526e',
      fontStyle: 'italic',
    }).setOrigin(0.5, 0);
    this._uiObjects.push(this._hintText);

    // Первичная отрисовка кольца
    this._redrawProgressRing();
  }

  // ===== Обработка клика по кнопке экзекуции =====
  _onClick() {
    if (!this.active) return;

    this.clicks++;
    const gain = GAME_CONFIG.ritual.essencePerClick * this.multiplier;
    this.accumulatedEssence += gain;

    // Real-time award в глобальный счётчик
    gameState.addEssence(gain);

    // Юити-фидбек: цветной flash + лёгкий пульс размера
    const btn = this._executionBtn;
    if (btn) {
      btn.setBackgroundColor('#fbbf24');
      this.scene.tweens.add({
        targets: btn,
        scale: 1.1,
        duration: 60,
        yoyo: true,
        ease: 'Quad.easeOut',
        onComplete: () => {
          if (!this.active || !btn.active) return;
          btn.setScale(1);
          btn.setBackgroundColor('#7f1d1d');
        },
      });
    }
  }

  // ===== Перерисовка кольца прогресса =====
  _redrawProgressRing() {
    if (!this._ringGfx) return;
    const { x: cx, y: cy, r } = this.tablePos;
    const frac = Math.min(1, this.elapsedMs / GAME_CONFIG.ritual.durationMs);
    const ringR = r + 8;

    const g = this._ringGfx;
    g.clear();

    // Подложка кольца
    g.lineStyle(6, 0x2a223e, 1);
    g.strokeCircle(cx, cy, ringR);

    if (frac > 0) {
      const start = -Math.PI / 2;
      const end = start + Math.PI * 2 * frac;
      g.lineStyle(6, GAME_CONFIG.labColors.ritualGlow, 1);
      g.beginPath();
      g.arc(cx, cy, ringR, start, end, false);
      g.strokePath();
    }
  }

  // ===== Снос UI =====
  _teardownUI() {
    for (const obj of this._uiObjects) {
      if (obj && obj.destroy) obj.destroy();
    }
    this._uiObjects = [];
    this._ringGfx = null;
    this._titleText = null;
    this._executionBtn = null;
    this._clicksText = null;
    this._essenceText = null;
    this._hintText = null;
  }

  // ===== Полная очистка =====
  destroy() {
    this._teardownUI();
    if (this.scene && this.scene.ritualHint) {
      this.scene.ritualHint.setVisible(true);
    }
    this.scene = null;
    this.active = false;
  }
}
