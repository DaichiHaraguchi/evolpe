// キャンバスのマウス操作: 選ぶ・動かす・範囲選択・大きさ・回転・調整つまみ・グループの拡大縮小・ダブルクリック
import { canvas, S, UX, UY, byId, selected, expand, bbox, r2, pt, elDom, redraw, commit, drawSel, refresh } from './core.js';
import { getPart } from '../shared/slide-view.js';
import { startEdit, finishEdit, editCell } from './text.js';
import { drawProps } from './props.js';
import { snapMove, snapResize, drawGuides } from './snap.js';

let guides = []; // ドラッグ中に出すガイド線(吸い付いた線)

canvas.addEventListener('pointerdown', ev => {
  if (!S.ctx || ev.button !== 0 || !S.slideRoot) return;
  const t = ev.target;
  if (S.editing && t.closest('[contenteditable="true"]')) return; // 文字の編集中は、そのまま文字を選べる
  // 表のセル: どのセルかを覚える(行・列の追加などの基準)。その表の文字を編集中なら、押したセルの編集に移る
  const cellDom = t.closest('[data-cell]'), tableId = cellDom?.closest('.bd-el')?.dataset.id;
  if (cellDom && tableId) {
    const [r, c] = cellDom.dataset.cell.split('-').map(Number);
    if (S.editing === tableId) { editCell(tableId, r, c); ev.preventDefault(); return; }
    S.cell = { id: tableId, r, c };
  }
  finishEdit();
  // 下で押した動きを止める(文字が選ばれないように)と、ほかの入力欄(チャット・設定欄・テーマの選択など)のフォーカスが残り、
  // 矢印キーや Delete がそちらに行ってしまう。スライドを押したら、その欄から外す
  const a = document.activeElement;
  if (a && a !== document.body && !canvas.contains(a) && a.matches?.('input, textarea, select, button, [contenteditable="true"]')) a.blur();
  const p = pt(ev), h = t.closest('.handle');
  if (h && h.dataset.h.startsWith('g-')) {
    // グループ全体の大きさを変える(中の部品を同じ割合で)
    const list = selected();
    S.drag = { kind: 'gscale', h: h.dataset.h.slice(2), box: bbox(list), start: new Map(list.map(e => [e.id, { ...e }])), sx: p.x, sy: p.y, cx: ev.clientX, cy: ev.clientY, moved: false };
  } else if (h) {
    const el = selected()[0];
    const kind = h.dataset.h === 'rot' ? 'rotate' : h.dataset.h === 'adj' ? 'adjust' : 'resize';
    S.drag = { kind, h: h.dataset.h, i: Number(h.dataset.i), el, start: { ...el }, sx: p.x, sy: p.y, cx: ev.clientX, cy: ev.clientY, moved: false };
  } else {
    const id = t.closest('.bd-el')?.dataset.id;
    if (id) {
      const e = byId(id);
      if (S.entered && e?.group !== S.entered) S.entered = null; // グループの外をクリックしたら、グループから出る
      const set = expand([id]);
      if (ev.shiftKey) { const has = [...set].every(i => S.sel.has(i)); set.forEach(i => (has ? S.sel.delete(i) : S.sel.add(i))); }
      else if (!S.sel.has(id)) S.sel = set;
      S.drag = { kind: 'move', id, shift: ev.shiftKey, sx: p.x, sy: p.y, cx: ev.clientX, cy: ev.clientY, moved: false,
        start: new Map(selected().map(e => [e.id, { x: e.x, y: e.y }])) };
    } else {
      // 背景: ドラッグで範囲選択(Shift を押していれば今の選択に追加)
      S.entered = null;
      S.drag = { kind: 'box', sx: p.x, sy: p.y, cx: ev.clientX, cy: ev.clientY, x: p.x, y: p.y, base: ev.shiftKey ? [...S.sel] : [], moved: false };
      if (!ev.shiftKey) S.sel.clear();
    }
  }
  refresh();
  ev.preventDefault();
  canvas.setPointerCapture(ev.pointerId);
});

canvas.addEventListener('pointermove', ev => {
  const drag = S.drag;
  if (!drag) return;
  const p = pt(ev);
  let dx = p.x - drag.sx, dy = p.y - drag.sy;
  // ボタンを離したのに pointerup が届かなかったとき: ドラッグを終える(ボタンを押していないのに部品が付いてこないように)
  if (!(ev.buttons & 1)) { endDrag(); return; }
  // クリックとドラッグを区別: 画面の上で 4px 以上動いたらドラッグ(クリックの手ぶれで動いたり、吸い付いたりしないように)
  if (!drag.moved && Math.hypot(ev.clientX - (drag.cx ?? ev.clientX), ev.clientY - (drag.cy ?? ev.clientY)) < 4) return;
  drag.moved = true;
  const snap = !(ev.metaKey || ev.ctrlKey); // ⌘ を押している間は吸着しない
  guides = [];
  if (drag.kind === 'move') {
    if (snap) ({ dx, dy, guides } = snapMove(drag, dx, dy));
    for (const [id, s] of drag.start) {
      const el = byId(id); if (!el) continue;
      el.x = r2(s.x + dx); el.y = r2(s.y + dy);
      const d = elDom(id);
      if (d) { d.style.left = el.x + '%'; d.style.top = el.y + '%'; }
    }
  } else if (drag.kind === 'resize') resize(drag, dx, dy, ev.shiftKey, snap);
  else if (drag.kind === 'rotate') rotate(drag, p, ev.shiftKey);
  else if (drag.kind === 'adjust') adjust(drag, p);
  else if (drag.kind === 'gscale') gscale(drag, dx, dy, ev.shiftKey);
  else if (drag.kind === 'box') {
    drag.x = p.x; drag.y = p.y;
    const x0 = Math.min(drag.sx, p.x), x1 = Math.max(drag.sx, p.x), y0 = Math.min(drag.sy, p.y), y1 = Math.max(drag.sy, p.y);
    const hits = S.els.filter(e => e.x < x1 && e.x + e.w > x0 && e.y < y1 && e.y + e.h > y0).map(e => e.id);
    S.sel = new Set([...drag.base, ...expand(hits)]);
    drawProps();
  }
  drawSel();
  drawGuides(guides);
});

canvas.addEventListener('pointerup', () => endDrag());
canvas.addEventListener('pointercancel', () => endDrag());
function endDrag() {
  const d = S.drag;
  S.drag = null;
  guides = [];
  if (!d) return;
  if (d.moved && d.kind !== 'box') commit();
  else if (d.kind === 'move' && !d.moved && !d.shift) S.sel = expand([d.id]); // 複数選択中に1つをクリック → それ(とそのグループ)だけ
  refresh();
}

// 大きさ: 回転していても、つまみの反対側が動かないように(計算はスライドの単位で)
function resize(d, dx, dy, keep, snap) {
  const s = d.start, el = d.el, th = (s.rot || 0) * Math.PI / 180, c = Math.cos(th), sn = Math.sin(th);
  const hx = d.h.includes('e') ? 1 : d.h.includes('w') ? -1 : 0, hy = d.h.includes('s') ? 1 : d.h.includes('n') ? -1 : 0;
  const gx = dx * UX, gy = dy * UY;
  const lx = gx * c + gy * sn, ly = -gx * sn + gy * c; // 部品の向きに合わせた動き
  const W0 = s.w * UX, H0 = s.h * UY, MIN = 8;
  let W = hx ? Math.max(MIN, W0 + hx * lx) : W0, H = hy ? Math.max(MIN, H0 + hy * ly) : H0;
  if (el.kind === 'part' && ['image', 'video'].includes(getPart(el.part)?.kind)) keep = !keep; // 画像・動画はふだん縦横比を保つ(Shift で自由に)
  if (keep && hx && hy) { const k = Math.max(W / W0, H / H0); W = W0 * k; H = H0 * k; } // Shift: 縦横比を保つ
  const ax = hx * (W - W0) / 2, ay = hy * (H - H0) / 2;
  const cx = (s.x + s.w / 2) * UX + ax * c - ay * sn, cy = (s.y + s.h / 2) * UY + ax * sn + ay * c;
  Object.assign(el, { w: r2(W / UX), h: r2(H / UY), x: r2((cx - W / 2) / UX), y: r2((cy - H / 2) / UY) });
  // 吸着: 動かしている辺だけ。縦横比を保つ角のつまみでは吸い付かせない
  if (snap && !(keep && hx && hy)) {
    guides = snapResize(el, hx, hy);
    for (const k of ['x', 'y', 'w', 'h']) el[k] = r2(el[k]);
  }
  redraw(el);
}
// グループの大きさ: 外枠の反対側の角を動かさず、中の部品を同じ割合で(縦横比を保つ。Shift で自由に)
function gscale(d, dx, dy, free) {
  const b = d.box, hx = d.h.includes('e') ? 1 : -1, hy = d.h.includes('s') ? 1 : -1;
  let sx = Math.max(0.05, (b.w + hx * dx) / b.w), sy = Math.max(0.05, (b.h + hy * dy) / b.h);
  if (!free) sx = sy = Math.max(sx, sy);
  const ox = hx > 0 ? b.x : b.x + b.w, oy = hy > 0 ? b.y : b.y + b.h; // 動かない角
  for (const [id, s] of d.start) {
    const el = byId(id); if (!el) continue;
    Object.assign(el, { x: r2(ox + (s.x - ox) * sx), y: r2(oy + (s.y - oy) * sy), w: r2(s.w * sx), h: r2(s.h * sy) });
    if (typeof s.size === 'number') el.size = Math.max(6, Math.round(s.size * Math.min(sx, sy))); // 文字も一緒に
    redraw(el);
  }
}

// 回転: 中心からマウスへの向き(Shift で 15° ずつ)
function rotate(d, p, snap) {
  const el = d.el, cx = (el.x + el.w / 2) * UX, cy = (el.y + el.h / 2) * UY;
  let a = Math.atan2(p.y * UY - cy, p.x * UX - cx) * 180 / Math.PI + 90;
  if (snap) a = Math.round(a / 15) * 15;
  el.rot = r2(((a % 360) + 360) % 360);
  const dom = elDom(el.id);
  if (dom) dom.style.rotate = el.rot + 'deg';
  drawProps();
}

// 調整つまみ: マウスの位置を、部品の向きに合わせた箱の中の % に直して設定に入れる
function adjust(d, p) {
  const el = d.el, def = getPart(el.part), hd = def?.handles?.[d.i];
  if (!hd) return;
  const th = (el.rot || 0) * Math.PI / 180, c = Math.cos(th), s = Math.sin(th);
  const gx = p.x * UX - (el.x + el.w / 2) * UX, gy = p.y * UY - (el.y + el.h / 2) * UY;
  const lx = gx * c + gy * s, ly = -gx * s + gy * c;
  const clamp = (v, q) => Math.round(Math.min(q.max ?? 1e4, Math.max(q.min ?? -1e4, v)) * 10) / 10;
  el.data[hd.x] = clamp((lx / (el.w * UX) + 0.5) * 100, def.params[hd.x]);
  el.data[hd.y] = clamp((ly / (el.h * UY) + 0.5) * 100, def.params[hd.y]);
  redraw(el);
}

// ダブルクリックで文字を編集
// (クリックのたびに canvas がポインターを受け取るので、ev.target ではなく、実際にマウスの下にある要素を調べる)
canvas.addEventListener('dblclick', ev => {
  const hit = document.elementFromPoint(ev.clientX, ev.clientY);
  const id = hit?.closest('#sCanvas .bd-el')?.dataset.id;
  const e = id && byId(id);
  if (!e) return;
  if (e.group && S.entered !== e.group) { S.entered = e.group; S.sel = new Set([id]); refresh(); return; } // グループの中に入る
  if (S.editing !== id) startEdit(id);
});
