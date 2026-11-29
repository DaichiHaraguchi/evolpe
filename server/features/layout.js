// 機能: 全体画面のアシスタント(係: layout = 構成支援)の道具
// プロジェクト全体に効くことだけをする(1枚ずつのスライドの中身や見た目は、スライド編集画面で行う)
// - できる: テーマを決める(themes.js)、全部のスライドをテーマの置き場所に合わせる、矢印(つなぐ・外す・選択肢の名前)、ページの配置
// - できない: 文字を変える、部品を足す・消す・1つずつ動かす、ページ・スライドを足す・消す・並べ替える
// 道具の形で守る: スライドの HTML を書き換える道具(set_slide)や、部品ごとに変える道具は渡さない
const core = require('../core/deck');
const { deck, op, apply, mustEdge, num, list, partCtx, requireProject } = core;
const { tool } = require('../core/mcp');
const slides = require('../lib/slides');
const fmt = require('../../public/js/shared/bd-format.mjs');

const layout = { roles: ['layout'] };

// 全部の(または選んだページの)スライドのタイトル・本文に、テーマの置き場所の印(data-slot)を付ける
// - タイトル(data-bd="title")→ title
// - タイトル以外で一番大きいテキスト → 表紙なら subtitle、それ以外は body
// すでに印のある部品はそのまま。文字・部品の数は変えない
op('attachSlots', ({ nodes }) => {
  const only = Array.isArray(nodes) && nodes.length ? new Set(nodes.map(String)) : null;
  let count = 0;
  for (const n of deck.nodes) {
    if (only && !only.has(n.id)) continue;
    n.slides.forEach((s, i) => {
      const { elements } = fmt.readSlide(s.html, ref => partCtx.getPart(ref));
      let touched = false;
      const title = elements.find(e => e.kind === 'title');
      if (title && !title.slot) { title.slot = 'title'; touched = true; }
      const texts = elements.filter(e => e.kind === 'text');
      const want = i === 0 ? 'subtitle' : 'body';
      if (texts.length && !texts.some(e => e.slot === want)) {
        const big = texts.filter(e => !e.slot).sort((a, b) => b.w * b.h - a.w * a.h)[0];
        if (big) { big.slot = want; touched = true; }
      }
      if (!touched) return;
      slides.set(n, s.id, fmt.writeSlide(elements), partCtx);
      count++;
    });
  }
  return count;
});

// ---- 道具 ----
tool({ name: 'get_overview', description: '全部のページ(id・タイトル・全体画面での位置・スライドの要約)と矢印(id・つなぎ先・選択肢の名前)、テーマ。まずこれで全体を見る',
  inputSchema: { type: 'object', properties: {} } },
() => {
  requireProject();
  return JSON.stringify({
    theme: deck.theme || 'default',
    pages: deck.nodes.map(n => ({ id: n.id, title: n.title, x: n.x, y: n.y, slides: n.slides.map(s => slides.summary(s, partCtx)) })),
    arrows: deck.edges.map(({ id, from, to, label }) => ({ id, from, to, label })),
  });
}, layout);

tool({ name: 'attach_slots', description: '全部のスライド(nodes を渡せばそのページだけ)のタイトル・本文・表紙のサブタイトルに、テーマの置き場所の印を付ける。' +
  '付けると、テーマのガワが決めた位置・大きさ・フォントで描かれ、テーマを変えると一緒に動く。文字は変えない。「テーマの配置に合わせて」と頼まれたときに使う(⌘Z で戻せる)',
  inputSchema: { type: 'object', properties: { nodes: { type: 'array', items: { type: 'string' } } } } },
a => { const n = apply('attachSlots', a); return n ? `${n} 枚のスライドを、テーマの置き場所に合わせました` : 'もう全部、テーマの置き場所に合っています'; }, layout);

tool({ name: 'disconnect', description: '矢印を外す(id = get_overview の arrows の id)',
  inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
a => { const e = apply('disconnect', a); return `${e.from} → ${e.to} を外しました`; }, layout);

tool({ name: 'label_arrow', description: '矢印の選択肢の名前(発表で分かれ道に出る文字)を変える',
  inputSchema: { type: 'object', properties: { id: { type: 'string' }, label: { type: 'string' } }, required: ['id', 'label'] } },
a => { mustEdge(a.id); const e = apply('labelEdge', a); return `矢印 ${e.id} の名前を「${e.label}」にしました`; }, layout);

tool({ name: 'move_pages', description: '全体画面でのページの位置を変える(配置を整える)。moves: [{ id, x, y }]。ページの大きさは幅 200・高さ 112 くらい',
  inputSchema: { type: 'object', properties: { moves: { type: 'array', items: { type: 'object' } } }, required: ['moves'] } },
a => {
  for (const m of list(a.moves, 'moves')) if (num(m.x) === undefined || num(m.y) === undefined) throw new Error('x・y は数で書いてください');
  const n = apply('moveNodes', a); return `${n} ページを動かしました`;
}, layout);
