const { app } = require('electron');
const { readFile, writeFile } = require('node:fs/promises');
const { resolve } = require('node:path');
const dataService = require('./data-service.cjs');
const windowManager = require('./window-manager.cjs');
const { registerIpc } = require('./ipc.cjs');
const { readRequest, readyFileOf, requestFileFromArgv } = require('./security.cjs');

let queue = Promise.resolve();

async function writeReady(requestFile, payload) {
  await writeFile(readyFileOf(requestFile), JSON.stringify({ pid: process.pid, ...payload }), 'utf8');
}

async function handleRequest(requestFile) {
  try {
    const request = await readRequest(requestFile);
    dataService.setConnection(request.connection);
    let host = '';
    try { host = new URL(request.connection.baseUrl).host; } catch {}
    console.log('[dsh-status-060] request action=' + request.action + ' host=' + host + ' pid=' + process.pid);
    const result = await windowManager.openAction(request.action);
    await writeReady(requestFile, { ok: true, window: result.window });
    console.log('[dsh-status-060] ready window=' + result.window + ' pid=' + process.pid);
  } catch (error) {
    await writeReady(requestFile, { ok: false, error: String(error.message || error) }).catch(() => {});
    throw error;
  }
}

function enqueue(requestFile) {
  if (!requestFile) return queue;
  queue = queue.then(() => handleRequest(requestFile)).catch(() => {});
  return queue;
}

async function waitForExistingInstance(requestFile) {
  const readyFile = readyFileOf(requestFile);
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    try {
      const payload = JSON.parse(await readFile(readyFile, 'utf8'));
      if (payload.error) throw new Error(payload.error);
      if (payload.ok === true) return;
    } catch (error) {
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  throw new Error('已有 companion 实例未在 15 秒内响应');
}

if (process.env.DSH_COMPANION_USER_DATA) {
  app.setPath('userData', resolve(process.env.DSH_COMPANION_USER_DATA));
}

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  const requestFile = requestFileFromArgv(process.argv);
  if (requestFile) {
    waitForExistingInstance(requestFile).catch(() => {}).finally(() => app.quit());
  } else {
    app.quit();
  }
} else {
  app.whenReady().then(async () => {
    await windowManager.init();
    registerIpc();
    const requestFile = requestFileFromArgv(process.argv);
    if (requestFile) await enqueue(requestFile);
    else await windowManager.createLauncher();

    app.on('activate', async () => {
      await windowManager.createLauncher();
      windowManager.focusLauncher();
    });
  }).catch(async (error) => {
    console.error('[dsh-status-060] 启动失败', error);
    const requestFile = requestFileFromArgv(process.argv);
    if (requestFile) await writeReady(requestFile, { ok: false, error: String(error.message || error) }).catch(() => {});
    app.exit(1);
  });

  app.on('second-instance', (_event, argv) => {
    const requestFile = requestFileFromArgv(argv);
    if (requestFile) enqueue(requestFile);
  });

  app.on('before-quit', () => windowManager.destroyAll());
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
}
