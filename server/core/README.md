# server/core/ — サーバーの土台

機能(`server/features/`)は、ここにある登録の仕組みを使う。

## deck.js — データ・戻る/進む・保存

- `deck`: 開いているプロジェクトの中身 `{ version, nodes, edges, parts }`
- `op(name, fn)`: 操作を登録する
  - 画面からは `POST /api { op, args }` で、MCP の道具からは `apply(name, args)` で呼ぶ
  - 1回の `apply` が「戻る」1回分になる
  - 失敗したら、途中の変更は自動で元に戻る
- `requireProject()`: 最新の状態を読み込み、プロジェクトが開かれていなければエラーにする(読むだけの道具で使う)
- `changed()`: 履歴に残さない変更(画像の追加など)のあとに呼ぶ。版を進めて保存する
- `mustNode(id)` / `mustEdge(id)` / `newId()` / `num()` / `list()`: 入力を確かめる小さな関数
- `partCtx`: スライドの部品を探す(プロジェクトの写し → ライブラリ)
- `file`: 開いているプロジェクトのフォルダ(なければ null)

## mcp.js — MCP の道具

- `tool(def, handler, { assistant })`: 道具を登録する
  - `handler(args)` は文字列(または Promise)を返す。エラーを投げると、その文言を返す
  - `assistant: true` にすると、チャットのアシスタントにも使わせる。スライドの中身と部品の道具だけに付ける

## http.js — 画面向けの HTTP

- `get(path または 関数, (req, res, url) => …)`: GET の窓口。返事は自分で書く(`json(res, code, body)`)
- `post(path, msg => 返事, { limit })`: POST の窓口。JSON だけ受け付ける
  - 返したものが 200 で返る
  - エラーは 400 で `{ error }` が返る
- Host・Origin の確認、public/ の外を返さない確認は、ここで全部の窓口にかかる
