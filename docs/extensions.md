# 拡張の作り方

拡張は、本体とは別の場所に足す部品や機能です。読み込まなければ、本体だけで動きます。

## 置き場所と形

```
~/Library/Application Support/EVOLPE/extensions/<名前>/    (Windows は %APPDATA%\EVOLPE\extensions\<名前>\)
  extension.json   { "title": "表示する名前", "description": "説明", "version": "1" }
  parts/*.json     見た目の部品(docs/slide-format.md の 4.1 と同じ形。ファイル名は「id@版.json」)
  main.js          画面に機能を足す JavaScript(なくてもよい)
```

- `<名前>` はフォルダ名。`.` で始まる名前や、`/ \ : * ? " < > |` を含む名前は読み込まない
- AI やあなたが作った部品は、拡張 `my-parts` に入る

## 読み込み

- アプリを起動したときは、いつも拡張なし(本体だけ)で動く
- 上のバーの「拡張」スイッチでオン・オフする(オンのときは緑)。新しく増えた・直された画面の機能があるときは、オンにする前に一覧で確かめる
- スイッチの右の「▾」で一覧を出し、拡張ごとにオン・オフできる
- 新しく増えた・直された `main.js` は、一覧に印が付き、確かめるまでは動かさない。一覧の「この版を読み込む」(またはチェックを入れる)で読み込む。部品作成支援が作り終えると、一覧が自動で開く
- オン・オフ・入れ替えにリロードは要らない。拡張が app の窓口で登録したもの(上のバーのボタン・キー・設定欄・下のボタン・描いたあとの処理・部品の描き方・アニメーション)は、アプリが外して、新しい版を読み込み直す
  - そのため、`main.js` は app の窓口だけを使う。`document.addEventListener` などで直接仕掛けたものは、外せずに残る(リロードするまで)
- 拡張の中でエラーが起きると、その拡張だけ止めて知らせる

## 消す

- 一覧(「▾」)の各拡張の「消す」で消す。部品作成支援に頼んでも消せる(`remove_extension`)
- すぐには消さず、フォルダごと `extensions/.trash/<名前>-<時刻>/` に移す。戻すときは、そのフォルダを `extensions/<名前>/` に戻す
- 画面の機能(`main.js`)が動いていた拡張を消すと、ページを読み直して止める

## 人と分け合う(書き出す・取り込む)

- 一覧(「▾」)の各拡張の「書き出す…」で、保存する場所と名前を選んで、拡張のフォルダの中身を1つのファイル `<名前>.evolpe-ext.json` にして保存する(`.history/` などの `.` で始まるものは入れない)
- 一覧の「取り込む…」でそのファイルを選ぶと、`extensions/<名前>/` に置く
  - 入れられるのは .js / .mjs / .css / .json だけ。1ファイル 200KB・50 個・全体 2MB まで。`extension.json` が要る
  - 同じ名前があれば、確かめてから置き換える(前のものは `extensions/.trash/` に残す)
  - 画面の機能(`main.js`)が入っているものは、取り込んだときはオフ。中身を確かめてから、一覧でチェックを入れる
- ファイルの形: `{ "format": "evolpe-extension", "version": 1, "name": "<名前>", "files": { "<パス>": "<中身>" } }`

## main.js

```js
export default function (app) {
  // 設定欄の下にボタンを足す(2つ以上選んでいるとき)
  app.editor.addAction(60, list => list.length >= 2
    ? app.ui.button('左揃え', () => { const x = Math.min(...list.map(e => e.x)); app.editor.update(e => { e.x = x; }); })
    : null);
}
```

- `app` の窓口だけを使う。本体のファイル(`/js/...`)を直接読み込まない(本体の更新で壊れないように)
- `main.js` から、同じ拡張のフォルダの `.js` / `.mjs` / `.css` / `.json` を相対パスで読み込める
- 動くのはブラウザの中だけ。サーバーでは動かない。PC のファイルやネットワークには直接触れない
- スライドの HTML の決まり(許可リスト)は変えられない。保存の前に、本体が必ず確かめる

## app の窓口

| 窓口 | 中身 |
|---|---|
| `app.editor.addSection(番号, (list, one, ui) => { … })` | 編集画面の設定欄にまとまりを足す。`list` = 選んでいる部品、`one` = 1つだけならそれ。`ui.group(見出し)` でまとまりを作り、`ui.apply(fn)` で選んでいる部品を変えて保存する |
| `app.editor.addAction(番号, list => ボタン or null)` | 設定欄の一番下のボタン |
| `app.editor.onKey((ev, { mod, key }) => true / false)` | キー。使ったら true |
| `app.editor.onRender(() => { … })` | スライドを描いたあと |
| `app.editor.addToolbarButton(文字, fn, 説明)` | スライド編集画面の上のバー(「▶ アニメーションを確認」の右)にボタンを置く。いつでも出る(部品を選んでいなくてもよい)。ボタンの要素を返す |
| `app.overview.addToolbarButton(文字, fn, 説明)` | 全体画面の上のバーにボタンを置く |
| `app.overview.selected()` | 全体画面で選んでいるページの id の一覧 |
| `app.editor.selected()` | 選んでいる部品(`{ kind, id, x, y, w, h, rot, … }`。位置と大きさはスライドに対する %) |
| `app.editor.update(el => { … })` | 選んでいる部品を変えて保存する(⌘Z で戻せる) |
| `app.deck.get()` | 構成の写し: `{ nodes: [{ id, title, x, y, slides: [{ id, html }] }], edges: [{ id, from, to, label }], parts }` |
| `app.deck.where()` | いま開いている場所: `{ mode: 'edit' / 'present' / 'overview', node, slide }` |
| `app.deck.op(名前, 引数)` | 本体の操作を呼ぶ(サーバーが必ず確かめる。1回 = ⌘Z 1回分)。**Promise**。うまくいけば新しい構成(`app.deck.get()` と同じ形)を返す。断られたら理由付きのエラーを投げる(記録されるので、部品作成支援は `get_extension_errors` で読める)。下の「使える操作」 |
| `app.parts.registerKind(種類, { render({ el, def, box, text, media }) })` | 部品の描き方を足す(下の「部品の描き方を足す」) |
| `app.anims.register(名前, { label, dirs, duration, frames(dir) })` | アニメーションの出し方を足す(`public/js/shared/anim.js`) |
| `app.ui.button / tbtn / select / segmented / numInput / colorButton` | 設定欄の入力の部品(`public/js/canvas/widgets.js`) |
| `app.toast(文)` | 画面の下に短い知らせを出す |

番号は、本体の設定欄・ボタンの番号(`public/js/canvas/features/README.md`)と重ならないものを選ぶ。

`app.editor.onKey` は、スライド編集画面で文字を入力していないときだけ呼ばれる。本体のキー(⌘D・⌘C など。get_app_help の一覧)と重ならないものを選ぶ。

### 使える操作(`app.deck.op`)

| 操作 | 引数 | すること |
|---|---|---|
| `addSlide` | `{ node, after, html }` | `after` のスライドの後ろに足す(`after` を省くと最後)。**`html` を省く = 本文の型(タイトル・線・本文)、`html: ""` = 白紙(部品なし)**、それ以外 = その HTML。足したスライドは、返ってきた構成の中で、前になかった id のもの |
| `setSlide` | `{ node, slide, html }` | スライドの HTML を丸ごと書き換える |
| `removeSlide` / `removeSlides` | `{ node, slide }` / `{ node, slides: [id…] }` | スライドを消す(表紙は消せない) |
| `moveSlide` | `{ node, slide, to }` | スライドの順番を変える(1 始まり。表紙は動かせない) |
| `addNode` / `renameNode` / `removeNode` | `{ title, x, y }` / `{ id, title }` / `{ id }` | ページを足す・名前を変える・消す |
| `addNodes` | `{ nodes: [{ ref, title, x, y, slides? }], edges: [{ from: ref, to: ref, label }] }` | ページと矢印をまとめて足す(⌘Z 1回で戻る)。`ref` は、この呼び出しの中だけで使う仮の名前(矢印のつなぎ先に使う)。`slides` を省くと表紙だけ。足したページは、返ってきた構成の中で、前になかった id のもの |
| `moveNodes` / `removeNodes` | `{ moves: [{ id, x, y }] }` / `{ ids: [id…] }` | ページをまとめて動かす・消す |
| `connect` / `disconnect` / `labelEdge` | `{ from, to, label }` / `{ id }` / `{ id, label }` | ページをつなぐ・外す・矢印の名前 |
| `upgradeParts` | `{ node, slide, ids, id }` | 部品を新しい版に切り替える |
| `undo` / `redo` | — | 戻る / 進む |

スライドの HTML は `docs/slide-format.md` の決まりに合わないと断られる(`app.deck.op` がエラーを投げる)。

この表は主なものだけ。本体の操作の名前の一覧は、`get_extension_guide` の最後に自動で付く。

### 失敗したとき
- 拡張の関数の中のエラー(非同期の失敗も)は、その拡張だけ止めて知らせ、記録する
- `app.deck.op` が断られたときは、拡張は止めずに知らせ、記録する(`try { … } catch (e) { … }` で受け止めてもよい)
- 記録は、部品作成支援が `get_extension_errors` で読める。動かないと言われたら、まずここを見る

## 部品の描き方を足す(数式・グラフなど、ひな形では描けないもの)

1. **部品を作る**(`create_part`): `kind` に `x-` で始まる種類の名前(例: `x-latex`)を付け、`template` は書かない。中身の文字を入れる欄として `textBox` を付ける
2. **描き方を登録する**(`main.js`): `app.parts.registerKind('x-latex', { render({ el, def, box, text, media }) { … } })`
   - `text` = 部品の文字の欄の中身(書式を除いた文字。例: LaTeX の式)
   - `box` = 描く場所(部品の箱いっぱいの要素)。この中に要素を作って入れる
   - `el` = 部品の値(`el.data` に部品の設定)、`def` = 部品の定義、`media` = `'poster'`(縮小表示)/ `'still'`(編集画面)/ `'play'`(発表)
- スライドに保存されるのは、文字の欄の中身と設定だけ(許可リストの範囲)。描いたものは保存されない
- 拡張がオフのときは、中身の文字をそのまま出す(壊れない)
- 編集画面でダブルクリックすると、中身の文字が出て直せる

```js
export default function (app) {
  // 例: 中身の文字を、数式らしく(明朝体・斜体・中央)描く。本当の LaTeX の変換は、変換の処理を書くか MathML を作る
  app.parts.registerKind('x-latex', {
    render({ box, text }) {
      const d = document.createElement('div');
      Object.assign(d.style, { width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center',
        fontFamily: 'serif', fontStyle: 'italic', fontSize: '2.4cqw' });
      d.textContent = text;
      box.append(d);
    },
  });
}
```

文字の大きさは `cqw`(スライドの幅に対する %。`1cqw` = 幅の 1%)で書くと、どの大きさで表示してもくずれない。

## テーマを足す(プロジェクト全体のフォント・色・ガワ)

`themes/<名前>.json`(名前は小文字の英数字とハイフン)を置くと、スライド編集画面の上の「テーマ」で選べるようになる。テーマの id は `<拡張の名前>/<名前>`。

```json
{
  "name": "研究室(明朝・紺)",
  "fonts": { "title": "Hiragino Mincho ProN", "body": "Hiragino Sans" },
  "sizes": { "title": 40, "body": 24, "cover": 47 },
  "colors": { "text": "#1a1d23", "shape": "#e3e9f3", "accent": "#1f3a68", "surface": "#ffffff" },
  "shell": {
    "cover": "<div data-bd=\"part\" data-part=\"rect@1\" style=\"left:0%; top:0%; width:100%; height:6%; rotate:0deg; --fill:var(--accent); --stroke:none\"></div>",
    "content": "<div data-bd=\"text\" data-size=\"s\" data-align=\"right\" style=\"left:80%; top:92%; width:17%; height:6%; rotate:0deg; --fill:none; --stroke:none\">{{page}}</div>"
  }
}
```

- `fonts`: `title`(タイトル)と `body`(それ以外)。PC に入っているフォントの正式名
- `sizes`: 文字の大きさ(pt)。`title` = 本文のスライドのタイトル(標準 40)、`body` = 本文(標準 25)、`cover` = 表紙のタイトル(タイトルの xl。書かなければ title の約1.55倍、標準 62)。s / m / l / xl のほかの段階も title・body と同じ割合で変わる。部品ごとに pt で決めた大きさはそのまま
- `colors`: #色コード(6桁)。`text`(文字の色)・`shape`(図形の塗り)・`accent`(図形の線・強調の色)・`surface`(スライドの背景)。ほかのプリセット色の名前(`sub` `line` `c-blue` など)も書ける
- `shell`(ガワ): 全部のスライドの一番奥に描く飾り(帯・線・ロゴ・ページ番号など)。`cover` = 表紙(ページの1枚目)、`content` = それ以外のスライド。どちらか片方だけでもよい
  - 中身はスライドと同じ部品の HTML(docs/slide-format.md)。同じ許可リストで確かめる。使えるのは部品ライブラリの部品だけ(プロジェクトの画像は使えない。ロゴは SVG の部品にする)
  - 文字の中の `{{page}}` はページの中で何枚目か、`{{title}}` はページ名になる
  - **置き場所(配置)**: `data-slot="title"` / `"subtitle"` / `"body"` を付けたタイトル・テキストは、飾りとして描かず、置き場所になる。スライドの側で同じ `data-slot` の付いた部品(新しいスライドのタイトル・本文・表紙のサブタイトル)は、置き場所の位置・大きさ・回転・文字の大きさ・フォント・行間・揃え・文字の色で描かれる。置き場所の中の文字は使わない(スライドの文字が出る)。例: 表紙のタイトルを左下に置くなら、`cover` に `<h1 data-bd="title" data-slot="title" data-size="60pt" data-align="left" style="left:6%; top:60%; width:70%; height:25%; rotate:0deg; --fill:none; --stroke:none"></h1>`
  - 置き場所がないテーマでは、スライドの部品は自分の位置のまま
  - スライドには入らないので、利用者はスライドで選んだり動かしたりできない。テーマを切り替えると、ガワも変わる
- 部品が自分でフォント(`data-font`)や #色コード を決めていれば、そちらが優先
- ページ番号・ロゴなど、テーマを変えても出したい飾りは、テーマではなく下の「重ねる飾り」の拡張にする
- 決まりに合わないテーマは読み込まない(ログに出す)
- テーマは部品と同じく「用意するもの」なので、作るのは部品作成支援(道具 `create_theme`)。拡張「my-themes」(作ったテーマ)の `themes/` に入る。当てるのは利用者(上のバーの「テーマ」)か、スライド作成支援(`set_theme`)


## 重ねる飾りを足す(ページ番号・ロゴなど。どのテーマにも重ねる)

`overlays/<名前>.json` を置くと、その拡張を読み込んでいるあいだ、全部のプロジェクトの全スライドに重ねて描く。テーマのガワの上に重なり、テーマを変えても残る。**機能のオン・オフは、拡張のオン・オフそのもの**(本体にオン・オフの画面はない)。データだけなので、オン・オフにリロードは要らない。

```json
{
  "name": "ページ番号(右下)",
  "shell": { "content": "<div data-bd=\"text\" data-size=\"s\" data-align=\"right\" style=\"left:84%; top:92%; width:12%; height:6%; rotate:0deg; --fill:none; --stroke:none\">{{page}}</div>" }
}
```

- `shell` はテーマのガワと同じ書き方(`cover` / `content`、部品ライブラリの部品だけ、`{{page}}` `{{title}}`)。置き場所(`data-slot`)はテーマが決めるので使わない
- 作るのは部品作成支援(道具 `create_overlay`)。1つの飾りを1つの拡張(名前 = 飾りの名前)として作るので、拡張の一覧で1つずつオン・オフできる

## 例: 白紙のスライドを足すボタン

```js
export default function (app) {
  app.editor.addToolbarButton('＋ 白紙', async () => {
    const { node, slide } = app.deck.where();
    if (!node) return;
    await app.deck.op('addSlide', { node, after: slide === 'choice' ? undefined : slide, html: '' });
    app.toast('白紙のスライドを足しました');
  }, '今のスライドの後ろに、白紙のスライドを足す');
}
```

## 例: ⌘⇧K で今のスライドを複製する

```js
export default function (app) {
  app.editor.onKey((ev, { mod, key }) => {
    if (!(mod && ev.shiftKey && key === 'k')) return false;
    const { node, slide } = app.deck.where();
    const s = app.deck.get().nodes.find(n => n.id === node)?.slides.find(x => x.id === slide);
    if (!s) return false;
    app.deck.op('addSlide', { node, after: slide, html: s.html }).then(d => d && app.toast('スライドを複製しました'));
    return true;
  });
}
```

窓口はこれから少しずつ増やす(上のバー・全体画面・発表モード・部品の描き方など)。窓口を変えたら、この説明書も一緒に直す。
