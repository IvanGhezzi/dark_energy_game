// ===== Точка входа =====
// Тёмный Призыв — прототип. Phaser 3 (CDN, ESM).

import { GAME_CONFIG } from './config.js';
import { BootScene } from './scenes/BootScene.js';
import { IntroScene } from './scenes/IntroScene.js';
import { CityScene } from './scenes/CityScene.js';
import { TowerScene } from './scenes/TowerScene.js';
import { VictoryScene } from './scenes/VictoryScene.js';

const phaserConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: GAME_CONFIG.viewWidth,
  height: GAME_CONFIG.viewHeight,
  backgroundColor: '#000000',
  pixelArt: false,
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
    },
  },
  scene: [BootScene, IntroScene, CityScene, TowerScene, VictoryScene],
  render: {
    antialias: true,
  },
};

window.addEventListener('load', () => {
  // Phaser идёт через CDN-script, доступен глобально.
  window.game = new Phaser.Game(phaserConfig);
});
