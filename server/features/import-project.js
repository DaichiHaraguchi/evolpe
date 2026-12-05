// 機能: 別のプロジェクトのページを取り込む
// - 全体画面の「＋ プロジェクトから」(全部のページ)と、別のプロジェクトでコピーしたページの貼り付け(選んだページ)
// - ページ・矢印・スライドのほか、スライドで使っている部品(画像・動画はファイルも)を写す
// - 1回の操作なので、戻る(⌘Z)1回でまとめて消える(写した画像・動画のファイルはフォルダに残る)
const fs = require('fs');
const path = require('path');
const core = require('../core/deck');
const { deck, op, num } = core;
const projects = require('../lib/projects');
const slides = require('../lib/slides');
const store = require('../lib/store');
const fmt = require('../../public/js/shared/bd-format.mjs');

// 取り込める元: 最近のプロジェクトにある、今のものではないプロジェクトのフォルダ
function source(from) {
  if (typeof from !== 'string' || !projects.readConfig().recent.includes(from)) throw new Error('取り込む元のプロジェクトが見つかりません');
  if (from === core.currentProject()?.path) throw new Error('今開いているプロジェクトです');
  if (!store.isProjectDir(from)) throw new Error('このプロジェクトは以前の形式です。一度開いてから取り込んでください');
  return from;
}

// 使っている部品の定義を写す。画像・動画は、決まった名前のファイルだけを写す(フォルダの外は読み書きしない)
function copyParts(from, to, srcParts, refs) {
  for (const ref of new Set(refs)) {
    const def = srcParts[ref];
    if (!def || deck.parts[ref]) continue;
    try { fmt.checkPart(def); } catch { continue; }
    if (ref !== `${def.id}@${def.version}`) continue;
    if (def.scope === 'project') {
      const files = [def.file, def.poster].filter(Boolean);
      if (!files.every(rel => fmt.IMAGE_FILE.test(rel) || fmt.VIDEO_FILE.test(rel) || fmt.VIDEO_POSTER.test(rel))) continue;
      for (const rel of files) {
        const src = path.join(from, rel), dst = path.join(to, rel);
        if (fs.existsSync(dst) || !fs.existsSync(src)) continue;
        fs.mkdirSync(path.dirname(dst), { recursive: true });
        fs.copyFileSync(src, dst);
      }
    }
    const { origin, ...copy } = def;
    deck.parts[ref] = copy;
  }
}

// from = 元のプロジェクトのフォルダ。ids = 取り込むページ(なければ全部)
// x, y = 取り込んだページのまとまりの左上を置く位置(なければ元の位置のまま)
// 結果: 足したページの id の一覧
op('importProject', ({ from, ids, x, y }) => {
  const to = core.requireProject();
  const src = store.read(source(from));
  const only = Array.isArray(ids) ? new Set(ids.map(String)) : null;
  const nodes = src.nodes.filter(n => !only || only.has(n.id));
  if (!nodes.length) throw new Error('取り込むページがありません');
  copyParts(from, to, src.parts, nodes.flatMap(n => n.slides.flatMap(s => slides.partsUsed(s.html))));
  const xs = nodes.map(n => num(n.x) ?? 0), ys = nodes.map(n => num(n.y) ?? 0);
  const dx = num(x) === undefined ? 0 : num(x) - Math.min(...xs);
  const dy = num(y) === undefined ? 0 : num(y) - Math.min(...ys);
  return core.ops.addNodes({
    nodes: nodes.map((n, i) => ({ ref: n.id, title: n.title, x: xs[i] + dx, y: ys[i] + dy, slides: n.slides })),
    edges: (src.edges || []).filter(e => e && typeof e.from === 'string' && typeof e.to === 'string'),
  });
});
