// 右側の「部品」タブ: 部品ライブラリ(組み込み + チャットで作ったもの)を見て、クリックかドラッグで置く
import { $, state, onChange, changed } from '../core/state.js';
import { elementEl, library } from '../shared/slide-view.js';
import { addPart, addText, addImageFile, addVideoFile, addTable } from '../canvas/index.js';
import { api, toast } from '../core/api.js';

let defs = [];

// ライブラリを読み込む(タブを開いたとき・アシスタントが部品を作ったあと)
export async function reload() {
  try { defs = await (await fetch('/parts', { cache: 'no-store' })).json(); } catch { return; }
  // 消した部品は外す(プロジェクトの部品は残す。置いた部品はプロジェクトの写しで表示が続く)
  const now = new Set(defs.map(d => `${d.id}@${d.version}`));
  for (const [ref, d] of library) if ((d.origin === 'builtin' || d.origin === 'user') && !now.has(ref)) library.delete(ref);
  for (const d of defs) library.set(`${d.id}@${d.version}`, d);
  draw();
}

// 並び: 追加(アップロード・テキスト・表・AIで作成)→ ライブラリ(組み込み・拡張)→ アップロード済み画像 → アップロード済み動画
// ライブラリとアップロード済みは、見出しを押すと折りたためる(開き閉じはこのブラウザに覚える)
let picking = null;      // 選んで消している最中の種類('image' / 'video')
let picked = new Set();  // 消すために選んだ部品(ref)
const COLLAPSE_KEY = 'bd-parts-collapsed';
let collapsed = new Set();
try { collapsed = new Set(JSON.parse(localStorage.getItem(COLLAPSE_KEY) || '[]')); } catch {}
function toggleSection(key) {
  collapsed.has(key) ? collapsed.delete(key) : collapsed.add(key);
  try { localStorage.setItem(COLLAPSE_KEY, JSON.stringify([...collapsed])); } catch {}
  draw();
}

function draw() {
  const q = $('partsSearch').value.trim().toLowerCase();
  const grid = $('partsGrid'); grid.replaceChildren();
  const hit = d => !q || [d.id, d.name, d.description].some(s => String(s || '').toLowerCase().includes(q));
  // 追加: 画像・動画をアップロードして置く、テキスト(文字だけの欄)、表
  grid.append(heading('追加'));
  grid.append(uploadCard('image'), uploadCard('video'), card('#text', 'テキスト', '文字だけの欄', null), card('#table', '表', '行と列の表(セルはダブルクリックで編集)', null), aiCard());
  // ライブラリ: 組み込みの部品(本体)と、拡張の部品(本体とは別に足したもの)
  for (const [key, title, origin] of [['builtin', 'ライブラリ: 組み込み', 'builtin'], ['ext', 'ライブラリ: 拡張', 'user']]) {
    const lib = defs.filter(d => d.origin === origin && hit(d));
    if (!lib.length && origin === 'user') continue;
    section(key, title, lib.length, null);
    if (!collapsed.has(key)) for (const d of lib) grid.append(card(`${d.id}@${d.version}`, d.name, d.ext ? `${d.description || d.name}(拡張「${d.ext}」)` : d.description, d));
  }
  // アップロード済み(このプロジェクトの画像・動画)
  const used = usedVersions();
  for (const [kind, title] of [['image', 'アップロード済み画像'], ['video', 'アップロード済み動画']]) {
    const list = Object.values(state.deck.parts || {}).filter(d => d.scope === 'project' && d.kind === kind && hit(d));
    if (!list.length) { if (picking === kind) { picking = null; picked.clear(); } continue; }
    section(kind, title, list.length, kind);
    if (collapsed.has(kind)) continue;
    for (const d of list) grid.append(card(`${d.id}@${d.version}`, d.name, d.description, d, used.has(d.id)));
  }
}
const heading = text => { const h = document.createElement('div'); h.className = 'phead'; h.textContent = text; return h; };
// 折りたためる見出し。kind があれば(アップロード済み)「選んで消す」のボタンを付ける
function section(key, title, count, kind) {
  const h = document.createElement('div'); h.className = 'phead fold';
  const t = document.createElement('button'); t.className = 'phead-toggle';
  t.textContent = `${collapsed.has(key) ? '▸' : '▾'} ${title}(${count})`;
  t.addEventListener('click', () => toggleSection(key));
  h.append(t);
  if (kind && !collapsed.has(key)) {
    const btn = (label, fn, cls = '') => { const b = document.createElement('button'); b.className = 'phead-btn ' + cls; b.textContent = label; b.addEventListener('click', fn); h.append(b); return b; };
    if (picking === kind) {
      const del = btn(`消す(${picked.size})`, removePicked, 'danger');
      del.disabled = !picked.size;
      btn('やめる', () => { picking = null; picked.clear(); draw(); });
    } else btn('選んで消す', () => { picking = kind; picked.clear(); draw(); }).title = '消すものを選ぶ(スライドで使っているものは選べません)';
  }
  $('partsGrid').append(h);
}
// スライドで使っている部品の版(id → 版の一覧)
function usedVersions() {
  const out = new Map();
  for (const n of state.deck.nodes || []) for (const s of n.slides) {
    for (const m of String(s.html).matchAll(/data-part="([a-z0-9-]+)@(\d+)"/g)) {
      if (!out.has(m[1])) out.set(m[1], new Set());
      out.get(m[1]).add(Number(m[2]));
    }
  }
  return out;
}
// プロジェクトの部品(画像)や、使っている部品の版が変わったら描き直す
let lastKeys = '';
onChange(() => {
  const keys = Object.keys(state.deck.parts || {}).join() + '|' + [...usedVersions()].map(([k, v]) => k + [...v]).join();
  if (keys !== lastKeys && !$('partsPanel').hidden) { lastKeys = keys; draw(); }
});

// 部品1つのカード(縮小した見本 + 名前)
function card(ref, name, desc, def, inUse = false) {
  const c = document.createElement('button'); c.className = 'pcard'; c.title = desc || name;
  const pickMode = def && def.scope === 'project' && picking === def.kind;
  c.draggable = !pickMode;
  const pv = document.createElement('div'); pv.className = 'pprev';
  const stage = document.createElement('div'); stage.className = 'sl pstage';
  if (def) {
    // 見本: 部品の既定の大きさを、縦横の比を保ったまま枠の 80% に収める
    const k = Math.min(80 / def.defaultSize.w, 80 / def.defaultSize.h);
    const w = def.defaultSize.w * k, h = def.defaultSize.h * k;
    const el = { kind: 'part', id: 'pv', part: ref, x: (100 - w) / 2, y: (100 - h) / 2, w, h, rot: 0,
      fill: def.style?.fill ?? 'none', stroke: def.style?.stroke ?? 'none', sw: (def.style?.sw ?? 0.2) * k / 2, vars: {}, data: {},
      content: def.textBox ? [{ text: 'Aa' }] : [] };
    stage.append(elementEl(el, 'pv-' + def.id));
  } else {
    const t = document.createElement('div'); t.className = 'ptext'; t.textContent = ref === '#table' ? '▦' : 'Aa';
    stage.append(t);
  }
  pv.append(stage);
  const label = document.createElement('span'); label.className = 'pname'; label.textContent = name;
  c.append(pv, label);
  // このプロジェクトで古い版を使っていれば「新しい版」の印
  const older = def && def.scope !== 'project' ? [...(usedVersions().get(def.id) || [])].filter(v => v < def.version) : [];
  if (older.length) { const b = document.createElement('span'); b.className = 'pbadge new'; b.textContent = '新しい版'; b.title = `このプロジェクトでは古い版(${older.map(v => 'v' + v).join('・')})を使っています`; c.append(b); }
  else if (def && def.origin === 'user') { const b = document.createElement('span'); b.className = 'pbadge'; b.textContent = '拡張'; c.append(b); }
  // 「…」のメニュー(作った部品の名前・削除、古い版の切り替え)
  const items = [];
  if (older.length) items.push(['このプロジェクトの古い版を、この版に切り替える', () => upgradeAll(def)]);
  if (def && def.origin === 'user') items.push(['名前を変える', () => rename(def)], ['ライブラリから消す', () => remove(def)]);
  if (items.length) {
    const m = document.createElement('span'); m.className = 'pmore'; m.textContent = '…'; m.title = 'この部品の操作'; m.setAttribute('role', 'button');
    m.addEventListener('click', ev => { ev.stopPropagation(); openMenu(m, items); });
    c.append(m);
  }
  if (def && def.scope === 'project' && inUse) { const b = document.createElement('span'); b.className = 'pbadge used'; b.textContent = '使用中'; c.append(b); }
  // 選んで消している最中: 押すと選ぶ/外す(スライドで使っているものは選べない)
  if (pickMode) {
    c.classList.add('picking');
    if (inUse) { c.classList.add('locked'); c.title = 'スライドで使っているので消せません(スライドから外すと消せます)'; }
    if (picked.has(ref)) c.classList.add('picked');
    c.addEventListener('click', () => {
      if (inUse) return;
      picked.has(ref) ? picked.delete(ref) : picked.add(ref);
      draw();
    });
    return c;
  }
  c.addEventListener('click', () => (def ? addPart(def) : ref === '#table' ? addTable() : addText()));
  c.addEventListener('dragstart', ev => { ev.dataTransfer.setData('application/x-bd-part', ref); ev.dataTransfer.effectAllowed = 'copy'; });
  return c;
}

// ---- 部品の管理 ----
async function post(path, body) {
  try {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const d = await r.json();
    if (!r.ok) { toast(d.error || 'できませんでした'); return null; }
    return d;
  } catch { toast('サーバーに接続できません'); return null; }
}
async function upgradeAll(def) {
  const d = await api('upgradeParts', { id: def.id });
  if (d) toast('このプロジェクトの「' + def.name + '」を新しい版に切り替えました(⌘Z で戻せます)');
}
async function rename(def) {
  const name = prompt('部品の名前', def.name);
  if (name === null || !name.trim() || name === def.name) return;
  if (await post('/parts/library', { action: 'rename', id: def.id, name })) reload();
}
async function remove(def) {
  if (!confirm(`「${def.name}」をライブラリから消しますか?\nすでにスライドに置いたものは、そのまま表示されます。`)) return;
  if (await post('/parts/library', { action: 'remove', id: def.id })) { toast('ライブラリから消しました'); reload(); }
}
// 選んだアップロード済みの画像・動画を消す(ファイルはプロジェクトのフォルダの .trash/ へ)
async function removePicked() {
  if (!picked.size) return;
  if (!confirm(`選んだ ${picked.size} 個を消します。\nファイルはプロジェクトのフォルダの .trash/ に移します(⌘Z では戻りません)。`)) return;
  const d = await post('/parts/remove-uploaded', { refs: [...picked] });
  if (!d) return;
  picking = null; picked.clear();
  state.deck = d.deck; changed();
  draw();
  toast(`${d.removed} 個を消しました`);
}
// 小さなメニュー(押したところの下に出す。ほかを押すと閉じる)
function openMenu(anchor, items) {
  document.querySelector('.pmenu')?.remove();
  const menu = document.createElement('div'); menu.className = 'pmenu';
  for (const [label, fn] of items) {
    const b = document.createElement('button'); b.textContent = label;
    b.addEventListener('click', () => { menu.remove(); fn(); });
    menu.append(b);
  }
  const r = anchor.getBoundingClientRect();
  Object.assign(menu.style, { top: r.bottom + 4 + 'px', right: Math.max(8, innerWidth - r.right) + 'px' });
  document.body.append(menu);
  setTimeout(() => document.addEventListener('pointerdown', ev => { if (!menu.contains(ev.target)) menu.remove(); }, { once: true }));
}

// 画像・動画をアップロードして置く(スライドへのドラッグや ⌘V の貼り付けでも置ける)
function uploadCard(kind) {
  const image = kind === 'image';
  const c = document.createElement('button'); c.className = 'pcard';
  c.title = image ? '画像ファイルを選んで置く(PNG / JPEG / GIF / WebP。スライドへのドラッグや ⌘V の貼り付けでも置けます)'
    : '動画ファイルを選んで置く(MP4(H.264 / AAC)/ WebM。500MB まで。スライドへのドラッグや ⌘V の貼り付けでも置けます)';
  const pv = document.createElement('div'); pv.className = 'pprev';
  const st = document.createElement('div'); st.className = 'sl pstage';
  const t = document.createElement('div'); t.className = 'ptext'; t.textContent = image ? '🖼' : '🎬';
  st.append(t); pv.append(st);
  const label = document.createElement('span'); label.className = 'pname'; label.textContent = image ? '画像をアップロード' : '動画をアップロード';
  c.append(pv, label);
  c.addEventListener('click', () => {
    const input = document.createElement('input');
    input.type = 'file'; input.accept = image ? 'image/png,image/jpeg,image/gif,image/webp' : 'video/mp4,video/webm'; input.multiple = true;
    input.addEventListener('change', () => [...input.files].forEach((f, i) => (image ? addImageFile : addVideoFile)(f, { x: 50 + i * 3, y: 50 + i * 3 })));
    input.click();
  });
  return c;
}

// AIで作成: アシスタントのタブの「部品作成支援」に切り替えて、部品を頼む書き出しを入力欄に入れる(続きは利用者が書いて送る)
// 作った部品は、ライブラリの「拡張」(拡張 my-parts)に入る(アシスタントの create_part)
const AI_PROMPT = '次のような部品を作ってください(大きさや色をあとで調整できるように):\n';
function aiCard() {
  const c = document.createElement('button'); c.className = 'pcard';
  c.title = 'アシスタントに頼んで、新しい部品を作る(作った部品はライブラリの「拡張」に入ります)';
  const pv = document.createElement('div'); pv.className = 'pprev';
  const st = document.createElement('div'); st.className = 'sl pstage';
  const t = document.createElement('div'); t.className = 'ptext'; t.textContent = '✨';
  st.append(t); pv.append(st);
  const label = document.createElement('span'); label.className = 'pname'; label.textContent = 'AIで作成';
  c.append(pv, label);
  c.addEventListener('click', () => {
    tab(false);
    document.dispatchEvent(new CustomEvent('bd:chat-role', { detail: 'builder' })); // 部品作成支援に切り替える
    const input = $('chatInput');
    if (!input.value.trim()) input.value = AI_PROMPT;
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
  });
  return c;
}

// タブの切り替え(アシスタント / 部品)
function tab(parts) {
  $('chat').classList.toggle('parts', parts);
  $('partsPanel').hidden = !parts;
  $('tabParts').classList.toggle('on', parts);
  $('tabChat').classList.toggle('on', !parts);
  if (parts) reload();
}
$('tabChat').addEventListener('click', () => tab(false));
$('tabParts').addEventListener('click', () => tab(true));
reload(); // 部品の見本や、ライブラリの部品を描くために最初に一度読んでおく

$('partsSearch').addEventListener('input', draw);
$('partsSearch').addEventListener('keydown', ev => ev.stopPropagation());
