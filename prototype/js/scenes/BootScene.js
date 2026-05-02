// ===== BootScene — стартовая сцена =====
// Загрузка ассетов (для прототипа их нет) и переход в город.

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  create() {
    // Без ассетов — переходим в IntroScene (вводной экран).
    // В будущем здесь будет меню, выбор «Начать», экран загрузки.
    this.scene.start('IntroScene');
  }
}
