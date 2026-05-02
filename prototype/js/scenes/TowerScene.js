// ===== TowerScene — дневной цикл, лаборатория =====
// Полноценная сцена менеджмента (Этап 2 GDD).
// Layout (1280×720):
//   - Верхняя полоса (0..70):  заголовок и итоги ночи
//   - Левая колонка (0..400):  ряд из 3 клеток с пленницами
//   - Центр (400..880):        ритуальный стол (кликер-ритуал)
//   - Правая (880..1280):      алтарь призыва + прогресс эссенции
//   - Нижняя полоса (640..720): кнопка «Выйти на охоту»
//
// Сама сцена создаёт визуальный каркас и точки расширения для систем,
// которые приедут в задачах #11 (пленницы/клетки/эссенция) и #12 (ритуал/алтарь).

import { GAME_CONFIG } from '../config.js';
import { gameState } from '../gameState.js';
import { Cell } from '../entities/Cell.js';
import { Altar } from '../entities/Altar.js';
import { EssenceSystem } from '../systems/EssenceSystem.js';
import { RitualSystem } from '../systems/RitualSystem.js';
import { SpellTreeUI } from '../systems/SpellTreeUI.js';
import { tutorial } from '../systems/TutorialSystem.js';

const VIEW_W = GAME_CONFIG.viewWidth;
const VIEW_H = GAME_CONFIG.viewHeight;

export class TowerScene extends Phaser.Scene {
  constructor() {
    super('TowerScene');
  }

  preload() {
    this.load.image('ritual_table_base', 'assets/lab/ritual/ritual_table_base.png');
  }

  create() {
    // ----- Финализация прошедшей ночи -----
    // Переносит currentNight.captured в total и раскладывает по клеткам.
    // Делаем ДО отрисовки, чтобы клетки сразу показали новых пленниц.
    gameState.finalizeNight();

    this.cameras.main.setBackgroundColor(GAME_CONFIG.labColors.bgLab);

    // ----- Верхняя полоса -----
    this._drawTopBar();

    // ----- Зона клеток -----
    this._drawCellsArea();

    // ----- Зона ритуала -----
    this._drawRitualArea();

    // ----- Зона алтаря -----
    this._drawAltarArea();

    // ----- Нижняя полоса с кнопкой -----
    this._drawBottomBar();

    // ----- Точки расширения для последующих систем -----
    // Заполняются задачами #11 и #12 — TowerScene их инстанцирует здесь.
    // (Импорты добавит соответствующая задача.)
    this.cells = [];           // объекты Cell (задача #11)
    this.essenceSystem = null; // задача #11
    this.ritualSystem = null;  // задача #12
    this.altar = null;         // задача #12

    // ----- Связка с системами этапа 2 -----
    // Импорты будут добавлены агентами; пока вызовы под условием existence.
    if (typeof this._mountStage2Systems === 'function') {
      this._mountStage2Systems();
    }

    // ----- Туториал — после монтажа всех систем башни -----
    tutorial.onTowerEntered(this);
  }

  update(time, delta) {
    if (this.essenceSystem) this.essenceSystem.update(time, delta);
    if (this.ritualSystem) this.ritualSystem.update(time, delta);
    if (this.altar) this.altar.update(time);

    // Перерисовка клеток (лениво — версия состояния внутри cell.update())
    if (this.cells && this.cells.length) {
      for (const cell of this.cells) cell.update(time);
    }
  }

  // ===== Точка расширения этапа 2: клетки + пассивная эссенция =====
  // Вызывается из create() ПОСЛЕ gameState.finalizeNight(), так что
  // клетки уже содержат пленниц с прошедшей ночи.
  _mountStage2Systems() {
    // 0) Страховка: если игрок прервал ритуал выходом в город,
    // пленница могла остаться в state='onRitual' навечно (ритуал-объект
    // умер вместе с прошлой TowerScene). Возвращаем таких в inCell,
    // чтобы они снова попадали в пассивную каплю и были доступны.
    for (const c of gameState.captives) {
      if (c.state === 'onRitual') {
        c.state = 'inCell';
        c.cooldownEndsAt = 0;
      }
    }

    // 1) Создаём визуальные клетки по позициям из _drawCellsArea()
    for (const pos of this.cellPositions) {
      const cell = new Cell(this, pos.slotIdx, pos.x, pos.y, pos.w, pos.h);
      this.cells.push(cell);
    }

    // 2) Пассивный сбор эссенции
    this.essenceSystem = new EssenceSystem(this);

    // 2.1) Активный кликер-ритуал на центральном столе
    this.ritualSystem = new RitualSystem(this);

    // 2.2) Алтарь призыва (правая панель — прогресс эссенции и кнопка победы)
    this.altar = new Altar(this);

    // 3) Счётчик эссенции в правой части верхней полосы (тикает в реалтайме)
    this._essenceText = this.add.text(VIEW_W - 20, 14, '', {
      fontFamily: 'Consolas, "Courier New", monospace',
      fontSize: '16px',
      color: '#fbbf24',
      fontStyle: 'bold',
    }).setOrigin(1, 0);
    this._refreshEssenceText();
    this.time.addEvent({
      delay: 250,
      loop: true,
      callback: this._refreshEssenceText,
      callbackScope: this,
    });

    // 4) Слушатель «На ритуал» — выбор типа ритуала ИЛИ мгновенный старт.
    //    Если у игрока разблокирован хотя бы один тип кроме base — показываем
    //    DOM-меню выбора. Иначе сразу запускаем базовый.
    this.events.on('start-ritual', (data) => {
      if (!this.ritualSystem) return;
      const types = GAME_CONFIG.ritual.types;
      const available = Object.values(types).filter((t) =>
        !t.unlock || gameState.labUpgrades[t.unlock] === true,
      );
      if (available.length <= 1) {
        this.ritualSystem.startRitual(data.captiveId, data.slotIdx, 'base');
      } else {
        this._showRitualPicker(data, available);
      }
    });

    // 5) Слушатель смерти пленницы — перерисовать соответствующую клетку
    this.events.on('captive-died', (data) => {
      console.log('[TowerScene] captive-died', data);
      if (typeof data.slotIdx === 'number' && this.cells[data.slotIdx]) {
        this.cells[data.slotIdx].redraw();
      }
    });

    // 6) Этап 3: «Стол алхимика» — модал с деревом заклинаний.
    //    Сама кнопка открытия и текст статуса крафта добавляются конструктором.
    this.spellTree = new SpellTreeUI(this);
  }

  // ===== DOM-модал выбора типа ритуала =====
  _showRitualPicker(data, types) {
    // Закрыть предыдущий, если был
    if (this._ritualPickerEl) this._closeRitualPicker();
    const root = document.getElementById('hud-overlay');
    if (!root) return;

    const wrap = document.createElement('div');
    wrap.className = 'ritual-picker-modal';
    wrap.innerHTML = `
      <div class="ritual-picker-backdrop"></div>
      <div class="ritual-picker-panel">
        <div class="ritual-picker-title">Выбери ритуал</div>
        <div class="ritual-picker-list"></div>
        <button class="ritual-picker-cancel">Отмена</button>
      </div>
    `;
    const list = wrap.querySelector('.ritual-picker-list');
    for (const t of types) {
      const card = document.createElement('div');
      card.className = 'ritual-picker-card';
      card.innerHTML = `
        <div class="ritual-picker-card-title">${t.label}</div>
        <div class="ritual-picker-card-desc">${t.desc}</div>
        <div class="ritual-picker-card-stats">×${t.multiplier} эссенции · −${t.hpCost} HP</div>
      `;
      card.addEventListener('click', () => {
        this._closeRitualPicker();
        this.ritualSystem.startRitual(data.captiveId, data.slotIdx, t.id);
      });
      list.appendChild(card);
    }
    wrap.querySelector('.ritual-picker-cancel').addEventListener('click', () => this._closeRitualPicker());
    wrap.querySelector('.ritual-picker-backdrop').addEventListener('click', () => this._closeRitualPicker());
    root.appendChild(wrap);
    this._ritualPickerEl = wrap;
  }

  _closeRitualPicker() {
    if (this._ritualPickerEl) {
      this._ritualPickerEl.remove();
      this._ritualPickerEl = null;
    }
  }

  _refreshEssenceText() {
    if (!this._essenceText) return;
    this._essenceText.setText(
      'Эссенция: ' + Math.floor(gameState.essence) + ' / ' + gameState.essenceGoal,
    );
  }

  // ===== Каркас: верхняя полоса =====
  _drawTopBar() {
    const g = this.add.graphics();
    g.fillStyle(GAME_CONFIG.labColors.bgWall, 1);
    g.fillRect(0, 0, VIEW_W, 70);
    g.lineStyle(1, 0x3a2f55, 1);
    g.lineBetween(0, 70, VIEW_W, 70);

    // Заголовок «БАШНЯ»
    this.add.text(VIEW_W / 2, 16, 'БАШНЯ ВОЛШЕБНИКА', {
      fontFamily: 'Cinzel, Segoe UI, serif',
      fontSize: '20px',
      color: '#d4af37',
      fontStyle: 'bold',
    }).setOrigin(0.5, 0);

    // ----- Итоги ночи слева -----
    const stats = [
      `Ночь #${this._guessNightNumber()}  ·  поймано за ночь: ${gameState.currentNight.captured}`,
      `Прервано заклинаний: ${gameState.currentNight.spellInterrupted}  ·  всего: ${gameState.totalCaptured}`,
    ];
    this.add.text(20, 12, stats[0], {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '13px',
      color: '#a78bfa',
    });
    this.add.text(20, 32, stats[1], {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '12px',
      color: '#8b829e',
    });

    // ----- Готова кнопка призыва? Большая подсказка -----
    if (gameState.isVictoryReady()) {
      this.add.text(VIEW_W / 2, 50, '✦ АЛТАРЬ ГОТОВ К РИТУАЛУ ПРИЗЫВА ✦', {
        fontFamily: 'Cinzel, Segoe UI, serif',
        fontSize: '14px',
        color: '#fbbf24',
        fontStyle: 'bold',
        backgroundColor: 'rgba(74, 58, 110, 0.5)',
        padding: { x: 12, y: 4 },
      }).setOrigin(0.5, 0);
    }

    // ----- Уведомления о потерях/событиях ночи -----
    if (gameState.currentNight.wasCaught) {
      this.add.text(20, 50, '⚠ ВОЛШЕБНИК БЫЛ ПОЙМАН СТРАЖЕЙ', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '12px',
        color: '#ef4444',
        fontStyle: 'bold',
      });
    } else if (gameState.currentNight.endReason === 'dawn-timeout') {
      this.add.text(20, 50, 'Рассвет вынудил вернуться', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '12px',
        color: '#fbbf24',
      });
    }

    // ----- Если кого-то не хватило места в клетках — упомянуть -----
    if (gameState.currentNight.lost > 0) {
      this.add.text(VIEW_W - 20, 50, `−${gameState.currentNight.lost} жертв сгорело: нет клеток`, {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '12px',
        color: '#b91c1c',
        fontStyle: 'italic',
      }).setOrigin(1, 0);
    }
  }

  // ===== Каркас: клетки слева =====
  _drawCellsArea() {
    const areaX = 0, areaY = 70, areaW = 400, areaH = VIEW_H - 70 - 80;

    // Подложка
    const g = this.add.graphics();
    g.fillStyle(0x110d1c, 1);
    g.fillRect(areaX, areaY, areaW, areaH);
    g.lineStyle(1, 0x3a2f55, 1);
    g.lineBetween(areaW, areaY, areaW, areaY + areaH);

    // Заголовок
    this.add.text(areaX + 20, areaY + 14, 'КЛЕТКИ', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '14px',
      color: '#a78bfa',
      fontStyle: 'bold',
      letterSpacing: 2,
    });

    // Раскладка клеток: сетка 2 колонки × N рядов внутри зоны.
    // Источник правды — gameState.cells.length (растёт от апгрейда addCell).
    // Базово 10 клеток; +1 за каждое скрафченное «extraCell».
    const slots = gameState.cells.length;
    const cols = 2;
    const rows = Math.ceil(slots / cols);
    const padX = 12;
    const padY = 8;
    const startY = areaY + 50;
    const cellW = (areaW - padX * (cols + 1)) / cols;
    const cellH = (areaH - 50 - padY * (rows + 1)) / rows;
    this.cellPositions = [];
    for (let i = 0; i < slots; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const x = areaX + padX + col * (cellW + padX);
      const y = startY + padY + row * (cellH + padY);
      this.cellPositions.push({ x, y, w: cellW, h: cellH, slotIdx: i });
    }
  }

  // ===== Каркас: ритуальный стол в центре =====
  _drawRitualArea() {
    const areaX = 400, areaY = 70, areaW = 480, areaH = VIEW_H - 70 - 80;

    // Подложка
    const g = this.add.graphics();
    g.fillStyle(GAME_CONFIG.labColors.bgWall, 1);
    g.fillRect(areaX, areaY, areaW, areaH);
    g.lineStyle(1, 0x3a2f55, 1);
    g.lineBetween(areaX + areaW, areaY, areaX + areaW, areaY + areaH);

    this.add.text(areaX + areaW / 2, areaY + 14, 'РИТУАЛЬНЫЙ СТОЛ', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '14px',
      color: '#fbbf24',
      fontStyle: 'bold',
      letterSpacing: 2,
    }).setOrigin(0.5, 0);

    // Декор — ритуальный стол (спрайт 280×280, r=130)
    const cx = areaX + areaW / 2;
    const cy = areaY + areaH / 2 + 10;
    const tableR = 130;

    this.add.image(cx, cy, 'ritual_table_base').setOrigin(0.5);

    this.ritualTablePosition = { x: cx, y: cy, r: tableR };

    // Подсказка-заглушка (агент #12 заменит на UI ритуала)
    this.ritualHint = this.add.text(cx, cy, 'Выберите пленницу\nи нажмите «На ритуал»', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '14px',
      color: '#5a526e',
      align: 'center',
      fontStyle: 'italic',
    }).setOrigin(0.5);

    // ----- Этап 3: индикатор разблокированного ритуала крови -----
    // Само поведение (×1.5 эссенции, −20% hp) подключается в будущей
    // итерации RitualSystem. Здесь — просто визуальный знак, что
    // апгрейд применён и игрок видит результат крафта.
    if (gameState.labUpgrades.bloodRitualUnlocked) {
      this.add.text(cx, areaY + areaH - 22,
        '✨ Доступен ритуал крови (×1.5)', {
        fontFamily: 'Segoe UI, sans-serif',
        fontSize: '13px',
        color: '#ef4444',
        fontStyle: 'bold',
      }).setOrigin(0.5);
    }
  }

  // ===== Каркас: алтарь призыва справа =====
  _drawAltarArea() {
    const areaX = 880, areaY = 70, areaW = VIEW_W - 880, areaH = VIEW_H - 70 - 80;

    const g = this.add.graphics();
    g.fillStyle(0x110d1c, 1);
    g.fillRect(areaX, areaY, areaW, areaH);

    this.add.text(areaX + areaW / 2, areaY + 14, 'АЛТАРЬ ПРИЗЫВА', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '14px',
      color: '#d4af37',
      fontStyle: 'bold',
      letterSpacing: 2,
    }).setOrigin(0.5, 0);

    this.altarPosition = {
      x: areaX + areaW / 2,
      y: areaY + areaH / 2,
      w: areaW - 40,
      h: areaH - 60,
    };

    // Декоративный круг — задача #12 наполнит прогрессом и кнопкой
    const cx = this.altarPosition.x;
    const cy = this.altarPosition.y - 40;
    const ag = this.add.graphics();
    ag.lineStyle(2, GAME_CONFIG.labColors.altar, 0.7);
    ag.strokeCircle(cx, cy, 70);
    ag.lineStyle(1, GAME_CONFIG.labColors.altar, 0.3);
    ag.strokeCircle(cx, cy, 56);
    ag.strokeCircle(cx, cy, 42);

    // Заглушка прогресса (задача #12 заменит)
    this.add.text(cx, cy, '🜍', {
      fontFamily: 'serif',
      fontSize: '40px',
      color: '#d4af37',
    }).setOrigin(0.5);
  }

  // ===== Каркас: кнопка «На охоту» =====
  _drawBottomBar() {
    const barY = VIEW_H - 80;
    const g = this.add.graphics();
    g.fillStyle(GAME_CONFIG.labColors.bgWall, 1);
    g.fillRect(0, barY, VIEW_W, 80);
    g.lineStyle(1, 0x3a2f55, 1);
    g.lineBetween(0, barY, VIEW_W, barY);

    // Кнопка справа от центра
    const btnX = VIEW_W / 2;
    const btnY = barY + 40;
    const btn = this.add.text(btnX, btnY, '→ ВЫЙТИ НА ОХОТУ', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '20px',
      color: '#ffffff',
      backgroundColor: '#6d28d9',
      padding: { x: 24, y: 14 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });

    btn.on('pointerover', () => btn.setBackgroundColor('#8b5cf6'));
    btn.on('pointerout', () => btn.setBackgroundColor('#6d28d9'));
    btn.on('pointerdown', () => {
      gameState.resetNight();
      this.scene.start('CityScene');
    });

    // Подсказка слева
    this.add.text(20, btnY, 'Жертвы постепенно отдают эссенцию,\nдаже пока ты в городе.', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '12px',
      color: '#5a526e',
      fontStyle: 'italic',
    }).setOrigin(0, 0.5);
  }

  _guessNightNumber() {
    // Простая эвристика: сколько раз мы заходили в башню
    if (typeof TowerScene._nightCounter !== 'number') TowerScene._nightCounter = 0;
    TowerScene._nightCounter++;
    return TowerScene._nightCounter;
  }
}
