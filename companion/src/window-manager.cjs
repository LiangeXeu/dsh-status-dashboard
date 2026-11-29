const { BrowserWindow, Menu, app, screen } = require('electron');
const { readFile, writeFile, mkdir } = require('node:fs/promises');
const { writeFileSync } = require('node:fs');
const { dirname, join } = require('node:path');
const { clamp } = require('./security.cjs');

const HERE = __dirname;
const PRELOAD = join(HERE, '..', 'preload.cjs');
const RENDERER = join(HERE, '..', 'renderer');
const roles = new WeakMap();
const windows = { launcher: null, dashboard: null, editor: null };
const hitRegions = [];
let stateFile = null;
let state = {};
let persistTimer = null;
let hitTimer = null;
let quitting = false;
let launcherDrag = null;

function defaults(kind) {
  if (kind === 'launcher') return { width: 240, height: 280 };
  if (kind === 'dashboard') return { width: 840, height: 620 };
  return { width: 1360, height: 860 };
}

function displayFor(bounds) {
  try {
    return screen.getDisplayMatching(bounds);
  } catch {
    return screen.getPrimaryDisplay();
  }
}

function clampBounds(bounds, kind) {
  const fallback = defaults(kind);
  const requestedX = Number(bounds.x);
  const requestedY = Number(bounds.y);
  const requestedWidth = Number(bounds.width) || fallback.width;
  const requestedHeight = Number(bounds.height) || fallback.height;
  const display = displayFor({
    x: Number.isFinite(requestedX) ? requestedX : 0,
    y: Number.isFinite(requestedY) ? requestedY : 0,
    width: requestedWidth,
    height: requestedHeight,
  });
  const area = display.workArea;
  const width = clamp(requestedWidth, Math.min(kind === 'launcher' ? 240 : 480, area.width), Math.min(3840, area.width));
  const height = clamp(requestedHeight, Math.min(kind === 'launcher' ? 280 : 320, area.height), Math.min(2160, area.height));
  return {
    width,
    height,
    x: clamp(Number.isFinite(requestedX) ? requestedX : area.x + area.width - width - 24, area.x, area.x + area.width - width),
    y: clamp(Number.isFinite(requestedY) ? requestedY : area.y + area.height - height - 24, area.y, area.y + area.height - height),
  };
}

async function loadState() {
  stateFile = join(app.getPath('userData'), 'window-state.json');
  try {
    state = JSON.parse(await readFile(stateFile, 'utf8'));
  } catch {
    state = {};
  }
}

function boundsSnapshot() {
  const snapshot = {};
  for (const [kind, win] of Object.entries(windows)) {
    if (win && !win.isDestroyed()) snapshot[kind] = win.getBounds();
  }
  return snapshot;
}

function persistNow() {
  if (!stateFile) return;
  try {
    writeFileSync(stateFile, JSON.stringify(boundsSnapshot(), null, 2), 'utf8');
  } catch {}
}

function persistSoon() {
  if (!stateFile) return;
  clearTimeout(persistTimer);
  persistTimer = setTimeout(async () => {
    const snapshot = boundsSnapshot();
    await mkdir(dirname(stateFile), { recursive: true });
    await writeFile(stateFile, JSON.stringify(snapshot, null, 2), 'utf8').catch(() => {});
  }, 150);
  persistTimer.unref?.();
}

function track(win, kind) {
  roles.set(win, kind);
  windows[kind] = win;
  win.on('close', (event) => {
    persistNow();
    if (!quitting) {
      event.preventDefault();
      win.hide();
    }
  });
  win.on('closed', () => {
    if (windows[kind] === win) windows[kind] = null;
  });
  win.on('move', persistSoon);
  win.on('resize', persistSoon);
}

function webPreferences(kind) {
  return {
    preload: PRELOAD,
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    backgroundThrottling: false,
    additionalArguments: ['--window-role=' + kind],
  };
}

async function createLauncher() {
  if (windows.launcher && !windows.launcher.isDestroyed()) return windows.launcher;
  const savedLauncher = state.launcher && Number(state.launcher.width) >= 220 && Number(state.launcher.height) >= 260 ? state.launcher : {};
  const bounds = clampBounds(savedLauncher, 'launcher');
  const win = new BrowserWindow({
    ...bounds,
    minWidth: 240,
    minHeight: 280,
    transparent: true,
    frame: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    skipTaskbar: true,
    resizable: false,
    show: false,
    webPreferences: webPreferences('launcher'),
  });
  track(win, 'launcher');
  win.setAlwaysOnTop(true, 'floating');
  win.setIgnoreMouseEvents(true, { forward: true });
  await win.loadFile(join(RENDERER, 'launcher', 'launcher.html'));
  win.show();
  startHitTimer();
  return win;
}

async function createDashboard() {
  if (windows.dashboard && !windows.dashboard.isDestroyed()) return windows.dashboard;
  const bounds = clampBounds(state.dashboard || {}, 'dashboard');
  const win = new BrowserWindow({
    ...bounds,
    minWidth: Math.min(640, bounds.width),
    minHeight: Math.min(440, bounds.height),
    transparent: true,
    frame: false,
    hasShadow: false,
    backgroundColor: '#00000000',
    alwaysOnTop: false,
    resizable: true,
    show: false,
    webPreferences: webPreferences('dashboard'),
  });
  track(win, 'dashboard');
  await win.loadFile(join(RENDERER, 'dashboard', 'dashboard.html'));
  return win;
}

async function createEditor() {
  if (windows.editor && !windows.editor.isDestroyed()) return windows.editor;
  const bounds = clampBounds(state.editor || {}, 'editor');
  const win = new BrowserWindow({
    ...bounds,
    minWidth: Math.min(1100, bounds.width),
    minHeight: Math.min(700, bounds.height),
    backgroundColor: '#0d1218',
    autoHideMenuBar: true,
    show: false,
    webPreferences: webPreferences('editor'),
  });
  track(win, 'editor');
  await win.loadFile(join(RENDERER, 'editor', 'editor.html'));
  return win;
}

function focusWindow(win) {
  if (!win || win.isDestroyed()) return;
  win.show();
  win.focus();
}

function focusLauncher() {
  focusWindow(windows.launcher);
}

async function openAction(action) {
  await createLauncher();
  if (windows.launcher && !windows.launcher.isDestroyed() && !windows.launcher.isVisible()) {
    windows.launcher.show();
  }
  let win;
  if (action === 'dashboard') win = await createDashboard();
  else if (action === 'editor') win = await createEditor();
  else win = windows.launcher;
  focusWindow(win);
  return { window: action, pid: process.pid };
}

function roleOf(win) {
  return win && roles.get(win);
}

function setLauncherHitRegions(value) {
  hitRegions.length = 0;
  if (!Array.isArray(value)) return;
  for (const region of value.slice(0, 24)) {
    if (!region || typeof region !== 'object') continue;
    const x = Number(region.x);
    const y = Number(region.y);
    const width = Number(region.width);
    const height = Number(region.height);
    if (![x, y, width, height].every(Number.isFinite)) continue;
    if (width <= 0 || height <= 0 || x < 0 || y < 0) continue;
    hitRegions.push({ x, y, width, height });
  }
  updateLauncherHitTest();
}

function updateLauncherHitTest() {
  const win = windows.launcher;
  if (!win || win.isDestroyed() || !win.isVisible()) return;
  if (launcherDrag) {
    win.setIgnoreMouseEvents(false);
    return;
  }
  const bounds = win.getBounds();
  const cursor = screen.getCursorScreenPoint();
  const localX = cursor.x - bounds.x;
  const localY = cursor.y - bounds.y;
  const hit = hitRegions.some((region) =>
    localX >= region.x && localX <= region.x + region.width &&
    localY >= region.y && localY <= region.y + region.height,
  );
  win.setIgnoreMouseEvents(!hit, { forward: true });
}

function beginLauncherDrag() {
  const win = windows.launcher;
  if (!win || win.isDestroyed() || !win.isVisible()) return false;
  launcherDrag = { bounds: win.getBounds() };
  win.setIgnoreMouseEvents(false);
  return true;
}

function moveLauncherDrag(deltaX, deltaY) {
  const win = windows.launcher;
  const x = Number(deltaX);
  const y = Number(deltaY);
  if (!launcherDrag || !win || win.isDestroyed() || !Number.isFinite(x) || !Number.isFinite(y)) return false;
  win.setPosition(Math.round(launcherDrag.bounds.x + x), Math.round(launcherDrag.bounds.y + y));
  return true;
}

function endLauncherDrag() {
  if (!launcherDrag) return;
  launcherDrag = null;
  updateLauncherHitTest();
  persistSoon();
}

function startHitTimer() {
  if (hitTimer) return;
  hitTimer = setInterval(updateLauncherHitTest, 40);
  hitTimer.unref?.();
}

function showLauncherMenu(x, y) {
  const menu = Menu.buildFromTemplate([
    { label: '打开仪表盘', click: () => openAction('dashboard') },
    { label: '打开皮肤工作室', click: () => openAction('editor') },
    { type: 'separator' },
    { label: '隐藏悬浮入口', click: hideLauncher },
    { label: '退出 0.6.0', click: quit },
  ]);
  menu.popup({ x: Math.round(x), y: Math.round(y) });
}

function hideLauncher() {
  if (windows.launcher && !windows.launcher.isDestroyed()) windows.launcher.hide();
}

function minimize(win) {
  if (win && !win.isDestroyed()) win.minimize();
}

function setAlwaysOnTop(win, value) {
  if (win && !win.isDestroyed()) win.setAlwaysOnTop(Boolean(value), 'floating');
}

function resizeWindow(win, width, height) {
  if (!win || win.isDestroyed()) return null;
  const kind = roleOf(win);
  if (kind !== 'dashboard' && kind !== 'editor') return null;
  const current = win.getBounds();
  const bounds = clampBounds({ ...current, width: Number(width), height: Number(height) }, kind);
  win.setBounds(bounds);
  return bounds;
}

function quit() {
  quitting = true;
  clearInterval(hitTimer);
  persistNow();
  app.quit();
}

function destroyAll() {
  quitting = true;
  clearInterval(hitTimer);
  persistNow();
  for (const win of Object.values(windows)) {
    if (win && !win.isDestroyed()) win.destroy();
  }
}

async function init() {
  await loadState();
}

module.exports = {
  init,
  openAction,
  createLauncher,
  createDashboard,
  createEditor,
  focusWindow,
  focusLauncher,
  roleOf,
  setLauncherHitRegions,
  beginLauncherDrag,
  moveLauncherDrag,
  endLauncherDrag,
  showLauncherMenu,
  hideLauncher,
  minimize,
  setAlwaysOnTop,
  resizeWindow,
  quit,
  destroyAll,
  persistSoon,
  clampBounds,
  defaults,
};
