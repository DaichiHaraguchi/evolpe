// 機能: 動画(プロジェクトの部品)。動画ファイルはプロジェクトのフォルダの videos/ に置く
// - 動画は大きいので、JSON のまま小分け(base64)にして送ってもらう: begin → chunk(くり返し)→ finish
// - 止めたコマ(ポスター画像)は画面で作って finish で受け取る。一覧の縮小表示や PDF に使う
// - 配るときは Range(途中から読む)に対応する。種類・大きさ・ファイル名の確認は server/lib/assets.js
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const core = require('../core/deck');
const { deck } = core;
const { get, post, json } = require('../core/http');
const assets = require('../lib/assets');
const fmt = require('../../public/js/shared/bd-format.mjs');

const CHUNK_MAX = 4 * 1024 * 1024;  // 1回に送ってもらう大きさ(base64 にする前)
const IDLE_MS = 10 * 60 * 1000;     // これだけ止まっている送信は捨てる

// 送信中の動画: id → { dir, tmp, size, received, hash, mime, name, at }
const uploads = new Map();
function drop(id) {
  const u = uploads.get(id);
  if (!u) return;
  uploads.delete(id);
  fs.rm(u.tmp, { force: true }, () => {});
}
function sweep() { for (const [id, u] of uploads) if (Date.now() - u.at > IDLE_MS) drop(id); }
function getUpload(id) {
  const u = uploads.get(String(id));
  if (!u) throw new Error('送信が見つかりません(時間が経ちすぎたか、取り消されました)。もう一度追加してください');
  if (u.dir !== core.file) { drop(String(id)); throw new Error('送信中にプロジェクトが切り替わりました'); }
  u.at = Date.now();
  return u;
}

// 送り始め: 大きさを確かめて、一時ファイルを用意する
function begin({ name, size }) {
  const dir = core.requireProject();
  sweep();
  size = Number(size);
  if (!Number.isSafeInteger(size) || size <= 0) throw new Error('動画が空です');
  if (size > assets.VIDEO_MAX_BYTES) throw new Error(`動画が大きすぎます(${assets.VIDEO_MAX_BYTES / 1024 / 1024}MB まで)`);
  const id = crypto.randomBytes(16).toString('hex');
  fs.mkdirSync(path.join(dir, 'videos'), { recursive: true });
  const tmp = path.join(dir, 'videos', `.upload-${id}.part`);
  fs.writeFileSync(tmp, '', { flag: 'wx' });
  uploads.set(id, { dir, tmp, size, received: 0, hash: crypto.createHash('sha256'), mime: null, name, at: Date.now() });
  return { upload: id, chunk: CHUNK_MAX };
}

// 続き: 順番どおりに足していく。最初の分で種類を確かめる
function chunk({ upload, offset, data }) {
  const u = getUpload(upload);
  try {
    if (Number(offset) !== u.received) throw new Error('送る順番が正しくありません');
    if (typeof data !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(data)) throw new Error('動画のデータが正しくありません');
    const buf = Buffer.from(data, 'base64');
    if (!buf.length || buf.length > CHUNK_MAX) throw new Error('動画のデータが正しくありません');
    if (u.received + buf.length > u.size) throw new Error('動画の大きさが最初に伝えられたものと違います');
    if (u.received === 0) {
      u.mime = assets.sniffVideo(buf);
      if (!u.mime) throw new Error('MP4(H.264 / AAC)か WebM の動画だけ追加できます');
    }
    fs.appendFileSync(u.tmp, buf);
    u.hash.update(buf);
    u.received += buf.length;
    return { received: u.received };
  } catch (e) { drop(String(upload)); throw e; }
}

// 送り終わり: 名前を中身から決めて置き、部品を作る
function finish({ upload, width, height, duration, poster }) {
  const u = getUpload(upload);
  uploads.delete(String(upload));
  try {
    if (u.received !== u.size) throw new Error('動画が途中までしか届いていません');
    const p = assets.fromBase64(poster); // 止めたコマ(画像として確かめる)
    if (p.mime !== 'image/jpeg') throw new Error('止めたコマは JPEG で送ってください');
    const hex = u.hash.digest('hex').slice(0, 32);
    const rel = `videos/${hex}.${assets.VIDEO_EXT[u.mime]}`, posterRel = `videos/${hex}.jpg`;
    if (fs.existsSync(path.join(u.dir, rel))) fs.rmSync(u.tmp, { force: true }); // 同じ動画はすでにある
    else fs.renameSync(u.tmp, path.join(u.dir, rel));
    try { fs.writeFileSync(path.join(u.dir, posterRel), Buffer.from(p.data, 'base64'), { flag: 'wx' }); }
    catch (e) { if (e.code !== 'EEXIST') throw e; }
    return makePart({ hex, rel, posterRel, name: u.name, width, height, duration });
  } catch (e) { fs.rm(u.tmp, { force: true }, () => {}); throw e; }
}

const yesNo = (label, off, on, def = 'off') => ({ type: 'enum', label, default: def, values: { off: 'off', on: 'on' }, labels: { off, on } });
function makePart({ hex, rel, posterRel, name, width, height, duration }) {
  const id = 'vid-' + hex.slice(0, 16);
  const existing = Object.values(deck.parts).find(d => d.id === id);
  if (existing) return existing;
  // 置いたときの大きさ: 縦横比を保って、幅 50%(高さは 70% まで)
  const w0 = Number(width) > 0 ? Number(width) : 16, h0 = Number(height) > 0 ? Number(height) : 9;
  let w = 50, h = w * 16 * h0 / (9 * w0);
  if (h > 70) { h = 70; w = h * 9 * w0 / (16 * h0); }
  const sec = Number(duration) > 0 && Number.isFinite(Number(duration)) ? Math.round(Number(duration)) : 0;
  const len = sec ? `・${Math.floor(sec / 60)}分${String(sec % 60).padStart(2, '0')}秒` : '';
  const def = {
    id, version: 1, kind: 'video', scope: 'project',
    name: String(name || '動画').replace(/[\u0000-\u001f]/g, '').slice(0, 60) || '動画',
    description: `このプロジェクトの動画(${w0}×${h0}px${len})`,
    file: rel, poster: posterRel,
    defaultSize: { w: Math.round(w * 100) / 100, h: Math.round(h * 100) / 100 }, style: { fill: 'none', stroke: 'none', sw: 0.2 },
    params: {
      play: { type: 'enum', label: '再生のしかた', default: 'click', values: { click: 'click', auto: 'auto' },
        labels: { click: '押したら再生', auto: '開いたら自動で再生' } },
      loop: yesNo('繰り返し', '1回だけ', '繰り返す'),
      muted: yesNo('音', '音を出す', '音を消す'),
      controls: yesNo('操作ボタン', '操作ボタンなし', '操作ボタンあり'),
      fit: { type: 'enum', label: '収め方', default: 'contain', values: { fill: 'fill', contain: 'contain', cover: 'cover' },
        labels: { fill: '引き伸ばす', contain: '全体を表示', cover: '切り抜いて埋める' } },
      start: { type: 'number', label: '始め(秒)', default: 0, min: 0, max: 86400 },
      end: { type: 'number', label: '終わり(秒・0 = 最後まで)', default: 0, min: 0, max: 86400 },
    },
  };
  fmt.checkPart(def);
  deck.parts[`${id}@1`] = def;
  core.changed();
  return def;
}

// 小分けの本文は base64 で 4MB → 約 5.6MB になる
post('/video/begin', begin);
post('/video/chunk', chunk, { limit: Math.ceil(CHUNK_MAX * 4 / 3) + 1000 });
post('/video/finish', msg => ({ part: finish(msg), deck: core.deckForGui() }), { limit: assets.MAX_BYTES * 1.4 + 1000 });
post('/video/cancel', ({ upload }) => { drop(String(upload)); return {}; });

// 開いているプロジェクトのフォルダの動画と、止めたコマだけを配る(名前は決まった形だけ受け付ける)
// 動画は Range(bytes=始め-終わり)に対応する。1つの範囲だけ
get(p => p.startsWith('/asset/videos/'), (req, res, url) => {
  const m = /^\/asset\/(videos\/[a-f0-9]{16,64}\.(mp4|webm|jpg))$/.exec(url.pathname);
  if (!m || !core.file) return json(res, 404, { error: 'not found' });
  const target = path.join(core.file, m[1]);
  fs.stat(target, (err, st) => {
    if (err || !st.isFile()) return json(res, 404, { error: 'not found' });
    const type = m[2] === 'jpg' ? 'image/jpeg' : assets.VIDEO_MIME[m[2]];
    const headers = { 'content-type': type, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' };
    let start = 0, end = st.size - 1, code = 200;
    const range = req.headers.range;
    if (range) {
      const r = /^bytes=(\d*)-(\d*)$/.exec(String(range).trim());
      if (r && (r[1] || r[2])) {
        if (r[1]) { start = Number(r[1]); if (r[2]) end = Math.min(Number(r[2]), st.size - 1); }
        else start = Math.max(0, st.size - Number(r[2])); // 最後の n バイト
      }
      if (!r || !(r[1] || r[2]) || start > end || start >= st.size) {
        res.writeHead(416, { 'content-range': `bytes */${st.size}` });
        return res.end();
      }
      code = 206;
      headers['content-range'] = `bytes ${start}-${end}/${st.size}`;
    }
    headers['content-length'] = end - start + 1;
    res.writeHead(code, headers);
    if (st.size === 0) return res.end();
    const s = fs.createReadStream(target, { start, end });
    s.on('error', () => res.destroy());
    s.pipe(res);
  });
});
