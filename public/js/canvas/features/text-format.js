// 機能: 文字の書式の設定欄(フォント・大きさ・A+/A−・太字など・文字の色・揃え・行間)
// 文字を選んでいればその部分だけ、そうでなければ欄全体に効く
import { S, addSection, selected, hasText, richOf, render, commit } from '../core.js';
import { startEdit, finishEdit, saveText, ptOf } from '../text.js';
import { presetCqw, tablePt } from '../../shared/slide-view.js';
import { resolveColor } from '../../shared/bd-format.mjs';
import { tbtn, select, numInput, colorButton, fontInput } from '../widgets.js';
import { toast } from '../../core/api.js';

let sizeBox = null; // 大きさの欄(選んでいる文字の大きさを出す)

addSection(20, (list, one, ui) => {
  sizeBox = null;
  if (!one || !hasText(one)) return;
  // 欄全体の設定(フォント・大きさ・揃え・行間)。編集中なら先に文字を確定してから変える
  const applyEl = fn => { finishEdit(); ui.apply(fn); };
  let g = ui.group('文字');
  g.append(fontInput(one.font, v => applyEl(e => { e.font = v || undefined; })));
  const pt = sizePt(one);
  // 文字を選んでいればその部分だけ、そうでなければ欄全体の大きさ
  const size = numInput(pt, 6, 300, 1, v => (restoreRange() ? rangeSize(() => v) : applyEl(e => setSize(e, v))), '文字の大きさ(pt)(文字を選んでいればその部分だけ)');
  size.setAttribute('list', 'ptSizes');
  sizeBox = size;
  g.append(size, tbtn('A+', () => resize2(1.15), '大きく(文字を選んでいればその部分だけ)'), tbtn('A−', () => resize2(1 / 1.15), '小さく(文字を選んでいればその部分だけ)'));
  g = ui.group('');
  for (const [cmd, label, tip, css] of [['bold', 'B', '太字 ⌘B', 'font-weight:700'], ['italic', 'I', '斜体 ⌘I', 'font-style:italic'],
    ['underline', 'U', '下線 ⌘U', 'text-decoration:underline'], ['strikeThrough', 'S', '取り消し線', 'text-decoration:line-through']]) {
    const b = tbtn(label, () => inline(cmd), tip); b.style.cssText = css; g.append(b);
  }
  g.append(colorButton(one.color || 'var(--text)', v => textColor(v), true, '文字の色(文字を選んでいればその部分だけ)'));
  g = ui.group('');
  g.append(select(['left', 'center', 'right'], one.align || (one.kind === 'part' ? 'center' : 'left'), v => applyEl(e => { e.align = v; }), { left: '左揃え', center: '中央揃え', right: '右揃え' }, '揃え'));
  g.append(select(['top', 'middle', 'bottom'], one.valign || (one.kind === 'text' ? 'top' : 'middle'), v => applyEl(e => { e.valign = v; }), { top: '上', middle: '中央', bottom: '下' }, '縦の位置'));
  g.append(select(['1', '1.2', '1.5', '1.8', '2'], String(one.leading || (one.kind === 'title' ? 1.2 : 1.5)), v => applyEl(e => { e.leading = Number(v); }),
    { 1: '行間 1.0', 1.2: '行間 1.2', 1.5: '行間 1.5', 1.8: '行間 1.8', 2: '行間 2.0' }, '行間'));
});

// 欄の文字の大きさ(pt)。4段階の指定なら pt に直す
function sizePt(el) {
  if (typeof el.size === 'number') return el.size;
  if (el.rows && !el.size) return tablePt();
  const preset = el.size || (el.kind === 'title' ? 'l' : 'm');
  return Math.round(presetCqw(el.kind === 'title', preset) * 9.6); // テーマの大きさを含めた pt
}
// 欄全体の大きさを決める。一部の文字だけに付けた大きさは外す(残っているとそちらが優先されて変わらない)
function setSize(el, pt) {
  el.size = pt;
  if (el.rows) for (const row of el.rows) for (const c of row) c.content = noSpanSize(c.content || []); // 表はすべてのセル
  else el.content = noSpanSize(el.content || []);
}
function noSpanSize(nodes) {
  const out = [];
  for (const n of nodes) {
    if (n.text !== undefined) { out.push(n); continue; }
    const children = noSpanSize(n.children || []);
    if (n.tag !== 'span') { out.push({ ...n, children }); continue; }
    const style = String(n.attrs?.style || '').split(';').map(s => s.trim()).filter(s => s && !/^font-size\s*:/i.test(s)).join('; ');
    if (style) out.push({ ...n, attrs: { ...n.attrs, style }, children });
    else out.push(...children); // 大きさだけの span は外して中身を残す
  }
  return out;
}
// 編集中の欄で、文字が選ばれているか
function hasRange() {
  if (!S.editing) return false;
  const s = getSelection(), rich = richOf(S.editing);
  return s.rangeCount > 0 && !s.isCollapsed && rich && rich.contains(s.getRangeAt(0).commonAncestorContainer);
}
// 太字などを、選んだ文字に(編集していなければ欄の文字全体に)
function inline(cmd, arg) {
  const one = selected()[0];
  if (!one) return;
  if (!S.editing && one.rows) return toast('表の文字の書式は、セルをダブルクリックして文字を選んでから変えてください');
  if (!S.editing) {
    startEdit(one.id);
    const r = document.createRange(); r.selectNodeContents(richOf(one.id));
    getSelection().removeAllRanges(); getSelection().addRange(r);
    document.execCommand(cmd, false, arg);
    finishEdit();
    return;
  }
  document.execCommand(cmd, false, arg);
  saveText();
}
// 文字の色: 文字を選んでいればその部分、そうでなければ欄全体
function textColor(v) {
  if (hasRange()) { document.execCommand('foreColor', false, resolveColor(v)); saveText(); return; }
  finishEdit();
  for (const e of selected()) e.color = v;
  render(); commit();
}
// 大きく / 小さく: 文字を選んでいればその部分だけ(pt の指定を付ける)、そうでなければ欄全体
function resize2(f) {
  if (restoreRange()) return rangeSize(cur => cur * f);
  finishEdit();
  for (const e of selected()) if (hasText(e)) setSize(e, Math.max(6, Math.min(300, Math.round(sizePt(e) * f))));
  render(); commit();
}
// 編集中に選んだ文字の範囲を覚えておく(大きさの欄を押すと、文字の選択が外れるため)
document.addEventListener('selectionchange', () => {
  if (!S.editing) { S.savedRange = null; return; }
  const s = getSelection(), rich = richOf(S.editing);
  if (!s.rangeCount || !rich) return;
  const r = s.getRangeAt(0);
  if (!rich.contains(r.commonAncestorContainer)) return; // 設定欄などへ移ったときは覚えたままにする
  S.savedRange = r.collapsed ? null : r.cloneRange();
  // 大きさの欄に、選んでいる文字の大きさを出す
  if (sizeBox && document.activeElement !== sizeBox) {
    const n = r.startContainer.nodeType === 1 ? r.startContainer : r.startContainer.parentElement;
    const pt = ptOf(getComputedStyle(n).fontSize);
    if (pt) sizeBox.value = Math.round(pt);
  }
});
// 覚えておいた範囲を選び直す。範囲がなければ false
function restoreRange() {
  if (hasRange()) return true;
  const rich = S.editing && richOf(S.editing);
  if (!S.savedRange || !rich || !rich.contains(S.savedRange.commonAncestorContainer)) return false;
  rich.focus();
  const s = getSelection(); s.removeAllRanges(); s.addRange(S.savedRange);
  return !s.isCollapsed;
}
// 選んでいる文字の大きさを変える。size(今の pt) → 新しい pt
function rangeSize(size) {
  const rich = richOf(S.editing), s = getSelection(), r0 = s.getRangeAt(0);
  const n0 = r0.startContainer.nodeType === 1 ? r0.startContainer : r0.startContainer.parentElement;
  const pt = Math.max(6, Math.min(300, Math.round(size(ptOf(getComputedStyle(n0).fontSize) || 24))));
  document.execCommand('styleWithCSS', false, false);
  document.execCommand('fontSize', false, '7'); // いったん目印の <font size="7"> で囲み、pt の指定に置き換える
  const made = [];
  for (const font of rich.querySelectorAll('font[size="7"]')) {
    const span = document.createElement('span'); span.style.fontSize = pt / 9.6 + 'cqw';
    if (font.color) span.style.color = font.color;
    span.append(...font.childNodes);
    // 中にある大きさの指定は外す(重なると内側が優先されて変わらない・入れ子が増え続ける)
    for (const inner of span.querySelectorAll('span, font')) {
      inner.style.fontSize = ''; inner.removeAttribute('size');
      if (!inner.getAttribute('style') && !inner.getAttribute('color')) inner.replaceWith(...inner.childNodes);
    }
    font.replaceWith(span); made.push(span);
  }
  // 同じ範囲を選び直す(続けて A+ / A− を押せるように)
  if (made.length) {
    const r = document.createRange();
    r.setStart(made[0], 0); r.setEnd(made[made.length - 1], made[made.length - 1].childNodes.length);
    s.removeAllRanges(); s.addRange(r);
    S.savedRange = r.cloneRange();
  }
  if (sizeBox) sizeBox.value = pt;
  saveText();
}
