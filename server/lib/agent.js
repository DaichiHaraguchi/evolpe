// チャットの相手: 利用者の PC に入っている Claude Code(改変なし・本人のログイン)を呼び出す
// - アプリはログイン情報に触れない。Claude Code 自身のログインをそのまま使う
// - Claude Code には、このアプリの MCP ツールのうち、役割(スライド作成支援 / 部品作成支援)の道具だけを渡す
// - Claude Code にもともとあるファイル操作・コマンドの道具は渡さない。部品作成支援がファイルを書けるのは、
//   サーバーが場所を確かめる道具(extensions/ の中だけ)を通すときだけ
const { spawn, execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');
const readline = require('readline');

// Claude Code の場所を探す(環境変数 → PATH → よくある場所 → VS Code 拡張機能に同梱のもの)
function findClaude() {
  const cands = [];
  const own = process.env.EVOLPE_CLAUDE || process.env.BRANCH_DECK_CLAUDE; // 以前の名前の設定も受け付ける
  if (own) cands.push(own);
  const exe = process.platform === 'win32' ? ['claude.exe', 'claude.cmd'] : ['claude'];
  for (const dir of (process.env.PATH || '').split(path.delimiter)) for (const e of exe) cands.push(path.join(dir, e));
  const home = os.homedir();
  cands.push(path.join(home, '.claude', 'local', 'claude'), path.join(home, '.local', 'bin', 'claude'),
    '/opt/homebrew/bin/claude', '/usr/local/bin/claude');
  for (const editor of ['.vscode', '.cursor', '.windsurf']) {
    const ext = path.join(home, editor, 'extensions');
    let dirs = [];
    try { dirs = fs.readdirSync(ext).filter(d => d.startsWith('anthropic.claude-code-')).sort().reverse(); } catch {}
    for (const d of dirs) for (const e of exe) cands.push(path.join(ext, d, 'resources', 'native-binary', e));
  }
  return cands.find(p => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;
}

// コマンドを実行して出力を返す(時間がかかりすぎたら止める)
function run(bin, args) {
  return new Promise(resolve => {
    execFile(bin, args, { cwd: os.tmpdir(), timeout: 15000 }, (err, stdout) => resolve({ err, stdout: String(stdout || '') }));
  });
}

// Claude Code が使える状態かを確かめる(見つかるか・起動できるか・ログインしているか)
// ログイン状態の出力にはメールアドレスなども含まれるので、必要な項目だけを返す
let statusCache = null;
async function checkStatus(force) {
  if (!force && statusCache && Date.now() - statusCache.at < 30000) return statusCache.value;
  const bin = findClaude();
  let value;
  if (!bin) value = { state: 'missing' };
  else {
    const v = await run(bin, ['--version']);
    if (v.err) value = { state: 'broken', path: bin };
    else {
      const version = v.stdout.trim().split(/\s/)[0];
      const a = await run(bin, ['auth', 'status', '--json']);
      let auth = null; try { auth = JSON.parse(a.stdout); } catch {}
      value = auth && auth.loggedIn
        ? { state: 'ready', version, method: auth.authMethod === 'claude.ai' ? 'subscription' : 'api', plan: auth.subscriptionType || null }
        : { state: 'login', version };
    }
  }
  statusCache = { at: Date.now(), value };
  return value;
}

// ツール呼び出しを、チャットに出す短い説明に(呼んだ時点では、うまくいったかはまだわからないので「…しています」)
const TOOL_TEXT = {
  get_page: 'ページの中身を確認しています',
  get_slide: 'スライドの中身を確認しています',
  view_slide: 'スライドの見た目を見ています',
  set_slide: 'スライドを書き換えています',
  add_slide: 'スライドを追加しています',
  remove_slide: 'スライドを削除しています',
  move_slide: 'スライドの順番を変えています',
  list_fonts: 'フォントの一覧を確認しています',
  list_parts: '部品の一覧を確認しています',
  get_part: '部品の中身を確認しています',
  get_app_help: '操作の一覧を確認しています',
  create_part: '部品を作っています',
  update_part: '部品を直しています',
  get_extension_guide: '拡張の説明書を読んでいます',
  list_extensions: '拡張の一覧を確認しています',
  read_extension_file: '拡張のファイルを読んでいます',
  write_extension_file: '拡張のファイルを書いています',
  list_extension_history: '拡張の前の版を確認しています',
  restore_extension_file: '拡張のファイルを前の版に戻しています',
  get_extension_errors: '拡張のエラーを確認しています',
  list_themes: 'テーマの一覧を確認しています',
  set_theme: 'テーマを切り替えています',
  create_theme: 'テーマを作っています',
  remember_preference: '好みを覚えています',
  list_preferences: '覚えている好みを確認しています',
  forget_preference: '好みを忘れています',
  get_overview: '全体を確認しています',
  WebSearch: 'ネットで調べています',
  WebFetch: 'ページを読んでいます(承認待ちのことがあります)',
  approve_tool: '承認を待っています',
  attach_slots: 'テーマの置き場所に合わせています',
  list_overlays: '重ねる飾りの一覧を確認しています',
  create_overlay: '重ねる飾りを作っています',
  connect: 'ページをつないでいます',
  disconnect: '矢印を外しています',
  label_arrow: '選択肢の名前を変えています',
  move_pages: 'ページの配置を整えています',
};
const toolName = name => name.replace(/^mcp__(evolpe|branch-deck)__/, '');
const toolText = name => (TOOL_TEXT[toolName(name)] || toolName(name)) + '…';

// Claude Code の最初の知らせ(system / init)から、EVOLPE の道具が使えない理由を作る。問題がなければ null
// - mcp_servers: [{ name, status }]。status は connected / failed / pending / needs-auth など
// - tools: AI に見えている道具の名前
const MCP_STATUS_TEXT = {
  failed: '起動に失敗しました',
  pending: '起動が間に合いませんでした(初めて開いた直後などは時間がかかります。もう一度送ってみてください)',
  'needs-auth': '認証が必要と言われました',
  disabled: '止められています(組織の管理された設定などで、MCP サーバーが禁止されている可能性があります)',
};
function mcpProblem(init, allowedTools) {
  const list = Array.isArray(init.mcp_servers) ? init.mcp_servers : null;
  if (!list) return null; // 知らせの形が違う版では確かめない
  const s = list.find(x => x && x.name === 'evolpe');
  if (!s) return 'EVOLPE の道具につながりませんでした: Claude Code が EVOLPE の MCP サーバーを読み込みませんでした(組織の管理された設定などで、MCP サーバーが禁止されている可能性があります)';
  if (s.status !== 'connected') {
    const ver = init.claude_code_version ? `(Claude Code ${init.claude_code_version})` : '';
    return `EVOLPE の道具につながりませんでした: EVOLPE の MCP サーバーの${MCP_STATUS_TEXT[s.status] || `状態が「${s.status}」でした`}${ver}`;
  }
  const seen = new Set(Array.isArray(init.tools) ? init.tools : []);
  const missing = (allowedTools || []).filter(t => !seen.has(t)).map(toolName);
  if (missing.length) return `EVOLPE の道具の一部が見えていません: ${missing.join(', ')}`;
  return null;
}

// MCP サーバーを、Claude Code と同じ命令・設定で数秒だけ起動して、すぐ終わってしまうならその理由を返す
// (Claude Code は、MCP サーバーが起動に失敗した理由を知らせてくれないため)
function probeMcp(o) {
  return new Promise(resolve => {
    let err = '', done = false;
    const finish = text => { if (done) return; done = true; clearTimeout(timer); try { p.kill(); } catch {} resolve(text); };
    let p;
    try {
      p = spawn(o.mcpCommand, o.mcpArgs, { cwd: os.tmpdir(), env: { ...process.env, ...o.mcpEnv }, stdio: ['pipe', 'ignore', 'pipe'] });
    } catch (e) { resolve('MCP サーバーを起動できませんでした: ' + e.message); return; }
    p.stderr.on('data', d => { err = (err + d).slice(-2000); });
    p.on('error', e => finish(`MCP サーバーを起動できませんでした: ${e.message}(${o.mcpCommand})`));
    p.on('exit', (code, signal) => {
      // Node のエラーは、最初の「…Error: …」の行に理由がある。なければ最後の数行
      const lines = err.split('\n').map(l => l.trim()).filter(Boolean);
      const last = (lines.find(l => /\b\w*Error\b:/.test(l)) || lines.slice(-3).join(' / ')).slice(0, 300);
      finish(`MCP サーバーがすぐに終わりました(${signal || 'code ' + code}): ${last || '理由の表示はありませんでした'}`);
    });
    // 数秒動き続けるなら、単独では起動できている(Claude Code が待ちきれなかった・止められたなど)
    const timer = setTimeout(() => finish('MCP サーバーは単独では起動できました。起動に時間がかかって間に合わなかったか、Claude Code の側で止められた可能性があります。もう一度送ってみてください'), 5000);
  });
}

// 選べるモデル(画面の「モデル」。これ以外は受け付けない)
const MODELS = ['fable', 'opus', 'sonnet', 'haiku'];

const allAgents = []; // 作ったチャットの相手すべて(AI が作業中かを調べるため)
const anyRunning = () => allAgents.some(a => a.running);

// アシスタントに渡してよい、もとからある道具(ネットで調べる・ページを読む)。ファイル・コマンドに触れるものは入れない
const SAFE_BUILTIN = ['WebSearch', 'WebFetch'];

class Agent {
  // opts: { mcpCommand, mcpArgs, mcpEnv, allowedTools, systemPrompt, workDir, onStart, onEnd, builtinTools, permissionTool }
  //   builtinTools: Claude Code にもとからある道具のうち、渡すもの(例: ['WebSearch', 'WebFetch'])。ファイル操作・コマンドは渡さない
  //   permissionTool: allowedTools にない道具を使おうとしたときに「使ってよいか」を聞く MCP の道具(利用者の承認。server/features/web-approval.js)
  constructor(opts) {
    allAgents.push(this);
    this.opts = opts;
    this.items = [];      // チャットの表示 [{ id, role: 'user'|'assistant'|'tool'|'error', text }]
    this.seq = 0;
    this.child = null;
    this.sessionId = null; // 会話を続けるための Claude Code のセッション
    this.calls = new Map(); // 道具を呼んだ id → 道具の名前(結果の表示に使う)
  }
  get running() { return !!this.child; }
  push(role, text) { this.items.push({ id: ++this.seq, role, text }); if (this.items.length > 500) this.items.shift(); }
  view() { return { running: this.running, items: this.items }; }

  reset() {
    if (this.child) throw new Error('返事を待っている間は会話をリセットできません');
    this.items = []; this.sessionId = null;
  }
  stop() { if (this.child) this.child.kill('SIGTERM'); }

  // model: 使うモデル(Claude Code の別名 fable / opus / sonnet / haiku)。省くと Claude Code の既定のモデル
  send(text, contextLine, model) {
    if (this.child) throw new Error('前の指示を実行中です');
    text = String(text || '').trim();
    if (!text) throw new Error('メッセージを入力してください');
    const bin = findClaude();
    this.push('user', text);
    if (!bin) {
      this.push('error', 'Claude Code が見つかりませんでした。インストールして、ターミナルで一度 `claude` を実行してログインしてください。');
      return;
    }
    const o = this.opts;
    const mcp = { mcpServers: { evolpe: { command: o.mcpCommand, args: o.mcpArgs, env: o.mcpEnv } } };
    const args = [
      '-p', (contextLine ? contextLine + '\n\n' : '') + text,
      '--output-format', 'stream-json', '--verbose',
      '--mcp-config', JSON.stringify(mcp), '--strict-mcp-config',
      // もとからある道具は、決めたもの(ネット検索など)だけ。ファイル操作やコマンド実行などは使わせない
      '--tools', (o.builtinTools || []).filter(t => SAFE_BUILTIN.includes(t)).join(','),
      '--allowedTools', ...o.allowedTools,    // このアプリの道具(と、承認なしで使ってよいもの)だけ許可
      // 許可していないものは: 承認の道具があればそれに聞く(利用者が決める)。なければ聞かずに断る
      ...(o.permissionTool ? ['--permission-prompt-tool', o.permissionTool] : ['--permission-mode', 'dontAsk']),
      '--setting-sources', '',                // 利用者自身の Claude Code の設定(フック・CLAUDE.md・許可など)を読み込まない
      '--append-system-prompt', typeof o.systemPrompt === 'function' ? o.systemPrompt() : o.systemPrompt, // 毎回作る(覚えた好みを入れるため)
    ];
    if (MODELS.includes(model)) args.push('--model', model);
    if (this.sessionId) args.push('--resume', this.sessionId);
    fs.mkdirSync(o.workDir, { recursive: true }); // プロジェクトの設定などを読み込まない、専用の作業場所
    const child = spawn(bin, args, { cwd: o.workDir, stdio: ['ignore', 'pipe', 'pipe'] });
    this.child = child;
    o.onStart && o.onStart();
    let stderr = '', gotResult = false;
    child.stderr.on('data', d => { stderr = (stderr + d).slice(-4000); });
    readline.createInterface({ input: child.stdout }).on('line', line => {
      let m; try { m = JSON.parse(line); } catch { return; }
      if (m.session_id) this.sessionId = m.session_id;
      // 最初の知らせ: EVOLPE の MCP サーバーにつながったか・道具が見えているかを確かめ、だめなら理由を出す
      if (m.type === 'system' && m.subtype === 'init') {
        const problem = mcpProblem(m, o.allowedTools);
        if (problem) {
          this.push('error', problem);
          // 起動に失敗したときは、同じ設定で MCP サーバーを自分で起動してみて、エラーの中身を出す
          const s = (m.mcp_servers || []).find(x => x && x.name === 'evolpe');
          if (s && s.status === 'failed') probeMcp(o).then(t => this.push('error', t));
        }
      }
      if (m.type === 'assistant' && m.message && Array.isArray(m.message.content)) {
        for (const c of m.message.content) {
          if (c.type === 'text' && c.text.trim()) this.push('assistant', c.text.trim());
          if (c.type === 'tool_use') { this.push('tool', toolText(c.name)); this.calls.set(c.id, toolName(c.name)); }
        }
      }
      // 道具の結果: うまくいかなかったときだけ、理由を短く出す(AI はこれを読んで直す)
      if (m.type === 'user' && m.message && Array.isArray(m.message.content)) {
        for (const c of m.message.content) {
          if (c.type !== 'tool_result' || !c.is_error) continue;
          const body = Array.isArray(c.content) ? c.content.map(x => x.text || '').join('\n') : String(c.content || '');
          const name = this.calls.get(c.tool_use_id);
          this.push('error', `うまくいきませんでした(${TOOL_TEXT[name] || name || '道具'}): ${body.trim().split('\n')[0].slice(0, 200)}`);
        }
      }
      if (m.type === 'result') {
        gotResult = true;
        if (m.is_error) this.push('error', m.result || 'エラーが起きました');
      }
    });
    child.on('error', e => { this.push('error', 'Claude Code を起動できませんでした: ' + e.message); });
    child.on('close', (code, signal) => {
      this.child = null;
      if (code !== 0) statusCache = null; // うまくいかなかったら、次は状態を確認し直す
      if (signal) this.push('error', '停止しました');
      else if (!gotResult && code !== 0) {
        const login = /log ?in|auth|credential/i.test(stderr);
        this.push('error', login
          ? 'Claude Code にログインしていないようです。ターミナルで `claude` を実行してログインしてください。'
          : 'Claude Code がエラーで終了しました: ' + (stderr.trim().split('\n').pop() || `code ${code}`));
      } else if (gotResult) this.push('done', '終わりました'); // 終わったことがわかるように
      o.onEnd && o.onEnd();
    });
  }
}

module.exports = { Agent, findClaude, checkStatus, MODELS, mcpProblem, probeMcp, anyRunning };
