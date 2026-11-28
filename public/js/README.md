# public/js/ — 画面(ブラウザ)

`index.html` → `main.js` の順に動く。

`main.js` は次のことを行う:
- 各画面を読み込む
- URL に合わせて画面を切り替える
- キー操作を、いまの画面に振り分ける

ライブラリは使わず、ES モジュールだけで書く。

| フォルダ | 入るもの | 変えるとき |
|---|---|---|
| `core/` | 画面全体の状態(`state.js`)、サーバーとのやり取り(`api.js`)、URL(`router.js`) | 土台。並列にしない |
| `shared/` | スライドの形式の読み取り・検証(`bd-format.mjs`。サーバーも使う)と、スライドの描き方(`slide-view.js`) | 許可リストを変えるときは `docs/slide-format.md` も一緒に |
| `screens/` | 画面ごとのファイル(下の表) | 画面ごとに分かれているので、別の画面なら並列にできる |
| `canvas/` | スライド編集画面の中央(部品の選択・移動・文字・設定欄)。`canvas/README.md` | 機能は `canvas/features/` に1ファイルずつ |

## screens/

| ファイル | 画面 |
|---|---|
| `home.js` | スタート画面(プロジェクトの作成・最近のプロジェクト) |
| `overview.js` | 全体画面(ページと矢印) |
| `overview-view.js` | 全体画面の表示位置と拡大率 |
| `slide-editor.js` | スライド編集画面(左のスライド一覧・上のバー・拡大縮小) |
| `chat.js` | スライド編集画面の右のチャット |
| `parts-panel.js` | スライド編集画面の右の「部品」タブ |
| `present.js` | 発表モード |
| `extensions.js` | 拡張の読み込み(起動時の確認・一覧・main.js に渡す `app`)。`docs/extensions.md` |
