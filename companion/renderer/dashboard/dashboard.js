const View = window.DshView;
const AI_TOPIC_CACHE_KEY = 'dsh.status.dashboard.aiTopics';
const AI_TOPIC_REFRESH_MS = 30 * 60_000;

function readJsonCache(key) {
  try {
    const value = JSON.parse(localStorage.getItem(key) || 'null');
    return value && typeof value === 'object' ? value : null;
  } catch {
    return null;
  }
}

function readSetting(key, fallback) {
  try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
}

const cachedAiTopics = readJsonCache(AI_TOPIC_CACHE_KEY);
const state = {
  summary: { loading: true, data: null, error: null },
  heat: { loading: true, data: null, error: null },
  plugins: { loading: true, data: null, error: null },
  media: { loading: true, data: null, error: null },
  aiTopics: { loading: false, data: cachedAiTopics && cachedAiTopics.data || null, error: null },
};
let aiAuto = readSetting('dsh.status.dashboard.aiTopicsAuto', 'false') === 'true';
let feedTab = readSetting('dsh.status.dashboard.feedTab', 'all');
if (!['all', 'hn', 'plugins', 'media'].includes(feedTab)) feedTab = 'all';
const severity = { operational: 0, maintenance: 1, degraded: 2, partial_outage: 3, full_outage: 4, outage: 4 };
const refs = {
  kpi: document.getElementById('kpi-body'),
  components: document.getElementById('components-body'),
  componentsCount: document.getElementById('components-count'),
  trend: document.getElementById('trend-body'),
  heat: document.getElementById('heat-body'),
  topics: document.getElementById('topics-body'),
  topicsCount: document.getElementById('topics-count'),
  aiTopics: document.getElementById('ai-topics'),
  feed: document.getElementById('feed-body'),
  connection: document.getElementById('connection'),
  updated: document.getElementById('updated'),
  refresh: document.getElementById('refresh'),
  editor: document.getElementById('editor'),
  pin: document.getElementById('pin'),
  dashboard: document.querySelector('.dashboard'),
  grid: document.querySelector('.grid'),
  skinSelect: document.getElementById('skin-select'),
  skinStage: document.getElementById('skin-stage'),
  skinMount: document.getElementById('skin-mount'),
};
let range = 'hourly';
let refreshing = false;
let pinned = false;
let skinId = 'classic';
let skinPack = null;
let skinViewport = null;

function skeleton(lines = 3) {
  return '<div class="skeleton-stack">' + Array.from({ length: lines }, () => '<i></i>').join('') + '</div>';
}

function stateBox(title, error) {
  return '<div class="state-box" data-error="' + Boolean(error) + '"><b>' + View.esc(title) + '</b>' +
    (error ? '<span>' + View.esc(error) + '</span>' : '') + '</div>';
}

function sourceState(source) {
  if (source.loading && !source.data) return { loading: true };
  if (source.error && !source.data) return { error: source.error };
  if (!source.data) return { empty: true };
  return { data: source.data };
}

async function request(path) {
  try {
    const result = await window.companion.fetchData(path);
    if (!result.ok) {
      const error = new Error((result.code ? '[' + result.code + '] ' : '') + (result.error || '数据请求失败'));
      error.code = result.code;
      throw error;
    }
    return result.data;
  } catch (error) {
    throw new Error(String(error.message || error));
  }
}

async function load(force = false) {
  if (refreshing) return;
  refreshing = true;
  refs.refresh.disabled = true;
  refs.refresh.setAttribute('aria-busy', 'true');
  if (force) renderAll();
  const suffix = force ? '?force=1&hard=1' : '';
  const jobs = [
    request('/summary' + suffix).then(
      (data) => {
        state.summary = { loading: false, data, error: null };
        renderKpi();
        renderComponents();
        renderFooter();
      },
      (error) => {
        state.summary = { loading: false, data: state.summary.data, error: String(error.message || error) };
        renderKpi();
        renderComponents();
        renderFooter();
      },
    ),
    request('/heat' + suffix).then(
      (data) => {
        state.heat = { loading: false, data, error: null };
        renderAll();
      },
      (error) => {
        state.heat = { loading: false, data: state.heat.data, error: String(error.message || error) };
        renderAll();
      },
    ),
    request('/github-plugins' + suffix).then(
      (data) => {
        state.plugins = { loading: false, data, error: null };
        renderFeed();
        renderFooter();
        renderSkin();
      },
      (error) => {
        state.plugins = { loading: false, data: state.plugins.data, error: String(error.message || error) };
        renderFeed();
        renderFooter();
        renderSkin();
      },
    ),
    request('/ai-feed' + suffix).then(
      (data) => {
        state.media = { loading: false, data, error: null };
        renderFeed();
        renderFooter();
        renderSkin();
      },
      (error) => {
        state.media = { loading: false, data: state.media.data, error: String(error.message || error) };
        renderFeed();
        renderFooter();
        renderSkin();
      },
    ),
  ];
  await Promise.allSettled(jobs);
  if (aiAuto && (!state.aiTopics.data || Date.now() - Number(state.aiTopics.data.fetchedAt || 0) > AI_TOPIC_REFRESH_MS)) {
    void loadAiTopics();
  }
  refreshing = false;
  refs.refresh.disabled = false;
  refs.refresh.removeAttribute('aria-busy');
  renderAll();
}

function renderKpi() {
  const current = sourceState(state.summary);
  if (current.loading) { refs.kpi.innerHTML = skeleton(); return; }
  if (current.error) { refs.kpi.innerHTML = stateBox('运行状态不可用', current.error); return; }
  if (!current.data) { refs.kpi.innerHTML = stateBox('暂无运行数据'); return; }
  const model = View.summaryModel(current.data, state.heat.data);
  const heatData = state.heat.data || {};
  const volume = Number(heatData.counts && heatData.counts.items);
  const sentiment = heatData.sentiment || {};
  const moods = [
    { label: '正面', value: Number(sentiment.positive) || 0 },
    { label: '中性', value: Number(sentiment.neutral) || 0 },
    { label: '负面', value: Number(sentiment.negative) || 0 },
  ].sort((a, b) => b.value - a.value);
  const mood = moods[0];
  refs.kpi.innerHTML = '<div class="kpi-grid">' +
    '<div class="kpi-cell" data-tone="' + model.status.tone + '"><span>运行状态</span><b>' + View.esc(model.status.label) + '</b></div>' +
    '<div class="kpi-cell" data-tone="ok"><span>90 天可用率</span><b>' + (model.uptime == null ? '—' : model.uptime.toFixed(2)) + '<small>%</small></b></div>' +
    '<div class="kpi-cell" data-tone="' + (model.total && model.online === model.total ? 'ok' : model.total ? 'warn' : 'idle') + '"><span>组件在线</span><b>' + (model.total ? model.online + ' / ' + model.total : '—') + '</b></div>' +
    '<div class="kpi-cell" data-tone="' + (model.heat == null ? 'idle' : model.heat >= 72 ? 'warn' : 'ok') + '"><span>讨论热度</span><b>' + (model.heat == null ? '—' : Math.round(model.heat)) + '<small>' + View.esc(model.heatLabel) + '</small></b></div>' +
    '<div class="kpi-cell" data-tone="ok"><span>24h 声量</span><b>' + (Number.isFinite(volume) ? View.formatNumber(volume) : '—') + '<small>条</small></b></div>' +
    '<div class="kpi-cell" data-tone="' + (mood.label === '负面' ? 'warn' : 'ok') + '"><span>情绪倾向</span><b>' + View.esc(mood.label) + '<small>' + mood.value + '%</small></b></div>' +
    '</div>';
}

function renderComponents() {
  const current = sourceState(state.summary);
  if (current.loading) { refs.components.innerHTML = skeleton(4); return; }
  if (current.error) { refs.components.innerHTML = stateBox('组件状态不可用', current.error); return; }
  const components = View.componentsOf(current.data).slice().sort((a, b) => (severity[b.status] || 0) - (severity[a.status] || 0));
  refs.componentsCount.textContent = components.length ? components.length + ' COMPONENTS' : 'SUMMARY';
  if (!components.length) { refs.components.innerHTML = stateBox('暂无组件'); return; }
  refs.components.innerHTML = components.map((component) => {
    const bars = Array.isArray(component.bars) ? component.bars.slice(-90) : [];
    const uptime = Number(component.uptime);
    return '<div class="component-row" data-tone="' + View.toneOf(component.status) + '">' +
      '<span class="status-dot"></span>' +
      '<span class="component-name" title="' + View.esc(component.title || component.name || '未命名组件') + '">' + View.esc(component.title || component.name || '未命名组件') + '</span>' +
      '<span class="component-bars" title="最近 ' + bars.length + ' 天状态">' + bars.map((level) => '<i data-level="' + Math.max(0, Math.min(4, Number(level) || 0)) + '"></i>').join('') + '</span>' +
      '<span class="component-uptime">' + (Number.isFinite(uptime) ? uptime.toFixed(2) + '%' : '—') + '</span>' +
      '</div>';
  }).join('');
  const incidents = Array.isArray(current.data.incidents) ? current.data.incidents : [];
  const incident = (Array.isArray(current.data.activeIncidents) && current.data.activeIncidents[0]) || incidents[0];
  if (incident) {
    const url = View.safeUrl(incident.url);
    const label = '最近事件 · ' + (incident.title || '查看事件详情');
    refs.components.innerHTML += url
      ? '<a class="incident-link" href="' + View.esc(url) + '" data-external="true" title="' + View.esc(label) + '">' + View.esc(label) + '</a>'
      : '<div class="incident-link">' + View.esc(label) + '</div>';
  }
}

function trendSvg(series) {
  if (!series.length) return stateBox('暂无趋势数据');
  const values = series.map((point) => Number(point.count || 0) || 0);
  const width = 600;
  const height = 180;
  const pad = 12;
  const max = Math.max(1, ...values);
  const step = (width - pad * 2) / Math.max(1, values.length - 1);
  const points = values.map((value, index) => [pad + index * step, height - pad - value / max * (height - pad * 2)]);
  const line = points.map((point, index) => (index ? 'L' : 'M') + point[0].toFixed(1) + ' ' + point[1].toFixed(1)).join(' ');
  const area = line + ' L' + points[points.length - 1][0].toFixed(1) + ' ' + (height - pad) + ' L' + pad + ' ' + (height - pad) + ' Z';
  const grid = [0.25, 0.5, 0.75].map((ratio) => '<line class="trend-grid" x1="0" y1="' + (height * ratio) + '" x2="' + width + '" y2="' + (height * ratio) + '"></line>').join('');
  const last = points[points.length - 1];
  return '<div class="trend-wrap"><div class="trend-summary"><b>' + View.formatNumber(values.reduce((sum, value) => sum + value, 0)) + '</b><span>条相关声量</span></div>' +
    '<svg class="trend-chart" viewBox="0 0 ' + width + ' ' + height + '" preserveAspectRatio="none" role="img" aria-label="声量趋势">' + grid +
    '<path class="trend-area" d="' + area + '"></path><path class="trend-line" d="' + line + '"></path><circle class="trend-point" cx="' + last[0] + '" cy="' + last[1] + '" r="3"></circle></svg>' +
    '<div class="chart-axis"><span>' + (range === 'hourly' ? '24 小时前' : '7 天前') + '</span><span>现在</span></div></div>';
}

function renderTrend() {
  const current = sourceState(state.heat);
  if (current.loading) { refs.trend.innerHTML = skeleton(2); return; }
  if (current.error) { refs.trend.innerHTML = stateBox('声量趋势不可用', current.error); return; }
  refs.trend.innerHTML = trendSvg(Array.isArray(current.data && current.data[range]) ? current.data[range] : []);
}

function renderHeat() {
  const current = sourceState(state.heat);
  if (current.loading) { refs.heat.innerHTML = skeleton(3); return; }
  if (current.error) { refs.heat.innerHTML = stateBox('热度数据不可用', current.error); return; }
  const data = current.data || {};
  const score = View.scoreOf(data.heat);
  const sentiment = data.sentiment || {};
  const positive = Math.max(0, Number(sentiment.positive) || 0);
  const neutral = Math.max(0, Number(sentiment.neutral) || 0);
  const negative = Math.max(0, Number(sentiment.negative) || 0);
  const circumference = 2 * Math.PI * 45;
  const offset = circumference * (1 - (score == null ? 0 : score / 100));
  refs.heat.innerHTML = '<div class="heat-layout"><div class="heat-ring"><svg viewBox="0 0 104 104" role="img" aria-label="热度指数">' +
    '<circle class="ring-track" cx="52" cy="52" r="45"></circle><circle class="ring-value" cx="52" cy="52" r="45" stroke-dasharray="' + circumference.toFixed(1) + '" stroke-dashoffset="' + offset.toFixed(1) + '"></circle></svg>' +
    '<div class="ring-label"><b>' + (score == null ? '—' : Math.round(score)) + '</b><span>' + View.esc(data.heat && data.heat.label || '热度指数') + '</span></div></div>' +
    '<div class="sentiment"><svg class="sentiment-bar" viewBox="0 0 100 7" preserveAspectRatio="none" role="img" aria-label="情绪分布"><rect class="pos" x="0" width="' + positive + '" height="7"></rect><rect class="neu" x="' + positive + '" width="' + neutral + '" height="7"></rect><rect class="neg" x="' + (positive + neutral) + '" width="' + negative + '" height="7"></rect></svg>' +
    '<div class="sentiment-legend"><span>正面<b>' + positive + '%</b></span><span>中性<b>' + neutral + '%</b></span><span>负面<b>' + negative + '%</b></span></div>' +
    '<div class="heat-meta"><span class="heat-chip">增速 <b>' + View.formatNumber(data.heat && data.heat.velocity || 0, 2) + '×</b></span><span class="heat-chip">互动 <b>' + View.formatNumber(data.counts && data.counts.engagement || 0) + '</b></span><span class="heat-chip">源 <b>' + ((Array.isArray(data.sources) ? data.sources.filter((source) => source.ok).length : 0)) + '/' + ((Array.isArray(data.sources) ? data.sources.length : 0)) + '</b></span></div></div></div>';
}

function mergedTopics() {
  const current = sourceState(state.heat);
  const heatData = current.data || {};
  const topics = [...((Array.isArray(heatData.topics) ? heatData.topics : []))];
  const seen = new Set(topics.map((topic) => String(topic.label || '').toLowerCase()));
  const aiItems = Array.isArray(state.aiTopics.data && state.aiTopics.data.items) ? state.aiTopics.data.items : [];
  for (const item of aiItems) {
    if (topics.length >= 20) break;
    const label = String(item.title || '').trim();
    if (!label || seen.has(label.toLowerCase())) continue;
    seen.add(label.toLowerCase());
    topics.push({
      label,
      count: 1,
      ai: true,
      sample: { title: label, url: item.url, source: item.domain || 'AI 搜索' },
    });
  }
  if (topics.length < 20) {
    for (const item of (Array.isArray(heatData.feed) ? heatData.feed : [])) {
      if (topics.length >= 20) break;
      const label = String(item.title || '').trim();
      if (!label || seen.has(label.toLowerCase())) continue;
      seen.add(label.toLowerCase());
      topics.push({ label, count: 1, sample: { title: label, url: item.url, source: item.source || '信息流' } });
    }
  }
  return topics.slice(0, 20);
}

function toggleAiTopics() {
  aiAuto = !aiAuto;
  try { localStorage.setItem('dsh.status.dashboard.aiTopicsAuto', String(aiAuto)); } catch {}
  renderTopicControl();
  renderFooter();
  renderSkin();
  if (aiAuto) void loadAiTopics();
}

function renderTopicControl() {
  refs.aiTopics.textContent = state.aiTopics.loading ? '搜索中' : aiAuto ? 'AI 自动' : 'AI 搜索';
  refs.aiTopics.setAttribute('aria-pressed', String(aiAuto));
  refs.aiTopics.setAttribute('aria-busy', String(state.aiTopics.loading));
  refs.aiTopics.title = aiAuto ? 'AI 话题自动更新已开启，点击关闭；仍会保留缓存' : '点击启用 AI 话题搜索，每 30 分钟自动更新';
}

function renderTopics() {
  renderTopicControl();
  const current = sourceState(state.heat);
  const topics = mergedTopics();
  if (current.loading && !topics.length) { refs.topics.innerHTML = skeleton(3); return; }
  if (current.error && !topics.length) { refs.topics.innerHTML = stateBox('热门话题不可用', current.error); return; }
  refs.topicsCount.textContent = topics.length + ' TOPICS';
  if (!topics.length) { refs.topics.innerHTML = stateBox('近 7 天暂无热门话题'); return; }
  refs.topics.innerHTML = '<ol class="topic-list">' + topics.map((topic, index) => {
    const url = View.safeUrl(topic.sample && topic.sample.url);
    const title = View.esc(topic.label || topic.title || '未命名话题');
    const source = View.esc(topic.ai ? 'AI' : (topic.sample && topic.sample.source) || '话题');
    const body = '<span class="topic-rank">' + String(index + 1).padStart(2, '0') + '</span><span class="topic-title" title="' + title + '">' + title + '</span><span class="topic-count" title="' + source + '">×' + View.formatNumber(topic.count || 1) + '</span>';
    return '<li class="topic-item">' + (url ? '<a class="topic-link" href="' + View.esc(url) + '" data-external="true">' + body + '</a>' : '<div class="topic-link">' + body + '</div>') + '</li>';
  }).join('') + '</ol>' +
    (state.aiTopics.error ? '<p class="topic-note">AI 搜索不可用：' + View.esc(state.aiTopics.error) + '</p>' : '') +
    (state.aiTopics.loading ? '<p class="topic-note">正在补充 AI 话题…</p>' : '');
}

async function loadAiTopics() {
  if (state.aiTopics.loading) return;
  state.aiTopics.loading = true;
  state.aiTopics.error = null;
  renderTopics();
  renderSkin();
  try {
    const data = await request('/ai-topics?seed=' + encodeURIComponent(Date.now()));
    state.aiTopics = { loading: false, data, error: null };
    try { localStorage.setItem(AI_TOPIC_CACHE_KEY, JSON.stringify({ data, at: Date.now() })); } catch {}
  } catch (error) {
    state.aiTopics = { loading: false, data: state.aiTopics.data, error: String(error.message || error) };
  } finally {
    state.aiTopics.loading = false;
    renderTopics();
    renderSkin();
  }
}

function setFeedTab(value) {
  if (!['all', 'hn', 'plugins', 'media'].includes(value)) return;
  feedTab = value;
  try { localStorage.setItem('dsh.status.dashboard.feedTab', feedTab); } catch {}
  renderFeed();
  renderSkin();
}

function feedSource() {
  if (feedTab === 'plugins') return { key: 'plugins', source: state.plugins, items: state.plugins.data && state.plugins.data.items || [], limit: 30, label: 'GitHub 插件更新' };
  if (feedTab === 'media') return { key: 'media', source: state.media, items: state.media.data && state.media.data.items || [], limit: 30, label: 'AI 媒体更新' };
  if (feedTab === 'hn') return { key: 'heat', source: state.heat, items: state.heat.data && state.heat.data.hnFeed || [], limit: 30, label: 'Hacker News' };
  return { key: 'heat', source: state.heat, items: state.heat.data && state.heat.data.feed || [], limit: 14, label: '实时信息流' };
}

function renderFeed() {
  document.querySelectorAll('[data-feed]').forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.feed === feedTab)));
  const selected = feedSource();
  const current = sourceState(selected.source);
  if (current.loading) { refs.feed.innerHTML = skeleton(3); return; }
  if (current.error) { refs.feed.innerHTML = stateBox(selected.label + '不可用', current.error); return; }
  const items = selected.items.slice(0, selected.limit);
  if (!items.length) { refs.feed.innerHTML = stateBox(feedTab === 'all' || feedTab === 'hn' ? '近 7 天暂无更新' : '近 24 小时暂无更新'); return; }
  refs.feed.innerHTML = '<ul class="feed-list">' + items.map((item) => {
    const url = View.safeUrl(item.url);
    const source = View.esc(item.sourceName || item.source || (item.sources && item.sources[0]) || '来源');
    const title = View.esc(item.title || '未命名条目');
    const meta = [];
    if (feedTab === 'plugins') {
      if (item.stars != null) meta.push('★ ' + View.formatNumber(item.stars));
      if (item.language) meta.push(item.language);
    } else {
      if (Number(item.engagement) > 0) meta.push(View.formatNumber(item.engagement) + ' 互动');
      if (Array.isArray(item.sources) && item.sources.length > 1) meta.push(item.sources.length + ' 个来源');
    }
    const content = '<span class="feed-source">' + source + '</span><span class="feed-title" title="' + title + '">' + title + '</span><span class="feed-time">' + View.esc(View.formatRelative(item.at)) + '</span>' +
      (meta.length ? '<span class="feed-meta">' + View.esc(meta.join(' · ')) + '</span>' : '');
    return '<li class="feed-item">' + (url ? '<a class="feed-link" href="' + View.esc(url) + '" data-external="true">' + content + '</a>' : '<div class="feed-link">' + content + '</div>') + '</li>';
  }).join('') + '</ul>';
}

function renderFooter() {
  const sources = [state.summary, state.heat, state.plugins, state.media];
  const errors = sources.map((source) => source.error).filter(Boolean);
  const stale = sources.some((source) => source.data && source.data.stale);
  const partial = Boolean(state.heat.data && state.heat.data.partial);
  let label = 'DSH 已连接 · ' + (aiAuto ? 5 : 4) + ' 个数据源';
  let tone = 'ok';
  if (errors.length === sources.length) { label = 'DSH 数据连接异常'; tone = 'bad'; }
  else if (errors.length || partial) { label = '部分模块数据异常'; tone = 'warn'; }
  else if (stale) { label = '缓存快照 · 数据可能已过期'; tone = 'warn'; }
  refs.connection.dataset.state = tone;
  refs.connection.textContent = label;
  const times = sources.map((source) => source.data && source.data.fetchedAt)
    .concat(state.aiTopics.data ? [state.aiTopics.data.fetchedAt] : [])
    .filter(Number.isFinite);
  if (times.length) {
    refs.updated.textContent = '更新于 ' + new Date(Math.max(...times)).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' });
  } else {
    refs.updated.textContent = refreshing ? '正在读取数据' : '';
  }
}

function scaleSkin() {
  if (!skinViewport || refs.skinStage.hidden) return;
  const availableWidth = Math.max(1, refs.skinStage.clientWidth - 24);
  const availableHeight = Math.max(1, refs.skinStage.clientHeight - 24);
  const scale = Math.min(availableWidth / skinViewport.width, availableHeight / skinViewport.height);
  refs.skinMount.style.width = skinViewport.width + 'px';
  refs.skinMount.style.height = skinViewport.height + 'px';
  refs.skinMount.style.transform = 'translate(-50%, -50%) scale(' + scale.toFixed(4) + ')';
}

function opaqueSkinPanel(value) {
  const match = String(value || '').match(/^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)$/i);
  if (!match) return value || '#0a0e15';
  const alpha = match[4] === undefined ? 1 : Number(match[4]);
  const base = [10, 14, 21];
  const rgb = [1, 2, 3].map((index) => Math.round(Number(match[index]) * alpha + base[index - 1] * (1 - alpha)));
  return 'rgb(' + rgb.join(', ') + ')';
}

function applySkinChrome(pack) {
  const names = ['--skin-chrome-bg', '--skin-chrome-menu-bg', '--skin-chrome-border', '--skin-chrome-text', '--skin-chrome-muted', '--skin-chrome-accent'];
  if (!pack) {
    names.forEach((name) => refs.dashboard.style.removeProperty(name));
    return;
  }
  const theme = pack.skin.theme || {};
  const values = [theme.panel, opaqueSkinPanel(theme.panel || theme.raised), theme.border, theme.text, theme.muted, theme.accent];
  names.forEach((name, index) => {
    if (values[index]) refs.dashboard.style.setProperty(name, values[index]);
  });
}

function renderSkin() {
  if (skinId === 'classic' || !skinPack) return;
  const result = window.SkinRuntime.render(skinPack.skin, {
    summary: state.summary,
    heat: state.heat,
    plugins: state.plugins,
    media: state.media,
    aiTopics: { ...state.aiTopics, auto: aiAuto },
    feedTab,
    feed: { loading: false, data: { items: (state.heat.data && state.heat.data.feed) || [] }, error: null },
  }, { assetBase: skinPack.assetBase });
  let style = document.getElementById('skin-runtime-style');
  if (!style) {
    style = document.createElement('style');
    style.id = 'skin-runtime-style';
    document.head.appendChild(style);
  }
  style.textContent = result.css;
  refs.skinMount.innerHTML = result.html;
  skinViewport = result.viewport;
  requestAnimationFrame(scaleSkin);
}

async function setSkin(id) {
  const next = ['qingxiao', 'qiyu'].includes(id) ? id : 'classic';
  refs.skinSelect.disabled = true;
  try {
    if (next === 'classic') {
      skinId = 'classic';
      skinPack = null;
      skinViewport = null;
      refs.dashboard.classList.remove('skin-mode');
      applySkinChrome(null);
      refs.grid.hidden = false;
      refs.skinStage.hidden = true;
      refs.skinMount.innerHTML = '';
      await window.companion.resizeWindow(840, 620);
    } else {
      const pack = await window.companion.loadSkin(next);
      skinId = next;
      skinPack = pack;
      refs.dashboard.classList.add('skin-mode');
      applySkinChrome(pack);
      refs.grid.hidden = true;
      refs.skinStage.hidden = false;
      renderSkin();
      await window.companion.resizeWindow(1280, 800);
      requestAnimationFrame(() => requestAnimationFrame(scaleSkin));
    }
    refs.skinSelect.value = skinId;
    try { localStorage.setItem('dsh.status.dashboard.skin', skinId); } catch {}
  } catch (error) {
    refs.skinSelect.value = skinId;
    refs.updated.textContent = '皮肤加载失败 · ' + String(error.message || error);
  } finally {
    refs.skinSelect.disabled = false;
  }
}

function renderAll() {
  renderKpi();
  renderComponents();
  renderTrend();
  renderHeat();
  renderTopics();
  renderFeed();
  renderFooter();
  renderSkin();
}

function setPinned(value) {
  pinned = Boolean(value);
  refs.pin.setAttribute('aria-pressed', String(pinned));
  refs.pin.textContent = pinned ? '已置顶' : '置顶';
  window.companion.setAlwaysOnTop(pinned);
  try { localStorage.setItem('dsh.status.dashboard.pinned', String(pinned)); } catch {}
}

refs.refresh.addEventListener('click', () => load(true));
refs.editor.addEventListener('click', async () => {
  refs.editor.disabled = true;
  try {
    await window.companion.openWindow('editor');
  } catch (error) {
    refs.updated.textContent = '皮肤编辑器打开失败 · ' + String(error.message || error);
  } finally {
    refs.editor.disabled = false;
  }
});
refs.skinSelect.addEventListener('change', () => setSkin(refs.skinSelect.value));
refs.pin.addEventListener('click', () => setPinned(!pinned));
document.getElementById('close').addEventListener('click', () => window.companion.close());
document.getElementById('minimize').addEventListener('click', () => window.companion.minimize());
refs.aiTopics.addEventListener('click', toggleAiTopics);
document.querySelectorAll('[data-feed]').forEach((button) => {
  button.addEventListener('click', () => setFeedTab(button.dataset.feed));
});
document.querySelectorAll('[data-range]').forEach((button) => {
  button.addEventListener('click', () => {
    range = button.dataset.range;
    document.querySelectorAll('[data-range]').forEach((item) => item.setAttribute('aria-pressed', String(item === button)));
    renderTrend();
  });
});
document.addEventListener('click', (event) => {
  const skinFeed = event.target.closest('[data-sr-feed]');
  if (skinFeed) {
    event.preventDefault();
    setFeedTab(skinFeed.dataset.srFeed);
    return;
  }
  if (event.target.closest('[data-sr-ai-topics]')) {
    event.preventDefault();
    toggleAiTopics();
    return;
  }
  const link = event.target.closest('a[data-external]');
  if (!link) return;
  event.preventDefault();
  const url = View.safeUrl(link.getAttribute('href'));
  if (url) window.companion.openExternal(url);
});
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') window.companion.close();
  if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'r') load(true);
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) load(false);
});

try { setPinned(localStorage.getItem('dsh.status.dashboard.pinned') === 'true'); } catch { setPinned(false); }
new ResizeObserver(scaleSkin).observe(refs.skinStage);
let savedSkin = 'classic';
try { savedSkin = localStorage.getItem('dsh.status.dashboard.skin') || 'classic'; } catch {}
if (savedSkin !== 'classic') setSkin(savedSkin);
load(false);
setInterval(() => { if (!document.hidden) load(false); }, 5 * 60_000);

