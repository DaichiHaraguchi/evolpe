// 部品ライブラリ: アプリ全体に部品を溜めていく
// - 組み込みの部品: アプリ本体に同梱(parts/builtin/)。AI は書き込まない
// - 拡張の部品: 本体とは別の …/EVOLPE/extensions/<名前>/parts/(server/lib/extensions.js)。
//   読み込んでいる拡張の部品だけがライブラリに加わる。AI や利用者が作った部品は、拡張「my-parts」に入る
// 1つの版 = 1つのファイル「id@版.json」。直すと新しい版のファイルができる(古い版は残す)
const fs = require('fs');
const path = require('path');
const fmt = require('../../public/js/shared/bd-format.mjs');
const extensions = require('./extensions');

const BUILTIN_DIR = path.join(__dirname, '..', '..', 'parts', 'builtin');

// フォルダの中の部品を読む(別のプロセスが部品を作っても気づけるよう、変更があれば読み直す)
const cache = new Map(); // dir → { stamp, defs }
function readDir(dir, origin) {
  let names = [];
  try { names = fs.readdirSync(dir).filter(n => /^[a-z0-9-]+@\d+\.json$/.test(n)); } catch { return []; }
  const stamp = names.map(n => { try { return n + fs.statSync(path.join(dir, n)).mtimeMs; } catch { return n; } }).join('|');
  const hit = cache.get(dir);
  if (hit && hit.stamp === stamp) return hit.defs;
  const defs = [];
  for (const n of names) {
    try {
      const def = JSON.parse(fs.readFileSync(path.join(dir, n), 'utf8'));
      if (`${def.id}@${def.version}.json` !== n) continue;
      fmt.checkPart(def);
      defs.push({ ...def, origin });
    } catch (e) { console.error(`部品 ${n} を読めませんでした: ${e.message}`); }
  }
  cache.set(dir, { stamp, defs });
  return defs;
}
// 組み込みの部品と、読み込んでいる拡張の部品(ext = どの拡張か)
const extParts = () => extensions.loaded().flatMap(e => readDir(path.join(e.dir, 'parts'), 'user').map(d => ({ ...d, ext: e.name })));
const all = () => [...readDir(BUILTIN_DIR, 'builtin'), ...extParts()];
const fileOf = d => path.join(extensions.DIR, d.ext, 'parts', `${d.id}@${d.version}.json`);

// 「id@版」または「id」(最新の版)から部品を探す
function find(ref) {
  const r = fmt.splitRef(ref);
  if (!r) return null;
  const same = all().filter(d => d.id === r.id);
  if (r.version) return same.find(d => d.version === r.version) || null;
  return same.sort((a, b) => b.version - a.version)[0] || null;
}

// 一覧(各部品の最新の版)。query があれば名前・説明・id で絞り込む
function list(query) {
  const latest = new Map();
  for (const d of all()) if (!latest.has(d.id) || latest.get(d.id).version < d.version) latest.set(d.id, d);
  let out = [...latest.values()];
  if (query) {
    const q = String(query).toLowerCase();
    out = out.filter(d => [d.id, d.name, d.description].some(s => String(s || '').toLowerCase().includes(q)));
  }
  return out.sort((a, b) => (a.origin === b.origin ? 0 : a.origin === 'builtin' ? -1 : 1));
}

// 作った部品を保存する。行き先は拡張の中だけ(ext を指定しなければ my-parts)
function save(def, ext = extensions.MY_PARTS) {
  if (ext === extensions.MY_PARTS ? !canMyParts() : !extensions.isLoaded(ext)) {
    throw new Error('拡張を読み込んでいないので、部品を作れません(上のバーの「拡張」をオンにしてください)');
  }
  const dir = ext === extensions.MY_PARTS ? extensions.myPartsDir() : path.join(extensions.DIR, ext, 'parts');
  const { origin, ext: _e, ...copy } = def;
  fs.writeFileSync(path.join(dir, `${def.id}@${def.version}.json`), JSON.stringify(copy, null, 2) + '\n', { flag: 'wx' }); // 同じ版は上書きしない
  return { ...def, ext };
}
// my-parts をまだ作っていなくても、拡張を読み込んでいて、my-parts をオフにしていなければ作れる
function canMyParts() {
  const l = extensions.list();
  return l.session.load && !l.extensions.some(e => e.name === extensions.MY_PARTS && !e.enabled);
}

const clean = d => ({
  id: d.id, version: d.version, name: String(d.name), description: String(d.description || ''),
  defaultSize: d.defaultSize, ...(d.textBox ? { textBox: d.textBox } : {}), style: d.style || {},
  params: d.params || {}, ...(d.handles ? { handles: d.handles } : {}),
  ...(typeof d.kind === 'string' && fmt.PART_KIND.test(d.kind) ? { kind: d.kind } : { template: String(d.template) }), // 拡張の種類の部品には、ひな形はない
});

// 新しい部品を作る
function create(input) {
  if (all().some(d => d.id === input.id)) throw new Error(`部品「${input.id}」はすでにあります。直すときは update_part を使ってください`);
  const def = { ...clean({ ...input, version: 1 }), origin: 'user' };
  fmt.checkPart(def);
  return save(def);
}

// 部品を直して新しい版にする(組み込みの部品は直せない)
function update(id, changes) {
  const cur = find(id);
  if (!cur) throw new Error(`部品「${id}」がありません`);
  if (cur.origin === 'builtin') throw new Error('組み込みの部品は直せません。create_part で別の部品として作ってください');
  const def = { ...clean({ ...cur, ...changes, id: cur.id, version: cur.version + 1 }), origin: 'user' };
  fmt.checkPart(def);
  return save(def, cur.ext); // 元の部品と同じ拡張に入れる
}

// プロジェクトのファイルに入っていた部品を、ライブラリにない場合は取り込む
function adopt(def) {
  if (find(`${def.id}@${def.version}`)) return false;
  fmt.checkPart(def);
  save({ ...clean(def), origin: 'user' });
  return true;
}

// 作った部品(利用者の部品)を消す: すべての版を、その拡張の parts/.trash/ へ移す(念のため残す)
// すでにスライドに置いた部品は、プロジェクトの写しで表示が続く
function remove(id) {
  const vers = extParts().filter(d => d.id === id);
  if (!vers.length) throw new Error(all().some(d => d.id === id) ? '組み込みの部品は消せません' : `部品「${id}」がありません`);
  for (const d of vers) {
    const f = fileOf(d), trash = path.join(path.dirname(f), '.trash');
    fs.mkdirSync(trash, { recursive: true });
    fs.renameSync(f, path.join(trash, `${Date.now()}-${path.basename(f)}`));
  }
  return vers.length;
}
// 作った部品の名前・説明を直す(すべての版。見た目は変わらないので、版は増やさない)
function rename(id, name, description) {
  const vers = extParts().filter(d => d.id === id);
  if (!vers.length) throw new Error(all().some(d => d.id === id) ? '組み込みの部品の名前は変えられません' : `部品「${id}」がありません`);
  name = String(name ?? '').replace(/[\u0000-\u001f]/g, '').trim();
  if (!name) throw new Error('名前を入れてください');
  for (const d of vers) {
    const { origin, ext, ...def } = { ...d, name, ...(description !== undefined ? { description: String(description) } : {}) };
    fmt.checkPart(def);
    fs.writeFileSync(fileOf(d), JSON.stringify(def, null, 2) + '\n');
  }
  return find(id);
}

module.exports = { find, list, create, update, adopt, remove, rename };
