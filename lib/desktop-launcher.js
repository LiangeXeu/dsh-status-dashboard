import { closeSync, existsSync, openSync } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const DEFAULT_COMPANION = resolve(HERE, '..', 'companion');
/* 从 <插件根>/lib 往上找项目里的 skin-desktop。
   原来只上溯三层（指向 <DSH 根>\packages），实际少了一层，永远找不到。 */
const DEV_ELECTRON_ROOTS = [
  resolve(HERE, '..', '..', '..', '..', 'packages', 'skin-desktop'),
  resolve(HERE, '..', '..', '..', 'packages', 'skin-desktop'),
  resolve(HERE, '..', '..', '..', '..', '..', 'dsh-status-dashboard', 'packages', 'skin-desktop'),
];
const ACTIONS = new Set(['launcher', 'dashboard', 'editor']);

function executableCandidates(root) {
  if (process.platform === 'win32') {
    return [
      join(root, 'node_modules', 'electron', 'dist', 'electron.exe'),
      join(root, 'electron.exe'),
    ];
  }
  if (process.platform === 'darwin') {
    return [
      join(root, 'node_modules', 'electron', 'dist', 'Electron.app', 'Contents', 'MacOS', 'Electron'),
      join(root, 'Electron.app', 'Contents', 'MacOS', 'Electron'),
    ];
  }
  return [
    join(root, 'node_modules', 'electron', 'dist', 'electron'),
    join(root, 'electron'),
  ];
}

export function locateCompanion() {
  const root = resolve(process.env.DSH_COMPANION_PATH || DEFAULT_COMPANION);
  if (!existsSync(join(root, 'src', 'main.cjs'))) {
    throw new Error('未找到 0.6.0 companion，请设置 DSH_COMPANION_PATH');
  }

  const override = process.env.DSH_ELECTRON_PATH;
  const candidates = [
    ...(override ? [resolve(override)] : []),
    ...executableCandidates(root),
    ...DEV_ELECTRON_ROOTS.flatMap((root) => executableCandidates(root)),
  ];
  const executable = candidates.find((file) => existsSync(file));
  if (!executable) {
    throw new Error('未找到 Electron 运行时，请设置 DSH_ELECTRON_PATH');
  }
  return { root, executable };
}

export function buildConnection(req) {
  /* 优先走插件自建的本地桥接端口。
     原因：DSH 的 webServer 只放行 Electron 客户端，companion 是独立进程，
     直接打 DSH 路由会被 "Browser access is disabled" 403 拦死。 */
  const bridge = globalThis.__DSH_STATUS_BRIDGE__;
  if (bridge && bridge.port) {
    return {
      baseUrl: 'http://127.0.0.1:' + bridge.port + '/dsh-status-2417',
      token: bridge.token,
      cookie: '',
    };
  }
  /* 回退：桥接端口还没起来时沿用原逻辑（DSH 内部调用仍可用）。 */
  const host = req.headers['x-forwarded-host'] || req.headers.host || ('127.0.0.1:' + req.socket.localPort);
  const protocol = req.headers['x-forwarded-proto'] || 'http';
  return {
    baseUrl: protocol + '://' + host + '/dsh-status-2417',
    token: String(req.headers.authorization || '').replace(/^Bearer\s+/i, ''),
    cookie: req.headers.cookie || '',
  };
}

export function normalizeAction(value) {
  const action = String(value || 'dashboard');
  if (!ACTIONS.has(action)) throw new Error('unsupported companion action');
  return action;
}

export async function waitForReadyFile(file, timeoutMs = 15_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const payload = JSON.parse(await readFile(file, 'utf8'));
      if (payload.error) throw new Error(payload.error);
      if (payload.ok === true) return payload;
    } catch (error) {
      if (error.code !== 'ENOENT' && !(error instanceof SyntaxError)) throw error;
    }
    await new Promise((resolveWait) => setTimeout(resolveWait, 100));
  }
  throw new Error('companion 进程已启动，但窗口未在 ' + Math.round(timeoutMs / 1000) + ' 秒内就绪');
}

export async function launchCompanion(req, actionValue = 'dashboard') {
  /* 这一行必须在一切之前：上一版 locateCompanion() 先抛错，
     整个函数一条日志都没打，导致「点了没反应」查了很久。 */
  console.log('[dsh-status] launch 0 开始 action=' + actionValue);
  const action = normalizeAction(actionValue);
  const located = locateCompanion();
  console.log('[dsh-status] launch 0.1 已定位 electron=' + located.executable);
  const dir = await mkdtemp(join(tmpdir(), 'dsh-status-060-'));
  console.log('[dsh-status] launch 1 临时目录已创建 dir=' + dir);
  const requestFile = join(dir, 'request.json');
  const readyFile = join(dir, 'ready.json');
  const request = {
    version: 1,
    action,
    connection: buildConnection(req),
    requestedAt: Date.now(),
  };
  await writeFile(requestFile, JSON.stringify(request), 'utf8');
  console.log('[dsh-status] launch 2 请求文件已写入');

  const childEnv = { ...process.env };
  delete childEnv.ELECTRON_RUN_AS_NODE;
  delete childEnv.ELECTRON_NO_ATTACH_CONSOLE;

  /* stdio: 'ignore' 会把 companion 的一切输出丢掉，出问题时无从查起。
     改成把它的 stdout/stderr 落到日志文件，崩溃/报错都能看见。 */
  let outFd = 'ignore';
  try {
    const logPath = join(tmpdir(), 'dsh-status-companion.log');
    outFd = openSync(logPath, 'a');
    console.log('[dsh-status] launch 3 companion 日志 -> ' + logPath);
  } catch (e) {
    console.log('[dsh-status] launch ② 日志文件打开失败，回退 ignore: ' + (e && e.message));
  }

  let child;
  try {
    child = spawn(
      located.executable,
      [located.root, '--request', requestFile],
      { detached: true, stdio: ['ignore', outFd, outFd], windowsHide: true, env: childEnv },
    );
  } finally {
    if (typeof outFd === 'number') {
      try { closeSync(outFd); } catch {}
    }
  }
  child.once('error', (error) => {
    console.error('[dsh-status] companion spawn error: ' + (error && error.message ? error.message : error));
  });
  child.unref();
  console.log('[dsh-status] launch 4 spawn 返回 pid=' + child.pid + ' 可执行文件=' + located.executable);

  try {
    /* 不要等 'spawn' 事件：DSH 的 host 是 Electron utility 进程，该事件不一定触发，
       等它就永远挂住（表现为点了按钮毫无反应、也没有任何错误）。
       用 child.pid 判断进程是否创建成功，之后靠 ready 文件确认就绪。 */
    console.log('[dsh-status] companion spawn pid=' + child.pid + ' conn=' + JSON.stringify({ baseUrl: request.connection.baseUrl, tokenLen: String(request.connection.token || '').length }));
    if (!child.pid) throw new Error('companion 进程创建失败（spawn 未返回 pid）');
    const ready = await waitForReadyFile(readyFile, 20000);
    console.log('[dsh-status] companion ready=' + JSON.stringify({ window: ready.window, pid: ready.pid }));
    return { pid: ready.pid || child.pid, window: ready.window || action };
  } catch (error) {
    try { child.kill(); } catch {}
    throw error;
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
