// 機能: 動画を置く(ファイルを選ぶ・スライドへドラッグ・⌘V で貼り付け)。動画は「プロジェクトの部品」になる
// - 送る前に、このブラウザで再生できるかを読み込んで確かめ、止めたコマ(ポスター画像)を作る
// - 動画は大きいので、小分けにして送る(server/features/videos.js)。種類・大きさはサーバーでもう一度確かめる
import { canvas, S, pt, addAction, elDom } from '../core.js';
import { button } from '../widgets.js';
import { getPart } from '../../shared/slide-view.js';
import { toast } from '../../core/api.js';
import { addPart } from './insert.js';

export const VIDEO_TYPES = ['video/mp4', 'video/webm'];
const MAX_BYTES = 500 * 1024 * 1024;
const UNPLAYABLE = 'この動画は再生できません(MP4 は H.264 / AAC で書き出してください)';

async function post(path, body) {
  let r, d;
  try {
    r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    d = await r.json();
  } catch { throw new Error('サーバーに接続できません'); }
  if (!r.ok) throw new Error(d.error || '動画を追加できませんでした');
  return d;
}
const base64 = blob => new Promise((res, rej) => {
  const r = new FileReader(); r.onload = () => res(String(r.result).split(',')[1] || ''); r.onerror = rej; r.readAsDataURL(blob);
});
// 決まった時間で待つのをやめる
const wait = (target, ok, ms) => new Promise((res, rej) => {
  const t = setTimeout(() => rej(new Error('timeout')), ms);
  target.addEventListener(ok, () => { clearTimeout(t); res(); }, { once: true });
  target.addEventListener('error', () => { clearTimeout(t); rej(new Error('error')); }, { once: true });
});

// 読み込んで確かめ、縦横の大きさ・長さ・最初のコマ(JPEG の base64)を返す
async function probe(file) {
  const url = URL.createObjectURL(file);
  const v = document.createElement('video');
  v.muted = true; v.playsInline = true; v.preload = 'auto';
  try {
    v.src = url;
    await wait(v, 'loadeddata', 20000);
    if (!v.videoWidth || !v.videoHeight) throw new Error('映像がありません');
    v.currentTime = Math.min(0.05, (v.duration || 1) / 2);
    await wait(v, 'seeked', 10000);
    const k = Math.min(1, 1280 / v.videoWidth);
    const c = document.createElement('canvas');
    c.width = Math.round(v.videoWidth * k); c.height = Math.round(v.videoHeight * k);
    c.getContext('2d').drawImage(v, 0, 0, c.width, c.height);
    const jpeg = await new Promise(res => c.toBlob(res, 'image/jpeg', 0.85));
    if (!jpeg) throw new Error('止めたコマを作れません');
    return { width: v.videoWidth, height: v.videoHeight, duration: v.duration, poster: await base64(jpeg) };
  } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
}

// 1つずつ順に送る(大きいファイルを同時に読み込まない)
let queue = Promise.resolve();
export function addVideoFile(file, at) {
  queue = queue.then(() => addOne(file, at)).catch(e => toast(e.message));
  return queue;
}
async function addOne(file, at) {
  if (!S.ctx) return;
  if (!VIDEO_TYPES.includes(file.type)) return toast('MP4(H.264 / AAC)か WebM の動画だけ追加できます');
  if (file.size > MAX_BYTES) return toast('動画が大きすぎます(500MB まで)');
  const target = { ...S.ctx };
  let info;
  try { info = await probe(file); } catch { return toast(UNPLAYABLE); }
  const { upload, chunk } = await post('/video/begin', { name: file.name, size: file.size });
  let d;
  try {
    for (let off = 0; off < file.size; off += chunk) {
      await post('/video/chunk', { upload, offset: off, data: await base64(file.slice(off, off + chunk)) });
      if (file.size > chunk) toast(`動画を追加しています… ${Math.floor(Math.min(off + chunk, file.size) / file.size * 100)}%`);
    }
    d = await post('/video/finish', { upload, ...info });
  } catch (e) {
    post('/video/cancel', { upload }).catch(() => {});
    throw e;
  }
  if (file.size > chunk) toast('動画を追加しました');
  if (!S.ctx || S.ctx.node !== target.node || S.ctx.slide !== target.slide) return; // その間に別のスライドへ移った
  addPart(d.part, at); // 動画は「プロジェクトの部品」として置く(縦横比は部品の既定の大きさで保たれる)
}

// 貼り付け(⌘V): 動画のファイルがあれば置く(画像は image.js、部品の貼り付けは clipboard.js)
document.addEventListener('paste', ev => {
  if (!S.ctx || S.editing || !document.body.classList.contains('in-slide')) return;
  if (ev.target.closest?.('input, textarea, [contenteditable="true"]')) return;
  const files = [...(ev.clipboardData?.files || [])].filter(f => VIDEO_TYPES.includes(f.type));
  if (files.length) { ev.preventDefault(); files.forEach((f, i) => addVideoFile(f, { x: 50 + i * 3, y: 50 + i * 3 })); }
}, true);

// 動画ファイルをスライドへドラッグして置く(ドラッグの受け入れは image.js が行う)
canvas.addEventListener('drop', ev => {
  const files = [...(ev.dataTransfer.files || [])].filter(f => f.type.startsWith('video/'));
  if (!files.length || !S.ctx) return;
  ev.preventDefault();
  const at = pt(ev);
  files.forEach((f, i) => addVideoFile(f, { x: at.x + i * 3, y: at.y + i * 3 }));
});

// 編集画面で再生して確かめる(1つだけ選んでいるとき)。設定(音・始め・終わり)どおりに再生する
// 部品を動かしたり設定を変えたりすると描き直されて、始めの位置で止まった表示に戻る
addAction(15, list => {
  const one = list.length === 1 ? list[0] : null;
  if (!one || one.kind !== 'part' || getPart(one.part)?.kind !== 'video') return null;
  const v = elDom(one.id)?.querySelector('video');
  if (!v || !v._bd) return null;
  const o = v._bd;
  const b = button(v.paused ? '▶ 再生' : '❚❚ 止める', () => {
    if (!v.paused) return v.pause();
    if (o.end && v.currentTime >= o.end - 0.05) v.currentTime = o.start;
    v.muted = o.muted;
    v.play().catch(() => toast(UNPLAYABLE));
  }, '選んでいる動画を、この画面で再生して確かめる');
  if (!v._bdPreview) { // 1つの動画に一度だけ
    v._bdPreview = true;
    v.addEventListener('timeupdate', () => {
      if (!o.end || v.currentTime < o.end) return;
      if (o.loop) v.currentTime = o.start; else v.pause();
    });
    v.addEventListener('ended', () => { if (o.loop) { v.currentTime = o.start; v.play().catch(() => {}); } });
  }
  // ボタンの文字を、再生/停止に合わせて変える(設定欄が作り直されたら古いボタンは使われない)
  const label = () => { b.textContent = v.paused ? '▶ 再生' : '❚❚ 止める'; };
  v.addEventListener('play', label); v.addEventListener('pause', label);
  return b;
});
