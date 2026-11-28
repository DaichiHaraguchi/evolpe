// サーバーとのやり取り(変更の送信・定期的な読み込み)と、保存状態・エラーの表示
import { $, state, changed } from './state.js';

export async function api(op, args) {
  try {
    const r = await fetch('/api', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ op, args }),
    });
    const d = await r.json();
    if (!r.ok) { toast(d.error || 'エラー'); return null; }
    state.deck = d; changed(); showStatus(d);
    if (d.saveError) toast('保存できませんでした: ' + d.saveError);
    return d;
  } catch { toast('サーバーに接続できません'); return null; }
}

// AI 側の変更を拾うため、1秒ごとに最新の構成を読み込む
export async function poll() {
  if (state.drag) return; // 操作中は上書きしない
  try {
    const d = await (await fetch('/deck', { cache: 'no-store' })).json();
    showStatus(d);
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
