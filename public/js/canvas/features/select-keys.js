// 機能: 選択のキー操作。⌘A 全部選ぶ / Escape グループから出る・選択を外す / Enter 文字の編集を始める
import { S, onKey, expand, refresh } from '../core.js';
import { startEdit } from '../text.js';

onKey((ev, { mod, key }) => {
  if (mod && key === 'a') { S.entered = null; S.sel = new Set(S.els.map(e => e.id)); refresh(); return true; }
  if (!S.sel.size || mod) return false;
  if (ev.key === 'Escape') {
    if (S.entered) { S.entered = null; S.sel = expand([...S.sel]); } else S.sel.clear(); // グループから出る / 選択を外す
    refresh();
  } else if (ev.key === 'Enter' && S.sel.size === 1) startEdit([...S.sel][0]);
  else return false;
  return true;
});
