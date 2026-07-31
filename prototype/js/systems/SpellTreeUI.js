// ===== SpellTreeUI — модальный «Стол алхимика» в башне =====
// Открывается по кнопке из TowerScene (Phaser-кнопка в нижней полосе).
// Реализован как DOM-оверлей внутри #hud-overlay — так же, как HUD,
// чтобы получить нормальную типографику, hover-эффекты и flex-сетку.
//
// Поток:
//   1) Конструктор создаёт Phaser-кнопку «📖 Стол алхимика» в TowerScene
//      (в нижней полосе слева от «Выйти на охоту»). Также рисует
//      строку статуса крафта рядом с кнопкой.
//   2) open() — строит DOM-модал с backdrop'ом и сеткой 8 карточек.
//   3) close() — снимает DOM, оставляет кнопку.
//   4) destroy() — снимает всё (вызывается на shutdown сцены).
//
// API gameState, на который опираемся:
//   gameState.ingredients               — текущий инвентарь
//   gameState.crafting                  — { spellId, startedAt } | null
//   gameState.labUpgrades               — { extraCells, drainBoost, cooldownCut, bloodRitualUnlocked }
//   gameState.cityCharges               — { invisibility, biggerBag, forgetGuard, phantom }
//   gameState.equippedCity              — spellId | null
//   gameState.canAfford(recipe)
//   gameState.startCrafting(spellId)
//   gameState.equipCitySpell(spellId)

import { GAME_CONFIG } from '../config.js';
import { gameState } from '../gameState.js';

const VIEW_W = GAME_CONFIG.viewWidth;
const VIEW_H = GAME_CONFIG.viewHeight;

export class SpellTreeUI {
  constructor(scene) {
    this.scene = scene;
    this._overlayRoot = document.getElementById('hud-overlay');
    this._modal = null;        // DOM-узел модала
    this._open = false;

    // ----- Phaser-кнопка открытия в нижней полосе TowerScene -----
    // Размещаем слева, чтобы не мешать центральной «Выйти на охоту».
    const btnX = 200;
    const btnY = VIEW_H - 40;
    this._openBtn = scene.add.text(btnX, btnY, '📖 Стол алхимика', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '16px',
      color: '#ffffff',
      backgroundColor: '#3a2f55',
      padding: { x: 16, y: 10 },
    }).setOrigin(0.5).setInteractive({ useHandCursor: true });
    this._openBtn.on('pointerover', () => this._openBtn.setBackgroundColor('#4a3a6e'));
    this._openBtn.on('pointerout',  () => this._openBtn.setBackgroundColor('#3a2f55'));
    this._openBtn.on('pointerdown', () => this.open());

    // ----- Текст статуса крафта рядом с кнопкой -----
    this._craftStatusText = scene.add.text(btnX + 130, btnY, '', {
      fontFamily: 'Segoe UI, sans-serif',
      fontSize: '12px',
      color: '#fbbf24',
      fontStyle: 'italic',
    }).setOrigin(0, 0.5);
    this._refreshCraftStatusText();

    // Перерисовываем статус каждые 500мс — на случай если состояние меняется.
    this._statusTimer = scene.time.addEvent({
      delay: 500,
      loop: true,
      callback: () => this._refreshCraftStatusText(),
    });

    // ----- Авто-уничтожение при shutdown сцены -----
    scene.events.once('shutdown', () => this.destroy());
    scene.events.once('destroy',  () => this.destroy());
  }

  // ===== Открыть модал =====
  open() {
    if (this._open) return;
    if (!this._overlayRoot) {
      console.warn('[SpellTreeUI] #hud-overlay не найден');
      return;
    }
    this._open = true;
    this._buildModal();
  }

  // ===== Закрыть модал =====
  close() {
    if (!this._open) return;
    this._open = false;
    if (this._modal && this._modal.parentNode) {
      this._modal.parentNode.removeChild(this._modal);
    }
    this._modal = null;
    // Триггерим обновление текста эссенции и клеток в башне (если изменилось).
    this._refreshCraftStatusText();
    if (this.scene && this.scene._refreshEssenceText) {
      this.scene._refreshEssenceText();
    }
  }

  // ===== Уничтожение =====
  destroy() {
    if (this._statusTimer) {
      this._statusTimer.remove(false);
      this._statusTimer = null;
    }
    this.close();
    if (this._openBtn) {
      this._openBtn.destroy();
      this._openBtn = null;
    }
    if (this._craftStatusText) {
      this._craftStatusText.destroy();
      this._craftStatusText = null;
    }
    this.scene = null;
  }

  // ===== Внутреннее: построение DOM-модала =====
  _buildModal() {
    const modal = document.createElement('div');
    modal.className = 'spell-tree-modal';
    modal.id = 'spell-tree-modal';

    // Backdrop — клик закрывает модал.
    const backdrop = document.createElement('div');
    backdrop.className = 'spell-tree-backdrop';
    backdrop.addEventListener('click', () => this.close());
    modal.appendChild(backdrop);

    // Панель.
    const panel = document.createElement('div');
    panel.className = 'spell-tree-panel';
    // Клик на панели не должен закрывать модал — стопаем всплытие.
    panel.addEventListener('click', (e) => e.stopPropagation());

    const decor = document.createElement('div');
    decor.className = 'spell-tree-decor';
    decor.innerHTML = `
      <span class="spell-tree-decor-book"></span>
      <span class="spell-tree-decor-pentagram"></span>
      <span class="spell-tree-decor-divider"></span>
    `;
    panel.appendChild(decor);

    // ----- Заголовок + кнопка закрытия -----
    const header = document.createElement('div');
    header.className = 'spell-tree-header';
    header.innerHTML = `
      <div class="spell-tree-title">📖 Стол алхимика</div>
      <button class="spell-tree-close" type="button">✕</button>
    `;
    header.querySelector('.spell-tree-close').addEventListener('click', () => this.close());
    panel.appendChild(header);

    // ----- Инвентарь сверху -----
    const invRow = document.createElement('div');
    invRow.className = 'spell-tree-inventory';
    invRow.innerHTML = this._buildInventoryHtml();
    panel.appendChild(invRow);

    // ----- Сетка карточек: лево = lab, право = city -----
    const grid = document.createElement('div');
    grid.className = 'spell-tree-grid';

    const labCol = document.createElement('div');
    labCol.className = 'spell-tree-col';
    labCol.innerHTML = '<div class="spell-tree-col-header lab">ЛАБОРАТОРИЯ · пассивные</div>';

    const cityCol = document.createElement('div');
    cityCol.className = 'spell-tree-col';
    cityCol.innerHTML = '<div class="spell-tree-col-header city">ГОРОД · активные (Q)</div>';

    const allSpells = Object.values(GAME_CONFIG.spells);
    for (const spell of allSpells) {
      const card = this._buildSpellCard(spell);
      if (spell.category === 'lab') labCol.appendChild(card);
      else cityCol.appendChild(card);
    }

    grid.appendChild(labCol);
    grid.appendChild(cityCol);
    panel.appendChild(grid);

    modal.appendChild(panel);
    this._overlayRoot.appendChild(modal);
    this._modal = modal;
  }

  // ===== Инвентарь (только то что > 0) =====
  _buildInventoryHtml() {
    const inv = gameState.ingredients || {};
    const keys = Object.keys(GAME_CONFIG.ingredients).filter((k) => (inv[k] || 0) > 0);
    if (keys.length === 0) {
      return '<span class="spell-tree-inv-label">В наличии:</span> <span class="spell-tree-inv-empty">— пусто</span>';
    }
    const parts = keys.map((k) => {
      const cfg = GAME_CONFIG.ingredients[k];
      return `<span class="spell-tree-inv-item">
        <img class="spell-tree-inv-icon" src="${cfg.icon}" alt="" aria-hidden="true">
        ${inv[k]}× ${cfg.label}
      </span>`;
    });
    return '<span class="spell-tree-inv-label">В наличии:</span> ' + parts.join(' ');
  }

  // ===== Карточка одного заклинания =====
  _buildSpellCard(spell) {
    const card = document.createElement('div');
    card.className = `spell-card ${spell.category}`;
    card.dataset.spellId = spell.id;

    // ---- Состояния: крафтится / изучено / городские заряды ----
    const isCrafting = !!gameState.crafting;
    const isThisCrafting = isCrafting && gameState.crafting.spellId === spell.id;
    const canAfford = gameState.canAfford(spell.recipe);

    // Для лабораторных — изучено ли (стэкуется только extraCell).
    let learnedBadgeHtml = '';
    if (spell.category === 'lab') {
      switch (spell.effect) {
        case 'addCell':
          if (gameState.labUpgrades.extraCells > 0) {
            learnedBadgeHtml = `<span class="spell-status learned">✓ ×${gameState.labUpgrades.extraCells}</span>`;
          }
          break;
        case 'drainBoost':
          if (gameState.labUpgrades.drainBoost) {
            learnedBadgeHtml = '<span class="spell-status learned">✓ изучено</span>';
          }
          break;
        case 'cooldownCut':
          if (gameState.labUpgrades.cooldownCut) {
            learnedBadgeHtml = '<span class="spell-status learned">✓ изучено</span>';
          }
          break;
        case 'unlockBloodRitual':
          if (gameState.labUpgrades.bloodRitualUnlocked) {
            learnedBadgeHtml = '<span class="spell-status learned">✓ изучено</span>';
          }
          break;
      }
    }

    const cityCharges = spell.category === 'city'
      ? (gameState.cityCharges[spell.effect] || 0)
      : null;
    const chargeInlineHtml = cityCharges !== null
      ? `<span class="spell-card-title-charge">${cityCharges}</span>`
      : '';

    // ---- Заголовок карточки ----
    const tagLabel = spell.category === 'lab' ? 'lab' : 'city';
    const headerHtml = `
      <div class="spell-card-header">
        <span class="spell-card-title">${spell.label}${chargeInlineHtml}</span>
        <span class="spell-card-tag ${spell.category}">${tagLabel}</span>
      </div>
      <div class="spell-card-desc">${spell.desc}</div>
    `;

    // ---- Рецепт ----
    const recipeRowsHtml = Object.keys(spell.recipe).map((k) => {
      const need = spell.recipe[k];
      const have = gameState.ingredients[k] || 0;
      const cfg = GAME_CONFIG.ingredients[k];
      const cls = have >= need ? 'has' : 'lacks';
      return `<div class="spell-recipe-line ${cls}">
        <img class="spell-recipe-icon" src="${cfg.icon}" alt="" aria-hidden="true">
        <span class="spell-recipe-name">${cfg.label}</span>
        <span class="spell-recipe-amt">${have}/${need}</span>
      </div>`;
    }).join('');
    const recipeHtml = `
      <div class="spell-recipe">
        <div class="spell-recipe-label">требуется:</div>
        ${recipeRowsHtml}
      </div>
    `;

    // ---- Статусы / кнопки ----
    let statusHtml = '';
    let actionsHtml = '';

    if (isThisCrafting) {
      statusHtml = '<div class="spell-status-overlay">⏳ крафтится — готово к утру</div>';
      actionsHtml = `<button class="spell-craft-btn inprogress" disabled>Создаётся…</button>`;
    } else {
      const disabled = (!canAfford || isCrafting) ? 'disabled' : '';
      const btnText = isCrafting ? 'Слот занят' : (canAfford ? 'Создать' : 'Не хватает');
      actionsHtml = `<button class="spell-craft-btn" ${disabled} data-action="craft">${btnText}</button>`;

      // Для городских — кнопка экипировки, если есть заряды.
      if (spell.category === 'city') {
        const charges = gameState.cityCharges[spell.effect] || 0;
        if (charges > 0) {
          const equipped = gameState.equippedCity === spell.id;
          const equipText = equipped ? '★ Экипировано' : 'Экипировать';
          const equipCls = equipped ? 'equipped' : '';
          actionsHtml += `<button class="spell-equip-btn ${equipCls}" data-action="equip">${equipText}</button>`;
        }
      }
    }

    const badgesHtml = [learnedBadgeHtml].filter(Boolean).join('');
    const leftMetaHtml = [badgesHtml, statusHtml].filter(Boolean).join('');

    card.innerHTML = `
      <div class="spell-card-body">
        <div class="spell-card-main">
          ${headerHtml}
          ${leftMetaHtml ? `<div class="spell-card-statuses">${leftMetaHtml}</div>` : ''}
        </div>
        ${recipeHtml}
      </div>
      <div class="spell-card-actions">${actionsHtml}</div>
    `;

    // ---- Хендлеры кнопок ----
    const craftBtn = card.querySelector('[data-action="craft"]');
    if (craftBtn) {
      craftBtn.addEventListener('click', () => this._onCraftClick(spell.id));
    }
    const equipBtn = card.querySelector('[data-action="equip"]');
    if (equipBtn) {
      equipBtn.addEventListener('click', () => this._onEquipClick(spell.id));
    }

    return card;
  }

  // ===== Действия =====

  _onCraftClick(spellId) {
    if (gameState.crafting) return;
    const spell = GAME_CONFIG.spells[spellId];
    if (!spell) return;
    if (!gameState.canAfford(spell.recipe)) return;
    const ok = gameState.startCrafting(spellId);
    if (!ok) return;
    console.log('[SpellTreeUI] Крафт запущен:', spellId);
    // Закрываем модал и обновляем счётчики башни.
    this.close();
  }

  _onEquipClick(spellId) {
    const spell = GAME_CONFIG.spells[spellId];
    if (!spell) return;
    if (gameState.equippedCity === spellId) {
      // Toggle — снимаем экипировку.
      gameState.equipCitySpell(null);
    } else {
      gameState.equipCitySpell(spellId);
    }
    console.log('[SpellTreeUI] Экипировано:', gameState.equippedCity);
    // Перерисовываем модал на месте.
    this._rebuildModalContents();
  }

  // Перерисовать только содержимое модала (после изменения equipped/charges).
  _rebuildModalContents() {
    if (!this._modal) return;
    // Простейший путь — пересобрать модал заново.
    this._open = false;
    if (this._modal.parentNode) {
      this._modal.parentNode.removeChild(this._modal);
    }
    this._modal = null;
    this._open = true;
    this._buildModal();
  }

  // ===== Текст статуса крафта в нижней полосе =====
  _refreshCraftStatusText() {
    if (!this._craftStatusText) return;
    if (gameState.crafting) {
      const spell = GAME_CONFIG.spells[gameState.crafting.spellId];
      const label = spell ? spell.label : gameState.crafting.spellId;
      this._craftStatusText.setText(`⏳ Крафтится: ${label}`);
    } else {
      this._craftStatusText.setText('');
    }
  }
}
