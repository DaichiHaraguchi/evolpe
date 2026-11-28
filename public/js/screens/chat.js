// スライド編集画面の右のチャット: 指示を送ると、利用者の Claude Code が動く
// 役割は2つ(それぞれ別の会話。サーバーは役割ごとに別の道具・別の指示で起動する。server/features/assistant.js)
// - スライド作成支援: いま開いているスライドの中身を作る・直す
// - 部品作成支援: 部品と、アプリに足す機能(拡張)を作る
import { $ } from '../core/state.js';
import { toast } from '../core/api.js';
import { parse } from '../core/router.js';
import { selectedIds } from '../canvas/index.js';
import { reload as reloadParts } from './parts-panel.js';

let running = false, shownId = 0, role = 'slides';

// 役割ごとの説明と例(会話がまだないときに出す)・入力欄の例
const ROLES = {
  slides: {
    title: 'スライド作成支援',
    text: 'いま開いているスライドの中身を作る・直します(文章を書く、図や表を置く、レイアウトを整える など)。',
    examples: ['このスライドの要点を3つの箇条書きにして', '研究の流れを図にして'],
    placeholder: '例: このスライドの本文を、研究者向けにもっと詳しくして',
  },
  builder: {
    title: '部品作成支援',
    text: '新しい部品や、アプリに足す機能(ショートカット・ボタンなど)を作ります。作ったものは「拡張」に入ります(上のバーの「拡張」スイッチで使えます)。スライドの中身には触れません。',
    examples: ['研究室のロゴ風の丸いアイコンを作って', '⌘⇧K で今のスライドを複製できるようにして'],
    placeholder: '例: 星形の部品を作って(角の数を変えられるように)',
  },
};
// モデル: 役割ごとに選んで、このブラウザに覚える(空 = Claude Code の既定のモデル)
const modelKey = r => 'bd-chat-model-' + r;
function loadModel() {
  let v = ''; try { v = localStorage.getItem(modelKey(role)) || ''; } catch {}
  $('chatModel').value = ['fable', 'opus', 'sonnet', 'haiku'].includes(v) ? v : '';
}
$('chatModel').addEventListener('change', () => { try { localStorage.setItem(modelKey(role), $('chatModel').value); } catch {} });
$('chatModel').addEventListener('keydown', ev => ev.stopPropagation());

// 役割を切り替える(会話はそれぞれ残る)。部品タブの「AIで作成」や、拡張の一覧からも呼ばれる(bd:chat-role)
function setRole(r) {
  role = r === 'builder' ? 'builder' : 'slides';
  for (const b of $('chatRole').querySelectorAll('button')) b.classList.toggle('on', b.dataset.role === role);
  $('chatInput').placeholder = ROLES[role].placeholder;
  loadModel();
  $('chatLog').replaceChildren(); shownId = 0;
  refresh();
}
$('chatRole').addEventListener('click', ev => { const b = ev.target.closest('button[data-role]'); if (b) setRole(b.dataset.role); });
document.addEventListener('bd:chat-role', ev => setRole(ev.detail));
loadModel();
async function refresh() {
  const r0 = role; // 切り替えた直後に、前の役割の返事で描かないように
  try { const d = await (await fetch('/agent?role=' + r0, { cache: 'no-store' })).json(); if (r0 === role) draw(d); } catch {}
}

async function post(body) {
  const r0 = role;
  try {
    const r = await fetch('/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, role }) });
    const d = await r.json();
    if (!r.ok) { toast(d.error || 'エラー'); return; }
    if (r0 === role) draw(d);
  } catch { toast('サーバーに接続できません'); }
}

// 送信: いま開いているページ・スライドも一緒に伝える(「このスライド」が通じるように)
function send() {
  const text = $('chatInput').value.trim();
  if (!text || running) return;
  const r = parse();
  $('chatInput').value = '';
  post({ action: 'send', text, node: r.node, slide: r.slide, selected: selectedIds(), model: $('chatModel').value });
}

function draw(d) {
  if (running && !d.running) reloadParts(); // アシスタントが部品を作ったかもしれないので読み直す
  running = d.running;
  const log = $('chatLog');
  const last = d.items.length ? d.items[d.items.length - 1].id : 0;
  if (last < shownId || !d.items.length) { log.replaceChildren(); shownId = 0; } // リセットされた
  if (!d.items.length) {
    const p = document.createElement('p'); p.className = 'empty';
    const t = ROLES[role], b = document.createElement('b'); b.textContent = t.title;
    p.append(b, t.text + '\n\n例:\n' + t.examples.map(x => `「${x}」`).join('\n') + '\n\n(あなたの PC の Claude Code を使います)');
    log.append(p);
  }
  for (const it of d.items) {
    if (it.id <= shownId) continue;
    log.querySelector('.empty')?.remove();
    const m = document.createElement('div'); m.className = 'msg ' + it.role; m.textContent = it.text;
    log.append(m);
    shownId = it.id;
    log.scrollTop = log.scrollHeight;
  }
  // 返事を待っている間は、会話の一番下に点々を出す(終わったら消える)
  let w = log.querySelector('.waiting');
  if (!running) w?.remove();
  else {
    if (!w) {
      w = document.createElement('div'); w.className = 'msg waiting'; w.title = '作業しています(時間がかかることがあります)';
      w.append(document.createElement('i'), document.createElement('i'), document.createElement('i'));
    }
    if (log.lastElementChild !== w) { log.append(w); log.scrollTop = log.scrollHeight; } // 新しい行が来たときだけ一番下へ
  }
  $('chatState').textContent = running ? '作業しています…' : '';
  $('chatSend').textContent = running ? '停止' : '送信';
  $('chatSend').classList.toggle('stop', running);
  $('chatSend').disabled = !ready && !running;
  // ログインが切れたなどのエラーが出たら、状態を確認し直す
  const lastItem = d.items[d.items.length - 1];
  if (!running && lastItem && lastItem.role === 'error' && lastItem.id !== recheckedFor) {
    recheckedFor = lastItem.id; // 同じエラーで何度も確認しない
    checkAgent(true);
  }
}
let recheckedFor = 0;

// ---- Claude Code の状態(見つかるか・ログインしているか) ----
let ready = false, checkedOnce = false;
async function checkAgent(refresh) {
  const box = $('agentStatus'), t = $('agentText');
  t.textContent = 'Claude Code を確認しています…'; box.className = '';
  let s;
  try { s = await (await fetch('/agent/status' + (refresh ? '?refresh' : ''), { cache: 'no-store' })).json(); }
  catch { s = { state: 'offline' }; }
  ready = s.state === 'ready';
  box.className = ready ? 'ok' : 'warn';
  $('agentRecheck').hidden = ready;
  t.replaceChildren();
  const add = (...parts) => parts.forEach(p => t.append(p));
  const code = s => Object.assign(document.createElement('code'), { textContent: s });
  if (s.state === 'ready') {
    const how = s.method === 'subscription' ? `サブスク${s.plan ? `(${s.plan})` : ''}` : 'API キー';
    add(`Claude Code ${s.version} ・ ${how}でログイン済み`);
  } else if (s.state === 'login') {
    add('Claude Code にログインしていません。ターミナルで ', code('claude'), ' を実行し、表示に従ってログインしてから「再確認」を押してください(Claude の Pro 以上のプランが必要です)。');
  } else if (s.state === 'missing') {
    const a = Object.assign(document.createElement('a'), { href: 'https://code.claude.com/docs/en/setup', target: '_blank', rel: 'noopener', textContent: 'インストール方法' });
    add('Claude Code が見つかりません。', a, 'を見てインストールし、ターミナルで ', code('claude'), ' を実行してログインしてから「再確認」を押してください。');
  } else if (s.state === 'broken') {
    add('Claude Code を起動できませんでした(', code(s.path), ')。入れ直してから「再確認」を押してください。');
  } else {
    add('サーバーに接続できません。');
  }
  $('chatSend').disabled = !ready && !running;
}
$('agentRecheck').addEventListener('click', () => checkAgent(true));

// 返事を待っている間は細かく、それ以外はゆっくり様子を見る
async function poll() {
  if (!document.body.classList.contains('in-slide')) return setTimeout(poll, 1500);
  if (!checkedOnce) { checkedOnce = true; checkAgent(false); } // スライド編集画面を初めて開いたとき
  await refresh();
  setTimeout(poll, running ? 700 : 2000);
}

$('chatSend').addEventListener('click', () => (running ? post({ action: 'stop' }) : send()));
$('chatReset').addEventListener('click', () => post({ action: 'reset' }));
$('chatInput').addEventListener('keydown', ev => {
  ev.stopPropagation(); // 入力中のキーをスライド操作に使わない
  // Enter で送信(Shift+Enter は改行、日本語変換中の Enter は無視)
  if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); send(); }
});
poll();
