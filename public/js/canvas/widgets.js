// 設定欄で使う入力の部品(ボタン・選択・数の入力・色・フォント)。どの機能からも使ってよい
import { $ } from '../core/state.js';
import { PALETTE, resolveColor, FONT_NAME } from '../shared/bd-format.mjs';

export function button(label, fn, tip) {
  const b = document.createElement('button'); b.textContent = label; if (tip) b.title = tip;
  b.addEventListener('click', fn);
  return b;
}
// 押しても文字の編集(選んでいる範囲)を外さないボタン
export function tbtn(label, fn, tip) {
  const b = button(label, fn, tip);
  b.addEventListener('pointerdown', ev => ev.preventDefault());
  b.addEventListener('mousedown', ev => ev.preventDefault());
  return b;
}
// 並んだボタンから1つ選ぶ(選んでいるものを強調)
export function segmented(values, cur, fn, labels, title) {
  const wrap = document.createElement('span'); wrap.className = 'seg'; wrap.title = title || '';
  for (const v of values) {
    const b = tbtn(labels?.[v] ?? v, () => fn(v), `${title || ''}: ${labels?.[v] ?? v}`);
    if (v === cur) b.classList.add('on');
    wrap.append(b);
  }
  return wrap;
}
export function select(values, cur, fn, labels, title) {
  const s = document.createElement('select'); if (title) s.title = title;
  for (const v of values) { const o = document.createElement('option'); o.value = v; o.textContent = labels?.[v] ?? v; s.append(o); }
  s.value = cur;
  s.addEventListener('change', () => fn(s.value));
  return s;
}
export function numInput(cur, min, max, step, fn, title) {
  const i = document.createElement('input'); i.type = 'number'; Object.assign(i, { min, max, step, value: cur, title });
  // 打ち終わり(Enter・欄の外を押す・▲▼)で反映する。1文字ごとに反映すると、描き直しで欄が作り直されて
  // 入力が途切れる(例: 「120」と打つと「12」で止まる)
  i.addEventListener('change', () => {
    const v = Number(i.value);
    if (Number.isFinite(v) && v >= min && v <= max) fn(v); else i.value = cur;
  });
  i.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') i.blur(); });
  return i;
}

// 色ボタン: 押すとプリセット色の一覧(+ 色コード)を出す
export function colorButton(cur, fn, textColor = false, title) {
  const b = document.createElement('button'); b.className = 'swatch-btn'; b.title = title || '';
  const sw = document.createElement('span'); sw.className = 'swatch' + (cur === 'none' ? ' none' : '');
  if (cur !== 'none') sw.style.background = resolveColor(cur);
  b.append(sw);
  b.addEventListener('click', ev => { ev.stopPropagation(); openPalette(b, cur, fn, textColor); });
  b.addEventListener('mousedown', ev => ev.preventDefault());
  return b;
}
const NAMES = { accent: '強調色', text: '文字', sub: '補足', surface: '白', line: '線' };
function openPalette(anchor, cur, fn, textColor) {
  document.querySelector('.palette')?.remove();
  const pop = document.createElement('div'); pop.className = 'palette';
  const pick = v => { pop.remove(); fn(v); };
  const opts = [...(textColor ? [] : ['none']), ...Object.keys(PALETTE).map(k => `var(--${k})`)];
  for (const v of opts) {
    const s = document.createElement('button'); s.className = 'swatch' + (v === 'none' ? ' none' : '') + (v === cur ? ' cur' : '');
    if (v !== 'none') s.style.background = resolveColor(v);
    const key = v.slice(6, -1);
    s.title = v === 'none' ? 'なし' : (NAMES[key] || key);
    s.addEventListener('click', () => pick(v));
    s.addEventListener('mousedown', ev => ev.preventDefault());
    pop.append(s);
  }
  const custom = document.createElement('input'); custom.type = 'color'; custom.title = 'ほかの色';
  custom.value = /^#[0-9a-f]{6}$/i.test(resolveColor(cur)) ? resolveColor(cur) : '#2f6fed';
  custom.addEventListener('change', () => pick(custom.value.toLowerCase()));
  pop.append(custom);
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  Object.assign(pop.style, { left: Math.min(r.left, innerWidth - 260) + 'px', top: r.bottom + 6 + 'px' });
  setTimeout(() => document.addEventListener('pointerdown', function close(e) {
    if (!pop.contains(e.target)) { pop.remove(); document.removeEventListener('pointerdown', close); }
  }));
}

// フォント: PC に入っているフォントから選ぶ(打ち込んで絞り込める)。空にすると既定のフォント
let fonts = null; // [{ name, label }]
async function loadFonts() {
  if (fonts) return;
  try { fonts = await (await fetch('/fonts', { cache: 'no-store' })).json(); } catch { fonts = []; }
  const dl = $('fontList'); dl.replaceChildren();
  for (const f of fonts) { const o = document.createElement('option'); o.value = f.label; if (f.label !== f.name) o.label = f.name; dl.append(o); }
}
export function fontInput(cur, fn) {
  loadFonts();
  const i = document.createElement('input'); i.className = 'font-input'; i.setAttribute('list', 'fontList');
  i.placeholder = '既定のフォント'; i.title = 'フォント(PC に入っているもの)';
  const label = n => fonts?.find(f => f.name === n)?.label || n || '';
  i.value = label(cur);
  i.addEventListener('focus', () => i.select());
  i.addEventListener('change', () => {
    const v = i.value.trim();
    if (!v) return fn('');
    const f = fonts?.find(x => x.label === v || x.name === v);
    if (f) fn(f.name);
    else if (FONT_NAME.test(v)) fn(v); // 一覧にない名前もそのまま使える(ほかの PC 用など)
    else { i.value = label(cur); }
  });
  i.addEventListener('keydown', ev => { ev.stopPropagation(); if (ev.key === 'Enter') i.blur(); });
  return i;
}
