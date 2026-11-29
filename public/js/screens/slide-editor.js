// スライド編集画面: 全体画面でページをダブルクリックすると入る、普通のプレゼンアプリのような画面
// 左にスライドの一覧、中央に選んだスライド(部品の編集は canvas/)、右にチャットと部品
import { $, node, state, changed } from '../core/state.js';
import { api, toast } from '../core/api.js';
import { editHref } from '../core/router.js';
import { slideEl, choiceEl, sequence } from '../shared/slide-view.js';
import { present } from './present.js';
import * as cv from '../canvas/index.js';

let cur = null;         // 編集中の位置 { node, slide }
let focusAfter = false; // 描き直したあとに、タイトルの入力を始める(スライドを追加したとき)
// スライド一覧の選択: picked = 選んでいるスライド(⇧ / ⌘ + クリックで複数)、anchor = ⇧ の範囲の起点
// listFocus = 最後に押したのがスライド一覧か(そのときだけ Backspace / Delete でスライドを消す。スライドの上なら部品を消す)
let picked = new Set(), anchor = null, listFocus = false;

export const isOpen = () => !!cur;

// URL が変わったとき・構成が変わったときに呼ばれる(r = 編集の位置。null なら閉じる)
export function sync(r) {
  if (!r) { if (cur) close(); return; }
  const n = node(r.node);
  if (!n) { if (cur) close(); location.replace('#'); return; } // ページが消えた(戻るなどで)
  const seq = sequence(n.id);
  const slide = r.slide && seq.includes(r.slide) ? r.slide : n.slides[0].id;
  const moved = !cur || cur.node !== n.id || cur.slide !== slide;
  if (moved) cv.finishEdit();
  if (moved && !picked.has(slide)) { picked = new Set([slide]); anchor = slide; } // 一覧のクリック以外で移ったら、選択はそのスライドだけ
  if (!cur) { $('sedit').hidden = false; document.body.classList.add('in-slide'); }
  cur = { node: n.id, slide };
  draw(moved);
}
function close() {
  cv.hide();
  cur = null;
  picked = new Set(); anchor = null; setListFocus(false);
  $('sedit').hidden = true;
  document.body.classList.remove('in-slide');
}

// スライドの切り替えは履歴に積まない(ブラウザの戻る = 全体画面へ)
const go = slide => location.replace(editHref(cur.node, slide));
const overview = () => { cv.finishEdit(); location.hash = ''; };

// ---- 描画 ----
function draw(moved) {
  const n = node(cur.node);
  $('sName').textContent = n.title || '(無題)';
  drawList(n);
  if (cur.slide === 'choice') {
    cv.hide();
    $('sCanvas').replaceChildren(choiceEl(n.id));
    $('sNote').textContent = '選択肢スライドは、全体画面の矢印(分岐)から自動で作られます';
  } else {
    const s = n.slides.find(x => x.id === cur.slide);
    cv.show(n.id, s);
    $('sNote').textContent = s === n.slides[0]
      ? '表紙のタイトルは、全体画面のページ名にもなります ・ ダブルクリックで文字を編集'
      : 'ダブルクリックで文字を編集 ・ 右の「部品」から図形を置けます';
    if (focusAfter) { focusAfter = false; cv.editFirstText(); }
  }
  $('sDel').disabled = !removable(n).length;
}

// 一覧と削除ボタンだけ描き直す(選択が変わったとき。スライドの上は描き直さない)
function refreshList() { const n = node(cur.node); drawList(n); $('sDel').disabled = !removable(n).length; }

// 消せるスライド: 選んでいるもののうち、表紙(ページ名にもなる)と選択肢スライド(自動で作られる)以外
const removable = n => n.slides.slice(1).map(s => s.id).filter(id => picked.has(id));

// スライド一覧が選ばれていることを、枠の色で見せる
function setListFocus(on) {
  listFocus = on;
  $('sList').classList.toggle('focused', on);
}
// どこを押したかで、キーの向き先を決める(一覧の中 → スライド、それ以外 → 部品や文字)
document.addEventListener('pointerdown', ev => {
  if (!cur) return;
  const inList = $('sList').contains(ev.target);
  if (inList) return setListFocus(true);
  setListFocus(false);
  // スライドの上を押したら、一覧の複数選択は外す(見ているスライドだけにする)
  if ($('sStage').contains(ev.target) && picked.size > 1) { picked = new Set([cur.slide]); anchor = cur.slide; refreshList(); }
}, true);

// 一覧のクリック: そのスライドを開く。⌘ + クリックで足す/外す、⇧ + クリックで範囲
function clickItem(ev, id) {
  const seq = sequence(cur.node);
  if (ev.shiftKey && anchor && seq.includes(anchor)) {
    const [a, b] = [seq.indexOf(anchor), seq.indexOf(id)].sort((x, y) => x - y);
    picked = new Set(seq.slice(a, b + 1));
  } else if (ev.metaKey || ev.ctrlKey) {
    if (picked.has(id) && picked.size > 1) { // 外す。見ているスライドを外したら、残りの1つを開く
      picked.delete(id);
      anchor = id;
      if (id === cur.slide) return go([...picked].sort((x, y) => seq.indexOf(x) - seq.indexOf(y))[0]);
      return refreshList();
    }
    picked.add(id); anchor = id;
  } else { picked = new Set([id]); anchor = id; }
  if (id !== cur.slide) go(id); else refreshList();
}

function drawList(n) {
  if (dragging) return; // 並べ替えのドラッグ中は描き直さない(ドラッグが途切れるため)
  const list = $('sList'); list.replaceChildren();
  sequence(n.id).forEach((id, i) => {
    const item = document.createElement('div');
    item.className = 'sitem' + (id === cur.slide ? ' cur' : '') + (picked.has(id) && picked.size > 1 ? ' picked' : '');
    const num = document.createElement('span'); num.className = 'num'; num.textContent = id === 'choice' ? '' : i + 1;
    const thumb = document.createElement('div'); thumb.className = 'sthumb';
    thumb.append(id === 'choice' ? choiceEl(n.id) : slideEl(n.slides.find(s => s.id === id)));
    const box = document.createElement('div'); box.className = 'sbox';
    box.append(thumb);
    if (id === 'choice') { const c = document.createElement('span'); c.className = 'scap'; c.textContent = '選択肢(自動)'; box.append(c); }
    item.append(num, box);
    item.dataset.slide = id;
    item.addEventListener('click', ev => clickItem(ev, id));
    // 表紙(1枚目)と選択肢スライド以外は、ドラッグで並べ替えられる
    if (i > 0 && id !== 'choice') {
      item.draggable = true;
      item.addEventListener('dragstart', ev => {
        dragging = id;
        ev.dataTransfer.effectAllowed = 'move';
        ev.dataTransfer.setData('text/plain', id);
        requestAnimationFrame(() => item.classList.add('dragging'));
      });
      item.addEventListener('dragend', endDrag);
    }
    list.append(item);
    if (id === cur.slide) requestAnimationFrame(() => item.scrollIntoView({ block: 'nearest' }));
  });
}

// ---- スライドの並べ替え(ドラッグ) ----
let dragging = null, dropAt = null; // dropAt = 入れる位置(slides の何番目の前か。1〜枚数)
function endDrag() {
  dragging = null; dropAt = null;
  for (const el of $('sList').querySelectorAll('.sitem')) el.classList.remove('dragging', 'drop-before', 'drop-after');
}
// マウスの位置から、入れる位置を決めて線を出す
$('sList').addEventListener('dragover', ev => {
  if (!dragging) return;
  ev.preventDefault();
  const n = node(cur.node), items = [...$('sList').querySelectorAll('.sitem')].filter(el => el.dataset.slide !== 'choice');
  let at = n.slides.length; // 一番下(選択肢スライドの前)
  for (let k = 1; k < items.length; k++) { // 表紙の前には入れない
    const r = items[k].getBoundingClientRect();
    if (ev.clientY < r.top + r.height / 2) { at = k; break; }
  }
  dropAt = at;
  items.forEach((el, k) => {
    el.classList.toggle('drop-before', k === at);
    el.classList.toggle('drop-after', at === n.slides.length && k === items.length - 1);
  });
});
$('sList').addEventListener('drop', ev => {
  ev.preventDefault();
  const id = dragging, at = dropAt;
  endDrag();
  if (!id || at === null) return;
  const from = node(cur.node).slides.findIndex(s => s.id === id);
  const to = at > from ? at - 1 : at; // 抜いたあとの位置に直す
  if (to !== from) api('moveSlide', { node: cur.node, slide: id, to });
});

// キーボード: 選んでいるスライドを1つ上 / 下へ
function moveCurrent(d) {
  const n = node(cur.node), i = n.slides.findIndex(s => s.id === cur.slide);
  if (i <= 0) return; // 表紙と選択肢スライドは動かせない
  const to = i + d;
  if (to >= 1 && to < n.slides.length) api('moveSlide', { node: n.id, slide: cur.slide, to });
}

// ---- スライドの追加・削除・移動 ----
async function addSlide() {
  cv.finishEdit();
  const n = node(cur.node);
  const before = new Set(n.slides.map(s => s.id));
  const after = cur.slide === 'choice' ? n.slides[n.slides.length - 1].id : cur.slide;
  const d = await api('addSlide', { node: n.id, after });
  const s = d && d.nodes.find(x => x.id === n.id)?.slides.find(x => !before.has(x.id));
  if (s) { focusAfter = true; go(s.id); }
}
// 選んでいるスライドを消す(表紙と選択肢スライドは消さない)。⌘Z 1回でまとめて戻る
// 消したあとは、消した中で一番前のスライドの1つ前を開く
async function removeSlide() {
  const n = node(cur.node), seq = sequence(n.id), ids = removable(n);
  if (!ids.length) return;
  cv.finishEdit();
  const first = Math.min(...ids.map(id => seq.indexOf(id)));
  const d = ids.length === 1 ? await api('removeSlide', { node: n.id, slide: ids[0] }) : await api('removeSlides', { node: n.id, slides: ids });
  if (!d) return;
  picked = new Set([seq[first - 1]]); anchor = seq[first - 1];
  go(seq[first - 1]);
}
// ---- スライドのコピー・切り取り・貼り付け・複製(スライドの一覧を押したあとの ⌘C / ⌘X / ⌘V / ⌘D) ----
// 別のページ・別のプロジェクトにも貼れる。⌘Z 1回でまとめて戻る
// ⌘C・⌘X ではパソコンのクリップボードにも印を書く(前にコピーした画像などを上書きする)。⌘V は印のときだけ貼る
const SLIDE_MARK = 'EVOLPE のスライド(' + Math.random().toString(36).slice(2) + ')';
let slideClip = null, justCopiedSlides = false; // slideClip = { from: プロジェクト, htmls, defs: 画像・動画の部品 }
function copySlides() {
  const n = node(cur.node), seq = sequence(n.id);
  const ids = [...picked].filter(id => id !== 'choice').sort((a, b) => seq.indexOf(a) - seq.indexOf(b));
  if (!ids.length) return false;
  const htmls = ids.map(id => n.slides.find(s => s.id === id)?.html).filter(h => h !== undefined);
  const refs = new Set(htmls.flatMap(h => [...h.matchAll(/data-part="([^"]+)"/g)].map(m => m[1])));
  const defs = [...refs].map(r => state.deck.parts?.[r]).filter(d => d && d.scope === 'project');
  slideClip = { from: state.deck.project?.path || null, htmls, defs };
  state.lastCopy = 'slides';
  justCopiedSlides = true; setTimeout(() => { justCopiedSlides = false; }, 0); // このキーで起きる copy / cut だけに印を書く
  // ブラウザによっては、何も選んでいないと copy が起きないので、クリップボードにも直接書く
  try { navigator.clipboard?.writeText(SLIDE_MARK).catch(() => {}); } catch {}
  return true;
}
// ⌘V: paste が来ればそこで判断する。来ないブラウザ(何も選んでいないと paste が起きない)では、少し待って覚えたものを貼る
let pendingSlidePaste = null;
function wantSlidePaste() {
  if (!slideClip) return;
  clearTimeout(pendingSlidePaste);
  pendingSlidePaste = setTimeout(() => { pendingSlidePaste = null; pasteSlides(slideClip); }, 150);
}
for (const type of ['copy', 'cut']) {
  document.addEventListener(type, ev => {
    if (!justCopiedSlides || !slideClip || !ev.clipboardData) return;
    justCopiedSlides = false;
    ev.preventDefault();
    ev.clipboardData.setData('text/plain', SLIDE_MARK);
  });
}
document.addEventListener('paste', ev => {
  if (pendingSlidePaste) { clearTimeout(pendingSlidePaste); pendingSlidePaste = null; } // paste が来たので、ここで判断する
  if (!cur || !slideClip || ev.defaultPrevented) return;
  if (ev.target.closest?.('input, textarea, [contenteditable="true"]')) return;
  const text = ev.clipboardData?.getData('text/plain');
  if (text && text !== SLIDE_MARK) return; // あとで別のものをコピーしていたら貼らない
  if (!text && state.lastCopy !== 'slides') return; // 中身が分からないときは、最後にコピーしたのがスライドのときだけ
  ev.preventDefault();
  pasteSlides(slideClip);
});
// 今のスライドの後ろに貼る(選択肢スライドを開いていたら最後に)。貼ったスライドを選ぶ
async function pasteSlides(clip) {
  cv.finishEdit();
  const n = node(cur.node);
  // 別のプロジェクトからなら、このプロジェクトにない画像・動画を写す
  const missing = clip.defs.filter(d => !state.deck.parts?.[`${d.id}@${d.version}`]);
  if (missing.length && clip.from && clip.from !== state.deck.project?.path) {
    try {
      const r = await fetch('/parts/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from: clip.from, defs: missing }) });
      const d = await r.json();
      if (!r.ok) return toast(d.error || '画像・動画を写せませんでした');
      state.deck = d.deck; changed();
    } catch { return toast('サーバーに接続できません'); }
  }
  const after = cur.slide === 'choice' ? n.slides[n.slides.length - 1].id : cur.slide;
  const before = new Set(n.slides.map(s => s.id));
  const d = await api('addSlides', { node: n.id, after, htmls: clip.htmls });
  const added = d?.nodes.find(x => x.id === n.id)?.slides.filter(s => !before.has(s.id)).map(s => s.id) || [];
  if (!added.length) return;
  picked = new Set(added); anchor = added[0];
  go(added[added.length - 1]);
  toast(`スライドを ${added.length} 枚貼り付けました(⌘Z で戻せます)`);
}
function duplicateSlides() {
  if (!copySlides()) return;
  justCopiedSlides = false;
  pasteSlides(slideClip);
}

function step(d) {
  const seq = sequence(cur.node), i = seq.indexOf(cur.slide);
  const to = seq[Math.max(0, Math.min(seq.length - 1, i + d))];
  if (to !== cur.slide) go(to);
}

// ---- 拡大・縮小(100% = 画面にぴったり収まる大きさ) ----
const stage = $('sStage');
let zoom = 1;
function setZoom(z, cx, cy) {
  z = Math.min(4, Math.max(0.25, z));
  const r = stage.getBoundingClientRect();
  // マウスの位置(なければ中央)が、拡大・縮小しても同じ場所に見えるように
  const mx = (cx ?? r.left + r.width / 2) - r.left, my = (cy ?? r.top + r.height / 2) - r.top;
  const px = stage.scrollLeft + mx, py = stage.scrollTop + my, f = z / zoom;
  zoom = z;
  $('sCanvas').style.setProperty('--z', z);
  $('sZoomPct').textContent = Math.round(z * 100) + '%';
  stage.scrollLeft = px * f - mx; stage.scrollTop = py * f - my;
}
const zoomBy = f => setZoom(zoom * f);
stage.addEventListener('wheel', ev => {
  if (!ev.ctrlKey && !ev.metaKey) return; // ふつうのスクロールはそのまま
  ev.preventDefault();
  setZoom(zoom * Math.exp(-ev.deltaY * 0.01), ev.clientX, ev.clientY);
}, { passive: false });
$('sZoomIn').addEventListener('click', () => zoomBy(1.25));
$('sZoomOut').addEventListener('click', () => zoomBy(1 / 1.25));
$('sZoomPct').addEventListener('click', () => setZoom(1));
$('sZoomFit').addEventListener('click', () => setZoom(1));
setZoom(1);

$('sBack').addEventListener('click', overview);
$('sAdd').addEventListener('click', addSlide);
$('sDel').addEventListener('click', removeSlide);
$('sAnim').addEventListener('click', async () => {
  if (cur.slide === 'choice' || !(await cv.previewSlide())) toast('このスライドにはアニメーションがありません');
});

// ---- キーボード(スライド編集画面で、文字を入力していないとき) ----
export function handleKey(ev) {
  const typing = cv.isEditingText() || ev.target.closest?.('input, textarea, select, [contenteditable="true"]');
  // スライド一覧を押したあとは、Backspace / Delete でスライドを消す(部品の操作には渡さない)
  if (listFocus && !typing) {
    if ((ev.key === 'Backspace' || ev.key === 'Delete') && !ev.metaKey && !ev.ctrlKey && !ev.altKey) { ev.preventDefault(); removeSlide(); return; }
    // スライドのコピー・切り取り・複製(⌘C・⌘X はキーを止めない: ブラウザの copy / cut でクリップボードを書き換えるため。⌘V は paste で受ける)
    const k = ev.key.toLowerCase();
    if ((ev.metaKey || ev.ctrlKey) && !ev.altKey) {
      if (k === 'c') { copySlides(); return; }
      if (k === 'x') { if (copySlides()) removeSlide(); return; }
      if (k === 'v') { if (state.lastCopy === 'slides') wantSlidePaste(); return; }
      if (k === 'd') { ev.preventDefault(); duplicateSlides(); return; }
    }
  } else if (cur.slide !== 'choice' && cv.handleKey(ev)) { ev.preventDefault(); return; } // 部品の操作
  const mod = ev.metaKey || ev.ctrlKey, key = ev.key.toLowerCase();
  if (mod && key === 'v' && !typing && state.lastCopy === 'slides') { wantSlidePaste(); return; } // 最後にコピーしたのがスライド(キーは止めない)
  if (mod) {
    if (key === '=' || key === '+' || key === ';') zoomBy(1.25); // ⌘+ (キーボードによって記号が違う)
    else if (key === '-') zoomBy(1 / 1.25);
    else if (key === '0') setZoom(1);
    else if (ev.key === 'ArrowUp') moveCurrent(-1);   // ⌘↑: スライドを上へ
    else if (ev.key === 'ArrowDown') moveCurrent(1);  // ⌘↓: スライドを下へ
    else if (key === 'z') ev.shiftKey ? api('redo') : api('undo');
    else if (key === 'y') api('redo');
    else return;
  } else if (ev.key === 'Escape') overview();
  else if (['ArrowUp', 'ArrowLeft', 'PageUp'].includes(ev.key)) step(-1);
  else if (['ArrowDown', 'ArrowRight', 'PageDown'].includes(ev.key)) step(1);
  else if (ev.key === 'Enter' && cur.slide !== 'choice') cv.editFirstText();
  else return;
  ev.preventDefault();
}

// 発表ボタン: スライド編集中なら、いま見ているスライドから
export const presentHere = () => present(cur.node, cur.slide === 'choice' ? null : cur.slide);
