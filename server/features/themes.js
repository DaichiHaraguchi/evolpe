// 機能: テーマ(プロジェクト全体のフォント・色)。一覧・切り替え
// テーマの中身は server/lib/themes.js(組み込み + 拡張の themes/*.json)。プロジェクトは使うテーマの id だけを覚える
const core = require('../core/deck');
const { deck, op, apply, partCtx } = core;
const slides = require('../lib/slides');
const { tool } = require('../core/mcp');
const { get, json } = require('../core/http');
const themes = require('../lib/themes');
const fmt = require('../../public/js/shared/bd-format.mjs');

get('/themes', (req, res) => json(res, 200, themes.list()));

// テーマを切り替える(⌘Z で戻せる)
// テーマで上書きする: 全部のスライドの部品から、部品ごとのフォントの指定(data-font)を外して、テーマのフォントにそろえる
// (切り替えたあとに、部品だけフォントを変えることはできる。次にテーマを切り替えると、またそろう)
op('setTheme', ({ id }) => {
  id = String(id || 'default');
  if (!fmt.THEME_ID.test(id)) throw new Error('テーマの id が正しくありません');
  if (!themes.find(id)) throw new Error(`テーマ「${id}」がありません(list_themes で確認してください)`);
  deck.theme = id === 'default' ? undefined : id;
  let cleared = 0;
  for (const n of deck.nodes) for (const s of n.slides) {
    const { elements } = fmt.readSlide(s.html, ref => partCtx.getPart(ref));
    const fonted = elements.filter(el => el.font);
    if (!fonted.length) continue;
    for (const el of fonted) delete el.font;
    cleared += fonted.length;
    slides.set(n, s.id, fmt.writeSlide(elements), partCtx);
  }
  return { id, cleared };
});

const both = { roles: ['slides', 'builder'] };
tool({ name: 'list_themes', description: 'テーマ(プロジェクト全体のフォントと色)の一覧と、今使っているテーマ。部品が自分でフォント・色を決めていなければ、テーマのものが使われる',
  inputSchema: { type: 'object', properties: {} } },
() => { core.load(); return JSON.stringify({ current: deck.theme || 'default', themes: themes.list().map(({ id, name, fonts, sizes, colors, origin }) => ({ id, name, fonts, sizes, colors, origin })) }); }, both);

tool({ name: 'create_theme', description: 'テーマ(プロジェクト全体のフォント・文字の大きさ・色)を作る・直す。拡張「作ったテーマ」に入り、上のバーの「テーマ」で選べるようになる。同じ name なら上書き。' +
  '当てるのはスライド作成支援(set_theme)か利用者。fonts は title(タイトル)と body(それ以外)に PC のフォントの正式名(list_fonts で確認)。' +
  'sizes は title(タイトル。標準 40)と body(本文。標準 25)の文字の大きさ(pt)。表紙の大きなタイトルなども同じ割合で変わる。' +
  'colors は #色コード(6桁)で、text(文字の色)・shape(図形の塗り)・accent(図形の線・強調の色)・surface(スライドの背景)。ほかのプリセット色の名前(sub line c-blue c-red c-green など)も書ける。書かなかったものは標準のまま',
  inputSchema: { type: 'object', properties: {
    name: { type: 'string', description: 'テーマの名前(id)。小文字の英数字とハイフン(例: lab-navy)' },
    title: { type: 'string', description: '画面に出す名前(例: 研究室(明朝・紺))' },
    fonts: { type: 'object', description: '{ title, body } フォントの正式名' },
    sizes: { type: 'object', description: '{ title, body } 文字の大きさ(pt)' },
    colors: { type: 'object', description: '{ text, shape, accent, surface: "#rrggbb" }' },
  }, required: ['name', 'title'] } },
a => { const t = themes.save(a.name, { name: a.title, fonts: a.fonts || {}, sizes: a.sizes || {}, colors: a.colors || {} }); return `テーマ「${t.name}」(id: ${t.id})を作りました。利用者には「上のバーの『テーマ』で選ぶか、スライド作成支援で『${t.name}のテーマにして』と頼んでください」と伝えます`; }, { roles: ['builder'] }); // テーマは部品と同じく「用意するもの」なので、作るのは部品作成支援だけ

tool({ name: 'set_theme', description: 'プロジェクトのテーマを切り替える(全部のスライドのフォント・色が変わる。部品ごとのフォントの指定も外して、テーマのフォントにそろえる。⌘Z で戻せる)。利用者が「全体を明朝に」などと頼んだときに使う',
  inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
a => { const r = apply('setTheme', a); return `テーマを「${r.id}」にしました` + (r.cleared ? `(部品ごとのフォントの指定 ${r.cleared} 個を外して、テーマのフォントにそろえました)` : ''); }, { roles: ['slides'] });
