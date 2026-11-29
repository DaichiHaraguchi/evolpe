// 全体画面: ページ(ノード)と矢印の描画、選択・ドラッグ・名前変更・コピーなどの操作
import { $, state, node, isSel, rootId, selIds } from '../core/state.js';
import { api, toast } from '../core/api.js';
import { editHref } from '../core/router.js';
import { view, toWorld, center, panBy, zoomBy, fit, NODE_W, NODE_H } from './overview-view.js';

const board = $('board'), world = $('world'), edgesG = $('edges'), marquee = $('marquee');
const SVG = 'http://www.w3.org/2000/svg';
const els = new Map(); // ノードid → DOM

// ---- 選択 ----
// 選択するページの一覧を渡す(空なら選択解除)
function selectNodes(ids) {
  state.sel = ids.length ? { type: 'nodes', ids: new Set(ids) } : null;
  render();
}
const selectEdge = id => { state.sel = { type: 'edge', id }; render(); };
const selectAll = () => selectNodes(state.deck.nodes.map(n => n.id));

// 削除されたページ・矢印を選択から外す
function pruneSelection() {
  const { sel, deck } = state;
  if (!sel) return;
  if (sel.type === 'edge') { if (!deck.edges.some(e => e.id === sel.id)) state.sel = null; return; }
  for (const id of sel.ids) if (!node(id)) sel.ids.delete(id);
  if (!sel.ids.size) state.sel = null;
}

// ---- 描画 ----
let lastProject = null;
export function render() {
  const { deck } = state;
  // 別のプロジェクトを開いたら、全体が見えるように表示を合わせる
  const proj = deck.project && deck.project.path;
  if (proj !== lastProject) { lastProject = proj; state.sel = null; requestAnimationFrame(fit); }
  pruneSelection();
  const root = rootId(), seen = new Set();
  for (const n of deck.nodes) {
    let el = els.get(n.id);
    if (!el) {
      el = document.createElement('div');
      el.className = 'node'; el.dataset.id = n.id;
      const title = document.createElement('span'); title.className = 'title';
      const id = document.createElement('span'); id.className = 'id';
      const start = document.createElement('span'); start.className = 'start'; start.textContent = '▶ 開始';
      const port = document.createElement('div'); port.className = 'port'; port.title = 'ドラッグして次のページにつなぐ';
      el.append(title, id, start, port);
      world.append(el); els.set(n.id, el);
    }
    if (state.editing !== n.id) el.querySelector('.title').textContent = n.title || '(無題)';
    el.querySelector('.id').textContent = n.slides.length > 1 ? `${n.id} ・ ${n.slides.length}枚` : n.id;
    el.querySelector('.start').hidden = n.id !== root;
    el.style.left = n.x + 'px'; el.style.top = n.y + 'px';
    el.classList.toggle('sel', isSel('node', n.id));
    seen.add(n.id);
  }
  for (const [id, el] of els) if (!seen.has(id)) { el.remove(); els.delete(id); if (state.editing === id) state.editing = null; }
  drawEdges();
}

function anchor(id, side) {
  const n = node(id), el = els.get(id);
  if (!n || !el) return null;
  return { x: n.x + (side === 'out' ? el.offsetWidth + 6 : -2), y: n.y + el.offsetHeight / 2 };
}
function curve(a, b) {
  const dx = Math.max(40, Math.abs(b.x - a.x) / 2);
  return `M${a.x},${a.y} C${a.x + dx},${a.y} ${b.x - dx},${b.y} ${b.x},${b.y}`;
}
function svgEl(tag, attrs) {
  const e = document.createElementNS(SVG, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}
function drawEdges() {
  edgesG.replaceChildren();
  for (const e of state.deck.edges) {
    const a = anchor(e.from, 'out'), b = anchor(e.to, 'in');
    if (!a || !b) continue;
    const d = curve(a, b), s = isSel('edge', e.id);
    edgesG.append(svgEl('path', { class: 'edge' + (s ? ' sel' : ''), d, 'marker-end': `url(#${s ? 'arrow-sel' : 'arrow'})` }));
    const hit = svgEl('path', { class: 'hit', d }); hit.dataset.edge = e.id;
    edgesG.append(hit);
    if (e.label) {
      const t = svgEl('text', { class: 'label', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 - 6, 'text-anchor': 'middle' });
      t.textContent = e.label;
      edgesG.append(t);
    }
  }
  const { drag } = state;
  if (drag && drag.kind === 'link') {
    const a = anchor(drag.from, 'out');
    if (a) edgesG.append(svgEl('path', { class: 'edge temp', d: curve(a, drag), 'marker-end': 'url(#arrow-temp)' }));
  }
}

// ---- 名前の編集(ノードの上でその場で入力) ----
let finishEdit = null; // 編集中の入力を確定する関数
function startEdit(id) {
  if (state.editing === id) return;
  if (finishEdit) finishEdit(true); // 別のページを編集中なら先に確定する
  const el = els.get(id), n = node(id);
  if (!el || !n) return;
  state.editing = id;
  el.classList.add('editing');
  const input = document.createElement('input');
  input.className = 'edit'; input.value = n.title; input.maxLength = 100;
  el.append(input);
  input.focus(); input.select();
  const done = save => {
    if (state.editing !== id) return;
    state.editing = null; finishEdit = null; el.classList.remove('editing'); input.remove();
    const cur = node(id), title = input.value.trim();
    if (save && cur && title && title !== cur.title) api('renameNode', { id, title });
    else render();
  };
  input.addEventListener('keydown', ev => {
    ev.stopPropagation(); // Delete キーでノードが消えないように
    if (ev.key === 'Enter' && !ev.isComposing && ev.keyCode !== 229) done(true); // 日本語変換中の Enter は無視
    else if (ev.key === 'Escape') done(false);
  });
  finishEdit = done;
  input.addEventListener('blur', () => done(true));
  input.addEventListener('pointerdown', ev => ev.stopPropagation());
  input.addEventListener('dblclick', ev => ev.stopPropagation());
}

// ---- マウス操作 ----
const pos = ev => toWorld(ev.clientX, ev.clientY);
// ドラッグ中は board がイベントを受け取るので、実際にマウスの下にある要素を調べる
const hitAt = ev => document.elementFromPoint(ev.clientX, ev.clientY);
let spaceDown = false; // スペースキーを押している間はドラッグで画面を移動

board.addEventListener('pointerdown', ev => {
  if (ev.target.closest('#zoombar')) return;
  // 下の preventDefault でフォーカスが移らず入力欄が閉じないので、ここで確定させる
  if (finishEdit) finishEdit(true);
  // 画面の移動: スペース+ドラッグ / 中ボタンドラッグ
  if (ev.button === 1 || (ev.button === 0 && spaceDown)) {
    state.drag = { kind: 'pan', lx: ev.clientX, ly: ev.clientY };
  } else if (ev.button === 0) {
    const p = pos(ev), t = ev.target;
    const nodeEl = t.closest('.node');
    if (t.classList.contains('port') && nodeEl) {
      state.drag = { kind: 'link', from: nodeEl.dataset.id, ...p };
    } else if (nodeEl) {
      startMove(nodeEl.dataset.id, ev.shiftKey, p);
    } else if (t.dataset && t.dataset.edge) {
      selectEdge(t.dataset.edge);
    } else {
      // 背景: ドラッグで範囲選択(Shift を押していれば今の選択に追加)
      state.drag = { kind: 'box', sx: p.x, sy: p.y, cx: ev.clientX, cy: ev.clientY, base: ev.shiftKey ? selIds() : [], moved: false };
    }
  }
  if (state.drag) { ev.preventDefault(); board.setPointerCapture(ev.pointerId); }
});

// ページをつかんだとき: 選択中のページならまとめて動かす
function startMove(id, shift, p) {
  const ids = selIds();
  if (shift) { // Shift+クリック: 選択に追加 / 外す
    const set = new Set(ids);
    set.has(id) ? set.delete(id) : set.add(id);
    selectNodes([...set]);
    if (!set.has(id)) return;
  } else if (!ids.includes(id)) {
    selectNodes([id]);
  }
  const start = new Map(selIds().map(i => [i, { x: node(i).x, y: node(i).y }]));
  state.drag = { kind: 'move', id, start, sx: p.x, sy: p.y, moved: false, shift };
}

board.addEventListener('pointermove', ev => {
  const { drag } = state;
  if (!drag) return;
  if (drag.kind === 'pan') {
    panBy(ev.clientX - drag.lx, ev.clientY - drag.ly);
    drag.lx = ev.clientX; drag.ly = ev.clientY;
    return;
  }
  const p = pos(ev);
  if (drag.kind === 'move') {
    const dx = p.x - drag.sx, dy = p.y - drag.sy;
    if (!drag.moved && Math.hypot(dx, dy) * view.z < 3) return; // クリックとドラッグを区別
    drag.moved = true;
    for (const [id, s] of drag.start) {
      const n = node(id), el = els.get(id);
      if (!n || !el) continue;
      n.x = Math.round(s.x + dx); n.y = Math.round(s.y + dy);
      el.style.left = n.x + 'px'; el.style.top = n.y + 'px';
    }
  } else if (drag.kind === 'link') {
    drag.x = p.x; drag.y = p.y;
    const over = hitAt(ev)?.closest('.node');
    for (const el of els.values()) el.classList.toggle('target', el === over && el.dataset.id !== drag.from);
  } else if (drag.kind === 'box') {
    if (!drag.moved && Math.hypot(ev.clientX - drag.cx, ev.clientY - drag.cy) < 3) return;
    drag.moved = true;
    updateBox(drag, p);
    return;
  }
  drawEdges();
});

// 範囲選択: 四角に重なったページを選ぶ
function updateBox(drag, p) {
  const x0 = Math.min(drag.sx, p.x), y0 = Math.min(drag.sy, p.y);
  const x1 = Math.max(drag.sx, p.x), y1 = Math.max(drag.sy, p.y);
  marquee.hidden = false;
  Object.assign(marquee.style, {
    left: view.x + x0 * view.z + 'px', top: view.y + y0 * view.z + 'px',
    width: (x1 - x0) * view.z + 'px', height: (y1 - y0) * view.z + 'px',
  });
  const hits = state.deck.nodes
    .filter(n => n.x < x1 && n.x + NODE_W > x0 && n.y < y1 && n.y + NODE_H > y0)
    .map(n => n.id);
  selectNodes([...new Set([...drag.base, ...hits])]);
}

board.addEventListener('pointerup', ev => {
  const d = state.drag;
  if (!d) return;
  state.drag = null;
  marquee.hidden = true;
  for (const el of els.values()) el.classList.remove('target');
  if (d.kind === 'move') {
    if (d.moved) {
      const moves = [...d.start.keys()].map(id => node(id)).filter(Boolean).map(n => ({ id: n.id, x: n.x, y: n.y }));
      api('moveNodes', { moves });
    } else if (!d.shift) {
      selectNodes([d.id]); // 複数選択中に1つをクリックしたら、それだけを選ぶ
    }
  } else if (d.kind === 'link') {
    const over = hitAt(ev)?.closest('.node');
    if (over && over.dataset.id !== d.from) api('connect', { from: d.from, to: over.dataset.id });
  } else if (d.kind === 'box' && !d.moved) {
    if (!d.base.length) selectNodes([]); // 背景をクリックしただけなら選択解除
  }
  drawEdges();
});

board.addEventListener('dblclick', ev => {
  const t = hitAt(ev);
  if (!t || t.closest('#zoombar')) return;
  const nodeEl = t.closest('.node');
  if (nodeEl) { location.hash = editHref(nodeEl.dataset.id); return; } // 中に入ってスライドを編集
  if (t.dataset && t.dataset.edge) {
    const e = state.deck.edges.find(e => e.id === t.dataset.edge);
    const label = prompt('分岐の名前(発表時のボタンに表示されます)', e.label);
    if (label !== null) api('labelEdge', { id: e.id, label });
    return;
  }
  const p = pos(ev);
  addPage(p.x - NODE_W / 2, p.y - NODE_H / 2);
});

// 新しく増えたページのid(api の前後の比較)
const added = (before, d) => (d ? d.nodes.filter(n => !before.has(n.id)).map(n => n.id) : []);

async function addPage(x, y) {
  const before = new Set(state.deck.nodes.map(n => n.id));
  const d = await api('addNode', { title: 'ページ ' + (state.deck.nodes.length + 1), x, y });
  const ids = added(before, d);
  if (ids.length) { selectNodes(ids); startEdit(ids[0]); }
}

// ---- ツールバー ----
const undo = () => api('undo');
const redo = () => api('redo');
$('add').addEventListener('click', () => {
  const c = center();
  addPage(c.x - NODE_W / 2 + (Math.random() - 0.5) * 80, c.y - NODE_H / 2 + (Math.random() - 0.5) * 80);
});
// ---- 別のプロジェクトから取り込む(ページ・矢印・画像をまとめて。今のページの右に置く) ----
function rightOfPages() {
  const ns = state.deck.nodes;
  if (!ns.length) { const c = center(); return { x: c.x - NODE_W / 2, y: c.y - NODE_H / 2 }; }
  return { x: Math.max(...ns.map(n => n.x)) + NODE_W + 160, y: Math.min(...ns.map(n => n.y)) };
}
async function importProject(from, ids, at) {
  const before = new Set(state.deck.nodes.map(n => n.id));
  const d = await api('importProject', { from, ids, ...at });
  const got = added(before, d);
  if (got.length) selectNodes(got);
  return got;
}
$('importProj').addEventListener('click', async ev => {
  const anchor = ev.currentTarget;
  document.querySelector('.pmenu')?.remove();
  let list;
  try { list = await (await fetch('/projects', { cache: 'no-store' })).json(); }
  catch { toast('サーバーに接続できません'); return; }
  const here = state.deck.project?.path;
  const items = list.recent.filter(p => p.exists && p.path !== here);
  const menu = document.createElement('div'); menu.className = 'pmenu';
  if (!items.length) {
    const b = document.createElement('button'); b.disabled = true;
    b.textContent = '取り込めるプロジェクトがありません(一度開いたものが並びます)';
    menu.append(b);
  }
  for (const p of items) {
    const b = document.createElement('button'); b.textContent = p.name; b.title = p.path;
    b.addEventListener('click', async () => {
      menu.remove();
      const got = await importProject(p.path, undefined, rightOfPages());
      if (got.length) { toast(`「${p.name}」から ${got.length} ページを取り込みました(⌘Z で戻せます)`); fit(); }
    });
    menu.append(b);
  }
  const r = anchor.getBoundingClientRect();
  Object.assign(menu.style, { top: r.bottom + 4 + 'px', left: r.left + 'px' });
  document.body.append(menu);
  setTimeout(() => document.addEventListener('pointerdown', e => { if (!menu.contains(e.target)) menu.remove(); }, { once: true }));
});

$('undo').addEventListener('click', undo);
$('redo').addEventListener('click', redo);

// ---- コピー / 貼り付け(選択中のページと、その間の矢印) ----
let clip = null; // { from: コピー元のプロジェクト, nodes: [{ ref, title, x, y }], edges: [{ from, to, label }], count }
function copy() {
  const ids = new Set(selIds());
  if (!ids.size) return false;
  clip = {
    from: state.deck.project?.path || null,
    nodes: state.deck.nodes.filter(n => ids.has(n.id)).map(n => ({ ref: n.id, title: n.title, x: n.x, y: n.y, slides: n.slides })),
    edges: state.deck.edges.filter(e => ids.has(e.from) && ids.has(e.to)).map(e => ({ from: e.from, to: e.to, label: e.label })),
    count: 0,
  };
  return true;
}
async function paste() {
  if (!clip) return;
  clip.count++; // 貼るたびに少しずつずらす
  const off = 30 * clip.count;
  // 別のプロジェクトに貼るときは、画像・動画も写すため、元のプロジェクトから取り込む
  if (clip.from && clip.from !== state.deck.project?.path) {
    const at = { x: Math.min(...clip.nodes.map(n => n.x)) + off, y: Math.min(...clip.nodes.map(n => n.y)) + off };
    await importProject(clip.from, clip.nodes.map(n => n.ref), at);
    return;
  }
  const before = new Set(state.deck.nodes.map(n => n.id));
  const d = await api('addNodes', { nodes: clip.nodes.map(n => ({ ...n, x: n.x + off, y: n.y + off })), edges: clip.edges });
  selectNodes(added(before, d));
}
function removeSelected() {
  const { sel } = state;
  if (!sel) return;
  if (sel.type === 'edge') api('disconnect', { id: sel.id });
  else api('removeNodes', { ids: selIds() });
}

// ---- キーボード(編集画面のとき) ----
export function handleKey(ev) {
  if (ev.key === ' ' && !state.editing && ev.target.tagName !== 'INPUT') { // スペース+ドラッグで移動
    ev.preventDefault();
    if (!spaceDown) { spaceDown = true; board.classList.add('panning'); }
    return;
  }
  if (state.editing || ev.target.tagName === 'INPUT') return; // 入力中は普通の文字編集に任せる
  const { sel } = state;
  const mod = ev.metaKey || ev.ctrlKey, key = ev.key.toLowerCase();
  if (mod) {
    if (key === '=' || key === '+' || key === ';') zoomBy(1.25); // ⌘+ (キーボードによって記号が違う)
    else if (key === '-') zoomBy(1 / 1.25);
    else if (key === '0') fit();
    else if (key === 'a') selectAll();
    else if (key === 'z') ev.shiftKey ? redo() : undo();
    else if (key === 'y') redo();
    else if (key === 'c') copy();
    else if (key === 'x') { if (copy()) removeSelected(); }
    else if (key === 'v') paste();
    else return;
    ev.preventDefault();
    return;
  }
  if (sel && (ev.key === 'Delete' || ev.key === 'Backspace')) {
    ev.preventDefault(); removeSelected();
  } else if (ev.key === 'Escape') {
    selectNodes([]);
  } else if (ev.key === 'Enter' && selIds().length === 1) {
    ev.preventDefault(); startEdit(selIds()[0]);
  }
}
document.addEventListener('keyup', ev => {
  if (ev.key === ' ') { spaceDown = false; board.classList.remove('panning'); }
});
window.addEventListener('blur', () => { spaceDown = false; board.classList.remove('panning'); });
