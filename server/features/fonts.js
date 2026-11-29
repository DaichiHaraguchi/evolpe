// 機能: この PC に入っているフォントの一覧(設定欄のフォントの候補と、MCP の道具)
const { tool } = require('../core/mcp');
const { get, json } = require('../core/http');
const { listFonts } = require('../lib/fonts');

get('/fonts', (req, res) => { listFonts().then(f => json(res, 200, f)); });

tool({ name: 'list_fonts', description: 'この PC に入っているフォントの一覧(name = data-font に書く正式名、label = 表示名)。query で絞り込める',
  inputSchema: { type: 'object', properties: { query: { type: 'string' } } } },
a => {
  const q = String(a.query || '').toLowerCase();
  return listFonts().then(fs => JSON.stringify(fs.filter(f => !q || f.name.toLowerCase().includes(q) || f.label.toLowerCase().includes(q)).slice(0, 300)));
}, { assistant: true });
