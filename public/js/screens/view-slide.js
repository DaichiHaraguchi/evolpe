// スライドを画像(PNG)にして、サーバーに返す(アシスタントの道具 view_slide のため。server/features/view-slide.js)
// - サーバーから頼みが来るのを待ち(/render/wait)、来たら、いまの画面と同じ描き方(slide-view)で描いて PNG にする
// - 依存パッケージなしで描くため、描いたスライドを SVG の foreignObject に入れて、canvas に写す
//   (スタイルは slides.css と、テーマの色などの CSS 変数を中に入れる。画像は data: にして中に入れる)
import { state, changed } from '../core/state.js';
import { slideEl } from '../shared/slide-view.js';

const W = 1280, H = 720;
let css = null;

// 画像の要素を、中身を埋め込んだもの(data:)に変える(SVG の画像の中からは、ほかのファイルを読めないため)
async function inlineImages(root) {
  for (const img of root.querySelectorAll('img')) {
    const src = img.getAttribute('src');
    if (!src || src.startsWith('data:')) continue;
    try {
      const blob = await (await fetch(src)).blob();
      img.setAttribute('src', await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(blob); }));
    } catch { img.removeAttribute('src'); }
  }
}
// テーマの色・フォントなどの CSS 変数(画面のいちばん外側に付いているもの)
function cssVars() {
  const cs = getComputedStyle(document.documentElement), out = [];
  for (const k of cs) if (k.startsWith('--')) out.push(`${k}:${cs.getPropertyValue(k)}`);
  return out.join(';');
}

async function render(nodeId, slideId) {
  // サーバーの最新の中身で描く(アシスタントが書き換えた直後のことが多い)
  state.deck = await (await fetch('/deck', { cache: 'no-store' })).json();
  changed();
  const s = state.deck.nodes.find(n => n.id === nodeId)?.slides.find(x => x.id === slideId);
  if (!s) throw new Error('スライドがありません');
  css ??= await (await fetch('/css/slides.css', { cache: 'no-store' })).text();

  const wrap = document.createElement('div');
  wrap.setAttribute('style', `position:relative;width:${W}px;height:${H}px;overflow:hidden;${cssVars()}`);
  const style = document.createElement('style'); style.textContent = css;
  const sl = slideEl(s, { media: 'poster' });
  wrap.append(style, sl);
  // 一度画面の外に置いて、文字や部品の形を確定させてから写す
  const host = document.createElement('div');
  host.style.cssText = `position:fixed;left:-${W * 3}px;top:0;width:${W}px;height:${H}px;`;
  host.append(wrap); document.body.append(host);
  try {
    await inlineImages(wrap);
    await document.fonts?.ready;
    const xhtml = new XMLSerializer().serializeToString(wrap);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><foreignObject x="0" y="0" width="${W}" height="${H}">${xhtml}</foreignObject></svg>`;
    const img = new Image();
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
    await img.decode();
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    c.getContext('2d').drawImage(img, 0, 0, W, H);
    try { return c.toDataURL('image/png').split(',')[1]; }
    catch { throw new Error('このブラウザでは画像にできませんでした(Chrome か Edge で開くと使えます)'); }
  } finally { host.remove(); }
}

// 頼みを待つ(プロジェクトを開いているあいだ。サーバーは 25 秒ごとに空の返事をする)
async function loop() {
  for (;;) {
    if (!state.deck?.project) { await new Promise(r => setTimeout(r, 2000)); continue; }
    let job;
    try { job = await (await fetch('/render/wait', { cache: 'no-store' })).json(); }
    catch { await new Promise(r => setTimeout(r, 3000)); continue; }
    if (!job?.id) continue;
    let body;
    try { body = { id: job.id, png: await render(job.node, job.slide) }; }
    catch (err) { body = { id: job.id, error: err.message || String(err) }; }
    try { await fetch('/render/done', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); } catch {}
  }
}
loop();
