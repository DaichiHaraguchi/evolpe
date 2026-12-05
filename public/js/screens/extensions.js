// 拡張(…/EVOLPE/extensions/)の読み込み: 起動したときは常に拡張なし。上のバーの「拡張」スイッチでオン・オフする
// - 拡張には、本体の登録の仕組みを app としてまとめて渡す(拡張は本体のファイルを直接読み込まない)
// - 拡張の中のエラーは、その拡張だけで止めて知らせる(本体は止めない)
// - 部品(parts/)はサーバーが部品ライブラリに加える。ここでは扱わない
import { $, state, changed, selIds } from '../core/state.js';
import { toast } from '../core/api.js';
import { parse } from '../core/router.js';
import * as canvas from '../canvas/index.js';
import { button, tbtn, select, segmented, numInput, colorButton } from '../canvas/widgets.js';
import { ANIMS } from '../shared/anim.js';
import { partKinds } from '../shared/slide-view.js';
import { PART_KIND } from '../shared/bd-format.mjs';
import { reload as reloadParts } from './parts-panel.js';

async function post(body) {
  const r = await fetch('/extensions', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
  const d = await r.json();
  if (!r.ok) throw new Error(d.error || 'できませんでした');
  return d;
}
const fetchList = async () => (await fetch('/extensions', { cache: 'no-store' })).json();

// 起動時(ページを開いたとき): 拡張がオンなら(ページの再読み込みなど)main.js を動かす。サーバーの起動直後は必ずオフ
let on = false;
export async function init() {
  let d;
  try { d = await fetchList(); } catch { return; }
  setOn(d.session.load);
  if (on) { await loadAll(d.extensions); askIfChanged(d); }
}
// 直された・新しく増えた画面の機能(main.js)があれば、一覧を開いて確かめてもらう(確かめるまでは動かさない)
const needsCheck = d => d.extensions.some(e => e.main && e.enabled && e.changed);
function askIfChanged(d) { if (on && needsCheck(d)) showDialog(); }
// アシスタントが作り終えたとき: 拡張が増えた・直されたかもしれない(データだけのものは、もう使われている)
document.addEventListener('bd:agent-done', async () => {
  if (!on) return;
  let d; try { d = await fetchList(); } catch { return; }
  await loadAll(d.extensions);
  askIfChanged(d);
});
function setOn(v) {
  on = !!v;
  const b = $('extBtn');
  b.classList.toggle('on', on);
  b.setAttribute('aria-checked', String(on));
  $('extLabel').textContent = on ? '拡張 オン' : '拡張 オフ';
  b.title = on ? '拡張を読み込んでいます(押すとオフ。本体だけに戻る)' : '本体だけで動いています(押すと拡張を読み込む)';
}

// スイッチ: オフ → オン(新しく増えた・直された画面の機能があれば、先に一覧で確かめてもらう)/ オン → オフ
async function toggle() {
  if (on) return turnOff();
  let d;
  try { d = await fetchList(); } catch { return toast('サーバーに接続できません'); }
  if (d.extensions.some(e => e.main && e.enabled && e.changed)) return showDialog();
  turnOn();
}
async function turnOn() {
  let r; try { r = await post({ action: 'decide', load: true }); } catch (err) { return toast(err.message); }
  document.querySelector('.ext-dialog')?.remove();
  setOn(true); reloadParts(); notify(); loadAll(r.extensions);
  toast('拡張をオンにしました');
}
async function turnOff() {
  try { await post({ action: 'decide', load: false }); } catch (err) { return toast(err.message); }
  // 動かした main.js が登録したもの(ボタン・キーなど)を外して、本体だけに戻す(リロードしない)
  for (const name of [...started.keys()]) unload(name);
  redraw();
  document.querySelector('.ext-dialog')?.remove();
  setOn(false); reloadParts(); notify();
  toast('拡張をオフにしました(本体だけで動いています)');
}

// 拡張のオン・オフが変わったことを、ほかの画面(テーマの一覧など)に知らせる
const notify = () => document.dispatchEvent(new CustomEvent('bd:extensions-changed'));

// ---- main.js を動かす・外す(リロードなし) ----
// started: 拡張の名前 → { hash: 動かしている版, dispose: 登録したものを全部外す }
// 拡張は app の窓口だけを使う決まりなので、窓口で登録したもの(ボタン・キー・設定欄・描き方など)は、アプリが外せる
const started = new Map();
let kindsChanged = false; // 部品の描き方が増えた・減ったら、描き直す
async function loadAll(list) {
  for (const e of list) {
    const cur = started.get(e.name);
    // オフにした・消した・確かめていない版になった → 外す
    if (cur && (!e.main || !e.enabled || cur.hash !== e.hash)) unload(e.name);
    if (!e.main || !e.enabled || e.changed || started.has(e.name)) continue; // 確かめていない版(直された・新しく増えた)は動かさない
    const app = appFor(e);
    started.set(e.name, { hash: e.hash, dispose: app.dispose });
    try {
      const mod = await import(`/ext/${encodeURIComponent(e.name)}/main.js?v=${e.hash}`);
      if (typeof mod.default !== 'function') throw new Error('main.js は export default function (app) { … } の形にしてください');
      await mod.default(app.api);
    } catch (err) { report(e, err); }
  }
  for (const name of [...started.keys()]) if (!list.some(e => e.name === name)) unload(name); // 消された拡張
  redraw();
}
function unload(name) {
  const cur = started.get(name);
  if (!cur) return;
  started.delete(name);
  try { cur.dispose(); } catch (err) { console.error(err); }
  kindsChanged = true;
}
// 開いている画面を描き直す(増えた・外した描き方やボタンを反映する)
function redraw() {
  if (!kindsChanged) return;
  kindsChanged = false;
  changed();
  if (document.body.classList.contains('in-slide')) { try { canvas.render(); } catch {} } // 設定欄・下のボタンも描き直す
}
function report(e, err, kind = 'error') {
  console.error(`拡張「${e.title}」:`, err);
  // 部品作成支援が読んで直せるように、サーバーに記録する(get_extension_errors)
  fetch('/extensions/error', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ name: e.name, message: (kind === 'op' ? '[操作が断られた] ' : '') + String(err?.message || err), stack: String(err?.stack || '') }) }).catch(() => {});
  toast(kind === 'op' ? `拡張「${e.title}」の操作が断られました: ${err.message || err}` : `拡張「${e.title}」でエラーが起きました(この拡張は止めました): ${err.message || err}`);
}

// 拡張に渡す窓口。登録した関数の中でエラーが起きても、本体は止めない
function appFor(e) {
  let broken = false;
  const undo = []; // 登録したものを外す関数(dispose で新しい順に呼ぶ)
  const track = off => { if (typeof off === 'function') undo.push(off); return off; };
  // 表(部品の描き方・アニメーション)に登録する。外すときは、前に入っていたもの(本体や別の拡張)に戻す
  const setIn = (map, key, val) => {
    const had = map.has(key), prev = map.get(key);
    map.set(key, val);
    track(() => { if (map.get(key) !== val) return; if (had) map.set(key, prev); else map.delete(key); });
  };
  // 拡張の関数を包む: 中でエラー(非同期の失敗も)が起きたら、その拡張だけ止めて知らせ、記録する
  const fail = err => { if (err?.bdOp) return; broken = true; report(e, err); };
  const safe = (fn, fallback) => (...a) => {
    if (broken) return fallback;
    try {
      const r = fn(...a);
      if (r && typeof r.then === 'function') { r.catch(fail); return fallback === undefined ? r : fallback; }
      return r;
    } catch (err) { fail(err); return fallback; }
  };
  // 上のバーにボタンを置く(slot = 置き場所の要素)。押したときの関数も包む。ボタンを返す(文字を変えるなどに使える)
  const toolbarButton = slot => (label, fn, title) => {
    const b = document.createElement('button'); b.textContent = String(label); if (title) b.title = String(title);
    b.dataset.ext = e.name;
    b.addEventListener('click', safe(fn));
    $(slot).append(b);
    track(() => b.remove());
    return b;
  };
  // 本体の操作を呼ぶ: うまくいけば新しい構成を返す。断られたら理由をエラーとして投げる(記録もするので、部品作成支援が読める)
  const op = async (name, args) => {
    let r, d;
    try {
      r = await fetch('/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ op: name, args }) });
      d = await r.json();
    } catch { throw Object.assign(new Error('サーバーに接続できません'), { bdOp: true }); }
    if (!r.ok) { const err = Object.assign(new Error(`${name}: ${d.error || 'できませんでした'}`), { bdOp: true }); report(e, err, 'op'); throw err; }
    state.deck = d; changed();
    return JSON.parse(JSON.stringify(d));
  };
  const api = {
    name: e.name,
    // 編集画面(スライドの上の部品の編集)。public/js/canvas/features/README.md と同じ使い方
    editor: {
      addSection: (order, fn) => { track(canvas.addSection(order, safe(fn))); },   // 設定欄にまとまりを足す fn(list, one, ui)
      addAction: (order, fn) => { track(canvas.addAction(order, safe(fn, null))); }, // 設定欄の下のボタン fn(list) → ボタン or null
      onKey: fn => { track(canvas.onKey(safe(fn, false))); },                         // キー fn(ev, { mod, key }) → 使ったら true
      onRender: fn => { track(canvas.onRender(safe(fn))); },                          // スライドを描いたあと
      addToolbarButton: toolbarButton('sbarExt'),                         // スライド編集画面の上のバーにボタン (label, fn, title) → ボタン
      selected: () => canvas.selected(),                                  // 選んでいる部品
      update(fn) { for (const el of canvas.selected()) fn(el); canvas.render(); canvas.commit(); }, // 選んでいる部品を変えて保存
    },
    // 構成(ページ・スライド)を読む・本体の操作を呼ぶ。操作はサーバーが必ず確かめる。1回の操作 = ⌘Z 1回分
    deck: {
      get: () => JSON.parse(JSON.stringify(state.deck)),                  // { nodes: [{ id, title, slides: [{ id, html }] }], edges, … } の写し
      where: () => { const r = parse(); return { mode: r.mode || 'overview', node: r.node || null, slide: r.slide || null }; }, // いま開いている場所
      op,                                                                 // 本体の操作(addSlide・setSlide・moveSlide など。docs/extensions.md)。断られたらエラー
    },
    // 全体画面(ページと矢印)
    overview: {
      addToolbarButton: toolbarButton('barExt'),                          // 全体画面の上のバーにボタン (label, fn, title) → ボタン
      selected: () => selIds(),                                           // 全体画面で選んでいるページの id の一覧
    },
    anims: { register: (name, def) => { setIn(ANIMS, name, def); } },     // アニメーションの出し方(shared/anim.js)
    // 部品の描き方を足す: kind が x- で始まる部品を、render({ el, def, box, text, media }) で box の中に描く
    // text = 部品の文字の欄の中身(書式を除いた文字)。media = 'poster'(縮小表示)/ 'still'(編集画面)/ 'play'(発表)
    parts: {
      registerKind(kind, def) {
        if (!PART_KIND.test(String(kind))) throw new Error('部品の種類の名前は x- で始まる小文字の英数字とハイフンにしてください(例: x-latex)');
        if (typeof def?.render !== 'function') throw new Error('registerKind には { render({ el, def, box, text, media }) { … } } を渡してください');
        setIn(partKinds, kind, { render: args => { if (broken) throw new Error('この拡張は止まっています'); try { return def.render(args); } catch (err) { report(e, err); throw err; } } });
        kindsChanged = true;
      },
    },
    ui: { button, tbtn, select, segmented, numInput, colorButton },       // 設定欄の入力の部品(canvas/widgets.js)
    toast,
  };
  // 外す: この拡張が窓口で登録したものを全部外す。外したあとに残った関数(タイマーなど)が呼ばれても、何もしない(broken)
  const dispose = () => { broken = true; for (const off of undo.reverse()) { try { off(); } catch {} } undo.length = 0; };
  return { api, dispose };
}

// ---- 一覧の画面(スイッチの右の「▾」。オンにするとき、確かめてほしいものがあるときにも出す) ----
// オフのとき: 拡張の一覧と「読み込む」。オンのとき: 一覧(拡張ごとのオン・オフ)と「拡張をオフにする」
export async function showDialog() {
  let d;
  try { d = await fetchList(); } catch { return toast('サーバーに接続できません'); }
  const loading = d.session.load;
  document.querySelector('.ext-dialog')?.remove();
  const wrap = document.createElement('div'); wrap.className = 'ext-dialog';
  wrap.addEventListener('pointerdown', ev => { if (ev.target === wrap) wrap.remove(); });
  const box = document.createElement('div'); box.className = 'ext-box';
  const h = document.createElement('h2'); h.textContent = loading ? '拡張(オン)' : '拡張を読み込みますか?';
  const note = document.createElement('p'); note.className = 'ext-note';
  note.textContent = loading
    ? 'チェックを外した拡張は、すぐに使わなくなります(リロードは要りません)。直された・新しく増えた画面の機能は、「この版を読み込む」で確かめてから使います。'
    : '拡張は、本体とは別に足した部品や機能です。アプリを起動したときは、いつも本体だけで動きます。新しく増えた・直されたものがあれば、中身を確かめてから読み込んでください。';
  const list = document.createElement('div'); list.className = 'ext-list';
  for (const e of d.extensions) {
    const row = document.createElement('label'); row.className = 'ext-row';
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = e.enabled;
    // チェックを入れる・外す: すぐに読み込む・外す(リロードなし)。直された・新しく増えたものは、チェックを入れたら確かめたことにする
    cb.addEventListener('change', async () => {
      let r;
      try {
        if (cb.checked && e.changed) await post({ action: 'approve', name: e.name });
        r = await post({ action: 'enable', name: e.name, on: cb.checked });
      } catch (err) { toast(err.message); cb.checked = !cb.checked; return; }
      reloadParts(); notify();
      if (loading) { await loadAll(r.extensions); showDialog(); }
    });
    const t = document.createElement('div');
    const name = document.createElement('b'); name.textContent = e.title;
    const tags = [e.parts ? `部品 ${e.parts}` : '', e.themes ? `テーマ ${e.themes}` : '', e.overlays ? `重ねる飾り ${e.overlays}` : '', e.main ? '画面の機能あり' : '', e.changed === 'new' ? '新しく増えた' : e.changed ? '直された' : ''].filter(Boolean);
    const meta = document.createElement('span'); meta.className = 'ext-meta'; meta.textContent = [e.name, ...tags].join(' ・ ');
    if (e.changed) meta.classList.add('warn');
    const desc = document.createElement('div'); desc.className = 'ext-desc'; desc.textContent = e.description;
    t.append(name, meta, desc);
    // 直された・新しく増えた画面の機能: 中身を確かめてから、この版を読み込む(リロードなし)
    if (loading && e.main && e.enabled && e.changed) {
      const go = document.createElement('button'); go.type = 'button'; go.className = 'ext-export ext-approve';
      go.textContent = 'この版を読み込む';
      go.title = '直された・新しく増えた画面の機能(main.js)を読み込みます。作った人や AI が分かっているものだけにしてください';
      go.addEventListener('click', async ev => {
        ev.preventDefault(); ev.stopPropagation();
        let r; try { await post({ action: 'approve', name: e.name }); r = await fetchList(); } catch (err) { return toast(err.message); }
        await loadAll(r.extensions);
        toast(`拡張「${e.title}」を読み込みました`);
        showDialog();
      });
      t.append(go);
    }
    // 書き出す: この拡張を1つのファイルにしてダウンロード(人に渡せる)
    const ex = document.createElement('button'); ex.type = 'button'; ex.className = 'ext-export'; ex.textContent = '書き出す…';
    ex.title = 'この拡張を1つのファイル(.evolpe-ext.json)にして、場所と名前を選んで保存します。人に渡すと「取り込む」で使えます';
    ex.addEventListener('click', ev => { ev.preventDefault(); ev.stopPropagation(); exportExt(e); });
    // 消す: フォルダを extensions/.trash/ に移す(戻せる)
    const rm = document.createElement('button'); rm.type = 'button'; rm.className = 'ext-export ext-remove'; rm.textContent = '消す';
    rm.title = 'この拡張を消します(extensions/.trash/ に移すので、あとで戻せます)';
    rm.addEventListener('click', async ev => {
      ev.preventDefault(); ev.stopPropagation();
      const what = [e.parts ? `部品 ${e.parts} 個` : '', e.themes ? `テーマ ${e.themes} 個` : '', e.overlays ? `重ねる飾り ${e.overlays} 個` : '', e.main ? '画面の機能' : ''].filter(Boolean).join('・');
      if (!confirm(`拡張「${e.title}」を消しますか?${what ? `\n(${what}も一緒に消えます)` : ''}\n\n消したものは extensions/.trash/ に移るので、あとで戻せます。`)) return;
      try { await post({ action: 'remove', name: e.name }); } catch (err) { return toast(err.message); }
      unload(e.name); redraw(); // 動かしていた main.js が登録したものを外す(リロードしない)
      reloadParts(); notify(); showDialog();
      toast(`拡張「${e.title}」を消しました`);
    });
    const acts = document.createElement('div'); acts.className = 'ext-acts'; acts.append(ex, rm);
    row.append(cb, t, acts);
    list.append(row);
  }
  if (!d.extensions.length) { const p = document.createElement('p'); p.className = 'ext-note'; p.textContent = '拡張はまだありません(AI に部品を作ってもらうと、拡張「my-parts」に入ります)。'; list.append(p); }
  const bar = document.createElement('div'); bar.className = 'ext-bar';
  const btn = (label, cls, fn) => { const b = document.createElement('button'); b.textContent = label; b.className = cls; b.addEventListener('click', fn); bar.append(b); };
  // AIで拡張を作る: アシスタントを「部品作成支援」にして開く(全体画面なら右のアシスタントを開く)
  btn('AIで拡張を作る', 'left', () => {
    wrap.remove();
    if (!document.body.classList.contains('in-slide')) document.body.classList.add('ov-chat');
    $('tabChat').click();
    document.dispatchEvent(new CustomEvent('bd:chat-role', { detail: 'builder' }));
    $('chatInput').focus();
  });
  btn('取り込む…', '', () => importFile(showDialog));
  if (loading) {
    btn('拡張をオフにする', '', turnOff);
    btn('閉じる', 'primary', () => wrap.remove());
  } else {
    btn('やめる', '', () => wrap.remove());
    btn('読み込む', 'primary', turnOn);
  }
  box.append(h, note, list, bar);
  wrap.append(box);
  document.body.append(wrap);
}

// ---- 書き出し(場所と名前を選んで保存する。選ぶ画面がないブラウザでは「ダウンロード」フォルダへ) ----
async function exportExt(e) {
  const suggestedName = `${e.name}.evolpe-ext.json`;
  const fetchText = async () => {
    const r = await fetch(`/extensions/export?name=${encodeURIComponent(e.name)}`, { cache: 'no-store' });
    const text = await r.text();
    if (!r.ok) throw new Error(JSON.parse(text).error || '書き出せませんでした');
    return text;
  };
  // 場所と名前を選ぶ画面は、ボタンを押した直後にしか開けないので、先に開く
  if (window.showSaveFilePicker) {
    let h;
    try {
      h = await window.showSaveFilePicker({ suggestedName, types: [{ description: '拡張のファイル', accept: { 'application/json': ['.json'] } }] });
    } catch (err) { if (err?.name === 'AbortError') return; return toast('保存できませんでした: ' + err.message); }
    try {
      const text = await fetchText();
      const w = await h.createWritable(); await w.write(text); await w.close();
      return toast(`拡張「${e.title}」を「${h.name}」に保存しました`);
    } catch (err) { return toast('保存できませんでした: ' + (err.message || 'サーバーに接続できません')); }
  }
  let text;
  try { text = await fetchText(); } catch (err) { return toast(err.message || 'サーバーに接続できません'); }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' })); a.download = suggestedName;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  toast(`拡張「${e.title}」を「ダウンロード」フォルダに「${suggestedName}」として保存しました`);
}

// ---- 取り込み(書き出したファイル .evolpe-ext.json を選ぶ) ----
function importFile(done) {
  const input = document.createElement('input'); input.type = 'file'; input.accept = '.json,application/json';
  input.addEventListener('change', async () => {
    const f = input.files[0]; if (!f) return;
    let bundle;
    try { bundle = JSON.parse(await f.text()); } catch { return toast('拡張のファイルとして読めません(.evolpe-ext.json を選んでください)'); }
    const hasMain = !!bundle?.files?.['main.js'];
    if (hasMain && !confirm(`拡張「${bundle.name}」には画面の機能(プログラム)が入っています。\n信用できる人から受け取ったものだけ取り込んでください。\n\n取り込みますか?(取り込んだあとはオフになっています。一覧でチェックを入れると使えます)`)) return;
    const send = async overwrite => {
      const r = await fetch('/extensions/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ bundle, overwrite }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.error || '取り込めませんでした');
      return d;
    };
    try {
      let d = await send(false);
      if (d.exists) {
        if (!confirm(`拡張「${d.name}」はもうあります。置き換えますか?(今のものは extensions/.trash/ に残ります)`)) return;
        d = await send(true);
      }
      reloadParts(); notify();
      toast(d.main ? `拡張「${d.name}」を取り込みました(オフになっています。一覧でチェックを入れると使えます)` : `拡張「${d.name}」を取り込みました`);
      done?.();
    } catch (err) { toast(err.message); }
  });
  input.click();
}

// 拡張の中で捕まえられなかったエラー(ボタンから呼んだ非同期の処理など)も、どの拡張のものかがわかれば記録する
const extOf = err => { const m = /\/ext\/([^/]+)\//.exec(String(err?.stack || '')); return m ? decodeURIComponent(m[1]) : null; };
function unhandled(err) {
  const name = extOf(err);
  if (!name || err?.bdOp) return; // 操作が断られたものは、もう記録している
  report({ name, title: name }, err);
}
window.addEventListener('error', ev => unhandled(ev.error));
window.addEventListener('unhandledrejection', ev => { if (ev.reason?.bdOp || extOf(ev.reason)) ev.preventDefault(); unhandled(ev.reason); });

$('extBtn').addEventListener('click', toggle);
$('extList').addEventListener('click', () => showDialog());
