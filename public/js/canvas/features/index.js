// キャンバスの機能の一覧。新しい機能は、このフォルダにファイルを1つ作って、ここに1行足す
// (設定欄に並ぶ順は、各ファイルの addSection / addAction の番号で決まる)
import './select-keys.js';  // ⌘A・Escape・Enter
import './style.js';        // 塗りと線
import './text-format.js';  // 文字の書式
import './table.js';        // 表
import './part-params.js';  // 部品ごとの設定項目
import './part-version.js'; // 新しい版への切り替え
import './rotate.js';       // 回転
import './order.js';        // 重なり順
import './align.js';        // 整列・等間隔
import './anim.js';         // アニメーション
import './group.js';        // グループ化
import './clipboard.js';    // 複製・コピー・貼り付け
import './delete.js';       // 削除
import './nudge.js';        // 矢印キーで動かす
import './insert.js';       // 部品・テキストを置く
import './image.js';        // 画像を置く
import './video.js';        // 動画を置く
