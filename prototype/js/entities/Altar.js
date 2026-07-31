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
    this._lastVersion = null;
    this._isReady = false;

    if (pos.useGoddessEssence) {
      this._buildGoddessEssence(scene, pos);
      this.setDepth(2);
      this._refresh();
      return;
    }

    // Геометрия бара — вертикальный «сосуд» под декоративным кругом.
    // Важно: бар + текст + кнопка призыва должны умещаться внутри
    // нижней зоны altar.
    const tubeX = pos.tubeX || pos.x;
    const barW = pos.tubeBarW || 26;
    const barX = tubeX - barW / 2;
    const barY = pos.tubeTop || (pos.y + 40);
    const bottomLimit = pos.tubeBottom || (pos.y + pos.h / 2 - 80);
    const barH = Math.max(120, bottomLimit - barY);

    this._barRect = { x: barX, y: barY, w: barW, h: barH };

    // ----- Стеклянная колба-сосуд -----
    const tubeW = pos.tubeW || (barW * 1.8);
    const tubeH = barH;
    this._tubeBg = scene.add.image(tubeX, barY + barH / 2, 'essence_tube_empty')
      .setOrigin(0.5)
      .setDisplaySize(tubeW, tubeH);
    this.add(this._tubeBg);

    // Заполнение фиолетовой эссенцией: показываем asset_27 целиком и
    // обрезаем его геометрической маской снизу-вверх. setCrop был бы проще,
    // но при origin(0.5,1) визуально «прыгает» из-за расхождения якоря и
    // обрезанной области. Маска работает предсказуемо во всех версиях Phaser 3.
    const fillW = tubeW * 0.78;
    const fillH = tubeH * 0.92;
    const fillBottomY = barY + barH / 2 + tubeH / 2 - 4;
    this._fillBottomY = fillBottomY;
    this._fillW = fillW;
    this._fillH = fillH;

    this._tubeFill = scene.add.image(tubeX, fillBottomY, 'essence_tube_full')
      .setOrigin(0.5, 1)
      .setDisplaySize(fillW, fillH);
    this.add(this._tubeFill);

    // Маска для прогрессивной заливки (Graphics, не добавляется в контейнер —
    // используется только как геометрический источник для маски).
    this._tubeMaskGfx = scene.make.graphics({ add: false });
    this._tubeFill.setMask(this._tubeMaskGfx.createGeometryMask());

    // ----- Графика бара (тонкая обводка/свечение поверх стекла) -----
    this._barGfx = scene.add.graphics();
    this.add(this._barGfx);

    // ----- Текст «X / Y» сверху от бара -----
    this._counterText = scene.add.text(tubeX, barY - 18, '', {
      fontFamily: 'Consolas, "Courier New", monospace',
      fontSize: '14px',
      color: '#fbbf24',
      fontStyle: 'bold',
    }).setOrigin(0.5, 1);
    this.add(this._counterText);

    // ----- Кнопка призыва под баром: плашка + текст -----
    const btnX = pos.buttonX || pos.x;
    const btnY = pos.buttonY || (barY + barH + 24);
    const btnW = pos.buttonW || 220;
    const btnH = pos.buttonH || 64;
    this._summonBtnSprite = scene.add.image(btnX, btnY + btnH / 2, 'btn_dark')
      .setOrigin(0.5)
      .setDisplaySize(btnW, btnH);
    this.add(this._summonBtnSprite);

    this._summonBtn = scene.add.text(btnX, btnY + btnH / 2, '🜍 ПРОВЕСТИ\nРИТУАЛ ПРИЗЫВА', {
      fontFamily: 'Cinzel, Segoe UI, serif',
      fontSize: '14px',
      color: '#5a526e',
      align: 'center',
      padding: { x: 8, y: 4 },
    }).setOrigin(0.5);
    this.add(this._summonBtn);

    // Делаем интерактивным саму плашку (sprite) — больше hit-area.
    this._summonBtnSprite.setInteractive({ useHandCursor: true });
    this._summonBtnSprite.on('pointerover', () => {
      if (this._isReady) this._summonBtnSprite.setTint(0xfff0a0);
    });
    this._summonBtnSprite.on('pointerout', () => {
      if (this._isReady) this._summonBtnSprite.clearTint();
    });
    this._summonBtnSprite.on('pointerdown', () => this._onSummonClick());

    // Дублируем клик с текста, чтобы не было «мертвых» зон над буквами.
    this._summonBtn.setInteractive({ useHandCursor: true });
    this._summonBtn.on('pointerdown', () => this._onSummonClick());

    // Кэш для ленивой перерисовки
    this._lastVersion = null;
    this._isReady = false;

    this.setDepth(2);

    this._refresh();
  }

  _buildGoddessEssence(scene, pos) {
    this._mode = 'goddess';

    this._goddessLines = scene.add.image(pos.goddessX, pos.goddessY, 'summon_goddess_lines')
      .setOrigin(0.5)
      .setDisplaySize(pos.goddessW, pos.goddessH);
    this.add(this._goddessLines);

    this._goddessMaskGfx = scene.make.graphics({ add: false });
    this._goddessLines.setMask(this._goddessMaskGfx.createGeometryMask());

    this._summonHitZone = scene.add.zone(pos.goddessX, pos.goddessY, pos.goddessW, pos.goddessH)
      .setOrigin(0.5);
    this.add(this._summonHitZone);
    this._summonHitZone.on('pointerdown', () => this._onSummonClick());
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
    if (this._mode === 'goddess') {
      const ess = Math.floor(gameState.essence);
      const goal = gameState.essenceGoal;
      const frac = Math.max(0, Math.min(1, ess / goal));
      const ready = gameState.isVictoryReady();
      this._isReady = ready;

      const m = this._goddessMaskGfx;
      m.clear();
      if (frac > 0) {
        const visibleH = this._pos.goddessH * frac;
        const topY = this._pos.goddessY + this._pos.goddessH / 2 - visibleH;
        m.fillStyle(0xffffff, 1);
        m.fillRect(
          this._pos.goddessX - this._pos.goddessW / 2,
          topY,
          this._pos.goddessW,
          visibleH,
        );
      }
      this._goddessLines.setVisible(frac > 0);

      if (ready) {
        this._summonHitZone.setInteractive({ useHandCursor: true });
      } else {
        this._summonHitZone.disableInteractive();
      }
      return;
    }

    const { x, y, w, h } = this._barRect;
    const ess = Math.floor(gameState.essence);
    const goal = gameState.essenceGoal;
    const frac = Math.max(0, Math.min(1, ess / goal));
    const ready = gameState.isVictoryReady();
    this._isReady = ready;

    // ----- Заполнение колбы фиолетовой эссенцией (через geometry mask) -----
    if (this._tubeFill && this._tubeMaskGfx) {
      const m = this._tubeMaskGfx;
      m.clear();
      if (frac > 0) {
        const visibleH = this._fillH * frac;
        const topY = this._fillBottomY - visibleH;
        m.fillStyle(0xffffff, 1);
        const tubeX = this._pos.tubeX || this._pos.x;
        m.fillRect(tubeX - this._fillW / 2, topY, this._fillW, visibleH);
      }
      this._tubeFill.setVisible(frac > 0);
    }

    // ----- Свечение поверх стекла -----
    const g = this._barGfx;
    g.clear();
    if (ready) {
      // Большое золотое сияние по периметру колбы — алтарь готов!
      g.lineStyle(2, GAME_CONFIG.labColors.ritualGlow, 0.75);
      g.strokeRoundedRect(x - 8, y - 4, w + 16, h + 8, 6);
      g.lineStyle(1, GAME_CONFIG.labColors.ritualGlow, 0.35);
      g.strokeRoundedRect(x - 12, y - 8, w + 24, h + 16, 8);
    } else {
      // Лёгкая фиолетовая обводка
      g.lineStyle(1, GAME_CONFIG.labColors.altar, 0.35);
      g.strokeRoundedRect(x - 4, y - 2, w + 8, h + 4, 4);
    }

    // ----- Счётчик -----
    this._counterText.setText(ess + ' / ' + goal);
    this._counterText.setColor(ready ? '#fbbf24' : '#a78bfa');

    // ----- Кнопка призыва -----
    if (ready) {
      this._summonBtnSprite.setTexture('btn_gold');
      this._summonBtnSprite.clearTint();
      this._summonBtn.setColor('#1a1428');
      this._summonBtnSprite.setInteractive({ useHandCursor: true });
      this._summonBtn.setInteractive({ useHandCursor: true });
    } else {
      this._summonBtnSprite.setTexture('btn_dark');
      this._summonBtnSprite.clearTint();
      this._summonBtn.setColor('#5a526e');
      this._summonBtnSprite.disableInteractive();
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
