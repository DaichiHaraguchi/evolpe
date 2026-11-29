// 土台: 開いているプロジェクトのデータ(ページ・矢印・部品)と、その変更・戻る/進む・自動保存
// 機能(server/features/)は、ここの op() で操作を登録し、apply() で実行する
const fs = require('fs');
const path = require('path');
const projects = require('../lib/projects');
const slides = require('../lib/slides');
const parts = require('../lib/parts');
const store = require('../lib/store');
const fmt = require('../../public/js/shared/bd-format.mjs');

const PORT = Number(process.env.PORT) || 3333;

// ---- データ(ノードと線) ----
const deck = { version: 0, nodes: [], edges: [], parts: {} }; // parts = 部品の写しと、プロジェクトの部品(画像など)

// スライドの部品を探す: プロジェクトの写し → ライブラリ の順
const partCtx = {
  getPart(ref) {
    const r = fmt.splitRef(ref);
    if (!r) return null;
    // ライブラリを優先(版ごとに中身は変わらない)。ライブラリにないとき(他の人のファイルなど)は写しを使う
    if (r.version) return parts.find(ref) || deck.parts[`${r.id}@${r.version}`] || null;
    const mine = Object.values(deck.parts).filter(d => d.id === r.id).sort((a, b) => b.version - a.version)[0];
    return parts.find(r.id) || mine || null;
  },
  // 使った部品をプロジェクトに写す(ファイルを渡しても同じ表示になるように)
  usePart(def) {
    if (!def) return;
    const { origin, ...copy } = def;
    deck.parts[`${def.id}@${def.version}`] = copy;
  },
};
let seq = 0;
const newId = prefix => {
  let id;
  do { id = prefix + ++seq; } while (deck.nodes.some(n => n.id === id) || deck.edges.some(e => e.id === id));
  return id;
};
const mustNode = id => {
  const n = deck.nodes.find(n => n.id === String(id));
  if (!n) throw new Error('ノードがありません: ' + id);
  return n;
};
const mustEdge = id => {
  const e = deck.edges.find(e => e.id === String(id));
  if (!e) throw new Error('線がありません: ' + id);
  return e;
};
// 座標(キャンバスは無限なのでマイナスも可。ただし極端な値は丸める)
const LIMIT = 1e6;
const num = v => (typeof v === 'number' && Number.isFinite(v) ? Math.max(-LIMIT, Math.min(LIMIT, Math.round(v))) : undefined);
const list = (v, what) => {
  if (!Array.isArray(v) || v.length > 1000) throw new Error(what + ' の指定が正しくありません');
  return v;
};

// ---- 操作の登録 ----
// GUI(POST /api)と MCP の両方がこの操作を使う。1回の apply が「戻る」1回分
const ops = {};
function op(name, fn) {
  if (Object.hasOwn(ops, name)) throw new Error('同じ名前の操作がすでにあります: ' + name);
  ops[name] = fn;
}

// 戻る / 進む の履歴(変更前の状態を保存しておく)
const undoStack = [], redoStack = [];
const snapshot = () => JSON.stringify({ nodes: deck.nodes, edges: deck.edges, parts: deck.parts, theme: deck.theme });
const restore = s => { const d = JSON.parse(s); deck.nodes = d.nodes; deck.edges = d.edges; deck.parts = d.parts || {}; deck.theme = d.theme; };
// 外で行ったまとまった変更(アシスタントの1回の指示など)を、戻る1回分として履歴に積む
function pushUndo(before) {
  undoStack.push(before);
  if (undoStack.length > 200) undoStack.shift();
  redoStack.length = 0;
}

// ---- プロジェクトと保存(変更のたびに、開いているプロジェクトのフォルダへ自動保存) ----
// プロジェクト = フォルダ(project.json・pages/・images/・parts/。server/lib/store.js)
// テスト用: EVOLPE_FILE を指定すると、そのプロジェクトのフォルダだけを使う
const FIXED_FILE = process.env.EVOLPE_FILE ? path.resolve(process.env.EVOLPE_FILE) : null;
let file = null;       // 開いているプロジェクトのフォルダ(null = 何も開いていない)
let cfgMtime = -1;     // 最後に読んだ config.json の更新時刻
let diskStamp = '';    // 最後に読み書きしたときのフォルダの状態(ファイルの更新時刻)
let saveError = null;  // 保存に失敗したときのメッセージ(GUIに表示する)
const noProject = () => new Error(
  `プロジェクトが開かれていません。画面 (http://localhost:${PORT}) で作成するか開いてください。create_project ツールでも作成できます`);

// 開くプロジェクトを切り替える(戻る/進むの履歴は切り替え前のものなので消す)
function switchTo(f) {
  file = f;
  deck.nodes = []; deck.edges = []; deck.parts = {};
  undoStack.length = 0; redoStack.length = 0;
  diskStamp = ''; saveError = null;
  deck.version++;
  if (file) loadFile();
}

// 別のプロセス(例: Claude Desktop と Claude Code の両方)がプロジェクトを切り替えていたら合わせる
function syncProject() {
  if (FIXED_FILE) { if (file !== FIXED_FILE) switchTo(FIXED_FILE); return; }
  const m = projects.configMtime();
  if (m === cfgMtime) return;
  cfgMtime = m;
  const { current } = projects.readConfig();
  if (current !== file) switchTo(current);
}
function openProject(f) {
  if (!FIXED_FILE) { projects.setCurrentInConfig(f); cfgMtime = projects.configMtime(); }
  switchTo(f);
}

function load() {
  syncProject();
  if (file) loadFile();
}
// 読み込んでから、プロジェクトが開かれているかを確かめる(開かれていなければエラー)
function requireProject() {
  load();
  if (!file) throw noProject();
  return file;
}

// 読んだデータを、検証してから deck に入れる
function ingest(d) {
  deck.parts = {};
  for (const [ref, def] of Object.entries(d.parts || {})) {
    try {
      fmt.checkPart(def);
      // 画像の収め方の初めの値は「全体を表示」(以前は「引き伸ばす」で保存していた。自分で選んだもの = data-fit は、そのまま)
      if (def.kind === 'image' && def.scope === 'project' && def.params?.fit?.default === 'fill') def.params.fit.default = 'contain';
      if (ref === `${def.id}@${def.version}`) deck.parts[ref] = def;
    }
    catch (e) { console.error(`部品 ${ref} を読めませんでした: ${e.message}`); }
  }
  deck.nodes = d.nodes.filter(n => n && typeof n.id === 'string' && store.NODE_ID.test(n.id)).map(n => {
    const title = String(n.title ?? '');
    const node = { id: n.id, title, x: num(n.x) ?? 0, y: num(n.y) ?? 0, slides: slides.normalize(n.slides, title, partCtx) };
    // ページ名は表紙のタイトルに合わせる(外のエディタで HTML を直したときのため)
    const cover = slides.summary(node.slides[0], partCtx);
    if (cover.parts.includes('title')) node.title = cover.title;
    return node;
  });
  const ids = new Set(deck.nodes.map(n => n.id));
  deck.edges = (d.edges || []).filter(e => e && typeof e.id === 'string' && ids.has(e.from) && ids.has(e.to))
    .map(e => ({ id: e.id, from: e.from, to: e.to, label: String(e.label ?? '') }));
  deck.theme = typeof d.theme === 'string' && fmt.THEME_ID.test(d.theme) && d.theme !== 'default' ? d.theme : undefined; // 使うテーマの id
  deck.version = Math.max(deck.version + 1, Number(d.version) || 0);
}

// フォルダが(ほかのプロセスや、外のエディタで)書き換えられていたら読み直す
function loadFile() {
  if (!store.isProjectDir(file)) return;
  const st = store.stamp(file);
  if (st === diskStamp) return;
  diskStamp = st;
  try { ingest(store.read(file)); }
  catch (e) {
    // 構成(project.json)が読めないときは、保存しない(ページを消してしまわないように)
    saveError = 'プロジェクトを読み込めませんでした: ' + e.message;
    console.error(saveError);
  }
}

// 保存する部品: スライドで使っているものの写しと、プロジェクトの部品(画像など。使っていなくても残す)
function usedParts() {
  const used = new Set(deck.nodes.flatMap(n => n.slides.flatMap(sl => slides.partsUsed(sl.html))));
  return Object.fromEntries(Object.entries(deck.parts).filter(([ref, d]) => used.has(ref) || d.scope === 'project'));
}

function save() {
  if (!file) return;
  if (saveError && saveError.startsWith('プロジェクトを読み込めませんでした')) return;
  try {
    store.write(file, deck, usedParts());
    diskStamp = store.stamp(file);
    saveError = null;
  } catch (e) {
    saveError = e.message;
    console.error('保存に失敗しました:', e.message);
  }
}

function apply(name, args) {
  load(); // 他のプロセスの変更を先に取り込む
  if (!file) throw noProject();
  let result = null;
  if (name === 'undo' || name === 'redo') {
    const [from, to] = name === 'undo' ? [undoStack, redoStack] : [redoStack, undoStack];
    if (!from.length) throw new Error(name === 'undo' ? 'これ以上戻せません' : 'これ以上進めません');
    to.push(snapshot());
    restore(from.pop());
  } else {
    if (!Object.hasOwn(ops, name)) throw new Error('unknown op: ' + name);
    const before = snapshot();
    try { result = ops[name](args || {}); }
    catch (e) { restore(before); throw e; } // 失敗したら途中の変更を元に戻し、履歴にも残さない
    pushUndo(before);
  }
  deck.version++;
  save();
  return result;
}
// 履歴を使わない変更(画像の追加など)のあとに、版を進めて保存する
function changed() { deck.version++; save(); }

const currentProject = () => (file ? { name: projects.projectName(file), path: file } : null);
const deckForGui = () => ({ ...deck, project: currentProject(), saveError });

// 以前の1ファイル形式を変換して開く(store.convertLegacy で作ったフォルダに、読んだ中身を保存する)
function openConverted(dir, raw, legacyFile) {
  file = dir; diskStamp = '';
  ingest(raw); save();
  if (!FIXED_FILE) projects.forget(legacyFile);
  openProject(dir);
}

module.exports = {
  PORT, FIXED_FILE, deck, partCtx, ops, op, apply, changed, pushUndo, snapshot,
  newId, mustNode, mustEdge, num, list,
  load, requireProject, syncProject, openProject, openConverted, save,
  currentProject, deckForGui, noProject,
  get file() { return file; },
};
