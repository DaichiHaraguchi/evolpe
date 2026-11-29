// 機能: 拡張(…/EVOLPE/extensions/)の一覧・起動時の答え・オン/オフと、拡張のファイルを画面に配ること
// サーバーは拡張のコードを動かさない。main.js などは、読み込んでいる拡張のものだけを、ブラウザに配るだけ
const fs = require('fs');
const { get, post, json } = require('../core/http');
const extensions = require('../lib/extensions');

get('/extensions', (req, res) => json(res, 200, extensions.list()));

// action: 'decide'(拡張のオン・オフ。load = 読み込むか)/ 'enable'(拡張ごとのオン・オフ)/ 'approve'(直された main.js を確かめた)/ 'remove'(消す。.trash に移す)
post('/extensions', ({ action, load, name, on }) => {
  if (action === 'decide') extensions.decide(load);
  else if (action === 'enable') extensions.setEnabled(String(name), !!on);
  else if (action === 'approve') extensions.approve(String(name)); // 利用者が一覧で「この版を読み込む」を押した
  else if (action === 'remove') extensions.remove(String(name));
  else throw new Error('unknown action: ' + action);
  return extensions.list();
});

// 書き出し: /extensions/export?name=<名前> → <名前>.evolpe-ext.json をダウンロード
get('/extensions/export', (req, res, url) => {
  let b;
  try { b = extensions.pack(String(url.searchParams.get('name') || '')); } catch (e) { return json(res, 404, { error: e.message }); }
  res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store',
    'content-disposition': `attachment; filename="${b.name.replace(/[^A-Za-z0-9_-]/g, '_')}.evolpe-ext.json"; filename*=UTF-8''${encodeURIComponent(b.name)}.evolpe-ext.json` });
  res.end(JSON.stringify(b, null, 2));
});
// 取り込み: bundle = 書き出したファイルの中身。同じ名前があれば { exists: true }(overwrite: true で置き換える)
post('/extensions/import', ({ bundle, overwrite }) => {
  const r = extensions.unpack(bundle, { overwrite: !!overwrite });
  return { ...r, list: extensions.list() };
}, { limit: 3 * 1024 * 1024 });

const TYPES = { js: 'text/javascript', mjs: 'text/javascript', css: 'text/css', json: 'application/json' };
// /ext/<拡張の名前>/<ファイル>(名前は URL エンコード)。読み込んでいる拡張の、決まった種類のファイルだけ
get(p => p.startsWith('/ext/'), (req, res, url) => {
  let name, rel;
  try {
    const rest = url.pathname.slice(5), i = rest.indexOf('/');
    name = decodeURIComponent(rest.slice(0, i)); rel = decodeURIComponent(rest.slice(i + 1));
  } catch { return json(res, 400, { error: 'bad path' }); }
  const f = name && rel ? extensions.filePath(name, rel) : null;
  if (!f) return json(res, 404, { error: 'not found' });
  fs.readFile(f, (err, buf) => {
    if (err) return json(res, 404, { error: 'not found' });
    res.writeHead(200, { 'content-type': TYPES[f.split('.').pop()] + '; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' });
    res.end(buf);
  });
});
