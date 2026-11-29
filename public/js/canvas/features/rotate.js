// 機能: 回転の設定欄(角度を打ち込む)。つまみで回すのは canvas/pointer.js
import { addSection } from '../core.js';
import { numInput } from '../widgets.js';

addSection(40, (list, one, ui) => {
  if (!one) return;
  const g = ui.group('回転');
  g.append(numInput(one.rot || 0, -360, 360, 1, v => ui.apply(e => { e.rot = ((v % 360) + 360) % 360; }, 400), '回転(°)'));
});
