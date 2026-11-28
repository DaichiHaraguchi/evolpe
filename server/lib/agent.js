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
};
const toolName = name => name.replace(/^mcp__(evolpe|branch-deck)__/, '');
const toolText = name => (TOOL_TEXT[toolName(name)] || toolName(name)) + '…';

// 選べるモデル(画面の「モデル」。これ以外は受け付けない)
const MODELS = ['fable', 'opus', 'sonnet', 'haiku'];

class Agent {
  // opts: { mcpCommand, mcpArgs, mcpEnv, allowedTools, systemPrompt, workDir, onStart, onEnd }
  constructor(opts) {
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
      '--tools', '',                         // ファイル操作やコマンド実行などは使わせない
      '--allowedTools', ...o.allowedTools,    // このアプリのスライド用ツールだけ許可
      '--permission-mode', 'dontAsk',         // 許可していないものは聞かずに断る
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

module.exports = { Agent, findClaude, checkStatus, MODELS };
