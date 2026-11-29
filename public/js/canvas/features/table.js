// 機能: 表(data-bd="table")。置く・行と列の追加/削除・見出し・罫線・列の揃え
// - セルの文字は、ダブルクリックで編集する(Tab / ⇧Tab で次・前のセルへ。canvas/text.js)
// - 行・列の操作は、選んでいるセル(最後に押したセル)を基準にする
// - セルを結合(colspan / rowspan)している表は、行・列の操作をしない(形が崩れるため。チャットで直せる)
import { canvas, S, addSection, newId, r2, addEls, pt, cellOf, elDom, render, commit } from '../core.js';
import { finishEdit } from '../text.js';
import { tbtn, button, select, colorButton } from '../widgets.js';
import { TABLE_BORDERS } from '../../shared/bd-format.mjs';

const empty = () => ({ content: [] });

// 表を置く(at = スライドに対する % の中心。なければ真ん中)。3行 × 3列、1行目が見出し
export function addTable(at) {
  if (!S.ctx) return;
  const c = at || { x: 50, y: 50 }, w = 60, h = 30;
  const head = ['項目', '列 1', '列 2'].map(t => ({ content: [{ text: t }] }));
  const el = { kind: 'table', id: newId(), x: r2(c.x - w / 2), y: r2(c.y - h / 2), w, h, rot: 0,
    fill: 'none', stroke: 'var(--line)', sw: 0.1, vars: {}, data: {}, content: [],
    headRow: true, headCol: false, border: 'all', size: 16,
    rows: [head, [empty(), empty(), empty()], [empty(), empty(), empty()]] };
  addEls([el]);
}

const hasSpan = el => el.rows.some(row => row.some(c => c.colspan > 1 || c.rowspan > 1));
// 変えて保存する(文字の編集中なら先に確定する)
function change(el, fn) {
  finishEdit();
  fn(el);
  render(); commit();
}
const setCell = (el, r, c) => { S.cell = { id: el.id, r, c }; };

// ---- 行・列 ----
function addRow(el, d) {
  const { r, c } = cellOf(el.id), cols = Math.max(...el.rows.map(x => x.length));
  if (el.rows.length >= 50) return;
  change(el, e => {
    const at = r + (d > 0 ? 1 : 0);
    e.rows.splice(at, 0, Array.from({ length: cols }, empty));
    e.h = r2(Math.min(100, e.h * (e.rows.length) / (e.rows.length - 1))); // 行の高さを保つように、表を伸ばす
    setCell(e, at, c);
  });
}
function removeRow(el) {
  if (el.rows.length <= 1) return;
  const { r, c } = cellOf(el.id);
  change(el, e => {
    e.h = r2(e.h * (e.rows.length - 1) / e.rows.length);
    e.rows.splice(r, 1);
    setCell(e, Math.min(r, e.rows.length - 1), c);
  });
}
function addCol(el, d) {
  const { r, c } = cellOf(el.id);
  if (Math.max(...el.rows.map(x => x.length)) >= 20) return;
  change(el, e => {
    const at = c + (d > 0 ? 1 : 0);
    for (const row of e.rows) row.splice(Math.min(at, row.length), 0, { ...empty(), ...(row[c]?.align ? { align: row[c].align } : {}) });
    setCell(e, r, at);
  });
}
function removeCol(el) {
  const { r, c } = cellOf(el.id);
  if (el.rows.every(row => row.length <= 1)) return;
  change(el, e => {
    for (const row of e.rows) if (row.length > 1 && c < row.length) row.splice(c, 1);
    setCell(e, r, Math.max(0, c - 1));
  });
}
// 列の揃え: 選んでいるセルの列ぜんぶ
function colAlign(el, v) {
  const { c } = cellOf(el.id);
  change(el, e => { for (const row of e.rows) if (row[c]) row[c].align = v; });
}

addSection(25, (list, one, ui) => {
  if (!one || one.kind !== 'table') return;
  markCell(one);
  const span = hasSpan(one), off = span ? '結合したセルがある表は、行・列をチャットで直してください' : null;
  const g = ui.group('表');
  const toggle = (label, key, tip) => {
    const b = tbtn(label, () => change(one, e => { e[key] = !e[key]; }), tip);
    if (one[key]) b.classList.add('on');
    return b;
  };
  g.append(toggle('見出し行', 'headRow', '1行目を見出しにする'), toggle('見出し列', 'headCol', '1列目を見出しにする'));
  g.append(select(TABLE_BORDERS, one.border || 'all', v => change(one, e => { e.border = v; }),
    { all: '罫線: 全部', rows: '罫線: 横線だけ', booktabs: '罫線: 論文風', none: '罫線: なし' }, '罫線の引き方'));
  g.append(colorButton(one.headFill || 'var(--c-gray-soft)', v => change(one, e => { e.headFill = v; }), false, '見出しの背景色'));
  const { c } = cellOf(one.id);
  const cur = one.rows.find(row => row[c])?.[c]?.align || one.align || 'left';
  g.append(select(['left', 'center', 'right'], cur, v => colAlign(one, v), { left: '列: 左揃え', center: '列: 中央揃え', right: '列: 右揃え' }, '選んでいるセルの列の揃え'));
  const g2 = ui.group('');
  for (const [label, fn, tip] of [['行を上に', () => addRow(one, -1), '選んでいるセルの上に行を足す'], ['行を下に', () => addRow(one, 1), '選んでいるセルの下に行を足す'],
    ['行を削除', () => removeRow(one), '選んでいるセルの行を消す'], ['列を左に', () => addCol(one, -1), '選んでいるセルの左に列を足す'],
    ['列を右に', () => addCol(one, 1), '選んでいるセルの右に列を足す'], ['列を削除', () => removeCol(one), '選んでいるセルの列を消す']]) {
    const b = button(label, fn, off || tip);
    b.disabled = span;
    g2.append(b);
  }
});

// 選んでいるセルに印を付ける(行・列の操作の基準がわかるように)
function markCell(el) {
  for (const d of canvas.querySelectorAll('.cur-cell')) d.classList.remove('cur-cell');
  const { r, c } = cellOf(el.id);
  elDom(el.id)?.querySelector(`[data-cell="${r}-${c}"]`)?.classList.add('cur-cell');
}

// 部品タブからのドラッグで置く(insert.js と同じ形。ref = '#table')
canvas.addEventListener('drop', ev => {
  if ((ev.dataTransfer.files || []).length) return;
  if (ev.dataTransfer.getData('application/x-bd-part') !== '#table' || !S.ctx) return;
  ev.preventDefault();
  addTable(pt(ev));
});
