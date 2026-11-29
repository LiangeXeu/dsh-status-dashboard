import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { buildConnection, normalizeAction, waitForReadyFile } from '../lib/desktop-launcher.js';

const require = createRequire(import.meta.url);
const HERE = dirname(fileURLToPath(import.meta.url));
const security = require('../companion/src/security.cjs');
const dataService = require('../companion/src/data-service.cjs');
const skinService = require('../companion/src/skin-service.cjs');

test('companion actions are allowlisted', () => {
  assert.equal(normalizeAction('dashboard'), 'dashboard');
  assert.equal(normalizeAction(''), 'dashboard');
  assert.throws(() => normalizeAction('shell'), /unsupported/);
});

test('companion request path survives Electron argument reordering', () => {
  assert.equal(security.requestFileFromArgv(['electron.exe', 'app', '--request', 'C:/tmp/request.json']), 'C:/tmp/request.json');
  assert.equal(security.requestFileFromArgv([
    'electron.exe',
    '--request',
    '--allow-file-access-from-files',
    'C:/app/companion',
    'C:/tmp/request.json',
  ]), 'C:/tmp/request.json');
  assert.equal(security.requestFileFromArgv(['electron.exe', '--request=C:/tmp/request.json']), 'C:/tmp/request.json');
  assert.equal(security.requestFileFromArgv(['electron.exe', '--request', '--allow-file-access-from-files']), null);
});

test('host connection strips bearer prefix and forwards same-origin credentials', () => {
  const connection = buildConnection({
    headers: {
      host: '127.0.0.1:2417',
      authorization: 'Bearer secret-token',
      cookie: 'dsh_session=abc',
    },
    socket: { localPort: 2417 },
  });
  assert.equal(connection.baseUrl, 'http://127.0.0.1:2417/dsh-status-2417');
  assert.equal(connection.token, 'secret-token');
  assert.equal(connection.cookie, 'dsh_session=abc');
});

test('companion connection rejects foreign protocols and routes', () => {
  assert.throws(() => security.normalizeConnection({ baseUrl: 'file:///tmp/dsh-status-2417' }), /invalid/);
  assert.throws(() => security.normalizeConnection({ baseUrl: 'https://example.com/other' }), /invalid/);
  const normalized = security.normalizeConnection({ baseUrl: 'http://127.0.0.1:2417/dsh-status-2417', token: 't' });
  assert.equal(normalized.token, 't');
});

test('renderer data paths and query keys are allowlisted', () => {
  assert.equal(security.normalizeDataPath('/heat?force=1&hard=true'), '/heat?force=1&hard=true');
  assert.equal(security.normalizeDataPath('/ai-topics?seed=42&interests=AI'), '/ai-topics?seed=42&interests=AI');
  assert.throws(() => security.normalizeDataPath('/github-plugins?url=https://example.com'), /query key/);
  assert.throws(() => security.normalizeDataPath('https://example.com/summary'), /invalid/);
  assert.throws(() => security.normalizeDataPath('/../../etc/passwd'), /not allowed/);
});

test('request and ready files complete the launch handshake', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-status-test-'));
  const requestFile = join(dir, 'request.json');
  const readyFile = security.readyFileOf(requestFile);
  try {
    await writeFile(requestFile, JSON.stringify({
      version: 1,
      action: 'editor',
      connection: { baseUrl: 'http://127.0.0.1:2417/dsh-status-2417', token: 't', cookie: 'c' },
      requestedAt: Date.now(),
    }), 'utf8');
    const request = await security.readRequest(requestFile);
    assert.equal(request.action, 'editor');
    assert.equal(readyFile, join(dir, 'ready.json'));

    const pending = waitForReadyFile(readyFile, 1000);
    await writeFile(readyFile, JSON.stringify({ ok: true, pid: 123, window: 'editor' }), 'utf8');
    const ready = await pending;
    assert.equal(ready.pid, 123);
    assert.equal(ready.window, 'editor');
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('data service keeps credentials in main process and deduplicates requests', async () => {
  const originalFetch = globalThis.fetch;
  let calls = 0;
  dataService.setConnection({ baseUrl: 'http://127.0.0.1:2417/dsh-status-2417', token: 'secret', cookie: 'session=1' });
  globalThis.fetch = async (url, options) => {
    calls += 1;
    assert.equal(url, 'http://127.0.0.1:2417/dsh-status-2417/health');
    assert.equal(options.headers.authorization, 'Bearer secret');
    assert.equal(options.headers.cookie, 'session=1');
    return new Response(JSON.stringify({ ok: true, data: { version: '0.6.0' } }), { status: 200 });
  };
  try {
    const [first, second] = await Promise.all([dataService.fetchData('/health'), dataService.fetchData('/health')]);
    assert.deepEqual(first, { version: '0.6.0' });
    assert.deepEqual(second, first);
    assert.equal(calls, 1);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('data paths use module-specific timeouts', () => {
  assert.equal(dataService.timeoutForPath('/summary?force=1'), 20_000);
  assert.equal(dataService.timeoutForPath('/heat'), 90_000);
  assert.equal(dataService.timeoutForPath('/ai-topics'), 45_000);
  assert.equal(dataService.timeoutForPath('/ai-feed'), 75_000);
  assert.equal(dataService.timeoutForPath('/health'), 10_000);
});

test('data service reports source path and stable error codes without unhandled rejections', async () => {
  const originalFetch = globalThis.fetch;
  const unhandled = [];
  const onUnhandled = (reason) => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  dataService.setConnection({ baseUrl: 'http://127.0.0.1:2417/dsh-status-2417', token: 't' });
  globalThis.fetch = async () => { throw new TypeError('fetch failed'); };
  try {
    await assert.rejects(
      dataService.fetchData('/heat'),
      (error) => error.code === 'DATA_CONNECTION' && /\[HOST:\/heat\]/.test(error.message),
    );
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(unhandled, []);
  } finally {
    globalThis.fetch = originalFetch;
    process.off('unhandledRejection', onUnhandled);
  }
});

function loadWindowManager(workArea, electronOverrides = {}) {
  const source = require('node:fs').readFileSync(join(HERE, '../companion/src/window-manager.cjs'), 'utf8');
  const context = {
    module: { exports: {} },
    __dirname: join(HERE, '../companion/src'),
    console,
    setInterval: () => ({ unref() {} }),
    clearInterval() {},
    setTimeout: () => ({ unref() {} }),
    clearTimeout() {},
    require(name) {
      if (name === 'electron') {
        return {
          BrowserWindow: class {},
          Menu: { buildFromTemplate: () => ({ popup() {} }) },
          app: { getPath: () => tmpdir() },
          screen: { getDisplayMatching: () => ({ workArea }), getPrimaryDisplay: () => ({ workArea }), getCursorScreenPoint: () => ({ x: 0, y: 0 }) },
          ...electronOverrides,
        };
      }
      if (name === './security.cjs') return security;
      return require(name);
    },
  };
  vm.runInNewContext(source, context, { filename: 'window-manager.cjs' });
  return context.module.exports;
}

test('window bounds stay inside the matching display work area', () => {
  const manager = loadWindowManager({ x: 0, y: 0, width: 1280, height: 720 });
  const bounds = manager.clampBounds({ x: 4000, y: -900, width: 2000, height: 1200 }, 'dashboard');
  assert.deepEqual({ ...bounds }, { x: 0, y: 0, width: 1280, height: 720 });
  const launcher = manager.clampBounds({}, 'launcher');
  assert.equal(launcher.x, 1016);
  assert.equal(launcher.y, 416);
});

test('window bounds adapt to work areas smaller than default windows', () => {
  const manager = loadWindowManager({ x: 100, y: 50, width: 500, height: 300 });
  const bounds = manager.clampBounds({ x: -500, y: 1000 }, 'editor');
  assert.deepEqual({ ...bounds }, { x: 100, y: 50, width: 500, height: 300 });
});

test('launcher keeps mouse capture while dragging', async () => {
  class FakeLauncher {
    constructor() { this.visible = false; this.ignoreMouseEvents = null; }
    on() {}
    setAlwaysOnTop() {}
    setIgnoreMouseEvents(value) { this.ignoreMouseEvents = value; }
    async loadFile() {}
    show() { this.visible = true; }
    isVisible() { return this.visible; }
    isDestroyed() { return false; }
    getBounds() { return { x: 100, y: 200, width: 240, height: 280 }; }
  }
  const manager = loadWindowManager({ x: 0, y: 0, width: 1280, height: 720 }, { BrowserWindow: FakeLauncher });
  const launcher = await manager.createLauncher();
  assert.equal(launcher.ignoreMouseEvents, true);
  assert.equal(manager.beginLauncherDrag(), true);
  manager.setLauncherHitRegions([]);
  assert.equal(launcher.ignoreMouseEvents, false);
  manager.endLauncherDrag();
  assert.equal(launcher.ignoreMouseEvents, true);
});

test('launcher drag and context menu use stable screen coordinates', async () => {
  const launcher = await readFile(join(HERE, '../companion/renderer/launcher/launcher.js'), 'utf8');
  const ipc = await readFile(join(HERE, '../companion/src/ipc.cjs'), 'utf8');
  assert.match(launcher, /pressPoint = \{ x: event\.screenX, y: event\.screenY \}/);
  assert.match(launcher, /dragDelta = \{ x: event\.screenX - pressPoint\.x, y: event\.screenY - pressPoint\.y \}/);
  assert.match(launcher, /showMenu\(event\.screenX, event\.screenY\)/);
  assert.match(ipc, /showLauncherMenu\(Number\(x\) \|\| 0, Number\(y\) \|\| 0\)/);
  assert.doesNotMatch(ipc, /bounds\.x \+/);
});

test('skin service exposes only bundled presets and resolves their assets', async () => {
  assert.deepEqual(await skinService.listSkins(), [
    { id: 'qingxiao', name: '清宵 · 星潮' },
    { id: 'qiyu', name: '绮羽 · 星晶' },
  ]);
  const pack = await skinService.loadSkin('qingxiao');
  assert.equal(pack.skin.format, 'dshskin/2');
  assert.match(pack.assetBase, /presets[/\\]qingxiao[/\\]$/);
  const embedded = await skinService.embedAsset(new URL('frame.svg', pack.assetBase).href);
  assert.match(embedded, /^data:image\/svg\+xml;base64,/);
  await assert.rejects(() => skinService.embedAsset('file:///C:/Windows/win.ini'), /只允许/);
  await assert.rejects(() => skinService.loadSkin('../secret'), /未知皮肤/);
});

test('renderer entry files contain no large native HUD markup', async () => {
  const launcher = await readFile(join(HERE, '../companion/renderer/launcher/launcher.html'), 'utf8');
  const dashboard = await readFile(join(HERE, '../companion/renderer/dashboard/dashboard.html'), 'utf8');
  assert.match(launcher, /id="orb"/);
  assert.doesNotMatch(launcher, /iframe/i);
  assert.match(dashboard, /独立仪表盘/);
  assert.doesNotMatch(dashboard, /position:\s*fixed/i);
});

test('dashboard skin controls stay interactive and expose the editor', async () => {
  const dashboard = await readFile(join(HERE, '../companion/renderer/dashboard/dashboard.html'), 'utf8');
  const script = await readFile(join(HERE, '../companion/renderer/dashboard/dashboard.js'), 'utf8');
  const css = await readFile(join(HERE, '../companion/renderer/dashboard/dashboard.css'), 'utf8');
  assert.match(dashboard, /id="skin-select"/);
  assert.match(dashboard, /<option value="qingxiao">/);
  assert.match(dashboard, /<option value="qiyu">/);
  assert.match(dashboard, /id="editor"[^>]*>皮肤编辑器</);
  assert.match(css, /\.skin-picker\s*\{[^}]* -webkit-app-region: no-drag;/);
  assert.match(css, /button, a, select\s*\{[^}]* -webkit-app-region: no-drag;/);
  assert.match(css, /\.dashboard\.skin-mode \.skin-picker select\s*\{[^}]*color-scheme:\s*dark/s);
  assert.match(css, /\.dashboard\.skin-mode \.skin-picker option,[\s\S]*?background:\s*var\(--skin-chrome-menu-bg\)/);
  assert.match(script, /opaqueSkinPanel\(theme\.panel \|\| theme\.raised\)/);
  assert.match(script, /refs\.editor\.addEventListener\('click'/);
  assert.match(script, /openWindow\('editor'\)/);
  assert.match(script, /refs\.skinSelect\.value = skinId;/);
});

test('title bar and launcher distinguish connection failure layers', async () => {
  const client = await readFile(join(HERE, '../client.js'), 'utf8');
  const launcher = await readFile(join(HERE, '../companion/renderer/launcher/launcher.js'), 'utf8');
  assert.match(client, /状态读取失败/);
  assert.match(client, /仪表盘启动失败/);
  assert.match(launcher, /状态读取失败/);
  assert.match(launcher, /热度读取失败/);
});
