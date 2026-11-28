// 機能: 選んでいる部品を消す(Delete / Backspace・削除ボタン)
import { S, addAction, onKey, removeSel } from '../core.js';
import { button } from '../widgets.js';

addAction(30, () => button('削除', removeSel, 'Delete'));

onKey((ev, { mod }) => {
  if (!S.sel.size || mod || (ev.key !== 'Delete' && ev.key !== 'Backspace')) return false;
  removeSel();
  return true;
});
