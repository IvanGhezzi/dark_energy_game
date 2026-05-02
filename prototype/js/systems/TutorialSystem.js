// ===== TutorialSystem — контекстный туториал (синглтон) =====
// Показывает DOM-модалки внутри #hud-overlay при ключевых игровых событиях.
// Каждый шаг — один раз за сессию. «Пропустить» — навсегда убирает туториал
// до перезагрузки страницы. Никакого localStorage: каждый новый заход = новая сессия.
//
// Публичный API:
//   tutorial.onCityEntered(scene)  — вешается в CityScene.create()
//   tutorial.onTowerEntered(scene) — вешается в TowerScene.create()
//   tutorial.skip()                — скрыть текущий, заблокировать будущие

import { gameState } from '../gameState.js';

// ===== Описание шагов =====
// trigger: строка-идентификатор (обрабатывается вручную в коде, не как функция)
const STEPS = [
  {
    id: 'welcome-city',
    title: 'Город ночью',
    body: 'Это улицы города. Розовые круги — женщины, цели охоты. Синие — горожане, они могут донести страже. Красные квадраты — стражники, обходи их или прячься в переулках. <strong>Shift</strong> — красться, <strong>Space</strong> — бежать.',
  },
  {
    id: 'first-cast-started',
    title: 'Колдовство',
    body: 'Заклинание длится 5 секунд. Не двигайся. Если кто-то увидит акт колдовства в свой конус зрения — сорвётся, и тревога вырастет.',
  },
  {
    id: 'first-capture',
    title: 'Жертва пленена',
    body: 'Девушка в твоём мешке. Поместится 5 штук. Когда мешок полон — возвращайся в башню (зайди в круг возле башни и стой).',
  },
  {
    id: 'welcome-tower',
    title: 'Лаборатория',
    body: 'Слева — клетки. Каждая пленница пассивно отдаёт эссенцию каждую минуту. <strong>Кнопка → Ритуал</strong> запускает кликер: жмёшь часто, эссенция течёт быстрее. После — кулдаун. Цель — накопить 1000 эссенции и провести ритуал призыва.',
  },
  {
    id: 'first-ritual',
    title: 'Ритуальный стол',
    body: 'Кликай по кнопке экзекуции в течение 25 секунд — каждый клик добавляет эссенцию мгновенно. По завершении пленница теряет ~15 hp и уходит на 60 секунд кулдауна.',
  },
  {
    id: 'alchemy-bench',
    title: 'Стол алхимика',
    body: 'Кнопка «📖 Стол алхимика» внизу открывает дерево заклинаний. Из ингредиентов крафтишь усиления (новая клетка, ускорение капли) или активные заклинания для города (невидимость, фантом). Один крафт занимает одну ночь.',
  },
  {
    id: 'alarm-rising',
    title: 'Город встревожен',
    body: 'Чем больше похищений — тем выше тревога. На уровне 2 появятся священники (видят сквозь Shift), на 3 — маги (прерывают каст издалека). Крафти заклинания и используй [Q] в нужный момент.',
  },
];

// ===== Класс системы =====
class TutorialSystem {
  constructor() {
    // Map stepId → bool: показан ли шаг в этой сессии
    this._shown = new Map();
    // Флаг «пропустить всё»
    this._skipped = false;
    // Очередь шагов для последовательного показа (не стекуем визуально)
    this._queue = [];
    // DOM-узел текущего открытого модала
    this._currentModal = null;
    // Таймер auto-close (window.setTimeout id)
    this._autoCloseTimer = null;
    // Счётчик заходов в башню (для шага alchemy-bench на втором заходе)
    this._towerEntryCount = 0;
    // Ссылки на текущие подписчики сцены (чтобы снять их на shutdown)
    this._cityListeners = {};
    this._towerListeners = {};
  }

  // ===================================================
  // Публичный API
  // ===================================================

  /** Вызывается из CityScene.create(). Триггерит welcome-city и подписывается на события. */
  onCityEntered(scene) {
    // welcome-city — при каждом первом заходе в город за сессию
    this._trigger('welcome-city', scene);

    // Подписываемся на события сцены. Сохраняем ссылки для cleanup на shutdown.
    const onCastStarted = () => this._trigger('first-cast-started', scene);
    const onCitizenCaptured = () => this._trigger('first-capture', scene);
    const onAlarmChanged = (data) => {
      const lvl = (data && typeof data.level === 'number') ? data.level : gameState.alarmLevel;
      if (lvl >= 2) this._trigger('alarm-rising', scene);
    };

    scene.events.on('cast-started',      onCastStarted);
    scene.events.on('citizen-captured',  onCitizenCaptured);
    scene.events.on('alarm-changed',     onAlarmChanged);

    // Снимаем подписки при выключении сцены (предотвращаем утечки)
    scene.events.once('shutdown', () => {
      scene.events.off('cast-started',     onCastStarted);
      scene.events.off('citizen-captured', onCitizenCaptured);
      scene.events.off('alarm-changed',    onAlarmChanged);
    });
  }

  /** Вызывается из TowerScene.create(). Триггерит welcome-tower, alchemy-bench, start-ritual. */
  onTowerEntered(scene) {
    this._towerEntryCount++;

    // Первый заход — welcome-tower
    if (this._towerEntryCount === 1) {
      this._trigger('welcome-tower', scene);
    }

    // Второй заход — alchemy-bench
    if (this._towerEntryCount === 2) {
      this._trigger('alchemy-bench', scene);
    }

    // start-ritual — при первом ритуале
    const onStartRitual = () => this._trigger('first-ritual', scene);
    scene.events.on('start-ritual', onStartRitual);

    scene.events.once('shutdown', () => {
      scene.events.off('start-ritual', onStartRitual);
    });
  }

  /** Пропустить туториал: закрыть текущий и больше никогда не показывать. */
  skip() {
    this._skipped = true;
    // Очищаем очередь
    this._queue = [];
    // Закрываем текущий модал
    this._closeCurrentModal();
  }

  // ===================================================
  // Внутренняя логика
  // ===================================================

  /** Постановка шага в очередь и запуск показа (если сейчас ничего нет). */
  _trigger(stepId, scene = null) {
    if (this._skipped) return;
    if (this._shown.get(stepId)) return;

    // Помечаем как показанный немедленно, чтобы повторные события не дублировали
    this._shown.set(stepId, true);

    // Находим описание шага
    const step = STEPS.find((s) => s.id === stepId);
    if (!step) return;

    this._queue.push({ step, scene });
    // Если ничего не показывается прямо сейчас — стартуем
    if (!this._currentModal) {
      this._showNext();
    }
  }

  /** Показать следующий шаг из очереди. */
  _showNext() {
    if (this._skipped || this._queue.length === 0) return;
    const { step, scene } = this._queue.shift();
    this._openModal(step, scene);
  }

  /** Построить и вставить DOM-модал для шага. */
  _openModal(step, scene) {
    const root = document.getElementById('hud-overlay');
    if (!root) return;

    // Обёртка (backdrop + панель)
    const wrap = document.createElement('div');
    wrap.className = 'tutorial-modal tutorial-fade-in';

    // Backdrop — полупрозрачный, не блокирует всё поле зрения
    const backdrop = document.createElement('div');
    backdrop.className = 'tutorial-backdrop';
    // Клик по backdrop НЕ закрывает — чтобы игрок не закрывал случайно нажав мимо

    // Панель
    const panel = document.createElement('div');
    panel.className = 'tutorial-panel';
    // Останавливаем всплытие кликов с панели
    panel.addEventListener('click', (e) => e.stopPropagation());

    // Угловые орнаменты
    const corners = ['tl', 'tr', 'bl', 'br'].map((pos) => {
      const c = document.createElement('span');
      c.className = `tutorial-corner tutorial-corner-${pos}`;
      c.textContent = '✦';
      return c;
    });

    // Заголовок
    const title = document.createElement('div');
    title.className = 'tutorial-title';
    title.textContent = step.title;

    // Тело (поддерживает <strong> для жирного текста)
    const body = document.createElement('div');
    body.className = 'tutorial-body';
    body.innerHTML = step.body;

    // Кнопки
    const btns = document.createElement('div');
    btns.className = 'tutorial-btns';

    const btnOk = document.createElement('button');
    btnOk.className = 'tutorial-btn tutorial-btn-primary';
    btnOk.type = 'button';
    btnOk.textContent = 'Понятно';

    const btnSkip = document.createElement('button');
    btnSkip.className = 'tutorial-btn tutorial-btn-skip';
    btnSkip.type = 'button';
    btnSkip.textContent = 'Пропустить туториал';

    btns.appendChild(btnOk);
    btns.appendChild(btnSkip);

    // Сборка панели
    corners.forEach((c) => panel.appendChild(c));
    panel.appendChild(title);
    panel.appendChild(body);
    panel.appendChild(btns);

    wrap.appendChild(backdrop);
    wrap.appendChild(panel);
    root.appendChild(wrap);

    this._currentModal = wrap;
    this._pausedScene = null;

    // ----- Пауза игры на время подсказки -----
    // Используем встроенный pause Phaser-сцены: останавливает update,
    // тайминги ритуала, поимки и т.п. DOM-модал и его кнопки продолжают работать
    // (они вне Phaser). resume() в _closeCurrentModal.
    if (scene && scene.scene && typeof scene.scene.pause === 'function') {
      try {
        scene.scene.pause();
        this._pausedScene = scene;
      } catch (_) { /* если сцена уже выключилась — игнор */ }
    }

    // Хендлеры кнопок
    btnOk.addEventListener('click', () => this._closeCurrentModal());
    btnSkip.addEventListener('click', () => this.skip());

    // Auto-close через 12 секунд (window.setTimeout не зависит от паузы Phaser)
    this._autoCloseTimer = window.setTimeout(() => {
      this._closeCurrentModal();
    }, 12000);
  }

  /** Закрыть текущий модал с fade-out, затем показать следующий из очереди. */
  _closeCurrentModal() {
    if (!this._currentModal) return;

    // Отменяем auto-close таймер
    if (this._autoCloseTimer !== null) {
      window.clearTimeout(this._autoCloseTimer);
      this._autoCloseTimer = null;
    }

    // Возобновляем сцену, если ставили на паузу.
    if (this._pausedScene && this._pausedScene.scene &&
        typeof this._pausedScene.scene.resume === 'function') {
      try {
        this._pausedScene.scene.resume();
      } catch (_) { /* сцена уже остановлена — игнор */ }
    }
    this._pausedScene = null;

    const modal = this._currentModal;
    this._currentModal = null;

    // Анимация fade-out, затем удаление из DOM
    modal.classList.remove('tutorial-fade-in');
    modal.classList.add('tutorial-fade-out');

    window.setTimeout(() => {
      if (modal.parentNode) {
        modal.parentNode.removeChild(modal);
      }
      // Показываем следующий в очереди (если не пропущено)
      if (!this._skipped && this._queue.length > 0) {
        this._showNext();
      }
    }, 200); // совпадает с длительностью анимации fade-out
  }
}

// Экспортируем единственный экземпляр — синглтон на всю сессию
export const tutorial = new TutorialSystem();
