// URL(# 以降)で今の画面を決める
//   #/edit/ページ/スライド  … スライド編集
//   #/slide/ページ/スライド … 発表(スライドの代わりに choice で選択肢スライド)
//   それ以外               … 全体画面(オーバービュー)
const enc = encodeURIComponent;
export const editHref = (n, s) => `#/edit/${enc(n)}` + (s ? `/${enc(s)}` : '');
export const slideHref = (n, s) => `#/slide/${enc(n)}` + (s ? `/${enc(s)}` : '');

export function parse(hash = location.hash) {
  const m = hash.match(/^#\/(edit|slide)\/([^/]+)(?:\/([^/]+))?$/);
  if (!m) return { mode: 'overview' };
  try {
    return { mode: m[1] === 'edit' ? 'edit' : 'present', node: decodeURIComponent(m[2]), slide: m[3] ? decodeURIComponent(m[3]) : null };
  } catch { return { mode: 'overview' }; }
}
