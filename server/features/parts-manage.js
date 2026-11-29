// 機能: 部品の管理
// - 新しい版への切り替え(選んだ部品 / スライド / ページ / プロジェクト全部)。置いた側の data-part を書き換える
// - アップロード済みの画像・動画を、選んで消す(プロジェクトの .trash/ へ移す)
// - 作った部品(ライブラリ)の削除・名前の変更
// - 画像・動画の部品を、別のプロジェクトから写す(コピーして貼り付けたとき)
const fs = require('fs');
const path = require('path');
const core = require('../core/deck');
const { deck, partCtx } = core;
const { op } = core;
const { post } = require('../core/http');
const parts = require('../lib/parts');
const slides = require('../lib/slides');
const projects = require('../lib/projects');
const fmt = require('../../public/js/shared/bd-format.mjs');

// ---- 新しい版への切り替え ----
// node・slide・ids で範囲を絞る(なければプロジェクト全部)。id があればその部品だけ
// 設定が新しい版に合わない部品は、切り替えずにそのままにする
op('upgradeParts', ({ node, slide, ids, id }) => {
  let changed = 0, skipped = 0;
  const only = Array.isArray(ids) ? new Set(ids.map(String)) : null;
  for (const n of deck.nodes) {
    if (node && n.id !== String(node)) continue;
    for (const s of n.slides) {
      if (slide && s.id !== String(slide)) continue;
      const { elements } = fmt.readSlide(s.html, ref => partCtx.getPart(ref));
      let touched = false;
      for (const el of elements) {
        if (!el.part || (only && !only.has(el.id))) continue;
        const r = fmt.splitRef(el.part);
        if (!r || (id && r.id !== String(id))) continue;
        const latest = parts.find(r.id);
        if (!latest || latest.version <= r.version) continue;
        const was = el.part;
        el.part = `${latest.id}@${latest.version}`;
        // 新しい版で読めるか(設定の名前・値が合うか)を確かめる
        if (fmt.readSlide(fmt.writeSlide([el]), ref => partCtx.getPart(ref)).errors.length) { el.part = was; skipped++; continue; }
        touched = true; changed++;
      }
      if (touched) slides.set(n, s.id, fmt.writeSlide(elements), partCtx);
    }
  }
  if (!changed && !skipped) throw new Error('新しい版のある部品はありません');
  return { changed, skipped };
});

// ---- アップロード済みの画像・動画を消す(部品タブで選んだもの) ----
// スライドで使っているものは消さない。ファイルはプロジェクトの .trash/ へ移す(戻る(⌘Z)では戻らない)
// ほかの部品も指しているファイルは残す
function removeUploaded(refs) {
  const dir = core.requireProject();
  if (!Array.isArray(refs) || !refs.length || refs.length > 500) throw new Error('消すものを選んでください');
  const used = new Set(deck.nodes.flatMap(n => n.slides.flatMap(s => slides.partsUsed(s.html))));
  const gone = [];
  for (const ref of refs.map(String)) {
    const d = deck.parts[ref];
    if (!d || d.scope !== 'project') continue;
    if (used.has(ref)) throw new Error(`「${d.name}」はスライドで使っているので消せません`);
    gone.push(d);
  }
  for (const d of gone) delete deck.parts[`${d.id}@${d.version}`];
  const keep = new Set(Object.values(deck.parts).flatMap(d => [d.file, d.poster]).filter(Boolean));
  const trash = path.join(dir, '.trash', new Date().toISOString().replace(/[:.]/g, '-'));
  for (const rel of gone.flatMap(d => [d.file, d.poster]).filter(Boolean)) {
    if (keep.has(rel) || !(fmt.IMAGE_FILE.test(rel) || fmt.VIDEO_FILE.test(rel) || fmt.VIDEO_POSTER.test(rel))) continue;
    const src = path.join(dir, rel);
    if (!fs.existsSync(src)) continue;
    fs.mkdirSync(path.dirname(path.join(trash, rel)), { recursive: true });
    fs.renameSync(src, path.join(trash, rel));
  }
  if (gone.length) core.changed();
  return gone.length;
}
post('/parts/remove-uploaded', ({ refs }) => ({ removed: removeUploaded(refs), deck: core.deckForGui() }));

// ---- 作った部品(ライブラリ)の削除・名前の変更 ----
post('/parts/library', ({ action, id, name, description }) => {
  if (action === 'remove') return { removed: parts.remove(String(id)) };
  if (action === 'rename') return { part: parts.rename(String(id), name, description) };
  throw new Error('unknown action: ' + action);
});

// ---- 画像・動画の部品を、別のプロジェクトから写す ----
// from = 写す元のプロジェクトのフォルダ(最近のプロジェクトにあるものだけ)。defs = 部品の定義
// ファイルの名前は決まった形(中身から作った名前)だけなので、フォルダの外は読み書きできない
post('/parts/import', ({ from, defs }) => {
  const dir = core.requireProject();
  if (typeof from !== 'string' || !projects.readConfig().recent.includes(from)) throw new Error('写す元のプロジェクトが見つかりません');
  if (!Array.isArray(defs) || defs.length > 50) throw new Error('部品の指定が正しくありません');
  let added = 0;
  for (const def of defs) {
    fmt.checkPart(def);
    if (def.scope !== 'project' || !['image', 'video'].includes(def.kind)) throw new Error('写せるのは画像・動画の部品だけです');
    const ref = `${def.id}@${def.version}`;
    if (deck.parts[ref]) continue;
    for (const rel of [def.file, def.poster].filter(Boolean)) {
      const src = path.join(from, rel), dst = path.join(dir, rel);
      if (fs.existsSync(dst)) continue;
      fs.mkdirSync(path.dirname(dst), { recursive: true });
      fs.copyFileSync(src, dst);
    }
    const { origin, ...copy } = def;
    deck.parts[ref] = copy;
    added++;
  }
  if (added) core.changed();
  return { added, deck: core.deckForGui() };
});
