const { BrowserWindow, ipcMain, shell } = require('electron');
const dataService = require('./data-service.cjs');
const skinService = require('./skin-service.cjs');
const windowManager = require('./window-manager.cjs');

function senderWindow(event, roles) {
  const win = BrowserWindow.fromWebContents(event.sender);
  const role = windowManager.roleOf(win);
  if (!win || !roles.includes(role)) throw new Error('IPC role not allowed');
  return win;
}

function registerIpc() {
  ipcMain.handle('data:fetch', async (event, path) => {
    senderWindow(event, ['launcher', 'dashboard', 'editor']);
    try {
      return { ok: true, data: await dataService.fetchData(path) };
    } catch (error) {
      return {
        ok: false,
        code: String((error && error.code) || 'DATA_FETCH'),
        error: String(error.message || error),
      };
    }
  });

  ipcMain.handle('skin:list', async (event) => {
    senderWindow(event, ['dashboard', 'editor']);
    return skinService.listSkins();
  });

  ipcMain.handle('skin:load', async (event, id) => {
    senderWindow(event, ['dashboard', 'editor']);
    return skinService.loadSkin(String(id || ''));
  });

  ipcMain.handle('asset:embed', async (event, src) => {
    senderWindow(event, ['editor']);
    return skinService.embedAsset(String(src || ''));
  });

  ipcMain.handle('window:resize', (event, width, height) => {
    const win = senderWindow(event, ['dashboard', 'editor']);
    return windowManager.resizeWindow(win, width, height);
  });

  ipcMain.handle('window:open', async (event, action) => {
    senderWindow(event, ['launcher', 'dashboard', 'editor']);
    return windowManager.openAction(String(action || 'dashboard'));
  });

  ipcMain.handle('launcher:hit-regions', (event, regions) => {
    if (!BrowserWindow.fromWebContents(event.sender)) return false;
    const win = senderWindow(event, ['launcher']);
    const scale = win.webContents.getZoomFactor();
    const scaled = Array.isArray(regions)
      ? regions.map((region) => ({
        x: Number(region.x) * scale,
        y: Number(region.y) * scale,
        width: Number(region.width) * scale,
        height: Number(region.height) * scale,
      }))
      : [];
    windowManager.setLauncherHitRegions(scaled);
    return true;
  });

  ipcMain.handle('launcher:drag-begin', (event) => {
    senderWindow(event, ['launcher']);
    return windowManager.beginLauncherDrag();
  });

  ipcMain.handle('launcher:drag-move', (event, x, y) => {
    senderWindow(event, ['launcher']);
    return windowManager.moveLauncherDrag(x, y);
  });

  ipcMain.handle('launcher:drag-end', (event) => {
    senderWindow(event, ['launcher']);
    windowManager.endLauncherDrag();
    return true;
  });

  ipcMain.on('launcher:menu', (event, x, y) => {
    senderWindow(event, ['launcher']);
    windowManager.showLauncherMenu(Number(x) || 0, Number(y) || 0);
  });

  ipcMain.on('launcher:hide', (event) => {
    senderWindow(event, ['launcher']);
    windowManager.hideLauncher();
  });

  ipcMain.on('window:close', (event) => {
    const win = senderWindow(event, ['dashboard', 'editor']);
    win.hide();
  });

  ipcMain.on('window:minimize', (event) => {
    const win = senderWindow(event, ['dashboard', 'editor']);
    windowManager.minimize(win);
  });

  ipcMain.on('window:always-on-top', (event, value) => {
    const win = senderWindow(event, ['dashboard']);
    windowManager.setAlwaysOnTop(win, value);
  });

  ipcMain.on('app:quit', (event) => {
    senderWindow(event, ['launcher']);
    windowManager.quit();
  });

  ipcMain.handle('app:open-external', async (event, value) => {
    senderWindow(event, ['launcher', 'dashboard', 'editor']);
    const url = new URL(String(value || ''));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('URL not allowed');
    await shell.openExternal(url.toString());
    return true;
  });
}

module.exports = { registerIpc };
