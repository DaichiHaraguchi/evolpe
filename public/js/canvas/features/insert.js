// 機能: 部品とテキストを置く(部品タブのクリック・スライドへのドラッグ)
import { canvas, S, newId, r2, addEls, pt } from '../core.js';
import { getPart, library } from '../../shared/slide-view.js';
import { startEdit } from '../text.js';

// 部品を置く(at = スライドに対する % の中心。なければ真ん中)
export function addPart(def, at) {
  if (!S.ctx) return;
  library.set(`${def.id}@${def.version}`, def);
  const w = def.defaultSize.w, h = def.defaultSize.h, c = at || { x: 50, y: 50 };
  const el = { kind: 'part', id: newId(), part: `${def.id}@${def.version}`, x: r2(c.x - w / 2), y: r2(c.y - h / 2), w, h, rot: 0,
    fill: def.style?.fill ?? 'none', stroke: def.style?.stroke ?? 'none', vars: {}, data: {}, content: [] };
  if (def.style?.sw !== undefined) el.sw = def.style.sw;
  addEls([el]);
}
// 文字だけの欄を置いて、すぐに入力を始める
export function addText(at) {
  if (!S.ctx) return;
  const c = at || { x: 50, y: 50 };
  const el = { kind: 'text', id: newId(), x: r2(c.x - 15), y: r2(c.y - 5), w: 30, h: 10, rot: 0, fill: 'none', stroke: 'none', vars: {}, data: {}, content: [] };
  addEls([el]);
  startEdit(el.id);
}

// 部品タブからのドラッグで置く(画像ファイルのドラッグは canvas/features/image.js)
canvas.addEventListener('dragover', ev => {
  if (S.ctx && ev.dataTransfer.types.includes('application/x-bd-part')) ev.preventDefault();
});
canvas.addEventListener('drop', ev => {
  if ((ev.dataTransfer.files || []).length) return;
  const ref = ev.dataTransfer.getData('application/x-bd-part');
  if (!ref || !S.ctx) return;
  ev.preventDefault();
  const at = pt(ev);
  if (ref === '#text') addText(at);
  else { const def = getPart(ref); if (def) addPart(def, at); }
});
