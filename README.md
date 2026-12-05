<h1>
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="icon/evolpe-dark.svg">
    <img src="icon/evolpe-color.svg" alt="EVOLPE" height="48">
  </picture>
</h1>

[![License: PolyForm Shield 1.0.0](https://img.shields.io/badge/license-PolyForm%20Shield%201.0.0-blue)](LICENSE.md)

あなたが育てるプレゼンテーションツール(ベータ版)。名前は Evolve + Presentation = EVOLPE。本体は最低限にして、必要な部品・テーマ・機能は AI と一緒に拡張として足していきます。

## 始め方

ツール内のチャット(AI)を使うには、[Claude Code](https://code.claude.com/docs/en/setup) を入れて、ログインしておいてください。

### ダウンロードして使う

[Releases](../../releases) から、使っているパソコンに合う zip をダウンロードします。

| パソコン | ファイル |
|---|---|
| Mac(Apple シリコン: M1 以降) | `EVOLPE-mac-arm64.zip` |
| Mac(Intel) | `EVOLPE-mac-x64.zip` |
| Windows | `EVOLPE-win-x64.zip` |

- **Mac:** zip を開いて、`EVOLPE.app` を「アプリケーション」フォルダに入れ、ダブルクリックします。お使いのブラウザで EVOLPE が開きます
  - 署名がないので、最初は「開けません」と出ます。「システム設定」→「プライバシーとセキュリティ」の下の方にある「このまま開く」を押してください
- **Windows:** zip を展開して、`EVOLPE` フォルダの中の `EVOLPE.vbs` をダブルクリックします。お使いのブラウザで EVOLPE が開きます
  - 「Windows によって PC が保護されました」と出たら、「詳細情報」→「実行」を押してください
- 終わるときは、ブラウザの EVOLPE のタブをすべて閉じます。10秒ほどで、EVOLPE も自動で終わります(AI が作業中なら、終わってから)。スタート画面の下の「EVOLPE を終了」でも終われます

### ソースから使う

[Node.js](https://nodejs.org/)(22 以降)が要ります。依存パッケージはないので、インストールの手順はありません。

```sh
git clone <このリポジトリ>
cd <フォルダ>
node Server.js
```

ブラウザで http://localhost:3333 を開きます。

## 使い方

プロジェクトの作り方・ページのつなぎ方・スライドの編集・部品・AI への頼み方・発表のしかたは、画面つきの [使い方のページ](https://daichiharaguchi.github.io/evolpe/guide.html) を見てください(リポジトリの中では `site/guide.html`)。

## ライセンス

[PolyForm Shield License 1.0.0](LICENSE.md) で配布しています。

- ツールは、個人でも会社でも自由に使えます
- 作ったプレゼンはあなたのもので、商用を含めて自由に使えます
- このツールのコードを使って、このツールと競合するものを出すことはできません(有料でも無料でも)

くわしくは [ライセンスの説明(日本語)](docs/license.md) を見てください。
