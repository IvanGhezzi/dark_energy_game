// ===== CaptureSystem — система заклинания «поимка» =====
// GDD §4.3. Игрок жмёт Space или E рядом с жительницей в состоянии 'wandering' —
// начинается 5-секундный каст. Волшебник и цель замораживаются, рисуется
// прогресс-бар над волшебником. Если стража видит волшебника или игрок жмёт ESC —
// каст прерывается. По истечении кастового таймера жительница «уносится в башню».
//
// Все числовые параметры берутся из GAME_CONFIG.capture / .guard.
// События, которые система эмитит на сцене:
//   'citizen-captured' { totalInBag }   — успешная поимка
//   'cast-interrupted' { reason }       — прерывание ('detected'|'cancelled'|'caught')
//   'bag-full-warning'                  — попытка кастовать с полной сумкой
//
// Подключение в CityScene:
//   this.captureSystem = new CaptureSystem(this);
//   // в update(time, delta):
//   this.captureSystem.update(time, delta);

import { GAME_CONFIG } from '../config.js';
import { gameState } from '../gameState.js';

export class CaptureSystem {
  constructor(scene) {
    this.scene = scene;

    // ----- Состояние каста -----
    this.isCasting = false;
    this.target = null;            // Citizen, которого ловим
    this.elapsed = 0;              // ms, накопленное время каста
    this._nearTarget = null;

    // ----- Прогресс-бар над волшебником (мировые координаты) -----
    // Создаётся один раз и переиспользуется. Свой Graphics, чтобы не лезть
    // в контейнер волшебника — очистка локальная и не зависит от Wizard.js.
    this._barWidth = 50;
    this._barHeight = 6;
    this._barOffsetY = 30;         // насколько над центром волшебника

    this._barGfx = scene.add.graphics();
    this._barGfx.setDepth(2);      // над волшебником
    this._barGfx.setVisible(false);

    // ----- Клавиши: E (старт каста), ESC (отмена) -----
    // (Space теперь зарезервирован под бег волшебника.)
    const K = Phaser.Input.Keyboard.KeyCodes;
    this._keys = scene.input.keyboard.addKeys({
      e:      K.E,
      escape: K.ESC,
    });
    // Используем JustDown по этим клавишам, чтобы один клик = одно срабатывание.

    // ----- Защита от поимки стражем во время каста -----
    // Если Guard эмитит 'wizard-caught', сцена переходит в TowerScene и
    // визуал всё равно сбрасывается, но мы дополнительно прерываем каст,
    // чтобы корректно выставить флаги и снять charm с цели до перехода.
    this._onWizardCaught = () => {
      if (this.isCasting) this._interrupt('caught');
    };
    scene.events.on('wizard-caught', this._onWizardCaught);

    // ----- Дистанционное прерывание каста магом -----
    // Маг (entities/Mage.js) при обнаружении волшебника во время каста
    // эмитит 'mage-interrupts-cast' (с дебаунсом — одно событие на каст).
    // Здесь просто ломаем активный каст с reason='detected', тем же,
    // что и при засветке стражником.
    this._onMageInterrupt = () => {
      if (this.isCasting) this._interrupt('detected');
    };
    scene.events.on('mage-interrupts-cast', this._onMageInterrupt);

    // На всякий случай — снять обработчики при выключении сцены.
    scene.events.once('shutdown', () => {
      scene.events.off('wizard-caught', this._onWizardCaught);
      scene.events.off('mage-interrupts-cast', this._onMageInterrupt);
    });
  }

  // ===== Главный апдейт (вызывается из CityScene.update) =====
  update(time, delta) {
    const Just = Phaser.Input.Keyboard.JustDown;

    // ----- Ввод -----
    const pressedCast   = Just(this._keys.e);
    const pressedCancel = Just(this._keys.escape);

    if (this.isCasting) {
      this._setNearTarget(null);
      // Игрок отменяет вручную.
      if (pressedCancel) {
        this._interrupt('cancelled');
        return;
      }

      // Прогресс каста.
      this.elapsed += delta;

      // Любой страж в зоне видимости — прерывание.
      const detectingGuard = this._findDetectingGuard();
      if (detectingGuard) {
        this.scene.events.emit('capture-spotted', {
          source: 'guard',
          x: detectingGuard.x,
          y: detectingGuard.y,
          guard: detectingGuard,
        });
        this._interrupt('detected');
        return;
      }

      // Завершение.
      if (this.elapsed >= GAME_CONFIG.capture.castTime) {
        this._complete();
        return;
      }

      // Прогресс-бар каждый кадр.
      this._drawBar(this.elapsed / GAME_CONFIG.capture.castTime);
      return;
    }

    // ----- Не в касте: ждём команду на старт -----
    this._setNearTarget(this._findClosestValidCitizen(this.scene.entities.wizard));
    if (pressedCast) {
      this._tryStartCast();
    }
  }

  // ===== Старт каста =====
  _tryStartCast() {
    const wizard = this.scene.entities.wizard;
    if (!wizard) return;
    if (!wizard.canMove) return;            // уже что-то делает (каст/пойман)

    // Этап 4: после рассвета колдовать нельзя.
    if (this.scene._isDawnPhase) {
      this.scene.events.emit('dawn-block');
      return;
    }

    // Сумка полна — короткое предупреждение для HUD, каст не начинаем.
    // Размер мешка — эффективный (учёт апгрейда biggerBag на ночь).
    if (gameState.currentNight.captured >= gameState.getBagSize()) {
      this.scene.events.emit('bag-full-warning');
      return;
    }

    // Ищем ближайшую жительницу в радиусе и в состоянии 'wandering'.
    const target = this._findClosestValidCitizen(wizard);
    if (!target) return;

    // Запускаем каст.
    this.isCasting = true;
    this.target = target;
    this.elapsed = 0;
    this._setNearTarget(null);

    wizard.setCastingMode(true);
    target.setCharmed(true);

    this._barGfx.setVisible(true);
    this._drawBar(0);

    // Уведомляем сцену о начале каста — флаг читают свидетели (мужчины/дети).
    this.scene.events.emit('cast-started', { wizard });
  }

  // ===== Завершение каста (успех) =====
  _complete() {
    const wizard = this.scene.entities.wizard;
    const target = this.target;

    // Регистрируем поимку через gameState (счётчик + тип в capturedList).
    // recordCapture сам инкрементирует currentNight.captured — двойного счёта нет.
    if (target) {
      gameState.recordCapture(target.type);
      target.capture();
    }

    if (wizard) wizard.setCastingMode(false);

    this._hideBar();

    this.isCasting = false;
    this.target = null;
    this.elapsed = 0;

    this.scene.events.emit('citizen-captured', {
      totalInBag: gameState.currentNight.captured,
    });
    this.scene.events.emit('cast-ended');
  }

  // ===== Прерывание каста =====
  _interrupt(reason) {
    const wizard = this.scene.entities.wizard;
    const target = this.target;

    if (target) target.setCharmed(false);
    if (wizard) wizard.setCastingMode(false);

    this._hideBar();

    gameState.currentNight.spellInterrupted += 1;

    this.isCasting = false;
    this.target = null;
    this.elapsed = 0;

    this.scene.events.emit('cast-interrupted', { reason });
    this.scene.events.emit('cast-ended');
  }

  // ===== Поиск ближайшей валидной цели =====
  _findClosestValidCitizen(wizard) {
    if (!wizard) return null;

    let best = null;
    let bestDistSq = Infinity;

    const list = this.scene.entities.citizens.getChildren();
    for (let i = 0; i < list.length; i++) {
      const c = list[i];
      // Только женщины — мужчины и дети не являются целями заклинания.
      if (!c || c.state !== 'wandering' || c.kind !== 'woman') continue;

      const dx = c.x - wizard.x;
      const dy = c.y - wizard.y;
      const dSq = dx * dx + dy * dy;

      if (this._interactionBoundsTouch(wizard, c) && dSq < bestDistSq) {
        bestDistSq = dSq;
        best = c;
      }
    }
    return best;
  }

  _interactionBoundsTouch(wizard, citizen) {
    if (typeof wizard.getInteractionBounds === 'function'
        && typeof citizen.getInteractionBounds === 'function') {
      const gap = GAME_CONFIG.capture.castGap || 0;
      return Phaser.Geom.Intersects.RectangleToRectangle(
        wizard.getInteractionBounds(gap),
        citizen.getInteractionBounds(0),
      );
    }
    const dx = citizen.x - wizard.x;
    const dy = citizen.y - wizard.y;
    const radius = GAME_CONFIG.capture.castRadius;
    return dx * dx + dy * dy <= radius * radius;
  }

  _setNearTarget(target) {
    if (target === this._nearTarget) return;
    if (this._nearTarget && typeof this._nearTarget.setCastProximity === 'function') {
      this._nearTarget.setCastProximity(false);
    }
    this._nearTarget = target;
    if (target && typeof target.setCastProximity === 'function') {
      target.setCastProximity(true);
    }
  }

  // ===== Проверка: видит ли ХОТЯ БЫ один страж волшебника? =====
  _findDetectingGuard() {
    const guards = this.scene.entities.guards.getChildren();
    for (let i = 0; i < guards.length; i++) {
      const g = guards[i];
      // Используем публичный метод-обёртку — без дублирования геометрии.
      if (g && typeof g.canSeeWizardForSpell === 'function' && g.canSeeWizardForSpell()) {
        return g;
      }
    }
    return null;
  }

  // ===== Рисование прогресс-бара =====
  _drawBar(progress) {
    const wizard = this.scene.entities.wizard;
    if (!wizard) return;

    const w = this._barWidth;
    const h = this._barHeight;
    const x = wizard.x - w / 2;
    const y = wizard.y - this._barOffsetY - h / 2;

    const g = this._barGfx;
    g.clear();

    // Фон — тёмно-серый.
    g.fillStyle(0x222222, 0.85);
    g.fillRect(x - 1, y - 1, w + 2, h + 2);

    // Цвет заполнения — линейная интерполяция от жёлтого к зелёному.
    const fillColor = this._lerpColor(0xfbbf24, 0x10b981, Phaser.Math.Clamp(progress, 0, 1));
    g.fillStyle(fillColor, 1);
    g.fillRect(x, y, Math.max(0, w * progress), h);

    // Тонкая обводка для читаемости.
    g.lineStyle(1, 0x000000, 0.6);
    g.strokeRect(x - 1, y - 1, w + 2, h + 2);
  }

  _hideBar() {
    this._barGfx.clear();
    this._barGfx.setVisible(false);
  }

  // ===== Утилита: линейная интерполяция между двумя 24-битными цветами =====
  _lerpColor(c0, c1, t) {
    const r0 = (c0 >> 16) & 0xff;
    const g0 = (c0 >> 8) & 0xff;
    const b0 = c0 & 0xff;
    const r1 = (c1 >> 16) & 0xff;
    const g1 = (c1 >> 8) & 0xff;
    const b1 = c1 & 0xff;

    const r = Math.round(r0 + (r1 - r0) * t) & 0xff;
    const g = Math.round(g0 + (g1 - g0) * t) & 0xff;
    const b = Math.round(b0 + (b1 - b0) * t) & 0xff;

    return (r << 16) | (g << 8) | b;
  }
}
