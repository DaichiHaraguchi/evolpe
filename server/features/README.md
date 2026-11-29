# server/features/ — サーバーの機能(1機能 = 1ファイル)

各ファイルは読み込まれたときに、`server/core/` の仕組みで自分の操作・道具・窓口を登録する。一覧は `index.js`。

| ファイル | 機能 | 操作(op) | MCP の道具 | 窓口 |
|---|---|---|---|---|
| `pages.js` | ページと矢印 | addNode, moveNode, renameNode, removeNode, connect, labelEdge, disconnect, moveNodes, removeNodes, addNodes | add_node, connect, remove_node, get_deck | — |
| `projects.js` | プロジェクトの作成・一覧・開く | — | list_projects, open_project, create_project | GET /projects, POST /project |
| `slides.js` | ページの中のスライド | addSlide, setSlide, removeSlide, removeSlides, moveSlide | get_page, get_slide, set_slide, add_slide, remove_slide, move_slide ※ | — |
| `fonts.js` | フォントの一覧 | — | list_fonts ※ | GET /fonts |
| `parts.js` | 部品ライブラリ | — | list_parts, get_part, create_part, update_part ※ | GET /parts |
| `builder.js` | 部品作成支援の道具(拡張のファイルを読む・書く・前の版に戻す・エラーを読む・説明書)と、操作の一覧(`get_app_help`)。書けるのは extensions/ の中だけ | — | list_extensions, read_extension_file, write_extension_file, list_extension_history, restore_extension_file, get_extension_errors, get_extension_guide ◆、get_app_help ※◆ | POST /extensions/error |
| `extensions.js` | 拡張(…/EVOLPE/extensions/)の一覧・起動時の答え・オン/オフ。読み込んでいる拡張のファイルを配る(コードはサーバーでは動かさない) | — | — | GET /extensions, POST /extensions, GET /ext/… |
| `parts-manage.js` | 部品の管理(新しい版への切り替え・アップロード済みの画像/動画を選んで消す・作った部品の削除/名前・別のプロジェクトから画像/動画を写す) | upgradeParts | — | POST /parts/remove-uploaded, /parts/library, /parts/import |
| `import-project.js` | 別のプロジェクトのページ・矢印・スライドを取り込む(全体画面の「＋ プロジェクトから」と、別のプロジェクトへのページの貼り付け)。使っている部品と画像/動画のファイルも写す | importProject | — | — |
| `web-approval.js` | スライド作成支援がページを読む(WebFetch)前に、利用者の承認を得る。Claude Code の --permission-prompt-tool で呼ばれ、チャットに「読んでよいか」を出して答えを待つ(2分で断る)。WebFetch 以外は断る | — | approve_tool(自動で呼ばれる) | POST /approval/request, GET /approvals, POST /approval/answer |
| `view-slide.js` | スライドを画像にしてスライド作成支援に見せる。描くのは開いている画面(public/js/screens/view-slide.js)。MCP サーバーは合言葉付きでこのサーバーに頼む | — | view_slide(スライド作成支援。頼まれたときだけ) | GET /render/wait, POST /render/done, POST /render/request |
| `layout.js` | 全体画面のアシスタント(構成支援)の道具。プロジェクト全体に効くことだけ: 全部のスライドをテーマの置き場所に合わせる・矢印・ページの配置(テーマ・重ねる飾りは themes.js)。スライドの中身・部品は変えられない(道具の形で守る) | attachSlots | get_overview, attach_slots, disconnect, label_arrow, move_pages(構成支援) | — |
| `images.js` | 画像(プロジェクトの部品) | — | — | POST /asset, GET /asset/images/… |
| `videos.js` | 動画(プロジェクトの部品)。小分けで受け取り、Range で配る | — | — | POST /video/begin・chunk・finish・cancel, GET /asset/videos/… |
| `themes.js` | テーマ(フォント・色・大きさ・ガワ)の一覧・切り替えと、重ねる飾り(拡張の overlays/*.json。読み込んでいる拡張のものを全部描く。オン・オフは拡張のスイッチ)。組み込み + 拡張の themes/*.json。プロジェクトは project.json の theme に id を覚える | setTheme | list_themes, set_theme, create_theme, list_overlays, create_overlay | GET /themes, GET /overlays |
| `preferences.js` | 利用者の好み・決まりを覚える(…/EVOLPE/preferences.md)。アシスタントの指示の最後に付ける | — | remember_preference, list_preferences, forget_preference ※◆ | — |
| `assistant.js` | チャットのアシスタント(Claude Code) | — | — | GET /agent, GET /agent/status, POST /agent |

※ = スライド作成支援にも使わせる道具(`roles: ['slides']`、以前の `assistant: true`)。◆ = 部品作成支援に使わせる道具(`roles: ['builder']`)。部品の一覧・中身は両方、部品を作る・直す(create_part / update_part)は部品作成支援だけ

`GET /deck`(構成の取得)と `POST /api`(操作の実行)は土台の窓口で、`server/main.js` にある。

## 新しい機能を足すとき

```js
// server/features/example.js
const core = require('../core/deck');
const { tool } = require('../core/mcp');
const { get, post, json } = require('../core/http');

core.op('doSomething', args => { /* core.deck を変える。戻り値は MCP の道具などで使う */ });
tool({ name: 'do_something', description: '…', inputSchema: { type: 'object', properties: {} } },
  a => { core.apply('doSomething', a); return 'しました'; });
```

1. 上のようなファイルを作る
2. `index.js` に `require('./example');` を1行足す
3. この README の表に1行足す

- ほかの機能のファイルは読み込まない。共通で要るものは `core/` か `lib/` に置く
- 道具の説明(description)は、アシスタントが読んで使い方を決める。具体的に書く
