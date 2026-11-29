// 機能: 重なり順(最前面・前へ・後ろへ・最背面)。⌘] ⌘[ ⌘⇧] ⌘⇧[
import { S, addSection, onKey, render, commit } from '../core.js';
import { button } from '../widgets.js';

// how: 'front' 最前面 / 'forward' 前へ / 'backward' 後ろへ / 'back' 最背面
function order(how) {
  const { sel } = S;
  if (!sel.size) return;
  const picked = S.els.filter(e => sel.has(e.id)), rest = S.els.filter(e => !sel.has(e.id));
  if (how === 'front') S.els = [...rest, ...picked];
  else if (how === 'back') S.els = [...picked, ...rest];
  else {
    const step = how === 'forward' ? 1 : -1, arr = [...S.els];
    const idx = arr.map((e, i) => (sel.has(e.id) ? i : -1)).filter(i => i >= 0);
    for (const i of step > 0 ? idx.reverse() : idx) {
      const j = i + step;
      if (j < 0 || j >= arr.length || sel.has(arr[j].id)) continue;
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    S.els = arr;
  }
  render(); commit();
}

addSection(50, (list, one, ui) => {
  const g = ui.group('');
  for (const [how, label, tip] of [['front', '最前面', '⌘⇧]'], ['forward', '前へ', '⌘]'], ['backward', '後ろへ', '⌘['], ['back', '最背面', '⌘⇧[']]) {
    g.append(button(label, () => order(how), tip));
  }
});

onKey((ev, { mod }) => {
  if (!S.sel.size || !mod) return false;
  if (ev.key === ']') order(ev.shiftKey ? 'front' : 'forward');
  else if (ev.key === '[') order(ev.shiftKey ? 'back' : 'backward');
  else return false;
  return true;
});
