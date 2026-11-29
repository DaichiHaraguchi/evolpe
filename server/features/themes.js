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
() => { core.load(); return JSON.stringify({ current: deck.theme || 'default', themes: themes.list().map(({ id, name, fonts, sizes, colors, shell, origin }) => ({ id, name, fonts, sizes, colors, shell: shell ? Object.keys(shell) : undefined, origin })) }); }, { roles: ['slides', 'builder', 'layout'] });

tool({ name: 'create_theme', description: 'テーマ(プロジェクト全体のフォント・文字の大きさ・色)を作る・直す。拡張「作ったテーマ」に入り、上のバーの「テーマ」で選べるようになる。同じ name なら上書き。' +
  '当てるのはスライド作成支援(set_theme)か利用者。fonts は title(タイトル)と body(それ以外)に PC のフォントの正式名(list_fonts で確認)。' +
  'sizes は title(本文のスライドのタイトル。標準 40)・body(本文。標準 25)・cover(表紙のタイトル。書かなければ title の約1.55倍、標準 62)の文字の大きさ(pt)。ほかの段階は title・body と同じ割合で変わる。' +
  'colors は #色コード(6桁)で、text(文字の色)・shape(図形の塗り)・accent(図形の線・強調の色)・surface(スライドの背景)。ほかのプリセット色の名前(sub line c-blue c-red c-green など)も書ける。書かなかったものは標準のまま。' +
  'shell はガワ(全部のスライドの奥に描く飾り。帯・線・ロゴ・ページ番号など): { cover: 表紙の HTML, content: 本文のスライドの HTML }。スライドと同じ部品の HTML で書き、部品ライブラリの部品だけ使える(list_parts)。' +
  'ガワは利用者がスライドで選んだり動かしたりできない。文字の中の {{page}} はページの中で何枚目か、{{title}} はページ名になる。スライドのタイトルや本文と重ならない位置(端・角)に置く。書かなければガワなし',
  inputSchema: { type: 'object', properties: {
    name: { type: 'string', description: 'テーマの名前(id)。小文字の英数字とハイフン(例: lab-navy)' },
    title: { type: 'string', description: '画面に出す名前(例: 研究室(明朝・紺))' },
    fonts: { type: 'object', description: '{ title, body } フォントの正式名' },
    sizes: { type: 'object', description: '{ title, body, cover } 文字の大きさ(pt)。cover = 表紙のタイトル' },
    colors: { type: 'object', description: '{ text, shape, accent, surface: "#rrggbb" }' },
    shell: { type: 'object', description: '{ cover, content } ガワのスライドの HTML(どちらか片方だけでもよい)' },
  }, required: ['name', 'title'] } },
a => { const t = themes.save(a.name, { name: a.title, fonts: a.fonts || {}, sizes: a.sizes || {}, colors: a.colors || {}, ...(a.shell ? { shell: a.shell } : {}) }); return `テーマ「${t.name}」(id: ${t.id})を作りました。利用者には「上のバーの『テーマ』で選ぶか、スライド作成支援で『${t.name}のテーマにして』と頼んでください」と伝えます`; }, { roles: ['builder'] }); // テーマは部品と同じく「用意するもの」なので、作るのは部品作成支援だけ

tool({ name: 'set_theme', description: 'プロジェクトのテーマを切り替える(全部のスライドのフォント・色が変わる。部品ごとのフォントの指定も外して、テーマのフォントにそろえる。⌘Z で戻せる)。利用者が「全体を明朝に」などと頼んだときに使う',
  inputSchema: { type: 'object', properties: { id: { type: 'string' } }, required: ['id'] } },
a => { const r = apply('setTheme', a); return `テーマを「${r.id}」にしました` + (r.cleared ? `(部品ごとのフォントの指定 ${r.cleared} 個を外して、テーマのフォントにそろえました)` : ''); }, { roles: ['slides', 'layout'] });

// ---- 重ねる飾り(拡張の overlays/*.json。ページ番号・ロゴなど。どのテーマにも重ねる) ----
// 機能のオン・オフは拡張のオン・オフそのもの(本体にはオン・オフの操作を持たない)。読み込んでいる拡張の飾りは全部描く
get('/overlays', (req, res) => json(res, 200, themes.listOverlays()));

tool({ name: 'list_overlays', description: '今使われている重ねる飾り(読み込んでいる拡張の overlays/。ページ番号・ロゴ・帯など、どのテーマにも重ねて描くもの)の一覧',
  inputSchema: { type: 'object', properties: {} } },
() => JSON.stringify(themes.listOverlays().map(({ id, name, ext, shell }) => ({ id, name, extension: ext, shell }))), { roles: ['builder'] });

tool({ name: 'create_overlay', description: '重ねる飾りを、1つの拡張として作る・直す(拡張の名前 = name。同じ name なら上書き)。ページ番号・ロゴなど、テーマを変えても出したいプロジェクト全体の飾りはこれで作る。' +
  '利用者は拡張の一覧で、その拡張をオン・オフして使う(オンのあいだ、どのプロジェクトの全スライドにも描かれる)。' +
  'shell は { cover: 表紙の HTML, content: 本文のスライドの HTML }(片方だけでもよい)。テーマのガワと同じ書き方で、部品ライブラリの部品だけ使える。文字の {{page}} はページの中で何枚目か、{{title}} はページ名(表示のたびに数え直す)。' +
  '置き場所(data-slot)はテーマが決めるので書かない。スライドのタイトル・本文と重ならない位置(端・角)に置く',
  inputSchema: { type: 'object', properties: {
    name: { type: 'string', description: '拡張の名前(id)。小文字の英数字とハイフン(例: page-number)' },
    title: { type: 'string', description: '画面に出す名前(例: ページ番号(右下))' },
    description: { type: 'string', description: '拡張の一覧に出す説明(1文)' },
    shell: { type: 'object', description: '{ cover, content } スライドの HTML' },
  }, required: ['name', 'title', 'shell'] } },
a => { const o = themes.saveOverlay(a.name, { name: a.title, shell: a.shell }, a.description); return `拡張「${o.name}」(${o.ext})を作りました。拡張がオンなので、もう全スライドに出ています。利用者には「消したいときは、上のバーの『拡張』の『▾』の一覧で、この拡張のチェックを外してください」と伝えます`; }, { roles: ['builder'] });
