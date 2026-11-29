// 1つのページ(ノード)の中身 = スライドの並び。スライドの中身は「決まりのある HTML」(docs/slide-format.md)
// - 1枚目は表紙。表紙の title 部品の文字 = ページの名前
// - layout は新しく作るときの初期配置('title' = 表紙 / 'content' = 本文)
// - 分岐の選択肢スライドは保存しない(発表時に自動で作る)
// ctx = { getPart(ref) → 部品の定義, usePart(def) → プロジェクトに部品の写しを入れる }
const fmt = require('../../public/js/shared/bd-format.mjs');

const MAX_SLIDES = 300;
const none = { rot: 0, fill: 'none', stroke: 'none' };

// ---- 初期配置(テンプレート) ----
// タイトル・サブタイトル・本文は、テーマの置き場所に従う(data-slot)。テーマに置き場所がなければ、この位置のまま
const LAYOUTS = {
  title: [
    { kind: 'title', id: 't1', slot: 'title', x: 8, y: 26, w: 84, h: 24, size: 'xl', align: 'center', valign: 'bottom', ...none },
    { kind: 'part', id: 'r1', part: 'rect@1', x: 46, y: 53.5, w: 8, h: 1, rot: 0, fill: 'var(--accent)', stroke: 'none' },
    { kind: 'text', id: 'x1', slot: 'subtitle', x: 10, y: 59, w: 80, h: 20, size: 'm', align: 'center', color: 'var(--sub)', ...none },
  ],
  content: [
    { kind: 'title', id: 't1', slot: 'title', x: 7, y: 6, w: 86, h: 12, size: 'l', valign: 'bottom', ...none },
    { kind: 'part', id: 'r1', part: 'rect@1', x: 7, y: 19.5, w: 86, h: 0.5, rot: 0, fill: 'var(--accent)', stroke: 'none' },
    { kind: 'text', id: 'x1', slot: 'body', x: 7, y: 24, w: 86, h: 68, ...none },
  ],
};

// 文字 → 書式付きの文字(改行で段落。行頭が「・」の行は箇条書き)
function richFromText(text) {
  const out = [];
  let list = null;
  for (const line of String(text || '').split('\n')) {
    const m = /^\s*[・•\-]\s*(.*)$/.exec(line);
    if (m) {
      if (!list) { list = { tag: 'ul', attrs: {}, children: [] }; out.push(list); }
      list.children.push({ tag: 'li', attrs: {}, children: m[1] ? [{ text: m[1] }] : [] });
    } else {
      list = null;
      if (line.trim()) out.push({ tag: 'p', attrs: {}, children: [{ text: line }] });
    }
  }
  return out;
}

// 初期配置からスライドの HTML を作る(title・body は文字)
function layoutHtml(layout, title, body, ctx) {
  const els = LAYOUTS[layout].map(e => ({ ...e, vars: {}, data: {} }));
  els[0].content = title ? [{ text: title }] : [];
  els[1].content = [];
  els[2].content = layout === 'title' ? (body ? [{ text: body }] : []) : richFromText(body);
  ctx.usePart(ctx.getPart('rect@1'));
  return fmt.writeSlide(els);
}

// スライドの HTML を検証して、決まった形に整える。合わなければ理由をまとめてエラーにする
function check(html, ctx) {
  const { elements, errors } = fmt.readSlide(html, ref => ctx.getPart(ref));
  if (errors.length) {
    const e = new Error('スライドの HTML が決まりに合いません:\n- ' + errors.join('\n- '));
    e.errors = errors;
    throw e;
  }
  for (const el of elements) if (el.part) ctx.usePart(ctx.getPart(el.part));
  return { elements, html: fmt.writeSlide(elements) };
}

// 表紙のタイトルの文字(書式を除く)
function titleText(html, ctx) {
  const { elements } = fmt.readSlide(html, ref => ctx.getPart(ref));
  const t = elements.find(e => e.kind === 'title');
  return t ? fmt.textOf(t.content).replace(/\s+/g, ' ').trim() : null;
}

// ファイルから読んだ(または貼り付けられた)スライドを正しい形にそろえる
// 古い形式(title・body の文字)は HTML に変換する。決まりに合わない部品は捨てる
function normalize(raw, title, ctx) {
  const out = [], seen = new Set();
  for (const s of Array.isArray(raw) ? raw.slice(0, MAX_SLIDES) : []) {
    if (!s || typeof s.id !== 'string' || seen.has(s.id)) continue;
    seen.add(s.id);
    const layout = out.length ? 'content' : 'title';
    let html;
    if (typeof s.html === 'string') {
      const { elements, errors } = fmt.readSlide(s.html, ref => ctx.getPart(ref));
      if (errors.length) console.error(`スライド ${s.id} の一部を読めなかったので外しました:`, errors.join(' / '));
      for (const el of elements) if (el.part) ctx.usePart(ctx.getPart(el.part));
      html = fmt.writeSlide(elements);
    } else {
      html = layoutHtml(layout, out.length ? s.title : title, s.body, ctx);
    }
    out.push({ id: s.id, layout: s.layout === 'title' || s.layout === 'content' ? s.layout : layout, html });
  }
  if (!out.length) out.push({ id: 's1', layout: 'title', html: layoutHtml('title', title, '', ctx) });
  return out;
}

const cover = (title, ctx) => ({ id: 's1', layout: 'title', html: layoutHtml('title', title, '', ctx) });

function mustSlide(node, id) {
  const i = node.slides.findIndex(s => s.id === String(id));
  if (i < 0) throw new Error('スライドがありません: ' + id);
  return i;
}
function newId(node) {
  let i = node.slides.length + 1;
  while (node.slides.some(s => s.id === 's' + i)) i++;
  return 's' + i;
}

// ---- 操作(Server.js の ops から呼ぶ) ----
function add(node, after, html, ctx) {
  if (node.slides.length >= MAX_SLIDES) throw new Error('スライドが多すぎます');
  const i = after ? mustSlide(node, after) + 1 : node.slides.length;
  // html を省く(undefined / null)= 本文の型。空の文字列 = 白紙(部品なし)。それ以外 = その HTML(決まりを確かめる)
  const s = { id: newId(node), layout: 'content', html: html === undefined || html === null ? layoutHtml('content', '', '', ctx) : check(String(html), ctx).html };
  node.slides.splice(i, 0, s);
  return s;
}
// スライドの HTML を丸ごと書き換える。表紙ならページ名も合わせる
function set(node, id, html, ctx) {
  const i = mustSlide(node, id), s = node.slides[i];
  const next = check(html, ctx).html;
  // 表紙のタイトル(ページ名)は消せない(動かす・直すことはできる)
  if (i === 0 && titleText(s.html, ctx) !== null && titleText(next, ctx) === null) throw new Error('表紙のタイトル(data-bd="title")はページ名なので消せません。位置や大きさは変えられます');
  s.html = next;
  if (i === 0) { const t = titleText(s.html, ctx); if (t !== null) node.title = t; }
  return s;
}
// ページ名を変えたら、表紙の title 部品の文字も変える
function rename(node, title, ctx) {
  node.title = String(title ?? '');
  const s = node.slides[0];
  const { elements } = fmt.readSlide(s.html, ref => ctx.getPart(ref));
  const t = elements.find(e => e.kind === 'title');
  if (t) { t.content = node.title ? [{ text: node.title }] : []; s.html = fmt.writeSlide(elements); }
}
function remove(node, id) {
  const i = mustSlide(node, id);
  if (i === 0) throw new Error('表紙のスライドは削除できません');
  return node.slides.splice(i, 1)[0];
}
function move(node, id, to) {
  const i = mustSlide(node, id);
  if (i === 0) throw new Error('表紙のスライドは動かせません');
  to = Math.max(1, Math.min(node.slides.length - 1, Math.round(Number(to) || 0)));
  const [s] = node.slides.splice(i, 1);
  node.slides.splice(to, 0, s);
  return s;
}

// スライドで使っている部品の参照(id@版)・画像の ID
function partsUsed(html) {
  return [...String(html).matchAll(/data-part="([^"]+)"/g)].map(m => m[1]);
}
// スライドの要約(エージェントがページ全体を見るとき用)
function summary(s, ctx) {
  const { elements } = fmt.readSlide(s.html, ref => ctx.getPart(ref));
  const t = elements.find(e => e.kind === 'title');
  return { id: s.id, title: t ? fmt.textOf(t.content).trim() : '', parts: elements.map(e => e.part || e.kind) };
}

module.exports = { cover, normalize, add, set, rename, remove, move, partsUsed, summary };
