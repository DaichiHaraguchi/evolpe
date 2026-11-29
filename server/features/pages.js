// 機能: ページ(ノード)と矢印(分岐)。全体画面の操作と、MCP の道具
const core = require('../core/deck');
const { deck, op, apply, newId, mustNode, mustEdge, num, list, requireProject, partCtx } = core;
const { tool } = require('../core/mcp');
const projects = require('../lib/projects');
const slides = require('../lib/slides');
const store = require('../lib/store');

// ---- 操作(GUI と MCP の両方が使う) ----
op('addNode', ({ id, title, x, y }) => {
  id = id ? String(id) : newId('n');
  if (!store.NODE_ID.test(id)) throw new Error('ページの id は英数字・_・- だけにしてください(ファイル名に使うため)');
  let n = deck.nodes.find(n => n.id === id);
  if (!n) {
    const i = deck.nodes.length; // 位置の指定がなければ並べて置く
    n = { id, title: id, x: 60 + (i % 5) * 240, y: 60 + Math.floor(i / 5) * 160, slides: [slides.cover(id, partCtx)] };
    deck.nodes.push(n);
  }
  if (title !== undefined) core.ops.renameNode({ id, title });
  if (num(x) !== undefined) n.x = num(x);
  if (num(y) !== undefined) n.y = num(y);
  return n;
});
op('moveNode', ({ id, x, y }) => {
  const n = mustNode(id);
  if (num(x) !== undefined) n.x = num(x);
  if (num(y) !== undefined) n.y = num(y);
  return n;
});
op('renameNode', ({ id, title }) => {
  const n = mustNode(id);
  slides.rename(n, title, partCtx); // 表紙のタイトルも変わる
  return n;
});
op('removeNode', ({ id }) => {
  const n = mustNode(id);
  deck.nodes = deck.nodes.filter(x => x !== n);
  deck.edges = deck.edges.filter(e => e.from !== n.id && e.to !== n.id);
  return n;
});
op('connect', ({ from, to, label }) => {
  const a = mustNode(from), b = mustNode(to);
  if (a === b) throw new Error('同じノード同士はつなげません');
  if (deck.edges.some(e => e.from === a.id && e.to === b.id)) throw new Error(`${a.id} → ${b.id} はすでにつながっています`);
  const e = { id: newId('e'), from: a.id, to: b.id, label: label ? String(label) : '' };
  deck.edges.push(e);
  return e;
});
op('labelEdge', ({ id, label }) => {
  const e = mustEdge(id);
  e.label = String(label ?? '');
  return e;
});
op('disconnect', ({ id }) => {
  const e = mustEdge(id);
  deck.edges = deck.edges.filter(x => x !== e);
  return e;
});

// ---- まとめて操作(戻る1回でまとめて元に戻る) ----
op('moveNodes', ({ moves }) => { // moves: [{ id, x, y }]
  const ns = list(moves, 'moves').map(m => [mustNode(m.id), m]);
  for (const [n, m] of ns) core.ops.moveNode({ id: n.id, x: m.x, y: m.y });
  return ns.length;
});
op('removeNodes', ({ ids }) => {
  const set = new Set(list(ids, 'ids').map(id => mustNode(id).id));
  deck.nodes = deck.nodes.filter(n => !set.has(n.id));
  deck.edges = deck.edges.filter(e => !set.has(e.from) && !set.has(e.to));
  return set.size;
});
// 貼り付け用: nodes: [{ ref, title, x, y, slides? }], edges: [{ from: ref, to: ref, label }]
op('addNodes', ({ nodes, edges = [] }) => {
  const idOf = new Map();
  for (const n of list(nodes, 'nodes')) {
    const added = core.ops.addNode({ title: n.title ?? '', x: n.x, y: n.y });
    if (n.slides) { added.slides = slides.normalize(n.slides, added.title, partCtx); slides.rename(added, added.title, partCtx); } // スライドの中身も複製
    idOf.set(n.ref, added.id);
  }
  for (const e of list(edges, 'edges')) {
    if (idOf.has(e.from) && idOf.has(e.to)) core.ops.connect({ from: idOf.get(e.from), to: idOf.get(e.to), label: e.label });
  }
  return [...idOf.values()];
});

// ---- MCP の道具(ページを足す・消すのは人なので、チャットのアシスタントには渡さない。つなぐことだけは全体画面のアシスタントにも渡す) ----
tool({ name: 'add_node', description: 'ページ(16:9のスライド)を追加する。titleがそのページのタイトルとして表示される。同じidがあればタイトルを更新する',
  inputSchema: { type: 'object', properties: { id: { type: 'string' }, title: { type: 'string' } }, required: ['title'] } },
a => { const n = apply('addNode', { id: a.id, title: a.title }); return `ノード ${n.id}「${n.title}」を追加しました`; });

tool({ name: 'connect', description: 'ページAからBへの遷移(線)を追加する。1つのページから複数つなぐと発表時に分岐の選択肢になる。labelは選択肢の名前(例: はい / いいえ)',
  inputSchema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' }, label: { type: 'string' } }, required: ['from', 'to'] } },
a => { const e = apply('connect', a); return `${e.from} → ${e.to} をつなぎました`; }, { roles: ['layout'] });

tool({ name: 'remove_node', description: 'ノードと、そのノードにつながる線を削除する',
  inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
a => { const n = apply('removeNode', a); return `ノード ${n.id} を削除しました`; });

tool({ name: 'get_deck', description: '開いているプロジェクトのノードと分岐の構成(JSON)を取得する',
  inputSchema: { type: 'object', properties: {} } },
() => {
  const f = requireProject();
  return JSON.stringify({
    project: projects.projectName(f),
    nodes: deck.nodes.map(({ id, title, slides: s }) => ({ id, title, slides: s.length })),
    edges: deck.edges.map(({ from, to, label }) => ({ from, to, label })),
  });
});
