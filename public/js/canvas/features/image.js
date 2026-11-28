// 機能: 画像を置く(ファイルを選ぶ・スライドへドラッグ・⌘V で貼り付け)。画像は「プロジェクトの部品」になる
// 受け取ったファイルの確認はサーバー(server/features/images.js)でもう一度行う
import { canvas, S, pt } from '../core.js';
import { toast } from '../../core/api.js';
import { addPart } from './insert.js';

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

export async function addImageFile(file, at) {
  if (!S.ctx) return;
  if (!IMAGE_TYPES.includes(file.type)) return toast('PNG / JPEG / GIF / WebP の画像だけ追加できます');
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
document.addEventListener('paste', ev => {
  if (!S.ctx || S.editing || !document.body.classList.contains('in-slide')) return;
  if (ev.target.closest?.('input, textarea, [contenteditable="true"]')) return;
  const files = [...(ev.clipboardData?.files || [])].filter(f => IMAGE_TYPES.includes(f.type));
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
