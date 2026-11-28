// 機能: 部品のアニメーション(出し方・方向・番号・プレビュー)の設定欄と、番号の印
// 出し方の一覧は shared/anim.js(拡張で足せる)。発表モードでの出し方は screens/present.js
import { S, addSection, onRender, elDom, byId, render, commit } from '../core.js';
import { select, numInput, button } from '../widgets.js';
import { ANIMS, DIR_LABELS, playAnim } from '../../shared/anim.js';
import { animSteps, ANIM_MAX_STEP } from '../../shared/bd-format.mjs';
import { finishEdit } from '../text.js';

const maxStep = () => Math.max(0, ...animSteps(S.els).values());

addSection(55, (list, one, ui) => {
  if (!list.length) return;
  const g = ui.group('アニメーション');
  const first = list[0], cur = list.every(e => e.anim === first.anim) ? first.anim || '' : '';
  const names = ['', ...ANIMS.keys()], labels = { '': 'なし', ...Object.fromEntries([...ANIMS].map(([k, a]) => [k, a.label])) };
  if (cur && !ANIMS.has(cur)) { names.push(cur); labels[cur] = cur; } // 知らない名前(拡張で足したものなど)
  g.append(select(names, cur, v => setAnim(list, v), labels, '出し方(発表中に押すと出てくる)'));
  if (!cur) return;
  if (ANIMS.get(cur)?.dirs) {
    g.append(select(Object.keys(DIR_LABELS), first.animDir || 'left', v => ui.apply(e => { e.animDir = v; }), DIR_LABELS, '方向'));
  }
  // 番号: 同じ番号の部品は同時に出る
  const steps = animSteps(S.els), n = steps.get(first.id) || 1;
  const l = document.createElement('label'); l.className = 'pnum'; l.textContent = '順番';
  l.append(numInput(n, 1, ANIM_MAX_STEP, 1, v => ui.apply(e => { if (e.anim) e.animStep = v; }), '何番目に出すか(同じ番号は同時に出る)'));
  g.append(l, button('▶ 試す', () => preview(list), '選んでいる部品の出し方を、この画面で見る'));
});

// 出し方を付ける・外す。新しく付けた部品は、今ある番号の次(まとめて選んでいれば同時)
function setAnim(list, v) {
  finishEdit();
  const next = maxStep() + 1;
  for (const e of list) {
    if (!v) { delete e.anim; delete e.animDir; delete e.animStep; continue; }
    if (!e.anim) e.animStep = Math.min(ANIM_MAX_STEP, next);
    e.anim = v;
    if (ANIMS.get(v)?.dirs && !e.animDir) e.animDir = 'left';
  }
  render(); commit();
}

// スライド全体を通して確かめる: アニメーションの付いた部品をいったん隠し、番号の順に出す
// 途中でスライドを移ったり、もう一度押したりしたら、やめて全部出す
let run = 0;
export async function previewSlide() {
  if (!S.ctx) return;
  finishEdit();
  const id = ++run, ctx = S.ctx;
  const steps = animSteps(S.els), boxes = [...steps].map(([eid, n]) => ({ n, el: byId(eid), box: elDom(eid) })).filter(x => x.box);
  if (!boxes.length) return false;
  const showAll = () => boxes.forEach(x => { x.box.style.visibility = ''; });
  boxes.forEach(x => { x.box.style.visibility = 'hidden'; });
  const wait = ms => new Promise(r => setTimeout(r, ms));
  await wait(400);
  for (const n of [...new Set(boxes.map(x => x.n))].sort((a, b) => a - b)) {
    if (run !== id || S.ctx !== ctx) { showAll(); return true; }
    for (const x of boxes) if (x.n === n) playAnim(x.box, x.el.anim, x.el.animDir);
    await wait(900);
  }
  showAll();
  return true;
}

function preview(list) {
  for (const e of list) { const b = elDom(e.id); if (b && e.anim) playAnim(b, e.anim, e.animDir); }
}

// アニメーションの付いた部品に、番号の印(編集画面だけ)
onRender(() => {
  const steps = animSteps(S.els);
  for (const e of S.els) {
    const b = elDom(e.id);
    if (!b) continue;
    if (steps.has(e.id)) b.dataset.animBadge = steps.get(e.id); else delete b.dataset.animBadge;
  }
});
