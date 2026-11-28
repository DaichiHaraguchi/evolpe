// 機能: プロジェクトの作成・一覧・開く・閉じる(スタート画面と MCP の道具)
// プロジェクト = 保存場所の中の「名前」フォルダ
const fs = require('fs');
const path = require('path');
const core = require('../core/deck');
const { tool } = require('../core/mcp');
const { get, post, json } = require('../core/http');
const projects = require('../lib/projects');
const dialog = require('../lib/dialog');
const store = require('../lib/store');

function createProject(name, dir) {
  name = projects.checkName(name);
  dir = dir ? path.resolve(String(dir)) : projects.defaultDir();
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, name);
  try { store.create(f); }
  catch (e) {
    if (e.code === 'EEXIST') throw new Error(`「${name}」はこの場所にすでにあります。別の名前にするか、開いてください`);
    throw e;
  }
  core.openProject(f);
  return f;
}
function openExisting(f) {
  if (!fs.existsSync(f)) throw new Error('見つかりません(移動・削除された可能性があります)');
  if (store.isProjectDir(f)) return core.openProject(f);
  if (!projects.isProjectFile(f)) throw new Error('EVOLPE のプロジェクトのフォルダを選んでください');
  // 以前の1ファイル形式: 隣にフォルダを作って変換し、そちらを開く(元のファイルは残す)
  const { dir, raw } = store.convertLegacy(f, projects.projectName(f));
  core.openConverted(dir, raw, f);
}
function projectList() {
  core.syncProject();
  return {
    current: core.currentProject(),
    recent: projects.readConfig().recent.map(p => ({ path: p, name: projects.projectName(p), exists: fs.existsSync(p) })),
    defaultDir: projects.defaultDir(),
  };
}

// ---- 画面(スタート画面)からの操作 ----
async function projectAction({ action, name, dir, path: p }) {
  if (action === 'create') { createProject(name, dir); return {}; }
  if (action === 'open') {
    // 画面から開けるのは「最近のプロジェクト」にあるものだけ(任意のファイルは選択画面から)
    if (!projects.readConfig().recent.includes(p)) throw new Error('最近のプロジェクトにありません');
    openExisting(p); return {};
  }
  if (action === 'pickFolder') return { dir: await dialog.pickFolder(dir || projects.defaultDir()) };
  if (action === 'pickAndOpen') {
    const f = await dialog.pickFolder(projects.defaultDir()); // プロジェクトのフォルダを選ぶ
    if (f) openExisting(path.resolve(f));
    return {};
  }
  if (action === 'close') { core.openProject(null); return {}; }
  if (action === 'forget') { if (!core.FIXED_FILE) projects.forget(p); return {}; }
  throw new Error('unknown action: ' + action);
}
get('/projects', (req, res) => json(res, 200, projectList()));
post('/project', async msg => {
  const extra = await projectAction(msg);
  return { ...extra, deck: core.deckForGui(), projects: projectList() };
});

// ---- MCP の道具 ----
tool({ name: 'list_projects', description: '開いているプロジェクトと、最近使ったプロジェクトの一覧を取得する',
  inputSchema: { type: 'object', properties: {} } },
() => {
  const l = projectList();
  return JSON.stringify({ current: l.current && l.current.name, recent: l.recent.filter(p => p.exists).map(p => p.name) });
});

tool({ name: 'open_project', description: '最近使ったプロジェクトを名前で開く(画面も切り替わる)',
  inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
a => {
  const hit = projectList().recent.find(p => p.exists && p.name === String(a.name));
  if (!hit) throw new Error(`「${a.name}」が最近のプロジェクトにありません。list_projects で名前を確認してください`);
  openExisting(hit.path);
  return `「${hit.name}」を開きました`;
});

tool({ name: 'create_project', description: '新しいプロジェクト(プレゼン)を作って開く。保存場所はユーザーの「書類/EVOLPE」。同じ名前があればエラー(上書きしない)',
  inputSchema: { type: 'object', properties: { name: { type: 'string' } }, required: ['name'] } },
a => {
  const f = createProject(a.name);
  return `「${projects.projectName(f)}」を作成して開きました(保存先: ${f})`;
});
