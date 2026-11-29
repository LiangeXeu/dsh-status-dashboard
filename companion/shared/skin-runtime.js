/* DSH Skin Runtime 2 — shared by the transparent window and editor. */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.SkinRuntime = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var FORMAT = 'dshskin/2';

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function num(value, fallback) {
    var n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
  }

  function merge(base, extra) {
    var out = clone(base);
    Object.keys(extra || {}).forEach(function (key) {
      var value = extra[key];
      if (value && typeof value === 'object' && !Array.isArray(value)) {
        out[key] = merge(out[key] && typeof out[key] === 'object' ? out[key] : {}, value);
      } else {
        out[key] = value;
      }
    });
    return out;
  }

  function defaultSkin() {
    return {
      format: FORMAT,
      id: 'irregular-hud',
      name: '异形状态面板',
      version: 1,
      canvas: { width: 1920, height: 1080 },
      viewport: { left: 180, top: 180, right: 180, bottom: 180 },
      window: {
        clipPath: 'polygon(3% 5%, 24% 5%, 27% 1.8%, 47% 1.8%, 50% 4%, 72% 4%, 75% 1.5%, 97% 1.5%, 99% 7%, 99% 91%, 96% 96%, 76% 96%, 73% 99%, 49% 99%, 46% 95%, 24% 95%, 21% 98%, 4% 98%, 1% 93%, 1% 8%)',
        background: '#07131f',
        drag: { x: 70, y: 42, w: 900, h: 74 }
      },
      theme: {
        bg: '#07131f',
        panel: 'rgba(9, 27, 43, 0.92)',
        raised: 'rgba(18, 47, 70, 0.94)',
        border: 'rgba(120, 205, 242, 0.42)',
        divider: 'rgba(120, 205, 242, 0.16)',
        text: '#e8f7ff',
        muted: '#82a9bd',
        accent: '#77ddff',
        ok: '#69d6a4',
        warn: '#f2c14e',
        bad: '#ff6b7a',
        font: '"Segoe UI Variable Text", "Segoe UI", "Microsoft YaHei", sans-serif',
        fontSize: 20
      },
      layers: [
        {
          id: 'frame', type: 'frame', name: '九宫格外框', x: 0, y: 0, w: 1920, h: 1080, z: 1,
          src: 'assets/frame.svg', opacity: 1,
          nineSlice: { enabled: true, slice: [42, 42, 42, 42], repeat: 'stretch' }
        },
        {
          id: 'top-accent', type: 'shape', name: '顶部高光', shape: 'rect',
          x: 150, y: 58, w: 760, h: 5, z: 2, fill: '#77ddff', opacity: 0.8
        },
        {
          id: 'title', type: 'text', name: '标题', text: 'DEEPSEEK / 运行监控',
          x: 150, y: 86, w: 980, h: 58, z: 3, fontSize: 34, fontWeight: 650,
          color: '#e8f7ff', letterSpacing: 3
        },
        {
          id: 'kpi', type: 'module', name: '核心指标', module: 'kpi',
          x: 110, y: 180, w: 1700, h: 190, z: 4, hit: true,
          config: { title: '核心指标', showHeat: true, showSentiment: true }
        },
        {
          id: 'status', type: 'module', name: '组件矩阵', module: 'status',
          x: 110, y: 400, w: 1010, h: 500, z: 4, hit: true,
          shape: 'polygon(0 22px, 22px 0, 100% 0, 100% calc(100% - 22px), calc(100% - 22px) 100%, 0 100%)',
          config: { title: '组件矩阵', limit: 8, showBars: true }
        },
        {
          id: 'heat', type: 'module', name: '热度与趋势', module: 'heat',
          x: 1150, y: 400, w: 660, h: 500, z: 4, hit: true,
          shape: 'polygon(0 22px, 22px 0, 100% 0, 100% calc(100% - 22px), calc(100% - 22px) 100%, 0 100%)',
          config: { title: '热度与趋势', showTrend: true, showSentiment: true }
        },
        {
          id: 'topics', type: 'module', name: '话题推荐', module: 'topics',
          x: 110, y: 930, w: 820, h: 104, z: 4, hit: true,
          config: { title: '话题推荐', limit: 3, compact: true }
        },
        {
          id: 'feed', type: 'module', name: '实时信息流', module: 'feed',
          x: 960, y: 930, w: 850, h: 104, z: 4, hit: true,
          config: { title: '实时信息流', limit: 3, compact: true }
        },
        {
          id: 'art', type: 'decoration', name: '越界晶体装饰', placement: 'front',
          x: 1510, y: -150, w: 500, h: 930, z: 30, src: 'assets/decoration.svg',
          opacity: 0.96, hit: true
        }
      ]
    };
  }

  function normalizeSkin(input) {
    var skin = merge(defaultSkin(), input || {});
    skin.format = FORMAT;
    skin.canvas = skin.canvas || { width: 1920, height: 1080 };
    skin.viewport = skin.viewport || { left: 0, top: 0, right: 0, bottom: 0 };
    skin.layers = Array.isArray(skin.layers) ? skin.layers : [];
    skin.layers.forEach(function (layer, index) {
      layer.id = layer.id || 'layer-' + index;
      layer.type = layer.type || 'shape';
      layer.x = num(layer.x, 0);
      layer.y = num(layer.y, 0);
      layer.w = num(layer.w, 100);
      layer.h = num(layer.h, 100);
      layer.z = num(layer.z, index + 1);
      layer.opacity = clamp(num(layer.opacity, 1), 0, 1);
    });
    return skin;
  }

  function validateSkin(skin) {
    var errors = [];
    var warnings = [];
    if (!skin || typeof skin !== 'object') return { ok: false, errors: ['皮肤配置为空'], warnings: warnings };
    if (skin.format && skin.format !== FORMAT) errors.push('不支持的皮肤格式：' + skin.format + '（需要 ' + FORMAT + '）');
    if (!skin.canvas || !Number.isFinite(Number(skin.canvas.width)) || !Number.isFinite(Number(skin.canvas.height))) {
      errors.push('canvas.width / canvas.height 必须是数字');
    }
    if (!Array.isArray(skin.layers)) errors.push('layers 必须是数组');
    else {
      var ids = {};
      skin.layers.forEach(function (layer, index) {
        var tag = 'layers[' + index + ']';
        if (!layer.id) errors.push(tag + ' 缺少 id');
        else if (ids[layer.id]) errors.push(tag + ' id 重复：' + layer.id);
        else ids[layer.id] = true;
        if (['frame', 'decoration', 'module', 'shape', 'text'].indexOf(layer.type) < 0) errors.push(tag + ' 未知类型：' + layer.type);
        if ([layer.x, layer.y, layer.w, layer.h].some(function (v) { return !Number.isFinite(Number(v)); })) errors.push(tag + ' 位置和尺寸必须是数字');
        if (layer.type === 'module' && !layer.module) errors.push(tag + ' 缺少 module');
      });
    }
    return { ok: errors.length === 0, errors: errors, warnings: warnings };
  }

  function serialize(skin) {
    return JSON.stringify({ format: FORMAT, exportedAt: new Date().toISOString(), skin: normalizeSkin(skin) }, null, 2);
  }

  function deserialize(text) {
    var parsed = JSON.parse(text);
    if (parsed.format !== FORMAT) throw new Error('不是 ' + FORMAT + ' 皮肤文件');
    if (!parsed.skin) throw new Error('皮肤文件缺少 skin 字段');
    return normalizeSkin(parsed.skin);
  }

  function resolveSrc(src, assetBase) {
    if (!src) return '';
    if (/^(data:|https?:|file:)/i.test(src)) return src;
    if (assetBase) {
      try { return new URL(String(src), String(assetBase)).toString(); } catch (_) {}
    }
    return String(assetBase || '').replace(/\/$/, '') + '/' + String(src).replace(/^\//, '');
  }

  function safeUrl(value) {
    try {
      var url = new URL(String(value || ''));
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : '';
    } catch (_) { return ''; }
  }

  function cssValue(value, fallback) {
    var text = String(value == null ? fallback : value).trim();
    return /[;{}]/.test(text) ? String(fallback || 'transparent') : text;
  }

  function cssUrl(value) {
    return "url('" + String(value || '').replace(/'/g, '%27') + "')";
  }

  function themeVars(theme) {
    var t = merge(defaultSkin().theme, theme || {});
    return [
      '--sr-bg:' + t.bg, '--sr-panel:' + t.panel, '--sr-raised:' + t.raised,
      '--sr-border:' + t.border, '--sr-divider:' + t.divider, '--sr-text:' + t.text,
      '--sr-muted:' + t.muted, '--sr-accent:' + t.accent, '--sr-ok:' + t.ok,
      '--sr-warn:' + t.warn, '--sr-bad:' + t.bad, '--sr-font:' + String(t.font || 'sans-serif').replace(/"/g, "'"),
      '--sr-font-size:' + num(t.fontSize, 20) + 'px'
    ].join(';');
  }

  function layerStyle(layer) {
    var style = 'left:' + layer.x + 'px;top:' + layer.y + 'px;width:' + layer.w + 'px;height:' + layer.h + 'px;z-index:' + layer.z + ';opacity:' + layer.opacity + ';';
    if (layer.rotation) style += 'transform:rotate(' + layer.rotation + 'deg);';
    return style;
  }

  function frameStyle(layer) {
    var style = layerStyle(layer);
    var nine = layer.nineSlice || {};
    if (nine.enabled && layer.src) {
      var slice = Array.isArray(nine.slice) ? nine.slice : [32, 32, 32, 32];
      style += 'border-style:solid;border-width:' + slice.join('px ') + 'px;';
      style += 'border-image-source:' + cssUrl(resolveSrc(layer.src, layer.__assetBase)) + ';';
      style += 'border-image-slice:' + slice.join(' ') + ';';
      style += 'border-image-width:' + slice.join('px ') + 'px;';
      style += 'border-image-repeat:' + (nine.repeat || 'stretch') + ';';
      style += 'background:transparent;';
    } else if (layer.src) {
      style += 'background:' + cssUrl(resolveSrc(layer.src, layer.__assetBase)) + ' center/100% 100% no-repeat;';
    }
    return style;
  }

  function unwrap(state) {
    if (!state) return { loading: true, data: null, error: null };
    if (state.data !== undefined || state.loading !== undefined || state.error !== undefined) return state;
    return { loading: false, data: state, error: null };
  }

  function skeleton(lines) {
    var out = '<div class="sr-skeleton">';
    for (var i = 0; i < (lines || 4); i++) out += '<i style="width:' + (54 + (i % 3) * 16) + '%"></i>';
    return out + '</div>';
  }

  function stateBox(state) {
    if (state.loading) return skeleton(5);
    if (state.error) return '<div class="sr-state sr-error">数据未加载 · ' + esc(state.error) + '</div>';
    if (!state.data) return '<div class="sr-state">暂无数据</div>';
    return '';
  }

  function componentsOf(summary) {
    var out = [];
    (summary.items || []).forEach(function (item) {
      if (item.type === 'section' && item.section && item.section.components) out = out.concat(item.section.components);
      else if (item.component) out.push(item.component);
    });
    if (!out.length && Array.isArray(summary.components)) out = summary.components;
    return out;
  }

  function pct(value, digits) {
    var n = Number(value);
    if (!Number.isFinite(n)) return '—';
    return n.toFixed(digits == null ? 2 : digits);
  }

  function toneOf(status) {
    return ({ operational: 'ok', maintenance: 'warn', degraded: 'warn', partial_outage: 'bad', full_outage: 'bad' })[status] || 'idle';
  }

  function renderKpi(state, heatState, cfg) {
    var empty = stateBox(state);
    if (empty) return empty;
    var summary = state.data || {};
    var comps = componentsOf(summary);
    var uptimeValues = comps.map(function (c) { return Number(c.uptime); }).filter(Number.isFinite);
    var uptime = uptimeValues.length ? uptimeValues.reduce(function (sum, value) { return sum + value; }, 0) / uptimeValues.length : null;
    var online = comps.filter(function (c) { return c.status === 'operational'; }).length;
    var overall = ({ operational: '正常', degraded: '波动', partial_outage: '部分中断', full_outage: '中断', maintenance: '维护', unknown: '未知' })[summary.overall] || '未知';
    var heat = unwrap(heatState);
    var heatData = heat.data || {};
    var score = num(heatData.heat && heatData.heat.score != null ? heatData.heat.score : heatData.heat, null);
    var volume = num(heatData.counts && heatData.counts.items, null);
    var sentiment = heatData.sentiment || {};
    var moods = [
      { label: '正面', value: num(sentiment.positive, 0) },
      { label: '中性', value: num(sentiment.neutral, 0) },
      { label: '负面', value: num(sentiment.negative, 0) }
    ].sort(function (a, b) { return b.value - a.value; });
    var mood = moods[0];
    var cells = [
      { label: '运行状态', value: overall, tone: summary.overall === 'operational' ? 'ok' : summary.overall === 'unknown' ? '' : 'bad' },
      { label: '90 天可用率', value: uptime == null ? '—' : pct(uptime), unit: '%', tone: 'ok' },
      { label: '组件在线', value: comps.length ? online + ' / ' + comps.length : '—', tone: online === comps.length ? 'ok' : 'warn' },
      { label: '讨论热度', value: score == null ? '—' : Math.round(score), unit: heatData.heat && heatData.heat.label || '', tone: score == null ? '' : score >= 72 ? 'warn' : 'ok' },
      { label: '24h 声量', value: volume == null ? '—' : volume, unit: '条', tone: 'ok' },
      { label: '情绪倾向', value: mood.label + ' ' + mood.value + '%', tone: mood.label === '负面' ? 'warn' : 'ok' }
    ];
    return '<div class="sr-kpi">' + cells.map(function (cell) {
      return '<div class="sr-kpi-cell" data-tone="' + cell.tone + '"><span>' + esc(cell.label) + '</span><b>' + esc(cell.value) + '<small>' + esc(cell.unit || '') + '</small></b></div>';
    }).join('') + '</div>';
  }

  function renderStatus(state, cfg) {
    var empty = stateBox(state);
    if (empty) return empty;
    var comps = componentsOf(state.data || {});
    if (!comps.length) return '<div class="sr-state">暂无组件</div>';
    if (cfg.sortBySeverity !== false) {
      var rank = { operational: 0, maintenance: 1, degraded: 2, partial_outage: 3, full_outage: 4 };
      comps = comps.slice().sort(function (a, b) { return (rank[b.status] || 0) - (rank[a.status] || 0); });
    }
    comps = comps.slice(0, clamp(num(cfg.limit, 12), 1, 40));
    var rows = '<div class="sr-rows">' + comps.map(function (c) {
      var tone = toneOf(c.status);
      var bars = cfg.showBars === false ? '' : '<span class="sr-bars" title="最近 ' + Math.min((c.bars || []).length, 90) + ' 天状态">' + (c.bars || []).slice(-90).map(function (v) {
        return '<i data-level="' + (Number(v) || 0) + '"></i>';
      }).join('') + '</span>';
      return '<div class="sr-row" data-tone="' + tone + '"><span class="sr-dot"></span><span class="sr-row-name">' + esc(c.title || c.name || '未命名组件') + '</span>' + bars + '<span class="sr-row-num">' + pct(c.uptime) + '<small>%</small></span></div>';
    }).join('') + '</div>';
    var summary = state.data || {};
    var incidents = summary.incidents || [];
    var incident = (summary.activeIncidents && summary.activeIncidents[0]) || incidents[0];
    if (incident) {
      var url = safeUrl(incident.url);
      var label = '最近事件 · ' + (incident.title || '查看详情');
      rows += url
        ? '<a class="sr-incident" href="' + esc(url) + '" data-external="true">' + esc(label) + '</a>'
        : '<div class="sr-incident">' + esc(label) + '</div>';
    }
    return rows;
  }

  function trendSvg(series) {
    if (!series || !series.length) return '<div class="sr-state">暂无趋势</div>';
    var vals = series.map(function (p) { return Number(p.count || p.v || 0) || 0; });
    var max = Math.max.apply(null, vals.concat([1]));
    var W = 600, H = 220, pad = 12;
    var step = (W - pad * 2) / Math.max(1, vals.length - 1);
    var points = vals.map(function (v, i) { return [pad + i * step, H - pad - v / max * (H - pad * 2)]; });
    var d = points.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    var area = d + ' L' + points[points.length - 1][0].toFixed(1) + ' ' + (H - pad) + ' L' + pad + ' ' + (H - pad) + ' Z';
    var grid = '';
    for (var g = 1; g <= 4; g++) {
      var y = pad + (g - 1) * (H - pad * 2) / 3;
      grid += '<line x1="0" y1="' + y + '" x2="' + W + '" y2="' + y + '" class="sr-grid"/>';
    }
    var last = points[points.length - 1];
    var total = vals.reduce(function (sum, value) { return sum + value; }, 0);
    return '<div class="sr-trend-wrap"><div class="sr-trend-summary"><b>' + total + '</b><span>条声量 · 当前 ' + vals[vals.length - 1] + '</span></div>' +
      '<svg class="sr-trend" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none" role="img" aria-label="声量趋势">' + grid + '<path d="' + area + '" class="sr-trend-area"/><path d="' + d + '" class="sr-line"/><circle cx="' + last[0] + '" cy="' + last[1] + '" r="4" class="sr-trend-point"/></svg>' +
      '<div class="sr-chart-axis"><span>起始</span><span>峰值 ' + max + '</span><span>现在</span></div></div>';
  }

  function renderHeat(state, heatState, cfg) {
    var empty = stateBox(state);
    if (empty) return empty;
    var q = state.data || {};
    var scoreValue = num(q.heat && q.heat.score != null ? q.heat.score : q.heat, 0);
    var score = Math.round(clamp(scoreValue, 0, 100));
    var r = 70, c = 2 * Math.PI * r, off = c * (1 - score / 100);
    var ring = '<div class="sr-ring"><svg viewBox="0 0 180 180"><circle cx="90" cy="90" r="' + r + '" class="sr-ring-track"/><circle cx="90" cy="90" r="' + r + '" class="sr-ring-value" stroke-dasharray="' + c.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '"/></svg><div class="sr-ring-label"><b>' + score + '</b><span>' + esc(q.heat && q.heat.label || '热度指数') + '</span></div></div>';
    var series = q.hourly || q.daily || [];
    var trend = cfg.showTrend === false || !series.length ? '' : trendSvg(series);
    var sent = '';
    if (cfg.showSentiment !== false && q.sentiment) {
      var s = q.sentiment;
      var okSources = Array.isArray(q.sources) ? q.sources.filter(function (source) { return source.ok; }).length : 0;
      var allSources = Array.isArray(q.sources) ? q.sources.length : 0;
      sent = '<div class="sr-sent"><div class="sr-sent-bar"><i class="pos" style="width:' + num(s.positive, 0) + '%"></i><i class="neu" style="width:' + num(s.neutral, 0) + '%"></i><i class="neg" style="width:' + num(s.negative, 0) + '%"></i></div><div class="sr-sent-legend"><span>正 ' + num(s.positive, 0) + '%</span><span>中 ' + num(s.neutral, 0) + '%</span><span>负 ' + num(s.negative, 0) + '%</span></div>' +
        '<div class="sr-heat-meta"><span>增速 <b>' + num(q.heat && q.heat.velocity, 0).toFixed(2) + '×</b></span><span>互动 <b>' + num(q.counts && q.counts.engagement, 0) + '</b></span><span>源 <b>' + okSources + '/' + allSources + '</b></span></div></div>';
    }
    return '<div class="sr-heat' + (trend ? '' : ' sr-no-trend') + '">' + ring + trend + sent + '</div>';
  }

  function renderTopics(state, cfg, aiState) {
    var empty = stateBox(state);
    var heat = state.data || {};
    var topics = (heat.topics || []).slice();
    var seen = {};
    topics.forEach(function (topic) { seen[String(topic.label || '').toLowerCase()] = true; });
    var ai = unwrap(aiState);
    (ai.data && ai.data.items || []).forEach(function (item) {
      if (topics.length >= 20) return;
      var label = String(item.title || '').trim();
      if (!label || seen[label.toLowerCase()]) return;
      seen[label.toLowerCase()] = true;
      topics.push({ label: label, count: 1, ai: true, sample: { url: item.url, source: item.domain || 'AI 搜索' } });
    });
    if (topics.length < 20) {
      (heat.feed || []).forEach(function (item) {
        if (topics.length >= 20) return;
        var label = String(item.title || '').trim();
        if (!label || seen[label.toLowerCase()]) return;
        seen[label.toLowerCase()] = true;
        topics.push({ label: label, count: 1, sample: { url: item.url, source: item.source || '信息流' } });
      });
    }
    if (empty && !topics.length) return empty;
    topics = topics.slice(0, clamp(num(cfg.limit, 20), 1, 30));
    if (!topics.length) return '<div class="sr-state">近 7 天暂无可推荐话题</div>';
    var list = '<ul class="sr-list">' + topics.map(function (t, i) {
      var url = safeUrl(t.sample && t.sample.url);
      var content = '<span class="sr-rank">' + String(i + 1).padStart(2, '0') + '</span><span class="sr-list-title">' + esc(t.label || t.title || '') + '</span><span class="sr-list-count" title="' + esc(t.ai ? 'AI 搜索' : (t.sample && t.sample.source) || '话题') + '">×' + num(t.count || t.n, 1) + '</span>';
      return '<li>' + (url ? '<a class="sr-list-item" href="' + esc(url) + '" data-external="true">' + content + '</a>' : '<div class="sr-list-item">' + content + '</div>') + '</li>';
    }).join('') + '</ul>';
    if (ai.error) list += '<div class="sr-note">AI 搜索不可用：' + esc(ai.error) + '</div>';
    else if (ai.loading) list += '<div class="sr-note">正在补充 AI 话题…</div>';
    return list;
  }

  function relativeTime(at) {
    var time = Number(at);
    if (!Number.isFinite(time) || time <= 0) return '';
    var diff = Math.max(0, Date.now() - time);
    if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
    if (diff < 86400000) return Math.floor(diff / 3600000) + ' 小时前';
    if (diff < 7 * 86400000) return Math.floor(diff / 86400000) + ' 天前';
    var date = new Date(time);
    return (date.getMonth() + 1) + '/' + date.getDate();
  }

  function renderFeed(state, cfg, allData, tab) {
    var empty = stateBox(state);
    if (empty) return empty;
    var data = state.data || {};
    var items = tab === 'hn' ? (data.hnFeed || []) : (data.items || data.feed || []);
    var limit = clamp(num(cfg.limit, tab === 'all' ? 14 : 30), 1, 40);
    items = items.slice(0, limit);
    if (!items.length) return '<div class="sr-state">' + (tab === 'all' || tab === 'hn' ? '近 7 天暂无更新' : '近 24 小时暂无更新') + '</div>';
    return '<ul class="sr-feed">' + items.map(function (item) {
      var url = safeUrl(item.url);
      var source = item.sourceName || item.source || item.domain || (item.sources && item.sources[0]) || '';
      var meta = [];
      if (tab === 'plugins') {
        if (item.stars != null) meta.push('★ ' + item.stars);
        if (item.language) meta.push(item.language);
      } else if (Number(item.engagement) > 0) meta.push(item.engagement + ' 互动');
      var content = '<span class="sr-feed-source">' + esc(source) + '</span><span class="sr-feed-title">' + esc(item.title || '') + '</span><span class="sr-feed-meta">' + esc(relativeTime(item.at) + (meta.length ? ' · ' + meta.join(' · ') : '')) + '</span>';
      return '<li>' + (url ? '<a href="' + esc(url) + '" data-external="true">' + content + '</a>' : '<div class="sr-feed-link">' + content + '</div>') + '</li>';
    }).join('') + '</ul>';
  }

  function feedTabsHtml(active) {
    var tabs = [['all', '全部'], ['hn', 'HN'], ['plugins', '插件'], ['media', 'AI 媒体']];
    return '<div class="sr-tabs">' + tabs.map(function (tab) {
      return '<button type="button" data-sr-feed="' + tab[0] + '" aria-pressed="' + (tab[0] === active) + '">' + tab[1] + '</button>';
    }).join('') + '</div>';
  }

  function aiTopicsHtml(aiState) {
    var ai = unwrap(aiState);
    var enabled = Boolean(ai.auto);
    return '<button class="sr-action" type="button" data-sr-ai-topics="true" aria-pressed="' + enabled + '" aria-busy="' + Boolean(ai.loading) + '">' + (ai.loading ? '搜索中' : enabled ? 'AI 自动' : 'AI 搜索') + '</button>';
  }

  function renderModule(layer, data) {
    var cfg = layer.config || {};
    var source = layer.source || ({ kpi: 'summary', status: 'summary', trend: 'heat', heat: 'heat', topics: 'heat', feed: 'feed' })[layer.module] || 'summary';
    var tab = data.feedTab || cfg.tab || 'all';
    if (layer.module === 'feed') {
      if (tab === 'plugins' || tab === 'media') source = tab;
      else if (tab === 'hn') source = 'heat';
    }
    var state = unwrap(data[source]);
    var body = '';
    if (layer.module === 'kpi') body = renderKpi(state, data.heat, cfg);
    else if (layer.module === 'status') body = renderStatus(state, cfg);
    else if (layer.module === 'heat') body = renderHeat(state, data.heat, cfg);
    else if (layer.module === 'trend') {
      var trendEmpty = stateBox(state);
      body = trendEmpty || trendSvg((state.data || {}).hourly || (state.data || {}).daily);
    }
    else if (layer.module === 'topics') body = renderTopics(state, cfg, data.aiTopics);
    else if (layer.module === 'feed') body = renderFeed(state, cfg, data, tab);
    else body = '<div class="sr-state">未知模块：' + esc(layer.module) + '</div>';
    var shape = layer.shape && layer.shape !== 'none' ? 'clip-path:' + cssValue(layer.shape, 'none') + ';' : '';
    var transparent = layer.transparent || cfg.transparent;
    var radius = num(layer.radius, 0);
    var headRight = esc(cfg.subtitle || source.toUpperCase());
    if (layer.module === 'topics') headRight = aiTopicsHtml(data.aiTopics);
    if (layer.module === 'feed') headRight = feedTabsHtml(tab);
    return '<section class="sr-module' + (transparent ? ' sr-module-transparent' : '') + (cfg.compact ? ' sr-module-compact' : '') + '" data-layer-id="' + esc(layer.id) + '" style="' + layerStyle(layer) + shape + 'border-radius:' + radius + 'px">' +
      (cfg.title ? '<header class="sr-module-head"><b>' + esc(cfg.title) + '</b><span class="sr-module-tools">' + headRight + '</span></header>' : '') +
      '<div class="sr-module-body">' + body + '</div></section>';
  }

  function renderLayer(layer, data, assetBase) {
    layer.__assetBase = assetBase;
    if (layer.type === 'module') return renderModule(layer, data);
    if (layer.type === 'frame') return '<div class="sr-frame" data-layer-id="' + esc(layer.id) + '" style="' + frameStyle(layer) + '"></div>';
    if (layer.type === 'decoration') {
      var src = resolveSrc(layer.src, assetBase);
      return '<div class="sr-decoration" data-layer-id="' + esc(layer.id) + '" style="' + layerStyle(layer) + '">' + (src ? '<img src="' + esc(src) + '" alt="">' : '') + '</div>';
    }
    if (layer.type === 'text') {
      return '<div class="sr-text" data-layer-id="' + esc(layer.id) + '" style="' + layerStyle(layer) + ';font-size:' + num(layer.fontSize, 24) + 'px;font-weight:' + num(layer.fontWeight, 500) + ';color:' + esc(layer.color || '#fff') + ';letter-spacing:' + num(layer.letterSpacing, 0) + 'px;">' + esc(layer.text || '') + '</div>';
    }
    var fill = layer.fill || 'rgba(120,205,242,.12)';
    var border = layer.stroke || 'rgba(120,205,242,.42)';
    var radius = layer.shape === 'circle' ? '50%' : num(layer.radius, 0) + 'px';
    var clip = layer.shape === 'polygon' && layer.clipPath ? 'clip-path:' + layer.clipPath + ';' : '';
    return '<div class="sr-shape" data-layer-id="' + esc(layer.id) + '" style="' + layerStyle(layer) + 'background:' + esc(fill) + ';border:1px solid ' + esc(border) + ';border-radius:' + radius + ';' + clip + '"></div>';
  }

  var CSS = [
    '.sr-viewport{position:relative;overflow:visible;transform-origin:0 0;background:transparent;color:var(--sr-text);font-family:var(--sr-font);font-size:var(--sr-font-size)}',
    '.sr-panel{position:absolute;overflow:hidden;background:var(--sr-bg)}',
    '.sr-frame,.sr-decoration,.sr-shape,.sr-text,.sr-module{position:absolute;box-sizing:border-box}',
    '.sr-frame{pointer-events:none}.sr-decoration{overflow:visible;pointer-events:auto}.sr-decoration img{width:100%;height:100%;object-fit:contain;display:block;pointer-events:none}',
    '.sr-text{display:flex;align-items:center;white-space:nowrap}.sr-shape{pointer-events:none}',
    '.sr-module{display:flex;flex-direction:column;padding:20px 24px;background:var(--sr-panel);border:1px solid var(--sr-border);overflow:hidden}',
    '.sr-module-transparent{background:transparent;border-color:transparent}',
    '.sr-module-compact{padding:12px 18px;font-size:.9em}.sr-module-compact .sr-module-head{margin-bottom:6px}',
    '.sr-module-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex:0 0 auto;margin-bottom:12px;color:var(--sr-muted)}',
    '.sr-module-head b{font-size:.76em;letter-spacing:.1em;color:var(--sr-text);white-space:nowrap}.sr-module-head span{font-size:.62em;letter-spacing:.12em}',
    '.sr-module-tools{display:flex;align-items:center;justify-content:flex-end;min-width:0}',
    '.sr-module-body{flex:1;min-height:0;overflow:hidden}',
    '.sr-tabs,.sr-heat-meta{display:flex;align-items:center;gap:4px;flex-wrap:wrap}',
    '.sr-tabs button,.sr-action{padding:4px 7px;border:1px solid var(--sr-border);border-radius:5px;background:var(--sr-raised);color:var(--sr-muted);font:inherit;font-size:.72em;line-height:1;cursor:pointer}',
    '.sr-tabs button[aria-pressed="true"],.sr-action[aria-pressed="true"]{border-color:var(--sr-accent);color:var(--sr-accent)}.sr-action[aria-busy="true"]{animation:srPulse 1.2s ease-in-out infinite}',
    '.sr-kpi{display:grid;grid-template-columns:1.7fr repeat(5,minmax(0,1fr));height:100%;gap:10px}',
    '.sr-kpi-cell{display:flex;flex-direction:column;justify-content:center;gap:8px;min-width:0;padding:0 14px;border-left:1px solid var(--sr-divider)}.sr-kpi-cell:first-child{border-left:0;padding-left:4px}',
    '.sr-kpi-cell span{overflow:hidden;font-size:.64em;color:var(--sr-muted);letter-spacing:.08em;text-overflow:ellipsis;white-space:nowrap}.sr-kpi-cell b{overflow:hidden;font-size:1.6em;line-height:1.05;color:var(--sr-accent);font-weight:650;text-overflow:ellipsis;white-space:nowrap}.sr-kpi-cell:first-child b{font-size:2.25em}',
    '.sr-kpi-cell small{font-size:.42em;margin-left:4px;color:var(--sr-muted)}.sr-kpi-cell[data-tone="ok"] b{color:var(--sr-ok)}.sr-kpi-cell[data-tone="bad"] b{color:var(--sr-bad)}.sr-kpi-cell[data-tone="warn"] b{color:var(--sr-warn)}',
    '.sr-rows{display:flex;flex-direction:column;height:calc(100% - 27px);overflow-y:auto}.sr-row{display:flex;align-items:center;gap:10px;flex:1 0 31px;min-height:31px;border-bottom:1px solid var(--sr-divider)}',
    '.sr-dot{width:8px;height:8px;border-radius:50%;background:var(--sr-muted);flex:0 0 auto}.sr-row[data-tone="ok"] .sr-dot{background:var(--sr-ok)}.sr-row[data-tone="warn"] .sr-dot{background:var(--sr-warn)}.sr-row[data-tone="bad"] .sr-dot{background:var(--sr-bad)}',
    '.sr-row-name{flex:0 1 38%;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sr-row-num{min-width:82px;text-align:right;font-variant-numeric:tabular-nums}.sr-row-num small{color:var(--sr-muted);font-size:.65em;margin-left:2px}',
    '.sr-bars{display:flex;gap:.5px;flex:1;min-width:0;justify-content:flex-end}.sr-bars i{width:2px;height:14px;background:var(--sr-divider)}.sr-bars i[data-level="1"],.sr-bars i[data-level="2"]{background:var(--sr-warn)}.sr-bars i[data-level="3"],.sr-bars i[data-level="4"]{background:var(--sr-bad)}',
    '.sr-incident{display:block;height:27px;line-height:27px;overflow:hidden;color:var(--sr-accent);font-size:.7em;text-decoration:none;text-overflow:ellipsis;white-space:nowrap}',
    '.sr-heat{display:grid;grid-template-columns:minmax(120px,36%) minmax(0,1fr);grid-template-rows:minmax(0,1fr) auto;gap:10px 16px;height:100%}.sr-ring{position:relative;grid-column:1;grid-row:1 / 3;width:min(180px,100%);aspect-ratio:1;align-self:center;justify-self:center}.sr-ring svg{width:100%;height:100%;transform:rotate(-90deg)}',
    '.sr-ring-track,.sr-ring-value{fill:none;stroke-width:11}.sr-ring-track{stroke:var(--sr-divider)}.sr-ring-value{stroke:var(--sr-accent);stroke-linecap:round}.sr-ring-label{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center}.sr-ring-label b{font-size:2.8em;line-height:1}.sr-ring-label span{font-size:.65em;color:var(--sr-muted);margin-top:6px}',
    '.sr-trend-wrap{display:flex;flex-direction:column;grid-column:2;grid-row:1;min-height:0;height:100%}.sr-trend-summary{display:flex;align-items:baseline;gap:8px;flex:0 0 auto}.sr-trend-summary b{color:var(--sr-accent);font-size:1.35em}.sr-trend-summary span{color:var(--sr-muted);font-size:.62em}.sr-trend{width:100%;flex:1;min-height:0}.sr-grid{stroke:var(--sr-divider);stroke-width:1}.sr-trend-area{fill:var(--sr-raised);opacity:.55}.sr-line{fill:none;stroke:var(--sr-accent);stroke-width:3;vector-effect:non-scaling-stroke}.sr-trend-point{fill:var(--sr-accent)}.sr-chart-axis{display:flex;justify-content:space-between;color:var(--sr-muted);font-size:.58em}',
    '.sr-sent{grid-column:2;grid-row:2;min-width:0}.sr-no-trend .sr-sent{grid-column:2;grid-row:1;align-self:center}.sr-sent-bar{display:flex;height:8px;gap:2px;background:var(--sr-divider)}.sr-sent-bar i{display:block}.sr-sent-bar .pos{background:var(--sr-ok)}.sr-sent-bar .neu{background:var(--sr-muted)}.sr-sent-bar .neg{background:var(--sr-bad)}.sr-sent-legend{display:flex;justify-content:space-between;margin-top:5px;font-size:.64em;color:var(--sr-muted)}',
    '.sr-heat-meta{margin-top:7px;color:var(--sr-muted);font-size:.58em}.sr-heat-meta span{padding:3px 5px;border:1px solid var(--sr-divider);border-radius:4px}.sr-heat-meta b{color:var(--sr-text);font-weight:500}',
    '.sr-list,.sr-feed{list-style:none;margin:0;padding:0;height:100%;overflow-y:auto;scrollbar-width:thin;scrollbar-color:var(--sr-border) transparent}.sr-list-item{display:flex;align-items:center;gap:10px;min-height:38px;border-bottom:1px solid var(--sr-divider);color:inherit;text-decoration:none}.sr-rank{color:var(--sr-accent);font-variant-numeric:tabular-nums}.sr-list-title{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sr-list-count{color:var(--sr-muted)}',
    '.sr-feed li{min-height:46px;border-bottom:1px solid var(--sr-divider)}.sr-feed a,.sr-feed-link{display:grid;grid-template-columns:86px minmax(0,1fr) auto;align-items:center;gap:4px 10px;min-height:46px;height:100%;color:inherit;text-decoration:none}.sr-feed-source{font-size:.62em;color:var(--sr-accent);letter-spacing:.06em;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sr-feed-title{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.sr-feed-meta{color:var(--sr-muted);font-size:.6em;white-space:nowrap}',
    '.sr-note{margin-top:6px;color:var(--sr-muted);font-size:.62em}.sr-skeleton{display:flex;flex-direction:column;gap:12px;padding-top:8px}.sr-skeleton i{display:block;height:12px;background:var(--sr-divider);animation:srPulse 1.2s ease-in-out infinite}.sr-state{display:flex;align-items:center;justify-content:center;height:100%;color:var(--sr-muted);font-size:.78em;text-align:center}.sr-error{color:var(--sr-bad)}',
    '@keyframes srPulse{0%,100%{opacity:.45}50%{opacity:1}}'
  ].join('');

  function render(inputSkin, data, options) {
    var skin = normalizeSkin(inputSkin);
    var opts = options || {};
    var validation = validateSkin(skin);
    if (!validation.ok) throw new Error(validation.errors[0]);
    data = data || {};
    var vp = skin.viewport;
    var W = num(skin.canvas.width, 1920), H = num(skin.canvas.height, 1080);
    var vw = W + num(vp.left, 0) + num(vp.right, 0);
    var vh = H + num(vp.top, 0) + num(vp.bottom, 0);
    var sorted = skin.layers.filter(function (l) { return l.visible !== false; }).sort(function (a, b) { return a.z - b.z; });
    var back = sorted.filter(function (l) { return l.type === 'decoration' && l.placement === 'back'; });
    var inside = sorted.filter(function (l) { return l.type !== 'decoration'; });
    var front = sorted.filter(function (l) { return l.type === 'decoration' && l.placement !== 'back'; });
    var renderOne = function (layer) {
      if (layer.type === 'decoration') layer = Object.assign({}, layer, { x: num(layer.x, 0) + num(vp.left, 0), y: num(layer.y, 0) + num(vp.top, 0) });
      return renderLayer(layer, data, opts.assetBase);
    };
    var html = '<div class="sr-viewport" style="width:' + vw + 'px;height:' + vh + 'px;' + themeVars(skin.theme) + '">' +
      back.map(renderOne).join('') +
      '<div class="sr-panel" style="left:' + num(vp.left, 0) + 'px;top:' + num(vp.top, 0) + 'px;width:' + W + 'px;height:' + H + 'px;background:' + cssValue(skin.window.background, skin.theme.bg || 'transparent') + ';border-radius:' + num(skin.window.radius, 0) + 'px;clip-path:' + cssValue(skin.window.clipPath || 'none', 'none') + '">' +
      inside.map(renderOne).join('') + '</div>' + front.map(renderOne).join('') + '</div>';
    return { html: html, css: CSS, skin: skin, viewport: { width: vw, height: vh }, panel: { x: num(vp.left, 0), y: num(vp.top, 0), width: W, height: H } };
  }

  function pointInPolygon(x, y, points) {
    var inside = false;
    for (var i = 0, j = points.length - 1; i < points.length; j = i++) {
      var xi = points[i][0], yi = points[i][1];
      var xj = points[j][0], yj = points[j][1];
      var intersect = ((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / ((yj - yi) || 0.000001) + xi);
      if (intersect) inside = !inside;
    }
    return inside;
  }

  function polygonFromClip(clip, w, h) {
    if (!clip || clip === 'none') return [[0, 0], [w, 0], [w, h], [0, h]];
    var match = String(clip).match(/polygon\(([^)]+)\)/i);
    if (!match) return [[0, 0], [w, 0], [w, h], [0, h]];
    return match[1].split(',').map(function (part) {
      var values = part.trim().split(/\s+/);
      var x = values[0].endsWith('%') ? parseFloat(values[0]) / 100 * w : parseFloat(values[0]);
      var y = values[1].endsWith('%') ? parseFloat(values[1]) / 100 * h : parseFloat(values[1]);
      return [x, y];
    }).filter(function (p) { return Number.isFinite(p[0]) && Number.isFinite(p[1]); });
  }

  function hitTest(inputSkin, x, y) {
    var skin = normalizeSkin(inputSkin);
    var vp = skin.viewport;
    var W = num(skin.canvas.width, 1920), H = num(skin.canvas.height, 1080);
    var px = x - num(vp.left, 0), py = y - num(vp.top, 0);
    var drag = skin.window.drag;
    if (drag && px >= drag.x && py >= drag.y && px <= drag.x + drag.w && py <= drag.y + drag.h) return true;
    if (pointInPolygon(px, py, polygonFromClip(skin.window.clipPath, W, H))) return true;
    return skin.layers.some(function (layer) {
      if (!layer.hit) return false;
      var lx = x - num(vp.left, 0), ly = y - num(vp.top, 0);
      return lx >= layer.x && ly >= layer.y && lx <= layer.x + layer.w && ly <= layer.y + layer.h;
    });
  }

  function getLayer(skin, id) {
    return (skin.layers || []).filter(function (layer) { return layer.id === id; })[0] || null;
  }

  return {
    FORMAT: FORMAT,
    defaultSkin: defaultSkin,
    normalizeSkin: normalizeSkin,
    validateSkin: validateSkin,
    serialize: serialize,
    deserialize: deserialize,
    render: render,
    hitTest: hitTest,
    getLayer: getLayer,
    esc: esc,
    safeUrl: safeUrl,
    clone: clone,
    merge: merge,
    CSS: CSS
  };
});
