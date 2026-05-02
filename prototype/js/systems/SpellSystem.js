// ===== SpellSystem — рантайм-эффекты городских заклинаний =====
// Слушает событие 'city-spell-activated' (его эмитит CityScene при нажатии Q)
// и исполняет конкретный эффект по spellId.
//
// Также: на старте сцены автоматически применяет «расширенный мешок»,
// если в инвентаре есть заряд biggerBag — это пассивное заклинание ночи,
// не требующее экипировки/активации.
//
// События, которые система ИСПУСКАЕТ для HUD:
//   'invisibility-started' { durationMs }
//   'invisibility-ended'
//   'phantom-started'      { durationMs }
//   'phantom-ended'
//   'forget-cast'          { x, y } — для эффекта-вспышки на сцене

import { GAME_CONFIG } from '../config.js';
import { gameState } from '../gameState.js';

const INVISIBILITY_MS = 5000;   // длительность невидимости (5 c)
const PHANTOM_MS      = 8000;   // длительность фантома (8 c)
const FORGET_RADIUS   = 250;    // радиус действия «Забыть»

export class SpellSystem {
  constructor(scene) {
    this.scene = scene;

    // ----- Авто-применение biggerBag в начале ночи -----
    // По спеке: «Расширенный мешок» — один заряд, увеличивает мешок +1 на
    // следующую ночь, не требует экипировки. Если заряд есть — списываем
    // и выставляем bonus на текущую ночь, а в shutdown сбрасываем.
    this._appliedBiggerBag = false;
    if ((gameState.cityCharges.biggerBag || 0) > 0) {
      gameState.cityCharges.biggerBag -= 1;
      gameState.labUpgrades.bagSizeBonus = 1;
      this._appliedBiggerBag = true;
      // HUD сразу видит обновлённый getBagSize() — он читает gameState напрямую.
    }

    // ----- Подписка на активацию городского заклинания -----
    this._onActivated = (data) => this._dispatch(data && data.spellId);
    scene.events.on('city-spell-activated', this._onActivated);

    // ----- Очистка при выходе из сцены -----
    scene.events.once('shutdown', () => this.destroy());

    // ----- Активные эффекты (для HUD) -----
    this.invisibilityEndsAt = 0;
    this.phantomEndsAt = 0;
  }

  // ===== Диспетчер по effect-ключу заклинания =====
  _dispatch(spellId) {
    if (!spellId) return;
    const spell = GAME_CONFIG.spells[spellId];
    if (!spell) return;

    switch (spell.effect) {
      case 'invisibility': this._castInvisibility(); break;
      case 'forgetGuard':  this._castForget(); break;
      case 'phantom':      this._castPhantom(); break;
      case 'biggerBag':
        // biggerBag — пассивное заклинание ночи: применяется автоматически
        // в конструкторе. Если игрок всё-таки нажал Q с этим экипом —
        // просто без эффекта (заряд уже списан consumeEquippedCharge).
        break;
      default:
        console.log('[SpellSystem] неизвестный effect:', spell.effect);
    }
  }

  // ===== Заклинание: Невидимость (5 секунд) =====
  _castInvisibility() {
    const wizard = this.scene.entities.wizard;
    if (!wizard) return;

    const now = this.scene.time.now;
    wizard.invisibleUntil = now + INVISIBILITY_MS;
    this.invisibilityEndsAt = wizard.invisibleUntil;

    // Визуал — мерцающий alpha 1 → 0.4 → 1 за 5 секунд.
    this.scene.tweens.add({
      targets: wizard,
      alpha: 0.4,
      duration: INVISIBILITY_MS / 2,
      yoyo: true,
      ease: 'Sine.easeInOut',
      onComplete: () => { if (wizard && wizard.active !== false) wizard.alpha = 1; },
    });

    this.scene.events.emit('invisibility-started', { durationMs: INVISIBILITY_MS });
    this.scene.time.delayedCall(INVISIBILITY_MS, () => {
      this.invisibilityEndsAt = 0;
      this.scene.events.emit('invisibility-ended');
    });
  }

  // ===== Заклинание: Забыть (сбросить ближайшего стража) =====
  _castForget() {
    const wizard = this.scene.entities.wizard;
    if (!wizard) return;

    const guards = this.scene.entities.guards.getChildren();
    let best = null;
    let bestDistSq = FORGET_RADIUS * FORGET_RADIUS;
    for (const g of guards) {
      if (!g) continue;
      const dx = g.x - wizard.x;
      const dy = g.y - wizard.y;
      const d = dx * dx + dy * dy;
      if (d <= bestDistSq) {
        bestDistSq = d;
        best = g;
      }
    }
    if (!best) {
      console.log('[SpellSystem] Забыть: рядом никого нет');
      return;
    }

    if (typeof best.forgetWizard === 'function') {
      best.forgetWizard();
    }

    // Визуал: жёлтая вспышка-кольцо на месте врага, фейд за 800 ms.
    const flash = this.scene.add.graphics();
    flash.lineStyle(3, GAME_CONFIG.colors.spellCharge, 1);
    flash.strokeCircle(best.x, best.y, 28);
    flash.setDepth(2);
    this.scene.tweens.add({
      targets: flash,
      alpha: 0,
      duration: 800,
      onComplete: () => flash.destroy(),
    });
    this.scene.events.emit('forget-cast', { x: best.x, y: best.y });
  }

  // ===== Заклинание: Фантом-двойник (8 секунд) =====
  _castPhantom() {
    const wizard = this.scene.entities.wizard;
    if (!wizard) return;

    // Случайное направление полёта фантома.
    const angle = Math.random() * Math.PI * 2;
    const speed = GAME_CONFIG.wizard.speedWalk;
    const vx = Math.cos(angle) * speed;
    const vy = Math.sin(angle) * speed;

    const phantom = new Phantom(this.scene, wizard.x, wizard.y, vx, vy);
    this.scene._wizardDecoy = phantom;
    this.phantomEndsAt = this.scene.time.now + PHANTOM_MS;

    this.scene.events.emit('phantom-started', { durationMs: PHANTOM_MS });

    // Уничтожение по таймеру.
    this.scene.time.delayedCall(PHANTOM_MS, () => {
      if (this.scene && this.scene._wizardDecoy === phantom) {
        this.scene._wizardDecoy = null;
      }
      if (phantom && phantom.destroy) phantom.destroy();
      this.phantomEndsAt = 0;
      if (this.scene && this.scene.events) {
        this.scene.events.emit('phantom-ended');
      }
    });
  }

  // ===== Очистка =====
  destroy() {
    if (this.scene && this.scene.events) {
      this.scene.events.off('city-spell-activated', this._onActivated);
    }
    // Сброс bonus к мешку (применялся только на эту ночь).
    if (this._appliedBiggerBag) {
      gameState.labUpgrades.bagSizeBonus = 0;
      this._appliedBiggerBag = false;
    }
    // Если фантом ещё жив — снести.
    if (this.scene && this.scene._wizardDecoy) {
      const p = this.scene._wizardDecoy;
      this.scene._wizardDecoy = null;
      if (p && p.destroy) p.destroy();
    }
    this.scene = null;
  }
}

// ===== Phantom — простой контейнер-двойник волшебника =====
// Лёгкая копия визуала Wizard (полупрозрачный круг + подпись).
// Двигается с постоянной velocity, физика arcade — чтобы границы мира
// останавливали фантом естественным образом.
class Phantom extends Phaser.GameObjects.Container {
  constructor(scene, x, y, vx, vy) {
    super(scene, x, y);
    scene.add.existing(this);

    const r = GAME_CONFIG.sizes.wizard;
    // Полупрозрачное тело — сразу читается как «не настоящее».
    const body = scene.add.graphics();
    body.fillStyle(GAME_CONFIG.colors.wizard, 0.45);
    body.fillCircle(0, 0, r);
    body.lineStyle(2, GAME_CONFIG.colors.wizardOutline, 0.45);
    body.strokeCircle(0, 0, r);
    this.add(body);

    const label = scene.add.text(0, r + 6, 'Фантом', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '11px',
      color: '#a78bfa',
      fontStyle: 'italic',
    }).setOrigin(0.5, 0);
    label.alpha = 0.7;
    this.add(label);

    this.setSize(r * 2, r * 2);
    this.setDepth(1);

    // Поля, которые читает Guard._canSeeWizard через target (movementMode и пр).
    this.movementMode = 'walk';

    // Физика — чтоб упирался в границы мира и ходил под velocity.
    scene.physics.add.existing(this);
    /** @type {Phaser.Physics.Arcade.Body} */
    const phyBody = this.body;
    phyBody.setCircle(r, -r, -r);
    phyBody.setCollideWorldBounds(true);
    phyBody.setVelocity(vx, vy);

    // Лёгкое мерцание alpha для атмосферы.
    scene.tweens.add({
      targets: body,
      alpha: 0.25,
      duration: 600,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });
  }
}
