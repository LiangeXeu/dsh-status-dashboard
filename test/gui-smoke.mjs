import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { mkdir, readFile, readdir, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { launchCompanion } from '../lib/desktop-launcher.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const electron = process.env.DSH_ELECTRON_PATH || fileURLToPath(new URL('../../../packages/skin-desktop/node_modules/electron/dist/electron.exe', import.meta.url));
const companion = fileURLToPath(new URL('../companion', import.meta.url));
const profile = fileURLToPath(new URL('../.runtime-test-profile', import.meta.url));
const outputDir = fileURLToPath(new URL('../.runtime-test', import.meta.url));
const endpoint = 'http://127.0.0.1:9224';
const realHost = process.env.DSH_GUI_SMOKE_REAL === '1' || process.argv.includes('--real');
process.env.DSH_COMPANION_USER_DATA = profile;
await mkdir(outputDir, { recursive: true });
const now = Date.now();
let summaryCalls = 0;
let heatCalls = 0;
let forcedHeatCalls = 0;

const summary = {
  overall: 'degraded',
  fetchedAt: now,
  items: [{ type: 'section', section: { components: [
    { name: 'API', title: 'API 服务', status: 'operational', uptime: 99.99, bars: [0, 0, 1] },
    { name: 'Search', title: '搜索服务', status: 'degraded', uptime: 99.72, bars: [0, 1, 2] },
    { name: 'Docs', title: '文档服务', status: 'operational', uptime: 100, bars: [0, 0, 0] },
  ] } }],
};
const heat = {
  fetchedAt: now,
  heat: { score: 72, label: '沸腾', velocity: 1.2 },
  sentiment: { positive: 60, neutral: 30, negative: 10 },
  hourly: Array.from({ length: 24 }, (_, index) => ({ at: now - (23 - index) * 3_600_000, count: index + 1 })),
  daily: Array.from({ length: 7 }, (_, index) => ({ at: now - (6 - index) * 86_400_000, count: index + 1 })),
  topics: [{ label: '模型发布', count: 12, sample: { url: 'https://example.com/topic' } }],
  hnFeed: [
    { title: 'HN 开发者讨论', source: 'Hacker News', url: 'https://example.com/hn', at: now - 1_800_000 },
  ],
  feed: [
    { title: 'DeepSeek 新模型发布', source: 'Hacker News', url: 'https://example.com/news', at: now - 600_000 },
    { title: '开发者评测汇总', source: 'GitHub', url: 'https://example.com/review', at: now - 3_600_000 },
  ],
  stale: false,
  partial: false,
};

let server = null;
let port = 0;
if (realHost) {
  const endpointDir = join(tmpdir(), 'dsh-status-bridge');
  const names = (await readdir(endpointDir)).filter((name) => /^endpoint(?:-.*)?\.json$/i.test(name));
  const files = await Promise.all(names.map(async (name) => {
    const file = join(endpointDir, name);
    try { return { file, mtimeMs: (await stat(file)).mtimeMs }; } catch { return null; }
  }));
  const candidates = files.filter(Boolean).sort((a, b) => b.mtimeMs - a.mtimeMs);
  let bridge = null;
  const failures = [];
  for (const candidate of candidates) {
    try {
      const value = JSON.parse(await readFile(candidate.file, 'utf8'));
      if (!value || !value.port || !value.token) throw new Error('endpoint 字段无效');
      if (value.pid) process.kill(value.pid, 0);
      const response = await fetch('http://127.0.0.1:' + value.port + '/dsh-status-2417/health', {
        headers: { authorization: 'Bearer ' + value.token, accept: 'application/json' },
      });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      bridge = value;
      console.log('gui-smoke: real host bridge 127.0.0.1:' + value.port + ' via ' + candidate.file);
      break;
    } catch (error) {
      failures.push(candidate.file + ': ' + String(error.message || error));
    }
  }
  if (!bridge) throw new Error('没有可用的真实宿主 bridge。' + failures.join('；'));
  globalThis.__DSH_STATUS_BRIDGE__ = bridge;
} else {
  server = createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let payload;
    if (url.pathname.endsWith('/summary')) { summaryCalls += 1; payload = { ok: true, data: summary }; }
    else if (url.pathname.endsWith('/heat')) {
      heatCalls += 1;
      if (url.searchParams.get('force') === '1') forcedHeatCalls += 1;
      payload = { ok: true, data: heat };
    } else if (url.pathname.endsWith('/github-plugins')) {
      payload = { ok: true, data: { fetchedAt: now, items: [
        { title: '状态栏插件更新', source: 'GitHub', url: 'https://example.com/plugin', stars: 128, language: 'JavaScript', at: now - 3_600_000 },
      ] } };
    } else if (url.pathname.endsWith('/ai-feed')) {
      payload = { ok: true, data: { fetchedAt: now, items: [
        { title: 'AI 媒体日报', source: 'AI Media', url: 'https://example.com/media', at: now - 7_200_000 },
      ] } };
    } else {
      res.writeHead(404, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'not found' }));
      return;
    }
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(payload));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  port = server.address().port;
}

const env = { ...process.env, DSH_COMPANION_USER_DATA: profile };
delete env.ELECTRON_RUN_AS_NODE;
delete env.ELECTRON_NO_ATTACH_CONSOLE;
const child = spawn(electron, [companion, '--remote-debugging-port=9224'], { env, stdio: ['ignore', 'ignore', 'pipe'] });
child.stderr.on('data', (chunk) => process.stderr.write(chunk));
let childExited = false;
child.once('exit', () => { childExited = true; });

async function targets() {
  return fetch(endpoint + '/json/list').then((response) => response.json());
}

async function waitFor(label, check, timeout = 12_000) {
  const deadline = Date.now() + timeout;
  let lastError;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) return value;
    } catch (error) { lastError = error; }
    await new Promise((resolve) => setTimeout(resolve, 120));
  }
  throw new Error('timeout: ' + label + (lastError ? ' · ' + lastError.message : ''));
}

async function targetByTitle(title) {
  return waitFor(title, async () => (await targets()).find((target) => target.title === title));
}

function connect(target) {
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  const pending = new Map();
  const errors = [];
  let id = 0;
  socket.addEventListener('message', (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) reject(new Error(JSON.stringify(message.error)));
      else resolve(message.result);
    }
    if (message.method === 'Runtime.exceptionThrown') errors.push(message.params);
  });
  return new Promise((resolve, reject) => {
    socket.addEventListener('open', () => resolve({
      targetId: target.id,
      errors,
      close: () => socket.close(),
      send(method, params = {}) {
        return new Promise((resolveCall, rejectCall) => {
          const callId = ++id;
          pending.set(callId, { resolve: resolveCall, reject: rejectCall });
          socket.send(JSON.stringify({ id: callId, method, params }));
        });
      },
    }));
    socket.addEventListener('error', reject);
  });
}

async function evaluate(client, expression) {
  const result = await client.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) throw new Error(JSON.stringify(result.exceptionDetails));
  return result.result.value;
}

async function screenshot(client, name) {
  const result = await client.send('Page.captureScreenshot', { format: 'png', fromSurface: true });
  await writeFile(outputDir + '/' + name + '.png', Buffer.from(result.data, 'base64'));
}

async function windowBounds(client) {
  return evaluate(client, '({ left: window.screenX, top: window.screenY, width: window.outerWidth, height: window.outerHeight })');
}

let launcher;
let dashboard;
let editor;
try {
  console.log('phase3: waiting for launcher');
  await targetByTitle('DSH 悬浮入口');
  console.log('phase3: launching dashboard');
  const launched = await launchCompanion({
    headers: { host: '127.0.0.1:' + port, authorization: 'Bearer smoke-token' },
    socket: { localPort: port },
  }, 'dashboard');
  assert.equal(launched.window, 'dashboard');

  const dashboardTarget = await targetByTitle('DSH 运行监控');
  console.log('phase3: dashboard target ready');
  dashboard = await connect(dashboardTarget);
  await dashboard.send('Runtime.enable');
  await dashboard.send('Page.enable');
  if (realHost) {
    await waitFor('real dashboard summary', () => evaluate(dashboard, 'document.querySelectorAll(".card").length === 6 && !document.querySelector("#kpi-body .skeleton-stack") && !document.querySelector("#kpi-body .state-box[data-error=true]")'), 30_000);
    await waitFor('real dashboard heat', () => evaluate(dashboard, '!document.querySelector("#heat-body .skeleton-stack")'), 100_000);
    assert.equal(await evaluate(dashboard, 'document.querySelectorAll(".card").length'), 6);
    assert.doesNotMatch(await evaluate(dashboard, 'document.getElementById("kpi-body").innerText'), /不可用/);
    assert.doesNotMatch(await evaluate(dashboard, 'document.getElementById("heat-body").innerText'), /不可用/);
  } else {
    await waitFor('dashboard data', () => evaluate(dashboard, 'document.body.innerText.includes("API 服务") && document.body.innerText.includes("DeepSeek 新模型发布")'));
    assert.equal(await evaluate(dashboard, 'document.querySelectorAll(".card").length'), 6);
    assert.match(await evaluate(dashboard, 'document.getElementById("kpi-body").innerText'), /99\.90%/);
    assert.match(await evaluate(dashboard, 'document.getElementById("heat-body").innerText'), /72/);
    assert.equal(await evaluate(dashboard, 'document.querySelector(".topic-link").getAttribute("href")'), 'https://example.com/topic');
    assert.equal(await evaluate(dashboard, 'getComputedStyle(document.querySelector(".sentiment .pos")).fill'), 'rgb(105, 214, 164)');
  }
  await waitFor('all free sources', () => evaluate(dashboard, 'document.getElementById("refresh").getAttribute("aria-busy") !== "true"'), 100_000);
  assert.equal(await evaluate(dashboard, 'document.querySelectorAll("#kpi-body .kpi-cell").length'), 6);
  assert.equal(await evaluate(dashboard, 'document.querySelectorAll("[data-feed]").length'), 4);
  if (!realHost) {
    for (const [tab, title] of [['hn', 'HN 开发者讨论'], ['plugins', '状态栏插件更新'], ['media', 'AI 媒体日报'], ['all', 'DeepSeek 新模型发布']]) {
      await evaluate(dashboard, `document.querySelector('[data-feed="${tab}"]').click()`);
      await waitFor('feed tab ' + tab, () => evaluate(dashboard, 'document.getElementById("feed-body").innerText.includes(' + JSON.stringify(title) + ')'));
    }
  }
  assert.equal(await evaluate(dashboard, 'getComputedStyle(document.getElementById("skin-select")).webkitAppRegion'), 'no-drag');
  assert.equal(await evaluate(dashboard, 'document.getElementById("editor").textContent'), '皮肤编辑器');
  const skinRect = await evaluate(dashboard, 'document.getElementById("skin-select").getBoundingClientRect().toJSON()');
  await dashboard.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: skinRect.x + skinRect.width / 2, y: skinRect.y + skinRect.height / 2 });
  await dashboard.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: skinRect.x + skinRect.width / 2, y: skinRect.y + skinRect.height / 2, button: 'left', buttons: 1, clickCount: 1 });
  await dashboard.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: skinRect.x + skinRect.width / 2, y: skinRect.y + skinRect.height / 2, button: 'left', buttons: 0, clickCount: 1 });
  await waitFor('skin selector pointer interaction', () => evaluate(dashboard, 'document.activeElement && document.activeElement.id === "skin-select"'));
  await dashboard.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
  await dashboard.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });

  await evaluate(dashboard, `document.querySelector('[data-range="daily"]').click()`);
  assert.equal(await evaluate(dashboard, `document.querySelector('[data-range="daily"]').getAttribute('aria-pressed')`), 'true');
  if (!realHost) assert.equal(await evaluate(dashboard, 'document.querySelector(".trend-summary b").textContent'), '28');
  const heatBefore = heatCalls;
  await evaluate(dashboard, 'document.getElementById("refresh").click()');
  if (realHost) {
    await waitFor('real forced refresh', () => evaluate(dashboard, 'document.getElementById("refresh").getAttribute("aria-busy") === "true"'), 5_000);
    await waitFor('real forced refresh complete', () => evaluate(dashboard, 'document.getElementById("refresh").getAttribute("aria-busy") !== "true"'), 100_000);
  } else {
    await waitFor('forced refresh', () => heatCalls > heatBefore && forcedHeatCalls > 0);
  }
  await screenshot(dashboard, 'dashboard');

  console.log('phase4: qingxiao skin');
  await evaluate(dashboard, `document.getElementById('skin-select').value = 'qingxiao'; document.getElementById('skin-select').dispatchEvent(new Event('change', { bubbles: true }))`);
  await waitFor('qingxiao skin', () => evaluate(dashboard, 'document.querySelector("#skin-mount .sr-viewport") && document.getElementById("skin-mount").innerText.includes("清宵 · 星潮运行监控")'));
  await waitFor('qingxiao assets', () => evaluate(dashboard, '[...document.querySelectorAll("#skin-mount img")].every((img) => img.complete && img.naturalWidth > 0)'));
  await waitFor('skin window size', () => evaluate(dashboard, 'window.outerWidth >= 1200 && window.outerHeight >= 760'));
  assert.match(await evaluate(dashboard, 'getComputedStyle(document.querySelector("#skin-mount .sr-panel")).clipPath'), /polygon/);
  assert.equal(await evaluate(dashboard, 'getComputedStyle(document.querySelector(".dashboard")).backgroundColor'), 'rgba(0, 0, 0, 0)');
  assert.equal(await evaluate(dashboard, 'getComputedStyle(document.querySelector(".dashboard .titlebar")).backgroundColor'), 'rgba(0, 0, 0, 0)');
  assert.equal(await evaluate(dashboard, 'getComputedStyle(document.querySelector(".dashboard .brand")).visibility'), 'hidden');
  assert.equal(await evaluate(dashboard, 'getComputedStyle(document.getElementById("skin-stage")).backgroundColor'), 'rgba(0, 0, 0, 0)');
  assert.equal(await evaluate(dashboard, 'document.querySelectorAll("#skin-mount .sr-kpi-cell").length'), 6);
  assert.equal(await evaluate(dashboard, 'document.querySelectorAll("#skin-mount [data-sr-feed]").length'), 4);
  assert.equal(await evaluate(dashboard, 'getComputedStyle(document.querySelector("#skin-mount .sr-module")).fontSize'), '20px');
  await screenshot(dashboard, 'dashboard-qingxiao');
  await evaluate(dashboard, 'document.getElementById("skin-stage").style.background = "#dce5ec"');
  await screenshot(dashboard, 'dashboard-qingxiao-light');
  await evaluate(dashboard, 'document.getElementById("skin-stage").style.removeProperty("background")');

  console.log('phase4: qiyu skin');
  await evaluate(dashboard, `document.getElementById('skin-select').value = 'qiyu'; document.getElementById('skin-select').dispatchEvent(new Event('change', { bubbles: true }))`);
  await waitFor('qiyu skin', () => evaluate(dashboard, 'document.querySelector("#skin-mount .sr-viewport") && document.getElementById("skin-mount").innerText.includes("绮羽 · 星晶运行监控")'));
  await waitFor('qiyu assets', () => evaluate(dashboard, '[...document.querySelectorAll("#skin-mount img")].every((img) => img.complete && img.naturalWidth > 0)'));
  assert.match(await evaluate(dashboard, 'getComputedStyle(document.querySelector("#skin-mount .sr-panel")).clipPath'), /polygon/);
  assert.equal(await evaluate(dashboard, 'document.querySelectorAll("#skin-mount .sr-frame").length'), 6);
  const optionStyle = await evaluate(dashboard, `(() => { const option = document.querySelector('#skin-select option'); const style = getComputedStyle(option); return { background: style.backgroundColor, color: style.color, scheme: getComputedStyle(document.getElementById('skin-select')).colorScheme }; })()`);
  assert.equal(optionStyle.scheme, 'dark');
  assert.match(optionStyle.background, /^rgb\(/);
  assert.notEqual(optionStyle.background, optionStyle.color);
  console.log('phase4: qiyu frame style', await evaluate(dashboard, `(() => { const el = document.querySelector('#skin-mount .sr-frame'); const cs = getComputedStyle(el); return { source: cs.borderImageSource, width: cs.borderImageWidth, slice: cs.borderImageSlice, background: cs.backgroundColor, rect: el.getBoundingClientRect().toJSON() }; })()`));
  await new Promise((resolve) => setTimeout(resolve, 350));
  await screenshot(dashboard, 'dashboard-qiyu');
  await evaluate(dashboard, 'document.getElementById("skin-stage").style.background = "#080c11"');
  await new Promise((resolve) => setTimeout(resolve, 350));
  await screenshot(dashboard, 'dashboard-qiyu-dark');
  await evaluate(dashboard, 'document.getElementById("skin-stage").style.removeProperty("background")');

  await evaluate(dashboard, `document.getElementById('skin-select').value = 'classic'; document.getElementById('skin-select').dispatchEvent(new Event('change', { bubbles: true }))`);
  await waitFor('classic skin restored', () => evaluate(dashboard, '!document.querySelector(".grid").hidden && document.getElementById("skin-stage").hidden'));

  console.log('phase5: editor window');
  await evaluate(dashboard, `document.getElementById('editor').click()`);
  const editorTarget = await targetByTitle('DSH Skin Studio 0.6.0');
  editor = await connect(editorTarget);
  await editor.send('Runtime.enable');
  await editor.send('Page.enable');
  await waitFor('editor preset', () => evaluate(editor, 'document.querySelectorAll("#presetSelect option").length === 2 && document.querySelectorAll("#layerList .layer-item").length > 0'));
  await waitFor('editor preview', () => evaluate(editor, 'document.querySelector("#previewFit .sr-viewport") && document.querySelector("#skinName").value.includes("清宵")'));
  await waitFor('editor assets', () => evaluate(editor, '[...document.querySelectorAll("#previewFit img")].every((img) => img.complete && img.naturalWidth > 0)'));
  await evaluate(editor, 'document.getElementById("safeAreaToggle").click()');
  assert.equal(await evaluate(editor, 'document.getElementById("safeAreaToggle").getAttribute("aria-pressed")'), 'true');
  assert.equal(await evaluate(editor, 'document.getElementById("safeArea").classList.contains("hidden")'), false);
  await evaluate(editor, 'document.querySelector("[data-backdrop=\\"light\\"]").click()');
  assert.equal(await evaluate(editor, 'document.getElementById("previewStage").dataset.backdrop'), 'light');
  const layersBefore = await evaluate(editor, 'document.querySelectorAll("#layerList .layer-item").length');
  await evaluate(editor, `document.querySelector('[data-add="text"]').click()`);
  await waitFor('editor add layer', () => evaluate(editor, `document.querySelectorAll('#layerList .layer-item').length === ${layersBefore + 1}`));
  await evaluate(editor, `document.getElementById('undo').click()`);
  await waitFor('editor undo', () => evaluate(editor, `document.querySelectorAll('#layerList .layer-item').length === ${layersBefore}`));
  await evaluate(editor, `document.getElementById('redo').click()`);
  await waitFor('editor redo', () => evaluate(editor, `document.querySelectorAll('#layerList .layer-item').length === ${layersBefore + 1}`));
  await evaluate(editor, `document.getElementById('presetSelect').value = 'qiyu'; document.getElementById('presetSelect').dispatchEvent(new Event('change', { bubbles: true }))`);
  await waitFor('editor qiyu preset', () => evaluate(editor, 'document.getElementById("skinName").value.includes("绮羽") && document.getElementById("previewFit").innerText.includes("绮羽 · 星晶运行监控")'));
  await screenshot(editor, 'editor-qiyu');

  const launcherTarget = await targetByTitle('DSH 悬浮入口');
  console.log('phase3: launcher target ready');
  launcher = await connect(launcherTarget);
  await launcher.send('Runtime.enable');
  await launcher.send('Page.enable');
  await launcher.send('Page.reload');
  if (realHost) {
    await waitFor('launcher real data', () => evaluate(launcher, 'document.getElementById("tooltip-status").textContent !== "连接中"'), 30_000);
  } else {
    await waitFor('launcher data', () => evaluate(launcher, 'document.getElementById("tooltip-uptime").textContent === "99.90%"'));
  }

  const beforeDrag = await windowBounds(launcher);
  await launcher.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 120, y: 82 });
  await waitFor('hover summary', () => evaluate(launcher, 'document.getElementById("tooltip").dataset.open === "true"'));
  if (!realHost) assert.equal(await evaluate(launcher, 'document.getElementById("tooltip-heat").textContent'), '72');
  await screenshot(launcher, 'launcher-hover');

  console.log('phase3: native drag start', beforeDrag);
  const dragStartScreen = { x: beforeDrag.left + 120, y: beforeDrag.top + 82 };
  await launcher.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 120, y: 82, button: 'left', buttons: 1, clickCount: 1 });
  for (let step = 1; step <= 8; step += 1) {
    const screenX = dragStartScreen.x + 34 * step / 8;
    const screenY = dragStartScreen.y - 24 * step / 8;
    const bounds = await windowBounds(launcher);
    await launcher.send('Input.dispatchMouseEvent', {
      type: 'mouseMoved',
      x: screenX - bounds.left,
      y: screenY - bounds.top,
      button: 'left',
      buttons: 1,
    });
    await new Promise((resolve) => setTimeout(resolve, 40));
  }
  const finalBounds = await windowBounds(launcher);
  await launcher.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: dragStartScreen.x + 34 - finalBounds.left, y: dragStartScreen.y - 24 - finalBounds.top, button: 'left', buttons: 0, clickCount: 1 });
  await new Promise((resolve) => setTimeout(resolve, 100));
  const afterDrag = await windowBounds(launcher);
  console.log('phase3: native drag end', afterDrag);
  assert.ok(Math.abs((afterDrag.left - beforeDrag.left) - 34) <= 2, 'launcher horizontal drift');
  assert.ok(Math.abs((afterDrag.top - beforeDrag.top) + 24) <= 2, 'launcher vertical drift');
  assert.equal(launcher.errors.length, 0, JSON.stringify(launcher.errors));
  assert.equal(dashboard.errors.length, 0, JSON.stringify(dashboard.errors));
  assert.equal(editor.errors.length, 0, JSON.stringify(editor.errors));

  console.log(JSON.stringify({
    mode: realHost ? 'real-host' : 'mock',
    summaryCalls: realHost ? undefined : summaryCalls,
    heatCalls: realHost ? undefined : heatCalls,
    forcedHeatCalls: realHost ? undefined : forcedHeatCalls,
    cards: 6,
    trend24h: realHost ? undefined : 300,
    trend7d: realHost ? undefined : 28,
    launcherDrag: { from: beforeDrag, to: afterDrag },
    rendererExceptions: 0,
  }, null, 2));
} finally {
  if (launcher) {
    await Promise.race([
      evaluate(launcher, 'window.companion.quit()').catch(() => {}),
      new Promise((resolve) => setTimeout(resolve, 1_000)),
    ]);
    launcher.close();
  }
  if (dashboard) dashboard.close();
  if (editor) editor.close();
  if (!childExited) {
    await Promise.race([
      new Promise((resolve) => child.once('exit', resolve)),
      new Promise((resolve) => setTimeout(resolve, 4000)),
    ]);
    if (!childExited) child.kill();
  }
  if (server) await new Promise((resolve) => server.close(resolve));
}
process.exit(0);
