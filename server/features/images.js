// 機能: 画像(プロジェクトの部品)。画像ファイルはプロジェクトのフォルダの images/ に置く
// 受け取る・配るときの安全チェック(種類・大きさ・ファイル名)は server/lib/assets.js
const fs = require('fs');
const path = require('path');
const core = require('../core/deck');
const { deck } = core;
const { get, post, json } = require('../core/http');
const assets = require('../lib/assets');
const fmt = require('../../public/js/shared/bd-format.mjs');

function addImage({ data, name, width, height }) {
  const dir0 = core.requireProject();
  const a = assets.fromBase64(data);
  const rel = `images/${a.id}.${assets.EXT[a.mime]}`, dir = path.join(dir0, 'images');
  fs.mkdirSync(dir, { recursive: true });
  try { fs.writeFileSync(path.join(dir0, rel), Buffer.from(a.data, 'base64'), { flag: 'wx' }); }
  catch (e) { if (e.code !== 'EEXIST') throw e; } // 同じ画像はすでにある
  const id = 'img-' + a.id.slice(0, 16);
  const existing = Object.values(deck.parts).find(d => d.id === id);
  if (existing) return existing;
  // 置いたときの大きさ: 縦横比を保って、幅 40%(高さは 70% まで)
  const w0 = Number(width) > 0 ? Number(width) : 4, h0 = Number(height) > 0 ? Number(height) : 3;
  let w = 40, h = w * 16 * h0 / (9 * w0);
  if (h > 70) { h = 70; w = h * 9 * w0 / (16 * h0); }
  const def = {
    id, version: 1, kind: 'image', scope: 'project',
    name: String(name || '画像').replace(/[\u0000-\u001f]/g, '').slice(0, 60) || '画像',
    description: `このプロジェクトの画像(${w0}×${h0}px)`,
    file: rel, defaultSize: { w: Math.round(w * 100) / 100, h: Math.round(h * 100) / 100 }, style: { fill: 'none', stroke: 'none', sw: 0.2 },
    params: { fit: { type: 'enum', label: '収め方', default: 'contain', values: { fill: 'fill', contain: 'contain', cover: 'cover' },
      labels: { fill: '引き伸ばす', contain: '全体を表示', cover: '切り抜いて埋める' } } },
  };
  fmt.checkPart(def);
  deck.parts[`${id}@1`] = def;
  core.changed();
  return def;
}

// 画像を受け取る(base64 で送られてくるので、本文の上限は画像の上限より大きくする)
post('/asset', msg => ({ part: addImage(msg), deck: core.deckForGui() }), { limit: assets.MAX_BYTES * 1.4 + 1000 });

// 開いているプロジェクトのフォルダの画像だけを配る(名前は決まった形だけ受け付ける)
get(p => p.startsWith('/asset/images/'), (req, res, url) => {
  const m = /^\/asset\/(images\/[a-f0-9]{16,64}\.(png|jpg|gif|webp))$/.exec(url.pathname);
  if (!m || !core.file) return json(res, 404, { error: 'not found' });
  fs.readFile(path.join(core.file, m[1]), (err, buf) => {
    if (err) return json(res, 404, { error: 'not found' });
    res.writeHead(200, { 'content-type': assets.MIME[m[2]], 'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff' });
    res.end(buf);
  });
});
