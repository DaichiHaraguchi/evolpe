// 機能: 部品ごとの設定項目(部品の定義の params)の設定欄
import { addSection } from '../core.js';
import { getPart } from '../../shared/slide-view.js';
import { colorButton, segmented, select, numInput } from '../widgets.js';

addSection(30, (list, one, ui) => {
  const def = one && one.kind === 'part' ? getPart(one.part) : null;
  if (!def || !Object.keys(def.params || {}).length) return;
  const g = ui.group(def.name);
  for (const [name, p] of Object.entries(def.params)) {
    if (p.type === 'color') g.append(colorButton(one.vars[name] ?? p.default ?? 'none', v => ui.apply(e => { e.vars[name] = v; }), false, p.label || name));
    else if (p.type === 'enum') {
      // 選択肢が少なければ、見た目でわかるボタンを並べる(表示名 labels があればそれを使う)
      const keys = Object.keys(p.values), cur = one.data[name] ?? p.default ?? keys[0];
      if (keys.length <= 5) g.append(segmented(keys, cur, v => ui.apply(e => { e.data[name] = v; }), p.labels, p.label || name));
      else g.append(select(keys, cur, v => ui.apply(e => { e.data[name] = v; }), p.labels, p.label || name));
    }
    else if (p.type === 'number') {
      // 数の欄は、何の数かがわかるように名前を横に出す
      const l = document.createElement('label'); l.className = 'pnum'; l.textContent = p.label || name;
      l.append(numInput(one.data[name] ?? p.default ?? 0, p.min ?? -1e4, p.max ?? 1e4, 1, v => ui.apply(e => { e.data[name] = v; }, 400), p.label || name));
      g.append(l);
    }
    else if (p.type === 'text') { const i = document.createElement('input'); i.value = one.data[name] ?? p.default ?? ''; i.title = p.label || name; i.maxLength = 200; i.addEventListener('change', () => ui.apply(e => { e.data[name] = i.value; })); i.addEventListener('keydown', ev => ev.stopPropagation()); g.append(i); }
  }
});
