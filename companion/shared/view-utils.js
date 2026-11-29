(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.DshView = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var STATUS = {
    operational: { label: '运行正常', tone: 'ok' },
    degraded: { label: '性能波动', tone: 'warn' },
    maintenance: { label: '计划维护', tone: 'warn' },
    partial_outage: { label: '部分中断', tone: 'bad' },
    full_outage: { label: '服务中断', tone: 'bad' },
    outage: { label: '服务中断', tone: 'bad' },
    unknown: { label: '状态未知', tone: 'idle' },
  };

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }

  function componentsOf(summary) {
    var source = summary && typeof summary === 'object' ? summary : {};
    var out = [];
    (source.items || []).forEach(function (item) {
      if (item && item.type === 'section' && item.section && Array.isArray(item.section.components)) {
        out = out.concat(item.section.components);
      } else if (item && item.component) {
        out.push(item.component);
      }
    });
    if (!out.length && Array.isArray(source.components)) out = source.components;
    return out.filter(Boolean);
  }

  function statusInfo(status) {
    return STATUS[status] || STATUS.unknown;
  }

  function toneOf(status) {
    return statusInfo(status).tone;
  }

  function scoreOf(heat) {
    var value = heat && typeof heat === 'object'
      ? (heat.heat && heat.heat.score != null ? heat.heat.score : heat.score)
      : heat;
    var number = Number(value);
    return Number.isFinite(number) ? Math.max(0, Math.min(100, number)) : null;
  }

  function averageUptime(summary) {
    var components = componentsOf(summary);
    if (!components.length) return null;
    var values = components.map(function (component) { return Number(component.uptime); }).filter(Number.isFinite);
    if (!values.length) return null;
    return values.reduce(function (sum, value) { return sum + value; }, 0) / values.length;
  }

  function formatNumber(value, digits) {
    var number = Number(value);
    if (!Number.isFinite(number)) return '—';
    return number.toLocaleString('zh-CN', {
      minimumFractionDigits: digits == null ? 0 : digits,
      maximumFractionDigits: digits == null ? 2 : digits,
    });
  }

  function formatRelative(at, now) {
    var time = Number(at);
    if (!Number.isFinite(time) || time <= 0) return '时间未知';
    var diff = Math.max(0, (now || Date.now()) - time);
    if (diff < 60_000) return '刚刚';
    if (diff < 3_600_000) return Math.floor(diff / 60_000) + ' 分钟前';
    if (diff < 86_400_000) return Math.floor(diff / 3_600_000) + ' 小时前';
    if (diff < 7 * 86_400_000) return Math.floor(diff / 86_400_000) + ' 天前';
    var date = new Date(time);
    return (date.getMonth() + 1) + '/' + date.getDate();
  }

  function safeUrl(value) {
    try {
      var url = new URL(String(value || ''));
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : '';
    } catch {
      return '';
    }
  }

  function summaryModel(summary, heat) {
    var components = componentsOf(summary);
    var online = components.filter(function (component) { return component.status === 'operational'; }).length;
    var info = statusInfo(summary && summary.overall);
    return {
      status: info,
      online: online,
      total: components.length,
      uptime: averageUptime(summary),
      heat: scoreOf(heat),
      heatLabel: heat && heat.heat && heat.heat.label || '',
    };
  }

  return {
    STATUS: STATUS,
    esc: esc,
    componentsOf: componentsOf,
    statusInfo: statusInfo,
    toneOf: toneOf,
    scoreOf: scoreOf,
    averageUptime: averageUptime,
    formatNumber: formatNumber,
    formatRelative: formatRelative,
    safeUrl: safeUrl,
    summaryModel: summaryModel,
  };
});
