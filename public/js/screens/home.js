// スタート画面: 新しいプロジェクトの作成(名前と保存場所)と、最近のプロジェクトを開く
import { $, state, changed } from '../core/state.js';
import { toast } from '../core/api.js';

let dir = null;      // 新しいプロジェクトを保存する場所
let shown = false;

async function action(body) {
  try {
    const r = await fetch('/project', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) { toast(d.error || 'エラー'); return null; }
    if (location.hash) history.replaceState(null, '', location.pathname); // 前のプロジェクトの画面(URL)は引き継がない
    state.deck = d.deck; changed();
    drawRecent(d.projects);
    return d;
  } catch { toast('サーバーに接続できません'); return null; }
}

// 構成が変わるたびに呼ばれる: プロジェクトを開いていなければスタート画面を出す
export function update() {
  if (state.deck.version === -1) return; // まだサーバーから読み込んでいない
  const p = state.deck.project;
  $('projBtn').textContent = p ? p.name : '';
  document.title = p ? `${p.name} - EVOLPE` : 'EVOLPE';
  if (!p && !shown) show();
  if (p) { $('home').hidden = true; shown = false; }
}

async function show() {
  shown = true;
  $('home').hidden = false;
  try {
    const d = await (await fetch('/projects', { cache: 'no-store' })).json();
    if (!dir) dir = d.defaultDir;
    drawRecent(d);
  } catch {}
  drawNew();
  $('newName').focus();
}

function drawNew() {
  const name = $('newName').value.trim();
  $('newDir').textContent = dir || '';
  $('newFile').textContent = (name || '(名前)') + '/'; // プロジェクトはフォルダ
  $('create').disabled = !name;
}

function drawRecent(d) {
  const ul = $('recent'); ul.replaceChildren();
  if (!d.recent.length) {
    const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'まだありません';
    ul.append(li);
  }
  for (const p of d.recent) {
    const li = document.createElement('li'); if (!p.exists) li.className = 'missing';
    const b = document.createElement('button'); b.className = 'open';
    const n = document.createElement('span'); n.className = 'name'; n.textContent = p.name;
    const s = document.createElement('span'); s.className = 'path'; s.textContent = p.exists ? p.path : '見つかりません: ' + p.path;
    s.title = p.path;
    b.append(n, s);
    b.addEventListener('click', () => p.exists ? action({ action: 'open', path: p.path }) : toast('ファイルが見つかりません'));
    li.append(b);
    if (!p.exists) {
      const f = document.createElement('button'); f.className = 'forget'; f.textContent = '一覧から消す';
      f.addEventListener('click', () => action({ action: 'forget', path: p.path }));
      li.append(f);
    }
    ul.append(li);
  }
}

async function create() {
  const name = $('newName').value.trim();
  if (!name) return;
  const d = await action({ action: 'create', name, dir });
  if (d) $('newName').value = '';
}

$('newName').addEventListener('input', drawNew);
$('newName').addEventListener('keydown', ev => {
  if (ev.key === 'Enter' && !ev.isComposing && ev.keyCode !== 229) create(); // 日本語変換中の Enter は無視
});
$('create').addEventListener('click', create);
$('pickDir').addEventListener('click', async () => {
  $('pickDir').disabled = true;
  const d = await action({ action: 'pickFolder', dir });
  $('pickDir').disabled = false;
  if (d && d.dir) { dir = d.dir.replace(/[\/\\]$/, ''); drawNew(); }
});
$('openOther').addEventListener('click', () => action({ action: 'pickAndOpen' }));
$('projBtn').addEventListener('click', () => action({ action: 'close' }));

// ---- アプリ(EVOLPE.app など)から起動したとき: 「EVOLPE を終了」を出す ----
// あわせて、サーバーにつながりっぱなしにする。タブをすべて閉じると、サーバーが自動で終わる(server/main.js)
fetch('/app-info', { cache: 'no-store' }).then(r => r.json()).then(d => {
  if (!d.launcher) return;
  $('homeQuit').hidden = false;
  new EventSource('/app/alive'); // 切れても、ブラウザが自分でつなぎ直す
  // タブを閉じるときだけ「閉じます」と知らせる(知らせなしに切れたとき = ブラウザがタブを止めた・スリープは、サーバーは終わらない)
  addEventListener('pagehide', ev => {
    if (ev.persisted) return; // 戻る・進むのために取っておかれるだけ(閉じていない)
    try { fetch('/app/bye', { method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' }, body: '{}' }); } catch {}
  });
}).catch(() => {});
$('appQuit').addEventListener('click', async () => {
  if (!confirm('EVOLPE を終了しますか?(作ったものは保存されています)')) return;
  try { await fetch('/app/quit', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' }); } catch {}
  const d = document.createElement('div'); d.className = 'quit-done';
  d.textContent = 'EVOLPE を終了しました。このタブは閉じてかまいません。もう一度使うときは、EVOLPE のアプリを開いてください。';
  document.body.append(d);
});
