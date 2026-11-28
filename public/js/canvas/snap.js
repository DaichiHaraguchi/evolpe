// ドラッグ中の吸着とガイド線(動かす・大きさを変えるとき。canvas/pointer.js から使う)
// - スライドの端・中央、ほかの部品の端・中央に近づいたら吸い付き、線を出す
// - ⌘(Windows は Ctrl)を押している間は吸着しない(pointer.js が判断する)
// - 回転している部品も、回転前の箱で考える
import { S, byId } from './core.js';

const NEAR_PX = 6; // 画面上でこれだけ近づいたら吸い付く

// 吸い付く先の線(%): スライドの端・中央と、動かしていない部品の端・中央
function targets(skip) {
  const xs = [0, 50, 100], ys = [0, 50, 100];
  for (const e of S.els) {
    if (skip.has(e.id)) continue;
    xs.push(e.x, e.x + e.w / 2, e.x + e.w);
    ys.push(e.y, e.y + e.h / 2, e.y + e.h);
  }
  return { xs, ys };
}
// 吸着の幅(%)。スライドの表示の大きさ(拡大率)に合わせる
function near() {
  const r = S.slideRoot.getBoundingClientRect();
  return { x: NEAR_PX / r.width * 100, y: NEAR_PX / r.height * 100 };
}
// edges の中で一番近い線を探す → { d: ずらす量, at: 線の位置 } か null
function best(edges, lines, lim) {
  let hit = null;
  for (const e of edges) for (const l of lines) {
    const d = l - e;
    if (Math.abs(d) <= lim && (!hit || Math.abs(d) < Math.abs(hit.d))) hit = { d, at: l };
  }
  return hit;
}

// 動かす: 選んでいる部品をまとめた外枠の 左・中央・右 / 上・中央・下 を吸い付かせる
// drag.start = Map(id → 動かし始めの {x, y})。戻り値 = 吸い付いたあとの { dx, dy, guides }
export function snapMove(drag, dx, dy) {
  const els = [...drag.start.keys()].map(byId).filter(Boolean);
  if (!els.length) return { dx, dy, guides: [] };
  const x0 = Math.min(...els.map(e => drag.start.get(e.id).x)) + dx, y0 = Math.min(...els.map(e => drag.start.get(e.id).y)) + dy;
  const x1 = Math.max(...els.map(e => drag.start.get(e.id).x + e.w)) + dx, y1 = Math.max(...els.map(e => drag.start.get(e.id).y + e.h)) + dy;
  const { xs, ys } = targets(new Set(drag.start.keys())), lim = near();
  const hx = best([x0, (x0 + x1) / 2, x1], xs, lim.x), hy = best([y0, (y0 + y1) / 2, y1], ys, lim.y);
  const guides = [];
  if (hx) { dx += hx.d; guides.push({ x: hx.at }); }
  if (hy) { dy += hy.d; guides.push({ y: hy.at }); }
  return { dx, dy, guides };
}

// 大きさ: 動かしている辺だけを吸い付かせる(hx / hy = -1 左・上 / 1 右・下 / 0 動かさない)
// 回転している部品と、縦横比を保っている角のつまみでは吸い付かせない(形が崩れるため)
export function snapResize(el, hx, hy) {
  if ((el.rot || 0) % 360 !== 0) return [];
  const { xs, ys } = targets(new Set([el.id])), lim = near(), guides = [], MIN = 0.5;
  if (hx) {
    const h = best([hx > 0 ? el.x + el.w : el.x], xs, lim.x);
    if (h) {
      if (hx > 0 && h.at - el.x > MIN) el.w = h.at - el.x;
      else if (hx < 0 && el.x + el.w - h.at > MIN) { el.w = el.x + el.w - h.at; el.x = h.at; }
      guides.push({ x: h.at });
    }
  }
  if (hy) {
    const h = best([hy > 0 ? el.y + el.h : el.y], ys, lim.y);
    if (h) {
      if (hy > 0 && h.at - el.y > MIN) el.h = h.at - el.y;
      else if (hy < 0 && el.y + el.h - h.at > MIN) { el.h = el.y + el.h - h.at; el.y = h.at; }
      guides.push({ y: h.at });
    }
  }
  return guides;
}

// ガイド線を、選択の枠の層に描く(drawSel のあとに呼ぶ。drawSel が消す)
export function drawGuides(guides) {
  if (!S.layer) return;
  for (const g of guides) {
    const d = document.createElement('div');
    d.className = 'guide ' + (g.x !== undefined ? 'gv' : 'gh');
    if (g.x !== undefined) d.style.left = g.x + '%'; else d.style.top = g.y + '%';
    S.layer.append(d);
  }
}
