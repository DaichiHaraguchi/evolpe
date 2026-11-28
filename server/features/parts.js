// 機能: 部品ライブラリ(組み込み + 作った部品)の一覧・作成・更新。部品の形式は docs/slide-format.md
const core = require('../core/deck');
const { deck, partCtx } = core;
const { tool } = require('../core/mcp');
const { get, json } = require('../core/http');
const parts = require('../lib/parts');

get('/parts', (req, res) => json(res, 200, parts.list()));

// MCP で返す部品の情報(ひな形などの大きな中身は get_part だけで返す)
const partInfo = d => ({ ref: `${d.id}@${d.version}`, name: d.name, description: d.description, origin: d.origin, ...(d.kind ? { kind: d.kind } : {}),
  text: !!d.textBox, defaultSize: d.defaultSize, style: d.style, ...(d.handles ? { handles: d.handles } : {}),
  params: Object.fromEntries(Object.entries(d.params || {}).map(([k, p]) => [k, { type: p.type, label: p.label, default: p.default,
    ...(p.type === 'enum' ? { values: Object.keys(p.values) } : {}), ...(p.min !== undefined ? { min: p.min, max: p.max } : {}) }])) });

// ---- MCP の道具(チャットのアシスタントにも使わせる) ----
// 一覧・中身はどちらの役割も使う。作る・直すは部品作成支援だけ
const both = { roles: ['slides', 'builder'] }, builder = { roles: ['builder'] };

tool({ name: 'list_parts', description: '部品ライブラリの一覧(各部品の最新の版)。query で名前・説明を絞り込める。図形を置く前に確認する',
  inputSchema: { type: 'object', properties: { query: { type: 'string' } } } },
a => {
  core.load();
  const q = String(a.query || '').toLowerCase();
  const mine = Object.values(deck.parts).filter(d => d.scope === 'project' && (!q || [d.id, d.name, d.description].some(x => String(x).toLowerCase().includes(q))));
  return JSON.stringify([...parts.list(a.query), ...mine.map(d => ({ ...d, origin: 'project' }))].map(partInfo));
}, both);

tool({ name: 'get_part', description: '部品の定義(設定項目・ひな形・文字の欄)を取得する。ref は「id」か「id@版」',
  inputSchema: { type: 'object', properties: { ref: { type: 'string' } }, required: ['ref'] } },
a => {
  const d = partCtx.getPart(a.ref);
  if (!d) throw new Error(`部品「${a.ref}」がありません`);
  return JSON.stringify({ ...partInfo(d), textBox: d.textBox, params: d.params, template: d.template });
}, both);

tool({ name: 'create_part', description: '新しい部品を作って、部品ライブラリ(拡張「my-parts」)に登録する。カタログにない図を描くときに使う。決まりに合わなければ理由を返す。拡張を読み込んでいないときは作れない',
  inputSchema: { type: 'object', properties: {
    id: { type: 'string', description: '小文字の英数字とハイフン' }, name: { type: 'string' }, description: { type: 'string' },
    defaultSize: { type: 'object', description: '{ w, h } スライドに対する %' },
    textBox: { type: 'object', description: '文字の欄 { x, y, w, h } 部品の中の %。文字が要らなければ省く' },
    style: { type: 'object', description: '{ fill, stroke, sw } 置いたときの色と線の太さ' },
    params: { type: 'object', description: '設定項目 { 名前: { type: color|enum|number|text, label, default, values?, min?, max? } }' },
    handles: { type: 'array', description: '調整つまみ [{ x: 数の設定名, y: 数の設定名, label }]。値は部品の箱に対する %(箱の外も可)。ユーザーがドラッグで変えられる' },
    template: { type: 'string', description: 'SVG か HTML のひな形。{{w}} {{h}} {{sw}} {{fill}} {{stroke}} と設定名、簡単な計算 {{w/2}} が使える(kind を付けるときは書かない)' },
    kind: { type: 'string', description: '拡張で描き方を足す部品の種類(x- で始まる名前。例: x-latex)。付けると template は書かず、文字の欄(textBox)の中身を、拡張の main.js が app.parts.registerKind で描く' },
  }, required: ['id', 'name', 'defaultSize'] } },
a => { const d = parts.create(a); return `部品 ${d.id}@${d.version}「${d.name}」を登録しました`; }, builder);

tool({ name: 'update_part', description: '自分で作った部品を直して新しい版にする(置いてある部品は前の版のまま)。直したい項目だけ渡す',
  inputSchema: { type: 'object', properties: { id: { type: 'string' }, name: { type: 'string' }, description: { type: 'string' },
    defaultSize: { type: 'object' }, textBox: { type: 'object' }, style: { type: 'object' }, params: { type: 'object' }, handles: { type: 'array' }, template: { type: 'string' } }, required: ['id'] } },
a => { const { id, ...ch } = a; const d = parts.update(id, ch); return `部品 ${d.id}@${d.version}「${d.name}」を登録しました(新しい版)`; }, builder);
