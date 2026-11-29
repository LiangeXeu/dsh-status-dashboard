const { readFile } = require('node:fs/promises');
const { dirname, join } = require('node:path');

const ACTIONS = new Set(['launcher', 'dashboard', 'editor']);
const DATA_PATHS = new Set(['/summary', '/heat', '/ai-topics', '/health', '/github-plugins', '/ai-feed']);
const QUERY_KEYS = new Set(['force', 'hard', 'seed', 'interests']);

function normalizeConnection(value) {
  const input = value && typeof value === 'object' ? value : {};
  let baseUrl = '';
  try {
    const url = new URL(String(input.baseUrl || ''));
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('bad protocol');
    if (!url.pathname.endsWith('/dsh-status-2417')) throw new Error('bad route');
    baseUrl = url.toString().replace(/\/$/, '');
  } catch {
    throw new Error('invalid companion connection');
  }
  return {
    baseUrl,
    token: String(input.token || '').slice(0, 8192),
    cookie: String(input.cookie || '').slice(0, 16384),
  };
}

function normalizeDataPath(value) {
  const raw = String(value || '');
  if (raw.length > 2048 || !raw.startsWith('/')) throw new Error('invalid data path');
  const url = new URL(raw, 'http://companion.local');
  if (!DATA_PATHS.has(url.pathname)) throw new Error('data path not allowed');
  for (const key of url.searchParams.keys()) {
    if (!QUERY_KEYS.has(key)) throw new Error('query key not allowed');
  }
  return url.pathname + url.search;
}

async function readRequest(file) {
  const payload = JSON.parse(await readFile(file, 'utf8'));
  if (!payload || payload.version !== 1 || !ACTIONS.has(payload.action)) {
    throw new Error('invalid companion request');
  }
  return {
    action: payload.action,
    connection: normalizeConnection(payload.connection),
    requestedAt: Number(payload.requestedAt) || Date.now(),
  };
}

function requestFileFromArgv(argv) {
  const args = Array.isArray(argv) ? argv : [];
  const inline = args.find((arg) => arg.startsWith('--request='));
  if (inline) return inline.slice('--request='.length) || null;
  const index = args.indexOf('--request');
  if (index < 0) return null;
  for (let i = index + 1; i < args.length; i += 1) {
    const value = args[i];
    if (value && !value.startsWith('-') && /\.json$/i.test(value)) return value;
  }
  return null;
}

function readyFileOf(requestFile) {
  return join(dirname(requestFile), 'ready.json');
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

module.exports = {
  ACTIONS,
  DATA_PATHS,
  normalizeConnection,
  normalizeDataPath,
  readRequest,
  requestFileFromArgv,
  readyFileOf,
  clamp,
};
