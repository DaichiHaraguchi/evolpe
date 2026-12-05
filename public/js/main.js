// 起動処理: 各部品をつないで、サーバーの読み込みを始める
import { $, state, onChange } from './core/state.js';
import { poll } from './core/api.js';
import { parse } from './core/router.js';
import * as overview from './screens/overview.js';
import * as presenter from './screens/present.js';
import * as slideEditor from './screens/slide-editor.js';
import * as home from './screens/home.js';
import './screens/chat.js';
import * as extensions from './screens/extensions.js';
import './screens/theme.js';
import './screens/view-slide.js'; // アシスタントに見せるために、スライドを画像にする

// URL(#/edit/… / #/slide/…)に合わせて、スライド編集・発表モードを開く・閉じる
function route() {
  if (state.deck.version === -1 || !state.deck.project) return; // 読み込み中 / プロジェクト未選択
  const r = parse();
  presenter.sync(r.mode === 'present' ? r : null);
  slideEditor.sync(r.mode === 'edit' ? r : null);
}

onChange(overview.render);
onChange(home.update);
onChange(route);
window.addEventListener('hashchange', route);

// ▶ 発表: スライド編集中ならいま見ているスライドから、全体画面なら選択中のページから
$('play').addEventListener('click', () => (slideEditor.isOpen() ? slideEditor.presentHere() : presenter.present()));

// キー操作は、いまの画面に振り分ける(スタート画面では使わない)
document.addEventListener('keydown', ev => {
  if (state.pres) presenter.handleKey(ev);
  else if (slideEditor.isOpen()) slideEditor.handleKey(ev);
  else if (state.deck.project) overview.handleKey(ev);
});

// 操作のしかた(上のバーの「？」)。ほかを押すと閉じる
$('helpBtn').addEventListener('click', () => { $('help').hidden = !$('help').hidden; });
document.addEventListener('pointerdown', ev => {
  if (!$('help').hidden && !ev.target.closest('#help, #helpBtn')) $('help').hidden = true;
});

poll();
setInterval(poll, 1000);
extensions.init(); // 拡張がオンなら読み込む(アプリの起動直後はいつもオフ)
