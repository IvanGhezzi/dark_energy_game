// ===== Altar — алтарь призыва (правая панель) =====
// GDD §5.5: игрок копит эссенцию до essenceGoal, затем жмёт большую
// кнопку «ПРОВЕСТИ РИТУАЛ ПРИЗЫВА» — победа.
//
// Визуально: вертикальный прогресс-бар внутри уже отрисованной
// сценой декоративной зоны алтаря, текст «X / Y» сверху, и кнопка
// под баром, которая активна только когда essence >= essenceGoal.
//
// Перерисовка ленивая: сравниваем «версию» (current essence + ready flag).

import { GAME_CONFIG } from '../config.js';
import { gameState } from '../gameState.js';

export class Altar extends Phaser.GameObjects.Container {
  constructor(scene) {
    super(scene, 0, 0);
    scene.add.existing(this);

    this.scene = scene;
    const pos = scene.altarPosition; // { x, y, w, h }
    this._pos = pos;

    // Геометрия бара — вертикальный «сосуд» под декоративным кругом.
    // Важно: бар + текст + кнопка призыва должны умещаться внутри
    // нижней зоны algar (до y = pos.y + pos.h/2 ~= 575). Раньше при
    // pos.h≈570 кнопка вылетала за нижний край canvas (y≈789).
    const barW = 36;
    const barX = pos.x - barW / 2;
    // Декоративный круг был нарисован на (pos.x, pos.y - 40) c r=70.
    // Нижняя кромка круга ≈ pos.y + 30. Стартуем бар чуть ниже.
    const barY = pos.y + 40;
    // Резервируем место снизу под кнопку (~70px) и счётчик (~20px сверху).
    // Нижняя граница зоны алтаря = pos.y + pos.h / 2 (мы храним pos.y,h
    // от центра, поэтому используем pos.y + pos.h / 2 - 80 как лимит).
    const bottomLimit = pos.y + pos.h / 2 - 80;
    const barH = Math.max(120, bottomLimit - barY);

    this._barRect = { x: barX, y: barY, w: barW, h: barH };

    // ----- Графика бара -----
    this._barGfx = scene.add.graphics();
    this.add(this._barGfx);

    // ----- Текст «X / Y» сверху от бара -----
    this._counterText = scene.add.text(pos.x, barY - 20, '', {
      fontFamily: 'Consolas, "Courier New", monospace',
      fontSize: '15px',
      color: '#fbbf24',
      fontStyle: 'bold',
    }).setOrigin(0.5, 1);
    this.add(this._counterText);

    // ----- Кнопка призыва под баром -----
    const btnY = barY + barH + 24;
    this._summonBtn = scene.add.text(pos.x, btnY, '🜍 ПРОВЕСТИ РИТУАЛ\nПРИЗЫВА', {
      fontFamily: 'Cinzel, Segoe UI, serif',
      fontSize: '14px',
      color: '#5a526e',
      backgroundColor: '#1a1428',
      align: 'center',
      padding: { x: 14, y: 12 },
    }).setOrigin(0.5, 0);
    this.add(this._summonBtn);

    // Сразу делаем кнопку interactive, чтобы on(...)-обработчики были
    // привязаны к hit-area. _refresh() ниже сразу же снимет интерактивность,
    // если эссенции недостаточно — но к моменту готовности всё уже подвешено.
    this._summonBtn.setInteractive({ useHandCursor: true });
    this._summonBtn.on('pointerover', () => {
      if (this._isReady) this._summonBtn.setBackgroundColor('#fbbf24');
    });
    this._summonBtn.on('pointerout', () => {
      if (this._isReady) this._summonBtn.setBackgroundColor('#d4af37');
    });
    this._summonBtn.on('pointerdown', () => this._onSummonClick());

    // Кэш для ленивой перерисовки
    this._lastVersion = null;
    this._isReady = false;

    this.setDepth(2);

    this._refresh();
  }

  // ===== Главный апдейт (вызывается из TowerScene.update) =====
  update(/* time */) {
    const ess = Math.floor(gameState.essence);
    const ready = gameState.isVictoryReady();
    const version = ess + '|' + (ready ? '1' : '0');
    if (version === this._lastVersion) return;
    this._lastVersion = version;
    this._refresh();
  }

  // ===== Перерисовка бара + кнопки =====
  _refresh() {
    const { x, y, w, h } = this._barRect;
    const ess = Math.floor(gameState.essence);
    const goal = gameState.essenceGoal;
    const frac = Math.max(0, Math.min(1, ess / goal));
    const ready = gameState.isVictoryReady();
    this._isReady = ready;

    // ----- Бар -----
    const g = this._barGfx;
    g.clear();
    // Подложка
    g.fillStyle(0x111018, 1);
    g.fillRect(x, y, w, h);
    // Заполнение снизу вверх
    if (frac > 0) {
      const fillH = h * frac;
      g.fillStyle(GAME_CONFIG.labColors.altarBar, 1);
      g.fillRect(x, y + (h - fillH), w, fillH);
    }
    // Рамка
    g.lineStyle(2, GAME_CONFIG.labColors.altar, ready ? 1 : 0.6);
    g.strokeRect(x, y, w, h);

    // Доп. свечение, когда готов
    if (ready) {
      g.lineStyle(1, GAME_CONFIG.labColors.ritualGlow, 0.5);
      g.strokeRect(x - 3, y - 3, w + 6, h + 6);
    }

    // ----- Счётчик -----
    this._counterText.setText(ess + ' / ' + goal);
    this._counterText.setColor(ready ? '#fbbf24' : '#a78bfa');

    // ----- Кнопка -----
    if (ready) {
      this._summonBtn.setBackgroundColor('#d4af37');
      this._summonBtn.setColor('#1a1428');
      this._summonBtn.setInteractive({ useHandCursor: true });
    } else {
      this._summonBtn.setBackgroundColor('#1a1428');
      this._summonBtn.setColor('#5a526e');
      this._summonBtn.disableInteractive();
    }
  }

  // ===== Клик по кнопке призыва =====
  _onSummonClick() {
    if (!this._isReady) return;
    gameState.victoryAchieved = true;
    this.scene.scene.start('VictoryScene');
  }
}
