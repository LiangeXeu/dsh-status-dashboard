import { getSummary } from './data/status.js';
import { getHeat, peekHeat } from './data/heat.js';
import { getAiTopics } from './data/search.js';
import { getGithubPlugins, peekGithubPlugins } from './data/plugin-feed.js';
import { getAiFeed, peekAiFeed } from './data/ai-feed.js';
import { launchCompanion, normalizeAction } from './desktop-launcher.js';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

const ROUTE_SEGMENT = '/dsh-status-2417';
const AI_MIN_INTERVAL_MS = 3_000;

export const name = 'status-dashboard';
export const inject = ['webServer'];

function sendJson(res, status, body, head = false) {
  const text = JSON.stringify(body);
  try { console.log('[dsh-status] resp ' + status + ' len=' + text.length); } catch (e) {}
  res.statusCode = status;
  res.setHeader('content-type', 'application/json; charset=utf-8');
  res.setHeader('cache-control', 'no-store');
  res.setHeader('x-content-type-options', 'nosniff');
  res.end(head ? undefined : text);
}

export function apply(ctx) {
  let lastAiAt = 0;

  if (process.env.DSH_STATUS_DISABLE_WARMUP !== '1') {
    ctx.effect(() => {
      let alive = true;
      const tick = () => {
        if (!alive) return;
        /* 免费公开源立即并发预热；/ai-topics 可能调用计费搜索，故意不自动预热。 */
        void Promise.allSettled([
          getSummary(),
          getHeat(),
          getAiFeed(),
          getGithubPlugins(),
        ]);
      };
      const first = setTimeout(tick, 0);
      const timer = setInterval(tick, 10 * 60_000);
      if (typeof first.unref === 'function') first.unref();
      if (typeof timer.unref === 'function') timer.unref();
      return () => {
        alive = false;
        clearTimeout(first);
        clearInterval(timer);
      };
    }, 'dsh-status: warmup');
  }

async function handleRoute(ctx, req, res, getLastAiAt, setLastAiAt) {
  try { console.log('[dsh-status] hit ' + (req.method || 'GET') + ' ' + String(req.url || '')); } catch (e) {}
        const method = req.method || 'GET';
        if (method !== 'GET' && method !== 'HEAD' && method !== 'POST') {
          res.setHeader('allow', 'GET, HEAD, POST');
          sendJson(res, 405, { ok: false, error: 'method not allowed' });
          return;
        }

        let url;
        try {
          url = new URL(req.url || '/', 'http://localhost');
        } catch {
          sendJson(res, 400, { ok: false, error: 'bad request' }, method === 'HEAD');
          return;
        }

        const head = method === 'HEAD';
        const rest = url.pathname.slice(ROUTE_SEGMENT.length).replace(/\/+$/, '') || '/';
        if (rest === '/desktop/launch' || rest === '/skin-desktop/launch') {
          if (method !== 'POST') {
            res.setHeader('allow', 'POST');
            sendJson(res, 405, { ok: false, error: 'method not allowed' });
            return;
          }
          try {
            const action = normalizeAction(url.searchParams.get('action') || (rest === '/skin-desktop/launch' ? 'editor' : 'dashboard'));
            const result = await launchCompanion(req, action);
            sendJson(res, 200, { ok: true, ...result });
          } catch (error) {
            sendJson(res, 503, { ok: false, error: String(error.message || error) });
          }
          return;
        }
        if (method === 'POST') {
          res.setHeader('allow', 'GET, HEAD');
          sendJson(res, 405, { ok: false, error: 'method not allowed' });
          return;
        }
        if (rest === '/health') {
          sendJson(res, 200, {
            ok: true,
            service: 'dsh-status-dashboard',
            version: '0.6.0',
            time: Date.now(),
            heat: peekHeat(),
            plugins: peekGithubPlugins(),
            aiFeed: peekAiFeed(),
          }, head);
          return;
        }

        if (!['/summary', '/heat', '/ai-topics', '/github-plugins', '/ai-feed'].includes(rest)) {
          sendJson(res, 404, { ok: false, error: 'not found' }, head);
          return;
        }

        const force = url.searchParams.get('force') === '1';
        const hard = url.searchParams.get('hard') === '1';
        try {
          if (rest === '/github-plugins') {
            const data = await getGithubPlugins({ force });
            sendJson(res, 200, { ok: true, data }, head);
            return;
          }
          if (rest === '/ai-feed') {
            const data = await getAiFeed({ force });
            sendJson(res, 200, { ok: true, data }, head);
            return;
          }
          if (rest === '/ai-topics') {
            const now = Date.now();
            const lastAi = getLastAiAt();
            if (now - lastAi < AI_MIN_INTERVAL_MS) {
              sendJson(res, 429, {
                ok: false,
                error: '请求过于频繁，请稍后重试',
                retryAfterMs: AI_MIN_INTERVAL_MS - (now - lastAi),
              }, head);
              return;
            }
            setLastAiAt(now);
            const seed = url.searchParams.get('seed') || String(now);
            const data = await getAiTopics(ctx, { seed });
            sendJson(res, 200, { ok: true, data }, head);
            return;
          }
          const data = rest === '/heat' ? await getHeat({ force, hard }) : await getSummary(hard);
          sendJson(res, 200, { ok: true, data }, head);
        } catch (error) {
          const message = error && error.message ? error.message : String(error);
          console.warn('[dsh-status] ' + rest + ' 失败：' + message);
          sendJson(res, 502, { ok: false, error: message }, head);
        }
}
  const handler = (req, res) => handleRoute(ctx, req, res, () => lastAiAt, (v) => { lastAiAt = v; });

  ctx.effect(
    () => ctx.webServer.register({
      kind: 'prefix',
      path: ROUTE_SEGMENT,
      handler,
    }),
    'dsh-status: http route',
  );

  /* DSH 的 webServer 只放行 Electron 客户端：任何外部进程请求都会被
     "Browser access is disabled" 403 拦掉。而 0.6.0 的 companion 是
     独立 Electron 进程，走 DSH 路由注定连不上。
     这里自己开一个只绑 127.0.0.1 的桥接端口，带随机 token，
     专供 companion 取数；DSH 内部路由保持原样不动。 */
  /* 立刻启动桥接：放进 effect 会被延后调度，实测晚了 11 秒，
     用户在这期间点按钮就会拿到回退地址（DSH 端口）→ 403。 */
  const bridgeCleanup = (function startBridgeNow() {
    const token = randomBytes(16).toString('hex');
    const bridge = createServer((req, res) => {
      const auth = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
      if (auth !== token) {
        sendJson(res, 403, { ok: false, error: 'bridge token mismatch' });
        return;
      }
      Promise.resolve(handler(req, res)).catch((error) => {
        try { sendJson(res, 500, { ok: false, error: String((error && error.message) || error) }); } catch {}
      });
    });
    bridge.on('error', (error) => {
      console.warn('[dsh-status] bridge 端口开启失败：' + (error && error.message ? error.message : error));
    });
    bridge.listen(0, '127.0.0.1', () => {
      const port = bridge.address().port;
      const info = { port, token, pid: process.pid };
      globalThis.__DSH_STATUS_BRIDGE__ = info;
      console.log('[dsh-status] bridge 已监听 127.0.0.1:' + port);
      /* 落盘一份：宿主重启换端口时外部可读，也便于排障。
         自动化测试禁止写该文件，避免覆盖真实宿主的 endpoint。 */
      if (process.env.DSH_STATUS_DISABLE_BRIDGE_ENDPOINT !== '1') {
        try {
          const dir = join(tmpdir(), 'dsh-status-bridge');
          mkdirSync(dir, { recursive: true });
          const file = join(dir, 'endpoint.json');
          /* 多进程会互相覆盖：先看已有文件的 pid 是否还活着，
             活着就写成带 pid 的独立文件，避免后来的进程抢走这个键。 */
          let occupied = false;
          try {
            const prev = JSON.parse(readFileSync(file, 'utf8'));
            if (prev && prev.pid && prev.pid !== process.pid) {
              try { process.kill(prev.pid, 0); occupied = true; } catch (e) { occupied = false; }
            }
          } catch (e) {}
          writeFileSync(occupied ? join(dir, 'endpoint-' + process.pid + '.json') : file, JSON.stringify(info), 'utf8');
        } catch (e) {}
      }
    });
    return () => {
      globalThis.__DSH_STATUS_BRIDGE__ = null;
      try { bridge.close(); } catch {}
    };
  })();
  ctx.effect(() => bridgeCleanup, 'dsh-status: bridge');

  return {
    bridgeEndpoint: () => globalThis.__DSH_STATUS_BRIDGE__ || null,
  };
}
