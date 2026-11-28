// テーマの一覧: 組み込み(本体)と、読み込んでいる拡張の themes/*.json
// テーマの id: 組み込みは名前だけ(default など)、拡張は「拡張の名前/ファイル名」(.json を除く)
const fs = require('fs');
const path = require('path');
const fmt = require('../../public/js/shared/bd-format.mjs');
const extensions = require('./extensions');

// 組み込みのテーマ(本体は最低限。ほかのテーマは拡張で足す)
const BUILTIN = [
  { id: 'default', name: '標準(ゴシック)', fonts: {}, sizes: {}, colors: {} },
  { id: 'mincho', name: '明朝', fonts: { title: 'Hiragino Mincho ProN', body: 'Hiragino Mincho ProN' }, sizes: {}, colors: {} },
];

const warned = new Set();
function list() {
  const out = BUILTIN.map(t => ({ ...t, origin: 'builtin' }));
  for (const e of extensions.loaded()) {
    let names = [];
    try { names = fs.readdirSync(path.join(e.dir, 'themes')).filter(n => /^[a-z0-9][a-z0-9-]{0,40}\.json$/.test(n)); } catch { continue; }
    for (const n of names) {
      try {
        const t = fmt.checkTheme(JSON.parse(fs.readFileSync(path.join(e.dir, 'themes', n), 'utf8')), `拡張「${e.name}」のテーマ ${n}`);
        out.push({ id: `${e.name}/${n.slice(0, -5)}`, ...t, origin: 'extension', ext: e.name });
      } catch (err) { if (!warned.has(err.message)) { warned.add(err.message); console.error(err.message); } } // 同じ知らせは1回だけ
    }
  }
  return out;
}
const find = id => list().find(t => t.id === id) || null;

// テーマを作る・直す: 拡張「my-themes」(作ったテーマ)の themes/<名前>.json に書く。同じ名前なら上書き
// 中身はフォント名と色だけ(checkTheme で確かめる)なので、スライド作成支援にも使わせてよい
const MY_THEMES = 'my-themes';
function save(name, theme) {
  name = String(name || '');
  if (!/^[a-z0-9][a-z0-9-]{0,40}$/.test(name)) throw new Error('テーマの名前(id)は、小文字の英数字とハイフンにしてください(例: lab-navy)');
  if (!extensions.canWriteOwn(MY_THEMES)) throw new Error('拡張を読み込んでいないので、テーマを作れません(上のバーの「拡張」をオンにしてください)');
  const t = fmt.checkTheme(theme);
  const dir = extensions.ownDir(MY_THEMES, '作ったテーマ', 'AI やあなたが作ったテーマ', 'themes');
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(t, null, 2) + '\n');
  return { id: `${MY_THEMES}/${name}`, ...t };
}

module.exports = { list, find, save, MY_THEMES };
