// プロジェクト(1つのプレゼン = 1つのファイル)の場所と、最近使ったプロジェクトの記録
const fs = require('fs');
const path = require('path');
const os = require('os');

const EXT = '.branchdeck'; // 以前の1ファイル形式の拡張子(読むだけ。変えない)

// アプリの設定を置くフォルダ(アプリを更新しても消えない、ユーザーごとの場所)
function dataBase() {
  const home = os.homedir();
  return process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
    : process.platform === 'win32' ? (process.env.APPDATA || path.join(home, 'AppData', 'Roaming'))
    : (process.env.XDG_DATA_HOME || path.join(home, '.local', 'share'));
}
const appDataDir = () => path.join(dataBase(), 'EVOLPE');

// 以前の名前(Branch Deck)の置き場所 …/BranchDeck/ があり、…/EVOLPE/ がまだなければ、中身を写す(元は消さない)
// 最近のプロジェクト・作った部品・拡張・好みなどを、そのまま引き継ぐ。2つのプロセスが同時に写しても壊れないように、一時フォルダから入れ替える
(function migrateFromBranchDeck() {
  const to = appDataDir(), from = path.join(dataBase(), 'BranchDeck');
  if (fs.existsSync(to) || !fs.existsSync(from)) return;
  const tmp = `${to}.${process.pid}.tmp`;
  try {
    fs.cpSync(from, tmp, { recursive: true });
    fs.renameSync(tmp, to);
    console.error(`以前の Branch Deck のデータを ${to} に写しました(元の ${from} は残しています)`);
  } catch (e) {
    fs.rmSync(tmp, { recursive: true, force: true });
    if (!fs.existsSync(to)) console.error('以前の Branch Deck のデータを写せませんでした: ' + e.message);
  }
})();
const CONFIG_FILE = path.join(appDataDir(), 'config.json');
const LEGACY_FILE = path.join(appDataDir(), 'deck.json'); // 以前の自動保存ファイル

// 新しいプロジェクトの保存場所の初期値: 書類/EVOLPE(以前の 書類/Branch Deck の中のプロジェクトは、最近の一覧からそのまま開ける)
const defaultDir = () => path.join(os.homedir(), 'Documents', 'EVOLPE');

// config.json = { current: 開いているファイル, recent: [最近のファイル...] }
function readConfig() {
  try {
    const c = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8'));
    return {
      current: typeof c.current === 'string' ? c.current : null,
      recent: Array.isArray(c.recent) ? c.recent.filter(p => typeof p === 'string') : [],
    };
  } catch { return { current: null, recent: [] }; }
}
function writeConfig(c) {
  fs.mkdirSync(path.dirname(CONFIG_FILE), { recursive: true });
  const tmp = `${CONFIG_FILE}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(c, null, 2));
  fs.renameSync(tmp, CONFIG_FILE);
}
function configMtime() {
  try { return fs.statSync(CONFIG_FILE).mtimeMs; } catch { return 0; }
}

// 開いたプロジェクトを「現在」にして、最近の一覧の先頭に入れる
function setCurrentInConfig(file) {
  const c = readConfig();
  c.current = file;
  if (file) c.recent = [file, ...c.recent.filter(p => p !== file)].slice(0, 20);
  writeConfig(c);
}
function forget(file) {
  const c = readConfig();
  c.recent = c.recent.filter(p => p !== file);
  if (c.current === file) c.current = null;
  writeConfig(c);
}

// 以前の deck.json があれば「以前のデータ」として最近の一覧に出す(初回だけ)
function migrateLegacy() {
  if (fs.existsSync(CONFIG_FILE) || !fs.existsSync(LEGACY_FILE)) return;
  try { writeConfig({ current: null, recent: [LEGACY_FILE] }); } catch {}
}

function checkName(name) {
  name = String(name ?? '').trim();
  if (!name) throw new Error('名前を入力してください');
  if (name.length > 80) throw new Error('名前は80文字までにしてください');
  if (/[\/\\:*?"<>|\x00-\x1f]/.test(name) || name.startsWith('.')) {
    throw new Error('名前に使えない文字が入っています( / \\ : * ? " < > | など)');
  }
  return name;
}

// 以前の1ファイル形式(.branchdeck / deck.json)か。今のプロジェクトはフォルダ(lib/store.js)
const isProjectFile = f => typeof f === 'string' && path.isAbsolute(f) && (f.endsWith(EXT) || f === LEGACY_FILE);
const projectName = f => (f === LEGACY_FILE ? '以前のデータ' : path.basename(f, EXT));

module.exports = {
  appDataDir, EXT, defaultDir, readConfig, configMtime, setCurrentInConfig, forget, migrateLegacy,
  checkName, isProjectFile, projectName,
};
