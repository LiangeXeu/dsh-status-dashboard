const { readFile } = require('node:fs/promises');
const { dirname, join, sep, resolve, relative, isAbsolute, extname } = require('node:path');
const { pathToFileURL, fileURLToPath } = require('node:url');

const PRESET_ROOT = resolve(__dirname, '..', 'presets');
const MIME = { '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };

const PRESETS = {
  qingxiao: { name: '清宵 · 星潮', file: join(__dirname, '..', 'presets', 'qingxiao', 'skin.json') },
  qiyu: { name: '绮羽 · 星晶', file: join(__dirname, '..', 'presets', 'qiyu', 'skin.json') },
};

async function listSkins() {
  return Object.entries(PRESETS).map(([id, preset]) => ({ id, name: preset.name }));
}

async function loadSkin(id) {
  const preset = PRESETS[id];
  if (!preset) throw new Error('未知皮肤：' + String(id));
  const skin = JSON.parse(await readFile(preset.file, 'utf8'));
  return { skin, assetBase: pathToFileURL(dirname(preset.file) + sep).toString() };
}

async function embedAsset(src) {
  const value = String(src || '');
  if (/^(data:|https?:)/i.test(value)) return value;
  if (!value) throw new Error('素材地址为空');
  const filePath = value.startsWith('file:') ? fileURLToPath(value) : resolve(value);
  const rel = relative(PRESET_ROOT, filePath);
  if (rel.startsWith('..') || isAbsolute(rel)) throw new Error('只允许导出内置预设目录中的素材');
  const mime = MIME[extname(filePath).toLowerCase()];
  if (!mime) throw new Error('不支持的素材类型');
  const data = await readFile(filePath);
  return 'data:' + mime + ';base64,' + data.toString('base64');
}

module.exports = { listSkins, loadSkin, embedAsset };
