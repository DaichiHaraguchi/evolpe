// スライドの形式(docs/slide-format.md)の読み取り・検証・書き出し
// サーバー(Node)と画面(ブラウザ)の両方で使うので、DOM を使わずに書いている
// 安全のため「許可したものだけを通す」。少しでも読み取れないものは推測で直さずに断る

// ---- プリセット色 ----
export const PALETTE = {
  accent: '#2f6fed', text: '#1a1d23', sub: '#6b7280', surface: '#ffffff', line: '#d0d5dd',
  'c-blue': '#2f6fed', 'c-blue-soft': '#e6efff', 'c-red': '#e5484d', 'c-red-soft': '#fdecec',
  'c-green': '#22a06b', 'c-green-soft': '#e5f6ee', 'c-orange': '#f08c00', 'c-orange-soft': '#fff3df',
  'c-purple': '#8e4ec6', 'c-purple-soft': '#f3ebfb', 'c-gray': '#8b94a3', 'c-gray-soft': '#f0f2f5',
};

export class FormatError extends Error {}
const fail = m => { throw new FormatError(m); };

// ---- HTML の厳格な読み取り ----
// 決まった書き方だけを受け付ける: 閉じタグ必須(br と自己終了の /> を除く)、属性は引用符で囲む、
// コメント・<!…>・<?…> は不可、& は決まった文字参照だけ
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decode(s, where) {
  return s.replace(/&([^;\s]{0,12});?/g, (m, name) => {
    if (!m.endsWith(';')) fail(`${where}: 「&」は &amp; と書いてください`);
    if (ENT[name] !== undefined) return ENT[name];
    const n = /^#x([0-9a-f]{1,6})$/i.exec(name) ? parseInt(name.slice(2), 16) : /^#(\d{1,7})$/.exec(name) ? Number(name.slice(1)) : NaN;
    if (!Number.isInteger(n) || n < 9 || n > 0x10ffff || (n >= 0xd800 && n <= 0xdfff)) fail(`${where}: 文字参照「${m}」は使えません`);
    return String.fromCodePoint(n);
  });
}

const OPEN = /<([a-zA-Z][a-zA-Z0-9]*)((?:\s+[a-zA-Z_][-a-zA-Z0-9_:.]*\s*=\s*(?:"[^"<]*"|'[^'<]*'))*)\s*(\/?)>/y;
const CLOSE = /<\/([a-zA-Z][a-zA-Z0-9]*)\s*>/y;
const ATTR = /([a-zA-Z_][-a-zA-Z0-9_:.]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
const VOID = new Set(['br']);
export const MAX_HTML = 200000;

// 結果: [{ tag, attrs: {}, children: [] } | { text }]
export function parse(src) {
  src = String(src ?? '');
  if (src.length > MAX_HTML) fail('HTML が長すぎます');
  const root = { tag: '#root', attrs: {}, children: [] }, stack = [root];
  let i = 0;
  const where = () => { const pre = src.slice(0, i); return `${pre.split('\n').length}行目`; };
  while (i < src.length) {
    if (src[i] !== '<') {
      const j = src.indexOf('<', i), end = j < 0 ? src.length : j;
      const text = decode(src.slice(i, end), where());
      if (text) stack[stack.length - 1].children.push({ text });
      i = end;
      continue;
    }
    CLOSE.lastIndex = i;
    let m = CLOSE.exec(src);
    if (m) {
      const top = stack[stack.length - 1];
      if (top === root || top.tag !== m[1]) fail(`${where()}: </${m[1]}> に対応する開始タグがありません`);
      stack.pop(); i = CLOSE.lastIndex;
      continue;
    }
    OPEN.lastIndex = i;
    m = OPEN.exec(src);
    if (!m) fail(`${where()}: タグを読み取れません(属性は引用符で囲む。コメントや <!…> は使えません)`);
    const attrs = {};
    for (const a of m[2].matchAll(ATTR)) {
      if (Object.hasOwn(attrs, a[1])) fail(`${where()}: 属性「${a[1]}」が重複しています`);
      attrs[a[1]] = decode(a[2] ?? a[3], where());
    }
    const el = { tag: m[1], attrs, children: [] };
    stack[stack.length - 1].children.push(el);
    if (!m[3] && !VOID.has(m[1])) stack.push(el);
    i = OPEN.lastIndex;
  }
  if (stack.length > 1) fail(`<${stack[stack.length - 1].tag}> が閉じられていません`);
  return root.children;
}

// ---- 書き出し ----
const escText = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const escAttr = s => escText(s).replace(/"/g, '&quot;');
export function serialize(nodes) {
  return nodes.map(n => {
    if (n.text !== undefined) return escText(n.text);
    const attrs = Object.entries(n.attrs).map(([k, v]) => ` ${k}="${escAttr(String(v))}"`).join('');
    if (VOID.has(n.tag)) return `<${n.tag}${attrs}>`;
    return `<${n.tag}${attrs}>${serialize(n.children)}</${n.tag}>`;
  }).join('');
}
export const textOf = nodes => nodes.map(n => (n.text !== undefined ? n.text : n.tag === 'br' ? '\n' : textOf(n.children))).join('');

// ---- 値の検証 ----
const NUM = /^-?\d+(\.\d+)?$/;
export function color(v, where) {
  v = String(v).trim();
  if (v === 'none' || v === 'transparent') return 'none';
  if (/^#([0-9a-fA-F]{3,4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(v)) return v.toLowerCase();
  const m = /^var\(\s*--([a-z0-9-]+)\s*\)$/.exec(v);
  if (m && PALETTE[m[1]]) return `var(--${m[1]})`;
  fail(`${where}: 色「${v}」は使えません(プリセット色 var(--accent) など、#色コード、none のどれか)`);
}
// 画面に描くときの色(プリセット色の名前を実際の色に)。プリセット色の中身は、テーマで変えられる(setThemeColors)
let themeColors = {};
export const resolveColor = v => {
  const m = /^var\(--([a-z0-9-]+)\)$/.exec(v);
  return m ? (themeColors[m[1]] || PALETTE[m[1]]) : v;
};
export function setThemeColors(colors) { themeColors = { ...(colors || {}) }; }

// ---- テーマ(プロジェクト全体の見た目) ----
// { name, fonts: { title, body }, sizes: { title, body, cover }(pt), colors: { 色の名前: #色コード } }
// sizes.cover = 表紙の大きなタイトル(タイトルの xl)。書かなければ title と同じ割合で決まる
// 色の名前: text(文字の色)・shape(図形の塗り)・accent(図形の線・強調)・surface(背景)と、ほかのプリセット色の名前
// shape は、組み込みの図形の塗りの色(c-blue-soft)を変える別名
// 部品が自分でフォント・色を決めていなければ、テーマのものを使う。テーマを切り替えると全部のスライドが変わる
export const THEME_ID = /^(default|[a-z0-9][a-z0-9-]{0,40}|[^./\\:*?"<>|\u0000-\u001f][^/\\:*?"<>|\u0000-\u001f]{0,63}\/[a-z0-9][a-z0-9-]{0,40})$/u;
// テーマの置き場所: タイトル / サブタイトル(表紙) / 本文。置き場所に従う部品が、テーマのガワから受け取る項目
export const SLOTS = ['title', 'subtitle', 'body'];
export const SLOT_PROPS = ['x', 'y', 'w', 'h', 'rot', 'size', 'font', 'leading', 'align', 'valign', 'color'];
// ガワの中の置き場所(data-slot の付いた部品)→ { title: 部品, … }
export function shellSlots(elements) {
  const out = {};
  for (const el of elements) if (el.slot && !out[el.slot]) out[el.slot] = el;
  return out;
}
// 置き場所に従う部品に、置き場所の項目を当てる(elements を直接変える)。当てた項目の写しを返す(編集画面で、変えたかを調べるため)
export function applySlots(elements, slots) {
  const applied = new Map();
  if (!slots) return applied;
  for (const el of elements) {
    const s = el.slot && slots[el.slot];
    if (!s) continue;
    for (const k of SLOT_PROPS) if (s[k] !== undefined) el[k] = s[k]; // 置き場所が決めていない項目(色など)は、部品のまま
    applied.set(el.id, slotSig(el));
  }
  return applied;
}
export const slotSig = el => JSON.stringify(SLOT_PROPS.map(k => el[k] ?? null));

export function checkTheme(t, where = 'テーマ') {
  if (!t || typeof t !== 'object') fail(`${where}: JSON のオブジェクトにしてください`);
  if (!t.name || String(t.name).length > 40) fail(`${where}: name(40文字まで)が必要です`);
  const fonts = t.fonts || {}, sizes = t.sizes || {}, colors = { ...(t.colors || {}) };
  if (colors.shape !== undefined) { colors['c-blue-soft'] = colors.shape; delete colors.shape; } // 図形の塗り
  for (const [k, v] of Object.entries(sizes)) {
    if (!['title', 'body', 'cover'].includes(k)) fail(`${where}: sizes に書けるのは title(タイトル)・body(本文)・cover(表紙のタイトル)だけです`);
    const [lo, hi] = k === 'body' ? [8, 80] : k === 'cover' ? [12, 200] : [12, 120];
    if (typeof v !== 'number' || !(v >= lo && v <= hi)) fail(`${where}: 文字の大きさ ${k} は ${lo}〜${hi} の数(pt)で書いてください`);
  }
  for (const k of Object.keys(fonts)) {
    if (!['title', 'body'].includes(k)) fail(`${where}: fonts に書けるのは title と body だけです`);
    if (!FONT_NAME.test(String(fonts[k]))) fail(`${where}: フォント名「${fonts[k]}」は使えません`);
  }
  for (const [k, v] of Object.entries(colors)) {
    if (!Object.hasOwn(PALETTE, k)) fail(`${where}: colors に書けるのは text(文字)・shape(図形の塗り)・accent(図形の線・強調)・surface(背景)と、プリセット色の名前(${Object.keys(PALETTE).join(' ')})だけです`);
    if (!/^#[0-9a-fA-F]{6}$/.test(String(v))) fail(`${where}: 色「${k}」は #色コード(6桁)で書いてください`);
  }
  const shell = t.shell !== undefined ? checkShell(t.shell, where) : undefined;
  return { name: String(t.name), fonts: { ...fonts }, sizes: { ...sizes }, colors: Object.fromEntries(Object.entries(colors).map(([k, v]) => [k, v.toLowerCase()])), ...(shell ? { shell } : {}) };
}
// ガワ(shell): 表紙(cover)・本文のスライド(content)の奥に描く部品。スライドと同じ部品の HTML(中身の確かめは readSlide。描くときにも通す)
function checkShell(v, where) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) fail(`${where}: shell は { cover, content } のオブジェクトにしてください`);
  const shell = {};
  for (const [k, html] of Object.entries(v)) {
    if (!['cover', 'content'].includes(k)) fail(`${where}: shell に書けるのは cover(表紙)と content(本文のスライド)だけです`);
    if (typeof html !== 'string' || html.length > 50000) fail(`${where}: shell の ${k} はスライドの HTML(50000文字まで)で書いてください`);
    shell[k] = html;
  }
  return shell;
}
// 重ねる飾り(overlay): どのテーマにも重ねて描くガワ(ページ番号・ロゴなど)。プロジェクトで複数オンにできる
// 中身は { name, shell }。置き場所(data-slot)はテーマが決めるので、ここでは使わない
export function checkOverlay(o, where = '重ねる飾り') {
  if (!o || typeof o !== 'object') fail(`${where}: JSON のオブジェクトにしてください`);
  if (!o.name || String(o.name).length > 40) fail(`${where}: name(40文字まで)が必要です`);
  return { name: String(o.name), shell: checkShell(o.shell, where) };
}
// ガワの HTML の差し込み: {{page}} = ページの中で何枚目か、{{title}} = ページ名(HTML の文字として書く)
export function fillShell(html, { page = 1, title = '' } = {}) {
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  return String(html).replace(/\{\{page\}\}/g, String(page)).replace(/\{\{title\}\}/g, esc(title));
}
function pct(v, where, min, max) {
  const m = /^(-?\d+(?:\.\d+)?)%$/.exec(String(v).trim());
  if (!m) fail(`${where}: 「${v}」は % で書いてください(例: 10%)`);
  const n = Number(m[1]);
  if (n < min || n > max) fail(`${where}: ${n}% は範囲外です(${min}〜${max})`);
  return Math.round(n * 100) / 100;
}
function deg(v, where) {
  const m = /^(-?\d+(?:\.\d+)?)deg$/.exec(String(v).trim());
  if (!m) fail(`${where}: 回転「${v}」は deg で書いてください(例: 0deg)`);
  return Math.round(((Number(m[1]) % 360) + 360) % 360 * 10) / 10;
}
const round = n => Math.round(n * 100) / 100;

// style="a: b; c: d" → [[a, b], ...]
export function parseStyle(s, where) {
  const out = [];
  for (const part of String(s).split(';')) {
    if (!part.trim()) continue;
    const k = part.indexOf(':');
    if (k < 0) fail(`${where}: style の「${part.trim()}」を読み取れません`);
    out.push([part.slice(0, k).trim().toLowerCase(), part.slice(k + 1).trim()]);
  }
  return out;
}

// ---- 部品(トップレベルの要素) ----
// 書式付きの文字で使える要素
const RICH = new Set(['p', 'br', 'ul', 'ol', 'li', 'b', 'strong', 'i', 'em', 'u', 's', 'sup', 'sub', 'span']);
function checkRich(nodes, where) {
  return nodes.map(n => {
    if (n.text !== undefined) return { text: n.text };
    if (!RICH.has(n.tag)) fail(`${where}: 文字の中に <${n.tag}> は使えません(使えるのは p br ul ol li b strong i em u s sup sub span)`);
    const attrs = {};
    for (const [k, v] of Object.entries(n.attrs)) {
      if (n.tag === 'span' && k === 'style') {
        // 一部の文字の色・大きさ(pt)
        const out = [];
        for (const [p, val] of parseStyle(v, where)) {
          if (p === 'color') out.push(`color: ${color(val, where)}`);
          else if (p === 'font-size') out.push(`font-size: ${fontPt(val, where)}pt`);
          else fail(`${where}: <span> の style には color と font-size(pt)だけが使えます`);
        }
        if (!out.length) fail(`${where}: <span> の style が空です`);
        attrs.style = out.join('; ');
      } else fail(`${where}: <${n.tag}> に属性「${k}」は使えません`);
    }
    return { tag: n.tag, attrs, children: checkRich(n.children, where) };
  });
}

const KINDS = { title: 'h1', text: 'div', part: 'div', table: 'table' };
// 画像の部品: プロジェクトのフォルダの images/ にある画像ファイル(名前 = 中身から作った英数字)
export const IMAGE_FILE = /^images\/[a-f0-9]{16,64}\.(png|jpg|gif|webp)$/;
// 動画の部品: プロジェクトのフォルダの videos/ にある動画ファイルと、その止めたコマ(ポスター画像)
export const VIDEO_FILE = /^videos\/[a-f0-9]{16,64}\.(mp4|webm)$/;
export const VIDEO_POSTER = /^videos\/[a-f0-9]{16,64}\.jpg$/;
// 文字の大きさ: 4段階(s / m / l / xl)か pt。スライドの幅 = 960pt(PowerPoint の 16:9 と同じ)
// フォント: PC に入っているフォントの名前(正式名)。安全のため、引用符・記号などを含む名前は使えない
export const FONT_NAME = /^[^"'`\\;:<>{}()\[\]\n\r\t]{1,80}$/u;
// 表示用の font-family。そのフォントがない PC では、近い系統(明朝系 → 明朝、それ以外 → ゴシック)で表示する
export function fontCss(name) {
  const serif = /mincho|明朝|serif|times|georgia|garamond|song|myungjo|baskerville|didot|palatino|教科書/i.test(name);
  return `"${name}", ` + (serif ? '"Hiragino Mincho ProN", "Yu Mincho", YuMincho, "Noto Serif JP", serif'
    : '"Hiragino Sans", "Yu Gothic UI", "Yu Gothic", Meiryo, "Noto Sans JP", system-ui, sans-serif');
}
function fontPt(v, where) {
  const m = /^(\d+(?:\.\d+)?)\s*pt$/.exec(String(v).trim());
  if (!m || Number(m[1]) < 6 || Number(m[1]) > 300) fail(`${where}: 文字の大きさ「${v}」は 6〜300pt で書いてください(例: 24pt)`);
  return Number(m[1]);
}
const SIZES = ['s', 'm', 'l', 'xl'], ALIGNS = ['left', 'center', 'right'], VALIGNS = ['top', 'middle', 'bottom'];
const ID = /^[A-Za-z0-9_-]{1,40}$/;
// 表: 罫線の引き方(全部 / 横線だけ / 論文風(上下の太線と見出しの下)/ なし)と、大きさの上限
export const TABLE_BORDERS = ['all', 'rows', 'booktabs', 'none'];
export const TABLE_MAX = { rows: 50, cols: 20, span: 20 };
// アニメーション: 出し方の名前(拡張で足せるよう、決まった形の名前なら受け付ける。知らない名前は「表示」として扱う)・方向・番号
export const ANIM_NAME = /^[a-z][a-z0-9-]{0,30}$/;
// 拡張で描き方を足す部品の種類の名前
export const PART_KIND = /^x-[a-z0-9][a-z0-9-]{0,30}$/;
export const ANIM_DIRS = ['left', 'right', 'top', 'bottom'];
export const ANIM_MAX_STEP = 99;

// スライドの HTML を検証して、部品の一覧にする
// getPart(ref) → 部品の定義(なければ null)。結果: { elements, errors }
export function readSlide(html, getPart) {
  let nodes;
  try { nodes = parse(html); } catch (e) { return { elements: [], errors: [e.message] }; }
  const elements = [], errors = [], ids = new Set();
  nodes.forEach((n, i) => {
    const where = `${i + 1}番目の部品`;
    if (n.text !== undefined) { if (n.text.trim()) errors.push(`部品の外に文字は書けません: 「${n.text.trim().slice(0, 20)}」`); return; }
    try {
      const el = readElement(n, where, getPart);
      if (!el.id || ids.has(el.id)) el.id = newId(ids);
      ids.add(el.id);
      elements.push(el);
    } catch (e) {
      if (!(e instanceof FormatError)) throw e;
      errors.push(e.message);
    }
  });
  return { elements, errors };
}
function newId(ids) { let i = ids.size + 1; while (ids.has('e' + i)) i++; return 'e' + i; }

function readElement(n, where, getPart) {
  const kind = n.attrs['data-bd'];
  if (!KINDS[kind]) fail(`${where}: data-bd は title / text / part / table のどれかにしてください(<${n.tag}>)`);
  if (n.tag !== KINDS[kind]) fail(`${where}: data-bd="${kind}" は <${KINDS[kind]}> に書いてください`);
  const el = { kind, id: null, vars: {}, data: {} };
  let def = null;
  if (kind === 'part') {
    def = getPart(n.attrs['data-part'] || '');
    if (!def) fail(`${where}: 部品「${n.attrs['data-part'] || ''}」がありません(list_parts で確認するか、create_part で作ってください)`);
    el.part = `${def.id}@${def.version}`;
  }
  for (const [k, v] of Object.entries(n.attrs)) {
    if (k === 'data-bd' || k === 'data-part' || k === 'style') continue;
    if (k === 'data-id') { if (ID.test(v)) el.id = v; continue; }
    if (k === 'data-group') { if (!ID.test(v)) fail(`${where}: data-group は英数字(40文字まで)`); el.group = v; continue; }
    if (k === 'data-slot') { // テーマの置き場所に従う(位置・大きさ・揃え・フォントはテーマのガワが決める)
      if (kind !== 'title' && kind !== 'text') fail(`${where}: data-slot はタイトル・テキストだけに付けられます`);
      if (!SLOTS.includes(v)) fail(`${where}: data-slot は ${SLOTS.join(' / ')}`);
      el.slot = v; continue;
    }
    if (k === 'data-size') { el.size = SIZES.includes(v) ? v : fontPt(/^\d/.test(v) && !v.endsWith('pt') ? v + 'pt' : v, `${where} の data-size`); continue; }
    if (k === 'data-font') { if (!FONT_NAME.test(v)) fail(`${where}: フォント名「${v}」は使えません(引用符や記号を含まない、PC に入っているフォントの正式名)`); el.font = v; continue; }
    if (k === 'data-leading') { const n = Number(v); if (!NUM.test(v) || n < 0.8 || n > 3) fail(`${where}: data-leading は 0.8〜3 の数`); el.leading = n; continue; }
    if (k === 'data-align') { if (!ALIGNS.includes(v)) fail(`${where}: data-align は ${ALIGNS.join(' / ')}`); el.align = v; continue; }
    if (k === 'data-valign') { if (!VALIGNS.includes(v)) fail(`${where}: data-valign は ${VALIGNS.join(' / ')}`); el.valign = v; continue; }
    if (k === 'data-anim') { if (!ANIM_NAME.test(v)) fail(`${where}: data-anim は英小文字の名前(appear / fade / wipe など)`); el.anim = v; continue; }
    if (k === 'data-anim-dir') { if (!ANIM_DIRS.includes(v)) fail(`${where}: data-anim-dir は ${ANIM_DIRS.join(' / ')}`); el.animDir = v; continue; }
    if (k === 'data-anim-step') {
      if (!/^\d{1,2}$/.test(v) || Number(v) < 1 || Number(v) > ANIM_MAX_STEP) fail(`${where}: data-anim-step は 1〜${ANIM_MAX_STEP} の整数`);
      el.animStep = Number(v); continue;
    }
    if (kind === 'table' && (k === 'data-head-row' || k === 'data-head-col')) {
      if (v !== 'on' && v !== 'off') fail(`${where}: ${k} は on / off`);
      el[k === 'data-head-row' ? 'headRow' : 'headCol'] = v === 'on';
      continue;
    }
    if (kind === 'table' && k === 'data-border') { if (!TABLE_BORDERS.includes(v)) fail(`${where}: data-border は ${TABLE_BORDERS.join(' / ')}`); el.border = v; continue; }
    if (def && k.startsWith('data-')) {
      const name = k.slice(5), p = def.params[name];
      if (!p || p.type === 'color') fail(`${where}: 部品「${def.name}」に設定「${name}」はありません`);
      el.data[name] = paramValue(p, v, `${where} の ${name}`);
      continue;
    }
    fail(`${where}: 属性「${k}」は使えません`);
  }
  // 位置・大きさ・回転・塗り・線は必須
  const st = parseStyle(n.attrs.style || '', where), got = {};
  for (const [p, v] of st) {
    if (p === 'left' || p === 'top') got[p] = pct(v, `${where} の ${p}`, -100, 200);
    else if (p === 'width' || p === 'height') got[p] = pct(v, `${where} の ${p}`, 0, 300);
    else if (p === 'rotate') got.rotate = deg(v, `${where} の rotate`);
    else if (p === '--fill' || p === '--stroke') got[p] = color(v, `${where} の ${p}`);
    else if (p === '--stroke-width') { if (!NUM.test(v) || Number(v) < 0 || Number(v) > 5) fail(`${where}: --stroke-width は 0〜5 の数`); got.sw = Number(v); }
    else if (p === 'color') got.color = color(v, `${where} の color`);
    else if (p === '--head-fill' && kind === 'table') el.headFill = color(v, `${where} の --head-fill`);
    else if (p.startsWith('--') && def && def.params[p.slice(2)] && def.params[p.slice(2)].type === 'color') el.vars[p.slice(2)] = color(v, `${where} の ${p}`);
    else fail(`${where}: style に「${p}」は使えません`);
  }
  const missing = ['left', 'top', 'width', 'height', 'rotate', '--fill', '--stroke'].filter(p => got[p] === undefined);
  if (missing.length) fail(`${where}: style に ${missing.join('・')} が必要です`);
  Object.assign(el, { x: got.left, y: got.top, w: got.width, h: got.height, rot: got.rotate, fill: got['--fill'], stroke: got['--stroke'] });
  if (got.sw !== undefined) el.sw = got.sw;
  if (got.color) el.color = got.color;
  // 中身の文字
  if (kind === 'table') readTable(el, n.children, where);
  else if (kind === 'part' && !def.textBox) {
    if (textOf(n.children).trim() || n.children.some(c => c.tag)) fail(`${where}: 部品「${def.name}」には文字を入れられません`);
    el.content = [];
  } else el.content = checkRich(n.children, where);
  return el;
}

// 表の中身: <tr> の並び。セルは <th> か <td>(中は書式付きの文字)。tr・セルの間の空白は無視する
// セルの属性は data-align と colspan / rowspan(1〜20 の整数)だけ
// 見出し(data-head-row / data-head-col)の指定がなければ、th の並び方から決める
function readTable(el, children, where) {
  const rows = [];
  for (const tr of children) {
    if (tr.text !== undefined) { if (tr.text.trim()) fail(`${where}: 表の中の文字は <td> か <th> に書いてください`); continue; }
    if (tr.tag !== 'tr') fail(`${where}: 表の中には <tr> だけを書けます(thead・tbody などは使えません)`);
    if (Object.keys(tr.attrs).length) fail(`${where}: <tr> に属性は書けません`);
    const row = [];
    for (const td of tr.children) {
      if (td.text !== undefined) { if (td.text.trim()) fail(`${where}: 表の中の文字は <td> か <th> に書いてください`); continue; }
      if (td.tag !== 'td' && td.tag !== 'th') fail(`${where}: <tr> の中には <td> か <th> だけを書けます`);
      const cell = { th: td.tag === 'th', content: checkRich(td.children, `${where} の表のセル`) };
      for (const [k, v] of Object.entries(td.attrs)) {
        if (k === 'data-align') { if (!ALIGNS.includes(v)) fail(`${where}: セルの data-align は ${ALIGNS.join(' / ')}`); cell.align = v; }
        else if (k === 'colspan' || k === 'rowspan') {
          if (!/^\d{1,2}$/.test(v) || Number(v) < 1 || Number(v) > TABLE_MAX.span) fail(`${where}: ${k} は 1〜${TABLE_MAX.span} の整数`);
          if (Number(v) > 1) cell[k] = Number(v);
        } else fail(`${where}: セルに属性「${k}」は使えません(data-align・colspan・rowspan だけ)`);
      }
      row.push(cell);
    }
    if (!row.length) fail(`${where}: 空の <tr> があります`);
    if (row.length > TABLE_MAX.cols) fail(`${where}: 表の列は ${TABLE_MAX.cols} まで`);
    rows.push(row);
  }
  if (!rows.length) fail(`${where}: 表に行(<tr>)がありません`);
  if (rows.length > TABLE_MAX.rows) fail(`${where}: 表の行は ${TABLE_MAX.rows} まで`);
  if (el.headRow === undefined) el.headRow = rows[0].every(c => c.th);
  if (el.headCol === undefined) el.headCol = rows.every(r => r[0].th);
  for (const r of rows) for (const c of r) delete c.th; // th か td かは、見出しの指定で決まる
  el.rows = rows;
  el.content = [];
}

function paramValue(p, v, where) {
  if (p.type === 'enum') { if (!Object.hasOwn(p.values, v)) fail(`${where}: 「${v}」は選べません(${Object.keys(p.values).join(' / ')})`); return v; }
  if (p.type === 'number') {
    if (!NUM.test(v)) fail(`${where}: 数で書いてください`);
    const n = Number(v);
    if ((p.min !== undefined && n < p.min) || (p.max !== undefined && n > p.max)) fail(`${where}: ${p.min}〜${p.max} の範囲で書いてください`);
    return n;
  }
  if (p.type === 'text') { if (String(v).length > 200) fail(`${where}: 200文字までにしてください`); return String(v); }
  fail(`${where}: 設定の種類が正しくありません`);
}

// 部品の一覧 → スライドの HTML(決まった形に整えて書き出す)
export function writeSlide(elements) {
  return elements.map(el => {
    const attrs = { 'data-bd': el.kind, 'data-id': el.id };
    if (el.group) attrs['data-group'] = el.group;
    if (el.slot) attrs['data-slot'] = el.slot;
    if (el.part) attrs['data-part'] = el.part;
    if (el.size) attrs['data-size'] = typeof el.size === 'number' ? `${el.size}pt` : el.size;
    if (el.font) attrs['data-font'] = el.font;
    if (el.leading) attrs['data-leading'] = String(el.leading);
    if (el.align) attrs['data-align'] = el.align;
    if (el.valign) attrs['data-valign'] = el.valign;
    if (el.anim) {
      attrs['data-anim'] = el.anim;
      if (el.animDir) attrs['data-anim-dir'] = el.animDir;
      if (el.animStep) attrs['data-anim-step'] = String(el.animStep);
    }
    if (el.kind === 'table') {
      attrs['data-head-row'] = el.headRow ? 'on' : 'off';
      attrs['data-head-col'] = el.headCol ? 'on' : 'off';
      attrs['data-border'] = el.border || 'all';
    }
    for (const [k, v] of Object.entries(el.data || {})) attrs['data-' + k] = String(v);
    const st = [`left:${round(el.x)}%`, `top:${round(el.y)}%`, `width:${round(el.w)}%`, `height:${round(el.h)}%`,
      `rotate:${round(el.rot || 0)}deg`, `--fill:${el.fill}`, `--stroke:${el.stroke}`];
    if (el.sw !== undefined) st.push(`--stroke-width:${el.sw}`);
    if (el.color) st.push(`color:${el.color}`);
    if (el.kind === 'table' && el.headFill) st.push(`--head-fill:${el.headFill}`);
    for (const [k, v] of Object.entries(el.vars || {})) st.push(`--${k}:${v}`);
    attrs.style = st.join('; ');
    if (el.kind === 'table') return serialize([{ tag: 'table', attrs, children: tableRows(el) }]);
    return serialize([{ tag: KINDS[el.kind], attrs, children: el.content || [] }]);
  }).join('\n');
}

// アニメーションの番号: 番号の指定がない部品は、アニメーションの付いた部品の並び順(前の番号の続き)
// 結果: Map(部品の id → 番号)。アニメーションのない部品は入らない
export function animSteps(elements) {
  const out = new Map();
  let last = 0;
  for (const el of elements) {
    if (!el.anim) continue;
    const s = el.animStep || last + 1;
    out.set(el.id, s);
    last = Math.max(last, s);
  }
  return out;
}

// 表の行 → <tr> の木(見出しのセルは th)。行と行の間に改行を入れて読みやすくする
export const isHeadCell = (el, r, c) => (el.headRow && r === 0) || (el.headCol && c === 0);
function tableRows(el) {
  const out = [{ text: '\n' }];
  el.rows.forEach((row, r) => {
    const cells = row.map((cell, c) => {
      const attrs = {};
      if (cell.align) attrs['data-align'] = cell.align;
      if (cell.colspan > 1) attrs.colspan = String(cell.colspan);
      if (cell.rowspan > 1) attrs.rowspan = String(cell.rowspan);
      return { tag: isHeadCell(el, r, c) ? 'th' : 'td', attrs, children: cell.content || [] };
    });
    out.push({ tag: 'tr', attrs: {}, children: cells }, { text: '\n' });
  });
  return out;
}

// ---- 部品の定義とひな形 ----
const HTML_TAGS = new Set(['div', 'span', 'p', 'br', 'ul', 'ol', 'li', 'b', 'strong', 'i', 'em', 'u', 's', 'sup', 'sub',
  'table', 'thead', 'tbody', 'tr', 'th', 'td']);
const SVG_TAGS = new Set(['svg', 'g', 'path', 'rect', 'circle', 'ellipse', 'line', 'polyline', 'polygon', 'text', 'tspan',
  'defs', 'linearGradient', 'radialGradient', 'stop', 'marker', 'clipPath', 'use']);
const SVG_ATTRS = new Set(['d', 'x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'x1', 'y1', 'x2', 'y2', 'fx', 'fy',
  'points', 'viewBox', 'preserveAspectRatio', 'transform', 'fill', 'stroke', 'stroke-width', 'stroke-dasharray',
  'stroke-linecap', 'stroke-linejoin', 'opacity', 'fill-opacity', 'stroke-opacity', 'fill-rule', 'font-size', 'font-weight',
  'text-anchor', 'dominant-baseline', 'offset', 'stop-color', 'stop-opacity', 'markerWidth', 'markerHeight', 'refX', 'refY',
  'orient', 'markerUnits', 'marker-start', 'marker-mid', 'marker-end', 'clip-path', 'id', 'gradientUnits', 'gradientTransform',
  'x2', 'vector-effect', 'xmlns']);
const URL_ATTRS = new Set(['fill', 'stroke', 'marker-start', 'marker-mid', 'marker-end', 'clip-path']);
const TPL_STYLE = new Set(['stroke-width', 'display', 'flex-direction', 'flex-wrap', 'flex', 'gap', 'align-items', 'justify-content',
  'grid-template-columns', 'grid-template-rows', 'padding', 'margin', 'border', 'border-top', 'border-bottom', 'border-left',
  'border-right', 'border-radius', 'background', 'background-color', 'color', 'font-size', 'font-weight', 'font-style',
  'text-align', 'line-height', 'width', 'height', 'opacity', 'border-collapse', 'vertical-align', 'white-space', 'box-sizing']);
const CSS_FUNCS = new Set(['var', 'rgb', 'rgba', 'hsl', 'hsla', 'calc', 'repeat', 'minmax']);

function checkCssValue(prop, v, where) {
  if (/url|expression|javascript|@|\\|\/\*|[<>"'{}]/i.test(v)) fail(`${where}: style「${prop}」の値は使えません`);
  for (const f of v.matchAll(/([a-zA-Z-]+)\s*\(/g)) if (!CSS_FUNCS.has(f[1].toLowerCase())) fail(`${where}: style で ${f[1]}() は使えません`);
  if (prop === 'display' && !['block', 'flex', 'grid', 'inline', 'inline-block', 'none', 'table', 'table-row', 'table-cell'].includes(v)) fail(`${where}: display「${v}」は使えません`);
}

// ひな形を検証する(SVG と HTML の許可リスト)。ids = ひな形の中の id の一覧
function checkTemplate(nodes, where, ids, inSvg = false) {
  for (const n of nodes) {
    if (n.text !== undefined) continue;
    const svg = inSvg || n.tag === 'svg';
    if (!(svg ? SVG_TAGS : HTML_TAGS).has(n.tag)) fail(`${where}: <${n.tag}> は使えません`);
    for (const [k, v] of Object.entries(n.attrs)) {
      if (k === 'style') {
        for (const [p, val] of parseStyle(v, where)) {
          if (!TPL_STYLE.has(p) && !p.startsWith('--')) fail(`${where}: style に「${p}」は使えません`);
          checkCssValue(p, val, where);
        }
      } else if (svg && k === 'href' && n.tag === 'use') {
        if (!/^#[A-Za-z][\w-]*$/.test(v)) fail(`${where}: href はひな形の中の #id だけ使えます`);
      } else if (svg && SVG_ATTRS.has(k)) {
        if (k === 'xmlns' && v !== 'http://www.w3.org/2000/svg') fail(`${where}: xmlns が正しくありません`);
        if (/url\s*\(/i.test(v) && !(URL_ATTRS.has(k) && /^url\(#[A-Za-z][\w-]*\)$/.test(v))) fail(`${where}: ${k} の url() はひな形の中の #id だけ使えます`);
        if (/javascript|expression|[<>]/i.test(v)) fail(`${where}: 属性「${k}」の値は使えません`);
        if (k === 'id') ids.add(v);
      } else if (!svg && (k === 'colspan' || k === 'rowspan') && /^\d{1,2}$/.test(v)) {
        // 表のセルの結合
      } else fail(`${where}: <${n.tag}> に属性「${k}」は使えません`);
    }
    checkTemplate(n.children, where, ids, svg);
  }
}

// 部品の定義を検証する(登録するとき)
export function checkPart(def) {
  const where = `部品「${def && def.name || '?'}」`;
  if (!def || typeof def !== 'object') fail('部品の定義が正しくありません');
  if (!/^[a-z0-9][a-z0-9-]{1,40}$/.test(def.id || '')) fail(`${where}: id は小文字の英数字とハイフン(2〜41文字)`);
  if (!def.name || String(def.name).length > 60) fail(`${where}: name(60文字まで)が必要です`);
  if (String(def.description || '').length > 500) fail(`${where}: description は500文字まで`);
  const ds = def.defaultSize || {};
  if (!(ds.w > 0 && ds.w <= 100 && ds.h > 0 && ds.h <= 100)) fail(`${where}: defaultSize の w・h は 0〜100 の %`);
  if (def.textBox) for (const k of ['x', 'y', 'w', 'h']) if (typeof def.textBox[k] !== 'number') fail(`${where}: textBox の ${k} は数`);
  const params = def.params || {};
  if (Object.keys(params).length > 20) fail(`${where}: 設定は20個まで`);
  for (const [name, p] of Object.entries(params)) {
    if (!/^[a-z][a-z0-9-]{0,30}$/.test(name) || ['fill', 'stroke', 'stroke-width', 'bd', 'id', 'part', 'size', 'align', 'valign'].includes(name) || name.startsWith('anim')) fail(`${where}: 設定名「${name}」は使えません`);
    if (!['color', 'enum', 'number', 'text'].includes(p.type)) fail(`${where}: 設定「${name}」の type は color / enum / number / text`);
    if (p.type === 'enum' && (!p.values || typeof p.values !== 'object' || !Object.keys(p.values).length)) fail(`${where}: 設定「${name}」に values が必要です`);
    if (p.labels !== undefined) { // 選択肢ごとの表示名(画面のボタンに出す)
      if (p.type !== 'enum' || typeof p.labels !== 'object') fail(`${where}: labels は enum の設定にだけ書けます`);
      for (const [k, v] of Object.entries(p.labels)) if (!Object.hasOwn(p.values, k) || typeof v !== 'string' || v.length > 20) fail(`${where}: 設定「${name}」の labels が正しくありません`);
    }
    if (p.type === 'color') color(p.default ?? 'none', `${where} の ${name}`);
    else paramValue(p, String(p.default ?? (p.type === 'enum' ? Object.keys(p.values)[0] : p.type === 'number' ? p.min ?? 0 : '')), `${where} の ${name}`);
  }
  // 調整つまみ: 数の設定(部品の箱に対する %)を、スライド上でドラッグして変えられる
  if (def.handles !== undefined) {
    if (!Array.isArray(def.handles) || def.handles.length > 4) fail(`${where}: handles は4つまでの配列`);
    for (const h of def.handles) {
      for (const k of ['x', 'y']) if (!params[h?.[k]] || params[h[k]].type !== 'number') fail(`${where}: handles の ${k} は数の設定の名前にしてください`);
    }
  }
  const st = def.style || {};
  color(st.fill ?? 'none', `${where} の style.fill`); color(st.stroke ?? 'none', `${where} の style.stroke`);
  if (st.sw !== undefined && !(st.sw >= 0 && st.sw <= 5)) fail(`${where}: style.sw は 0〜5`);
  if (def.kind === 'image') { // 画像の部品: ひな形はなく、プロジェクトのフォルダの画像ファイルを表示する
    if (!IMAGE_FILE.test(def.file || '')) fail(`${where}: 画像ファイルの指定が正しくありません`);
    if (def.textBox || def.template) fail(`${where}: 画像の部品には textBox・template を書けません`);
    return true;
  }
  if (def.kind === 'video') { // 動画の部品: ひな形はなく、プロジェクトのフォルダの動画ファイルを表示する(<video> は表示のときに作る)
    if (!VIDEO_FILE.test(def.file || '')) fail(`${where}: 動画ファイルの指定が正しくありません`);
    if (!VIDEO_POSTER.test(def.poster || '')) fail(`${where}: 止めたコマ(poster)の指定が正しくありません`);
    if (def.textBox || def.template) fail(`${where}: 動画の部品には textBox・template を書けません`);
    return true;
  }
  // 拡張で描き方を足す部品(kind が x- で始まる): ひな形はなく、表示は拡張の main.js が受け持つ(app.parts.registerKind)
  // スライドに残るのは文字の欄の中身(書式付きの文字)と設定だけなので、許可リストの外のものは保存されない
  if (typeof def.kind === 'string' && PART_KIND.test(def.kind)) {
    if (def.template) fail(`${where}: kind が ${def.kind} の部品には template を書けません(描き方は拡張の main.js で登録します)`);
    return true;
  }
  if (def.kind !== undefined) fail(`${where}: kind は image・video か、拡張の種類(x- で始まる名前)だけ指定できます`);
  if (String(def.template || '').length > 50000) fail(`${where}: ひな形が長すぎます`);
  // 既定の値と、いくつかの大きさで描いてみて、ひな形を確かめる
  for (const [w, h] of [[ds.w, ds.h], [5, 30], [60, 4]]) {
    renderPart(def, { w, h, vars: {}, data: {}, fill: 'var(--accent)', stroke: 'var(--line)' }, 'chk');
  }
  // 選択肢ごとにも描いてみる
  for (const [name, p] of Object.entries(params)) {
    if (p.type === 'enum') for (const v of Object.keys(p.values)) renderPart(def, { w: ds.w, h: ds.h, vars: {}, data: { [name]: v }, fill: 'none', stroke: 'none' }, 'chk');
  }
  return true;
}

// ひな形の中の簡単な計算: 数・名前(数の値)・+ - * / ・カッコ・決まった関数だけ(安全のため、それ以外は読まない)
const FUNCS = { min: Math.min, max: Math.max, abs: Math.abs, sqrt: Math.sqrt };
function evalExpr(src, nums, where) {
  const toks = [], re = /\s*(\d+(?:\.\d+)?|[a-z][a-z0-9_]*|[-+*/(),])/y;
  let m, i = 0;
  while (i < src.trim().length && (re.lastIndex = i, m = re.exec(src))) { toks.push(m[1]); i = re.lastIndex; }
  if (re.lastIndex < src.trimEnd().length && i < src.trimEnd().length) fail(`${where}: {{${src}}} を計算できません`);
  let k = 0;
  const peek = () => toks[k], next = () => toks[k++];
  function atom() {
    const t = next();
    if (t === undefined) fail(`${where}: {{${src}}} が途中で終わっています`);
    if (t === '(') { const v = sum(); if (next() !== ')') fail(`${where}: {{${src}}} のカッコが閉じていません`); return v; }
    if (t === '-') return -atom();
    if (/^\d/.test(t)) return Number(t);
    if (Object.hasOwn(FUNCS, t) && peek() === '(') { // 関数: min(a, b) など
      next();
      const args = [sum()];
      while (peek() === ',') { next(); args.push(sum()); }
      if (next() !== ')') fail(`${where}: {{${src}}} のカッコが閉じていません`);
      return FUNCS[t](...args);
    }
    if (typeof nums[t] === 'number') return nums[t];
    fail(`${where}: {{${src}}} の「${t}」は数の設定ではありません`);
  }
  function prod() { let v = atom(); while (peek() === '*' || peek() === '/') { const op = next(), r = atom(); v = op === '*' ? v * r : v / r; } return v; }
  function sum() { let v = prod(); while (peek() === '+' || peek() === '-') { const op = next(), r = prod(); v = op === '+' ? v + r : v - r; } return v; }
  const v = sum();
  if (k !== toks.length) fail(`${where}: {{${src}}} を計算できません`);
  if (!Number.isFinite(v)) fail(`${where}: {{${src}}} の結果が数になりません`);
  return Math.round(v * 100) / 100;
}

// スライドの大きさ = 1600 x 900(ひな形の中の長さの単位)
export const SLIDE_W = 1600, SLIDE_H = 900;

// 部品を描くための木(DOM を作る直前の形)を返す。prefix = 部品ごとに id がぶつからないようにする接頭辞
// ひな形で使える名前: w・h(箱の幅・高さ)、sw(線の太さ)、fill・stroke(色)、設定の名前
export function renderPart(def, el, prefix) {
  const where = `部品「${def.name}」のひな形`;
  const vals = {
    w: Math.max(1, Math.round((el.w ?? 20) * SLIDE_W) / 100), h: Math.max(1, Math.round((el.h ?? 20) * SLIDE_H) / 100),
    sw: Math.round((el.sw ?? def.style?.sw ?? 0.2) * SLIDE_W) / 100,
    fill: resolveColor(el.fill), stroke: resolveColor(el.stroke),
  };
  const enums = {};
  for (const [name, p] of Object.entries(def.params || {})) {
    if (p.type === 'color') vals[name] = resolveColor(el.vars?.[name] ?? color(p.default ?? 'none', where));
    else {
      const v = el.data?.[name] ?? p.default ?? (p.type === 'enum' ? Object.keys(p.values)[0] : '');
      if (p.type === 'enum') enums[name] = String(p.values[v] ?? ''); else vals[name] = v;
    }
  }
  const nums = Object.fromEntries(Object.entries(vals).filter(([, v]) => typeof v === 'number'));
  const PH = /\{\{([^{}]{1,400})\}\}/g;
  // 1回目: 選択肢(enum)の値を入れる(その中に計算 {{…}} を書いてもよい)
  let src = String(def.template || '').replace(PH, (m, e) => (Object.hasOwn(enums, e.trim()) ? enums[e.trim()] : m));
  // 2回目: 設定の値と計算を入れる
  src = src.replace(PH, (m, e) => {
    const name = e.trim();
    if (Object.hasOwn(vals, name)) return escAttr(String(vals[name]));
    return String(evalExpr(name, nums, where));
  });
  if (src.includes('{{') || src.includes('}}')) fail(`${where}: 置き換えられなかった {{…}} があります(400文字までの計算にしてください)`);
  const nodes = parse(src), ids = new Set();
  checkTemplate(nodes, where, ids);
  // id と、それを指す #id / url(#id) を部品ごとに付け替える
  const fix = v => v.replace(/#([A-Za-z][\w-]*)/g, (m, id) => (ids.has(id) ? `#${prefix}-${id}` : m));
  (function walk(ns) {
    for (const n of ns) {
      if (n.text !== undefined) continue;
      for (const k of Object.keys(n.attrs)) {
        if (k === 'id') n.attrs.id = `${prefix}-${n.attrs.id}`;
        else if (k === 'href' || URL_ATTRS.has(k)) n.attrs[k] = fix(n.attrs[k]);
      }
      walk(n.children);
    }
  })(nodes);
  return nodes;
}

// 部品の参照「id@版」を分ける(版がなければ null)
export function splitRef(ref) {
  const m = /^([a-z0-9][a-z0-9-]{1,40})(?:@(\d{1,4}))?$/.exec(String(ref || ''));
  return m ? { id: m[1], version: m[2] ? Number(m[2]) : null } : null;
}
