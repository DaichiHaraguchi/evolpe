// 機能: ページの中のスライド(追加・書き換え・削除・並べ替え)。スライドの形式は docs/slide-format.md
// チャットのアシスタントは、ここの道具でスライドの中身を作る
const core = require('../core/deck');
const { deck, op, apply, mustNode, requireProject, partCtx } = core;
const { tool } = require('../core/mcp');
const slides = require('../lib/slides');

// ---- 操作(GUI と MCP の両方が使う) ----
op('addSlide', ({ node, after, html }) => slides.add(mustNode(node), after, html, partCtx));
op('setSlide', ({ node, slide, html }) => slides.set(mustNode(node), slide, html, partCtx));
op('removeSlide', ({ node, slide }) => slides.remove(mustNode(node), slide));
// まとめて削除(画面のスライド一覧で複数選んで Delete)。1回の操作なので、⌘Z 1回でまとめて戻る
op('removeSlides', ({ node, slides: ids }) => {
  const n = mustNode(node);
  if (!Array.isArray(ids) || !ids.length) throw new Error('slides は削除するスライドの id の配列にしてください');
  return ids.map(id => slides.remove(n, String(id))).length;
});
op('moveSlide', ({ node, slide, to }) => slides.move(mustNode(node), slide, to));
// まとめて足す(スライドのコピー・貼り付け・複製)。after の後ろに htmls の順で並べる。⌘Z 1回でまとめて戻る
// 結果: 足したスライドの id の一覧
op('addSlides', ({ node, after, htmls }) => {
  const n = mustNode(node);
  if (!Array.isArray(htmls) || !htmls.length || htmls.length > 100) throw new Error('htmls は足すスライドの HTML の配列(100枚まで)にしてください');
  let at = after;
  return htmls.map(html => { const s = slides.add(n, at, String(html ?? ''), partCtx); at = s.id; return s.id; });
});

// ---- MCP の道具(チャットのアシスタントにも使わせる) ----
const assistant = { assistant: true };

tool({ name: 'get_page', description: 'ページ(node)のスライドの一覧(id・タイトル・使っている部品)と、分岐・遷移先のページを取得する',
  inputSchema: { type: 'object', properties: { node: { type: 'string' } }, required: ['node'] } },
a => {
  requireProject();
  const n = mustNode(a.node);
  return JSON.stringify({
    node: n.id, title: n.title, slides: n.slides.map(sl => slides.summary(sl, partCtx)),
    next: deck.edges.filter(e => e.from === n.id).map(e => ({ to: e.to, title: mustNode(e.to).title, label: e.label })),
  });
}, assistant);

tool({ name: 'get_slide', description: 'スライドの HTML を取得する',
  inputSchema: { type: 'object', properties: { node: { type: 'string' }, slide: { type: 'string' } }, required: ['node', 'slide'] } },
a => {
  requireProject();
  const sl = mustNode(a.node).slides.find(x => x.id === String(a.slide));
  if (!sl) throw new Error('スライドがありません: ' + a.slide);
  return sl.html;
}, assistant);

tool({ name: 'set_slide', description: 'スライドの HTML を丸ごと書き換える。決まりに合わなければ、理由の一覧を返して保存しない。表紙の title 部品の文字はページ名にもなる',
  inputSchema: { type: 'object', properties: { node: { type: 'string' }, slide: { type: 'string' }, html: { type: 'string' } }, required: ['node', 'slide', 'html'] } },
a => { const sl = apply('setSlide', a); return `スライド ${sl.id} を更新しました:\n${sl.html}`; }, assistant);

tool({ name: 'add_slide', description: 'ページにスライドを追加する。after を指定するとその直後、なければ最後。html を省くと本文スライドの初期配置、空の文字列 "" なら白紙(部品なし)になる',
  inputSchema: { type: 'object', properties: { node: { type: 'string' }, after: { type: 'string' }, html: { type: 'string' } }, required: ['node'] } },
a => { const sl = apply('addSlide', a); return `スライド ${sl.id} を追加しました:\n${sl.html}`; }, assistant);

tool({ name: 'remove_slide', description: 'スライドを削除する(表紙は削除できない)',
  inputSchema: { type: 'object', properties: { node: { type: 'string' }, slide: { type: 'string' } }, required: ['node', 'slide'] } },
a => { const sl = apply('removeSlide', a); return `スライド ${sl.id} を削除しました`; }, assistant);

tool({ name: 'move_slide', description: 'スライドの順番を変える。to は 1 始まりの位置(0 = 表紙は動かせない)',
  inputSchema: { type: 'object', properties: { node: { type: 'string' }, slide: { type: 'string' }, to: { type: 'number' } }, required: ['node', 'slide', 'to'] } },
a => { const sl = apply('moveSlide', a); return `スライド ${sl.id} を ${a.to} 番目に移しました`; }, assistant);
