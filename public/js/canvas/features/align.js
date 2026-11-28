// 機能: 整列(左・左右中央・右・上・上下中央・下)と、等間隔に並べる(横・縦)
// - グループ(data-group)は1つのかたまりとして動かす(中に入って編集しているグループは1つずつ)
// - 基準: 2つ以上のかたまりを選んでいれば、それらをまとめた外枠。1つだけならスライド
// - 回転している部品は、回転前の箱で揃える
import { S, addSection, selected, bbox, r2, render, commit } from '../core.js';
import { button } from '../widgets.js';

// 選んでいる部品を、かたまり(グループ or 1つの部品)に分ける
function units() {
  const map = new Map();
  for (const e of selected()) {
    const key = e.group && e.group !== S.entered ? 'g:' + e.group : 'e:' + e.id;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(e);
  }
  return [...map.values()].map(els => ({ els, box: bbox(els) }));
}
const shift = (u, dx, dy) => { for (const e of u.els) { e.x = r2(e.x + dx); e.y = r2(e.y + dy); } };
const done = () => { render(); commit(); };

// how: left / hcenter / right / top / vcenter / bottom
function align(how) {
  const us = units();
  if (!us.length) return;
  const ref = us.length >= 2 ? bbox(us.flatMap(u => u.els)) : { x: 0, y: 0, w: 100, h: 100 };
  for (const u of us) {
    const b = u.box;
    if (how === 'left') shift(u, ref.x - b.x, 0);
    else if (how === 'hcenter') shift(u, ref.x + ref.w / 2 - (b.x + b.w / 2), 0);
    else if (how === 'right') shift(u, ref.x + ref.w - (b.x + b.w), 0);
    else if (how === 'top') shift(u, 0, ref.y - b.y);
    else if (how === 'vcenter') shift(u, 0, ref.y + ref.h / 2 - (b.y + b.h / 2));
    else if (how === 'bottom') shift(u, 0, ref.y + ref.h - (b.y + b.h));
  }
  done();
}

// 等間隔: 両端のかたまりは動かさず、間のすき間を同じにする(3つ以上)
function distribute(axis) {
  const us = units();
  if (us.length < 3) return;
  const [p, s] = axis === 'x' ? ['x', 'w'] : ['y', 'h'];
  us.sort((a, b) => (a.box[p] + a.box[s] / 2) - (b.box[p] + b.box[s] / 2));
  const first = us[0].box, last = us[us.length - 1].box;
  const span = last[p] + last[s] - first[p];
  const gap = (span - us.reduce((t, u) => t + u.box[s], 0)) / (us.length - 1);
  let at = first[p] + first[s] + gap;
  for (const u of us.slice(1, -1)) {
    const d = at - u.box[p];
    axis === 'x' ? shift(u, d, 0) : shift(u, 0, d);
    at += u.box[s] + gap;
  }
  done();
}

addSection(45, (list, one, ui) => {
  if (!list.length) return;
  const n = units().length;
  const g = ui.group(n >= 2 ? '整列' : '整列(スライドに)');
  for (const [how, label, tip] of [['left', '⇤ 左', '左に揃える'], ['hcenter', '↔ 中央', '左右の中央に揃える'], ['right', '右 ⇥', '右に揃える'],
    ['top', '⤒ 上', '上に揃える'], ['vcenter', '↕ 中央', '上下の中央に揃える'], ['bottom', '⤓ 下', '下に揃える']]) {
    g.append(button(label, () => align(how), tip));
  }
  if (n >= 3) {
    g.append(button('横に等間隔', () => distribute('x'), '左右のすき間を同じにする(両端は動かさない)'));
    g.append(button('縦に等間隔', () => distribute('y'), '上下のすき間を同じにする(両端は動かさない)'));
  }
});
