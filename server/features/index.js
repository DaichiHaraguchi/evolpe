// 機能の一覧。新しい機能は、このフォルダにファイルを1つ作って、ここに1行足す
// (並びは MCP の道具の一覧の順になる)
require('./pages');      // ページと矢印
require('./projects');   // プロジェクトの作成・一覧・開く
require('./slides');     // ページの中のスライド
require('./fonts');      // フォントの一覧
require('./parts');      // 部品ライブラリ
require('./builder');      // 部品作成支援の道具(拡張のファイルを書く・前の版に戻す・エラーを読む・説明書)
require('./extensions');   // 拡張の一覧・起動時の答え・オン/オフ・ファイルを配る
require('./parts-manage'); // 部品の管理(版の切り替え・アップロード済みを消す・削除・名前・別のプロジェクトから写す)
require('./import-project'); // 別のプロジェクトのページを取り込む(全体画面のボタン・貼り付け)
require('./images');     // 画像
require('./videos');     // 動画
require('./themes');      // テーマ(プロジェクト全体のフォント・色)
require('./preferences');  // 利用者の好み・決まりを覚える
require('./web-approval'); // ページを読む(WebFetch)前に、利用者の承認を得る
require('./view-slide'); // スライドを画像にしてアシスタントに見せる(画面に描いてもらう)
require('./layout');     // 全体画面のアシスタントの道具(見た目の調整・矢印・飾り)
require('./assistant');  // チャットのアシスタント
