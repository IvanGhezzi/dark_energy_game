const WORLD = { width: 3840, height: 2160 };
const ASSET_ROOT = '../Town/craftpix-435261-autumn-medieval-city-2d-tileset/PNG';
const PAVING_URL = 'assets/city/terrain/cobblestone.webp';
const STORAGE_KEY = 'darkenergy-map-editor-draft-v2';
const LEGACY_STORAGE_KEY = 'darkenergy-map-editor-draft';

const range = (count) => Array.from({ length: count }, (_, index) => index + 1);
const makeAsset = (id, label, path, category, group, layer) => ({
  id,
  label,
  url: path.startsWith('../') ? path : `${ASSET_ROOT}/${path}`,
  category,
  group,
  layer,
});

const buildingGroups = [{
  label: 'Готовые здания',
  assets: range(18).map((building) => makeAsset(
    `building-${building}-1`,
    `Здание ${building}`,
    `buildings/building_${building}/building_1.png`,
    'buildings',
    'Готовые здания',
    3,
  )),
}, {
  label: 'Особые здания',
  assets: [
    makeAsset(
      'cathedral',
      'Собор',
      '../Town/generated_buildings/cathedral.png',
      'buildings',
      'Особые здания',
      3,
    ),
    makeAsset(
      'wizard-tower-v3',
      'Башня волшебника',
      '../Town/generated_buildings/wizard_tower_v3.png',
      'buildings',
      'Особые здания',
      3,
    ),
  ],
}];

const decorFiles = [
  ...range(17).map((n) => [`decor_${n}.png`, `Декор ${n}`, 'Предметы']),
  ...range(7).map((n) => [`greenery_${n}.png`, `Растительность ${n}`, 'Растительность']),
  ...range(7).map((n) => [`stones_${n}.png`, `Камни ${n}`, 'Камни']),
  ...range(2).map((n) => [`tree_${n}.png`, `Дерево ${n}`, 'Деревья']),
];
const decorGroups = ['Предметы', 'Растительность', 'Деревья', 'Камни'].map((group) => ({
  label: group,
  assets: decorFiles.filter(([, , name]) => name === group).map(([file, label]) => makeAsset(
    `decor-${file.replace('.png', '').replace('_', '-')}`,
    label,
    `decor/${file}`,
    'decor',
    group,
    4,
  )),
}));

const roadGroups = [
  {
    label: 'Тайлы 64 × 64',
    assets: range(13).map((n) => makeAsset(`road-${n}`, `Дорога ${n}`, `road/road_${n}.png`, 'roads', 'Тайлы 64 × 64', 2)),
  },
];
const landGroups = [{
  label: 'Земля',
  assets: range(26).map((n) => makeAsset(`land-${n}`, `Земля ${n}`, `land/land_${n}.png`, 'land', 'Земля', 1)),
}];

const catalog = [
  { id: 'buildings', label: 'Здания', groups: buildingGroups },
  { id: 'decor', label: 'Декор', groups: decorGroups },
  { id: 'roads', label: 'Дороги', groups: roadGroups },
  { id: 'land', label: 'Земля', groups: landGroups },
];
const assets = catalog.flatMap((category) => category.groups.flatMap((group) => group.assets));
const assetById = new Map(assets.map((asset) => [asset.id, asset]));

const els = {
  library: document.querySelector('#asset-library'),
  assetCount: document.querySelector('#asset-count'),
  search: document.querySelector('#asset-search'),
  stage: document.querySelector('#stage'),
  stageWrap: document.querySelector('#stage-wrap'),
  viewport: document.querySelector('#viewport'),
  zoom: document.querySelector('#zoom'),
  zoomLabel: document.querySelector('#zoom-label'),
  selectedName: document.querySelector('#selected-name'),
  selectedPreview: document.querySelector('#selected-preview'),
  emptySelection: document.querySelector('#empty-selection'),
  fields: document.querySelector('#selection-fields'),
  id: document.querySelector('#field-id'),
  x: document.querySelector('#field-x'),
  y: document.querySelector('#field-y'),
  scale: document.querySelector('#field-scale'),
  angle: document.querySelector('#field-angle'),
  duplicate: document.querySelector('#duplicate-object'),
  remove: document.querySelector('#delete-object'),
  sendBackward: document.querySelector('#send-backward'),
  bringForward: document.querySelector('#bring-forward'),
  collisionEditor: document.querySelector('#collision-editor'),
  collisionCount: document.querySelector('#collision-count'),
  collisionToggle: document.querySelector('#toggle-collision-edit'),
  collisionAdd: document.querySelector('#add-collision'),
  collisionRemove: document.querySelector('#remove-collision'),
  depthAnchor: document.querySelector('#depth-anchor'),
  depthAnchorLabel: document.querySelector('#depth-anchor-label'),
  status: document.querySelector('#status'),
  referenceFile: document.querySelector('#reference-file'),
  referenceOpacity: document.querySelector('#reference-opacity'),
  referenceOpacityLabel: document.querySelector('#reference-opacity-label'),
  referenceFit: document.querySelector('#reference-fit'),
  referenceToggle: document.querySelector('#toggle-reference'),
  referenceClear: document.querySelector('#clear-reference'),
  pavingScale: document.querySelector('#paving-scale'),
  pavingScaleLabel: document.querySelector('#paving-scale-label'),
  zoneTool: document.querySelector('#zone-tool'),
  zoneDrawType: document.querySelector('#zone-draw-type'),
  zoneCancel: document.querySelector('#cancel-zone'),
  zoneToggle: document.querySelector('#toggle-zones'),
  zoneFields: document.querySelector('#zone-selection-fields'),
  zoneId: document.querySelector('#zone-id'),
  zoneLabel: document.querySelector('#zone-label'),
  zoneType: document.querySelector('#zone-type'),
  zoneColor: document.querySelector('#zone-color'),
  zoneSwatch: document.querySelector('#zone-swatch'),
  zoneRemove: document.querySelector('#delete-zone'),
};

let objects = [];
let zones = [];
let selectedId = null;
let zoom = .3;
let interaction = null;
let zoneDraft = null;
let zonesVisible = true;
let collisionEditing = false;
let selectedCollisionIndex = -1;
let serial = 1;
let saveTimer = null;
const imageSizes = new Map();
const reference = { url: null, opacity: .38, visible: true, preserveAspect: false };
const paving = { asset: 'cobblestone', scale: 1 };

function uid(prefix) {
  serial += 1;
  return `${prefix}_${Date.now().toString(36)}_${serial}`;
}

function assetName(asset) {
  return `${asset.label} ${asset.group} ${asset.category} ${asset.id}`.toLocaleLowerCase('ru');
}

function renderLibrary(query = '') {
  const normalized = query.trim().toLocaleLowerCase('ru');
  els.library.replaceChildren();
  let visibleCount = 0;

  for (const category of catalog) {
    const matchingGroups = category.groups.map((group) => ({
      ...group,
      assets: group.assets.filter((asset) => !normalized || assetName(asset).includes(normalized)),
    })).filter((group) => group.assets.length);
    const categoryCount = matchingGroups.reduce((sum, group) => sum + group.assets.length, 0);
    if (!categoryCount) continue;
    visibleCount += categoryCount;

    const details = document.createElement('details');
    details.className = 'asset-group';
    details.open = normalized.length > 0 || category.id === 'buildings';
    const summary = document.createElement('summary');
    summary.innerHTML = `<span>${category.label}</span><small>${categoryCount}</small>`;
    details.append(summary);

    for (const group of matchingGroups) {
      const title = document.createElement('div');
      title.className = 'asset-subtitle';
      title.textContent = `${group.label} · ${group.assets.length}`;
      details.append(title);
      const grid = document.createElement('div');
      grid.className = 'asset-grid';
      for (const asset of group.assets) {
        const button = document.createElement('button');
        button.className = 'asset-card';
        button.dataset.asset = asset.id;
        button.draggable = true;
        button.title = asset.label;
        button.innerHTML = `<img src="${asset.url}" alt="" loading="lazy"><span>${asset.label.replace(' · часть ', ' · ')}</span>`;
        const preview = button.querySelector('img');
        const rememberSize = () => {
          if (preview.naturalWidth) {
            imageSizes.set(asset.id, { w: preview.naturalWidth, h: preview.naturalHeight });
          }
        };
        preview.addEventListener('load', rememberSize, { once: true });
        if (preview.complete) rememberSize();
        grid.append(button);
      }
      details.append(grid);
    }
    els.library.append(details);
  }

  if (!visibleCount) {
    const empty = document.createElement('div');
    empty.className = 'no-assets';
    empty.textContent = 'Ничего не найдено';
    els.library.append(empty);
  }
  els.assetCount.textContent = normalized ? `${visibleCount} из ${assets.length}` : `${assets.length} шт.`;
}

function renderPaving() {
  els.stage.style.backgroundImage = `url("${PAVING_URL}")`;
  els.stage.style.backgroundSize = `${Math.round(512 * paving.scale)}px ${Math.round(512 * paving.scale)}px`;
  els.pavingScale.value = String(Math.round(paving.scale * 100));
  els.pavingScaleLabel.textContent = `${Math.round(paving.scale * 100)}%`;
}

function getSize(assetId) {
  return imageSizes.get(assetId) || { w: 128, h: 128 };
}

function loadObjectSize(item) {
  const asset = assetById.get(item.asset);
  if (!asset) return;
  const remembered = imageSizes.get(asset.id);
  if (remembered) {
    item.nativeW = remembered.w;
    item.nativeH = remembered.h;
    return;
  }
  const image = new Image();
  image.onload = () => {
    imageSizes.set(asset.id, { w: image.naturalWidth, h: image.naturalHeight });
    item.nativeW = image.naturalWidth;
    item.nativeH = image.naturalHeight;
    clampItem(item);
    render();
  };
  image.src = asset.url;
}

function cleanObject(source) {
  const asset = assetById.get(source.asset);
  if (!asset) return null;
  const size = getSize(asset.id);
  const item = {
    id: source.id || uid(asset.id),
    asset: asset.id,
    x: Number(source.x) || 0,
    y: Number(source.y) || 0,
    scale: Math.max(.1, Math.min(5, Number(source.scale) || 1)),
    angle: Number(source.angle) || 0,
    flipX: !!source.flipX,
    flipY: !!source.flipY,
    nativeW: Number(source.nativeW) || size.w,
    nativeH: Number(source.nativeH) || size.h,
  };
  if (asset.category === 'buildings') {
    item.depthAnchorY = Math.max(0, Math.min(1,
      Number.isFinite(Number(source.depthAnchorY)) ? Number(source.depthAnchorY) : .85));
    if (Array.isArray(source.collision)) {
      item.collision = source.collision.map(cleanCollisionRect).filter(Boolean);
    }
  }
  return item;
}

function cleanCollisionRect(source) {
  if (!source) return null;
  const x = Math.max(0, Math.min(1, Number(source.x) || 0));
  const y = Math.max(0, Math.min(1, Number(source.y) || 0));
  const w = Math.max(.01, Math.min(1 - x, Number(source.w) || 0));
  const h = Math.max(.01, Math.min(1 - y, Number(source.h) || 0));
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

function isBuilding(item) {
  return item && item.kind !== 'zone' && assetById.get(item.asset)?.category === 'buildings';
}

function ensureCollision(item) {
  if (!isBuilding(item)) return;
  if (!Array.isArray(item.collision)) {
    item.collision = [{ x: .15, y: .72, w: .7, h: .2 }];
  }
}

function cleanZone(source) {
  if (!source || !Array.isArray(source.points) || source.points.length < 3) return null;
  return {
    kind: 'zone',
    id: source.id || uid('zone'),
    label: String(source.label || 'Особая зона'),
    type: String(source.type || 'noble'),
    color: /^#[0-9a-f]{6}$/i.test(source.color)
      ? source.color
      : (source.type === 'alley' ? '#64748b' : '#a855f7'),
    points: source.points.map((point) => ({
      x: Math.max(0, Math.min(WORLD.width, Number(point.x) || 0)),
      y: Math.max(0, Math.min(WORLD.height, Number(point.y) || 0)),
    })),
  };
}

function geometry(item) {
  const baseW = item.nativeW * item.scale;
  const baseH = item.nativeH * item.scale;
  const radians = (item.angle || 0) * Math.PI / 180;
  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  return {
    w: baseW * cos + baseH * sin,
    h: baseW * sin + baseH * cos,
    baseW,
    baseH,
  };
}

function clampItem(item) {
  const g = geometry(item);
  item.x = Math.round(Math.max(0, Math.min(WORLD.width - g.w, item.x)));
  item.y = Math.round(Math.max(0, Math.min(WORLD.height - g.h, item.y)));
}

function selected() {
  return objects.find((item) => item.id === selectedId)
    || zones.find((zone) => zone.id === selectedId)
    || null;
}

function zoneCenter(zone) {
  const total = zone.points.reduce((sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }), { x: 0, y: 0 });
  return { x: total.x / zone.points.length, y: total.y / zone.points.length };
}

function renderZones() {
  if (!zonesVisible && !zoneDraft) return;
  const layer = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  layer.classList.add('zone-layer');
  if (zoneDraft) layer.classList.add('drawing');
  layer.setAttribute('viewBox', `0 0 ${WORLD.width} ${WORLD.height}`);
  const defs = document.createElementNS('http://www.w3.org/2000/svg', 'defs');
  layer.append(defs);

  if (zonesVisible) {
    for (const zone of zones) {
      const isAlley = zone.type === 'alley';
      const polygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
      polygon.classList.add('zone-shape');
      if (isAlley) polygon.classList.add('alley-zone');
      if (zone.id === selectedId) polygon.classList.add('selected');
      polygon.dataset.zoneId = zone.id;
      polygon.setAttribute('points', zone.points.map((point) => `${point.x},${point.y}`).join(' '));
      polygon.setAttribute('fill', zone.color);
      polygon.setAttribute('fill-opacity', '.22');
      polygon.setAttribute('stroke', zone.color);
      polygon.setAttribute('stroke-width', '7');
      layer.append(polygon);

      if (isAlley) {
        const safeId = zone.id.replace(/[^a-z0-9_-]/gi, '-');
        const pointsValue = zone.points.map((point) => `${point.x},${point.y}`).join(' ');
        const blurId = `fog-blur-${safeId}`;
        const maskId = `fog-mask-${safeId}`;
        const patternIds = [`fog-pattern-a-${safeId}`, `fog-pattern-b-${safeId}`];

        const blur = document.createElementNS('http://www.w3.org/2000/svg', 'filter');
        blur.id = blurId;
        blur.setAttribute('x', '-30%');
        blur.setAttribute('y', '-30%');
        blur.setAttribute('width', '160%');
        blur.setAttribute('height', '160%');
        const gaussian = document.createElementNS('http://www.w3.org/2000/svg', 'feGaussianBlur');
        gaussian.setAttribute('stdDeviation', '100');
        blur.append(gaussian);
        defs.append(blur);

        const mask = document.createElementNS('http://www.w3.org/2000/svg', 'mask');
        mask.id = maskId;
        mask.setAttribute('maskUnits', 'userSpaceOnUse');
        mask.setAttribute('x', '0');
        mask.setAttribute('y', '0');
        mask.setAttribute('width', String(WORLD.width));
        mask.setAttribute('height', String(WORLD.height));
        const softPolygon = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
        softPolygon.setAttribute('points', pointsValue);
        softPolygon.setAttribute('fill', '#fff');
        softPolygon.setAttribute('filter', `url(#${blurId})`);
        mask.append(softPolygon);
        defs.append(mask);

        [
          { id: patternIds[0], size: 1024, x: 0, y: 0, endX: 1024, endY: 1024, duration: '260s' },
          { id: patternIds[1], size: 1280, x: 397, y: 263, endX: -883, endY: 1543, duration: '340s' },
        ].forEach((definition) => {
          const pattern = document.createElementNS('http://www.w3.org/2000/svg', 'pattern');
          pattern.id = definition.id;
          pattern.setAttribute('patternUnits', 'userSpaceOnUse');
          pattern.setAttribute('width', String(definition.size));
          pattern.setAttribute('height', String(definition.size));
          pattern.setAttribute('x', String(definition.x));
          pattern.setAttribute('y', String(definition.y));
          const image = document.createElementNS('http://www.w3.org/2000/svg', 'image');
          image.setAttribute('href', 'assets/city/terrain/alley_fog_perlin.webp');
          image.setAttribute('width', String(definition.size));
          image.setAttribute('height', String(definition.size));
          image.setAttribute('preserveAspectRatio', 'none');
          const animateX = document.createElementNS('http://www.w3.org/2000/svg', 'animate');
          animateX.setAttribute('attributeName', 'x');
          animateX.setAttribute('from', String(definition.x));
          animateX.setAttribute('to', String(definition.endX));
          animateX.setAttribute('dur', definition.duration);
          animateX.setAttribute('repeatCount', 'indefinite');
          const animateY = document.createElementNS('http://www.w3.org/2000/svg', 'animate');
          animateY.setAttribute('attributeName', 'y');
          animateY.setAttribute('from', String(definition.y));
          animateY.setAttribute('to', String(definition.endY));
          animateY.setAttribute('dur', definition.duration);
          animateY.setAttribute('repeatCount', 'indefinite');
          pattern.append(image, animateX, animateY);
          defs.append(pattern);
        });

        patternIds.forEach((patternId, index) => {
          const fog = polygon.cloneNode(false);
          fog.removeAttribute('data-zone-id');
          fog.classList.remove('zone-shape', 'alley-zone', 'selected');
          fog.classList.add('zone-fog', index === 0 ? 'fog-layer-a' : 'fog-layer-b');
          fog.removeAttribute('stroke');
          fog.removeAttribute('fill-opacity');
          fog.setAttribute('fill', `url(#${patternId})`);
          fog.setAttribute('mask', `url(#${maskId})`);
          layer.append(fog);
        });
      }

      const center = zoneCenter(zone);
      const label = document.createElementNS('http://www.w3.org/2000/svg', 'text');
      label.classList.add('zone-label');
      label.setAttribute('x', center.x);
      label.setAttribute('y', center.y);
      label.style.fontSize = `${Math.max(34, 16 / zoom)}px`;
      label.textContent = zone.label || zone.type;
      layer.append(label);

      if (zone.id === selectedId) {
        zone.points.forEach((point, index) => {
          const handle = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
          handle.classList.add('zone-point');
          handle.dataset.zoneId = zone.id;
          handle.dataset.zonePoint = String(index);
          handle.setAttribute('cx', point.x);
          handle.setAttribute('cy', point.y);
          handle.setAttribute('r', String(Math.max(15, 9 / zoom)));
          layer.append(handle);
        });
      }
    }
  }

  if (zoneDraft?.points.length) {
    const draft = document.createElementNS('http://www.w3.org/2000/svg', zoneDraft.points.length > 2 ? 'polygon' : 'polyline');
    draft.classList.add('zone-draft');
    if (zoneDraft.type === 'alley') draft.classList.add('alley-draft');
    draft.setAttribute('points', zoneDraft.points.map((point) => `${point.x},${point.y}`).join(' '));
    layer.append(draft);
    zoneDraft.points.forEach((point) => {
      const marker = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      marker.classList.add('zone-draft');
      marker.setAttribute('cx', point.x);
      marker.setAttribute('cy', point.y);
      marker.setAttribute('r', String(Math.max(13, 8 / zoom)));
      layer.append(marker);
    });
  }
  els.stage.append(layer);
}

function render() {
  els.stage.replaceChildren();
  els.stage.classList.toggle('zone-drawing', !!zoneDraft);
  if (reference.url) {
    const overlay = document.createElement('img');
    overlay.className = 'reference-overlay';
    overlay.src = reference.url;
    overlay.alt = '';
    overlay.draggable = false;
    overlay.style.opacity = String(reference.opacity);
    overlay.style.visibility = reference.visible ? 'visible' : 'hidden';
    overlay.style.objectFit = reference.preserveAspect ? 'contain' : 'fill';
    els.stage.append(overlay);
  }

  objects.forEach((item, order) => {
    const asset = assetById.get(item.asset);
    if (!asset) return;
    const g = geometry(item);
    const node = document.createElement('div');
    node.className = 'map-object';
    if (item.id === selectedId) node.classList.add('selected');
    node.dataset.id = item.id;
    node.style.left = `${item.x}px`;
    node.style.top = `${item.y}px`;
    node.style.width = `${g.w}px`;
    node.style.height = `${g.h}px`;
    node.style.zIndex = String(order + 2);

    const image = document.createElement('img');
    image.src = asset.url;
    image.alt = asset.label;
    image.draggable = false;
    image.style.width = `${g.baseW}px`;
    image.style.height = `${g.baseH}px`;
    image.style.transform = `translate(-50%, -50%) rotate(${item.angle}deg) scale(${item.flipX ? -1 : 1}, ${item.flipY ? -1 : 1})`;
    node.append(image);

    if (item.id === selectedId && collisionEditing && isBuilding(item)) {
      renderCollisionOverlay(node, item, g);
    }

    const label = document.createElement('span');
    label.className = 'object-label';
    label.textContent = item.id;
    node.append(label);
    const handle = document.createElement('span');
    handle.className = 'resize-handle';
    node.append(handle);
    els.stage.append(node);
  });
  renderZones();
  renderInspector();
}

function renderCollisionOverlay(node, item, g) {
  ensureCollision(item);
  const overlay = document.createElement('div');
  overlay.className = 'collision-overlay';
  overlay.style.width = `${g.baseW}px`;
  overlay.style.height = `${g.baseH}px`;
  overlay.style.transform = `translate(-50%, -50%) rotate(${item.angle}deg) scale(${item.flipX ? -1 : 1}, ${item.flipY ? -1 : 1})`;

  item.collision.forEach((rect, index) => {
    const region = document.createElement('div');
    region.className = 'collision-rect';
    if (index === selectedCollisionIndex) region.classList.add('active');
    region.dataset.collisionIndex = String(index);
    region.style.left = `${rect.x * 100}%`;
    region.style.top = `${rect.y * 100}%`;
    region.style.width = `${rect.w * 100}%`;
    region.style.height = `${rect.h * 100}%`;
    const resize = document.createElement('span');
    resize.className = 'collision-resize';
    region.append(resize);
    overlay.append(region);
  });

  const anchor = document.createElement('div');
  anchor.className = 'depth-anchor-line';
  anchor.dataset.depthAnchor = 'true';
  anchor.style.top = `${item.depthAnchorY * 100}%`;
  overlay.append(anchor);
  node.append(overlay);
}

function renderInspector() {
  const item = selected();
  els.emptySelection.hidden = !!item;
  const zone = item?.kind === 'zone';
  els.fields.hidden = !item || zone;
  els.zoneFields.hidden = !zone;
  els.collisionEditor.hidden = !isBuilding(item);
  if (!item) {
    els.selectedName.textContent = 'Ничего не выбрано';
    return;
  }
  if (zone) {
    els.selectedName.textContent = item.label;
    els.zoneId.value = item.id;
    els.zoneLabel.value = item.label;
    els.zoneType.value = item.type;
    els.zoneColor.value = item.color;
    els.zoneSwatch.textContent = item.label;
    els.zoneSwatch.style.background = `${item.color}55`;
    els.zoneSwatch.style.borderColor = item.color;
    return;
  }
  const asset = assetById.get(item.asset);
  els.selectedName.textContent = asset.label;
  els.selectedPreview.src = asset.url;
  els.id.value = item.id;
  els.x.value = Math.round(item.x);
  els.y.value = Math.round(item.y);
  els.scale.value = item.scale.toFixed(2);
  els.angle.value = String(Math.round(item.angle));
  const objectIndex = objects.indexOf(item);
  els.sendBackward.disabled = objectIndex <= 0;
  els.bringForward.disabled = objectIndex < 0 || objectIndex >= objects.length - 1;
  if (isBuilding(item)) {
    const collisionCount = Array.isArray(item.collision) ? item.collision.length : 0;
    els.collisionCount.textContent = `${collisionCount} обл.`;
    els.collisionToggle.classList.toggle('active', collisionEditing);
    els.collisionToggle.textContent = collisionEditing ? '✓ Редактирование включено' : 'Редактировать на карте';
    els.collisionRemove.disabled = selectedCollisionIndex < 0 || selectedCollisionIndex >= collisionCount;
    els.depthAnchor.value = String(Math.round(item.depthAnchorY * 100));
    els.depthAnchorLabel.textContent = `${Math.round(item.depthAnchorY * 100)}%`;
  }
}

function exportData() {
  return {
    format: 'darkenergy-map-layout-v2',
    world: { ...WORLD },
    paving: { asset: paving.asset, scale: Number(paving.scale.toFixed(2)) },
    zones: zones.map((zone) => ({
      id: zone.id,
      label: zone.label,
      type: zone.type,
      color: zone.color,
      points: zone.points.map((point) => ({ x: Math.round(point.x), y: Math.round(point.y) })),
    })),
    objects: objects.map((item) => ({
      id: item.id,
      asset: item.asset,
      x: Math.round(item.x),
      y: Math.round(item.y),
      scale: Number(item.scale.toFixed(3)),
      angle: Math.round(item.angle),
      ...(item.flipX ? { flipX: true } : {}),
      ...(item.flipY ? { flipY: true } : {}),
      ...(isBuilding(item) && Array.isArray(item.collision) ? {
        collision: item.collision.map((rect) => ({
          x: Number(rect.x.toFixed(4)),
          y: Number(rect.y.toFixed(4)),
          w: Number(rect.w.toFixed(4)),
          h: Number(rect.h.toFixed(4)),
        })),
      } : {}),
      ...(isBuilding(item) ? { depthAnchorY: Number(item.depthAnchorY.toFixed(4)) } : {}),
    })),
  };
}

function markChanged(message = 'Изменения сохранены') {
  els.status.textContent = message;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(exportData()));
    els.status.textContent = 'Черновик сохранён';
  }, 250);
}

function addAsset(assetId, point = null) {
  const asset = assetById.get(assetId);
  if (!asset) return;
  const size = getSize(assetId);
  const centerX = point?.x ?? (els.viewport.scrollLeft + els.viewport.clientWidth / 2) / zoom;
  const centerY = point?.y ?? (els.viewport.scrollTop + els.viewport.clientHeight / 2) / zoom;
  const initialScale = Math.min(1, 420 / Math.max(size.w, size.h));
  const item = cleanObject({
    id: uid(asset.id),
    asset: asset.id,
    x: centerX - size.w * initialScale / 2,
    y: centerY - size.h * initialScale / 2,
    scale: initialScale,
    nativeW: size.w,
    nativeH: size.h,
  });
  clampItem(item);
  const newLayer = asset.layer;
  let insertAt = objects.length;
  for (let index = objects.length - 1; index >= 0; index -= 1) {
    if ((assetById.get(objects[index].asset)?.layer || 0) <= newLayer) {
      insertAt = index + 1;
      break;
    }
    insertAt = index;
  }
  objects.splice(insertAt, 0, item);
  loadObjectSize(item);
  selectedId = item.id;
  render();
  markChanged(`${asset.label} добавлен`);
}

function worldPoint(event) {
  const rect = els.stage.getBoundingClientRect();
  return { x: (event.clientX - rect.left) / zoom, y: (event.clientY - rect.top) / zoom };
}

function itemLocalPoint(item, point) {
  const g = geometry(item);
  const centerX = item.x + g.w / 2;
  const centerY = item.y + g.h / 2;
  const radians = -(item.angle || 0) * Math.PI / 180;
  const dx = point.x - centerX;
  const dy = point.y - centerY;
  let x = (dx * Math.cos(radians) - dy * Math.sin(radians)) / g.baseW + .5;
  let y = (dx * Math.sin(radians) + dy * Math.cos(radians)) / g.baseH + .5;
  if (item.flipX) x = 1 - x;
  if (item.flipY) y = 1 - y;
  return { x, y };
}

function clampPoint(point) {
  return {
    x: Math.round(Math.max(0, Math.min(WORLD.width, point.x))),
    y: Math.round(Math.max(0, Math.min(WORLD.height, point.y))),
  };
}

function refreshZoneTools() {
  const drawing = !!zoneDraft;
  const drawingAlley = zoneDraft?.type === 'alley';
  els.zoneTool.classList.toggle('active', drawing);
  els.zoneTool.textContent = drawing
    ? `✓ Завершить ${drawingAlley ? 'подворотню' : 'зону'} (${zoneDraft.points.length})`
    : '＋ Нарисовать зону';
  els.zoneCancel.hidden = !drawing;
  els.zoneDrawType.disabled = drawing;
  els.zoneToggle.textContent = zonesVisible ? 'Скрыть зоны' : 'Показать зоны';
}

function startZone() {
  zoneDraft = { points: [], type: els.zoneDrawType.value || 'generic' };
  selectedId = null;
  collisionEditing = false;
  selectedCollisionIndex = -1;
  zonesVisible = true;
  refreshZoneTools();
  render();
  els.status.textContent = zoneDraft.type === 'alley'
    ? 'Ставь точки границы подворотни. Объекты временно недоступны для выбора'
    : 'Ставь точки границы на карте. Объекты временно недоступны для выбора';
}

function finishZone() {
  if (!zoneDraft || zoneDraft.points.length < 3) {
    els.status.textContent = 'Для зоны нужно поставить минимум 3 точки';
    return;
  }
  const type = zoneDraft.type || 'generic';
  const isAlley = type === 'alley';
  const zone = cleanZone({
    id: uid('zone'),
    label: isAlley ? `Подворотня ${zones.filter((item) => item.type === 'alley').length + 1}` : `Особая зона ${zones.length + 1}`,
    type,
    color: isAlley ? '#64748b' : '#a855f7',
    points: zoneDraft.points,
  });
  zones.push(zone);
  zoneDraft = null;
  selectedId = zone.id;
  refreshZoneTools();
  render();
  markChanged(isAlley ? 'Туманная подворотня создана' : 'Особая зона создана');
}

function cancelZone() {
  zoneDraft = null;
  refreshZoneTools();
  render();
  els.status.textContent = 'Рисование зоны отменено';
}

els.library.addEventListener('click', (event) => {
  const card = event.target.closest('[data-asset]');
  if (card) addAsset(card.dataset.asset);
});
els.library.addEventListener('dragstart', (event) => {
  const card = event.target.closest('[data-asset]');
  if (!card) return;
  event.dataTransfer.setData('text/plain', card.dataset.asset);
  event.dataTransfer.effectAllowed = 'copy';
});
els.search.addEventListener('input', () => renderLibrary(els.search.value));
els.stage.addEventListener('dragover', (event) => {
  event.preventDefault();
  event.dataTransfer.dropEffect = 'copy';
});
els.stage.addEventListener('drop', (event) => {
  event.preventDefault();
  if (zoneDraft) {
    els.status.textContent = 'Сначала заверши или отмени рисование зоны';
    return;
  }
  addAsset(event.dataTransfer.getData('text/plain'), worldPoint(event));
});

els.stage.addEventListener('pointerdown', (event) => {
  if (zoneDraft) {
    if (event.button !== 0) return;
    event.preventDefault();
    zoneDraft.points.push(clampPoint(worldPoint(event)));
    refreshZoneTools();
    render();
    els.status.textContent = `Точек: ${zoneDraft.points.length}. Поставь ещё или заверши зону`;
    return;
  }

  const zoneNode = event.target.closest('[data-zone-id]');
  if (zoneNode) {
    event.preventDefault();
    selectedId = zoneNode.dataset.zoneId;
    collisionEditing = false;
    selectedCollisionIndex = -1;
    const zone = selected();
    const p = worldPoint(event);
    interaction = {
      pointerId: event.pointerId,
      mode: zoneNode.dataset.zonePoint === undefined ? 'zone-move' : 'zone-point',
      pointIndex: Number(zoneNode.dataset.zonePoint),
      startPoint: p,
      startPoints: structuredClone(zone.points),
    };
    els.stage.setPointerCapture(event.pointerId);
    render();
    return;
  }

  const node = event.target.closest('.map-object');
  if (!node) {
    selectedId = null;
    collisionEditing = false;
    selectedCollisionIndex = -1;
    render();
    return;
  }
  event.preventDefault();
  if (selectedId !== node.dataset.id) {
    collisionEditing = false;
    selectedCollisionIndex = -1;
  }
  selectedId = node.dataset.id;
  const item = selected();
  const p = worldPoint(event);
  const collisionNode = event.target.closest('[data-collision-index]');
  const depthAnchor = event.target.closest('[data-depth-anchor]');
  if (collisionEditing && isBuilding(item) && (collisionNode || depthAnchor)) {
    const local = itemLocalPoint(item, p);
    if (depthAnchor) {
      interaction = {
        pointerId: event.pointerId,
        mode: 'depth-anchor',
        startPoint: p,
      };
    } else {
      selectedCollisionIndex = Number(collisionNode.dataset.collisionIndex);
      const rect = item.collision[selectedCollisionIndex];
      interaction = {
        pointerId: event.pointerId,
        mode: event.target.closest('.collision-resize') ? 'collision-resize' : 'collision-move',
        startPoint: p,
        collisionIndex: selectedCollisionIndex,
        startRect: { ...rect },
        grabOffset: { x: local.x - rect.x, y: local.y - rect.y },
      };
    }
    els.stage.setPointerCapture(event.pointerId);
    render();
    return;
  }
  interaction = {
    pointerId: event.pointerId,
    mode: event.target.closest('.resize-handle') ? 'scale' : 'move',
    startPoint: p,
    startX: item.x,
    startY: item.y,
    startW: geometry(item).w,
    startH: geometry(item).h,
    startScale: item.scale,
  };
  els.stage.setPointerCapture(event.pointerId);
  render();
});
els.stage.addEventListener('pointermove', (event) => {
  if (!interaction || interaction.pointerId !== event.pointerId) return;
  const item = selected();
  if (!item) return;
  const p = worldPoint(event);
  const dx = p.x - interaction.startPoint.x;
  const dy = p.y - interaction.startPoint.y;
  if (interaction.mode === 'zone-point') {
    item.points[interaction.pointIndex] = clampPoint(p);
    render();
    return;
  }
  if (interaction.mode === 'zone-move') {
    const minX = Math.min(...interaction.startPoints.map((point) => point.x));
    const maxX = Math.max(...interaction.startPoints.map((point) => point.x));
    const minY = Math.min(...interaction.startPoints.map((point) => point.y));
    const maxY = Math.max(...interaction.startPoints.map((point) => point.y));
    const safeDx = Math.max(-minX, Math.min(WORLD.width - maxX, dx));
    const safeDy = Math.max(-minY, Math.min(WORLD.height - maxY, dy));
    item.points = interaction.startPoints.map((point) => ({
      x: Math.round(point.x + safeDx),
      y: Math.round(point.y + safeDy),
    }));
    render();
    return;
  }
  if (interaction.mode === 'depth-anchor') {
    const local = itemLocalPoint(item, p);
    item.depthAnchorY = Math.max(0, Math.min(1, local.y));
    render();
    return;
  }
  if (interaction.mode === 'collision-move' || interaction.mode === 'collision-resize') {
    const local = itemLocalPoint(item, p);
    const rect = item.collision[interaction.collisionIndex];
    const start = interaction.startRect;
    if (interaction.mode === 'collision-move') {
      rect.x = Math.max(0, Math.min(1 - start.w, local.x - interaction.grabOffset.x));
      rect.y = Math.max(0, Math.min(1 - start.h, local.y - interaction.grabOffset.y));
    } else {
      rect.w = Math.max(.02, Math.min(1 - start.x, local.x - start.x));
      rect.h = Math.max(.02, Math.min(1 - start.y, local.y - start.y));
    }
    render();
    return;
  }
  if (interaction.mode === 'move') {
    item.x = interaction.startX + dx;
    item.y = interaction.startY + dy;
  } else {
    const factor = Math.max(
      (interaction.startW + dx) / interaction.startW,
      (interaction.startH + dy) / interaction.startH,
    );
    item.scale = Math.max(.1, Math.min(5, interaction.startScale * factor));
  }
  clampItem(item);
  render();
});
els.stage.addEventListener('pointerup', (event) => {
  if (!interaction || interaction.pointerId !== event.pointerId) return;
  interaction = null;
  markChanged();
});

function updateSelected(mutator, message) {
  const item = selected();
  if (!item || item.kind === 'zone') return;
  mutator(item);
  clampItem(item);
  render();
  markChanged(message);
}

function rotateSelected(delta) {
  const item = selected();
  if (!item || item.kind === 'zone') return;
  const before = geometry(item);
  const centerX = item.x + before.w / 2;
  const centerY = item.y + before.h / 2;
  item.angle = (((item.angle + delta) % 360) + 360) % 360;
  const after = geometry(item);
  item.x = centerX - after.w / 2;
  item.y = centerY - after.h / 2;
  clampItem(item);
  render();
  markChanged('Объект повёрнут');
}

els.id.addEventListener('change', () => updateSelected((item) => {
  const desired = els.id.value.trim();
  if (desired && !objects.some((other) => other !== item && other.id === desired) && !zones.some((zone) => zone.id === desired)) {
    item.id = desired;
    selectedId = desired;
  }
}, 'ID обновлён'));
els.x.addEventListener('change', () => updateSelected((item) => { item.x = Number(els.x.value) || 0; }));
els.y.addEventListener('change', () => updateSelected((item) => { item.y = Number(els.y.value) || 0; }));
els.scale.addEventListener('change', () => updateSelected((item) => {
  item.scale = Math.max(.1, Math.min(5, Number(els.scale.value) || 1));
}, 'Масштаб обновлён'));
els.angle.addEventListener('change', () => {
  const requested = Math.round((Number(els.angle.value) || 0) / 15) * 15;
  rotateSelected(requested - (selected()?.angle || 0));
});
document.querySelector('#rotate-left').addEventListener('click', () => rotateSelected(-15));
document.querySelector('#rotate-right').addEventListener('click', () => rotateSelected(15));
document.querySelector('#flip-x').addEventListener('click', () => updateSelected((item) => { item.flipX = !item.flipX; }, 'Объект отражён'));
document.querySelector('#flip-y').addEventListener('click', () => updateSelected((item) => { item.flipY = !item.flipY; }, 'Объект отражён'));

els.duplicate.addEventListener('click', () => {
  const item = selected();
  if (!item || item.kind === 'zone') return;
  const copy = structuredClone(item);
  copy.id = uid(item.asset);
  copy.x += 35;
  copy.y += 35;
  clampItem(copy);
  const sourceIndex = objects.indexOf(item);
  objects.splice(sourceIndex + 1, 0, copy);
  selectedId = copy.id;
  selectedCollisionIndex = -1;
  render();
  markChanged('Объект продублирован');
});
els.sendBackward.addEventListener('click', () => {
  const item = selected();
  if (!item || item.kind === 'zone') return;
  const index = objects.indexOf(item);
  if (index <= 0) {
    els.status.textContent = 'Объект уже находится на заднем уровне';
    return;
  }
  [objects[index - 1], objects[index]] = [objects[index], objects[index - 1]];
  render();
  markChanged('Объект перемещён на один слой назад');
});
els.bringForward.addEventListener('click', () => {
  const item = selected();
  if (!item || item.kind === 'zone') return;
  const index = objects.indexOf(item);
  if (index < 0 || index >= objects.length - 1) {
    els.status.textContent = 'Объект уже находится на переднем уровне';
    return;
  }
  [objects[index], objects[index + 1]] = [objects[index + 1], objects[index]];
  render();
  markChanged('Объект перемещён на один слой вперёд');
});

els.collisionToggle.addEventListener('click', () => {
  const item = selected();
  if (!isBuilding(item)) return;
  collisionEditing = !collisionEditing;
  if (collisionEditing) ensureCollision(item);
  else selectedCollisionIndex = -1;
  render();
  markChanged(collisionEditing ? 'Редактирование коллизии включено' : 'Редактирование коллизии выключено');
});
els.collisionAdd.addEventListener('click', () => {
  const item = selected();
  if (!isBuilding(item)) return;
  ensureCollision(item);
  const offset = Math.min(item.collision.length * .04, .24);
  item.collision.push({ x: .15 + offset, y: .7 - offset, w: .55, h: .18 });
  selectedCollisionIndex = item.collision.length - 1;
  collisionEditing = true;
  render();
  markChanged('Область коллизии добавлена');
});
els.collisionRemove.addEventListener('click', () => {
  const item = selected();
  if (!isBuilding(item) || !Array.isArray(item.collision)
      || selectedCollisionIndex < 0 || selectedCollisionIndex >= item.collision.length) return;
  item.collision.splice(selectedCollisionIndex, 1);
  selectedCollisionIndex = Math.min(selectedCollisionIndex, item.collision.length - 1);
  render();
  markChanged('Область коллизии удалена');
});
els.depthAnchor.addEventListener('input', () => {
  const item = selected();
  if (!isBuilding(item)) return;
  item.depthAnchorY = Number(els.depthAnchor.value) / 100;
  els.depthAnchorLabel.textContent = `${els.depthAnchor.value}%`;
  render();
  markChanged('Линия глубины обновлена');
});
els.remove.addEventListener('click', removeSelected);
function removeSelected() {
  const item = selected();
  if (!item) return;
  if (item.kind === 'zone') zones = zones.filter((zone) => zone !== item);
  else objects = objects.filter((candidate) => candidate !== item);
  selectedId = null;
  collisionEditing = false;
  selectedCollisionIndex = -1;
  render();
  markChanged(item.kind === 'zone' ? 'Зона удалена' : 'Объект удалён');
}

function updateZone(mutator, message) {
  const zone = selected();
  if (!zone || zone.kind !== 'zone') return;
  mutator(zone);
  render();
  markChanged(message);
}

els.zoneId.addEventListener('change', () => updateZone((zone) => {
  const desired = els.zoneId.value.trim();
  if (desired && !objects.some((object) => object.id === desired) && !zones.some((other) => other !== zone && other.id === desired)) {
    zone.id = desired;
    selectedId = desired;
  }
}, 'ID зоны обновлён'));
els.zoneLabel.addEventListener('input', () => {
  const zone = selected();
  if (!zone || zone.kind !== 'zone') return;
  zone.label = els.zoneLabel.value;
  els.selectedName.textContent = zone.label || 'Без названия';
  els.zoneSwatch.textContent = zone.label || 'Без названия';
  const mapLabel = els.stage.querySelector('.zone-label');
  if (mapLabel) mapLabel.textContent = zone.label || zone.type;
  markChanged('Название зоны обновлено');
});
els.zoneLabel.addEventListener('change', () => {
  if (!els.zoneLabel.value.trim()) updateZone((zone) => { zone.label = 'Особая зона'; }, 'Название зоны обновлено');
});
els.zoneType.addEventListener('input', () => {
  const zone = selected();
  if (!zone || zone.kind !== 'zone') return;
  zone.type = els.zoneType.value;
  render();
  markChanged('Тип зоны обновлён');
});
els.zoneType.addEventListener('change', () => {
  if (!els.zoneType.value.trim()) updateZone((zone) => { zone.type = 'generic'; }, 'Тип зоны обновлён');
});
els.zoneColor.addEventListener('input', () => updateZone((zone) => {
  zone.color = els.zoneColor.value;
}, 'Цвет зоны обновлён'));
els.zoneRemove.addEventListener('click', removeSelected);

function setZoom(value, keepCenter = true) {
  const oldZoom = zoom;
  const centerWorldX = (els.viewport.scrollLeft + els.viewport.clientWidth / 2) / oldZoom;
  const centerWorldY = (els.viewport.scrollTop + els.viewport.clientHeight / 2) / oldZoom;
  zoom = Math.max(.15, Math.min(1, value));
  els.zoom.value = String(Math.round(zoom * 100));
  els.zoomLabel.textContent = `${Math.round(zoom * 100)}%`;
  els.stage.style.transform = `scale(${zoom})`;
  els.stageWrap.style.width = `${WORLD.width * zoom}px`;
  els.stageWrap.style.height = `${WORLD.height * zoom}px`;
  if (keepCenter) {
    els.viewport.scrollLeft = centerWorldX * zoom - els.viewport.clientWidth / 2;
    els.viewport.scrollTop = centerWorldY * zoom - els.viewport.clientHeight / 2;
  }
}
function fitMap() {
  const availableW = els.viewport.clientWidth - 48;
  const availableH = els.viewport.clientHeight - 48;
  setZoom(Math.min(availableW / WORLD.width, availableH / WORLD.height), false);
  els.viewport.scrollTo({ left: 0, top: 0 });
}
els.zoom.addEventListener('input', () => setZoom(Number(els.zoom.value) / 100));
document.querySelector('#zoom-in').addEventListener('click', () => setZoom(zoom + .05));
document.querySelector('#zoom-out').addEventListener('click', () => setZoom(zoom - .05));
document.querySelector('#fit-map').addEventListener('click', fitMap);

function downloadLayout() {
  const blob = new Blob([JSON.stringify(exportData(), null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'darkenergy-map-layout.json';
  link.click();
  URL.revokeObjectURL(url);
  els.status.textContent = 'JSON-файл экспортирован';
}
function loadData(data, message = 'Карта импортирована') {
  if (!data || !Array.isArray(data.objects)) throw new Error('Неверный формат карты: нужен формат v2');
  paving.scale = Math.max(.25, Math.min(2, Number(data.paving?.scale) || 1));
  objects = data.objects.map(cleanObject).filter(Boolean);
  zones = Array.isArray(data.zones) ? data.zones.map(cleanZone).filter(Boolean) : [];
  objects.forEach(clampItem);
  objects.forEach(loadObjectSize);
  selectedId = null;
  collisionEditing = false;
  selectedCollisionIndex = -1;
  renderPaving();
  render();
  markChanged(message);
}
document.querySelector('#export-layout').addEventListener('click', downloadLayout);
document.querySelector('#copy-layout').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(JSON.stringify(exportData(), null, 2));
    els.status.textContent = 'JSON скопирован в буфер';
  } catch {
    els.status.textContent = 'Не удалось скопировать — используй экспорт';
  }
});
document.querySelector('#import-layout').addEventListener('click', () => document.querySelector('#import-file').click());
document.querySelector('#import-file').addEventListener('change', async (event) => {
  try {
    const file = event.target.files[0];
    if (file) loadData(JSON.parse(await file.text()));
  } catch (error) {
    els.status.textContent = error.message;
  } finally {
    event.target.value = '';
  }
});
document.querySelector('#reset-layout').addEventListener('click', () => {
  if ((!objects.length && !zones.length) || window.confirm('Очистить всю карту, включая особые зоны?')) {
    objects = [];
    zones = [];
    zoneDraft = null;
    selectedId = null;
    collisionEditing = false;
    selectedCollisionIndex = -1;
    localStorage.removeItem(STORAGE_KEY);
    render();
    els.status.textContent = 'Карта очищена';
  }
});

els.pavingScale.addEventListener('input', () => {
  paving.scale = Number(els.pavingScale.value) / 100;
  renderPaving();
  markChanged('Масштаб мощения обновлён');
});

els.zoneTool.addEventListener('click', () => {
  if (zoneDraft) finishZone();
  else startZone();
});
els.zoneCancel.addEventListener('click', cancelZone);
els.zoneToggle.addEventListener('click', () => {
  zonesVisible = !zonesVisible;
  if (!zonesVisible && selected()?.kind === 'zone') selectedId = null;
  refreshZoneTools();
  render();
});

function refreshReferenceControls() {
  const active = !!reference.url;
  els.referenceOpacity.disabled = !active;
  els.referenceFit.disabled = !active;
  els.referenceToggle.disabled = !active;
  els.referenceClear.disabled = !active;
  els.referenceOpacity.value = String(Math.round(reference.opacity * 100));
  els.referenceOpacityLabel.textContent = `${Math.round(reference.opacity * 100)}%`;
  els.referenceFit.textContent = reference.preserveAspect ? 'Без искажений' : 'По границам';
  els.referenceToggle.textContent = reference.visible ? 'Скрыть' : 'Показать';
}
document.querySelector('#upload-reference').addEventListener('click', () => els.referenceFile.click());
els.referenceFile.addEventListener('change', (event) => {
  const file = event.target.files[0];
  if (!file?.type.startsWith('image/')) return;
  if (reference.url) URL.revokeObjectURL(reference.url);
  reference.url = URL.createObjectURL(file);
  reference.visible = true;
  render();
  refreshReferenceControls();
  els.status.textContent = `Референс загружен: ${file.name}`;
  event.target.value = '';
});
els.referenceOpacity.addEventListener('input', () => {
  reference.opacity = Number(els.referenceOpacity.value) / 100;
  const overlay = els.stage.querySelector('.reference-overlay');
  if (overlay) overlay.style.opacity = String(reference.opacity);
  els.referenceOpacityLabel.textContent = `${els.referenceOpacity.value}%`;
});
els.referenceFit.addEventListener('click', () => {
  reference.preserveAspect = !reference.preserveAspect;
  render();
  refreshReferenceControls();
});
els.referenceToggle.addEventListener('click', () => {
  reference.visible = !reference.visible;
  render();
  refreshReferenceControls();
});
els.referenceClear.addEventListener('click', () => {
  if (reference.url) URL.revokeObjectURL(reference.url);
  reference.url = null;
  render();
  refreshReferenceControls();
  els.status.textContent = 'Референс убран';
});

window.addEventListener('keydown', (event) => {
  if (event.target.matches('input')) return;
  if (zoneDraft && event.key === 'Enter') {
    event.preventDefault();
    finishZone();
    return;
  }
  if (zoneDraft && event.key === 'Escape') {
    event.preventDefault();
    cancelZone();
    return;
  }
  if (event.key === 'Delete' || event.key === 'Backspace') removeSelected();
  if (event.key.toLowerCase() === 'r') rotateSelected(15);
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'd') {
    event.preventDefault();
    els.duplicate.click();
  }
});

localStorage.removeItem(LEGACY_STORAGE_KEY);
try {
  const draft = JSON.parse(localStorage.getItem(STORAGE_KEY));
  if (draft) {
    paving.scale = Math.max(.25, Math.min(2, Number(draft.paving?.scale) || 1));
    objects = draft.objects.map(cleanObject).filter(Boolean);
    zones = Array.isArray(draft.zones) ? draft.zones.map(cleanZone).filter(Boolean) : [];
    objects.forEach(loadObjectSize);
  }
} catch {
  localStorage.removeItem(STORAGE_KEY);
}

renderLibrary();
renderPaving();
render();
refreshReferenceControls();
refreshZoneTools();
requestAnimationFrame(fitMap);
