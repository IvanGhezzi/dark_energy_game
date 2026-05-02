// ===== VictoryScene — экран победы =====
// Появляется, когда игрок успешно проводит ритуал призыва на алтаре.
// Показывает короткую статистику и кнопку «Начать заново», которая
// сбрасывает gameState и возвращает в CityScene (новая ночь).

import { GAME_CONFIG } from '../config.js';
import { gameState } from '../gameState.js';

const VIEW_W = GAME_CONFIG.viewWidth;
const VIEW_H = GAME_CONFIG.viewHeight;

export class VictoryScene extends Phaser.Scene {
  constructor() {
    super('VictoryScene');
  }

  create() {
    // Тёмный фон
    this.cameras.main.setBackgroundColor(0x0a0613);

    // Декоративный круговой узор позади заголовка
    const cx = VIEW_W / 2;
    const cy = VIEW_H / 2;
    const g = this.add.graphics();
    g.lineStyle(2, GAME_CONFIG.labColors.altar, 0.4);
    g.strokeCircle(cx, cy - 60, 200);
    g.lineStyle(1, GAME_CONFIG.labColors.altar, 0.2);
    g.strokeCircle(cx, cy - 60, 170);
    g.strokeCircle(cx, cy - 60, 140);

    // ----- Заголовок -----
    const title = this.add.text(cx, cy - 140, 'БОГИНЯ ПРИЗВАНА', {
      fontFamily: 'Cinzel, Segoe UI, serif',
      fontSize: '54px',
      color: '#d4af37',
      fontStyle: 'bold',
    }).setOrigin(0.5);

    // Лёгкий пульс/свечение через tween
    this.tweens.add({
      targets: title,
      scale: { from: 1, to: 1.06 },
      duration: 1400,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // Подзаголовок
    this.add.text(cx, cy - 80, 'Древнее зло пробудилось.', {
      fontFamily: 'Cinzel, Segoe UI, serif',
      fontSize: '20px',
      color: '#a78bfa',
      fontStyle: 'italic',
    }).setOrigin(0.5);

    // ----- Статистика -----
    const totalCaptured = gameState.totalCaptured || 0;
    const essenceCollected = Math.floor(gameState.essence || 0);
    const spellsInterrupted =
      (gameState.totalSpellInterrupted != null)
        ? gameState.totalSpellInterrupted
        : 0;

    const lines = [
      'Всего пойманных за игру:  ' + totalCaptured,
      'Эссенции собрано:         ' + essenceCollected,
      'Прервано заклинаний:      ' + spellsInterrupted,
    ];

    let y = cy + 10;
    for (const ln of lines) {
      this.add.text(cx, y, ln, {
        fontFamily: 'Consolas, "Courier New", monospace',
        fontSize: '18px',
        color: '#e879a8',
      }).setOrigin(0.5);
      y += 32;
    }

    // ----- Кнопка «Начать заново» -----
    const btn = this.add.text(cx, cy + 180, 'Начать заново', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '22px',
      color: '#ffffff',
      backgroundColor: '#6d28d9',
      padding: { x: 26, y: 14 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });

    btn.on('pointerover', () => btn.setBackgroundColor('#8b5cf6'));
    btn.on('pointerout', () => btn.setBackgroundColor('#6d28d9'));
    btn.on('pointerdown', () => {
      if (typeof gameState.resetGame === 'function') {
        gameState.resetGame();
      }
      this.scene.start('CityScene');
    });
  }
}
