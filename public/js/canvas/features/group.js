// 機能: グループ化・グループ解除(⌘G / ⌘⇧G)。グループの選び方・中に入る操作は canvas/core.js と canvas/pointer.js
import { S, addAction, onKey, selected, selectedGroup, newGroupIdExcept, render, commit } from '../core.js';
import { button } from '../widgets.js';

function group() {
  if (S.sel.size < 2) return;
  const g = newGroupIdExcept();
  for (const e of selected()) e.group = g;
  S.entered = null; render(); commit();
}
function ungroup() {
  let changed = false;
  for (const e of selected()) if (e.group) { delete e.group; changed = true; }
  S.entered = null;
  if (changed) { render(); commit(); }
}

addAction(10, list => (list.length >= 2 && !selectedGroup() ? button('グループ化', group, '⌘G') : null));
addAction(11, list => (list.some(e => e.group) ? button('グループ解除', ungroup, '⌘⇧G') : null));

onKey((ev, { mod, key }) => {
  if (!S.sel.size || !mod || key !== 'g') return false;
  ev.shiftKey ? ungroup() : group();
  return true;
});
