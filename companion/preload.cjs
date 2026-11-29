const { contextBridge, ipcRenderer } = require('electron');

const roleArg = process.argv.find((arg) => arg.startsWith('--window-role='));
const role = roleArg ? roleArg.slice('--window-role='.length) : '';

function invoke(channel, ...args) {
  return ipcRenderer.invoke(channel, ...args);
}

const api = {
  role,
  fetchData: (path) => invoke('data:fetch', path),
  openWindow: (action) => invoke('window:open', action),
  openExternal: (url) => invoke('app:open-external', url),
};

if (role === 'launcher') {
  api.setHitRegions = (regions) => invoke('launcher:hit-regions', regions);
  api.beginDrag = () => invoke('launcher:drag-begin');
  api.moveDrag = (x, y) => invoke('launcher:drag-move', x, y);
  api.endDrag = () => invoke('launcher:drag-end');
  api.showMenu = (x, y) => ipcRenderer.send('launcher:menu', x, y);
  api.hide = () => ipcRenderer.send('launcher:hide');
  api.quit = () => ipcRenderer.send('app:quit');
}

if (role === 'dashboard' || role === 'editor') {
  api.close = () => ipcRenderer.send('window:close');
  api.minimize = () => ipcRenderer.send('window:minimize');
  api.resizeWindow = (width, height) => invoke('window:resize', width, height);
  api.listSkins = () => invoke('skin:list');
  api.loadSkin = (id) => invoke('skin:load', id);
}

if (role === 'dashboard') {
  api.setAlwaysOnTop = (value) => ipcRenderer.send('window:always-on-top', Boolean(value));
}

if (role === 'editor') {
  api.embedAsset = (src) => invoke('asset:embed', src);
}

contextBridge.exposeInMainWorld('companion', api);
