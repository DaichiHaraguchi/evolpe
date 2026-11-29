// キャンバスの文字の編集: ダブルクリックで編集を始め、終わったら使える書式だけの形にして保存する
// (太字・色・大きさなどの書式のボタンは canvas/features/text-format.js)
import { $ } from '../core/state.js';
import { canvas, S, byId, hasText, richOf, cellOf, contentOf, setContent, commit, refresh } from './core.js';

const props = $('sprops');
let textTimer = null;

export function startEdit(id) {
  const el = byId(id);
  if (!el || !hasText(el)) return;
  finishEdit();
  S.editing = id; S.sel = new Set([id]); S.savedRange = null;
  if (el.rows) S.cell = { id, ...cellOf(id) };
  const rich = richOf(id);
  if (!rich) { S.editing = null; return; }
  rich.contentEditable = 'true';
  rich.spellcheck = false;
  rich.focus();
  const r = document.createRange(); r.selectNodeContents(rich); r.collapse(false);
  getSelection().removeAllRanges(); getSelection().addRange(r);
  rich.addEventListener('input', () => { clearTimeout(textTimer); textTimer = setTimeout(saveText, 600); });
  rich.addEventListener('keydown', ev => {
    ev.stopPropagation(); // 入力中のキー(⌘Z・Delete など)は文字の編集に使う
    if (ev.key === 'Escape') { ev.preventDefault(); finishEdit(); }
    else if (ev.key === 'Tab' && el.rows) { ev.preventDefault(); tabCell(el, ev.shiftKey ? -1 : 1); } // 表: Tab で次のセルへ
  });
  rich.addEventListener('blur', () => setTimeout(() => {
    const a = document.activeElement;
    if (S.editing === id && !canvas.contains(a) && !props.contains(a) && !document.querySelector('.palette')?.contains(a)) finishEdit();
  }));
  refresh();
}
// 表のセルを編集する(別のセルを押したとき・Tab で移るとき)。今のセルを保存してから移る
export function editCell(id, r, c) {
  finishEdit();
  S.cell = { id, r, c };
  startEdit(id);
}
function tabCell(el, d) {
  const cur = cellOf(el.id), flat = [];
  el.rows.forEach((row, r) => row.forEach((_, c) => flat.push({ r, c })));
  const i = flat.findIndex(p => p.r === cur.r && p.c === cur.c) + d;
  if (i >= 0 && i < flat.length) editCell(el.id, flat[i].r, flat[i].c);
}
// タイトル(または最初の文字の欄)を編集する(スライドを追加したとき)
export function editFirstText() {
  const el = S.els.find(e => e.kind === 'title') || S.els.find(hasText);
  if (el) startEdit(el.id);
}
export function saveText() {
  clearTimeout(textTimer);
  if (!S.editing) return;
  const el = byId(S.editing), rich = richOf(S.editing);
  if (!el || !rich) return;
  const content = domToRich(rich);
  if (JSON.stringify(content) === JSON.stringify(contentOf(el))) return;
  setContent(el, content);
  commit();
}
export function finishEdit() {
  if (!S.editing) return;
  saveText();
  const rich = richOf(S.editing);
  if (rich) rich.contentEditable = 'false';
  S.editing = null; S.savedRange = null;
  refresh();
}

// 編集した文字(ブラウザが作った HTML)を、使える書式だけの形に直す
const KEEP = new Set(['b', 'strong', 'i', 'em', 'u', 's', 'sup', 'sub', 'ul', 'ol', 'li', 'p', 'br']);
const ALIAS = { strike: 's' };
// 画面上の文字の大きさ(cqw / pt / px)→ pt
export function ptOf(fs) {
  const n = parseFloat(fs);
  if (!n) return null;
  if (fs.endsWith('cqw')) return Math.round(n * 9.6 * 10) / 10;
  if (fs.endsWith('pt')) return n;
  if (fs.endsWith('px') && S.slideRoot) return Math.round(n / S.slideRoot.getBoundingClientRect().width * 960 * 10) / 10;
  return null;
}
function hexOf(c) {
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(c || '');
  return m ? '#' + [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('') : null;
}
function domToRich(root) {
  const out = [];
  for (const n of root.childNodes) {
    if (n.nodeType === 3) { if (n.data) out.push({ text: n.data }); continue; }
    if (n.nodeType !== 1) continue;
    const tag = ALIAS[n.tagName.toLowerCase()] || n.tagName.toLowerCase(), kids = domToRich(n);
    if (KEEP.has(tag)) out.push({ tag, attrs: {}, children: tag === 'br' ? [] : kids });
    else if (tag === 'div') out.push({ tag: 'p', attrs: {}, children: kids }); // 改行で作られた div は段落に
    else if (tag === 'span' || tag === 'font') {
      const c = hexOf(n.style.color) || (tag === 'font' && /^#[0-9a-f]{6}$/i.test(n.getAttribute('color') || '') ? n.getAttribute('color') : null);
      const pt = n.style.fontSize ? ptOf(n.style.fontSize) : null;
      const st = [c && `color: ${c}`, pt && pt >= 6 && pt <= 300 && `font-size: ${pt}pt`].filter(Boolean);
      if (st.length) out.push({ tag: 'span', attrs: { style: st.join('; ') }, children: kids });
      else out.push(...kids);
    } else out.push(...kids); // それ以外の書式は外して中身だけ残す
  }
  // 中身が改行だけなら空にする
  return out.length === 1 && out[0].tag === 'br' ? [] : out;
}
