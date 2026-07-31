# Список спрайтов: Город (Ночная охота)

Опорный документ для отрисовки и генерации ассетов города. Размеры выведены из
текущего прототипа (`prototype/js/scenes/CityScene.js`, `entities/*.js`,
`config.js`). Canvas 1280x720, городская карта сейчас 3840x2160
(3x3 экрана).

## Зафиксированные решения

- **Стиль:** top-down 2D, flat/vector fantasy, тёмный средневековый город.
- **Масштаб:** персонажи читаются с камеры 1280x720; базовый размер персонажа
  около 32-48 px по высоте.
- **Формат:** PNG с альфой для персонажей, предметов, зданий и эффектов.
- **Ориентация персонажей:** минимум 4 направления (`down`, `up`, `side`),
  где `side` зеркалится кодом для left/right. Для первого графического среза
  допустимы статичные sprites без walk-анимации.
- **Конусы зрения:** пока программные, ассетами не рисуются.
- **Коллизии зданий:** прямоугольные или составные зоны задаются в данных
  уровня; спрайт здания может быть чуть больше collider-а за счёт крыши/тени.

## Палитра

База совместима с текущими цветами прототипа:

- фон ночного города `#1a1428`
- тёмные переулки `#080510`
- камень/крыши `#2a223e`, `#3a2f55`
- магия волшебника `#8b5cf6`, `#a78bfa`
- золото башни/цели `#d4af37`, `#fbbf24`
- стража/опасность `#dc2626`, `#ef4444`
- священник `#fafafa`
- маг `#06b6d4`
- ингредиенты `#10b981`, `#6ee7b7`

---

## 1. Карта, земля и дороги

| Название | Размеры | Комментарии |
|---|---:|---|
| `city_ground_tile.png` | 256x256 | Базовая ночная земля/мостовая. Тайлим по всей карте. Без крупных деталей. |
| `city_road_straight_h.png` | 256x128 | Горизонтальная улица из каменной мостовой. |
| `city_road_straight_v.png` | 128x256 | Вертикальная улица. |
| `city_road_cross.png` | 256x256 | Перекрёсток. |
| `city_road_corner.png` | 256x256 | Угол дороги; остальные повороты можно получить flip/rotate. |
| `city_alley_tile.png` | 256x256 | Тёмный переулок/safe zone. Должен визуально отличаться от обычной дороги. |
| `city_alley_edge.png` | 256x64 | Мягкая граница переулка, чтобы safe zone читалась без UI-подписей. |
| `city_grid_debug_off.png` | 1x1 | Пустой прозрачный placeholder, если нужно отключать старую debug-сетку через ассет. |

Минимальный набор для первого внедрения: `city_ground_tile.png`,
`city_road_straight_h.png`, `city_road_straight_v.png`, `city_alley_tile.png`.

---

## 2. Здания и крупные объекты

| Название | Размеры | Комментарии |
|---|---:|---|
| `building_house_small_a.png` | 160x128 | Малый дом. Collider примерно 140x100. |
| `building_house_small_b.png` | 160x128 | Вариант малого дома. |
| `building_house_medium_a.png` | 240x180 | Средний дом. Collider примерно 220x140. |
| `building_house_medium_b.png` | 240x200 | Средний дом с другой крышей/формой. |
| `building_house_large_a.png` | 320x220 | Большой дом/усадьба. Collider примерно 280x170. |
| `building_market_stall.png` | 160x120 | Рыночный навес, может быть частичным препятствием. |
| `building_well.png` | 96x96 | Колодец, малое препятствие/декор. |
| `building_fountain_broken.png` | 160x160 | Разбитый фонтан для площади. |
| `tower_exterior.png` | 180x220 | Башня волшебника, точка старта/возврата. Collider круг/прямоугольник около 100 px. |
| `tower_return_ring.png` | 192x192 | Декоративный круг возврата. Можно оставить программным, но ассет даст стиль. |
| `cathedral.png` | 260x220 | Собор, база священников. Collider примерно 160x120. |
| `cathedral_influence_ring.png` | 960x960 | Очень тонкое полупрозрачное кольцо зоны влияния. Опционально; можно рисовать кодом. |

Для расширяемых уровней у каждого здания в level JSON должны быть: `asset`,
`x`, `y`, `collider`, `depth`, опционально `tags`.

---

## 3. Персонажи

Первый срез может быть без анимаций: один кадр на направление. Если делаем
анимацию ходьбы, схема имени расширяется: `_walk_0`, `_walk_1`, `_walk_2`.

### Волшебник

| Название | Размеры | Комментарии |
|---|---:|---|
| `wizard_down.png` | 48x64 | Вид сверху/3-4, плащ, читаемый силуэт. |
| `wizard_up.png` | 48x64 | Со спины. |
| `wizard_side.png` | 48x64 | Боковой кадр, зеркалится для left/right. |
| `wizard_cast_down.png` | 64x72 | Поза каста. |
| `wizard_cast_up.png` | 64x72 | Поза каста со спины. |
| `wizard_cast_side.png` | 64x72 | Боковая поза каста. |
| `wizard_invisible_overlay.png` | 64x72 | Полупрозрачный магический контур. Опционально. |

### Горожане

| Название | Размеры | Комментарии |
|---|---:|---|
| `npc_youngWoman_down.png` | 42x58 | Цель охоты, молодая горожанка. |
| `npc_youngWoman_up.png` | 42x58 | Со спины. |
| `npc_youngWoman_side.png` | 42x58 | Боковой кадр. |
| `npc_commonWoman_down.png` | 42x58 | Обычная горожанка. |
| `npc_commonWoman_up.png` | 42x58 | Со спины. |
| `npc_commonWoman_side.png` | 42x58 | Боковой кадр. |
| `npc_oldWoman_down.png` | 42x54 | Старуха, более сгорбленная. |
| `npc_oldWoman_up.png` | 42x54 | Со спины. |
| `npc_oldWoman_side.png` | 42x54 | Боковой кадр. |
| `npc_nobleWoman_down.png` | 46x62 | Дворянка, золото/богатая одежда. |
| `npc_nobleWoman_up.png` | 46x62 | Со спины. |
| `npc_nobleWoman_side.png` | 46x62 | Боковой кадр. |
| `npc_man_down.png` | 44x58 | Мужчина-свидетель. |
| `npc_man_up.png` | 44x58 | Со спины. |
| `npc_man_side.png` | 44x58 | Боковой кадр. |
| `npc_child_down.png` | 34x44 | Ребёнок-свидетель, быстрый и маленький. |
| `npc_child_up.png` | 34x44 | Со спины. |
| `npc_child_side.png` | 34x44 | Боковой кадр. |

### Враги

| Название | Размеры | Комментарии |
|---|---:|---|
| `enemy_guard_down.png` | 48x60 | Стражник, красные/стальные акценты. |
| `enemy_guard_up.png` | 48x60 | Со спины. |
| `enemy_guard_side.png` | 48x60 | Боковой кадр. |
| `enemy_priest_down.png` | 48x60 | Священник, светлая палитра, крест/символ. |
| `enemy_priest_up.png` | 48x60 | Со спины. |
| `enemy_priest_side.png` | 48x60 | Боковой кадр. |
| `enemy_mage_down.png` | 48x62 | Городской маг, голубые руны. |
| `enemy_mage_up.png` | 48x62 | Со спины. |
| `enemy_mage_side.png` | 48x62 | Боковой кадр. |

---

## 4. Ингредиенты в мире

Иконки в крафте могут быть 32x32, но предмет на карте должен читаться издалека,
поэтому мирные pickup-ассеты делаем 48x48 с glow.

| Название | Размеры | Комментарии |
|---|---:|---|
| `pickup_salt.png` | 48x48 | Соль, белый мешочек/горка, зелёная магическая подсветка. |
| `pickup_moonstone.png` | 48x48 | Лунный камень, лилово-голубой кристалл. |
| `pickup_willow.png` | 48x48 | Ветка вербы. |
| `pickup_batBlood.png` | 48x48 | Колба с тёмной кровью. |
| `pickup_blackCandle.png` | 48x48 | Чёрная свеча. |
| `pickup_mercury.png` | 48x48 | Колба с серебристой ртутью. |
| `pickup_glow.png` | 64x64 | Общий glow под ингредиент. Можно tint-ить кодом. |

---

## 5. Эффекты и UI-маркеры города

| Название | Размеры | Комментарии |
|---|---:|---|
| `fx_capture_ring.png` | 96x96 | Кольцо вокруг цели во время 5-секундного каста. |
| `fx_capture_progress_bg.png` | 64x8 | Подложка прогресс-бара каста. |
| `fx_capture_progress_fill.png` | 64x8 | Заполнение прогресс-бара каста. |
| `fx_spell_burst_gold.png` | 96x96 | Вспышка успешного каста/заклинания. |
| `fx_spell_interrupt_red.png` | 96x96 | Красная вспышка прерывания. |
| `fx_invisibility.png` | 96x96 | Эффект включения невидимости. |
| `fx_forget_flash.png` | 96x96 | Вспышка заклинания «Забыть». |
| `fx_phantom_spawn.png` | 96x96 | Появление фантома. |
| `decoy_phantom_down.png` | 48x64 | Фантом-двойник. Можно использовать wizard с tint/alpha, но отдельный ассет лучше. |
| `decoy_phantom_up.png` | 48x64 | Со спины. |
| `decoy_phantom_side.png` | 48x64 | Боковой кадр. |
| `marker_suspicion.png` | 32x32 | Значок над NPC, который заметил странность. |
| `marker_alarm.png` | 32x32 | Значок тревоги над свидетелем/стражей. |
| `marker_bag_full.png` | 32x32 | Малый значок полного мешка. |
| `marker_return_arrow.png` | 48x48 | Указатель на башню/возврат. |

---

## 6. Декор города

| Название | Размеры | Комментарии |
|---|---:|---|
| `decor_lamp_post.png` | 48x96 | Фонарь. Даёт визуальные островки света, не обязательно настоящий light. |
| `decor_crates.png` | 96x64 | Ящики у домов/рынка. |
| `decor_barrels.png` | 80x64 | Бочки. |
| `decor_cart.png` | 128x80 | Телега. |
| `decor_tree_dead.png` | 96x128 | Сухое дерево. |
| `decor_bush_dark.png` | 80x64 | Тёмный куст/заросли. |
| `decor_grave.png` | 48x64 | Могильный камень у собора. |
| `decor_statue.png` | 96x128 | Статуя на площади. |
| `decor_wall_short.png` | 160x64 | Низкая каменная стена. |
| `decor_blood_mark.png` | 64x64 | Очень сдержанный тёмный след/пятно, опционально. |

---

## 7. Структура папок в репо

```
prototype/assets/city/
  terrain/
    city_ground_tile.png
    city_road_straight_h.png
    city_road_straight_v.png
    city_road_cross.png
    city_road_corner.png
    city_alley_tile.png
    city_alley_edge.png
  buildings/
    building_house_small_a.png
    building_house_medium_a.png
    tower_exterior.png
    cathedral.png
  characters/
    wizard_down.png
    npc_youngWoman_down.png
    enemy_guard_down.png
    ...
  pickups/
    pickup_salt.png
    pickup_moonstone.png
    ...
  effects/
    fx_capture_ring.png
    fx_spell_burst_gold.png
    marker_alarm.png
    ...
  decor/
    decor_lamp_post.png
    decor_crates.png
    ...
```

---

## 8. Минимальный набор для играбельного графического среза

Если идти самым быстрым путём, сначала нужны:

1. `city_ground_tile.png`
2. `city_alley_tile.png`
3. `building_house_small_a.png`
4. `building_house_medium_a.png`
5. `tower_exterior.png`
6. `cathedral.png`
7. `wizard_down/up/side.png`
8. `npc_youngWoman_down/up/side.png`
9. `npc_commonWoman_down/up/side.png`
10. `npc_man_down/up/side.png`
11. `enemy_guard_down/up/side.png`
12. `enemy_priest_down/up/side.png`
13. `enemy_mage_down/up/side.png`
14. 6 `pickup_*.png`
15. `fx_capture_ring.png`
16. `marker_alarm.png`

Этого хватит, чтобы заменить отладочные круги/квадраты на читаемую графику и
проверить, как город ощущается в реальном визуальном стиле.

---

## 9. Что нужно решить перед финальной генерацией

- Будут ли персонажи статичными или с 3-кадровой walk-анимацией.
- Нужен ли тайловый редактор/Tiled или пока достаточно JSON-уровней.
- Должны ли здания быть строго top-down или слегка 3/4, как в ранних GTA.
- Делаем ли свет фонарей настоящими эффектами или только нарисованными пятнами.
- Сохраняем ли текущую палитру лаборатории для города или вводим отдельную
  городскую палитру с большим количеством холодных каменных оттенков.
