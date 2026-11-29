// 機能: スライドを画像にして、アシスタント(スライド作成支援)に見せる(道具 view_slide)
// - サーバーだけでは描けない(Node だけで動くため)ので、開いている画面に描いてもらう(public/js/screens/view-slide.js)
// - 流れ: MCP サーバー(アシスタント用の別のプロセス)→ このサーバーの /render/request(合言葉付き)
//         → 待っている画面(/render/wait)が描いて PNG を返す(/render/done)→ MCP サーバー → アシスタント
// - 画像を見るのは、利用者が頼んだときだけ(指示は server/features/assistant.js)
const crypto = require('crypto');
const core = require('../core/deck');
const { mustNode, requireProject } = core;
const { tool } = require('../core/mcp');
const { get, post, json } = require('../core/http');
const TOKEN = require('../lib/render-token');

const WAIT_MS = 25000, RENDER_MS = 20000;
const waiting = [];      // 頼まれるのを待っている画面の返事 [res]
const queue = [];        // まだ画面に渡していない頼み [{ id, node, slide }]
const jobs = new Map();  // id → { resolve, reject, timer }

function give(job) {
  const res = waiting.shift();
  if (res) json(res, 200, job); else queue.push(job);
}

// 画面: 頼みが来るまで待つ(来なければ 25 秒で空の返事。画面はまたすぐ待つ)
get('/render/wait', (req, res) => {
  const job = queue.shift();
  if (job) return json(res, 200, job);
  waiting.push(res);
  const t = setTimeout(() => { const i = waiting.indexOf(res); if (i >= 0) { waiting.splice(i, 1); json(res, 200, {}); } }, WAIT_MS);
  req.on('close', () => { clearTimeout(t); const i = waiting.indexOf(res); if (i >= 0) waiting.splice(i, 1); });
});

// 画面: 描いた PNG(base64)か、描けなかった理由を返す
post('/render/done', ({ id, png, error }) => {
  const j = jobs.get(String(id));
  if (!j) return {};
  jobs.delete(String(id)); clearTimeout(j.timer);
  if (typeof png === 'string' && /^[A-Za-z0-9+/=]+$/.test(png)) j.resolve(png);
  else j.reject(new Error(String(error || '画像にできませんでした')));
  return {};
}, { limit: 12 * 1024 * 1024 });

// MCP サーバー: スライドを画像にしてほしい(合言葉が合うときだけ)
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
post('/render/request', ({ token, node, slide }) => {
  if (!same(token, TOKEN)) throw new Error('forbidden');
  const id = crypto.randomBytes(8).toString('hex');
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      jobs.delete(id);
      const i = queue.findIndex(q => q.id === id); if (i >= 0) queue.splice(i, 1);
      reject(new Error('画面が開いていないか、描くのに時間がかかりすぎました(アプリの画面を開いたままにしてください)'));
    }, RENDER_MS);
    jobs.set(id, { resolve: png => resolve({ png }), reject, timer });
    give({ id, node: String(node), slide: String(slide) });
  });
});

// ---- 道具(スライド作成支援) ----
tool({ name: 'view_slide', description: 'スライドを画像にして見る(画面と同じ見た目。1280×720)。利用者が「見て」「見た目を確かめて」「意見をちょうだい」などと、見ることを頼んだときだけ使う(頼まれていなければ使わない)。' +
  '見たら、文字のはみ出し・部品の重なり・読みにくい色・余白のかたよりなどを確かめる。アプリの画面が開いている必要がある',
  inputSchema: { type: 'object', properties: { node: { type: 'string' }, slide: { type: 'string' } }, required: ['node', 'slide'] } },
async a => {
  requireProject();
  const n = mustNode(a.node);
  const i = n.slides.findIndex(s => s.id === String(a.slide));
  if (i < 0) throw new Error('スライドがありません: ' + a.slide);
  let r, d;
  try {
    r = await fetch(`http://127.0.0.1:${core.PORT}/render/request`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: TOKEN, node: n.id, slide: n.slides[i].id }) });
    d = await r.json();
  } catch { throw new Error('アプリのサーバーにつながりませんでした'); }
  if (!r.ok || !d.png) throw new Error(d.error || '画像にできませんでした');
  return { content: [
    { type: 'image', data: d.png, mimeType: 'image/png' },
    { type: 'text', text: `ページ「${n.title}」の ${i + 1} 枚目(slide: ${n.slides[i].id})の画像です` },
  ] };
}, { roles: ['slides'] });
