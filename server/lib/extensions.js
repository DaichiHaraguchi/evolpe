// 拡張: 本体とは別の場所(…/EVOLPE/extensions/<名前>/)に足したもの。読み込まなければ元のアプリに戻る
//   extension.json   名前(title)・説明(description)・版(version)
//   parts/*.json     見た目の部品(部品ライブラリに加わる)
//   themes/*.json    テーマ / overlays/*.json 重ねる飾り(ページ番号など。server/lib/themes.js)
//   main.js          画面に機能を足す JavaScript(ブラウザの中だけで動く。サーバーでは動かさない)
// アプリを起動したときは、いつも拡張なし(オフ)。画面の「拡張」ボタンでオンにすると読み込む(オン・オフと拡張ごとの切り替えは extensions.json に残す)
// MCP だけのプロセス(チャットのアシスタント用)も同じファイルを読むので、答えが共有される
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { appDataDir } = require('./projects');

const DIR = process.env.EVOLPE_EXT_DIR || path.join(appDataDir(), 'extensions');
const STATE_FILE = path.join(path.dirname(DIR), 'extensions.json');
const OLD_PARTS_DIR = path.join(appDataDir(), 'parts'); // 以前の「作った部品」の置き場所
const MY_PARTS = 'my-parts';                               // AI や利用者が作った部品を入れる拡張
const NAME = /^[^./\\:*?"<>|\u0000-\u001f][^/\\:*?"<>|\u0000-\u001f]{0,63}$/u; // フォルダ名(外に出られない名前だけ)

// ---- 状態(起動時の答え・オン・オフ・確かめた版) ----
// { session: { decided, load }, disabled: [名前], approved: { 名前: main.js の指紋 } }
function readState() {
  try {
    const s = JSON.parse(fs.readFileSync(STATE_FILE, 'utf8'));
    return { session: { decided: !!s.session?.decided, load: !!s.session?.load },
      disabled: Array.isArray(s.disabled) ? s.disabled.filter(n => typeof n === 'string') : [],
      approved: s.approved && typeof s.approved === 'object' ? s.approved : {} };
  } catch { return { session: { decided: false, load: false }, disabled: [], approved: {} }; }
}
function writeState(s) {
  fs.mkdirSync(path.dirname(STATE_FILE), { recursive: true });
  const tmp = `${STATE_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(s, null, 2));
  fs.renameSync(tmp, STATE_FILE);
}

// アプリの起動時(画面のサーバーが始まるとき): 拡張なし(オフ)に戻す
function resetSession() { const s = readState(); s.session = { decided: false, load: false }; writeState(s); }
// オン・オフ(画面の「拡張」ボタン)。オンにするなら、そのときの main.js を「確かめた版」として覚える(あとで直されたものがわかる)
function decide(load) {
  const s = readState();
  s.session = { decided: true, load: !!load };
  if (load) for (const e of scan()) if (e.hash) s.approved[e.name] = e.hash;
  writeState(s);
}
// 利用者が中身を確かめた: 今の main.js をこの拡張の「確かめた版」にする(直された・新しく増えた印が消え、読み込める)
function approve(name) {
  const e = scan().find(x => x.name === name);
  if (!e) throw new Error(`拡張「${name}」がありません`);
  const s = readState();
  if (e.hash) s.approved[name] = e.hash;
  writeState(s);
}
function setEnabled(name, on) {
  if (!scan().some(e => e.name === name)) throw new Error(`拡張「${name}」がありません`);
  const s = readState(), d = new Set(s.disabled);
  on ? d.delete(name) : d.add(name);
  s.disabled = [...d];
  writeState(s);
}

// ---- フォルダを調べる ----
const fileHash = f => { try { return crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 16); } catch { return null; } };
function scan() {
  let names = [];
  try { names = fs.readdirSync(DIR, { withFileTypes: true }).filter(d => d.isDirectory() && NAME.test(d.name)).map(d => d.name); } catch { return []; }
  return names.sort().map(name => {
    const dir = path.join(DIR, name);
    let info = {};
    try { info = JSON.parse(fs.readFileSync(path.join(dir, 'extension.json'), 'utf8')) || {}; } catch {}
    const count = (sub, re) => { try { return fs.readdirSync(path.join(dir, sub)).filter(n => re.test(n)).length; } catch { return 0; } };
    const parts = count('parts', /^[a-z0-9-]+@\d+\.json$/);
    const themes = count('themes', /^[a-z0-9][a-z0-9-]{0,40}\.json$/), overlays = count('overlays', /^[a-z0-9][a-z0-9-]{0,40}\.json$/);
    return { name, dir, title: String(info.title || name).slice(0, 60), description: String(info.description || '').slice(0, 300),
      version: String(info.version || '').slice(0, 20), parts, themes, overlays, hash: fileHash(path.join(dir, 'main.js')) };
  });
}
// 一覧(画面に出す)。読み込み中か・新しく増えた/直されたか も付ける
function list() {
  const s = readState();
  return {
    session: s.session,
    extensions: scan().map(({ dir, ...e }) => ({ ...e, main: !!e.hash, enabled: !s.disabled.includes(e.name),
      changed: e.hash ? (s.approved[e.name] ? s.approved[e.name] !== e.hash : 'new') : false })),
  };
}
// 今読み込んでいる拡張(起動時に「読み込む」を選び、オフにしていないもの)
function loaded() {
  const s = readState();
  if (!s.session.load) return [];
  return scan().filter(e => !s.disabled.includes(e.name));
}
const isLoaded = name => loaded().some(e => e.name === name);

// 拡張のファイルを配るときのパス(拡張のフォルダの中だけ。決まった種類のファイルだけ)
function filePath(name, rel) {
  if (!NAME.test(name) || !isLoaded(name)) return null;
  if (!/^[A-Za-z0-9_-][A-Za-z0-9_./-]{0,200}$/.test(rel) || rel.split('/').some(p => p === '' || p.startsWith('.'))) return null; // .history などは配らない
  if (!/\.(m?js|css|json)$/.test(rel)) return null;
  const root = path.join(DIR, name), f = path.join(root, rel);
  return f.startsWith(root + path.sep) ? f : null;
}

// ---- 作った部品の置き場所(my-parts 拡張) ----
function myPartsDir() {
  const dir = path.join(DIR, MY_PARTS);
  fs.mkdirSync(path.join(dir, 'parts'), { recursive: true });
  const info = path.join(dir, 'extension.json');
  if (!fs.existsSync(info)) fs.writeFileSync(info, JSON.stringify({ title: '作った部品', description: 'AI やあなたが作った部品' }, null, 2) + '\n');
  return path.join(dir, 'parts');
}
// AI や利用者が作ったものを入れる拡張(my-parts・my-themes など)に書けるか: 拡張を読み込んでいて、その拡張をオフにしていない
function canWriteOwn(name) {
  const l = list();
  return l.session.load && !l.extensions.some(e => e.name === name && !e.enabled);
}
// AI や利用者が作ったものを入れる拡張のフォルダ(なければ作る)。sub = その中のフォルダ(parts・themes)
function ownDir(name, title, description, sub) {
  const dir = path.join(DIR, name);
  fs.mkdirSync(path.join(dir, sub), { recursive: true });
  const info = path.join(dir, 'extension.json');
  if (!fs.existsSync(info)) fs.writeFileSync(info, JSON.stringify({ title, description }, null, 2) + '\n');
  return path.join(dir, sub);
}

// 以前の置き場所(…/EVOLPE/parts/。Branch Deck のころの …/BranchDeck/parts/ を写したもの)の部品を、my-parts 拡張へ移す(1回だけ)
function migrate() {
  let names = [];
  try { names = fs.readdirSync(OLD_PARTS_DIR).filter(n => /^[a-z0-9-]+@\d+\.json$/.test(n)); } catch { return; }
  if (!names.length) return;
  const to = myPartsDir();
  for (const n of names) {
    const dst = path.join(to, n);
    if (fs.existsSync(dst)) continue;
    fs.renameSync(path.join(OLD_PARTS_DIR, n), dst);
  }
  console.error(`作った部品 ${names.length} 個を、拡張「${MY_PARTS}」に移しました`);
}

// ---- 消す(すぐには消さず extensions/.trash/<名前>-<時刻>/ に移す。そこから戻せる) ----
function toTrash(name) {
  const trash = path.join(DIR, '.trash');
  fs.mkdirSync(trash, { recursive: true });
  const to = path.join(trash, `${name}-${new Date().toISOString().replace(/[:.]/g, '-')}`);
  fs.renameSync(path.join(DIR, name), to);
  return to;
}
function remove(name) {
  if (!scan().some(e => e.name === name)) throw new Error(`拡張「${name}」がありません`);
  const to = toTrash(name);
  const s = readState();
  s.disabled = s.disabled.filter(n => n !== name);
  delete s.approved[name];
  writeState(s);
  return { name, trash: to };
}

// ---- 書き出し・取り込み(人と分け合う) ----
// 1つのファイル(JSON)にまとめる: { format, version, name, files: { パス: 中身 } }。拡張の中身は文字のファイルだけ
const FORMAT = 'evolpe-extension', OLD_FORMATS = ['branch-deck-extension']; // 以前の名前で書き出したものも読む
const REL = /^[A-Za-z0-9_-][A-Za-z0-9_.@/-]{0,120}\.(m?js|css|json)$/;
const MAX_FILE = 200 * 1024, MAX_FILES = 50, MAX_TOTAL = 2 * 1024 * 1024;
const okRel = rel => REL.test(rel) && !rel.split('/').some(p => p === '' || p === '.' || p === '..' || p.startsWith('.'));
function walk(dir, base = '') {
  let out = [];
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (d.name.startsWith('.')) continue; // .history などは入れない
    const rel = base ? `${base}/${d.name}` : d.name;
    if (d.isDirectory()) out = out.concat(walk(path.join(dir, d.name), rel));
    else if (d.isFile() && okRel(rel)) out.push(rel);
  }
  return out;
}
function pack(name) {
  if (!scan().some(e => e.name === name)) throw new Error(`拡張「${name}」がありません`);
  const dir = path.join(DIR, name), files = {};
  for (const rel of walk(dir)) files[rel] = fs.readFileSync(path.join(dir, rel), 'utf8');
  return { format: FORMAT, version: 1, name, files };
}
// 取り込む。同じ名前があれば、overwrite のときだけ置き換える(前のものは extensions/.trash/ に残す)
// 画面の機能(main.js)があるものはオフにしておく(中身を確かめてから、利用者が一覧でオンにする)
function unpack(bundle, { overwrite = false } = {}) {
  if (!bundle || ![FORMAT, ...OLD_FORMATS].includes(bundle.format) || bundle.version !== 1) throw new Error('拡張のファイルではありません(.evolpe-ext.json を選んでください)');
  const name = String(bundle.name || '');
  if (!NAME.test(name)) throw new Error('拡張の名前が正しくありません');
  const files = bundle.files && typeof bundle.files === 'object' ? Object.entries(bundle.files) : [];
  if (!files.length) throw new Error('拡張の中身がありません');
  if (files.length > MAX_FILES) throw new Error(`ファイルは ${MAX_FILES} 個までです`);
  let total = 0;
  for (const [rel, text] of files) {
    if (!okRel(rel)) throw new Error(`使えないファイルの名前です: ${rel}`);
    if (typeof text !== 'string') throw new Error(`ファイルの中身が正しくありません: ${rel}`);
    const n = Buffer.byteLength(text);
    if (n > MAX_FILE) throw new Error(`ファイルが大きすぎます(${MAX_FILE / 1024}KB まで): ${rel}`);
    total += n;
    if (rel.endsWith('.json')) { try { JSON.parse(text); } catch { throw new Error(`JSON として読めません: ${rel}`); } }
  }
  if (total > MAX_TOTAL) throw new Error('拡張が大きすぎます(2MB まで)');
  if (!files.some(([rel]) => rel === 'extension.json')) throw new Error('extension.json がありません');
  const dir = path.join(DIR, name);
  if (fs.existsSync(dir)) {
    if (!overwrite) return { exists: true, name };
    toTrash(name);
  }
  // 一時フォルダに書いてから入れ替える(途中で失敗しても、半端なものが残らないように)
  const tmp = path.join(DIR, `.import-${process.pid}-${Date.now()}`);
  try {
    for (const [rel, text] of files) {
      const f = path.join(tmp, rel);
      if (!f.startsWith(tmp + path.sep)) throw new Error(`使えないファイルの名前です: ${rel}`);
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, text);
    }
    fs.renameSync(tmp, dir);
  } catch (e) { fs.rmSync(tmp, { recursive: true, force: true }); throw e; }
  const main = files.some(([rel]) => rel === 'main.js');
  if (main) setEnabled(name, false);
  return { name, main, files: files.length };
}

module.exports = { remove, pack, unpack, DIR, MY_PARTS, canWriteOwn, ownDir, resetSession, decide, setEnabled, approve, list, loaded, isLoaded, filePath, myPartsDir, migrate };
