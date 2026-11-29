(() => {
  const $ = (id) => document.getElementById(id);
  let cachedAiTopics = null;
  try { cachedAiTopics = JSON.parse(localStorage.getItem('dsh.status.dashboard.aiTopics') || 'null')?.data || null; } catch {}
  const state = {
    skin: null,
    selectedId: null,
    history: [],
    historyIndex: -1,
    scale: 1,
    viewport: { width: 2280, height: 1440 },
    assets: [],
    previewData: {
      summary: { loading: true, data: null, error: null },
      heat: { loading: true, data: null, error: null },
      plugins: { loading: true, data: null, error: null },
      media: { loading: true, data: null, error: null },
      aiTopics: { loading: false, data: cachedAiTopics, error: null, auto: false },
      feedTab: 'all',
      feed: { loading: true, data: null, error: null }
    },
    editSnapshot: null
  };

  const typeNames = { frame: '九宫格外框', decoration: '越界装饰', module: '数据模块', shape: '形状', text: '文本' };
  const typeIcons = { frame: '▣', decoration: '✦', module: '▤', shape: '◇', text: 'T' };

  function clone(value) { return JSON.parse(JSON.stringify(value)); }
  function selectedLayer() { return state.skin?.layers.find((layer) => layer.id === state.selectedId) || null; }
  function snapshot() { return JSON.stringify(state.skin); }
  function esc(value) { return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch])); }
  function getPath(object, path) { return path.split('.').reduce((value, key) => value?.[key], object); }
  function setPath(object, path, value) {
    const keys = path.split('.');
    const last = keys.pop();
    const target = keys.reduce((node, key) => node[key] ??= {}, object);
    target[last] = value;
  }

  function toast(message) {
    $('toast').textContent = message;
    $('toast').classList.add('show');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(() => $('toast').classList.remove('show'), 2200);
  }

  function resetHistory() {
    state.history = [snapshot()];
    state.historyIndex = 0;
    updateHistoryButtons();
  }

  function pushHistory() {
    const current = snapshot();
    if (state.history[state.historyIndex] === current) return;
    state.history = state.history.slice(0, state.historyIndex + 1);
    state.history.push(current);
    if (state.history.length > 80) state.history.shift();
    state.historyIndex = state.history.length - 1;
    updateHistoryButtons();
  }

  function updateHistoryButtons() {
    $('undo').disabled = state.historyIndex <= 0;
    $('redo').disabled = state.historyIndex >= state.history.length - 1;
  }

  function undo() {
    if (state.historyIndex <= 0) return;
    state.historyIndex--;
    state.skin = JSON.parse(state.history[state.historyIndex]);
    if (!selectedLayer()) state.selectedId = state.skin.layers[0]?.id || null;
    renderAll();
  }

  function redo() {
    if (state.historyIndex >= state.history.length - 1) return;
    state.historyIndex++;
    state.skin = JSON.parse(state.history[state.historyIndex]);
    if (!selectedLayer()) state.selectedId = state.skin.layers[0]?.id || null;
    renderAll();
  }

  function commit(action) {
    action();
    pushHistory();
    renderAll();
  }

  function renderAll() {
    if (!state.skin) return;
    $('skinName').value = state.skin.name || '';
    renderLayers();
    renderPreview();
    renderProperties();
    renderAssets();
    updateCode();
    updateHistoryButtons();
  }

  function renderLayers() {
    const layers = [...state.skin.layers].sort((a, b) => b.z - a.z);
    $('layerList').innerHTML = layers.map((layer) => `
      <div class="layer-item ${layer.id === state.selectedId ? 'selected' : ''}" data-layer="${esc(layer.id)}">
        <span class="type-icon">${typeIcons[layer.type] || '◇'}</span>
        <span class="layer-name"><b>${esc(layer.name || layer.id)}</b><small>${typeNames[layer.type] || layer.type} · z ${layer.z}</small></span>
        <button class="visibility ${layer.visible === false ? 'off' : ''}" data-visibility="${esc(layer.id)}" title="显示 / 隐藏">${layer.visible === false ? '○' : '●'}</button>
      </div>`).join('');
  }

  function renderPreview() {
    if (!state.skin) return;
    const result = SkinRuntime.render(state.skin, state.previewData);
    document.getElementById('editor-runtime-style')?.remove();
    const style = document.createElement('style');
    style.id = 'editor-runtime-style';
    style.textContent = result.css;
    document.head.appendChild(style);
    $('previewFit').innerHTML = result.html;
    state.viewport = result.viewport;
    $('canvasSize').textContent = `${state.skin.canvas.width} × ${state.skin.canvas.height}`;
    $('viewportSize').textContent = `透明视口 ${result.viewport.width} × ${result.viewport.height}`;
    $('emptyState').classList.toggle('hidden', state.skin.layers.length > 0);
    updatePreviewWarnings();
    requestAnimationFrame(fitPreview);
  }

  function updatePreviewWarnings() {
    const warnings = [];
    const canvas = state.skin.canvas || { width: 1920, height: 1080 };
    if (Number(state.skin.theme?.fontSize) < 16) warnings.push('基础字号偏小');
    for (const layer of state.skin.layers) {
      if (layer.type === 'module' && Number(layer.h) < 120) warnings.push(`${layer.name || layer.id} 高度不足`);
      if (layer.type === 'module' && layer.config?.compact) warnings.push(`${layer.name || layer.id} 使用了过小字号`);
      if (layer.type !== 'decoration' && (layer.x < 0 || layer.y < 0 || layer.x + layer.w > canvas.width || layer.y + layer.h > canvas.height - 32)) {
        warnings.push(`${layer.name || layer.id} 接近或越过画布边界`);
      }
      if (warnings.length >= 2) break;
    }
    $('previewWarnings').textContent = warnings.length ? '注意：' + warnings.join('；') : '';
    $('previewWarnings').title = warnings.join('\n');
  }

  function fitPreview() {
    if (!state.skin) return;
    const rect = $('previewStage').getBoundingClientRect();
    const padding = 46;
    state.scale = Math.min((rect.width - padding * 2) / state.viewport.width, (rect.height - padding * 2) / state.viewport.height);
    state.scale = Math.max(0.05, state.scale);
    $('previewFit').style.width = state.viewport.width + 'px';
    $('previewFit').style.height = state.viewport.height + 'px';
    $('previewFit').style.left = (rect.width - state.viewport.width * state.scale) / 2 + 'px';
    $('previewFit').style.top = (rect.height - state.viewport.height * state.scale) / 2 + 'px';
    $('previewFit').style.transform = `scale(${state.scale})`;
    $('zoomLabel').textContent = Math.round(state.scale * 100) + '%';
    renderSelection();
  }

  function renderSelection() {
    document.querySelector('.selection-box')?.remove();
    const layer = selectedLayer();
    if (!layer) return;
    const box = document.createElement('div');
    box.className = 'selection-box';
    box.style.left = layer.x + (state.skin.viewport.left || 0) + 'px';
    box.style.top = layer.y + (state.skin.viewport.top || 0) + 'px';
    box.style.width = layer.w + 'px';
    box.style.height = layer.h + 'px';
    box.innerHTML = `<span class="selection-label">${esc(layer.name || layer.id)}</span>${['nw', 'ne', 'sw', 'se'].map((name) => `<span class="handle ${name}" data-resize="${name}"></span>`).join('')}`;
    $('previewFit').appendChild(box);
    box.addEventListener('pointerdown', (event) => beginTransform(event, 'move'));
    box.querySelectorAll('[data-resize]').forEach((handle) => handle.addEventListener('pointerdown', (event) => beginTransform(event, handle.dataset.resize)));
  }

  function beginTransform(event, mode) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const layer = selectedLayer();
    if (!layer) return;
    const start = { x: event.clientX, y: event.clientY, layer: clone(layer), changed: false };
    state.editSnapshot = snapshot();
    document.body.style.cursor = mode === 'move' ? 'move' : 'nwse-resize';
    const move = (moveEvent) => {
      const dx = (moveEvent.clientX - start.x) / state.scale;
      const dy = (moveEvent.clientY - start.y) / state.scale;
      if (Math.abs(dx) + Math.abs(dy) < 1) return;
      start.changed = true;
      if (mode === 'move') {
        layer.x = Math.round(start.layer.x + dx);
        layer.y = Math.round(start.layer.y + dy);
      } else {
        let x = start.layer.x, y = start.layer.y, w = start.layer.w, h = start.layer.h;
        if (mode.includes('e')) w = Math.max(20, Math.round(start.layer.w + dx));
        if (mode.includes('s')) h = Math.max(20, Math.round(start.layer.h + dy));
        if (mode.includes('w')) { x = Math.round(start.layer.x + dx); w = Math.max(20, Math.round(start.layer.w - dx)); }
        if (mode.includes('n')) { y = Math.round(start.layer.y + dy); h = Math.max(20, Math.round(start.layer.h - dy)); }
        Object.assign(layer, { x, y, w, h });
      }
      renderPreview();
      renderLayers();
      updateCode();
    };
    const up = () => {
      document.removeEventListener('pointermove', move);
      document.removeEventListener('pointerup', up);
      document.body.style.cursor = '';
      if (start.changed) pushHistory();
      renderProperties();
    };
    document.addEventListener('pointermove', move);
    document.addEventListener('pointerup', up);
  }

  function field(label, path, value, type = 'number', extra = '') {
    const full = type === 'textarea' || type === 'text' || type === 'select' ? ' full' : '';
    const checked = value ? ' checked' : '';
    const input = type === 'checkbox'
      ? `<input type="checkbox" data-path="${path}"${checked}>`
      : type === 'textarea'
        ? `<textarea data-path="${path}" ${extra}>${esc(value ?? '')}</textarea>`
        : `<input type="${type}" data-path="${path}" value="${esc(value ?? '')}" ${extra}>`;
    return `<label class="prop${full}"><span>${label}</span>${input}</label>`;
  }

  function selectField(label, path, value, options) {
    return `<label class="prop full"><span>${label}</span><select data-path="${path}">${options.map(([key, text]) => `<option value="${key}"${key === value ? ' selected' : ''}>${text}</option>`).join('')}</select></label>`;
  }

  function renderProperties() {
    const layer = selectedLayer();
    if (!layer) {
      $('selectedType').textContent = '未选择';
      $('properties').innerHTML = '<div class="no-selection">选择画布中的图层或左侧图层项</div>';
      return;
    }
    $('selectedType').textContent = typeNames[layer.type] || layer.type;
    let html = `<section class="prop-section"><h3>通用</h3><div class="prop-grid">
      ${field('名称', 'name', layer.name, 'text')}
      ${field('X', 'x', layer.x, 'number', 'step="1"')}
      ${field('Y', 'y', layer.y, 'number', 'step="1"')}
      ${field('宽度', 'w', layer.w, 'number', 'step="1" min="20"')}
      ${field('高度', 'h', layer.h, 'number', 'step="1" min="20"')}
      ${field('层级 Z', 'z', layer.z, 'number', 'step="1"')}
      ${field('不透明度', 'opacity', layer.opacity, 'number', 'step="0.01" min="0" max="1"')}
      <label class="check-row"><input type="checkbox" data-path="visible"${layer.visible !== false ? ' checked' : ''}>可见</label>
      <label class="check-row"><input type="checkbox" data-path="hit"${layer.hit ? ' checked' : ''}>参与点击命中</label>
    </div></section>`;

    if (layer.type === 'module') {
      html += `<section class="prop-section"><h3>数据模块</h3><div class="prop-grid">
        ${selectField('模块类型', 'module', layer.module, [['kpi', '核心指标'], ['status', '组件矩阵'], ['heat', '热度与趋势'], ['trend', '趋势图'], ['topics', '话题推荐'], ['feed', '实时信息流']])}
        ${selectField('数据来源', 'source', layer.source || ({ kpi: 'summary', status: 'summary', heat: 'heat', trend: 'heat', topics: 'heat', feed: 'feed' })[layer.module], [['summary', 'summary'], ['heat', 'heat'], ['feed', 'feed']])}
        ${field('标题', 'config.title', layer.config?.title, 'text')}
        ${field('显示条数', 'config.limit', layer.config?.limit ?? 6, 'number', 'min="1" max="40"')}
      </div></section>`;
    }
    if (layer.type === 'text') {
      html += `<section class="prop-section"><h3>文本</h3><div class="prop-grid">
        ${field('内容', 'text', layer.text, 'textarea')}
        ${field('字号', 'fontSize', layer.fontSize, 'number', 'min="8"')}
        ${field('字重', 'fontWeight', layer.fontWeight, 'number', 'min="100" max="900" step="50"')}
        ${field('字距', 'letterSpacing', layer.letterSpacing, 'number', 'step="0.5"')}
        ${field('颜色', 'color', layer.color, 'color')}
      </div></section>`;
    }
    if (layer.type === 'shape') {
      html += `<section class="prop-section"><h3>形状</h3><div class="prop-grid">
        ${selectField('形状', 'shape', layer.shape || 'rect', [['rect', '方形'], ['circle', '圆形'], ['tri', '三角形'], ['hex', '六边形'], ['oct', '八边形'], ['custom', '非规则'], ['polygon', 'CSS 多边形']])}
        ${field('填充', 'fill', layer.fill, 'text')}
        ${field('描边', 'stroke', layer.stroke, 'text')}
        ${field('圆角', 'radius', layer.radius || 0, 'number', 'min="0"')}
        ${field('clip-path', 'clipPath', layer.clipPath, 'text')}
      </div></section>`;
    }
    if (layer.type === 'frame' || layer.type === 'decoration') {
      html += `<section class="prop-section"><h3>素材</h3><div class="prop-grid">
        ${field('图片地址 / Data URL', 'src', layer.src, 'textarea')}
        ${layer.type === 'decoration' ? selectField('前后层级', 'placement', layer.placement || 'front', [['front', '面板前方'], ['back', '面板后方']]) : ''}
        ${layer.type === 'frame' ? `<label class="check-row full"><input type="checkbox" data-path="nineSlice.enabled"${layer.nineSlice?.enabled ? ' checked' : ''}>启用九宫格</label>` : ''}
        ${layer.type === 'frame' ? [0, 1, 2, 3].map((index) => field(['上', '右', '下', '左'][index] + '切片', `nineSlice.slice.${index}`, layer.nineSlice?.slice?.[index] ?? 32, 'number', 'min="0"')).join('') : ''}
        ${layer.type === 'frame' ? selectField('平铺方式', 'nineSlice.repeat', layer.nineSlice?.repeat || 'stretch', [['stretch', '拉伸'], ['repeat', '重复'], ['round', '圆角平铺']]) : ''}
      </div></section>`;
    }

    html += `<section class="prop-section"><h3>操作</h3><div class="row-actions">
      <button id="duplicateLayer">复制</button><button id="deleteLayer" class="danger">删除</button>
    </div></section>`;
    $('properties').innerHTML = html;
    $('duplicateLayer').onclick = duplicateLayer;
    $('deleteLayer').onclick = deleteLayer;
  }

  function renderAssets() {
    $('assetGrid').innerHTML = state.assets.map((asset, index) => `<div class="asset-card" data-asset="${index}"><img src="${esc(asset.src)}" alt=""><span>${esc(asset.name)}</span></div>`).join('');
  }

  function updateCode() {
    if (document.activeElement !== $('codeEditor')) $('codeEditor').value = SkinRuntime.serialize(state.skin);
  }

  function addLayer(type) {
    const id = type + '-' + Date.now().toString(36);
    const z = Math.max(0, ...state.skin.layers.map((layer) => Number(layer.z) || 0)) + 1;
    const base = { id, name: typeNames[type], type, x: 320, y: 300, w: 420, h: 220, z, opacity: 1, visible: true, hit: true };
    if (type === 'module') Object.assign(base, { module: 'kpi', config: { title: '核心指标', limit: 6 } });
    if (type === 'text') Object.assign(base, { text: '新的文本', fontSize: 32, fontWeight: 600, letterSpacing: 1, color: '#e8f7ff', hit: false });
    if (type === 'shape') Object.assign(base, { shape: 'rect', fill: 'rgba(119,221,255,.12)', stroke: 'rgba(119,221,255,.42)', radius: 0, hit: false });
    if (type === 'decoration') Object.assign(base, { placement: 'front', src: decorationSvg(), w: 360, h: 360 });
    commit(() => { state.skin.layers.push(base); state.selectedId = id; });
    toast('已添加' + typeNames[type]);
  }

  function decorationSvg() {
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 400"><path d="M200 20 360 150 300 350 100 350 40 150Z" fill="#77ddff" fill-opacity=".18" stroke="#77ddff" stroke-width="4"/><path d="M200 70 310 165 270 300 130 300 90 165Z" fill="none" stroke="#dff8ff" stroke-width="2"/></svg>');
  }

  function deleteLayer() {
    const layer = selectedLayer();
    if (!layer) return;
    commit(() => {
      state.skin.layers = state.skin.layers.filter((item) => item.id !== layer.id);
      state.selectedId = state.skin.layers[0]?.id || null;
    });
  }

  function duplicateLayer() {
    const layer = selectedLayer();
    if (!layer) return;
    const copy = clone(layer);
    copy.id = layer.type + '-' + Date.now().toString(36);
    copy.name = (layer.name || layer.id) + ' 副本';
    copy.x += 24;
    copy.y += 24;
    copy.z = Math.max(...state.skin.layers.map((item) => item.z)) + 1;
    commit(() => { state.skin.layers.push(copy); state.selectedId = copy.id; });
  }

  async function pull(key, path) {
    const result = await window.companion.fetchData(path);
    state.previewData[key] = result.ok ? { loading: false, data: result.data, error: null } : { loading: false, data: null, error: result.error };
    renderPreview();
  }

  async function refreshData() {
    await Promise.all([
      pull('summary', '/summary'),
      pull('heat', '/heat'),
      pull('plugins', '/github-plugins'),
      pull('media', '/ai-feed'),
    ]);
    state.previewData.feed = {
      loading: false,
      data: { items: (state.previewData.heat.data && state.previewData.heat.data.feed) || [] },
      error: state.previewData.heat.error
    };
    renderPreview();
  }

  function readFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  async function importAsset(file) {
    if (!file) return;
    const src = await readFile(file);
    state.assets.push({ name: file.name, src });
    const id = 'decoration-' + Date.now().toString(36);
    commit(() => {
      state.skin.layers.push({ id, name: file.name, type: 'decoration', placement: 'front', x: 260, y: 180, w: 420, h: 420, z: Math.max(...state.skin.layers.map((layer) => layer.z)) + 1, src, opacity: 1, hit: true });
      state.selectedId = id;
    });
    toast('素材已导入并添加为越界装饰');
  }

  async function portableSkin() {
    const skin = clone(state.skin);
    for (const layer of skin.layers) {
      if (!layer.src || /^(data:|https?:)/i.test(layer.src)) continue;
      layer.src = await window.companion.embedAsset(layer.src);
    }
    return skin;
  }

  async function exportSkin() {
    const skin = await portableSkin();
    const blob = new Blob([SkinRuntime.serialize(skin)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = (state.skin.id || 'dsh-skin') + '.dshskin';
    anchor.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    toast('已导出 .dshskin');
  }

  function bind() {
    $('layerList').addEventListener('click', (event) => {
      const visibility = event.target.closest('[data-visibility]');
      if (visibility) {
        const layer = state.skin.layers.find((item) => item.id === visibility.dataset.visibility);
        commit(() => { layer.visible = layer.visible === false; });
        return;
      }
      const item = event.target.closest('[data-layer]');
      if (item) { state.selectedId = item.dataset.layer; renderLayers(); renderProperties(); renderSelection(); }
    });
    document.querySelectorAll('[data-add]').forEach((button) => button.addEventListener('click', () => addLayer(button.dataset.add)));
    document.querySelectorAll('[data-tab]').forEach((button) => button.addEventListener('click', () => {
      document.querySelectorAll('[data-tab]').forEach((item) => item.classList.toggle('active', item === button));
      $('layersTab').classList.toggle('hidden', button.dataset.tab !== 'layers');
      $('assetsTab').classList.toggle('hidden', button.dataset.tab !== 'assets');
    }));
    $('assetGrid').addEventListener('click', (event) => {
      const card = event.target.closest('[data-asset]');
      if (!card) return;
      const asset = state.assets[Number(card.dataset.asset)];
      const layer = selectedLayer();
      if (layer && (layer.type === 'decoration' || layer.type === 'frame')) commit(() => { layer.src = asset.src; });
      else addLayer('decoration');
    });
    $('properties').addEventListener('focusin', (event) => { if (event.target.dataset.path) state.editSnapshot = snapshot(); });
    $('properties').addEventListener('input', (event) => {
      const path = event.target.dataset.path;
      if (!path) return;
      const layer = selectedLayer();
      if (!layer) return;
      const value = event.target.type === 'checkbox' ? event.target.checked : event.target.type === 'number' ? Number(event.target.value) : event.target.value;
      setPath(layer, path, value);
      renderPreview();
      renderLayers();
      updateCode();
    });
    $('properties').addEventListener('change', (event) => {
      if (!event.target.dataset.path) return;
      if (state.editSnapshot && state.editSnapshot !== snapshot()) pushHistory();
      state.editSnapshot = null;
      renderProperties();
    });
    $('skinName').addEventListener('change', (event) => commit(() => { state.skin.name = event.target.value.trim() || '未命名皮肤'; }));
    $('undo').onclick = undo;
    $('redo').onclick = redo;
    $('fitView').onclick = fitPreview;
    $('safeAreaToggle').onclick = () => {
      const hidden = $('safeArea').classList.toggle('hidden');
      $('safeAreaToggle').setAttribute('aria-pressed', String(!hidden));
    };
    document.querySelectorAll('[data-backdrop]').forEach((button) => button.addEventListener('click', () => {
      $('previewStage').dataset.backdrop = button.dataset.backdrop;
      document.querySelectorAll('[data-backdrop]').forEach((item) => item.classList.toggle('active', item === button));
    }));
    $('export').onclick = exportSkin;
    $('resetPreset').onclick = () => loadPreset($('presetSelect').value);
    $('presetSelect').onchange = () => loadPreset($('presetSelect').value);
    $('applyCode').onclick = () => {
      try {
        const parsed = JSON.parse($('codeEditor').value);
        const skin = SkinRuntime.normalizeSkin(parsed.skin || parsed);
        const validation = SkinRuntime.validateSkin(skin);
        if (!validation.ok) throw new Error(validation.errors[0]);
        commit(() => { state.skin = skin; state.selectedId = skin.layers[0]?.id || null; });
        toast('代码已应用');
      } catch (error) { toast('代码错误：' + error.message); }
    };
    $('import').onclick = () => $('skinFile').click();
    $('skinFile').onchange = async (event) => {
      const file = event.target.files[0];
      if (!file) return;
      try {
        const skin = SkinRuntime.deserialize(await file.text());
        commit(() => { state.skin = skin; state.selectedId = skin.layers[0]?.id || null; });
        toast('皮肤已导入');
      } catch (error) { toast('导入失败：' + error.message); }
      event.target.value = '';
    };
    $('importAsset').onclick = () => $('assetFile').click();
    $('assetFile').onchange = async (event) => { await importAsset(event.target.files[0]); event.target.value = ''; };
    addEventListener('resize', fitPreview);
    addEventListener('keydown', (event) => {
      const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); event.shiftKey ? redo() : undo(); }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') { event.preventDefault(); redo(); }
      else if (!typing && (event.key === 'Delete' || event.key === 'Backspace')) { event.preventDefault(); deleteLayer(); }
    });
  }

  async function applyPack(pack) {
    const skin = SkinRuntime.normalizeSkin(pack.skin || SkinRuntime.defaultSkin());
    for (const layer of skin.layers) {
      if (layer.src && !/^(https?:|data:|file:)/i.test(layer.src)) {
        layer.src = new URL(layer.src, pack.assetBase).href;
      }
    }
    state.skin = skin;
    state.selectedId = skin.layers[0]?.id || null;
    resetHistory();
    renderAll();
  }

  async function loadPreset(id) {
    try {
      const pack = await window.companion.loadSkin(id);
      await applyPack(pack);
      toast('已载入 ' + pack.skin.name);
    } catch (error) {
      toast('预设加载失败：' + error.message);
    }
  }

  async function init() {
    const presets = await window.companion.listSkins();
    $('presetSelect').innerHTML = presets.map((preset) => `<option value="${preset.id}">${esc(preset.name)}</option>`).join('');
    await loadPreset(presets[0].id);
    refreshData();
  }

  bind();
  init().catch((error) => toast('编辑器初始化失败：' + error.message));
})();
