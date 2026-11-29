// 土台: MCP(エージェントがこのアプリを操作する窓口)。stdio で JSON-RPC を1行1メッセージでやり取りする
// 機能(server/features/)は tool() で道具を登録する
const readline = require('readline');

const tools = [];          // [{ def: { name, description, inputSchema }, handler, roles }]
// def: MCP の道具の定義。handler(args) は文字列(または文字列の Promise)を返す
//   画像などを返すときは { content: [{ type: 'image', data: base64, mimeType }, { type: 'text', text }] } を返す
// roles: アプリ内のチャットのアシスタントのどの役割に使わせるか
//   'slides'  = スライド作成支援(スライドの中身)
//   'builder' = 部品作成支援(部品と拡張。書けるのは extensions/ の中だけ)
//   assistant: true は roles: ['slides'] と同じ(以前の書き方)
function tool(def, handler, { assistant = false, roles = assistant ? ['slides'] : [] } = {}) {
  if (tools.some(t => t.def.name === def.name)) throw new Error('同じ名前の道具がすでにあります: ' + def.name);
  tools.push({ def, handler, roles });
}
// その役割のアシスタントに許可する道具の名前
const assistantTools = (role = 'slides') => tools.filter(t => t.roles.includes(role)).map(t => t.def.name);

// アシスタント用に起動されたとき(EVOLPE_ROLE)は、その役割の道具だけを見せる・使わせる
// (--allowedTools の指定を間違えても、ほかの役割の道具は使えないように、二重に守る)
const ROLE = process.env.EVOLPE_ROLE || null;
const visible = () => (ROLE ? tools.filter(t => t.roles.includes(ROLE)) : tools);

function callTool(name, args) {
  const t = visible().find(x => x.def.name === name);
  if (!t) throw new Error('unknown tool: ' + name);
  return t.handler(args);
}

const SUPPORTED = ['2025-06-18', '2025-03-26', '2024-11-05'];
function start({ name, version }) {
  const send = o => process.stdout.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
  const rl = readline.createInterface({ input: process.stdin });
  // エージェントが終了したらサーバーも終了(ポートを空ける)。返事が残っていれば送り終えてから
  let pendingCalls = 0, stdinClosed = false;
  rl.on('line', line => {
    let m; try { m = JSON.parse(line); } catch { return; }
    if (m.id === undefined || !m.method) return; // 通知・応答は無視
    if (m.method === 'initialize') {
      const asked = m.params && m.params.protocolVersion;
      send({ id: m.id, result: {
        protocolVersion: SUPPORTED.includes(asked) ? asked : SUPPORTED[0],
        capabilities: { tools: {} },
        serverInfo: { name, version },
      } });
    } else if (m.method === 'ping') send({ id: m.id, result: {} });
    else if (m.method === 'tools/list') send({ id: m.id, result: { tools: visible().map(t => t.def) } });
    else if (m.method === 'tools/call') {
      pendingCalls++;
      Promise.resolve().then(() => callTool(m.params.name, m.params.arguments || {}))
        .then(r => send({ id: m.id, result: { content: r && Array.isArray(r.content) ? r.content : [{ type: 'text', text: String(r) }] } }))
        .catch(e => send({ id: m.id, result: { isError: true, content: [{ type: 'text', text: e.message }] } }))
        .finally(() => { pendingCalls--; if (stdinClosed && !pendingCalls) process.exit(0); });
    } else send({ id: m.id, error: { code: -32601, message: 'method not found' } });
  });
  // MCP として呼び出した側(Claude Code など)がつながりを閉じたら終わる(画面のサーバーも兼ねていたら、一緒に止まる)
  rl.on('close', () => { stdinClosed = true; if (!process.env.EVOLPE_NO_HTTP) console.error(`[${new Date().toLocaleString('ja-JP')}] MCP のつながりが閉じられたので終了します`); if (!pendingCalls) process.exit(0); });
}

module.exports = { tool, assistantTools, start };
