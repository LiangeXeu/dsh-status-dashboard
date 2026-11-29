import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import vm from 'node:vm';

const source = await readFile(new URL('../companion/shared/skin-runtime.js', import.meta.url), 'utf8');
const context = { module: { exports: {} }, exports: {}, console, URL };
vm.runInNewContext(source, context, { filename: 'skin-runtime.js' });
const Runtime = context.module.exports;

function fixtureState() {
  return {
    summary: {
      loading: false,
      data: {
        items: [{ type: 'section', section: { components: [
          { name: 'API', title: 'API 服务', status: 'operational', uptime: 99.99, bars: [0, 0, 1] },
          { name: 'Search', title: '搜索服务', status: 'degraded', uptime: 99.72, bars: [0, 1, 2] }
        ] } }]
      },
      error: null
    },
    heat: {
      loading: false,
      data: {
        heat: { score: 72 },
        hourly: [{ at: 1, count: 10 }, { at: 2, count: 20 }],
        sentiment: { positive: 60, neutral: 30, negative: 10 },
        topics: [{ label: '测试话题', count: 12 }]
      },
      error: null
    },
    feed: {
      loading: false,
      data: { items: [{ title: '测试信息', source: 'HN', url: 'https://example.com' }] },
      error: null
    }
  };
}

test('default skin uses dshskin/2 and 1920×1080 canvas', () => {
  const skin = Runtime.defaultSkin();
  assert.equal(skin.format, 'dshskin/2');
  assert.equal(skin.canvas.width, 1920);
  assert.equal(skin.canvas.height, 1080);
  assert.ok(skin.layers.some((layer) => layer.type === 'decoration' && layer.y < 0));
  assert.equal(Runtime.validateSkin(skin).ok, true);
});

test('serialization round-trips a skin', () => {
  const skin = Runtime.defaultSkin();
  skin.name = '往返测试';
  const restored = Runtime.deserialize(Runtime.serialize(skin));
  assert.equal(restored.name, '往返测试');
  assert.equal(restored.layers.length, skin.layers.length);
});

test('render keeps front decoration outside the clipped panel', () => {
  const result = Runtime.render(Runtime.defaultSkin(), fixtureState());
  assert.match(result.html, /sr-decoration/);
  assert.match(result.html, /clip-path:polygon/);
  assert.ok(result.viewport.width > result.panel.width);
  assert.ok(result.viewport.height > result.panel.height);
  assert.match(result.html, /left:1690px;top:30px/);
});

test('nine-slice frame emits border-image rules', () => {
  const result = Runtime.render(Runtime.defaultSkin(), fixtureState());
  assert.match(result.html, /border-image-source:url/);
  assert.match(result.html, /border-image-slice:42 42 42 42/);
  assert.match(result.html, /border-image-repeat:stretch/);
});

test('hidden layers are not rendered', () => {
  const skin = Runtime.defaultSkin();
  skin.layers.find((layer) => layer.id === 'title').visible = false;
  const result = Runtime.render(skin, fixtureState());
  assert.doesNotMatch(result.html, /DEEPSEEK \/ 运行监控/);
});

test('hit testing covers panel and overflowing decoration', () => {
  const skin = Runtime.defaultSkin();
  assert.equal(Runtime.hitTest(skin, 500, 500), true);
  assert.equal(Runtime.hitTest(skin, 1750, 80), true);
  assert.equal(Runtime.hitTest(skin, 10, 10), false);
});

test('modules render data and loading skeletons', () => {
  const loaded = Runtime.render(Runtime.defaultSkin(), fixtureState());
  assert.match(loaded.html, /API 服务/);
  assert.match(loaded.html, /测试话题/);
  assert.match(loaded.html, /测试信息/);
  const loading = Runtime.render(Runtime.defaultSkin(), {});
  assert.match(loading.html, /sr-skeleton/);
});

test('runtime keeps six KPIs, full history and the active incident', () => {
  const data = fixtureState();
  const component = data.summary.data.items[0].section.components[0];
  component.bars = Array.from({ length: 120 }, (_, index) => index % 7);
  data.summary.data.overall = 'operational';
  data.summary.data.incidents = [{ title: '历史事件', url: 'https://example.com/history' }];
  data.summary.data.activeIncidents = [{ title: '当前事件', url: 'https://example.com/active' }];
  const html = Runtime.render(Runtime.defaultSkin(), data).html;
  assert.equal((html.match(/class="sr-kpi-cell"/g) || []).length, 6);
  for (const label of ['运行状态', '90 天可用率', '组件在线', '讨论热度', '24h 声量', '情绪倾向']) {
    assert.match(html, new RegExp(label));
  }
  assert.match(html, /title="最近 90 天状态"/);
  assert.equal((html.match(/data-level=/g) || []).length > 90, true);
  assert.match(html, /当前事件/);
  assert.doesNotMatch(html, /历史事件/);
});

test('feed tabs select sources without overriding an explicit all-feed source', () => {
  const data = fixtureState();
  data.plugins = { loading: false, error: null, data: { items: [{ title: '插件信息', source: 'GitHub' }] } };
  data.media = { loading: false, error: null, data: { items: [{ title: '媒体信息', source: 'AI Media' }] } };
  data.heat.data.hnFeed = [{ title: 'HN 信息', source: 'HN' }];
  const skin = Runtime.defaultSkin();
  const feedLayer = skin.layers.find((layer) => layer.module === 'feed');
  feedLayer.source = 'feed';
  for (const [tab, title] of [['all', '测试信息'], ['hn', 'HN 信息'], ['plugins', '插件信息'], ['media', '媒体信息']]) {
    const html = Runtime.render(skin, { ...data, feedTab: tab }).html;
    assert.match(html, new RegExp(title));
  }
});

test('topics always use list items for linked and unlinked entries', () => {
  const data = fixtureState();
  data.heat.data.topics = [
    { label: '链接话题', count: 2, sample: { url: 'https://example.com/topic' } },
    { label: '纯文本话题', count: 1 },
  ];
  const html = Runtime.render(Runtime.defaultSkin(), data).html;
  assert.match(html, /<li><a class="sr-list-item"[^>]*>.*链接话题.*<\/a><\/li>/);
  assert.match(html, /<li><div class="sr-list-item">.*纯文本话题.*<\/div><\/li>/);
  assert.doesNotMatch(html, /<ul class="sr-list"><(?:a|div)/);
});

test('invalid format is rejected', () => {
  assert.throws(() => Runtime.deserialize(JSON.stringify({ format: 'dshskin/1', skin: Runtime.defaultSkin() })), /dshskin\/2/);
});

test('geometric example skins validate and render distinct layouts', async () => {
  const qingxiao = Runtime.normalizeSkin(JSON.parse(await readFile(new URL('../companion/examples/qingxiao-geometric.json', import.meta.url), 'utf8')));
  const qiyu = Runtime.normalizeSkin(JSON.parse(await readFile(new URL('../companion/examples/qiyu-geometric.json', import.meta.url), 'utf8')));
  assert.equal(Runtime.validateSkin(qingxiao).ok, true);
  assert.equal(Runtime.validateSkin(qiyu).ok, true);
  const left = Runtime.render(qingxiao, fixtureState());
  const right = Runtime.render(qiyu, fixtureState());
  assert.match(left.html, /清宵 \/ 运行监控/);
  assert.match(right.html, /绮羽 \/ 运行监控/);
  assert.notEqual(left.html, right.html);
});

test('qingxiao and qiyu presets keep transparency and distinct silhouettes', async () => {
  const qingxiao = Runtime.normalizeSkin(JSON.parse(await readFile(new URL('../companion/presets/qingxiao/skin.json', import.meta.url), 'utf8')));
  const qiyu = Runtime.normalizeSkin(JSON.parse(await readFile(new URL('../companion/presets/qiyu/skin.json', import.meta.url), 'utf8')));
  assert.equal(Runtime.validateSkin(qingxiao).ok, true);
  assert.equal(Runtime.validateSkin(qiyu).ok, true);
  for (const skin of [qingxiao, qiyu]) {
    assert.equal(skin.version, 3);
    assert.equal(skin.canvas.width, 1600);
    assert.equal(skin.canvas.height, 1000);
    assert.equal(skin.window.background, 'transparent');
  }
  assert.equal(qingxiao.window.background, 'transparent');
  assert.equal(qiyu.window.background, 'transparent');
  assert.match(qingxiao.window.clipPath, /^polygon/);
  assert.match(qiyu.window.clipPath, /^polygon/);
  assert.notEqual(qingxiao.window.clipPath, qiyu.window.clipPath);
  const left = Runtime.render(qingxiao, fixtureState(), { assetBase: 'file:///skins/qingxiao/' });
  const right = Runtime.render(qiyu, fixtureState(), { assetBase: 'file:///skins/qiyu/' });
  assert.match(left.html, /清宵 · 星潮运行监控/);
  assert.match(right.html, /绮羽 · 星晶运行监控/);
  assert.match(left.html, /file:\/\/\/skins\/qingxiao\/frame\.svg/);
  assert.match(left.html, /file:\/\/\/skins\/qingxiao\/ornament\.svg/);
  assert.match(right.html, /file:\/\/\/skins\/qiyu\/frame\.svg/);
  assert.match(right.html, /file:\/\/\/skins\/qiyu\/ornament\.svg/);
  assert.doesNotMatch(left.html, /assets\/bg\.(?:png|jpg)/);
  assert.doesNotMatch(right.html, /assets\/bg\.(?:png|jpg)/);
  assert.match(left.html, /background:transparent/);
  assert.match(right.html, /clip-path:polygon/);
  assert.doesNotMatch(right.html, /style="[^"]*url\("/);
  assert.match(right.html, /border-image-source:url\('/);
  assert.doesNotMatch(right.html, /--sr-font:"/);
});

test('public presets contain only original vector assets', async () => {
  const files = (await readdir(new URL('../companion/presets/', import.meta.url), { recursive: true })).map((file) => file.replaceAll('\\', '/'));
  assert.equal(files.some((file) => /\.(?:png|jpe?g|webp)$/i.test(file)), false);
  assert.equal(files.some((file) => file.endsWith('qingxiao/frame.svg')), true);
  assert.equal(files.some((file) => file.endsWith('qiyu/ornament.svg')), true);
});

test('skin mode removes opaque shell and conventional chrome', async () => {
  const css = await readFile(new URL('../companion/renderer/dashboard/dashboard.css', import.meta.url), 'utf8');
  const shell = css.match(/\.dashboard\.skin-mode\s*\{([^}]+)\}/)?.[1] || '';
  assert.match(shell, /background:\s*transparent/);
  assert.match(shell, /border:\s*0/);
  assert.match(shell, /overflow:\s*visible/);
  assert.match(css, /\.dashboard\.skin-mode \.brand\s*\{[^}]*visibility:\s*hidden/);
  assert.match(css, /\.dashboard\.skin-mode \.skin-stage\s*\{[^}]*background:\s*transparent/);
  assert.match(css, /\.dashboard\.skin-mode footer\s*\{[^}]*pointer-events:\s*none/);
});

test('dashboard wires all free sources, paid-search opt-in and four feed tabs', async () => {
  const js = await readFile(new URL('../companion/renderer/dashboard/dashboard.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../companion/renderer/dashboard/dashboard.html', import.meta.url), 'utf8');
  for (const route of ['/summary', '/heat', '/github-plugins', '/ai-feed', '/ai-topics']) {
    assert.match(js, new RegExp(route.replaceAll('/', '\\/')));
  }
  assert.match(js, /if \(aiAuto &&/);
  assert.match(js, /AI_TOPIC_REFRESH_MS = 30 \* 60_000/);
  for (const tab of ['all', 'hn', 'plugins', 'media']) {
    assert.match(html, new RegExp('data-feed="' + tab + '"'));
  }
});

test('preset layouts preserve readable module sizes and safe control space', async () => {
  for (const name of ['qingxiao', 'qiyu']) {
    const skin = JSON.parse(await readFile(new URL('../companion/presets/' + name + '/skin.json', import.meta.url), 'utf8'));
    assert.equal(skin.window.background, 'transparent');
    assert.ok(skin.viewport.top >= 54);
    assert.ok(skin.viewport.bottom >= 29);
    assert.ok(Number(skin.theme.fontSize) >= 16);
    for (const layer of skin.layers.filter((item) => item.type === 'module')) {
      assert.ok(Number(layer.h) >= (['topics', 'feed'].includes(layer.module) ? 140 : 120), name + ':' + layer.module);
    }
  }
});

test('qiyu decorative frames stay outside module content bounds', async () => {
  const skin = JSON.parse(await readFile(new URL('../companion/presets/qiyu/skin.json', import.meta.url), 'utf8'));
  const modules = skin.layers.filter((layer) => layer.type === 'module');
  const frames = skin.layers.filter((layer) => layer.type === 'frame');
  assert.equal(frames.length, modules.length);
  for (const module of modules) {
    const frame = frames.find((layer) => layer.id === module.id + '-frame');
    assert.ok(frame, module.id);
    assert.ok(frame.x <= module.x - 12 && frame.y <= module.y - 12);
    assert.ok(frame.x + frame.w >= module.x + module.w + 12);
    assert.ok(frame.y + frame.h >= module.y + module.h + 12);
  }
});

test('runtime only emits safe external links and accepts heat feed fallback', () => {
  const data = fixtureState();
  data.heat.data.feed = [
    { title: '安全外链', source: 'HN', url: 'https://example.com/news' },
    { title: '危险协议', source: 'X', url: 'javascript:alert(1)' },
  ];
  const skin = Runtime.defaultSkin();
  skin.layers.find((layer) => layer.module === 'feed').source = 'heat';
  const result = Runtime.render(skin, data);
  assert.match(result.html, /href="https:\/\/example.com\/news" data-external="true"/);
  assert.doesNotMatch(result.html, /javascript:/);
  assert.match(result.html, /安全外链/);
});
