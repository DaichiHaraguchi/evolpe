// 機能: アシスタントがネットのページを読む(WebFetch)前に、利用者の承認を得る
// - Claude Code は、許可していない道具を使う前に、この MCP の道具(approve_tool)に「使ってよいか」を聞く(--permission-prompt-tool)
// - approve_tool は、アプリのサーバーに合言葉付きで頼み(/approval/request)、チャットに「読んでよいか」を出して、利用者の答えを待つ
// - WebFetch 以外は、いつも断る(ファイル操作・コマンドなどは、そもそも渡していない)
const crypto = require('crypto');
const core = require('../core/deck');
const { tool } = require('../core/mcp');
const { get, post, json } = require('../core/http');
const TOKEN = require('../lib/render-token');

const ANSWER_MS = 120000; // 2分答えがなければ断る
const pending = new Map(); // id → { id, role, url, prompt, at, resolve, timer }

const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };

// MCP サーバー: 利用者に聞いてほしい(答えが出るまで待つ)
post('/approval/request', ({ token, role, url, prompt }) => {
  if (!same(token, TOKEN)) throw new Error('forbidden');
  const id = crypto.randomBytes(8).toString('hex');
  return new Promise(resolve => {
    const timer = setTimeout(() => { pending.delete(id); resolve({ allow: false, why: '2分のあいだに答えがなかったので、読みませんでした' }); }, ANSWER_MS);
    pending.set(id, { id, role: String(role || ''), url: String(url || '').slice(0, 2000), prompt: String(prompt || '').slice(0, 500), at: Date.now(), resolve, timer });
  });
});

// 画面: 答えを待っている頼みの一覧(チャットに出す)
get('/approvals', (req, res, url) => {
  const role = url.searchParams.get('role');
  json(res, 200, [...pending.values()].filter(p => !role || p.role === role).map(({ id, role, url, prompt, at }) => ({ id, role, url, prompt, at })));
});
// 画面: 利用者の答え
post('/approval/answer', ({ id, allow }) => {
  const p = pending.get(String(id));
  if (!p) throw new Error('もう答えが出ているか、時間切れです');
  pending.delete(p.id); clearTimeout(p.timer);
  p.resolve(allow ? { allow: true } : { allow: false, why: '利用者が断りました' });
  return {};
});

// ---- 承認の道具(Claude Code が自動で呼ぶ。AI が自分で呼ぶものではない) ----
const answer = o => JSON.stringify(o);
tool({ name: 'approve_tool', description: 'アプリが使う、道具の承認の窓口(自分では呼ばない)',
  inputSchema: { type: 'object', properties: { tool_name: { type: 'string' }, input: { type: 'object' } }, required: ['tool_name'] } },
async a => {
  const deny = message => answer({ behavior: 'deny', message });
  if (a.tool_name !== 'WebFetch') return deny(`${a.tool_name} は使えません`);
  const u = String(a.input?.url || '');
  if (!/^https?:\/\//i.test(u)) return deny('読めるのは http / https のページだけです');
  let r, d;
  try {
    r = await fetch(`http://127.0.0.1:${core.PORT}/approval/request`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: TOKEN, role: process.env.EVOLPE_ROLE, url: u, prompt: a.input?.prompt }) });
    d = await r.json();
  } catch { return deny('アプリのサーバーにつながらないので、承認を聞けませんでした'); }
  if (!r.ok) return deny(d.error || '承認を聞けませんでした');
  return d.allow ? answer({ behavior: 'allow', updatedInput: a.input }) : deny(`${d.why}。このページは読まずに、検索の結果や分かっていることで進めてください`);
}, { roles: ['slides'] });
