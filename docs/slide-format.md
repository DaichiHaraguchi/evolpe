# スライドの形式と部品の仕様(案)

EVOLPE のスライドは「決まりのある HTML」で書き、置けるものはすべて**部品**です。
エージェント(利用者の Claude Code)もユーザーも、同じ部品を使ってスライドを作ります。
この文書は、その決まりと、安全のための制限、エージェント用ツールをまとめたものです。

- 状態: 案(実装前のレビュー用)
- 関連: `server/lib/slides.js`(スライドの操作)、`public/js/shared/slide-view.js`(描画)、`public/js/shared/bd-format.mjs`(決まりの検証)

---

## 1. 全体の考え方

| 考え方 | 内容 |
|---|---|
| HTML で書く A2UI | エージェントは「部品の種類と設定値」を HTML で書く。描画はアプリが行う |
| すべて部品 | タイトル・本文・図形・図など、スライドに置けるものはすべて部品。最初からある図形も「組み込みの部品」 |
| 部品は増やせる | カタログにない図は、エージェントが新しい部品を作ってライブラリに登録してから使う。部品はどんどん溜まる |
| 書き込み時に断る | 決まりに合わない HTML は保存させない。理由を返し、エージェントに直させる |
| 安全対策は必須 | 部品の登録時、スライドの書き込み時、表示時の3か所で、許可したものだけを通す |

---

## 2. スライドの HTML

### 2.1 例

```html
<h1 data-bd="title" data-id="t1"
    style="left:7%; top:6%; width:86%; height:12%; rotate:0deg; --fill:none; --stroke:none">量子ビットとは</h1>

<div data-bd="text" data-id="x1"
     style="left:7%; top:24%; width:50%; height:66%; rotate:0deg; --fill:none; --stroke:none">
  <ul>
    <li>古典ビットは 0 か 1 のどちらか</li>
    <li>量子ビットは <b>重ね合わせ</b> をとれる</li>
  </ul>
</div>

<div data-bd="part" data-id="p1" data-part="callout@1" data-tail="bottom-left"
     style="left:62%; top:24%; width:30%; height:20%; rotate:0deg; --fill:var(--accent); --stroke:none">
  ここがポイント
</div>
```

### 2.2 決まり

- スライドの HTML は、**部品(トップレベルの要素)を並べたもの**。部品の外に文字や要素を書いてはいけない
- 並び順が重なり順(後ろに書いたものほど手前)
- 各部品の共通の属性:

| 属性 | 必須 | 内容 |
|---|---|---|
| `data-bd` | ○ | 部品の分類: `title` / `text` / `part` / `table` |
| `data-id` | ○ | スライドの中で一意の ID(英数字。アプリが自動で付け直してもよい) |
| `data-group` | | グループ。同じ値の部品はまとめて選ばれ、まとめて動く(中に入って1つずつ直すこともできる) |
| `data-slot` | | タイトル・テキストだけ。`title` / `subtitle` / `body`。テーマのガワに同じ置き場所があれば、位置・大きさ・回転・文字の大きさ・フォント・行間・揃え・文字の色はそちらで描く(style の値は、置き場所がないときに使う)。編集画面で位置などを変えると外れる。新しいスライドのタイトル・本文・表紙のサブタイトルには付いている |
| `style` の `left` `top` `width` `height` | ○ | 位置と大きさ。スライドの幅・高さに対する **%** |
| `style` の `rotate` | ○ | 回転(`deg`)。回転しないときも `rotate:0deg` と書く |
| `style` の `--fill` | ○ | 塗り(背景)の色。塗らないときは `none`(3章の書き方) |
| `style` の `--stroke` | ○ | 線(枠)の色。線がないときは `none` |
| `style` の `--stroke-width` | | 線の太さ(スライドの幅に対する %。既定 0.2) |
| `style` のそのほかの `--項目名` | | 部品ごとの設定(4.2) |
| `data-anim` | | アニメーション(発表中に押すと出てくる): `appear`(表示)/ `fade`(フェード)/ `wipe`(ワイプ)。英小文字の名前なら受け付け(拡張で足せる)、知らない名前は表示として扱う |
| `data-anim-dir` | | ワイプの方向: `left` / `right` / `top` / `bottom`(その端から現れる) |
| `data-anim-step` | | 何番目に出すか(1〜99)。同じ番号の部品は同時に出る。省略すると、アニメーションの付いた部品の並び順(前の番号の続き) |

- アニメーション: 発表中は → / Space / クリックで次の番号を出し、全部出たら次のスライドへ。← で1つ戻る。戻ってきたスライドは全部出た状態。編集画面・縮小表示では全部出した状態で表示する。部品の設定名に `anim` で始まる名前は使えない

### 2.3 部品の分類

| `data-bd` | 要素 | 中身 | 用途 |
|---|---|---|---|
| `title` | `h1` | 書式付きの文字(1行が基本) | スライドのタイトル。表紙のタイトルはページ名にもなる |
| `text` | `div` | 書式付きの文字 | 本文・サブテキスト・注釈 |
| `part` | `div` | 部品に文字の欄があればその文字。なければ空 | 図形・図などの部品(`data-part` で種類を指定) |
| `table` | `table` | `tr` の並び。セルは `th` / `td`(中は書式付きの文字) | 表(2.6) |

文字の欄(title / text / 文字の欄のある part)の設定:

| 属性 | 内容 |
|---|---|
| `data-size` | 文字の大きさ。`24pt` のように **pt** で書く(6〜300pt。スライドの幅 = 960pt で、PowerPoint の 16:9 と同じ)。`s` `m` `l` `xl` の4段階も使える |
| `data-font` | フォントの正式名(例: `YuMincho`)。**その PC に入っているフォント**から選ぶ。省略すると既定のフォント。ないPCでは近い系統(明朝系 → 明朝、それ以外 → ゴシック)で表示する。安全のため、引用符・記号を含む名前は使えない |
| `data-leading` | 行間(0.8〜3) |
| `data-align` | `left` / `center` / `right` |
| `data-valign` | `top` / `middle` / `bottom` |
| `style` の `color` | 欄全体の文字の色 |

### 2.4 文字の書式(title / text / 部品の文字の欄)

使えるのは次だけ:

- 段落・改行: `p` `br`
- 箇条書き: `ul` `ol` `li`
- 強調: `b` `strong` `i` `em` `u` `s`
- 一部の文字の色・大きさ: `span style="color: …; font-size: 32pt"`(色は3章の書き方、大きさは pt)
- 上付き・下付き: `sup` `sub`(数式の添字など)

### 2.5 テーマ(プロジェクト全体のフォント・色)

- プロジェクトは、使うテーマの id を `project.json` の `theme` に覚える(なければ標準)
- テーマ = `{ name, fonts: { title, body }, sizes: { title, body, cover }, colors: { text, shape, accent, surface, … }, shell: { cover, content } }`。`shell` はガワ(全部のスライドの一番奥に描く部品の HTML。この文書の決まりで確かめる。`{{page}}` `{{title}}` を差し込める。`data-slot` を付けたタイトル・テキストは、飾りではなく置き場所になる。docs/extensions.md)。
- 表紙のタイトル(`data-bd="title"`)はページ名なので、消せない(サーバーが断る)。位置・大きさは変えられる文字の大きさは s / m / l / xl の段階をテーマに合わせる(部品ごとの pt はそのまま)。`cover` は表紙のタイトル(タイトルの xl)の大きさ。`shape` は図形の塗り(`c-blue-soft`)の別名。組み込みは「標準(ゴシック)」と「明朝」。ほかは拡張の `themes/*.json`(docs/extensions.md)
- 部品が `data-font` を書いていなければテーマのフォント(タイトルは `title`、それ以外は `body`)、プリセット色(`var(--accent)` など)はテーマの色になる。`data-font` や #色コード を書いた部品は、そちらが優先
- テーマを切り替えると、すべてのスライドの見た目が変わる。**部品ごとのフォントの指定(`data-font`)も外して、テーマのフォントにそろえる**(上書き)。切り替えたあとに部品だけフォントを変えることはできる(⌘Z で戻せる)

### 2.6 表(`data-bd="table"`)

```html
<table data-bd="table" data-id="t1" data-head-row="on" data-head-col="off" data-border="booktabs" data-size="16pt"
  style="left:10%; top:25%; width:80%; height:40%; rotate:0deg; --fill:none; --stroke:var(--text); --head-fill:var(--c-gray-soft)">
<tr><th>手法</th><th data-align="right">精度</th></tr>
<tr><td>提案手法</td><td data-align="right"><b>92.4</b></td></tr>
<tr><td>従来手法</td><td data-align="right">88.1</td></tr>
</table>
```

- 中に書けるのは `tr` だけ(`thead` `tbody` `caption` などは使えない)。`tr` の中は `th` か `td` だけ。行は 50、列は 20 まで
- セルの中は 2.4 の書式付きの文字。セルの属性は `data-align`(`left` / `center` / `right`)と `colspan` / `rowspan`(1〜20 の整数)だけ
- 表の属性:

| 属性 | 内容 |
|---|---|
| `data-head-row` / `data-head-col` | 1行目 / 1列目を見出しにする(`on` / `off`)。見出しのセルは太字で、背景が `--head-fill` になる。省略すると `th` の並び方から決める(書き出すときは見出しのセルを `th` にそろえる) |
| `data-border` | 罫線: `all`(全部)/ `rows`(横線だけ)/ `booktabs`(論文風: 上下の太線と見出しの下)/ `none`(なし) |
| `style` の `--fill` / `--stroke` / `--stroke-width` | セルの背景 / 罫線の色 / 罫線の太さ(既定 0.1) |
| `style` の `--head-fill` | 見出しのセルの背景(既定 `var(--c-gray-soft)`) |
| `data-size` `data-font` `data-leading` `style` の `color` | 文字の欄と同じ(表全体)。大きさの既定は 16pt |
| `data-align` / `data-valign` | セルの揃えの既定(セルの `data-align` が優先)/ セルの縦の位置 |

- 編集画面では、セルをダブルクリックして文字を直す(Tab / ⇧Tab で次・前のセル)。行・列の追加と削除、見出し、罫線は設定欄から。セルを結合している表は、行・列の操作を画面からはしない

---

## 3. 色の書き方

**プリセット色(テーマの色)を使うのが基本**。名前で書いておくと、あとでテーマを変えたときに一緒に変わる。
プリセットにない色が必要なときだけ、色コードで書く。

### プリセット色

| 名前 | 色 | 用途 |
|---|---|---|
| `var(--accent)` | `#2f6fed` | 強調色(タイトル下の線、強調したい図形) |
| `var(--text)` | `#1a1d23` | 本文の文字 |
| `var(--sub)` | `#6b7280` | 補足の文字、控えめな線 |
| `var(--surface)` | `#ffffff` | スライドの背景色と同じ白 |
| `var(--line)` | `#d0d5dd` | 区切り線・枠線 |
| `var(--c-blue)` / `var(--c-blue-soft)` | `#2f6fed` / `#e6efff` | 青 / 薄い青 |
| `var(--c-red)` / `var(--c-red-soft)` | `#e5484d` / `#fdecec` | 赤 / 薄い赤 |
| `var(--c-green)` / `var(--c-green-soft)` | `#22a06b` / `#e5f6ee` | 緑 / 薄い緑 |
| `var(--c-orange)` / `var(--c-orange-soft)` | `#f08c00` / `#fff3df` | 橙 / 薄い橙 |
| `var(--c-purple)` / `var(--c-purple-soft)` | `#8e4ec6` / `#f3ebfb` | 紫 / 薄い紫 |
| `var(--c-gray)` / `var(--c-gray-soft)` | `#8b94a3` / `#f0f2f5` | 灰 / 薄い灰 |

画面の色選びでは、このプリセット色を並べて表示する。

### そのほかの書き方

| 書き方 | 例 |
|---|---|
| 色コード | `#2f6fed` `#2f6fed80`(3・4・6・8桁) |
| 塗らない・線なし | `none`(`transparent` も同じ意味) |

`url(...)`、`expression(...)`、そのほかの関数は使えない。

---

## 4. 部品(パーツ)

### 4.1 部品の定義

```json
{
  "id": "callout",
  "version": 1,
  "name": "吹き出し",
  "description": "しっぽ付きの吹き出し。注釈や強調に使う",
  "origin": "builtin",
  "defaultSize": { "w": 30, "h": 20 },
  "textBox": { "x": 8, "y": 10, "w": 84, "h": 60 },
  "params": {
    "fill":   { "type": "color", "default": "var(--accent)", "label": "塗り" },
    "stroke": { "type": "color", "default": "none", "label": "線" },
    "tail":   { "type": "enum", "label": "しっぽの位置",
                "values": { "bottom-left": "M20 70 L14 96 L38 70", "bottom-right": "M62 70 L86 96 L80 70" },
                "default": "bottom-left" }
  },
  "template": "<svg viewBox=\"0 0 100 100\" preserveAspectRatio=\"none\"><rect x=\"0\" y=\"0\" width=\"100\" height=\"72\" rx=\"10\" fill=\"{{fill}}\" stroke=\"{{stroke}}\"/><path d=\"{{tail}}\" fill=\"{{fill}}\"/></svg>"
}
```

| 項目 | 内容 |
|---|---|
| `id` / `version` | 部品の識別子と版。スライドでは `data-part="callout@1"` のように版まで書く |
| `name` / `description` | 表示名と説明。エージェントが部品を選ぶときの手がかり |
| `origin` | `builtin`(アプリに最初からある)/ `user`(チャットで作った) |
| `defaultSize` | 置いたときの大きさ(%) |
| `textBox` | 文字の欄の位置(部品の中の %)。文字の欄がない部品は省略 |
| `params` | 設定できる項目。種類は `color` / `enum` / `number` / `text` |
| `params.<名前>.labels` | `enum` の選択肢ごとの表示名(例: `{ "none": "──", "arrow": "──▶" }`)。設定欄では見た目でわかるボタンとして並ぶ |
| `template` | 見た目のひな形(SVG または HTML)。`{{項目名}}` に設定値が入る |
| `handles` | 調整つまみ `[{ x: 数の設定名, y: 数の設定名, label }]`。値は部品の箱に対する %(箱の外も可)。ユーザーがスライド上でドラッグして変えられる(例: 吹き出しのしっぽの先) |

### 4.2 設定値の書き方(スライド側)

- 色は `style` の `--項目名`(例: `--fill: var(--accent)`)
- それ以外は `data-項目名`(例: `data-tail="bottom-left"`)
- 書かなかった項目は、定義の `default` を使う
- `enum` は決められた値だけ、`number` は定義の範囲内だけ受け付ける

### 4.3 ひな形のルール

- `{{項目名}}` は、検証済みの設定値で置き換える(文字はエスケープする)
- 使える名前: `w` `h`(箱の幅・高さ。スライド全体を 1600×900 とした単位)、`sw`(線の太さ)、`fill` `stroke`、設定の名前
- 簡単な計算も書ける: 数・名前・`+ - * /`・カッコと、関数 `min` `max` `abs` `sqrt` だけ(例: `{{w/2}}` `{{max(h*0.2, sw)}}`)。400文字まで
- 置き換えたあとに `{{…}}` が残ったら、登録を断る
- `enum` の値は、定義に書いた文字列(SVG のパスなど)に置き換える
- 置き換えたあとの結果に対しても、5章の許可リストをもう一度かける

### 4.4 組み込みの部品(最初からあるもの)

| id | 名前 | 文字の欄 | 主な設定 |
|---|---|---|---|
| `rect` | 四角 | あり | 塗り・線・線の太さ |
| `round-rect` | 角丸四角 | あり | 塗り・線・角の丸み |
| `ellipse` | 円・楕円 | あり | 塗り・線 |
| `triangle` | 三角 | あり | 塗り・線・向き |
| `arrow` | 矢印(太い矢印) | あり | 塗り・向き |
| `callout` | 吹き出し | あり | 塗り・線・しっぽの位置 |
| `line` | 線・矢印線 | なし | 線の色・太さ・始点/終点の矢印・点線 |
| `text-box` | 枠付きテキスト | あり | 背景・枠線・角の丸み |

### 4.5 画像の部品(プロジェクトの部品)

画像を追加すると、そのプロジェクト専用の部品になる(`"kind": "image"`、`"scope": "project"`)。スライドにはほかの部品と同じく `data-bd="part" data-part="img-…@1"` で置く。

- 画像ファイルはプロジェクトのフォルダの `images/` に、部品の定義は `parts/` に保存する
- 受け付けるのは PNG / JPEG / GIF / WebP だけ(ファイルの中身で種類を確かめる。10MB まで)。SVG はスクリプトを含められるので受け付けない
- 画像の部品には `template` と `textBox` はなく、`file`(`images/…`)を表示する。設定 `fit` で収め方(引き伸ばす / 全体を表示 / 切り抜いて埋める)を選ぶ(既定は全体を表示)
- 使っていなくてもプロジェクトに残る(そのプロジェクトの画像として溜まっていく)

### 4.6 動画の部品(プロジェクトの部品)

動画を追加すると、そのプロジェクト専用の部品になる(`"kind": "video"`、`"scope": "project"`)。スライドにはほかの部品と同じく `data-bd="part" data-part="vid-…@1"` で置く。**スライドの HTML に `<video>` は書かない**(表示のときに画面が作る)。

- 動画ファイルはプロジェクトのフォルダの `videos/` に、止めたコマ(ポスター画像。JPEG)も同じ名前で `videos/` に置く
- 受け付けるのは MP4(H.264 / AAC)と WebM だけ(ファイルの中身で種類を確かめる。500MB まで)。QuickTime(.mov)・Matroska(.mkv)は受け付けない。再生できる形式かは、追加するときに画面で読み込んで確かめる
- 動画は大きいので、画面からは小分けにして送る(`POST /video/begin` → `/video/chunk` → `/video/finish`)。配るときは `GET /asset/videos/…` で Range(途中から読む)に対応する。プロジェクトを開くときには読み込まない
- 動画の部品には `template` と `textBox` はなく、`file`(`videos/….mp4` か `.webm`)と `poster`(`videos/….jpg`)を表示する
- 設定(`data-…`):

| 設定 | 値 | 意味 |
|---|---|---|
| `play` | `click`(既定)/ `auto` | 押したら再生 / スライドを開いたら自動で再生 |
| `loop` | `off`(既定)/ `on` | 繰り返し再生 |
| `muted` | `off`(既定)/ `on` | 音を消す |
| `controls` | `off`(既定)/ `on` | 再生ボタンなどの操作を出す |
| `fit` | `fill` / `contain`(既定)/ `cover` | 収め方 |
| `start` | 秒(0〜) | 始めの位置。編集画面ではこの位置で止めて表示する |
| `end` | 秒(0 = 最後まで) | 終わりの位置 |

- 見え方:
  - 編集画面: 始めの位置で止めた動画(再生しない)
  - スライド一覧・選択肢スライドの縮小表示・部品タブ: 止めたコマと ▶ の印(PDF の書き出しもこの形にする予定)
  - 発表モード: 設定どおりに再生する。動画を押したときだけ再生と一時停止を切り替え(操作ボタンがあるときはそちらで操作)、スライドを移ったら止める。→ / Space などのキーは動画に取られない
- YouTube などネット上の動画の埋め込みはできない(外部の iframe を許すことになるため)
- 使っていなくてもプロジェクトに残る

### 4.7 部品ライブラリ

- 部品は、プロジェクトごとではなく**アプリ全体のライブラリ**に常に溜めていく。どのプロジェクトからでも使える
  - 組み込みの部品: アプリ本体に同梱(`parts/builtin/`)
  - 作った部品: 本体とは別の拡張の置き場所(`~/Library/Application Support/EVOLPE/extensions/my-parts/parts/`、Windows は `%APPDATA%\EVOLPE\extensions\my-parts\parts\`)。アプリ本体のフォルダは更新で置き換わり、AI も書き込まない
  - 拡張(`…/EVOLPE/extensions/<名前>/parts/`)の部品は、アプリの起動時に「拡張を読み込む」を選んだときだけライブラリに加わる。読み込まなければ組み込みの部品だけになる
- プロジェクトのファイルにも、**使った部品の写し**(使った版すべて)を入れる。ファイルを他の人に渡しても同じ表示になる
- 部品を直すと**新しい版**になる。すでに置いた部品は前の版の見た目のまま。新しい版に切り替えるかはユーザーが選べる
- ライブラリにない部品を含むプロジェクトを開いたら、その部品をライブラリに取り込むか尋ねる
- 部品の管理(部品タブ):
  - 新しい版への切り替え: 選んだ部品(設定欄の下のボタン)か、プロジェクト全部(部品のカードの「…」)。置いた側の `data-part` を書き換える。設定が新しい版に合わない部品はそのまま。⌘Z で戻せる
  - 作った部品の名前の変更・削除(カードの「…」)。組み込みの部品はできない。消した部品は、その拡張の `parts/.trash/` へ移す。置いてある部品はプロジェクトの写しで表示が続く
  - アップロード済みの画像・動画を選んで消す(見出しの「選んで消す」)。スライドで使っているものは消せない。ファイルはプロジェクトのフォルダの `.trash/` へ移す(⌘Z では戻らない)
  - 画像・動画の部品をコピーして別のプロジェクトに貼ると、ファイルも写す(写す元は最近のプロジェクトにあるものだけ)

---

## 5. 安全対策

### 5.1 3か所で確認する

| いつ | どこで | 何をする |
|---|---|---|
| 部品を登録するとき | サーバー | ひな形を許可リストで確認。合わなければ登録を断り、理由を返す |
| スライドを書き込むとき | サーバー | スライドの HTML を厳格に読み取り、決まり(2章)と許可リストを確認。合わなければ保存を断り、理由を返す |
| 表示するとき | 画面 | 保存されたものをもう一度許可リストで絞ってから描く(念のための二重の確認) |

サーバー側は、**決まった書き方しか受け付けない厳格な読み取り**を行う(閉じタグ必須、属性は引用符で囲む、など)。少しでも読み取れないものは、推測で直さずに断る。

### 5.2 許可するもの

**HTML の要素**(スライドの文字、HTML のひな形):
`div` `span` `p` `br` `h1` `ul` `ol` `li` `b` `strong` `i` `em` `u` `s` `sup` `sub` `table` `thead` `tbody` `tr` `th` `td`

**SVG の要素**(ひな形):
`svg` `g` `path` `rect` `circle` `ellipse` `line` `polyline` `polygon` `text` `tspan` `defs` `linearGradient` `radialGradient` `stop` `marker` `clipPath` `use`

**属性**:
- 共通: `data-bd` `data-id` `data-part` `data-size` `data-align` と、部品の設定用の `data-*`、`style`(5.3 の制限付き)
- アニメーション: `data-anim`(決まった形の名前)`data-anim-dir` `data-anim-step`(整数)
- 表(2.6): `data-head-row` `data-head-col` `data-border`、セルの `data-align` `colspan` `rowspan`(整数だけ)
- SVG: 形・座標・見た目の属性(`d` `x` `y` `width` `height` `rx` `ry` `cx` `cy` `r` `x1` `y1` `x2` `y2` `points` `viewBox` `preserveAspectRatio` `transform` `fill` `stroke` `stroke-width` `stroke-dasharray` `stroke-linecap` `stroke-linejoin` `opacity` `fill-opacity` `stroke-opacity` `font-size` `font-weight` `text-anchor` `dominant-baseline` `offset` `stop-color` `stop-opacity` `markerWidth` `markerHeight` `refX` `refY` `orient` `marker-start` `marker-end` `clip-path` `id`)
- `href`(`use` 用): ひな形の中の `#id` だけ

**style のプロパティ**:
- 部品の位置: `left` `top` `width` `height`(%)、`rotate`(deg)。すべて必須
- 部品の色: `--fill` `--stroke`(必須)、`--stroke-width`、そのほか `--` で始まる設定値(色・数値のみ)
- 文字: `color`
- HTML のひな形の中: `display`(`block` `flex` `grid` `inline` `inline-block` `none`)、`flex-direction` `gap` `align-items` `justify-content` `grid-template-columns` `padding` `margin` `border` `border-radius` `background` `background-color` `color` `font-size` `font-weight` `text-align` `line-height` `width` `height` `opacity`

### 5.3 許可しないもの(例)

- `script` `style` `iframe` `object` `embed` `foreignObject` `image` `img` `a` `form` `input` などの要素
- `on` で始まる属性(`onclick` など)、外部を指す `href` `src` `xlink:href`
- `url(...)` `expression(...)` `@import`、`position: fixed`、そのほか許可リストにないプロパティ
- コメント、`<!DOCTYPE>`、処理命令

画像(写真やスクリーンショット)は、安全に扱える仕組みを別に設計してから対応する(この版では対象外)。

---

## 6. エージェント用のツール(MCP)

| ツール | 内容 |
|---|---|
| `get_page` | ページの中のスライドの一覧(ID・タイトル・使っている部品)と、分岐先 |
| `get_slide` | スライドの HTML |
| `set_slide` | スライドの HTML を丸ごと書き換える。決まりに合わなければ、理由の一覧を返して保存しない |
| `add_slide` / `remove_slide` / `move_slide` | スライドの追加・削除・並べ替え |
| `list_parts` | 部品ライブラリの一覧(ID・版・名前・説明・設定できる項目)。キーワードで絞り込める |
| `get_part` | 部品の定義(ひな形を含む) |
| `create_part` | 新しい部品を登録する。決まりに合わなければ理由を返す |
| `update_part` | 部品を直して新しい版にする |

- ページの構成(ページ・矢印)を変えるツールは、チャットのエージェントには渡さない(構成は人が作る)
- チャットで指示を送るとき、**今開いているスライドと、選んでいる部品の `data-id`** も一緒に伝える(「これを部品にして」「この吹き出しを右へ」が通じるように)
- エージェントへの説明(システムプロンプト)には、この文書の 2〜5章の要約を入れる

---

## 7. ユーザーの操作(スライド編集画面)

| 操作 | 内容 |
|---|---|
| 選択 | クリック。Shift+クリックで追加、背景のドラッグで範囲選択 |
| 移動 | ドラッグ。矢印キーで少しずつ(Shift で大きく) |
| 大きさ | 四隅・四辺のつまみ。Shift で縦横比を保つ |
| 回転 | 回転用のつまみ。Shift で 15° ずつ |
| 文字の編集 | ダブルクリックで文字の欄を編集(太字などは ⌘B など) |
| 削除・複製 | Delete、⌘D(⌘C / ⌘V も) |
| 重なり順 | 最前面へ・前へ・後ろへ・最背面へ |
| 部品を置く | 右側の「部品」タブから、クリックまたはドラッグ |
| 設定を変える | 選んだ部品の設定(色・しっぽの位置など)を、小さな設定欄で変える |

どの操作も ⌘Z で戻せる。

---

## 8. 保存の形(プロジェクト = フォルダ)

```
量子計算入門/
├── project.json        全体の構成(ページの位置・名前・矢印)
├── pages/
│   ├── n1.html         ページ(ノード)ごとの HTML。スライドは <section data-slide="s1" data-layout="title"> で並ぶ
│   └── .trash/         消したページ(念のため残す)
├── images/             画像
├── videos/             動画と、その止めたコマ(.jpg)
├── .trash/             消した画像・動画(念のため残す)
└── parts/              プロジェクトの部品(画像の部品・使っている部品の写し)「id@版.json」
```

- `project.json` の `format` は 3
- ページの HTML は、アプリが書く完全な HTML ファイル。外のエディタで直してもよい(アプリが気づいて読み直す。決まりに合わない部品は表示せず、ログに出す)
- ページの id はファイル名に使うので、英数字・`_`・`-` だけ
- 表紙の `title` 部品の文字(書式を除いたもの)= ページ名
- 人に渡すことは前提にしていない(渡すときはフォルダごと)。PDF の書き出しは、すべてのページを順につないで1つにする予定

### 以前の形式(1ファイルの .branchdeck)からの変換

以前の形式のファイルを開くと、隣に同じ名前のフォルダを作って変換し、そちらを開く(元のファイルは残す)。format 1(タイトル・本文の文字)は次のように部品の HTML にする:

| 今 | 変換後 |
|---|---|
| 表紙の `title` | 中央の `title` 部品 |
| 表紙の `body` | タイトルの下の `text` 部品(中央揃え) |
| 本文の `title` | 上部の `title` 部品と、その下の線(`line` 部品) |
| 本文の `body` | `text` 部品。行頭が「・」の行は箇条書き(`ul` / `li`)にする |

---

## 9. 未決事項

- テーマ(色・フォント)の切り替え画面はいつ作るか
- 部品の新しい版が出たとき、置いてある部品を一括で更新する操作を用意するか
- コネクタ(箱を動かすと付いてくる矢印)は第2段階で検討
- 画像の扱い(安全に表示する方法)
- 部品ライブラリを他の人と共有する方法(ファイルの書き出し・読み込みなど)
