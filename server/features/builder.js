// 機能: 部品作成支援(アプリ内のチャットの「部品作成支援」)に渡す、拡張を作る道具
// - 書けるのは …/EVOLPE/extensions/<名前>/ の中の .js / .mjs / .css / .json だけ(サーバーが場所を確かめる)
// - 書く前の版は .history/ に自動で残し、前の版に戻せる
// - main.js は動かさずに文法だけ確かめる。画面で読み込んだときのエラーは記録して、AI が読めるようにする
// - アシスタントは Claude Code のファイル操作・コマンドの道具を持たない(server/lib/agent.js)。書く手段はこの道具だけ
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { tool } = require('../core/mcp');
const { post } = require('../core/http');
const extensions = require('../lib/extensions');
const core = require('../core/deck');

const builder = { roles: ['builder'] }, both = { roles: ['slides', 'builder'] };
const NAME = /^[a-z0-9][a-z0-9-]{1,40}$/;                   // 新しく作る拡張の名前(フォルダ名)
const REL = /^[A-Za-z0-9_-][A-Za-z0-9_./-]{0,120}\.(m?js|css|json)$/;
const MAX_FILE = 200 * 1024, MAX_FILES = 50;
const DOCS = path.join(__dirname, '..', '..', 'docs');
const ERRORS_FILE = path.join(path.dirname(extensions.DIR), 'extension-errors.json');

// 拡張のフォルダの中のファイルの場所(外に出るもの・リンクを通るものは断る)
function target(name, rel) {
  name = String(name || ''); rel = String(rel || '');
  if (!NAME.test(name)) throw new Error('拡張の名前は、小文字の英数字とハイフン(2〜41文字)にしてください');
  if (!REL.test(rel) || rel.split('/').some(p => p === '..' || p === '.' || p === '' || p.startsWith('.'))) {
    throw new Error('ファイルは拡張のフォルダの中の .js / .mjs / .css / .json だけです(.. や . で始まる名前は使えません)');
  }
  const root = path.join(extensions.DIR, name), file = path.join(root, rel);
  if (!file.startsWith(root + path.sep)) throw new Error('拡張のフォルダの外には書けません');
  // 途中にリンク(シンボリックリンク)があれば断る(フォルダの外へ抜けないように)
  for (let p = extensions.DIR, parts = path.relative(extensions.DIR, file).split(path.sep), i = 0; i < parts.length; i++) {
    p = path.join(p, parts[i]);
    try { if (fs.lstatSync(p).isSymbolicLink()) throw new Error('リンクを通るところには書けません'); }
    catch (e) { if (e.code === 'ENOENT') break; throw e; }
  }
  return { root, file };
}
const listFiles = (dir, base = '') => {
  let out = [];
  for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
    if (d.name.startsWith('.')) continue;
    const rel = base ? `${base}/${d.name}` : d.name;
    if (d.isDirectory()) out = out.concat(listFiles(path.join(dir, d.name), rel));
    else if (d.isFile()) out.push(rel);
  }
  return out;
};

// ---- 文法の確かめ(動かさない: node --check) ----
function checkSyntax(code) {
  return new Promise(resolve => {
    const p = spawn(process.execPath, ['--check', '--input-type=module'], { stdio: ['pipe', 'ignore', 'pipe'], timeout: 10000 });
    let err = '';
    p.stderr.on('data', d => { err += d; });
    p.on('close', c => resolve(c === 0 ? null : err.replace(/\[stdin\]/g, 'main.js').trim().split('\n').filter(l => !/^\s+at /.test(l)).slice(0, 8).join('\n')));
    p.stdin.end(code);
  });
}

// ---- 道具 ----
tool({ name: 'list_extensions', description: '拡張の一覧(名前・説明・部品の数・画面の機能があるか・オン/オフ)と、それぞれのファイル',
  inputSchema: { type: 'object', properties: {} } },
() => {
  const l = extensions.list();
  return JSON.stringify({ loaded: l.session.load, extensions: l.extensions.map(e => {
    let files = [];
    try { files = listFiles(path.join(extensions.DIR, e.name)); } catch {}
    return { name: e.name, title: e.title, description: e.description, parts: e.parts, main: e.main, enabled: e.enabled, files };
  }) });
}, builder);

tool({ name: 'read_extension_file', description: '拡張のファイルを読む(name = 拡張の名前、path = 拡張のフォルダの中のパス。例: main.js)',
  inputSchema: { type: 'object', properties: { name: { type: 'string' }, path: { type: 'string' } }, required: ['name', 'path'] } },
a => { const { file } = target(a.name, a.path); return fs.readFileSync(file, 'utf8'); }, builder);

tool({ name: 'write_extension_file', description: '拡張のファイルを書く(新しく作る・丸ごと書き換える)。書けるのは extensions/<name>/ の中の .js / .mjs / .css / .json だけ。' +
  '新しい拡張なら extension.json({ "title", "description", "version" })と main.js を書く。main.js は書いたあと自動で文法を確かめる。前の版は自動で残る',
  inputSchema: { type: 'object', properties: { name: { type: 'string', description: '拡張の名前(小文字の英数字とハイフン)' },
    path: { type: 'string', description: '拡張のフォルダの中のパス(例: main.js)' }, content: { type: 'string' } }, required: ['name', 'path', 'content'] } },
async a => {
  const { root, file } = target(a.name, a.path);
  const content = String(a.content ?? '');
  if (Buffer.byteLength(content) > MAX_FILE) throw new Error(`ファイルが大きすぎます(${MAX_FILE / 1024}KB まで)`);
  if (a.path === 'extension.json') { try { JSON.parse(content); } catch (e) { throw new Error('extension.json が JSON として読めません: ' + e.message); } }
  if (fs.existsSync(root) && !fs.existsSync(file) && listFiles(root).length >= MAX_FILES) throw new Error(`1つの拡張のファイルは ${MAX_FILES} 個までです`);
  // 前の版を残す(.history/<時刻>/<パス>)
  if (fs.existsSync(file)) {
    const h = path.join(root, '.history', new Date().toISOString().replace(/[:.]/g, '-'), a.path);
    fs.mkdirSync(path.dirname(h), { recursive: true });
    fs.copyFileSync(file, h);
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  let msg = `${a.name}/${a.path} を書きました`;
  if (/\.m?js$/.test(a.path)) {
    const err = await checkSyntax(content);
    msg += err ? `。ただし文法の間違いがあります。直してください:\n${err}` : '(文法は問題ありません)';
  }
  return msg + '\n作り終えると拡張の一覧が開くので、利用者は「この版を読み込む」で確かめてから使えます(リロードは要りません)';
}, builder);

tool({ name: 'remove_extension', description: '拡張を消す(フォルダごと extensions/.trash/ に移す。すぐには消えないので戻せる)。利用者が消してほしいと言ったときだけ使う。' +
  '画面の機能(main.js)が動いていた拡張も、作り終えたときに外れる(リロードは要らない)',
  inputSchema: { type: 'object', properties: { name: { type: 'string', description: '拡張の名前(list_extensions の name)' } }, required: ['name'] } },
a => {
  const r = extensions.remove(String(a.name || ''));
  return `拡張「${r.name}」を消しました(${r.trash} に移しました。そこからフォルダを extensions/ に戻せば元に戻ります)。画面の機能が動いていたなら、利用者に ⌘R で読み直してもらってください`;
}, builder);

tool({ name: 'list_extension_history', description: '拡張のファイルの、残っている前の版の一覧(新しい順)',
  inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
a => {
  const { root } = target(a.name, 'main.js');
  const h = path.join(root, '.history');
  let out = [];
  try { out = fs.readdirSync(h).sort().reverse().map(at => ({ at, files: listFiles(path.join(h, at)) })); } catch {}
  return JSON.stringify(out.slice(0, 30));
}, builder);

tool({ name: 'restore_extension_file', description: '拡張のファイルを前の版に戻す。at を省くと一番新しい前の版。今の版も前の版として残る',
  inputSchema: { type: 'object', properties: { name: { type: 'string' }, path: { type: 'string' }, at: { type: 'string', description: 'list_extension_history の at' } }, required: ['name', 'path'] } },
a => {
  const { root, file } = target(a.name, a.path);
  const h = path.join(root, '.history');
  let ats = [];
  try { ats = fs.readdirSync(h).sort().reverse().filter(at => fs.existsSync(path.join(h, at, a.path))); } catch {}
  const at = a.at ? ats.find(x => x === String(a.at)) : ats[0];
  if (!at) throw new Error('戻せる前の版がありません');
  const prev = fs.readFileSync(path.join(h, at, a.path));
  if (fs.existsSync(file)) {
    const keep = path.join(h, new Date().toISOString().replace(/[:.]/g, '-'), a.path);
    fs.mkdirSync(path.dirname(keep), { recursive: true });
    fs.copyFileSync(file, keep);
  }
  fs.writeFileSync(file, prev);
  return `${a.name}/${a.path} を ${at} の版に戻しました`;
}, builder);

// ---- 画面で読み込んだときのエラー(画面が送ってくる → AI が読む) ----
function readErrors() { try { return JSON.parse(fs.readFileSync(ERRORS_FILE, 'utf8')); } catch { return []; } }
post('/extensions/error', ({ name, message, stack }) => {
  const list = readErrors();
  list.push({ name: String(name || '').slice(0, 64), at: new Date().toISOString(), message: String(message || '').slice(0, 1000), stack: String(stack || '').slice(0, 3000) });
  fs.mkdirSync(path.dirname(ERRORS_FILE), { recursive: true });
  fs.writeFileSync(ERRORS_FILE, JSON.stringify(list.slice(-50), null, 2));
  return {};
});
tool({ name: 'get_extension_errors', description: '画面で拡張を読み込んだときに起きたエラー(新しいものから)。name で絞り込める。直すときの手がかりに使う',
  inputSchema: { type: 'object', properties: { name: { type: 'string' } } } },
a => {
  const list = readErrors().filter(e => !a.name || e.name === a.name).reverse().slice(0, 10);
  return list.length ? JSON.stringify(list) : 'エラーの記録はありません';
}, builder);

// ---- 説明書・操作の一覧(必要なときだけ読む) ----
tool({ name: 'get_extension_guide', description: '拡張の作り方の説明書(フォルダの形・main.js の書き方・使える app の窓口・例)。拡張を作る・直す前に必ず読む',
  inputSchema: { type: 'object', properties: {} } },
() => fs.readFileSync(path.join(DOCS, 'extensions.md'), 'utf8') +
  `\n\n## 本体の操作の名前(自動で作った一覧。app.deck.op で呼べる)\n${Object.keys(core.ops).sort().join(', ')}\n`, builder);

tool({ name: 'get_app_help', description: 'このアプリにもうある操作・ショートカット・機能の一覧。操作のしかたを聞かれたとき、作る前にすでにある機能かを確かめるときに読む',
  inputSchema: { type: 'object', properties: {} } },
() => fs.readFileSync(path.join(DOCS, 'operations.md'), 'utf8'), both);
