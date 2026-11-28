// プロジェクトの保存形式 = フォルダ
//   project.json        全体の構成(ページの位置・名前・矢印)
//   pages/<ページ>.html  ページ(ノード)ごとの HTML。スライドは <section data-slide="…"> で並ぶ
//   images/             画像(プロジェクトの部品が指す)
//   videos/             動画と、その止めたコマ(.jpg)
//   parts/              プロジェクトの部品(画像・動画の部品・使っている部品の写し)「id@版.json」
const fs = require('fs');
const path = require('path');
const fmt = require('../../public/js/shared/bd-format.mjs');

const FORMAT = 3;
const NODE_ID = /^[A-Za-z0-9_-]{1,64}$/; // ページのファイル名に使うので、英数字・_・- だけ

const isDir = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const isProjectDir = dir => isDir(dir) && fs.existsSync(path.join(dir, 'project.json'));

// 一時ファイルに書いてから置き換える(途中で落ちても壊れない)。中身が同じなら書かない
function writeIfChanged(file, text) {
  try { if (fs.readFileSync(file, 'utf8') === text) return false; } catch {}
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, text);
  fs.renameSync(tmp, file);
  return true;
}

// 変更の検出用: 構成・ページ・部品のファイルの更新時刻をまとめた文字列
function stamp(dir) {
  const list = [];
  const add = (rel) => { try { list.push(rel + ':' + fs.statSync(path.join(dir, rel)).mtimeMs); } catch {} };
  add('project.json');
  for (const sub of ['pages', 'parts']) {
    let names = [];
    try { names = fs.readdirSync(path.join(dir, sub)).filter(n => !n.startsWith('.')).sort(); } catch {}
    for (const n of names) add(path.join(sub, n));
  }
  return list.join('|');
}

// ---- ページの HTML ----
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function pageHtml(node) {
  const sections = node.slides.map(s =>
    `<section data-slide="${esc(s.id)}" data-layout="${esc(s.layout)}">\n${s.html}\n</section>`).join('\n\n');
  return `<!doctype html>\n<html lang="ja">\n<head>\n<meta charset="utf-8">\n<title>${esc(node.title)}</title>\n</head>\n<body>\n${sections}\n</body>\n</html>\n`;
}
// ページの HTML → スライドの一覧 [{ id, layout, html }](読めない部分は捨てる)
function readPage(text, where) {
  const m = /<body>([\s\S]*)<\/body>/i.exec(text);
  if (!m) { console.error(`${where}: <body> が見つかりません`); return []; }
  let nodes;
  try { nodes = fmt.parse(m[1]); } catch (e) { console.error(`${where}: ${e.message}`); return []; }
  return nodes.filter(n => n.tag === 'section' && n.attrs['data-slide'])
    .map(n => ({ id: n.attrs['data-slide'], layout: n.attrs['data-layout'], html: fmt.serialize(n.children) }));
}

// ---- 読み込み ----
// 結果: { version, nodes: [{ id, title, x, y, slides(生のまま) }], edges, parts: { ref: 定義 } }
function read(dir) {
  const d = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
  if (!Array.isArray(d.nodes) || !Array.isArray(d.edges)) throw new Error('project.json の形式が正しくありません');
  const nodes = d.nodes.filter(n => n && NODE_ID.test(n.id)).map(n => {
    let slides = [];
    try { slides = readPage(fs.readFileSync(path.join(dir, 'pages', n.id + '.html'), 'utf8'), `pages/${n.id}.html`); } catch {}
    return { id: n.id, title: String(n.title ?? ''), x: n.x, y: n.y, slides };
  });
  const parts = {};
  let names = [];
  try { names = fs.readdirSync(path.join(dir, 'parts')).filter(n => /^[a-z0-9-]+@\d+\.json$/.test(n)); } catch {}
  for (const n of names) {
    try { const def = JSON.parse(fs.readFileSync(path.join(dir, 'parts', n), 'utf8')); parts[n.slice(0, -5)] = def; }
    catch (e) { console.error(`parts/${n} を読めませんでした: ${e.message}`); }
  }
  return { version: Number(d.version) || 0, nodes, edges: d.edges, parts, theme: d.theme };
}

// ---- 保存 ----
// partsToSave = { ref: 定義 }(使っている部品の写しと、プロジェクトの部品)
function write(dir, deck, partsToSave) {
  const project = {
    app: 'evolpe', format: FORMAT, version: deck.version,
    nodes: deck.nodes.map(({ id, title, x, y }) => ({ id, title, x, y })),
    edges: deck.edges,
    ...(deck.theme ? { theme: deck.theme } : {}), // 使うテーマの id(なければ標準)
  };
  for (const n of deck.nodes) writeIfChanged(path.join(dir, 'pages', n.id + '.html'), pageHtml(n));
  // 消したページは捨てずに pages/.trash/ へ移す(念のため)
  const keep = new Set(deck.nodes.map(n => n.id + '.html'));
  let pages = [];
  try { pages = fs.readdirSync(path.join(dir, 'pages')).filter(n => n.endsWith('.html')); } catch {}
  for (const n of pages) if (!keep.has(n)) {
    fs.mkdirSync(path.join(dir, 'pages', '.trash'), { recursive: true });
    fs.renameSync(path.join(dir, 'pages', n), path.join(dir, 'pages', '.trash', n));
  }
  for (const [ref, def] of Object.entries(partsToSave)) {
    const { origin, ...copy } = def;
    writeIfChanged(path.join(dir, 'parts', ref + '.json'), JSON.stringify(copy, null, 2) + '\n');
  }
  let partFiles = [];
  try { partFiles = fs.readdirSync(path.join(dir, 'parts')).filter(n => /^[a-z0-9-]+@\d+\.json$/.test(n)); } catch {}
  for (const n of partFiles) if (!Object.hasOwn(partsToSave, n.slice(0, -5))) fs.rmSync(path.join(dir, 'parts', n), { force: true });
  // 構成は最後に書く(ほかのプロセスはこのファイルの変化で読み直す)
  writeIfChanged(path.join(dir, 'project.json'), JSON.stringify(project, null, 2) + '\n');
}

// 新しいプロジェクトのフォルダを作る(同じ名前のフォルダがあれば作らない)
function create(dir) {
  if (fs.existsSync(dir)) throw Object.assign(new Error('exists'), { code: 'EEXIST' });
  fs.mkdirSync(path.join(dir, 'pages'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'images'), { recursive: true });
  fs.mkdirSync(path.join(dir, 'parts'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'project.json'),
    JSON.stringify({ app: 'evolpe', format: FORMAT, version: 0, nodes: [], edges: [] }, null, 2) + '\n', { flag: 'wx' });
}

// 以前の1ファイル形式(.branchdeck / deck.json)を、隣にフォルダを作って変換する(元のファイルは残す)
function convertLegacy(file, name) {
  const d = JSON.parse(fs.readFileSync(file, 'utf8'));
  let dir = path.join(path.dirname(file), name), i = 2;
  while (fs.existsSync(dir)) dir = path.join(path.dirname(file), `${name} (${i++})`);
  create(dir);
  // ページの ID はファイル名に使えるものだけ(使えなければ付け直す)
  const rename = new Map();
  let seq = 0;
  const nodes = (Array.isArray(d.nodes) ? d.nodes : []).filter(n => n && typeof n.id === 'string').map(n => {
    let id = n.id;
    if (!NODE_ID.test(id)) { do { id = 'n' + (++seq); } while (d.nodes.some(m => m.id === id)); rename.set(n.id, id); }
    return { ...n, id };
  });
  const edges = (Array.isArray(d.edges) ? d.edges : []).map(e => ({ ...e, from: rename.get(e.from) || e.from, to: rename.get(e.to) || e.to }));
  return { dir, raw: { version: Number(d.version) || 0, nodes, edges, parts: d.parts && typeof d.parts === 'object' ? d.parts : {} } };
}

module.exports = { FORMAT, NODE_ID, isProjectDir, stamp, read, write, create, convertLegacy };
