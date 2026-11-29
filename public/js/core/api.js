// サーバーとのやり取り(変更の送信・定期的な読み込み)と、保存状態・エラーの表示
import { $, state, changed } from './state.js';

// 行き違いで古い構成に戻さないための数(送った変更の数・返事を待っている数・画面に当てた一番新しい変更)
// - 変更の返事が順番どおりに届かないときは、古い返事を画面に当てない
// - 定期的な読み込みは、変更を送る前に出したものなら捨てる(変更より前の、古い構成のことがあるため)
let sent = 0, pending = 0, applied = 0;

export async function api(op, args) {
  const my = ++sent; pending++;
  try {
    const r = await fetch('/api', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ op, args }),
    });
    const d = await r.json();
    if (!r.ok) { toast(d.error || 'エラー'); return null; }
    if (my < applied) return d; // あとから送った変更の返事が先に届いていた(こちらは古い)
    applied = my;
    state.deck = d; changed(); showStatus(d);
    if (d.saveError) toast('保存できませんでした: ' + d.saveError);
    return d;
  } catch { toast('サーバーに接続できません'); return null; }
  finally { pending--; }
}

// AI 側の変更を拾うため、1秒ごとに最新の構成を読み込む
export async function poll() {
  if (state.drag) return; // 操作中は上書きしない
  if (pending) return; // 変更の返事を待っている間は読まない(返事のほうが新しい)
  const at = sent;
  try {
    const d = await (await fetch('/deck', { cache: 'no-store' })).json();
    showStatus(d);
    if (sent !== at) return; // 読んでいる間に変更を送った。この構成は古いことがあるので捨てる
    if (d.version !== state.deck.version) { state.deck = d; changed(); }
  } catch {
    $('status').className = 'off'; $('status').textContent = '未接続';
  }
}

function showStatus(d) {
  const s = $('status');
  if (d.saveError) { s.className = 'off'; s.textContent = '保存エラー'; s.title = d.saveError; }
  else { s.className = ''; s.textContent = '自動保存'; s.title = '変更は自動で保存されます'; }
}

let toastTimer;
export function toast(msg) {
  const t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), 2500);
}
