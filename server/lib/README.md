# server/lib/ — サーバーの道具箱

機能(`server/features/`)から呼ばれる処理。HTTP や MCP のことは知らない(引数を受け取って結果を返すだけ)。

| ファイル | 入るもの |
|---|---|
| `store.js` | プロジェクトの保存形式(フォルダ: project.json・pages/・images/・parts/)の読み書き。以前の1ファイル形式からの変換 |
| `projects.js` | プロジェクトの場所・名前、最近使ったプロジェクトの記録(アプリのデータ置き場の config.json) |
| `slides.js` | 1ページの中のスライドの並び(表紙・追加・削除・並べ替え・初期配置) |
| `parts.js` | 部品ライブラリ(組み込み `parts/builtin/` + 作った部品) |
| `extensions.js` | 拡張のフォルダを調べる・起動時の答えとオン/オフを extensions.json に残す・作った部品の置き場所(my-parts) |
| `assets.js` | 画像・動画の受け取り(種類はファイルの先頭のバイトで確かめる・大きさの上限) |
| `fonts.js` | この PC のフォントの一覧 |
| `dialog.js` | OS の「フォルダを選ぶ」画面 |
| `agent.js` | 利用者の Claude Code を起動する(渡す道具を絞る・ログイン情報に触れない) |

スライドの形式の検証は、画面と共有している `public/js/shared/bd-format.mjs` を使う。
