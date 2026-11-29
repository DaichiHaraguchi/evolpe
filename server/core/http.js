// 土台: 画面(GUI)向けの HTTP サーバー。127.0.0.1 だけで待ち受け、ほかのサイトからの操作を断る
// 機能(server/features/)は get() / post() で窓口を登録する
const http = require('http');
const fs = require('fs');
const path = require('path');

const getRoutes = [];  // [{ match, handler(req, res, url) }]  handler が自分で返事をする
const postRoutes = []; // [{ path, handler(msg) → 返事の JSON(Promise も可), limit }]

// match: '/deck' のような文字列(完全一致)か、pathname を受け取って true/false を返す関数
function get(match, handler) { getRoutes.push({ match, handler }); }
// POST は JSON だけ。handler が返したものを 200 で返し、エラーは 400 で { error } を返す
// limit: 受け付ける本文の大きさ(文字数)
function post(p, handler, { limit = 100000 } = {}) {
  if (postRoutes.some(r => r.path === p)) throw new Error('同じ窓口がすでにあります: POST ' + p);
  postRoutes.push({ path: p, handler, limit });
}

const json = (res, code, body) => {
  res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
};

// 画面のファイル(public フォルダの中だけ)を返す
const PUBLIC = path.join(__dirname, '..', '..', 'public');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png' };
function serveStatic(pathname, res) {
  let rel;
  try { rel = decodeURIComponent(pathname === '/' ? '/index.html' : pathname); }
  catch { return json(res, 400, { error: 'bad path' }); }
  const target = path.join(PUBLIC, path.normalize(rel));
  const type = TYPES[path.extname(target)];
  // public の外(../ など)や、知らない種類のファイルは返さない
  if (!target.startsWith(PUBLIC + path.sep) || !type) return json(res, 404, { error: 'not found' });
  fs.readFile(target, (err, buf) => {
    if (err) return json(res, 404, { error: 'not found' });
    res.writeHead(200, {
      'content-type': type.startsWith('text/') ? `${type}; charset=utf-8` : type,
      'cache-control': 'no-store',
      'x-content-type-options': 'nosniff',
    });
    res.end(buf);
  });
}

function start({ port, host }) {
  const allowed = new Set([`localhost:${port}`, `127.0.0.1:${port}`]);
  const srv = http.createServer((req, res) => {
    // 他のサイトから勝手に操作されないようにする
    if (!allowed.has(req.headers.host)) return json(res, 403, { error: 'forbidden' });
    const url = new URL(req.url, 'http://localhost');
    const { pathname } = url;

    if (req.method === 'GET') {
      const r = getRoutes.find(r => (typeof r.match === 'string' ? r.match === pathname : r.match(pathname)));
      if (r) return r.handler(req, res, url);
      return serveStatic(pathname, res);
    }

    const route = req.method === 'POST' && postRoutes.find(r => r.path === pathname);
    if (route) {
      const origin = req.headers.origin;
      if (origin && !allowed.has(origin.replace(/^http:\/\//, ''))) return json(res, 403, { error: 'forbidden' });
      if (!String(req.headers['content-type']).startsWith('application/json')) return json(res, 415, { error: 'json only' });
      let body = '';
      req.on('data', c => { body += c; if (body.length > route.limit) req.destroy(); });
      req.on('end', async () => {
        try { json(res, 200, await route.handler(JSON.parse(body))); }
        catch (e) { json(res, 400, { error: e.message }); }
      });
      return;
    }
    json(res, 404, { error: 'not found' });
  });
  // つないだままの接続を保つ時間(既定の 5 秒だと、ブラウザが使い回そうとした瞬間にサーバーが閉じて、
  // 操作の送信が「サーバーに接続できません」になることがある)。ブラウザの側が先に閉じるよう、長くする
  srv.keepAliveTimeout = 65000;
  srv.headersTimeout = 66000;
  // 待ち受けを始められたら port を返す。ポートが使われているときなどは失敗(EADDRINUSE)を返す
  return new Promise((resolve, reject) => {
    srv.once('error', reject);
    srv.listen(port, host, () => { srv.off('error', reject); srv.on('error', e => console.error('http:', e.message)); console.error(`画面: http://localhost:${port}`); resolve(port); });
  });
}

module.exports = { get, post, json, start };
