// キャンバス(スライド編集画面の中央)の入口。ほかの画面はここから読み込む
//   core.js     … 部品の一覧・選択・描画・保存と、機能を登録する仕組み
//   pointer.js  … マウス操作 / text.js … 文字の編集 / props.js … 設定欄 / widgets.js … 入力の部品
//   features/   … 機能を1つずつ(features/index.js に一覧)
import { S } from './core.js';
import './pointer.js';
import './features/index.js';

export { show, hide, handleKey } from './core.js';
export { startEdit, finishEdit, editFirstText } from './text.js';
export { addPart, addText } from './features/insert.js';
export { addImageFile } from './features/image.js';
export { addVideoFile } from './features/video.js';
export { addTable } from './features/table.js';
export { previewSlide } from './features/anim.js';
// 拡張に渡す登録の仕組み(screens/extensions.js)
export { addSection, addAction, onKey, onRender, selected, render, commit } from './core.js';
export const selectedIds = () => [...S.sel];
export const isEditingText = () => !!S.editing;
