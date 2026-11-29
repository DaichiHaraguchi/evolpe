// スライド1枚の描き方(編集画面・一覧の縮小表示・発表モードで共通)
// スライドの中身は「決まりのある HTML」(docs/slide-format.md)。bd-format で検証した木から DOM を作る
// (innerHTML は使わない。許可リストを通ったものだけを要素として作る)
import { state, node, outs } from '../core/state.js';
import { readSlide, renderPart, resolveColor, parseStyle, fontCss, isHeadCell, animSteps, textOf, PART_KIND, fillShell, shellSlots, applySlots } from './bd-format.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';

// 拡張で描き方を足した部品の種類(kind が x- で始まる)→ { render({ el, def, box, text, media }) }
// 拡張の main.js が app.parts.registerKind で登録する(screens/extensions.js)
export const partKinds = new Map();

// 部品を探す: プロジェクトの写し → ライブラリ(部品タブで読み込んだもの)
export const library = new Map(); // ref → 定義
export function getPart(ref) {
  const parts = state.deck.parts || {};
  if (library.has(ref)) return library.get(ref); // ライブラリを優先(ない部品はプロジェクトの写しを使う)
  if (parts[ref]) return parts[ref];
  const id = String(ref).split('@')[0];
  const all = [...Object.values(parts), ...library.values()].filter(d => d.id === id);
  return all.sort((a, b) => b.version - a.version)[0] || null;
}

// 検証済みの木 → DOM
export function build(nodes, svg = false) {
  const frag = document.createDocumentFragment();
  for (const n of nodes) {
    if (n.text !== undefined) { frag.append(document.createTextNode(n.text)); continue; }
    const inSvg = svg || n.tag === 'svg';
    const el = inSvg ? document.createElementNS(SVG_NS, n.tag) : document.createElement(n.tag);
    for (const [k, v] of Object.entries(n.attrs)) {
      // 一部の文字の色・大きさ: プリセット色を実際の色に、pt をスライドの幅に対する割合に
      if (!inSvg && n.tag === 'span' && k === 'style') { el.setAttribute('style', spanStyle(v)); continue; }
      el.setAttribute(k, v);
    }
    el.append(build(n.children, inSvg));
    frag.append(el);
  }
  return frag;
}

const ptToCqw = pt => pt / 9.6 + 'cqw'; // スライドの幅 = 960pt
function spanStyle(v) {
  return parseStyle(v, '').map(([p, val]) => (p === 'color' ? `color: ${resolveColor(val)}`
    : p === 'font-size' ? `font-size: ${ptToCqw(parseFloat(val))}` : '')).filter(Boolean).join('; ');
}

// 部品1つの DOM(位置・回転・色を付けた箱)
// opts.media = 動画の出し方: 'poster'(止めたコマの画像。一覧の縮小表示など。既定)
//   / 'still'(編集画面。始めの位置で止めた動画)/ 'play'(発表モード。設定どおりに再生する)
export const TITLE_SIZE = { s: 3, m: 3.6, l: 4.2, xl: 6.5 }, TEXT_SIZE = { s: 1.9, m: 2.6, l: 3.4, xl: 4.4 }; // cqw
// テーマの文字の大きさ(pt): タイトルの「l」と本文の「m」をその大きさにし、ほかの段階も同じ割合で変える
// cover があれば、表紙の大きなタイトル(タイトルの「xl」)だけはその大きさにする
// (部品ごとに pt で決めた大きさは、そのまま)
let sizeScale = { title: 1, body: 1 }, coverCqw = null;
const BASE_PT = { title: TITLE_SIZE.l * 9.6, body: TEXT_SIZE.m * 9.6 };
export function setThemeSizes(s) {
  sizeScale = { title: s?.title ? s.title / BASE_PT.title : 1, body: s?.body ? s.body / BASE_PT.body : 1 };
  coverCqw = s?.cover ? s.cover / 9.6 : null; // pt → cqw(スライドの幅 = 960pt)
}
export const presetCqw = (isTitle, preset) => (isTitle ? (preset === 'xl' && coverCqw ? coverCqw : TITLE_SIZE[preset] * sizeScale.title) : TEXT_SIZE[preset] * sizeScale.body);
export const tablePt = () => Math.round(TABLE_SIZE * sizeScale.body * 10) / 10;
export function elementEl(el, prefix, opts = {}) {
  const box = document.createElement('div');
  box.className = 'bd-el bd-' + el.kind;
  box.dataset.id = el.id;
  Object.assign(box.style, { left: el.x + '%', top: el.y + '%', width: el.w + '%', height: el.h + '%', rotate: (el.rot || 0) + 'deg' });
  let textBox = null;
  const pdef = el.kind === 'part' ? getPart(el.part) : null;
  if (pdef && pdef.kind === 'image') {
    // 画像の部品: プロジェクトのフォルダの画像を表示する。塗りは背景、線は枠
    if (el.fill !== 'none') box.style.background = resolveColor(el.fill);
    if (el.stroke !== 'none') box.style.outline = `calc(${el.sw ?? 0.2} * 1cqw) solid ${resolveColor(el.stroke)}`;
    const img = document.createElement('img');
    img.className = 'bd-img'; img.alt = pdef.name || ''; img.draggable = false;
    img.src = '/asset/' + pdef.file;
    img.style.objectFit = el.data?.fit || pdef.params?.fit?.default || 'fill';
    box.append(img);
  } else if (pdef && pdef.kind === 'video') {
    if (el.fill !== 'none') box.style.background = resolveColor(el.fill);
    if (el.stroke !== 'none') box.style.outline = `calc(${el.sw ?? 0.2} * 1cqw) solid ${resolveColor(el.stroke)}`;
    box.append(...videoEls(pdef, el, opts.media || 'poster'));
  } else if (el.kind === 'table') {
    box.append(tableEl(el));
  } else if (pdef && PART_KIND.test(pdef.kind || '')) {
    // 拡張で描き方を足した部品: 拡張が登録した描き方で描く。拡張がなければ、中身の文字をそのまま出す
    // 文字の欄(中身。例: LaTeX)は、ふだんは隠し、編集するときだけ見せる(CSS の .bd-x)
    box.classList.add('bd-x');
    if (el.fill !== 'none') box.style.background = resolveColor(el.fill);
    if (el.stroke !== 'none') box.style.outline = `calc(${el.sw ?? 0.2} * 1cqw) solid ${resolveColor(el.stroke)}`;
    const view = document.createElement('div'); view.className = 'bd-xview';
    const text = textOf(el.content || []).trim(), k = partKinds.get(pdef.kind);
    let drawn = false;
    if (k) {
      try { k.render({ el: JSON.parse(JSON.stringify(el)), def: pdef, box: view, text, media: opts.media || 'poster' }); drawn = true; }
      catch (e) { console.warn(`部品の種類 ${pdef.kind} を描けませんでした:`, e); view.replaceChildren(); }
    }
    if (!drawn) { view.classList.add('fallback'); view.textContent = text || pdef.name; view.title = `「${pdef.kind}」の拡張がオフなので、中身をそのまま出しています`; }
    box.append(view);
    if (pdef.textBox) {
      textBox = document.createElement('div');
      const t = pdef.textBox;
      Object.assign(textBox.style, { position: 'absolute', left: t.x + '%', top: t.y + '%', width: t.w + '%', height: t.h + '%' });
    }
  } else if (el.kind === 'part') {
    const def = pdef;
    const shape = document.createElement('div'); shape.className = 'bd-shape';
    try { if (def) shape.append(build(renderPart(def, el, prefix))); } catch (e) { console.warn(e.message); }
    box.append(shape);
    if (def && def.textBox) {
      textBox = document.createElement('div');
      const t = def.textBox;
      Object.assign(textBox.style, { position: 'absolute', left: t.x + '%', top: t.y + '%', width: t.w + '%', height: t.h + '%' });
    }
  } else {
    // タイトル・本文の箱は、塗りと線を箱そのものに付ける
    if (el.fill !== 'none') box.style.background = resolveColor(el.fill);
    if (el.stroke !== 'none') box.style.outline = `calc(${el.sw ?? 0.2} * 1cqw) solid ${resolveColor(el.stroke)}`;
    textBox = document.createElement('div');
    Object.assign(textBox.style, { position: 'absolute', inset: '0' });
  }
  if (textBox) {
    const size = el.size || (el.kind === 'title' ? 'l' : 'm');
    const valign = el.valign || (el.kind === 'text' ? 'top' : 'middle');
    const align = el.align || (el.kind === 'part' ? 'center' : 'left');
    textBox.className = `bd-text v-${valign} a-${align}`;
    textBox.style.fontSize = typeof size === 'number' ? ptToCqw(size) : presetCqw(el.kind === 'title', size) + 'cqw';
    if (el.color) textBox.style.color = resolveColor(el.color);
    if (el.font) textBox.style.fontFamily = fontCss(el.font);
    if (el.leading) textBox.style.lineHeight = el.leading;
    const inner = document.createElement('div'); inner.className = 'bd-rich';
    inner.append(build(el.content || []));
    textBox.append(inner);
    box.append(textBox);
  }
  return box;
}

// ---- 表 ----
// 罫線の色 = 線(--stroke)、太さ = 線の太さ、セルの背景 = 塗り(--fill)、見出しの背景 = --head-fill
// セル(td / th)に data-cell="行-列"(行の中の何番目か)を付ける。編集画面で、どのセルかを知るため
export const TABLE_SIZE = 16; // pt(大きさの指定がないとき)
function tableEl(el) {
  const t = document.createElement('table');
  t.className = 'bd-tbl b-' + (el.border || 'all') + (el.headRow ? ' head-row' : '');
  t.style.setProperty('--tl', el.stroke === 'none' ? 'transparent' : resolveColor(el.stroke));
  t.style.setProperty('--tw', `calc(${el.sw ?? 0.1} * 1cqw)`);
  const size = el.size || tablePt();
  t.style.fontSize = typeof size === 'number' ? ptToCqw(size) : presetCqw(false, size) + 'cqw';
  if (el.color) t.style.color = resolveColor(el.color);
  if (el.font) t.style.fontFamily = fontCss(el.font);
  if (el.leading) t.style.lineHeight = el.leading;
  const fill = el.fill !== 'none' ? resolveColor(el.fill) : '', head = resolveColor(el.headFill || 'var(--c-gray-soft)');
  el.rows.forEach((row, r) => {
    const tr = document.createElement('tr');
    row.forEach((cell, c) => {
      const isHead = isHeadCell(el, r, c);
      const td = document.createElement(isHead ? 'th' : 'td');
      td.dataset.cell = `${r}-${c}`;
      if (cell.colspan > 1) td.colSpan = cell.colspan;
      if (cell.rowspan > 1) td.rowSpan = cell.rowspan;
      td.style.textAlign = cell.align || el.align || 'left';
      td.style.verticalAlign = { top: 'top', middle: 'middle', bottom: 'bottom' }[el.valign] || 'middle';
      const bg = isHead && head !== 'none' ? head : fill;
      if (bg) td.style.background = bg;
      const inner = document.createElement('div'); inner.className = 'bd-rich';
      inner.append(build(cell.content || []));
      td.append(inner);
      tr.append(td);
    });
    t.append(tr);
  });
  return t;
}

// ---- 動画 ----
// 設定の値は、決まった選択肢の中からだけ使う(部品のファイルを外で直されても変な値にならないように)
const FITS = ['fill', 'contain', 'cover'];
function videoOpts(pdef, el) {
  const v = name => el.data?.[name] ?? pdef.params?.[name]?.default;
  const sec = x => (Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : 0);
  const start = sec(v('start')), end = sec(v('end'));
  return { fit: FITS.includes(v('fit')) ? v('fit') : 'contain', auto: v('play') === 'auto', loop: v('loop') === 'on',
    muted: v('muted') === 'on', controls: v('controls') === 'on', start, end: end > start ? end : 0 };
}
function videoEls(pdef, el, media) {
  const o = videoOpts(pdef, el);
  const poster = document.createElement('img');
  poster.className = 'bd-img'; poster.alt = pdef.name || ''; poster.draggable = false;
  poster.src = '/asset/' + pdef.poster;
  poster.style.objectFit = o.fit;
  if (media === 'poster') { // 止めたコマ + 動画であることがわかる印
    const mark = document.createElement('span'); mark.className = 'bd-video-mark'; mark.textContent = '▶';
    return [poster, mark];
  }
  const v = document.createElement('video');
  v.className = 'bd-img bd-video';
  v.style.objectFit = o.fit;
  v.playsInline = true; v.tabIndex = -1; v.disablePictureInPicture = true;
  v.setAttribute('controlslist', 'nodownload noremoteplayback');
  // 始めの位置のコマを出す(#t=始め)。止めたコマの画像は、読み込むまでの代わり
  v.src = '/asset/' + pdef.file + (o.start ? `#t=${o.start}` : '');
  v._bd = o; // 再生のときに使う(発表モードの startVideos・編集画面の再生ボタン)
  if (media === 'still') {
    v.preload = 'metadata'; v.muted = true;
    return [poster, v];
  }
  v.preload = 'auto';
  v.muted = o.muted; v.controls = o.controls;
  return [poster, v];
}

// 発表モード: スライドを開いたときに動画を用意する(自動で再生・始めと終わり・繰り返し・押したら再生/一時停止)
export function startVideos(root) {
  for (const v of root.querySelectorAll('video.bd-video')) {
    const o = v._bd;
    if (!o) continue;
    const toStart = () => { try { v.currentTime = o.start; } catch {} };
    v.addEventListener('timeupdate', () => {
      if (!o.end || v.currentTime < o.end) return;
      if (o.loop) toStart(); else { v.pause(); v.currentTime = o.end; }
    });
    v.addEventListener('ended', () => { if (o.loop) { toStart(); v.play().catch(() => {}); } });
    v.addEventListener('focus', () => v.blur()); // キー操作(→ / Space で次へ)を動画に取られないように
    // 押したときだけ再生/一時停止(スライドの「押したら次へ」には渡さない)。操作ボタンがあるときはそちらに任せる
    v.addEventListener('click', ev => {
      ev.stopPropagation();
      if (o.controls) return;
      if (v.paused) { if (o.end && v.currentTime >= o.end) toStart(); v.play().catch(() => {}); } else v.pause();
    });
    if (o.auto && v.closest('.bd-el')?.style.visibility !== 'hidden') v.play().catch(() => {}); // まだ出ていない部品の動画は、出たときに再生する
  }
}
// スライドを移るとき・発表を終えるときに止める
export function stopVideos(root) {
  for (const v of root.querySelectorAll('video')) { v.pause(); v.removeAttribute('src'); v.load(); }
}

// ---- テーマのガワ(全部のスライドの奥に描く飾り。screens/theme.js が setThemeShell で渡す) ----
// 表紙(ページの1枚目)は cover、それ以外は content。選べない・動かせない(.sl-shell は押しても反応しない)
let themeShell = null, overlayShells = [];
export function setThemeShell(s) { themeShell = s && (s.cover || s.content) ? s : null; }
// 重ねる飾り(テーマとは別。ページ番号など)のガワの一覧。テーマのガワの上に、並び順に重ねる
export function setOverlayShells(list) { overlayShells = (list || []).filter(s => s && (s.cover || s.content)); }
// スライドが、どのページの何枚目か(ページ番号とページ名をガワに差し込むため)
function placeOf(slide) {
  for (const n of state.deck?.nodes || []) {
    const i = n.slides.indexOf(slide);
    if (i >= 0) return { page: i + 1, title: n.title };
  }
  return { page: 1, title: '' };
}
const shellHtml = (slide, at) => (themeShell && slide ? (at.page === 1 ? themeShell.cover : themeShell.content) : null);
// テーマの置き場所(ガワの中の data-slot の部品)。表紙は cover、それ以外は content のもの
export function slotsFor(slide) {
  const html = shellHtml(slide, placeOf(slide));
  return html ? shellSlots(readSlide(fillShell(html), getPart).elements) : null;
}
export function shellEl(slide) {
  if (!slide) return null;
  const at = placeOf(slide);
  const key = at.page === 1 ? 'cover' : 'content';
  const htmls = [shellHtml(slide, at), ...overlayShells.map(s => s[key])].filter(Boolean);
  if (!htmls.length) return null;
  const layer = document.createElement('div'); layer.className = 'sl-shell';
  for (const html of htmls) {
    const { elements } = readSlide(fillShell(html, at), getPart);
    const prefix = 'sh' + (++seq);
    for (const el of elements) {
      if (el.slot) continue; // 置き場所は飾りではない(スライドのタイトル・本文が、その位置に描かれる)
      delete el.anim; // ガワは動かさない
      const box = elementEl(el, `${prefix}-${el.id}`, { media: 'poster' });
      box.removeAttribute('data-id'); // スライドの部品(data-id)と取り違えないように
      layer.append(box);
    }
  }
  return layer;
}

// スライド1枚(.sl の中に部品を並べる)。読めない部品は飛ばす。opts は elementEl と同じ
// 一番奥にテーマのガワを敷く
let seq = 0;
export function slideEl(slide, opts) {
  const root = document.createElement('div'); root.className = 'sl';
  const shell = shellEl(slide);
  if (shell) root.append(shell);
  const { elements } = readSlide(slide ? slide.html : '', getPart);
  applySlots(elements, slotsFor(slide)); // テーマの置き場所に従う部品は、その位置・大きさで描く
  const prefix = 'v' + (++seq), steps = animSteps(elements);
  for (const el of elements) root.append(markAnim(elementEl(el, `${prefix}-${el.id}`, opts), el, steps));
  return root;
}
// アニメーションの付いた部品の箱に、出し方・方向・番号を書いておく(発表モードと編集画面の印で使う)
export function markAnim(box, el, steps) {
  if (!el.anim) return box;
  box.dataset.anim = el.anim;
  if (el.animDir) box.dataset.animDir = el.animDir;
  box.dataset.animStep = steps.get(el.id);
  return box;
}

// 分岐の選択肢スライド: 進み先のページ名を、同じ大きさの文字のカードで並べる(自動で作られる)
// (表紙をそのまま縮小すると、ページごとに文字の大きさがばらばらになるため、ページ名だけを出す)
// linkTo を渡すと、それぞれが進み先へのリンク(<a href>)になる
export function choiceEl(nodeId, linkTo) {
  const root = document.createElement('div'); root.className = 'sl';
  const inner = document.createElement('div'); inner.className = 'sl-inner sl-choice';
  root.append(inner);
  const o = outs(nodeId);
  inner.dataset.count = Math.min(o.length, 4); // 1行に並べる数(5つ以上は折り返す)
  o.forEach((e, i) => {
    const target = node(e.to);
    const item = document.createElement(linkTo ? 'a' : 'div');
    item.className = 'choice';
    if (linkTo) item.href = linkTo(e.to);
    const k = document.createElement('kbd'); k.textContent = i + 1;
    const title = document.createElement('div'); title.className = 'ctitle';
    title.textContent = (target && target.title) || '(無題のページ)';
    item.append(k, title);
    if (e.label) { const cap = document.createElement('div'); cap.className = 'cap'; cap.textContent = e.label; item.append(cap); }
    inner.append(item);
  });
  return root;
}

// ページの中で発表される順番(分岐するページは最後に選択肢スライドが付く)
export function sequence(nodeId) {
  const n = node(nodeId);
  if (!n) return [];
  const seqIds = n.slides.map(s => s.id);
  if (outs(nodeId).length > 1) seqIds.push('choice');
  return seqIds;
}
