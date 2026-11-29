// 機能: 矢印キーで選んでいる部品を少しずつ動かす(Shift で大きく)
import { S, onKey, selected, r2, render, commit } from '../core.js';

function nudge(dx, dy) {
  for (const e of selected()) { e.x = r2(e.x + dx); e.y = r2(e.y + dy); }
  render(); commit(400);
}

onKey((ev, { mod }) => {
  if (!S.sel.size || mod || !ev.key.startsWith('Arrow')) return false;
  const d = ev.shiftKey ? 5 : 0.5;
  nudge(ev.key === 'ArrowLeft' ? -d : ev.key === 'ArrowRight' ? d : 0, ev.key === 'ArrowUp' ? -d : ev.key === 'ArrowDown' ? d : 0);
  return true;
});
