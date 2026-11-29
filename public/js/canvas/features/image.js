// 機能: 画像を置く(ファイルを選ぶ・スライドへドラッグ・⌘V で貼り付け)。画像は「プロジェクトの部品」になる
// 受け取ったファイルの確認はサーバー(server/features/images.js)でもう一度行う
import { canvas, S, pt } from '../core.js';
import { toast } from '../../core/api.js';
import { addPart } from './insert.js';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

// PNG / JPEG / GIF / WebP 以外の画像(TIFF・BMP・HEIC・AVIF など。Mac のアプリからコピーしたものに多い)は、
// ブラウザが読めれば PNG に変えて使う。読めなければ null
async function toSupported(file) {
  if (IMAGE_TYPES.includes(file.type)) return file;
  const url = URL.createObjectURL(file);
  try {
    const im = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const c = document.createElement('canvas');
    c.width = im.naturalWidth; c.height = im.naturalHeight;
    if (!c.width || !c.height) return null;
    c.getContext('2d').drawImage(im, 0, 0);
    const blob = await new Promise(res => c.toBlob(res, 'image/png'));
    return blob && new File([blob], (file.name || '画像').replace(/\.[^.]*$/, '') + '.png', { type: 'image/png' });
  } catch { return null; }
  finally { URL.revokeObjectURL(url); }
}

export async function addImageFile(file, at) {
  if (!S.ctx) return;
  file = await toSupported(file);
  if (!file) return toast('この画像の形式は読めませんでした(PNG / JPEG / GIF / WebP にしてから追加してください)');
  if (file.size > 10 * 1024 * 1024) return toast('画像が大きすぎます(10MB まで)');
  const target = { ...S.ctx };
  const url = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });
  const size = await new Promise(res => { const im = new Image(); im.onload = () => res({ w: im.naturalWidth || 4, h: im.naturalHeight || 3 }); im.onerror = () => res({ w: 4, h: 3 }); im.src = url; });
  let d;
  try {
    const r = await fetch('/asset', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ data: url.split(',')[1], name: file.name, width: size.w, height: size.h }) });
    d = await r.json();
    if (!r.ok) return toast(d.error || '画像を追加できませんでした');
  } catch { return toast('サーバーに接続できません'); }
  if (!S.ctx || S.ctx.node !== target.node || S.ctx.slide !== target.slide) return; // その間に別のスライドへ移った
  addPart(d.part, at); // 画像は「プロジェクトの部品」として置く(縦横比は部品の既定の大きさで保たれる)
}

// 貼り付け(⌘V): 画像があれば画像を置く。先に調べるため capture で受け取る(なければ部品の貼り付け: clipboard.js)
// 画像は files か items(ブラウザやコピー元のアプリによって入る場所が違う)。動画は video.js
function clipboardImages(dt) {
  const out = [...(dt?.files || [])].filter(f => f.type.startsWith('image/'));
  if (!out.length) for (const it of dt?.items || []) {
    if (it.kind === 'file' && it.type.startsWith('image/')) { const f = it.getAsFile(); if (f) out.push(f); }
  }
  return out;
}
// ウェブページの一部をコピーしたときは、画像が HTML(<img>)としてしか入っていないことがある
// data: の画像なら使える。それ以外(ウェブ上の画像)は、外へ取りに行かない決まりなので、やり方を伝える
function htmlImage(dt) {
  const html = dt?.getData?.('text/html') || '';
  const m = html.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (!m) return null;
  const src = m[1].replace(/&amp;/g, '&');
  const d = src.match(/^data:(image\/[a-z0-9.+-]+);base64,(.+)$/i);
  if (!d) return 'web';
  try {
    const bin = atob(d[2]), buf = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) buf[i] = bin.charCodeAt(i);
    return new File([buf], '画像', { type: d[1] });
  } catch { return null; }
}
document.addEventListener('paste', ev => {
  if (!S.ctx || S.editing || !document.body.classList.contains('in-slide')) return;
  if (ev.target.closest?.('input, textarea, [contenteditable="true"]')) return;
  let files = clipboardImages(ev.clipboardData);
  if (!files.length) {
    const h = htmlImage(ev.clipboardData);
    if (h === 'web') { ev.preventDefault(); toast('ウェブ上の画像は、画像を右クリックして「画像をコピー」してから貼り付けるか、保存してスライドへドラッグしてください'); return; }
    if (h) files = [h];
  }
  if (files.length) { ev.preventDefault(); files.forEach((f, i) => addImageFile(f, { x: 50 + i * 3, y: 50 + i * 3 })); }
}, true);

// 画像ファイルをスライドへドラッグして置く(ファイルのドラッグはここで受け入れる。動画のファイルは video.js が置く)
canvas.addEventListener('dragover', ev => {
  if (S.ctx && ev.dataTransfer.types.includes('Files')) ev.preventDefault();
});
canvas.addEventListener('drop', ev => {
  const files = [...(ev.dataTransfer.files || [])].filter(f => !f.type.startsWith('video/'));
  if (!S.ctx || !(ev.dataTransfer.files || []).length) return;
  ev.preventDefault(); // ブラウザがファイルを開いてしまわないように
  const at = pt(ev);
  files.forEach((f, i) => addImageFile(f, { x: at.x + i * 3, y: at.y + i * 3 }));
});
