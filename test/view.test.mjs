import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../companion/shared/view-utils.js', import.meta.url), 'utf8');
const context = { module: { exports: {} }, exports: {}, URL, Date };
vm.runInNewContext(source, context, { filename: 'view-utils.js' });
const View = context.module.exports;

function fixture() {
  return {
    overall: 'degraded',
    items: [{ type: 'section', section: { components: [
      { name: 'API', title: 'API 服务', status: 'operational', uptime: 99.99, bars: [0, 0, 1] },
      { name: 'Search', title: '搜索服务', status: 'degraded', uptime: 99.72, bars: [0, 1, 2] },
    ] } }],
  };
}

test('status tones stay consistent across launcher and dashboard', () => {
  assert.equal(View.statusInfo('operational').tone, 'ok');
  assert.equal(View.statusInfo('degraded').tone, 'warn');
  assert.equal(View.statusInfo('partial_outage').tone, 'bad');
  assert.equal(View.statusInfo('unexpected').label, '状态未知');
});

test('summary model flattens components and computes shared metrics', () => {
  const model = View.summaryModel(fixture(), { heat: { score: 72, label: '沸腾' } });
  assert.equal(model.online, 1);
  assert.equal(model.total, 2);
  assert.ok(Math.abs(model.uptime - 99.855) < 1e-9);
  assert.equal(model.heat, 72);
  assert.equal(model.heatLabel, '沸腾');
});

test('external URLs reject executable and relative targets', () => {
  assert.equal(View.safeUrl('https://example.com/a?b=1'), 'https://example.com/a?b=1');
  assert.equal(View.safeUrl('javascript:alert(1)'), '');
  assert.equal(View.safeUrl('file:///C:/Windows/win.ini'), '');
  assert.equal(View.safeUrl('/relative'), '');
});

test('relative time and escaping protect rendered labels', () => {
  const now = Date.UTC(2026, 10, 28, 12);
  assert.equal(View.formatRelative(now - 30_000, now), '刚刚');
  assert.equal(View.formatRelative(now - 3_600_000, now), '1 小时前');
  assert.equal(View.esc('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;');
});
