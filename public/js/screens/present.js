// 発表モード: スライドどうしを本物のリンク(URL の #/slide/ページ/スライド)でつなぐ
// - ページの中のスライドを順に進み、分岐するページは最後に選択肢スライド(リンク)が出る
// - 「何枚目か」はブラウザの履歴に記録するので、戻る/進むボタンでも正しく動く
import { $, state, node, outs, rootId, selectedNode } from '../core/state.js';
import { toast } from '../core/api.js';
import { slideHref, parse } from '../core/router.js';
import { slideEl, choiceEl, sequence, startVideos, stopVideos } from '../shared/slide-view.js';
import { playAnim } from '../shared/anim.js';

// ---- 開始・終了 ----
// 開始位置: 指定があればそこ、なければ選択中のページ、なければ最初のページ
export function present(fromNode, fromSlide) {
  const start = fromNode || selectedNode()?.id || rootId();
  if (!start) return toast('ページがありません');
  state.presReturn = location.hash; // 終わったら元の画面(全体 or スライド編集)に戻る
  state.fsWanted = true;
  location.hash = slideHref(start, fromSlide);
}
function exitPresent() {
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  if (parse().mode === 'present') location.hash = state.presReturn || '';
  state.presReturn = null;
}

const depthNow = () => (history.state && Number.isInteger(history.state.depth) ? history.state.depth : null);

// URL が変わったときに呼ばれる(r = 発表の位置。null なら発表モードを閉じる)
export function sync(r) {
  if (!r) {
    if (state.pres) { state.pres = null; stopVideos($('slide')); $('present').hidden = true; }
    return;
  }
  const n = node(r.node);
  const slide = r.slide || (n ? n.slides[0].id : null);
  const prev = state.pres;
  if (prev && prev.node === r.node && prev.slide === slide) return showSlide(0); // 同じ位置(中身の更新)
  // 戻る/進むなら履歴に深さが残っている。新しく進んだなら1つ深くする
  let depth = depthNow(), dir = 0;
  if (depth === null) {
    depth = prev ? prev.depth + 1 : 0;
    history.replaceState({ depth }, '');
  }
  if (prev) dir = depth >= prev.depth ? 1 : -1;
  state.pres = { node: r.node, slide, depth };
  if (!prev) openView();
  showSlide(prev ? dir : 1);
}

function openView() {
  $('present').hidden = false;
  showUi();
  // 全画面はボタン操作からしか始められない(URL を直接開いたときは全画面にしない)
  if (state.fsWanted && document.documentElement.requestFullscreen) {
    document.documentElement.requestFullscreen().catch(() => {});
  }
  state.fsWanted = false;
}

// ---- 移動(すべて URL の変更で行う) ----
const go = (n, s) => { location.hash = slideHref(n, s); };
function next() {
  if (stepForward()) return; // まだ出していない部品があれば、次の番号を出す
  const { node: id, slide } = state.pres;
  const seq = sequence(id), i = seq.indexOf(slide);
  if (i >= 0 && i < seq.length - 1) return go(id, seq[i + 1]); // ページの中の次のスライド
  const o = outs(id);
  if (o.length === 1) go(o[0].to); // 1本だけつながっていれば次のページの表紙へ
}
function back() {
  if (stepBack()) return; // 出した部品があれば、1つ前の番号に戻す
  if (state.pres.depth > 0) history.back();
}

// ---- 表示 ----
function showSlide(dir) {
  const { pres } = state;
  const n = node(pres.node);
  const s = n && n.slides.find(x => x.id === pres.slide);
  const box = $('slide');
  stopVideos(box); // 前のスライドの動画を止める
  if (pres.slide === 'choice' && n) box.replaceChildren(choiceEl(n.id, id => slideHref(id)));
  else box.replaceChildren(slideEl(s || { layout: 'title', title: '(このスライドはありません)', body: '' }, { media: 'play' }));
  // アニメーション: 進んできたら何も出ていない状態から、戻ってきたら全部出た状態から。同じ位置(中身の更新)なら今の段階のまま
  pres.maxStep = Math.max(0, ...[...box.querySelectorAll('.bd-el[data-anim-step]')].map(b => Number(b.dataset.animStep)));
  pres.step = dir < 0 ? pres.maxStep : dir === 0 ? Math.min(pres.step || 0, pres.maxStep) : 0;
  for (const b of box.querySelectorAll('.bd-el[data-anim-step]')) if (Number(b.dataset.animStep) > pres.step) b.style.visibility = 'hidden';
  startVideos(box);
  // 最後(次のページがない)なら「おわり」
  const seq = n ? sequence(n.id) : [];
  if (n && seq.indexOf(pres.slide) === seq.length - 1 && outs(n.id).length === 0) {
    const end = document.createElement('span'); end.className = 'end'; end.textContent = 'おわり';
    box.append(end);
  }
  $('pback').disabled = pres.depth === 0;
  $('pinfo').textContent = `${pres.depth + 1} 枚目`;
  if (dir) box.animate(
    [{ opacity: 0, transform: `translateX(${dir * 3}%)` }, { opacity: 1, transform: 'none' }],
    { duration: 280, easing: 'ease-out' });
}

// ---- アニメーション(部品を番号の順に出す。途中の段階は URL に入れない) ----
const stepBoxes = k => [...$('slide').querySelectorAll(`.bd-el[data-anim-step="${k}"]`)];
function stepForward() {
  const p = state.pres;
  if (!p || !(p.step < p.maxStep)) return false;
  p.step++;
  for (const b of stepBoxes(p.step)) {
    playAnim(b, b.dataset.anim, b.dataset.animDir);
    for (const v of b.querySelectorAll('video.bd-video')) if (v._bd?.auto) v.play().catch(() => {}); // 自動で再生する動画は、出たときに
  }
  return true;
}
function stepBack() {
  const p = state.pres;
  if (!p || !(p.step > 0)) return false;
  for (const b of stepBoxes(p.step)) {
    b.getAnimations().forEach(a => a.cancel());
    b.style.visibility = 'hidden';
    for (const v of b.querySelectorAll('video')) v.pause();
  }
  p.step--;
  return true;
}

// 下の操作バー: マウスを動かすと2秒だけ表示
let uiTimer;
function showUi() {
  $('present').classList.add('ui');
  clearTimeout(uiTimer); uiTimer = setTimeout(() => $('present').classList.remove('ui'), 2000);
}

$('slide').addEventListener('click', ev => { if (!ev.target.closest('a, video')) next(); }); // リンク・動画以外をクリックしたら次へ
$('pback').addEventListener('click', back);
$('pexit').addEventListener('click', exitPresent);
$('present').addEventListener('pointermove', showUi);
document.addEventListener('fullscreenchange', () => {
  if (!document.fullscreenElement && state.pres) exitPresent(); // Esc で全画面を抜けたら発表も終了
});

// ---- キーボード(発表中のとき) ----
export function handleKey(ev) {
  const k = ev.key;
  if (['ArrowRight', 'ArrowDown', ' ', 'Enter', 'PageDown'].includes(k)) next();
  else if (['ArrowLeft', 'ArrowUp', 'Backspace', 'PageUp'].includes(k)) back();
  else if (k === 'Escape') exitPresent();
  else if (/^[1-9]$/.test(k) && state.pres.slide === 'choice') { const e = outs(state.pres.node)[+k - 1]; if (e) go(e.to); }
  else return;
  ev.preventDefault();
}
