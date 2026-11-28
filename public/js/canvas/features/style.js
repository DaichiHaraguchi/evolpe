// 機能: 塗りと線(色・線の太さ)の設定欄
import { addSection } from '../core.js';
import { getPart } from '../../shared/slide-view.js';
import { colorButton, numInput } from '../widgets.js';

addSection(10, (list, one, ui) => {
  let g = ui.group('塗り');
  g.append(colorButton(list[0].fill, v => ui.apply(e => { e.fill = v; })));
  g = ui.group('線');
  g.append(colorButton(list[0].stroke, v => ui.apply(e => { e.stroke = v; })));
  g.append(numInput(list[0].sw ?? getPart(list[0].part)?.style?.sw ?? 0.2, 0, 5, 0.05, v => ui.apply(e => { e.sw = v; }, 400), '線の太さ'));
});
