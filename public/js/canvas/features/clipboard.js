// 機能: 複製(⌘D)・コピー(⌘C)・切り取り(⌘X)・貼り付け(⌘V)。スライドをまたいでも貼り付けられる
// (画像ファイルの貼り付けは canvas/features/image.js)
import { S, addAction, onKey, selected, regroup, clone, newId, r2, addEls, removeSel } from '../core.js';
import { button } from '../widgets.js';
import { state, changed } from '../../core/state.js';
import { toast } from '../../core/api.js';
import { getPart } from '../../shared/slide-view.js';

let clip = null;
// コピーした画像・動画の部品の定義と、コピーした元のプロジェクト(別のプロジェクトに貼るとき、ファイルも写すため)
let clipFrom = null, clipDefs = [];
const copies = list => regroup(list.map(e => ({ ...clone(e), id: newId(), x: r2(e.x + 2), y: r2(e.y + 2) })));

function duplicate() {
  if (!S.sel.size) return;
  const c = copies(selected());
  S.entered = null; addEls(c);
}
function copySel() {
  if (!S.sel.size) return;
  clip = selected().map(clone);
  clipFrom = state.deck.project?.path || null;
  clipDefs = [...new Set(clip.map(e => e.part).filter(Boolean))].map(getPart).filter(d => d && d.scope === 'project');
}
// 貼り付ける前に、このプロジェクトにない画像・動画の部品を、コピー元のプロジェクトから写す
async function importMissing() {
  const missing = clipDefs.filter(d => !state.deck.parts?.[`${d.id}@${d.version}`]);
  if (!missing.length || !clipFrom || clipFrom === state.deck.project?.path) return true;
  try {
    const r = await fetch('/parts/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: clipFrom, defs: missing }) });
    const d = await r.json();
    if (!r.ok) { toast(d.error || '画像・動画を写せませんでした'); return false; }
    state.deck = d.deck; changed();
    return true;
  } catch { toast('サーバーに接続できません'); return false; }
}
async function paste() {
  if (!clip || !S.ctx) return;
  const target = { ...S.ctx };
  if (!(await importMissing())) return;
  if (!S.ctx || S.ctx.node !== target.node || S.ctx.slide !== target.slide) return;
  const c = copies(clip);
  clip = c.map(clone);
  S.entered = null; addEls(c);
}

addAction(20, () => button('複製', duplicate, '⌘D'));

onKey((ev, { mod, key }) => {
  if (!S.sel.size || !mod) return false;
  if (key === 'd') duplicate();
  else if (key === 'c') copySel();
  else if (key === 'x') { copySel(); removeSel(); }
  else return false;
  return true;
});

document.addEventListener('paste', ev => {
  if (ev.defaultPrevented) return; // 画像の貼り付けで使った
  if (!S.ctx || S.editing || !document.body.classList.contains('in-slide')) return;
  if (ev.target.closest?.('input, textarea, [contenteditable="true"]')) return;
  if (clip) { ev.preventDefault(); paste(); }
});
