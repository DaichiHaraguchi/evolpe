// 無限キャンバスの表示位置(パン)と拡大率(ズーム)
// キャンバス上の点 (wx, wy) は、画面上では (x + wx * z, y + wy * z) に表示される
import { $, state } from '../core/state.js';

const board = $('board'), world = $('world');
export const NODE_W = 192, NODE_H = 108;
const MIN_ZOOM = 0.1, MAX_ZOOM = 2, GRID = 20;
export const view = { x: 0, y: 0, z: 1 };

function apply() {
  world.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.z})`;
  // 背景の点もキャンバスと一緒に動かす
  board.style.backgroundSize = `${GRID * view.z}px ${GRID * view.z}px`;
  board.style.backgroundPosition = `${view.x}px ${view.y}px`;
  $('zoomPct').textContent = Math.round(view.z * 100) + '%';
}

// 画面上の位置(clientX, clientY) → キャンバス上の位置
export function toWorld(cx, cy) {
  const r = board.getBoundingClientRect();
  return { x: (cx - r.left - view.x) / view.z, y: (cy - r.top - view.y) / view.z };
}
// いま見えている範囲の中央(キャンバス上の位置)
export function center() {
  const r = board.getBoundingClientRect();
  return toWorld(r.left + r.width / 2, r.top + r.height / 2);
}

export function panBy(dx, dy) { view.x += dx; view.y += dy; apply(); }

// cx, cy = 画面上で動かしたくない点(マウスの位置など)。省略すると画面の中央
export function setZoom(z, cx, cy) {
  z = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
  const r = board.getBoundingClientRect();
  const mx = (cx ?? r.left + r.width / 2) - r.left, my = (cy ?? r.top + r.height / 2) - r.top;
  view.x = mx - (mx - view.x) * (z / view.z);
  view.y = my - (my - view.y) * (z / view.z);
  view.z = z;
  apply();
}
export const zoomBy = f => setZoom(view.z * f);

// すべてのページが画面に収まるように合わせる(ページがなければ原点を表示)
export function fit() {
  const ns = state.deck.nodes;
  if (!ns.length) { Object.assign(view, { x: 40, y: 40, z: 1 }); return apply(); }
  const x0 = Math.min(...ns.map(n => n.x)), y0 = Math.min(...ns.map(n => n.y));
  const x1 = Math.max(...ns.map(n => n.x)) + NODE_W, y1 = Math.max(...ns.map(n => n.y)) + NODE_H;
  const pad = 60, w = board.clientWidth, h = board.clientHeight;
  const z = Math.min(1, Math.max(MIN_ZOOM, Math.min(w / (x1 - x0 + pad * 2), h / (y1 - y0 + pad * 2))));
  view.z = z;
  view.x = w / 2 - ((x0 + x1) / 2) * z;
  view.y = h / 2 - ((y0 + y1) / 2) * z;
  apply();
}

// スクロール(2本指) = 移動、ピンチ / ⌘+スクロール = 拡大・縮小
board.addEventListener('wheel', ev => {
  ev.preventDefault();
  if (ev.ctrlKey || ev.metaKey) setZoom(view.z * Math.exp(-ev.deltaY * 0.01), ev.clientX, ev.clientY);
  else panBy(-ev.deltaX, -ev.deltaY);
}, { passive: false });

$('zoomIn').addEventListener('click', () => zoomBy(1.25));
$('zoomOut').addEventListener('click', () => zoomBy(1 / 1.25));
$('zoomPct').addEventListener('click', () => setZoom(1));
$('zoomFit').addEventListener('click', fit);
apply();
