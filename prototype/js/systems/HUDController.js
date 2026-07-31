// ===== HUDController — HTML-оверлей UI ночного цикла =====
// HUD реализован через DOM поверх canvas (#hud-overlay), а не Phaser-текстом:
// у нас десктопный браузер, фиксированный UI, и DOM лучше с типографикой,
// доступностью и анимацией CSS.
//
// Конструктор принимает активную CityScene. Контроллер:
//   - строит панели в #hud-overlay (предварительно очищая его);
//   - подписывается на события сцены: 'citizen-captured', 'cast-interrupted',
//     'bag-full-warning', 'wizard-caught';
//   - крутит свой таймер ночи через scene.time.addEvent (250 ms);
//   - на 0 секунд эмитит 'night-dawn', на -120 секунд — 'force-return-to-tower';
//   - destroy() убирает DOM и снимает подписки.
//
// Требует: scene.nightStartedAt (выставляется CityScene в create()).

import { GAME_CONFIG } from '../config.js';
import { gameState } from '../gameState.js';

export class HUDController {
  constructor(scene) {
    this.scene = scene;

    // ----- Корневой контейнер -----
    this.root = document.getElementById('hud-overlay');
    if (!this.root) {
      console.warn('[HUDController] #hud-overlay не найден в DOM');
      return;
    }
    // Чистим предыдущий HUD (после возврата из башни).
    while (this.root.firstChild) {
      this.root.removeChild(this.root.firstChild);
    }

    // ----- Состояние -----
    this._dawnEmitted = false;
    this._forcedReturnEmitted = false;
    this._notifications = []; // массив активных DOM-узлов
    // Множитель скорости рассвета (читает AlarmManager через scene._dawnSpeedMul).
    // Применяется в _refreshTimer: чем больше mul, тем быстрее «уходит» время.
    this._dawnMul = (scene && scene._dawnSpeedMul) || 1.0;

    // ----- Построение панелей -----
    this._buildCompass();
    this._buildBagPanel();
    this._buildAlarmPanel();
    this._buildTimerPanel();
    this._buildHintsPanel();
    this._buildIngredientsPanel();
    this._buildSpellPanel();
    this._buildNotificationsPanel();

    // Первичный рендер из gameState.
    this._refreshBag(gameState.currentNight.captured);
    this._refreshAlarm(gameState.alarmLevel);
    this._refreshTimer();
    this._refreshIngredients();
    this._refreshSpell();

    // ----- Подписки на события сцены -----
    this._onCitizenCaptured = (data) => {
      const total = (data && typeof data.totalInBag === 'number')
        ? data.totalInBag
        : gameState.currentNight.captured;
      this._refreshBag(total);
      this._pushNotification('Жертва пленена');
    };
    this._onCastInterrupted = (data) => {
      const reason = data && data.reason;
      const ru = this._translateReason(reason);
      this._pushNotification(`Каст прерван (${ru})`);
    };
    this._onBagFullWarning = () => {
      this._flashBag();
      this._pushNotification('Мешок полон!');
    };
    this._onWizardCaught = () => {
      // Просто визуально — переход к башне делает CityScene.
      this._pushNotification('Волшебник пойман!');
    };
    this._onAlarmChanged = (data) => {
      // AlarmManager шлёт {level, levelFloat, reason}. Перерисовываем точки тревоги
      // и подхватываем актуальный множитель рассвета со сцены.
      const lvl = (data && typeof data.level === 'number') ? data.level : gameState.alarmLevel;
      this._refreshAlarm(lvl);
      this._dawnMul = (this.scene && this.scene._dawnSpeedMul) || 1.0;
    };
    this._onIngredientPicked = (data) => {
      // Обновляем счётчики ингредиентов, собранных за эту ночь, и
      // показываем небольшое уведомление с русским названием.
      this._refreshIngredients();
      const k = data && data.key;
      const cfg = k && GAME_CONFIG.ingredients[k];
      if (cfg) this._pushNotification(`+1 ${cfg.label}`);
    };

    this._onDawnBlock = () => {
      this._pushNotification('Колдовать невозможно после рассвета');
    };

    this._onWitnessSpotted = () => {
      this._pushNotification('⚠ Тебя заметил горожанин!');
    };

    scene.events.on('citizen-captured', this._onCitizenCaptured);
    scene.events.on('cast-interrupted', this._onCastInterrupted);
    scene.events.on('bag-full-warning', this._onBagFullWarning);
    scene.events.on('wizard-caught', this._onWizardCaught);
    scene.events.on('alarm-changed', this._onAlarmChanged);
    scene.events.on('ingredient-picked', this._onIngredientPicked);
    scene.events.on('dawn-block', this._onDawnBlock);
    scene.events.on('witness-spotted', this._onWitnessSpotted);

    // ----- Подписки на события заклинаний (Этап 3) -----
    // Запоминаем абсолютное scene-time окончания эффекта, чтобы _refreshSpell()
    // тикал обратный отсчёт без хранения duration отдельно.
    this._invisibilityEndsAt = 0;
    this._phantomEndsAt = 0;

    this._onInvisibilityStarted = (data) => {
      const dur = (data && data.durationMs) || 0;
      this._invisibilityEndsAt = scene.time.now + dur;
      this._pushNotification('Невидимость активна');
      this._refreshSpell();
    };
    this._onInvisibilityEnded = () => {
      this._invisibilityEndsAt = 0;
      this._refreshSpell();
    };
    this._onPhantomStarted = (data) => {
      const dur = (data && data.durationMs) || 0;
      this._phantomEndsAt = scene.time.now + dur;
      this._pushNotification('Фантом отвлекает');
      this._refreshSpell();
    };
    this._onPhantomEnded = () => {
      this._phantomEndsAt = 0;
      this._refreshSpell();
    };
    this._onSpellActivated = (data) => {
      const id = data && data.spellId;
      if (id === 'forget') this._pushNotification('Стражник забыл вас');
      // Активация любого заклинания — пересчитать панель (заряд мог обнулиться).
      this._refreshSpell();
    };

    scene.events.on('invisibility-started', this._onInvisibilityStarted);
    scene.events.on('invisibility-ended',   this._onInvisibilityEnded);
    scene.events.on('phantom-started',      this._onPhantomStarted);
    scene.events.on('phantom-ended',        this._onPhantomEnded);
    scene.events.on('city-spell-activated', this._onSpellActivated);

    // ----- Тикер таймера (4 раза в секунду — экономно и достаточно) -----
    // Тут же обновляем обратные отсчёты активных заклинаний.
    this._timerEvent = scene.time.addEvent({
      delay: 250,
      loop: true,
      callback: () => {
        this._refreshTimer();
        this._refreshSpellTimers();
        this._refreshCompass();
      },
    });
  }

  // ===== Уничтожение =====
  destroy() {
    // Снимаем подписки.
    if (this.scene && this.scene.events) {
      this.scene.events.off('citizen-captured', this._onCitizenCaptured);
      this.scene.events.off('cast-interrupted', this._onCastInterrupted);
      this.scene.events.off('bag-full-warning', this._onBagFullWarning);
      this.scene.events.off('wizard-caught', this._onWizardCaught);
      this.scene.events.off('alarm-changed', this._onAlarmChanged);
      this.scene.events.off('ingredient-picked', this._onIngredientPicked);
      this.scene.events.off('invisibility-started', this._onInvisibilityStarted);
      this.scene.events.off('invisibility-ended',   this._onInvisibilityEnded);
      this.scene.events.off('phantom-started',      this._onPhantomStarted);
      this.scene.events.off('phantom-ended',        this._onPhantomEnded);
      this.scene.events.off('city-spell-activated', this._onSpellActivated);
    }
    // Стоп таймера.
    if (this._timerEvent) {
      this._timerEvent.remove(false);
      this._timerEvent = null;
    }
    // Чистим DOM.
    if (this.root) {
      while (this.root.firstChild) {
        this.root.removeChild(this.root.firstChild);
      }
    }
    this._notifications = [];
    this.scene = null;
  }

  // ===== Сборка панелей =====

  _buildCompass() {
    const compass = document.createElement('div');
    compass.className = 'hud-compass';
    compass.innerHTML = `
      <div class="hud-compass-rune">N</div>
      <div class="hud-compass-needle"></div>
      <div class="hud-compass-core"></div>
      <div class="hud-compass-distance">БАШНЯ</div>
    `;
    this.root.appendChild(compass);
    this._compass = compass;
    this._compassNeedle = compass.querySelector('.hud-compass-needle');
    this._compassDistance = compass.querySelector('.hud-compass-distance');
    this._refreshCompass();
  }

  _refreshCompass() {
    if (!this._compassNeedle || !this.scene) return;
    const wizard = this.scene.entities && this.scene.entities.wizard;
    const tower = this.scene.towerPosition;
    if (!wizard || !tower) return;
    const dx = tower.x - wizard.x;
    const dy = tower.y - wizard.y;
    const degrees = Math.atan2(dy, dx) * 180 / Math.PI + 90;
    this._compassNeedle.style.transform = `translate(-50%, -88%) rotate(${degrees}deg)`;
    if (this._compassDistance) {
      this._compassDistance.textContent = `${Math.round(Math.hypot(dx, dy))} м`;
    }
  }

  _buildBagPanel() {
    const panel = document.createElement('div');
    panel.className = 'hud-panel hud-bag';
    // Размер мешка — эффективный (учёт biggerBag-апгрейда на эту ночь).
    const bagSize = gameState.getBagSize();
    panel.innerHTML = `
      <div class="label">МЕШОК</div>
      <div class="value"><span class="hud-bag-current">0</span> / <span class="hud-bag-max">${bagSize}</span></div>
    `;
    this.root.appendChild(panel);
    this._bagPanel = panel;
    this._bagValueEl = panel.querySelector('.hud-bag-current');
    this._bagMaxEl   = panel.querySelector('.hud-bag-max');
  }

  _buildAlarmPanel() {
    const panel = document.createElement('div');
    panel.className = 'hud-panel hud-alarm';
    const dotsHtml = Array.from({ length: 5 })
      .map(() => '<span class="hud-alarm-dot"></span>')
      .join('');
    panel.innerHTML = `
      <div class="label">ТРЕВОГА</div>
      <div class="hud-alarm-row">${dotsHtml}</div>
    `;
    this.root.appendChild(panel);
    this._alarmPanel = panel;
    this._alarmDots = Array.from(panel.querySelectorAll('.hud-alarm-dot'));
  }

  _buildTimerPanel() {
    const panel = document.createElement('div');
    panel.className = 'hud-panel hud-timer';
    panel.innerHTML = `
      <div class="label">ДО РАССВЕТА</div>
      <div class="value hud-timer-value">--:--</div>
    `;
    this.root.appendChild(panel);
    this._timerPanel = panel;
    this._timerValueEl = panel.querySelector('.hud-timer-value');
  }

  _buildHintsPanel() {
    const panel = document.createElement('div');
    panel.className = 'hud-panel hud-hints';
    panel.innerHTML = `
      <span class="hud-hint-key">[E]</span> Колдовать
      <span class="hud-hint-sep">·</span>
      <span class="hud-hint-key">[Shift]</span> Красться
      <span class="hud-hint-sep">·</span>
      <span class="hud-hint-key">[Space]</span> Бежать
      <span class="hud-hint-sep">·</span>
      <span class="hud-hint-key">[Q]</span> Заклинание
      <span class="hud-hint-sep">·</span>
      Дойти до башни — возврат
    `;
    this.root.appendChild(panel);
    this._hintsPanel = panel;
  }

  _buildIngredientsPanel() {
    // Маленькая панель в нижнем-левом углу: «ингредиенты, собранные ЭТОЙ ночью».
    // 6 строк (по типу) с цветным dot-маркером и счётчиком; неподобранные — dim.
    const panel = document.createElement('div');
    panel.className = 'hud-panel hud-ingredients';
    const keys = Object.keys(GAME_CONFIG.ingredients);
    const itemsHtml = keys.map((k) => {
      const cfg = GAME_CONFIG.ingredients[k];
      const dotColor = '#' + (cfg.glow & 0xffffff).toString(16).padStart(6, '0');
      // data-key — чтобы потом точечно обновить только нужный элемент.
      return `
        <div class="hud-ingredient-item" data-key="${k}" title="${cfg.label}">
          <span class="hud-ingredient-dot" style="background:${dotColor}"></span>
          <span class="hud-ingredient-short">${cfg.short}</span>
          <span class="hud-ingredient-count">0</span>
        </div>
      `;
    }).join('');
    panel.innerHTML = `
      <div class="label">ИНГРЕДИЕНТЫ</div>
      <div class="hud-ingredients-grid">${itemsHtml}</div>
    `;
    this.root.appendChild(panel);
    this._ingredientsPanel = panel;
    // Кешируем ссылки на DOM-узлы по ключу — не перерисовываем innerHTML каждый раз.
    this._ingredientItems = {};
    for (const k of keys) {
      const el = panel.querySelector(`.hud-ingredient-item[data-key="${k}"]`);
      if (el) {
        this._ingredientItems[k] = {
          root: el,
          countEl: el.querySelector('.hud-ingredient-count'),
        };
      }
    }
  }

  _buildSpellPanel() {
    // Маленькая панель: какое заклинание экипировано (Q) + активные таймеры.
    // Показывается только если есть что показывать; иначе скрыта (display:none).
    const panel = document.createElement('div');
    panel.className = 'hud-panel hud-spell';
    panel.innerHTML = `
      <div class="label">ЗАКЛИНАНИЕ</div>
      <div class="hud-spell-equipped">—</div>
      <div class="hud-spell-timers"></div>
    `;
    this.root.appendChild(panel);
    this._spellPanel = panel;
    this._spellEquippedEl = panel.querySelector('.hud-spell-equipped');
    this._spellTimersEl   = panel.querySelector('.hud-spell-timers');
  }

  _refreshSpell() {
    if (!this._spellPanel) return;

    // Текст экипировки.
    const id = gameState.equippedCity;
    if (id && GAME_CONFIG.spells[id]) {
      const spell = GAME_CONFIG.spells[id];
      const effect = spell.effect;
      const charges = (gameState.cityCharges && gameState.cityCharges[effect]) || 0;
      this._spellEquippedEl.textContent = `${spell.label} ×${charges} [Q]`;
    } else {
      this._spellEquippedEl.textContent = '— ничего не экипировано —';
    }

    // Активные эффекты: показываем по тикам (см. _refreshTimer вызывает _refreshSpellTimers).
    this._refreshSpellTimers();

    // Прячем панель, если совсем нечего показывать.
    const hasAnything = !!id || this._invisibilityEndsAt > 0 || this._phantomEndsAt > 0;
    this._spellPanel.style.display = hasAnything ? '' : 'none';
  }

  _refreshSpellTimers() {
    if (!this._spellTimersEl || !this.scene) return;
    const now = this.scene.time.now;
    const lines = [];
    if (this._invisibilityEndsAt > now) {
      const sec = Math.ceil((this._invisibilityEndsAt - now) / 1000);
      lines.push(`Невидимость: ${sec}с`);
    } else if (this._invisibilityEndsAt !== 0) {
      this._invisibilityEndsAt = 0;
    }
    if (this._phantomEndsAt > now) {
      const sec = Math.ceil((this._phantomEndsAt - now) / 1000);
      lines.push(`Фантом: ${sec}с`);
    } else if (this._phantomEndsAt !== 0) {
      this._phantomEndsAt = 0;
    }
    this._spellTimersEl.innerHTML = lines.map((l) => `<div>${l}</div>`).join('');
  }

  _buildNotificationsPanel() {
    const panel = document.createElement('div');
    panel.className = 'hud-notifications';
    this.root.appendChild(panel);
    this._notificationsPanel = panel;
  }

  // ===== Обновление панелей =====

  _refreshBag(value) {
    if (!this._bagValueEl) return;
    this._bagValueEl.textContent = String(value);
    if (this._bagMaxEl) {
      this._bagMaxEl.textContent = String(gameState.getBagSize());
    }
  }

  _flashBag() {
    if (!this._bagPanel) return;
    this._bagPanel.classList.remove('hud-flash-red');
    // Reflow — чтобы анимация перезапустилась при повторном триггере.
    void this._bagPanel.offsetWidth;
    this._bagPanel.classList.add('hud-flash-red');
  }

  _refreshIngredients() {
    // Источник правды — gameState.currentNight.ingredients
    // (показываем «собрано этой ночью», не общий инвентарь).
    if (!this._ingredientItems) return;
    const nightInv = (gameState.currentNight && gameState.currentNight.ingredients) || {};
    const keys = Object.keys(GAME_CONFIG.ingredients);
    for (const k of keys) {
      const item = this._ingredientItems[k];
      if (!item) continue;
      const count = nightInv[k] || 0;
      if (item.countEl) item.countEl.textContent = String(count);
      if (count > 0) {
        item.root.classList.add('has');
      } else {
        item.root.classList.remove('has');
      }
    }
  }

  _refreshAlarm(level) {
    if (!this._alarmDots) return;
    for (let i = 0; i < this._alarmDots.length; i++) {
      if (i < level) {
        this._alarmDots[i].classList.add('lit');
      } else {
        this._alarmDots[i].classList.remove('lit');
      }
    }
  }

  _refreshTimer() {
    if (!this._timerValueEl || !this.scene) return;

    const startedAt = this.scene.nightStartedAt || 0;
    const now = this.scene.time.now;
    // Множитель рассвета (от AlarmManager): на высоких уровнях тревоги
    // прошедшее время «учитывается» с коэффициентом >1 — таймер бежит быстрее.
    const dawnMul = this._dawnMul || (this.scene._dawnSpeedMul || 1.0);
    const remaining = GAME_CONFIG.night.durationMs - (now - startedAt) * dawnMul;

    // Форматирование mm:ss (для отрицательных — клампим к 0 в выводе).
    const display = Math.max(0, remaining);
    const totalSec = Math.ceil(display / 1000);
    const mm = Math.floor(totalSec / 60);
    const ss = totalSec % 60;
    this._timerValueEl.textContent =
      `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;

    // Цвет: красный, если меньше 30 секунд.
    if (remaining < 30000) {
      this._timerPanel.classList.add('danger');
    } else {
      this._timerPanel.classList.remove('danger');
    }

    // Эмиссия 'night-dawn' один раз при пересечении нуля.
    if (!this._dawnEmitted && remaining <= 0) {
      this._dawnEmitted = true;
      this.scene.events.emit('night-dawn');
    }

    // Эмиссия 'force-return-to-tower' через dawnGraceMs после рассвета.
    if (!this._forcedReturnEmitted && remaining <= -GAME_CONFIG.night.dawnGraceMs) {
      this._forcedReturnEmitted = true;
      this.scene.events.emit('force-return-to-tower');
    }
  }

  // ===== Уведомления =====

  _pushNotification(text) {
    if (!this._notificationsPanel) return;

    const note = document.createElement('div');
    note.className = 'hud-note';
    note.textContent = text;
    this._notificationsPanel.appendChild(note);
    this._notifications.push(note);

    // Авто-удаление через 2.5s (анимация фейда — 0.5s в конце).
    if (this.scene && this.scene.time) {
      this.scene.time.delayedCall(2000, () => {
        note.classList.add('hud-note-fade');
      });
      this.scene.time.delayedCall(2500, () => {
        if (note.parentNode) note.parentNode.removeChild(note);
        const idx = this._notifications.indexOf(note);
        if (idx >= 0) this._notifications.splice(idx, 1);
      });
    }
  }

  _translateReason(reason) {
    switch (reason) {
      case 'detected':  return 'замечен';
      case 'cancelled': return 'отменён';
      case 'caught':    return 'пойман';
      default:          return reason || '—';
    }
  }
}
