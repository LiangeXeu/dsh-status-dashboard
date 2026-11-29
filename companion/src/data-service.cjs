const { normalizeConnection, normalizeDataPath } = require('./security.cjs');

const TIMEOUTS = new Map([
  ['/summary', 20_000],
  ['/heat', 90_000],
  ['/ai-topics', 45_000],
  ['/ai-feed', 75_000],
  ['/github-plugins', 30_000],
  ['/health', 10_000],
]);

let connection = null;
const inflight = new Map();

function timeoutForPath(path) {
  return TIMEOUTS.get(String(path).split('?')[0]) || 30_000;
}

function dataError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function setConnection(value) {
  connection = normalizeConnection(value);
  return connection;
}

function getConnection() {
  return connection;
}

async function fetchData(value) {
  const path = normalizeDataPath(value);
  if (!connection) throw dataError('DATA_NO_CONNECTION', 'companion 尚未连接 DSH');
  if (inflight.has(path)) return inflight.get(path);

  const task = (async () => {
    const controller = new AbortController();
    const timeoutMs = timeoutForPath(path);
    const startedAt = Date.now();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const headers = { accept: 'application/json' };
      if (connection.token) headers.authorization = 'Bearer ' + connection.token;
      if (connection.cookie) headers.cookie = connection.cookie;
      const response = await fetch(connection.baseUrl + path, {
        headers,
        signal: controller.signal,
        cache: 'no-store',
      });
      const text = await response.text();
      let payload = null;
      try { payload = JSON.parse(text); } catch {}
      if (!response.ok || !payload || payload.ok !== true) {
        const detail = (payload && payload.error) || ('HTTP ' + response.status);
        throw dataError('DATA_HTTP', '[HOST:' + path + '] ' + detail);
      }
      const elapsed = Date.now() - startedAt;
      if (elapsed >= 5_000) console.log('[companion-data] GET ' + path + ' ok ' + elapsed + 'ms');
      return payload.data;
    } catch (error) {
      const elapsed = Date.now() - startedAt;
      if (error && (error.name === 'AbortError' || /aborted/i.test(String(error.message)))) {
        const wrapped = dataError('DATA_TIMEOUT', '[HOST:' + path + '] 等待超过 ' + Math.round(timeoutMs / 1000) + ' 秒，数据源抓取太慢');
        console.warn('[companion-data] ' + wrapped.message + ' after=' + elapsed + 'ms');
        throw wrapped;
      }
      if (error && error.code) {
        console.warn('[companion-data] ' + error.message + ' after=' + elapsed + 'ms');
        throw error;
      }
      const wrapped = dataError(
        'DATA_CONNECTION',
        '[HOST:' + path + '] 无法连接 DSH 桥接服务：' + String((error && error.message) || error),
      );
      console.warn('[companion-data] ' + wrapped.message + ' after=' + elapsed + 'ms');
      throw wrapped;
    } finally {
      clearTimeout(timer);
    }
  })();

  inflight.set(path, task);
  task.then(
    () => inflight.delete(path),
    () => inflight.delete(path),
  );
  return task;
}

module.exports = { setConnection, getConnection, fetchData, timeoutForPath };
