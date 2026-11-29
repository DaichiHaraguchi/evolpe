// チャット: 指示を送ると、利用者の Claude Code が動く
// 役割は3つ(それぞれ別の会話。サーバーは役割ごとに別の道具・別の指示で起動する。server/features/assistant.js)
// - スライド作成支援: いま開いているスライドの中身を作る・直す(スライド編集画面)
// - 部品作成支援: 部品と、アプリに足す機能(拡張)を作る(スライド編集画面)
// - 構成支援: 全体の見た目を揃える・ページをつなぐ。中身は変えない(全体画面の「✦ アシスタント」)
// 全体画面では 構成支援 / 部品作成支援、スライド編集画面では スライド作成支援 / 部品作成支援 を選べる
// チャットの欄は1つで、全体画面で開くときは #ovChat へ、スライド編集画面では #sedit へ移す
import { $, selIds } from '../core/state.js';
import { toast } from '../core/api.js';
import { parse } from '../core/router.js';
import { selectedIds } from '../canvas/index.js';
import { reload as reloadParts } from './parts-panel.js';

function inSlide() { return document.body.classList.contains('in-slide'); }
const screen = () => (inSlide() ? 'slide' : 'overview'); // 部品作成支援は、画面ごとに別の会話
let running = false, shownId = 0, role = 'slides', slideRole = 'slides', ovRole = 'layout'; // それぞれの画面で選んでいる役割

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
  layout: {
    title: '構成支援',
    text: 'プロジェクト全体を見て、見た目を揃えたり、ページのつなぎを整えたりします(位置・大きさ・色・フォント・テーマ、矢印、ページの配置)。文字やスライドの中身は変えません。ロゴなどの飾りを足した・消したときは、警告でお知らせします。',
    examples: ['取り込んだページのタイトルの位置と大きさを、最初のページに合わせて', '表紙から「研究A」と「研究B」に分かれるようにつないで'],
    placeholder: '例: 全部のページのタイトルを同じ位置・大きさに揃えて',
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
  role = ROLES[r] ? r : 'slides';
  if (inSlide()) { if (role !== 'layout') slideRole = role; }
  else if (role !== 'slides') ovRole = role;
  for (const b of $('chatRole').querySelectorAll('button')) b.classList.toggle('on', b.dataset.role === role);
  $('chatInput').placeholder = ROLES[role].placeholder;
  loadModel();
  $('chatLog').replaceChildren(); shownId = 0;
  refresh();
}
$('chatRole').addEventListener('click', ev => { const b = ev.target.closest('button[data-role]'); if (b) setRole(b.dataset.role); });
document.addEventListener('bd:chat-role', ev => setRole(ev.detail));

// ---- 置き場所(全体画面 / スライド編集画面)と役割 ----
const chatBox = $('chat'), sedit = $('sedit');
const ovOpen = () => document.body.classList.contains('ov-chat') && !inSlide();
let placedIn = null; // 最後に会話を出した画面
function place() {
  if (inSlide()) {
    if (chatBox.parentElement !== sedit) sedit.append(chatBox);
    if (role !== slideRole || placedIn !== 'slide') setRole(slideRole); // 画面が変わったら、同じ役割でも会話を読み直す
    placedIn = 'slide';
  } else if (ovOpen()) {
    if (chatBox.parentElement !== $('ovChat')) $('ovChat').append(chatBox);
    if (chatBox.classList.contains('parts')) $('tabChat').click(); // 部品タブを開いていたら、チャットに戻す
    if (role !== ovRole || placedIn !== 'overview') setRole(ovRole);
    placedIn = 'overview';
  }
}
new MutationObserver(place).observe(document.body, { attributes: true, attributeFilter: ['class'] });
$('ovChatBtn').addEventListener('click', () => {
  const open = !document.body.classList.contains('ov-chat');
  document.body.classList.toggle('ov-chat', open);
  try { localStorage.setItem('bd-ov-chat', open ? '1' : ''); } catch {}
});
try { if (localStorage.getItem('bd-ov-chat')) document.body.classList.add('ov-chat'); } catch {}
loadModel();
async function refresh() {
  const r0 = role; // 切り替えた直後に、前の役割の返事で描かないように
  try { const d = await (await fetch(`/agent?role=${r0}&screen=${screen()}`, { cache: 'no-store' })).json(); if (r0 === role) draw(d); } catch {}
}

async function post(body) {
  const r0 = role;
  try {
    const r = await fetch('/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...body, role, screen: screen() }) });
    const d = await r.json();
    if (!r.ok) { toast(d.error || 'エラー'); return; }
    if (r0 === role) draw(d);
  } catch { toast('サーバーに接続できません'); }
}

// 送信: いま開いているページ・スライドも一緒に伝える(「このスライド」が通じるように)
function send() {
  const text = $('chatInput').value.trim();
  if (!text || running) return;
  $('chatInput').value = '';
  if (!inSlide()) { post({ action: 'send', text, pages: selIds(), model: $('chatModel').value }); return; } // 全体画面: 選んでいるページを伝える
  const r = parse();
  post({ action: 'send', text, node: r.node, slide: r.slide, selected: selectedIds(), model: $('chatModel').value });
}

function draw(d) {
  if (running && !d.running) { // アシスタントが部品・テーマ・重ねる飾りを作ったかもしれないので読み直す
    reloadParts();
    document.dispatchEvent(new CustomEvent('bd:extensions-changed'));
    document.dispatchEvent(new CustomEvent('bd:agent-done')); // 拡張が増えた・直されたら、一覧で確かめてもらう(screens/extensions.js)
  }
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
    if (it.role === 'warn' && it.undo) { // 飾りを足した・消したときの警告: その指示を丸ごと戻せる
      const b = document.createElement('button'); b.textContent = '戻す';
      b.addEventListener('click', async () => {
        const r0 = role;
        try {
          const r = await fetch('/agent', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'undo', role: r0, item: it.id }) });
          const d = await r.json();
          if (!r.ok) { toast(d.error || '戻せませんでした'); return; }
          b.remove(); m.append('\n→ 戻しました'); // 画面のデータは、いつもの読み直し(1秒ごと)で新しくなる
        } catch { toast('サーバーに接続できません'); }
      });
      m.append(b);
    }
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
  if (!inSlide() && !ovOpen()) return setTimeout(poll, 1500);
  if (!checkedOnce) { checkedOnce = true; checkAgent(false); } // チャットを初めて開いたとき
  await refresh();
  if (running) await drawApprovals(); else document.querySelectorAll('#chatLog .approval').forEach(e => e.remove());
  setTimeout(poll, running ? 700 : 2000);
}

// ---- ページを読む前の承認(server/features/web-approval.js)。AI がページを読もうとすると、ここに出る ----
async function drawApprovals() {
  const r0 = role;
  let list;
  try { list = await (await fetch('/approvals?role=' + r0, { cache: 'no-store' })).json(); } catch { return; }
  if (r0 !== role) return;
  const log = $('chatLog'), ids = new Set(list.map(a => a.id));
  for (const el of log.querySelectorAll('.approval')) if (!ids.has(el.dataset.id)) el.remove();
  for (const a of list) {
    if (log.querySelector(`.approval[data-id="${a.id}"]`)) continue;
    const m = document.createElement('div'); m.className = 'msg approval'; m.dataset.id = a.id;
    const t = document.createElement('div'); t.textContent = 'このページを読んでもよいですか?';
    const u = document.createElement('div'); u.className = 'approval-url'; u.textContent = a.url;
    const why = document.createElement('div'); why.className = 'approval-why'; if (a.prompt) why.textContent = '読み取ること: ' + a.prompt;
    const row = document.createElement('div'); row.className = 'approval-row';
    const say = allow => async () => {
      row.querySelectorAll('button').forEach(b => { b.disabled = true; });
      try {
        const r = await fetch('/approval/answer', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: a.id, allow }) });
        if (!r.ok) toast((await r.json()).error || '答えを送れませんでした');
      } catch { toast('サーバーに接続できません'); }
      m.remove();
    };
    const yes = document.createElement('button'); yes.className = 'primary'; yes.textContent = '許可'; yes.addEventListener('click', say(true));
    const no = document.createElement('button'); no.textContent = '断る'; no.addEventListener('click', say(false));
    row.append(yes, no);
    m.append(t, u, why, row);
    log.insertBefore(m, log.querySelector('.waiting')); // 点々(作業中)の上に出す
    log.scrollTop = log.scrollHeight;
  }
}

$('chatSend').addEventListener('click', () => (running ? post({ action: 'stop' }) : send()));
$('chatReset').addEventListener('click', () => post({ action: 'reset' }));
$('chatInput').addEventListener('keydown', ev => {
  ev.stopPropagation(); // 入力中のキーをスライド操作に使わない
  // Enter で送信(Shift+Enter は改行、日本語変換中の Enter は無視)
  if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing && ev.keyCode !== 229) { ev.preventDefault(); send(); }
});
poll();
