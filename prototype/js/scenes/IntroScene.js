// ===== IntroScene — вводной экран с 4 карточками =====
// Показывает историю мира перед первым запуском игры.
// Управление: ←/→ (смена карточек), Esc (пропустить).
// По завершении — переход в CityScene, DOM зачищается.

import { GAME_CONFIG } from '../config.js';

// ----- SVG-иллюстрации (программистский готический стиль) -----

const SVG_CARD1 = `<svg viewBox="0 0 280 280" xmlns="http://www.w3.org/2000/svg" width="280" height="280">
  <!-- Фон с рунами -->
  <rect width="280" height="280" fill="none"/>
  <!-- Декоративные рунические точки по углам -->
  <circle cx="20" cy="20" r="3" fill="#a78bfa" opacity="0.5"/>
  <circle cx="260" cy="20" r="3" fill="#a78bfa" opacity="0.5"/>
  <circle cx="20" cy="260" r="3" fill="#a78bfa" opacity="0.5"/>
  <circle cx="260" cy="260" r="3" fill="#a78bfa" opacity="0.5"/>
  <line x1="20" y1="20" x2="260" y2="20" stroke="#a78bfa" stroke-width="0.5" opacity="0.2"/>
  <line x1="20" y1="260" x2="260" y2="260" stroke="#a78bfa" stroke-width="0.5" opacity="0.2"/>
  <!-- Пентаграмма с кругом вверху -->
  <circle cx="140" cy="72" r="44" stroke="#d4af37" stroke-width="1.5" fill="none" opacity="0.85"/>
  <circle cx="140" cy="72" r="38" stroke="#a78bfa" stroke-width="0.8" fill="none" opacity="0.4"/>
  <!-- Пятиконечная звезда -->
  <polygon points="140,34 149,62 178,62 156,79 164,107 140,90 116,107 124,79 102,62 131,62"
           stroke="#d4af37" stroke-width="1.5" fill="none" opacity="0.9"/>
  <!-- Малые руны вокруг круга -->
  <text x="140" y="16" text-anchor="middle" font-size="8" fill="#a78bfa" opacity="0.7">ᚠ</text>
  <text x="186" y="76" text-anchor="middle" font-size="8" fill="#a78bfa" opacity="0.7">ᚢ</text>
  <text x="94" y="76" text-anchor="middle" font-size="8" fill="#a78bfa" opacity="0.7">ᚦ</text>
  <!-- Силуэт в капюшоне -->
  <!-- Голова -->
  <ellipse cx="140" cy="142" rx="18" ry="20" stroke="#a78bfa" stroke-width="2" fill="none"/>
  <!-- Капюшон -->
  <path d="M118,140 Q108,118 130,108 Q140,104 150,108 Q172,118 162,140"
        stroke="#a78bfa" stroke-width="2" fill="rgba(167,139,250,0.08)"/>
  <path d="M118,140 Q114,145 116,152" stroke="#a78bfa" stroke-width="1.5" fill="none"/>
  <path d="M162,140 Q166,145 164,152" stroke="#a78bfa" stroke-width="1.5" fill="none"/>
  <!-- Тело/мантия -->
  <path d="M122,162 Q110,180 106,220 L174,220 Q170,180 158,162 Q152,158 140,157 Q128,158 122,162 Z"
        stroke="#a78bfa" stroke-width="2" fill="rgba(167,139,250,0.06)"/>
  <!-- Руки -->
  <path d="M110,185 Q90,188 82,200" stroke="#a78bfa" stroke-width="1.5" fill="none"/>
  <path d="M170,185 Q190,188 198,200" stroke="#a78bfa" stroke-width="1.5" fill="none"/>
  <!-- Луч от сигила к голове -->
  <line x1="140" y1="116" x2="140" y2="122" stroke="#d4af37" stroke-width="1.5" opacity="0.7" stroke-dasharray="3,2"/>
  <!-- Нижние декоративные руны -->
  <text x="80" y="248" font-size="9" fill="#a78bfa" opacity="0.5">ᛁᚷᚾᛁᛊ</text>
  <text x="160" y="248" font-size="9" fill="#d4af37" opacity="0.5">ᚨᚱᚲ</text>
  <line x1="40" y1="235" x2="240" y2="235" stroke="#a78bfa" stroke-width="0.5" opacity="0.25"/>
</svg>`;

const SVG_CARD2 = `<svg viewBox="0 0 280 280" xmlns="http://www.w3.org/2000/svg" width="280" height="280">
  <rect width="280" height="280" fill="none"/>
  <!-- Угловые точки -->
  <circle cx="20" cy="20" r="3" fill="#d4af37" opacity="0.5"/>
  <circle cx="260" cy="20" r="3" fill="#d4af37" opacity="0.5"/>
  <circle cx="20" cy="260" r="3" fill="#d4af37" opacity="0.5"/>
  <circle cx="260" cy="260" r="3" fill="#d4af37" opacity="0.5"/>
  <!-- Ритуальный круг на земле -->
  <ellipse cx="140" cy="224" rx="80" ry="18" stroke="#d4af37" stroke-width="1.5" fill="none" opacity="0.7"/>
  <ellipse cx="140" cy="224" rx="68" ry="14" stroke="#a78bfa" stroke-width="0.8" fill="none" opacity="0.4"/>
  <!-- Руны по ритуальному кругу -->
  <text x="68" y="227" font-size="8" fill="#d4af37" opacity="0.7">ᚠ</text>
  <text x="100" y="218" font-size="8" fill="#d4af37" opacity="0.6">ᚢ</text>
  <text x="164" y="218" font-size="8" fill="#d4af37" opacity="0.6">ᚦ</text>
  <text x="196" y="227" font-size="8" fill="#d4af37" opacity="0.7">ᚨ</text>
  <!-- Башня — основание -->
  <rect x="100" y="200" width="80" height="24" stroke="#a78bfa" stroke-width="2" fill="rgba(167,139,250,0.05)"/>
  <!-- Башня — тело -->
  <rect x="108" y="90" width="64" height="114" stroke="#a78bfa" stroke-width="2" fill="rgba(167,139,250,0.05)"/>
  <!-- Зубцы башни -->
  <rect x="108" y="78" width="12" height="14" stroke="#a78bfa" stroke-width="1.5" fill="rgba(167,139,250,0.08)"/>
  <rect x="126" y="78" width="12" height="14" stroke="#a78bfa" stroke-width="1.5" fill="rgba(167,139,250,0.08)"/>
  <rect x="144" y="78" width="12" height="14" stroke="#a78bfa" stroke-width="1.5" fill="rgba(167,139,250,0.08)"/>
  <rect x="162" y="78" width="12" height="14" stroke="#a78bfa" stroke-width="1.5" fill="rgba(167,139,250,0.08)"/>
  <!-- Арочное окно -->
  <path d="M124,140 L124,166 L156,166 L156,140 Q156,124 140,124 Q124,124 124,140 Z"
        stroke="#d4af37" stroke-width="1.8" fill="none"/>
  <!-- Свет из окна -->
  <line x1="140" y1="130" x2="140" y2="164" stroke="#d4af37" stroke-width="0.8" opacity="0.5"/>
  <!-- Маленькие окошки -->
  <rect x="120" y="100" width="14" height="18" rx="7" stroke="#a78bfa" stroke-width="1.2" fill="none" opacity="0.6"/>
  <rect x="146" y="100" width="14" height="18" rx="7" stroke="#a78bfa" stroke-width="1.2" fill="none" opacity="0.6"/>
  <!-- Декоративная линия -->
  <line x1="40" y1="235" x2="240" y2="235" stroke="#d4af37" stroke-width="0.5" opacity="0.25"/>
  <text x="85" y="258" font-size="9" fill="#d4af37" opacity="0.5">ᛚᚨᛒᛟᚱᚨᛏᛟᚱᛁᚢᛗ</text>
</svg>`;

const SVG_CARD3 = `<svg viewBox="0 0 280 280" xmlns="http://www.w3.org/2000/svg" width="280" height="280">
  <rect width="280" height="280" fill="none"/>
  <!-- Вертикальная разделительная линия -->
  <line x1="140" y1="20" x2="140" y2="250" stroke="#a78bfa" stroke-width="1.5" opacity="0.6"/>
  <!-- Левая половина — ночь -->
  <!-- Звёзды -->
  <circle cx="60" cy="50" r="1.5" fill="#a78bfa" opacity="0.9"/>
  <circle cx="90" cy="70" r="1" fill="#a78bfa" opacity="0.7"/>
  <circle cx="45" cy="90" r="1.5" fill="#a78bfa" opacity="0.8"/>
  <circle cx="110" cy="100" r="1" fill="#a78bfa" opacity="0.6"/>
  <circle cx="30" cy="130" r="1.5" fill="#a78bfa" opacity="0.9"/>
  <circle cx="75" cy="155" r="1" fill="#a78bfa" opacity="0.7"/>
  <circle cx="50" cy="180" r="1.5" fill="#a78bfa" opacity="0.6"/>
  <circle cx="100" cy="200" r="1" fill="#a78bfa" opacity="0.5"/>
  <!-- Месяц (полумесяц) -->
  <circle cx="80" cy="100" r="36" stroke="#a78bfa" stroke-width="2" fill="none"/>
  <circle cx="96" cy="100" r="30" stroke="none" fill="#0b0814"/>
  <path d="M68,72 Q44,100 68,128" stroke="#a78bfa" stroke-width="2" fill="none"/>
  <!-- Правая половина — день -->
  <!-- Солнечные лучи -->
  <circle cx="200" cy="100" r="28" stroke="#d4af37" stroke-width="2" fill="rgba(212,175,55,0.06)"/>
  <circle cx="200" cy="100" r="20" stroke="#d4af37" stroke-width="1" fill="rgba(212,175,55,0.04)" opacity="0.5"/>
  <line x1="200" y1="58" x2="200" y2="46" stroke="#d4af37" stroke-width="1.5" opacity="0.8"/>
  <line x1="200" y1="142" x2="200" y2="154" stroke="#d4af37" stroke-width="1.5" opacity="0.8"/>
  <line x1="158" y1="100" x2="146" y2="100" stroke="#d4af37" stroke-width="1.5" opacity="0.8"/>
  <line x1="242" y1="100" x2="254" y2="100" stroke="#d4af37" stroke-width="1.5" opacity="0.8"/>
  <line x1="170" y1="70" x2="162" y2="62" stroke="#d4af37" stroke-width="1.5" opacity="0.6"/>
  <line x1="230" y1="130" x2="238" y2="138" stroke="#d4af37" stroke-width="1.5" opacity="0.6"/>
  <line x1="170" y1="130" x2="162" y2="138" stroke="#d4af37" stroke-width="1.5" opacity="0.6"/>
  <line x1="230" y1="70" x2="238" y2="62" stroke="#d4af37" stroke-width="1.5" opacity="0.6"/>
  <!-- Нижняя подпись -->
  <text x="68" y="248" font-size="9" fill="#a78bfa" opacity="0.6">НОЧЬ</text>
  <text x="190" y="248" font-size="9" fill="#d4af37" opacity="0.6">ДЕНЬ</text>
  <line x1="40" y1="235" x2="240" y2="235" stroke="#a78bfa" stroke-width="0.5" opacity="0.2"/>
  <!-- Угловые точки -->
  <circle cx="20" cy="20" r="3" fill="#a78bfa" opacity="0.4"/>
  <circle cx="260" cy="20" r="3" fill="#d4af37" opacity="0.4"/>
</svg>`;

const SVG_CARD4 = `<svg viewBox="0 0 280 280" xmlns="http://www.w3.org/2000/svg" width="280" height="280">
  <rect width="280" height="280" fill="none"/>
  <!-- Угловые точки -->
  <circle cx="20" cy="20" r="3" fill="#d4af37" opacity="0.5"/>
  <circle cx="260" cy="20" r="3" fill="#d4af37" opacity="0.5"/>
  <circle cx="20" cy="260" r="3" fill="#d4af37" opacity="0.5"/>
  <circle cx="260" cy="260" r="3" fill="#d4af37" opacity="0.5"/>
  <!-- Водоворот вверху -->
  <circle cx="140" cy="52" r="30" stroke="#a78bfa" stroke-width="1.5" fill="none" opacity="0.6"/>
  <circle cx="140" cy="52" r="22" stroke="#a78bfa" stroke-width="1" fill="none" opacity="0.4"/>
  <circle cx="140" cy="52" r="14" stroke="#d4af37" stroke-width="1.5" fill="none" opacity="0.7"/>
  <!-- Спираль водоворота -->
  <path d="M140,38 Q158,38 158,52 Q158,66 144,68 Q130,70 126,60 Q122,50 132,44 Q142,38 148,48"
        stroke="#d4af37" stroke-width="1.5" fill="none" opacity="0.8"/>
  <!-- Луч эссенции от алтаря к водовороту -->
  <line x1="140" y1="82" x2="140" y2="174" stroke="#d4af37" stroke-width="3" opacity="0.15"/>
  <line x1="140" y1="82" x2="140" y2="174" stroke="#d4af37" stroke-width="1.5" opacity="0.6" stroke-dasharray="6,4"/>
  <!-- Боковые частицы луча -->
  <line x1="134" y1="110" x2="128" y2="120" stroke="#a78bfa" stroke-width="1" opacity="0.5"/>
  <line x1="146" y1="118" x2="152" y2="128" stroke="#a78bfa" stroke-width="1" opacity="0.5"/>
  <line x1="132" y1="140" x2="124" y2="148" stroke="#d4af37" stroke-width="1" opacity="0.4"/>
  <line x1="148" y1="150" x2="156" y2="158" stroke="#d4af37" stroke-width="1" opacity="0.4"/>
  <!-- Алтарь -->
  <!-- Верхняя плита -->
  <rect x="100" y="174" width="80" height="14" rx="2" stroke="#d4af37" stroke-width="2" fill="rgba(212,175,55,0.06)"/>
  <!-- Ножки алтаря -->
  <rect x="106" y="188" width="18" height="32" stroke="#a78bfa" stroke-width="1.5" fill="rgba(167,139,250,0.05)"/>
  <rect x="156" y="188" width="18" height="32" stroke="#a78bfa" stroke-width="1.5" fill="rgba(167,139,250,0.05)"/>
  <!-- Руны на плите алтаря -->
  <text x="109" y="185" font-size="8" fill="#d4af37" opacity="0.8">ᚠᚢᚦᚨᚱᚲ</text>
  <!-- Ритуальный круг у алтаря -->
  <ellipse cx="140" cy="224" rx="60" ry="12" stroke="#d4af37" stroke-width="1" fill="none" opacity="0.5"/>
  <ellipse cx="140" cy="224" rx="48" ry="9" stroke="#a78bfa" stroke-width="0.8" fill="none" opacity="0.3"/>
  <!-- Декоративная линия снизу -->
  <line x1="40" y1="248" x2="240" y2="248" stroke="#d4af37" stroke-width="0.5" opacity="0.25"/>
  <text x="96" y="264" font-size="9" fill="#d4af37" opacity="0.5">РИТУАЛ ПРИЗЫВА</text>
</svg>`;

// ----- Данные карточек -----
const CARDS = [
  {
    title: 'Тёмный Призыв',
    body: 'Ты — злой волшебник средневекового мира. В забытых книгах найдено имя древней богини, и ты решился её вернуть. Ритуал требует магической эссенции, которую можно добыть лишь из живых девушек.',
    svg: SVG_CARD1,
  },
  {
    title: 'Лаборатория и эссенция',
    body: 'В подвале твоей башни — клетки. Пленницы медленно отдают эссенцию, пока живут. Ритуальный стол ускоряет процесс, но забирает их жизни быстрее. Ингредиенты и заклинания усилят твой промысел.',
    svg: SVG_CARD2,
  },
  {
    title: 'Ночь и день',
    body: 'Ночью ты выходишь в город — крадёшь жертв, собираешь ингредиенты, прячешься от стражи. Днём управляешь лабораторией: ритуалы, ингредиенты, новые заклинания. Чем больше похищений — тем агрессивнее город.',
    svg: SVG_CARD3,
  },
  {
    title: 'Ритуал призыва',
    body: 'Когда эссенции хватит, алтарь засияет. Один ритуал — и древняя богиня шагнёт в этот мир. Тогда уже ничто не остановит тёмный поток.',
    svg: SVG_CARD4,
  },
];

export class IntroScene extends Phaser.Scene {
  constructor() {
    super('IntroScene');
    // Текущий индекс карточки
    this._cardIndex = 0;
    // Ссылка на корневой DOM-элемент модала
    this._modalEl = null;
  }

  create() {
    // Тёмный фон сцены
    this.cameras.main.setBackgroundColor(0x0b0814);

    this._cardIndex = 0;
    this._buildModal();
    this._renderCard();

    // Клавиатурная навигация
    this._keyHandler = (e) => {
      if (e.key === 'ArrowRight') {
        this._nextCard();
      } else if (e.key === 'ArrowLeft') {
        this._prevCard();
      } else if (e.key === 'Escape') {
        this._finish();
      }
    };
    window.addEventListener('keydown', this._keyHandler);

    // Зачистка при выключении сцены
    this.events.on('shutdown', this._cleanup, this);
  }

  // ----- Строит DOM-структуру модала -----
  _buildModal() {
    const overlay = document.getElementById('hud-overlay');
    if (!overlay) return;

    // Удаляем старый модал, если вдруг остался
    const old = overlay.querySelector('.intro-modal');
    if (old) old.remove();

    const modal = document.createElement('div');
    modal.className = 'intro-modal';
    modal.innerHTML = `
      <div class="intro-backdrop"></div>
      <div class="intro-panel">
        <div class="intro-card" id="intro-card-content">
          <div class="intro-art" id="intro-art"></div>
          <div class="intro-content">
            <h2 class="intro-title" id="intro-title"></h2>
            <p class="intro-body" id="intro-body"></p>
          </div>
        </div>
        <div class="intro-controls">
          <div class="intro-dots" id="intro-dots">
            ${CARDS.map((_, i) => `<span class="intro-dot" data-idx="${i}"></span>`).join('')}
          </div>
          <div class="intro-buttons">
            <button class="intro-btn" id="intro-btn-back">Назад</button>
            <button class="intro-btn intro-btn-primary" id="intro-btn-next">Дальше</button>
            <button class="intro-btn intro-btn-skip" id="intro-btn-skip">Пропустить интро</button>
          </div>
        </div>
      </div>
    `;

    overlay.appendChild(modal);
    this._modalEl = modal;

    // Навесить обработчики кнопок
    modal.querySelector('#intro-btn-back').addEventListener('click', () => this._prevCard());
    modal.querySelector('#intro-btn-next').addEventListener('click', () => this._nextCard());
    modal.querySelector('#intro-btn-skip').addEventListener('click', () => this._finish());
  }

  // ----- Отрисовывает текущую карточку -----
  _renderCard() {
    if (!this._modalEl) return;
    const card = CARDS[this._cardIndex];
    const isLast = this._cardIndex === CARDS.length - 1;
    const isFirst = this._cardIndex === 0;

    // Контент
    this._modalEl.querySelector('#intro-art').innerHTML = card.svg;
    this._modalEl.querySelector('#intro-title').textContent = card.title;
    this._modalEl.querySelector('#intro-body').textContent = card.body;

    // Кнопка «Дальше» / «Начать игру»
    const btnNext = this._modalEl.querySelector('#intro-btn-next');
    btnNext.textContent = isLast ? 'Начать игру' : 'Дальше';

    // Кнопка «Назад» — скрыта на первой карточке
    const btnBack = this._modalEl.querySelector('#intro-btn-back');
    btnBack.style.visibility = isFirst ? 'hidden' : 'visible';

    // Точки-индикаторы
    this._modalEl.querySelectorAll('.intro-dot').forEach((dot, i) => {
      dot.classList.toggle('intro-dot-active', i === this._cardIndex);
    });
  }

  // ----- Переход к следующей карточке или завершение -----
  _nextCard() {
    if (this._cardIndex < CARDS.length - 1) {
      this._cardIndex++;
      this._renderCard();
    } else {
      this._finish();
    }
  }

  // ----- Переход к предыдущей карточке -----
  _prevCard() {
    if (this._cardIndex > 0) {
      this._cardIndex--;
      this._renderCard();
    }
  }

  // ----- Завершить интро и перейти в игру -----
  _finish() {
    this._cleanup();
    this.scene.start('CityScene');
  }

  // ----- Зачистка DOM и обработчиков -----
  _cleanup() {
    if (this._keyHandler) {
      window.removeEventListener('keydown', this._keyHandler);
      this._keyHandler = null;
    }
    if (this._modalEl) {
      this._modalEl.remove();
      this._modalEl = null;
    }
  }
}
