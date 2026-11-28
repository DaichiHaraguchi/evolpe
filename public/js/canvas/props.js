// キャンバスの設定欄(スライドの上に出る帯): 選んでいる部品の色・文字・設定項目などを並べる
// 欄の中身は各機能が addSection / addAction(canvas/core.js)で登録する。ここは並べるだけ
import { $ } from '../core/state.js';
import { S, selected, render, commit, sections, actions } from './core.js';

const props = $('sprops');

// 欄に渡す道具
//   ui.apply(fn, delay) … 選んでいる部品すべてに fn(e) をして、描き直して保存する
//   ui.group(label)     … 欄のまとまり(見出し付き)を作って返す。中に入力やボタンを append する
export function drawProps() {
  props.replaceChildren();
  const list = selected();
  props.hidden = !S.ctx || !list.length;
  if (props.hidden) return;
  const one = list.length === 1 ? list[0] : null;
  const ui = {
    apply(fn, delay = 0) { for (const e of selected()) fn(e); render(); commit(delay); },
    group(label) {
      const g = document.createElement('div'); g.className = 'pgroup';
      if (label) { const l = document.createElement('span'); l.className = 'plabel'; l.textContent = label; g.append(l); }
      props.append(g); return g;
    },
  };
  for (const s of sections) s.fn(list, one, ui);
  // 一番下: グループ化・複製・削除など
  const g = ui.group('');
  for (const a of actions) { const b = a.fn(list); if (b) g.append(b); }
}
