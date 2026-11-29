// キャンバスの土台: 編集中のスライドの部品の一覧・選択・描画・保存と、機能を登録する仕組み
// 部品の操作(機能)は canvas/features/ に1つずつ置き、ここの onKey / addSection / addAction で登録する
// 変更はスライドの HTML に書き戻してサーバーへ送る(1回の操作 = 戻る1回分)
import { $, state } from '../core/state.js';
import { api, toast } from '../core/api.js';
import { readSlide, writeSlide, SLIDE_W, SLIDE_H, applySlots, slotSig } from '../shared/bd-format.mjs';
import { elementEl, getPart, shellEl, slotsFor } from '../shared/slide-view.js';
import { finishEdit } from './text.js';
import { drawProps } from './props.js';

export const canvas = $('sCanvas');
export const UX = SLIDE_W / 100, UY = SLIDE_H / 100; // % → スライドの単位(縦横の比を正しく扱うため)

// キャンバス全体で共有する状態(どのファイルからも S.els のように読み書きする)
export const S = {
  ctx: null,        // 編集中のスライド { node, slide }
  els: [],          // 部品の一覧(後ろほど手前)
  sel: new Set(),   // 選んでいる部品の data-id
  editing: null,    // 文字を編集中の部品の data-id
  cell: null,       // 表で選んでいる(編集中の)セル { id: 表の data-id, r: 行, c: 行の中の何番目か }
  entered: null,    // 中に入って個別に編集しているグループ(なければ null)
  drag: null,       // マウスで操作中のもの(canvas/pointer.js)
  savedRange: null, // 文字の編集中に選んだ範囲(設定欄を押すと選択が外れるため覚えておく)
  slideRoot: null,  // 描いたスライドの要素
  layer: null,      // 選択の枠・つまみを描く層
};

export const byId = id => S.els.find(e => e.id === id);
export const selected = () => S.els.filter(e => S.sel.has(e.id));
export const hasText = el => el.kind === 'title' || el.kind === 'text' || el.kind === 'table' || (el.kind === 'part' && !!getPart(el.part)?.textBox);
export const r2 = n => Math.round(n * 100) / 100;
export const clone = e => JSON.parse(JSON.stringify(e));
export const elDom = id => S.slideRoot?.querySelector(`:scope > .bd-el[data-id="${CSS.escape(id)}"]`); // ガワ(.sl-shell の中)は含めない
// 文字の欄の要素。表なら、選んでいるセル(なければ左上)の欄
export function richOf(id) {
  const d = elDom(id);
  if (!d || !d.classList.contains('bd-table')) return d?.querySelector('.bd-rich') || null;
  const c = cellOf(id);
  return d.querySelector(`[data-cell="${c.r}-${c.c}"] .bd-rich`);
}
// 表で選んでいるセル(表の中にある位置に直す)
export function cellOf(id) {
  const el = byId(id);
  if (!el?.rows) return { r: 0, c: 0 };
  const c0 = S.cell && S.cell.id === id ? S.cell : { r: 0, c: 0 };
  const r = Math.min(c0.r, el.rows.length - 1);
  return { r, c: Math.min(c0.c, el.rows[r].length - 1) };
}
// 文字の中身(書式付き)の読み書き。表なら選んでいるセル
export function contentOf(el) { if (!el.rows) return el.content; const c = cellOf(el.id); return el.rows[c.r][c.c].content; }
export function setContent(el, content) { if (!el.rows) { el.content = content; return; } const c = cellOf(el.id); el.rows[c.r][c.c].content = content; }

// ---- グループ ----
// グループに入っている部品は、まとめて選ぶ(中に入ったグループだけは1つずつ)
export const membersOf = g => S.els.filter(e => e.group === g).map(e => e.id);
export function expand(ids) {
  const out = new Set();
  for (const id of ids) {
    const e = byId(id);
    if (e?.group && e.group !== S.entered) membersOf(e.group).forEach(m => out.add(m)); else out.add(id);
  }
  return out;
}
// 選んでいるものが、ちょうど1つのグループ全体か(そのグループ名)
export function selectedGroup() {
  const list = selected();
  if (list.length < 2 || S.entered) return null;
  const g = list[0].group;
  return g && list.every(e => e.group === g) && membersOf(g).length === list.length ? g : null;
}
export function newGroupIdExcept(taken = []) { let i = 1; while (S.els.some(e => e.group === 'g' + i) || taken.includes('g' + i)) i++; return 'g' + i; }
// 複製・貼り付けしたものは、元とは別のグループにする
export function regroup(copies) {
  const map = new Map();
  for (const c of copies) if (c.group) {
    if (!map.has(c.group)) map.set(c.group, newGroupIdExcept([...map.values()]));
    c.group = map.get(c.group);
  }
  return copies;
}
// 部品をまとめた外枠(%)
export function bbox(list) {
  const x0 = Math.min(...list.map(e => e.x)), y0 = Math.min(...list.map(e => e.y));
  return { x: x0, y: y0, w: Math.max(...list.map(e => e.x + e.w)) - x0, h: Math.max(...list.map(e => e.y + e.h)) - y0 };
}

// ---- 表示 ----
export function show(nodeId, slide) {
  const same = S.ctx && S.ctx.node === nodeId && S.ctx.slide === slide.id;
  if (same && (S.editing || S.drag)) return; // 入力中・ドラッグ中は描き直さない
  if (!same) { finishEdit(); S.sel.clear(); S.entered = null; }
  S.ctx = { node: nodeId, slide: slide.id };
  S.els = readSlide(slide.html, getPart).elements;
  // テーマの置き場所に従う部品は、その位置・大きさにする。当てた値を覚えておき、利用者が変えたら印を外す(commit)
  slotSigs = applySlots(S.els, slotsFor(slide));
  for (const id of [...S.sel]) if (!byId(id)) S.sel.delete(id);
  render();
}
export function hide() { finishEdit(); S.ctx = null; S.sel.clear(); S.els = []; drawProps(); }

export function render() {
  S.slideRoot = document.createElement('div'); S.slideRoot.className = 'sl';
  // テーマのガワ(一番奥。選べない)
  const slide = S.ctx && state.deck.nodes.find(n => n.id === S.ctx.node)?.slides.find(s => s.id === S.ctx.slide);
  const shell = shellEl(slide);
  if (shell) S.slideRoot.append(shell);
  for (const el of S.els) S.slideRoot.append(makeEl(el));
  S.layer = document.createElement('div'); S.layer.className = 'sel-layer';
  canvas.replaceChildren(S.slideRoot, S.layer);
  renderHooks.forEach(fn => fn());
  drawSel(); drawProps();
}
// 描いたあとに呼ぶ(部品に印を付けるなど)。render と redraw のあと
const renderHooks = [];
// 登録の関数は、外すための関数を返す(拡張をリロードなしで外す・入れ替えるため。screens/extensions.js)
const remover = (list, item) => () => { const i = list.indexOf(item); if (i >= 0) list.splice(i, 1); };
export const onRender = fn => { renderHooks.push(fn); return remover(renderHooks, fn); };
function makeEl(el) {
  const box = elementEl(el, 'c-' + el.id, { media: 'still' }); // 動画は始めの位置で止めて出す(編集中は再生しない)
  const rich = box.querySelector('.bd-rich');
  if (rich) rich.dataset.ph = el.kind === 'title' ? 'タイトルを入力' : el.kind === 'text' ? 'テキストを入力' : '';
  return box;
}
// 1つの部品だけ描き直す(大きさが変わると部品の形も変わるため)
export function redraw(el) {
  const old = elDom(el.id);
  if (old) old.replaceWith(makeEl(el));
  renderHooks.forEach(fn => fn());
}

// 選んでいる部品の枠と、つまみ(1つだけ選んでいるとき)
export function drawSel() {
  const { layer, drag } = S;
  if (!layer) return;
  layer.replaceChildren();
  const one = S.sel.size === 1 && !S.editing;
  for (const el of selected()) {
    const b = document.createElement('div'); b.className = 'selbox' + (S.editing === el.id ? ' editing' : '');
    Object.assign(b.style, { left: el.x + '%', top: el.y + '%', width: el.w + '%', height: el.h + '%', rotate: (el.rot || 0) + 'deg' });
    if (one) {
      for (const h of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'rot']) {
        const d = document.createElement('div'); d.className = 'handle h-' + h; d.dataset.h = h;
        b.append(d);
      }
      // 調整つまみ(吹き出しのしっぽの先など): 部品の箱に対する % の位置
      const def = el.kind === 'part' ? getPart(el.part) : null;
      (def?.handles || []).forEach((hd, i) => {
        const d = document.createElement('div'); d.className = 'handle adj'; d.dataset.h = 'adj'; d.dataset.i = i;
        d.title = hd.label || '';
        d.style.left = (el.data[hd.x] ?? def.params[hd.x].default ?? 0) + '%';
        d.style.top = (el.data[hd.y] ?? def.params[hd.y].default ?? 0) + '%';
        b.append(d);
      });
    }
    layer.append(b);
  }
  const g = selectedGroup();
  if (g && !S.editing) {
    const b = bbox(selected());
    const gb = document.createElement('div'); gb.className = 'selbox groupbox';
    Object.assign(gb.style, { left: b.x + '%', top: b.y + '%', width: b.w + '%', height: b.h + '%' });
    for (const h of ['nw', 'ne', 'se', 'sw']) {
      const d = document.createElement('div'); d.className = 'handle h-' + h; d.dataset.h = 'g-' + h;
      gb.append(d);
    }
    layer.append(gb);
  }
  if (drag && drag.kind === 'box' && drag.moved) {
    const m = document.createElement('div'); m.className = 'marquee';
    Object.assign(m.style, { left: Math.min(drag.sx, drag.x) + '%', top: Math.min(drag.sy, drag.y) + '%',
      width: Math.abs(drag.x - drag.sx) + '%', height: Math.abs(drag.y - drag.sy) + '%' });
    layer.append(m);
  }
}
// 選択が変わったあとに、枠と設定欄を描き直す
export function refresh() { drawSel(); drawProps(); }

// ---- 保存 ----
let saveTimer = null;
let slotSigs = new Map(); // 部品の data-id → テーマの置き場所から当てた値
export function commit(delay = 0) {
  clearTimeout(saveTimer);
  if (!S.ctx) return;
  // 置き場所に従う部品を動かした・大きさやフォントを変えた → そのスライドだけ、置き場所から外して自分の値を持つ
  for (const el of S.els) {
    if (el.slot && slotSigs.has(el.id) && slotSig(el) !== slotSigs.get(el.id)) { delete el.slot; slotSigs.delete(el.id); }
  }
  const target = { ...S.ctx }, html = writeSlide(S.els);
  const go = () => api('setSlide', { node: target.node, slide: target.slide, html });
  delay ? (saveTimer = setTimeout(go, delay)) : go();
}

let idSeq = 0;
export function newId() {
  let id;
  do { id = 'e' + (++idSeq); } while (byId(id));
  return id;
}

// 画面上の位置 → スライドに対する %
export function pt(ev) {
  const r = S.slideRoot.getBoundingClientRect();
  return { x: (ev.clientX - r.left) / r.width * 100, y: (ev.clientY - r.top) / r.height * 100 };
}

// 部品を足して、それを選ぶ
export function addEls(list) {
  S.els.push(...list); S.sel = new Set(list.map(e => e.id));
  render(); commit();
}
// 選んでいる部品を消す
// 表紙のタイトル(ページ名)は消せない(サーバーでも断る)
const isCover = () => state.deck.nodes.find(n => n.id === S.ctx?.node)?.slides[0]?.id === S.ctx?.slide;
export function removeSel() {
  if (!S.sel.size) return;
  const keep = isCover() ? S.els.filter(e => S.sel.has(e.id) && e.kind === 'title') : [];
  if (keep.length) toast('表紙のタイトルはページ名なので消せません(動かす・大きさを変えることはできます)');
  const gone = new Set([...S.sel].filter(id => !keep.some(e => e.id === id)));
  if (!gone.size) return;
  S.els = S.els.filter(e => !gone.has(e.id)); S.sel.clear(); render(); commit();
}

// ---- 機能の登録 ----
// キー操作(文字を入力していないとき): fn(ev, { mod, key }) が true を返したら、そのキーを使ったことにする
const keyHandlers = [];
export const onKey = fn => { keyHandlers.push(fn); return remover(keyHandlers, fn); };
export function handleKey(ev) {
  if (!S.ctx) return false;
  const k = { mod: ev.metaKey || ev.ctrlKey, key: ev.key.toLowerCase() };
  return keyHandlers.some(fn => fn(ev, k));
}
// 設定欄の欄: fn(list, one, ui) が欄を描く。order の小さい順に並ぶ(canvas/props.js)
export const sections = [];
export const addSection = (order, fn) => { const it = { order, fn }; sections.push(it); sections.sort((a, b) => a.order - b.order); return remover(sections, it); };
// 設定欄の一番下のボタン(グループ化・複製・削除など): fn(list) がボタン(なければ null)を返す
export const actions = [];
export const addAction = (order, fn) => { const it = { order, fn }; actions.push(it); actions.sort((a, b) => a.order - b.order); return remover(actions, it); };
