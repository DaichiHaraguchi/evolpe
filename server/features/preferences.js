// 機能: 利用者の好み・決まりを覚える(チャットで「覚えておいて」)。どちらの役割のアシスタントも使う
const { tool } = require('../core/mcp');
const prefs = require('../lib/preferences');

const both = { roles: ['slides', 'builder'] };
const show = items => (items.length ? items.map((t, i) => `${i + 1}. ${t}`).join('\n') : '(まだ何も覚えていません)');

tool({ name: 'remember_preference', description: '利用者の好み・決まりを覚える(次の会話から、指示に加わる)。利用者が「覚えておいて」「いつも〜して」と言ったときだけ使う。1つにつき短い1文',
  inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] } },
a => `覚えました。今覚えていること:\n${show(prefs.add(a.text))}`, both);

tool({ name: 'list_preferences', description: '覚えている利用者の好み・決まりの一覧(番号付き)',
  inputSchema: { type: 'object', properties: {} } },
() => show(prefs.list()), both);

tool({ name: 'forget_preference', description: '覚えている好み・決まりを1つ消す(number = list_preferences の番号)。利用者が「忘れて」と言ったときに使う',
  inputSchema: { type: 'object', properties: { number: { type: 'number' } }, required: ['number'] } },
a => `「${prefs.remove(a.number)}」を忘れました。今覚えていること:\n${show(prefs.list())}`, both);
