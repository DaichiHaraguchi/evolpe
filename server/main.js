// サーバーの起動: 土台(core)を用意し、機能(features)を読み込んでから、MCP と画面の HTTP を始める
// - stdio: MCP サーバー(エージェントがここを操作)
// - http://localhost:3333 : 画面(GUI)
const core = require('./core/deck');
const mcp = require('./core/mcp');
const http = require('./core/http');
const projects = require('./lib/projects');
const extensions = require('./lib/extensions');

// 思いがけないエラーで、サーバー(画面とチャット)ごと止まらないようにする。時刻と場所をログに残して、動かし続ける
// (アプリから起動したときのログ: Mac は ~/Library/Logs/EVOLPE.log)
const stamp = () => new Date().toLocaleString('ja-JP');
process.on('uncaughtException', e => console.error(`[${stamp()}] 思いがけないエラー(動かし続けます):`, e?.stack || e));
process.on('unhandledRejection', e => console.error(`[${stamp()}] 思いがけないエラー(動かし続けます):`, e?.stack || e));

// ---- 土台の窓口: 構成の取得と、登録された操作(op)の実行 ----
http.get('/deck', (req, res) => { core.load(); http.json(res, 200, core.deckForGui()); });
http.post('/api', msg => { core.apply(msg.op, msg.args); return core.deckForGui(); });

require('./features');

projects.migrateLegacy();
extensions.migrate(); // 以前の「作った部品」を拡張(my-parts)へ移す
core.load();
console.error('プロジェクト:', core.file || '(未選択)');

// EVOLPE_APP: ダブルクリックの入り口(EVOLPE.app など)から起動したとき。標準入力がないので MCP は始めず、ブラウザを開く
// ただし、チャットのアシスタント用に呼び出されたとき(EVOLPE_NO_HTTP)は、MCP だけで動く。
// アプリから起動すると EVOLPE_APP が Claude Code を通して引き継がれるので、こちらを優先する
const APP = !!process.env.EVOLPE_APP && !process.env.EVOLPE_NO_HTTP;
if (!APP) mcp.start({ name: 'evolpe', version: '0.2.0' });

// 画面のサーバーが EVOLPE かを見分ける窓口(もう起動しているかを確かめるのに使う)。launcher = 入り口から起動したか(「終了」を出す)
http.get('/app-info', (req, res) => http.json(res, 200, { app: 'evolpe', launcher: APP }));
// 入り口から起動したときだけ: 画面の「EVOLPE を終了」
http.post('/app/quit', () => {
  if (!APP) throw new Error('この起動のしかたでは、画面から終了できません');
  console.error(`[${stamp()}] 画面の「EVOLPE を終了」で終了します`);
  setTimeout(() => process.exit(0), 200);
  return {};
});

// 入り口から起動したときだけ: 画面(タブ)をすべて閉じたら、自動で終了する
// - 画面は /app/alive につながりっぱなしにする(Server-Sent Events)。タブを閉じると、つながりが切れる
// - タブを閉じるときは、画面が /app/bye で知らせる。知らせのあとでつながりが 0 のまま QUIT_AFTER たったら終わる
//   (再読み込みなどで一瞬切れても、すぐつながり直せば終わらない)
// - 知らせなしに切れたとき(ブラウザが裏のタブを止めた・スリープ)は終わらない。戻ってきたら、そのまま使える
// - 一度も画面がつながっていないうちは終わらない。AI が作業中なら、終わるまで待つ
const QUIT_AFTER = 10000;
const alive = new Set();
let everConnected = false, quitTimer = null, byeAt = 0;
http.post('/app/bye', () => { byeAt = Date.now(); if (alive.size <= 1) scheduleQuit(); return {}; });
http.get('/app/alive', (req, res) => {
  res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-store', connection: 'keep-alive' });
  res.write(': ok\n\n');
  const beat = setInterval(() => res.write(': ok\n\n'), 25000); // つながりが途中で切られないように、ときどき送る
  alive.add(res); everConnected = true; clearTimeout(quitTimer);
  req.on('close', () => { clearInterval(beat); alive.delete(res); if (!alive.size) scheduleQuit(); });
});
function scheduleQuit() {
  if (!APP || !everConnected) return;
  clearTimeout(quitTimer);
  quitTimer = setTimeout(() => {
    if (alive.size) return;
    if (Date.now() - byeAt > QUIT_AFTER * 3) return; // 閉じる知らせがない(タブが止められた・スリープ)→ 終わらない
    if (require('./lib/agent').anyRunning()) return scheduleQuit(); // AI の作業が終わるまで待つ
    console.error(`[${stamp()}] 画面がすべて閉じられたので、EVOLPE を終了します`);
    process.exit(0);
  }, QUIT_AFTER);
}

// そのポートで EVOLPE が動いているか
function isEvolpe(port) {
  return new Promise(resolve => {
    const req = require('http').get({ host: '127.0.0.1', port, path: '/app-info', headers: { host: `localhost:${port}` }, timeout: 1500 }, res => {
      let b = ''; res.on('data', c => { b += c; });
      res.on('end', () => { try { resolve(JSON.parse(b).app === 'evolpe'); } catch { resolve(false); } });
    });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}
// いつものブラウザで開く
function openBrowser(port) {
  const url = `http://localhost:${port}`;
  if (process.env.EVOLPE_NO_BROWSER) return console.error(`(確かめ用: ブラウザは開きません)${url}`);
  const { execFile } = require('child_process');
  const [cmd, args] = process.platform === 'darwin' ? ['open', [url]]
    : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] : ['xdg-open', [url]];
  execFile(cmd, args, err => { if (err) console.error(`ブラウザを開けませんでした。${url} を開いてください`); });
}

// 画面のサーバーを始める。ポートが使われていたら: EVOLPE ならそれを使う(入り口からならブラウザで開いて終わる)。
// ほかのものなら、PORT を決めていないときだけ次のポートを試す
async function startHttp() {
  const fixed = !!process.env.PORT;
  for (let port = core.PORT, i = 0; i < 20; i++, port++) {
    try {
      await http.start({ port, host: '127.0.0.1' });
      // アプリを起動したときは、いつも拡張なし(オフ)。画面の「拡張」ボタンでオンにする
      extensions.resetSession();
      if (APP) openBrowser(port);
      return;
    } catch (e) {
      if (e.code !== 'EADDRINUSE') throw e;
      if (await isEvolpe(port)) {
        console.error(`EVOLPE はもう http://localhost:${port} で動いています`);
        if (APP) { openBrowser(port); setTimeout(() => process.exit(0), 500); }
        return; // MCP だけで動き続ける
      }
      if (fixed) { console.error(`ポート ${port} はほかのものが使っています(画面は出しません)`); if (APP) process.exit(1); return; }
    }
  }
  console.error('空いているポートが見つかりませんでした');
  if (APP) process.exit(1);
}
// アシスタント用に呼び出されたときは画面を出さない(MCP だけ)
if (!process.env.EVOLPE_NO_HTTP) startHttp().catch(e => { console.error('http:', e.message); if (APP) process.exit(1); });
