// 画面全体で共有する状態と、構成(ページと矢印)を読み取る小さな関数

export const $ = id => document.getElementById(id);

export const state = {
  deck: { version: -1, nodes: [], edges: [] }, // サーバーから受け取った最新の構成
  sel: null,     // 選択中 { type: 'nodes', ids: Set } | { type: 'edge', id }
  drag: null,    // ドラッグ中 { kind: 'move', ... } | { kind: 'link', ... }
  editing: null, // 名前を編集中のノードid
  pres: null,    // 発表モード中 { cur: 表示中のページid, depth: 何枚目か(0始まり) }
  fsWanted: false, // 発表ボタンから始めたとき、全画面にする
  lastCopy: null,  // スライド編集画面で最後にコピーしたもの: 'slides'(スライドの一覧)/ 'parts'(スライドの上の部品)。⌘V はこちらを貼る
};

// 構成が変わったときに呼ばれる関数(編集画面・発表モードがそれぞれ登録する)
const listeners = [];
export const onChange = fn => listeners.push(fn);
export const changed = () => listeners.forEach(fn => fn());

export const node = id => state.deck.nodes.find(n => n.id === id);
export const outs = id => state.deck.edges.filter(e => e.from === id);
// 選択中のページのid一覧
export const selIds = () => (state.sel && state.sel.type === 'nodes' ? [...state.sel.ids] : []);
export const isSel = (type, id) => type === 'node'
  ? !!state.sel && state.sel.type === 'nodes' && state.sel.ids.has(id)
  : !!state.sel && state.sel.type === 'edge' && state.sel.id === id;
// ページが1つだけ選ばれているときはそのページ
export const selectedNode = () => { const ids = selIds(); return ids.length === 1 ? node(ids[0]) : null; };

// 矢印が入ってこない最初のページ = 発表の開始ページ
export function rootId() {
  const incoming = new Set(state.deck.edges.map(e => e.to));
  const r = state.deck.nodes.find(n => !incoming.has(n.id)) || state.deck.nodes[0];
  return r && r.id;
}
