// 機能: 複製(⌘D)・コピー(⌘C)・切り取り(⌘X)・貼り付け(⌘V)。スライドをまたいでも貼り付けられる
// (画像ファイルの貼り付けは canvas/features/image.js)
import { S, addAction, onKey, selected, regroup, clone, newId, r2, addEls, removeSel } from '../core.js';
import { button } from '../widgets.js';
import { state, changed } from '../../core/state.js';
import { toast } from '../../core/api.js';
import { getPart } from '../../shared/slide-view.js';

let clip = null;
// ⌘C・⌘X で部品をコピーしたとき、パソコンのクリップボードにも書く印(前にコピーした画像などを上書きするため)
// ⌘V では、クリップボードがこの印のときだけ、覚えた部品を貼る(あとで別のものをコピーしていたら、そちらを優先)
const MARK = 'EVOLPE の部品(' + Math.random().toString(36).slice(2) + ')';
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
  state.lastCopy = 'parts';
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

// ⌘C・⌘X はキーを止めない(ブラウザの copy / cut を起こして、クリップボードを書き換えるため)
onKey((ev, { mod, key }) => {
  if (!mod) return false;
  if (key === 'v') { if (state.lastCopy !== 'slides') wantPaste(); return false; } // paste を起こすため、キーは止めない(スライドなら slide-editor.js が貼る)
  if (!S.sel.size) return false;
  if (key === 'd') { duplicate(); return true; }
  if (key === 'c') copySel();
  else if (key === 'x') { copySel(); removeSel(); }
  else return false;
  justCopied = true; setTimeout(() => { justCopied = false; }, 0); // このキーで起きる copy / cut だけに印を書く
  // ブラウザによっては、何も選んでいないと copy が起きないので、クリップボードにも直接書く
  try { navigator.clipboard?.writeText(MARK).catch(() => {}); } catch {}
  return false;
});
let justCopied = false;
// ⌘V: paste が来ればそこで判断する。来ないブラウザでは、少し待って覚えた部品を貼る
let pendingPaste = null;
function wantPaste() {
  if (!clip) return;
  clearTimeout(pendingPaste);
  pendingPaste = setTimeout(() => { pendingPaste = null; paste(); }, 150);
}
const canUseClipboard = ev => S.ctx && !S.editing && document.body.classList.contains('in-slide') && !ev.target.closest?.('input, textarea, [contenteditable="true"]');
for (const type of ['copy', 'cut']) {
  document.addEventListener(type, ev => {
    if (!justCopied || !clip || !ev.clipboardData) return;
    justCopied = false;
    ev.preventDefault(); // 本当の文字の代わりに印を書く
    ev.clipboardData.setData('text/plain', MARK);
  });
}

document.addEventListener('paste', ev => {
  if (pendingPaste) { clearTimeout(pendingPaste); pendingPaste = null; } // paste が来たので、ここで判断する
  if (ev.defaultPrevented) return; // 画像の貼り付けで使った
  if (!canUseClipboard(ev) || !clip) return;
  // あとで別のもの(文字など)をコピーしていたら、覚えた部品は貼らない
  const text = ev.clipboardData?.getData('text/plain');
  if (text && text !== MARK) return;
  if (!text && state.lastCopy === 'slides') return; // 最後にコピーしたのがスライドなら、スライドを貼る(slide-editor.js)
  ev.preventDefault(); paste();
});
