// テーマ(プロジェクト全体のフォント・色)を画面に当てる。スライド編集画面の上のバーで切り替える
// - 色: プリセット色(var(--accent) など)の中身をテーマの色にする(bd-format の setThemeColors)。図形にも効く
// - フォント: 部品が自分でフォントを決めていなければ、テーマのフォント(CSS の --th-font-title / --th-font-body)
// - 文字の大きさ: s / m / l / xl の段階を、テーマの大きさに合わせる(slide-view の setThemeSizes)
// - ガワ: 全部のスライドの奥に描く飾り(slide-view の setThemeShell)。拡張の重ねる飾り(overlays/)も重ねる(setOverlayShells)
// テーマの中身はサーバー(server/lib/themes.js: 組み込み + 拡張の themes/*.json)
import { $, state, onChange, changed } from '../core/state.js';
import { api } from '../core/api.js';
import { setThemeColors, fontCss } from '../shared/bd-format.mjs';
import { setThemeSizes, setThemeShell, setOverlayShells } from '../shared/slide-view.js';

let themes = [], overlays = [], loaded = false, applied = null;

export async function reloadThemes() {
  try {
    [themes, overlays] = await Promise.all(['/themes', '/overlays'].map(async u => (await fetch(u, { cache: 'no-store' })).json()));
    loaded = true;
  } catch { return; }
  drawSelect();
  apply();
}
// 重ねる飾り: 読み込んでいる拡張の overlays/ のものを全部描く(オン・オフは拡張のスイッチ)
const onOverlays = () => overlays;
const current = () => themes.find(t => t.id === (state.deck.theme || 'default')) || themes.find(t => t.id === 'default') || { id: 'default', fonts: {}, sizes: {}, colors: {} };

// 今のテーマを当てる。変わったときだけ、スライドを描き直す
function apply() {
  if (!loaded) return;
  const t = current(), on = onOverlays(), sig = JSON.stringify([t.id, t.fonts, t.sizes, t.colors, t.shell, on.map(o => o.shell)]);
  if (sig === applied) return;
  applied = sig;
  setThemeColors(t.colors);
  setThemeSizes(t.sizes);
  setThemeShell(t.shell);
  setOverlayShells(on.map(o => o.shell));
  const root = document.documentElement.style;
  for (const [k, v] of [['--th-font-title', t.fonts.title], ['--th-font-body', t.fonts.body], ['--th-surface', t.colors.surface], ['--th-text', t.colors.text]]) {
    if (!v) root.removeProperty(k);
    else root.setProperty(k, k.startsWith('--th-font') ? fontCss(v) : v);
  }
  drawSelect();
  changed(); // 描いてあるスライドを、新しい色で描き直す(apply は同じテーマなら何もしないので、くり返さない)
}

function drawSelect() {
  const sel = $('themeSel');
  const cur = state.deck.theme || 'default';
  sel.replaceChildren(...themes.map(t => Object.assign(document.createElement('option'), { value: t.id, textContent: t.origin === 'extension' ? `${t.name}(拡張)` : t.name })));
  if (!themes.some(t => t.id === cur)) sel.append(Object.assign(document.createElement('option'), { value: cur, textContent: `${cur}(拡張がオフ)` }));
  sel.value = cur;
}

$('themeSel').addEventListener('change', () => api('setTheme', { id: $('themeSel').value }));
$('themeSel').addEventListener('keydown', ev => ev.stopPropagation());
// 拡張をオン・オフしたら、テーマの一覧も変わる
document.addEventListener('bd:extensions-changed', reloadThemes);
onChange(() => {
  if (!loaded) return;
  const cur = state.deck.theme || 'default';
  if (!themes.some(t => t.id === cur)) reloadThemes(); // 新しく作られたテーマかもしれない
  else apply();
});

reloadThemes();
