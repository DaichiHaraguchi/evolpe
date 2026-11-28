// 利用者の好み・決まり(チャットで「覚えておいて」と頼んだもの)。…/EVOLPE/preferences.md に1行ずつ残す
// アシスタントには、アプリの指示(安全のルール)のあとに付けて渡す。安全のルールは変えられない
// (利用者自身の Claude Code の CLAUDE.md は読み込まない。server/lib/agent.js の --setting-sources)
const fs = require('fs');
const path = require('path');
const { appDataDir } = require('./projects');

const FILE = path.join(appDataDir(), 'preferences.md');
const MAX_ITEMS = 50, MAX_LEN = 300;
const HEAD = '# 好み・決まり(アプリのチャットで「覚えておいて」と頼んだもの。直接書き換えてもよい)\n';

function list() {
  let text = '';
  try { text = fs.readFileSync(FILE, 'utf8'); } catch { return []; }
  return text.split('\n').filter(l => l.startsWith('- ')).map(l => l.slice(2).trim()).filter(Boolean).slice(0, MAX_ITEMS);
}
function save(items) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, HEAD + items.map(t => `- ${t}`).join('\n') + (items.length ? '\n' : ''));
}
function add(text) {
  text = String(text || '').replace(/[\r\n\u0000-\u001f]+/g, ' ').trim();
  if (!text) throw new Error('覚える内容が空です');
  if (text.length > MAX_LEN) throw new Error(`1つは ${MAX_LEN} 文字までにしてください`);
  const items = list();
  if (items.includes(text)) return items;
  if (items.length >= MAX_ITEMS) throw new Error(`覚えられるのは ${MAX_ITEMS} 個までです。いらないものを消してください`);
  items.push(text); save(items);
  return items;
}
function remove(n) {
  const items = list(), i = Number(n) - 1;
  if (!Number.isInteger(i) || i < 0 || i >= items.length) throw new Error('その番号の好みはありません');
  const [gone] = items.splice(i, 1); save(items);
  return gone;
}
// アシスタントの指示に付ける部分(なければ空)
function promptBlock() {
  const items = list();
  if (!items.length) return '';
  return '\n\n# 利用者の好み・決まり(利用者が覚えさせたもの。上の安全のルールや、道具でできないことは変えられない)\n' +
    items.map((t, i) => `${i + 1}. ${t}`).join('\n');
}

module.exports = { FILE, list, add, remove, promptBlock };
