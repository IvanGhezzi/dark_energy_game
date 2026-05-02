// ===== Cell — визуальная клетка лаборатории =====
// Один слот в башне волшебника. Может быть пустой или содержать пленницу.
// Перерисовывается лениво (по сравнению "версии" состояния) — каждый кадр
// быстрая проверка, реальный redraw только при изменении.
//
// Layout адаптивный под размер клетки (для сетки 2×5 при cellSlots=10
// клетки получаются ~180×94, для крупной сетки они крупнее).
//
// Публичный API:
//   cell.slotIdx                   — индекс слота
//   cell.redraw()                  — принудительная перерисовка
//   cell.update(time)              — раз в кадр; при изменении состояния redraw
//
// События (через scene.events):
//   'start-ritual' { captiveId, slotIdx } — игрок нажал «→ Ритуал»

import { GAME_CONFIG } from '../config.js';
import { gameState } from '../gameState.js';

export class Cell extends Phaser.GameObjects.Container {
  constructor(scene, slotIdx, x, y, w, h) {
    super(scene, x, y);
    scene.add.existing(this);

    this.slotIdx = slotIdx;
    this._w = w;
    this._h = h;

    // ----- Слой графики (фон, рамка, прутья, hp-бар) -----
    this._gfx = scene.add.graphics();
    this.add(this._gfx);

    // ----- Текстовые элементы создаются один раз, обновляется содержимое -----
    this._titleText = scene.add.text(8, 6, '', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '12px',
      color: '#e879a8',
      fontStyle: 'bold',
    });
    this.add(this._titleText);

    this._hpText = scene.add.text(w - 8, 6, '', {
      fontFamily: 'Consolas, "Courier New", monospace',
      fontSize: '11px',
      color: '#8b829e',
    }).setOrigin(1, 0);
    this.add(this._hpText);

    this._statusText = scene.add.text(8, h - 24, '', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '10px',
      color: '#a78bfa',
    });
    this.add(this._statusText);

    this._emptyText = scene.add.text(w / 2, h / 2, 'пусто', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '12px',
      color: '#5a526e',
      fontStyle: 'italic',
    }).setOrigin(0.5);
    this.add(this._emptyText);

    // ----- Кнопка удаления (правый верх): убить пленницу освободив клетку -----
    this._deleteBtn = scene.add.text(w - 4, 4, '✕', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '13px',
      color: '#7f1d1d',
      fontStyle: 'bold',
      backgroundColor: 'transparent',
      padding: { x: 4, y: 1 },
    }).setOrigin(1, 0);
    this.add(this._deleteBtn);
    this._deleteBtn.setInteractive({ useHandCursor: true });
    this._deleteBtn.on('pointerover', () => {
      if (this._deleteBtn.input && this._deleteBtn.input.enabled) {
        this._deleteBtn.setColor('#ef4444');
      }
    });
    this._deleteBtn.on('pointerout', () => {
      if (this._deleteBtn.input && this._deleteBtn.input.enabled) {
        this._deleteBtn.setColor('#7f1d1d');
      }
    });
    this._deleteBtn.on('pointerdown', () => {
      const captive = gameState.getCaptiveInCell(this.slotIdx);
      if (!captive) return;
      // Простое подтверждение — браузерный confirm. Если когда-нибудь
      // понадобится модал в стиле игры — заменю на DOM-модал.
      const ok = window.confirm(`Убить пленницу #${captive.id}? Эссенция не выделится.`);
      if (!ok) return;
      gameState.removeCaptive(captive.id);
      this.scene.events.emit('captive-died', { captiveId: captive.id, slotIdx: this.slotIdx });
      this.redraw();
    });

    // ----- Кнопка ритуала: компактный текст-кнопка справа внизу -----
    this._ritualBtn = scene.add.text(w - 6, h - 6, '→ Ритуал', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '11px',
      color: '#ffffff',
      backgroundColor: '#6d28d9',
      padding: { x: 6, y: 3 },
    }).setOrigin(1, 1);
    this.add(this._ritualBtn);

    this._ritualBtn.on('pointerover', () => {
      if (this._ritualBtn.input && this._ritualBtn.input.enabled) {
        this._ritualBtn.setBackgroundColor('#8b5cf6');
      }
    });
    this._ritualBtn.on('pointerout', () => {
      if (this._ritualBtn.input && this._ritualBtn.input.enabled) {
        this._ritualBtn.setBackgroundColor('#6d28d9');
      }
    });
    this._ritualBtn.on('pointerdown', () => {
      const captive = gameState.getCaptiveInCell(this.slotIdx);
      if (!captive || captive.state !== 'inCell') return;
      this.scene.events.emit('start-ritual', {
        captiveId: captive.id,
        slotIdx: this.slotIdx,
      });
    });

    this.setSize(w, h);
    this.setDepth(2);

    this._lastVersion = null;
    this.redraw();
  }

  // ===== Публичный метод: проверить изменения и перерисовать =====
  update(time) {
    const captive = gameState.getCaptiveInCell(this.slotIdx);
    const now = (this.scene && this.scene.time) ? this.scene.time.now : 0;

    const version = captive
      ? `${captive.id}|${captive.state}|${Math.floor(captive.hp)}|${Math.max(0, Math.floor((captive.cooldownEndsAt - now) / 1000))}`
      : 'empty';

    if (version !== this._lastVersion) {
      this._lastVersion = version;
      this.redraw();
    }
  }

  // ===== Публичный метод: полная перерисовка =====
  redraw() {
    const w = this._w;
    const h = this._h;
    const colors = GAME_CONFIG.labColors;
    const captive = gameState.getCaptiveInCell(this.slotIdx);
    const g = this._gfx;
    g.clear();

    // ----- Фон + рамка -----
    const bgColor = captive ? colors.cellOccupied : colors.cellEmpty;
    g.fillStyle(bgColor, 1);
    g.fillRect(0, 0, w, h);
    g.lineStyle(2, colors.cellBars, 1);
    g.strokeRect(0, 0, w, h);

    // ----- Декор: тонкие вертикальные «прутья» -----
    const barCount = 4;
    g.lineStyle(1, colors.cellBars, 0.3);
    for (let i = 1; i <= barCount; i++) {
      const bx = (w / (barCount + 1)) * i;
      g.lineBetween(bx, 4, bx, h - 4);
    }

    if (!captive) {
      // ----- Пустая клетка -----
      this._titleText.setVisible(false);
      this._hpText.setVisible(false);
      this._statusText.setVisible(false);
      this._emptyText.setVisible(true);
      this._setRitualButtonState('hidden');
      if (this._deleteBtn) {
        this._deleteBtn.setVisible(false);
        this._deleteBtn.disableInteractive();
      }
      return;
    }

    // ----- Клетка с пленницей -----
    this._emptyText.setVisible(false);
    this._titleText.setVisible(true);
    this._hpText.setVisible(true);
    this._statusText.setVisible(true);
    if (this._deleteBtn) {
      this._deleteBtn.setVisible(true);
      this._deleteBtn.setInteractive({ useHandCursor: true });
    }

    this._titleText.setText(`#${captive.id}`);
    this._hpText.setText(`${Math.ceil(captive.hp)}/${captive.hpMax}`);

    // ----- HP-бар (тонкий, под заголовком) -----
    const barX = 8;
    const barY = 22;
    const barW = w - 16;
    const barH = 5;
    const hpFrac = Math.max(0, Math.min(1, captive.hp / captive.hpMax));
    const lowHp = hpFrac < 0.3;
    const hpColor = lowHp ? colors.captiveLow : colors.captiveAlive;

    g.fillStyle(0x111018, 1);
    g.fillRect(barX, barY, barW, barH);
    g.fillStyle(hpColor, 1);
    g.fillRect(barX, barY, barW * hpFrac, barH);
    g.lineStyle(1, 0x3a2f55, 0.8);
    g.strokeRect(barX, barY, barW, barH);

    // ----- Статус (компактные строки) -----
    let statusStr = '';
    let statusColor = '#a78bfa';
    const now = this.scene.time.now;
    switch (captive.state) {
      case 'inCell':
        statusStr = 'в клетке';
        break;
      case 'onRitual':
        statusStr = 'на ритуале';
        statusColor = '#fbbf24';
        break;
      case 'cooldown': {
        const remaining = Math.max(0, Math.ceil((captive.cooldownEndsAt - now) / 1000));
        statusStr = `восст. ${remaining}с`;
        statusColor = '#5a526e';
        break;
      }
      case 'dead':
        statusStr = 'мертва';
        statusColor = '#b91c1c';
        break;
      default:
        statusStr = captive.state;
    }
    this._statusText.setText(statusStr);
    this._statusText.setColor(statusColor);

    // ----- Кнопка ритуала -----
    this._setRitualButtonState(captive.state === 'inCell' ? 'enabled' : 'disabled');
  }

  // ===== Внутренние утилиты =====

  _setRitualButtonState(state) {
    if (state === 'hidden') {
      this._ritualBtn.setVisible(false);
      this._ritualBtn.disableInteractive();
      return;
    }

    this._ritualBtn.setVisible(true);
    if (state === 'enabled') {
      this._ritualBtn.setBackgroundColor('#6d28d9');
      this._ritualBtn.setColor('#ffffff');
      this._ritualBtn.setInteractive({ useHandCursor: true });
    } else {
      this._ritualBtn.setBackgroundColor('#2a223e');
      this._ritualBtn.setColor('#5a526e');
      this._ritualBtn.disableInteractive();
    }
  }
}
