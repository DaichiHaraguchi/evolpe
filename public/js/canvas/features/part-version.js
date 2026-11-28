// 機能: 選んでいる部品を、ライブラリの新しい版に切り替える(設定欄の下のボタン)
// 切り替えはサーバーで行い(upgradeParts)、設定が新しい版に合わない部品はそのままにする。⌘Z で戻せる
import { S, addAction } from '../core.js';
import { button } from '../widgets.js';
import { api, toast } from '../../core/api.js';
import { library, getPart } from '../../shared/slide-view.js';
import { finishEdit } from '../text.js';

// ライブラリにある、その部品の一番新しい版の番号
export function latestVersion(id) {
  let v = 0;
  for (const d of library.values()) if (d.id === id && d.scope !== 'project' && d.version > v) v = d.version;
  return v;
}
const outdated = list => list.filter(e => {
  if (e.kind !== 'part') return false;
  const d = getPart(e.part), [id, ver] = String(e.part).split('@');
  return d && d.scope !== 'project' && latestVersion(id) > Number(ver);
});

addAction(5, list => {
  const old = outdated(list);
  if (!old.length) return null;
  return button('新しい版に切り替え', async () => {
    finishEdit();
    const d = await api('upgradeParts', { node: S.ctx.node, slide: S.ctx.slide, ids: old.map(e => e.id) });
    if (d) toast('新しい版に切り替えました(⌘Z で戻せます)');
  }, 'この部品は、ライブラリに新しい版があります。見た目が変わることがあります');
});
