// 部品のアニメーション(出し方)の一覧。発表モードで部品を出すときと、編集画面のプレビューで使う
// 出し方 = 名前 → { label: 画面の名前, dirs: 方向を選べるか, duration: ミリ秒, frames(dir): Web Animations のキーフレーム }
// 拡張は registerAnim() で出し方を足せる(名前は bd-format の ANIM_NAME の形)。知らない名前は「表示」として扱う
export const ANIMS = new Map();
export function registerAnim(name, def) { ANIMS.set(name, def); }

export const DIR_LABELS = { left: '左から', right: '右から', top: '上から', bottom: '下から' };
// ワイプ: 指定した端から、見える範囲を広げていく
const WIPE_FROM = { left: 'inset(0 100% 0 0)', right: 'inset(0 0 0 100%)', top: 'inset(0 0 100% 0)', bottom: 'inset(100% 0 0 0)' };

registerAnim('appear', { label: '表示', frames: null });
registerAnim('fade', { label: 'フェード', duration: 500, frames: () => [{ opacity: 0 }, { opacity: 1 }] });
registerAnim('wipe', { label: 'ワイプ', dirs: true, duration: 600,
  frames: dir => [{ clipPath: WIPE_FROM[dir] || WIPE_FROM.left }, { clipPath: 'inset(0 0 0 0)' }] });

// 部品の箱(.bd-el)に出し方を付けて見せる
export function playAnim(box, name, dir) {
  box.style.visibility = '';
  const a = ANIMS.get(name);
  if (!a || !a.frames) return null; // 表示(知らない名前も)
  return box.animate(a.frames(dir), { duration: a.duration || 500, easing: 'ease-out' });
}
