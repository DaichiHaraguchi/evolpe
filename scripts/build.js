// ダブルクリックで起動できる形にまとめる(Node を同梱。ブラウザで開くアプリ)
//   node scripts/build.js [mac-arm64] [mac-x64] [win-x64] [--version 0.1.0-beta.1]
// - 同梱する Node は、このスクリプトを動かしている Node と同じ版(nodejs.org から取って、SHA-256 を確かめる)
// - できたものは dist/ に置く: EVOLPE-mac-arm64.zip など(名前に版を入れない。ホームページから …/releases/latest/download/<名前> で、いつも最新版を指せるように)
// - Mac で動かす(zip を作るのに ditto、アイコンを作るのに qlmanage・iconutil、入り口を作るのに clang を使う)
// 依存パッケージは使わない
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

const ROOT = path.join(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const CACHE = path.join(ROOT, '.build-cache');
const NODE_VERSION = process.version;
const APP_FILES = ['Server.js', 'server', 'public', 'parts', 'docs', 'LICENSE.md', 'README.md'];
const TARGETS = {
  'mac-arm64': { os: 'mac', node: `node-${NODE_VERSION}-darwin-arm64`, ext: 'tar.gz' },
  'mac-x64': { os: 'mac', node: `node-${NODE_VERSION}-darwin-x64`, ext: 'tar.gz' },
  'win-x64': { os: 'win', node: `node-${NODE_VERSION}-win-x64`, ext: 'zip' },
};

const args = process.argv.slice(2);
const vi = args.indexOf('--version');
const VERSION = vi >= 0 ? args.splice(vi, 2)[1] : 'dev';
const targets = args.length ? args : Object.keys(TARGETS);
for (const t of targets) if (!TARGETS[t]) { console.error(`知らない作り先です: ${t}(${Object.keys(TARGETS).join(' / ')})`); process.exit(1); }

const run = (cmd, a, opts = {}) => execFileSync(cmd, a, { stdio: 'inherit', ...opts });
const rm = p => fs.rmSync(p, { recursive: true, force: true });

// ---- Node を取ってくる(SHA-256 を確かめる。取ったものは .build-cache/ に残す) ----
let sums = null;
async function nodeArchive(t) {
  const name = `${TARGETS[t].node}.${TARGETS[t].ext}`;
  const file = path.join(CACHE, name);
  if (!sums) {
    const r = await fetch(`https://nodejs.org/dist/${NODE_VERSION}/SHASUMS256.txt`);
    if (!r.ok) throw new Error(`SHASUMS256.txt を取れませんでした(${r.status})`);
    sums = await r.text();
  }
  const want = (sums.split('\n').find(l => l.endsWith(`  ${name}`)) || '').split(' ')[0];
  if (!want) throw new Error(`${name} の SHA-256 が見つかりません`);
  if (!fs.existsSync(file)) {
    console.log(`Node を取ってきます: ${name}`);
    const r = await fetch(`https://nodejs.org/dist/${NODE_VERSION}/${name}`);
    if (!r.ok) throw new Error(`${name} を取れませんでした(${r.status})`);
    fs.mkdirSync(CACHE, { recursive: true });
    fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
  }
  const got = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
  if (got !== want) { rm(file); throw new Error(`${name} の SHA-256 が合いません(壊れているか、すり替えられています)`); }
  return file;
}
// 取ってきたものから node(win は node.exe)だけを取り出す
function extractNode(t, archive, to) {
  const tmp = path.join(CACHE, `x-${t}`);
  rm(tmp); fs.mkdirSync(tmp, { recursive: true });
  run('tar', ['-xf', archive, '-C', tmp]); // Mac の tar は zip も開ける
  const dir = path.join(tmp, TARGETS[t].node);
  const bin = TARGETS[t].os === 'win' ? path.join(dir, 'node.exe') : path.join(dir, 'bin', 'node');
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(bin, to);
  fs.chmodSync(to, 0o755);
  // Node のライセンスも一緒に入れる
  fs.copyFileSync(path.join(dir, 'LICENSE'), path.join(path.dirname(to), 'NODE-LICENSE.txt'));
  rm(tmp);
}
function copyApp(to) {
  for (const f of APP_FILES) fs.cpSync(path.join(ROOT, f), path.join(to, f), { recursive: true, filter: s => !path.basename(s).startsWith('.') });
}

// ---- Mac のアイコン(icon/app-icon.svg → EVOLPE.icns) ----
function macIcon() {
  const out = path.join(CACHE, 'EVOLPE.icns');
  if (fs.existsSync(out) && fs.statSync(out).mtimeMs > fs.statSync(path.join(ROOT, 'icon', 'app-icon.svg')).mtimeMs) return out;
  const tmp = path.join(CACHE, 'icon'); rm(tmp); fs.mkdirSync(tmp, { recursive: true });
  run('qlmanage', ['-t', '-s', '1024', '-o', tmp, path.join(ROOT, 'icon', 'app-icon.svg')], { stdio: 'ignore' });
  const png = path.join(tmp, 'app-icon.svg.png');
  const set = path.join(tmp, 'EVOLPE.iconset'); fs.mkdirSync(set);
  for (const s of [16, 32, 128, 256, 512]) {
    run('sips', ['-z', String(s), String(s), png, '--out', path.join(set, `icon_${s}x${s}.png`)], { stdio: 'ignore' });
    run('sips', ['-z', String(s * 2), String(s * 2), png, '--out', path.join(set, `icon_${s}x${s}@2x.png`)], { stdio: 'ignore' });
  }
  run('iconutil', ['-c', 'icns', set, '-o', out]);
  rm(tmp);
  return out;
}

// ---- Mac: EVOLPE.app ----
// 入り口はサーバーを裏で起動してすぐ終わる(2回目のダブルクリックでも、ブラウザが開くように)
const MAC_LAUNCHER = `#!/bin/sh
# EVOLPE の入り口: 同梱の Node でサーバーを裏で起動して、ブラウザで開く(もう動いていれば、開くだけ)
RES="$(cd "$(dirname "$0")" && pwd)"
# ダブルクリックで起動したアプリは PATH が短いので、ログインしたときの PATH を読む(Claude Code を見つけるため)
LOGIN_PATH="$("\${SHELL:-/bin/zsh}" -ilc 'printf %s "$PATH"' 2>/dev/null | tail -n 1)"
export PATH="\${LOGIN_PATH:-$PATH}:/usr/local/bin:/opt/homebrew/bin:$RES/bin"
export EVOLPE_APP=1
mkdir -p "$HOME/Library/Logs"
"$RES/bin/node" "$RES/app/Server.js" >>"$HOME/Library/Logs/EVOLPE.log" 2>&1 </dev/null &
exit 0
`;
// アプリの入り口は、小さな本物の実行ファイル(Apple シリコン・Intel の両方)にする。
// シェルスクリプトのままだと、Mac が「Intel 用」と判断して Rosetta を求めてくるため。中身は Resources/launch.sh を動かすだけ
const MAC_STUB = `#include <mach-o/dyld.h>
#include <libgen.h>
#include <limits.h>
#include <stdio.h>
#include <stdlib.h>
#include <unistd.h>
int main(void) {
  char self[PATH_MAX], real[PATH_MAX], script[PATH_MAX];
  uint32_t n = sizeof self;
  if (_NSGetExecutablePath(self, &n) != 0 || !realpath(self, real)) return 1;
  snprintf(script, sizeof script, "%s/../Resources/launch.sh", dirname(real));
  execl("/bin/sh", "sh", script, (char *)NULL);
  return 1;
}
`;
function macStub() {
  const src = path.join(CACHE, 'stub.c'), out = path.join(CACHE, 'EVOLPE-stub');
  fs.mkdirSync(CACHE, { recursive: true });
  fs.writeFileSync(src, MAC_STUB);
  run('clang', ['-O2', '-arch', 'arm64', '-arch', 'x86_64', '-mmacosx-version-min=11.0', '-o', out, src]);
  return out;
}
const plist = () => `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleName</key><string>EVOLPE</string>
  <key>CFBundleDisplayName</key><string>EVOLPE</string>
  <key>CFBundleIdentifier</key><string>app.evolpe</string>
  <key>CFBundleExecutable</key><string>EVOLPE</string>
  <key>CFBundleIconFile</key><string>EVOLPE</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>${VERSION.replace(/-.*/, '')}</string>
  <key>CFBundleVersion</key><string>${VERSION}</string>
  <key>LSMinimumSystemVersion</key><string>11.0</string>
  <key>LSUIElement</key><true/>
</dict>
</plist>
`;
async function buildMac(t) {
  const out = path.join(DIST, t), app = path.join(out, 'EVOLPE.app'), c = path.join(app, 'Contents');
  rm(out);
  fs.mkdirSync(path.join(c, 'MacOS'), { recursive: true });
  fs.writeFileSync(path.join(c, 'Info.plist'), plist());
  fs.copyFileSync(macStub(), path.join(c, 'MacOS', 'EVOLPE'));
  fs.chmodSync(path.join(c, 'MacOS', 'EVOLPE'), 0o755);
  fs.mkdirSync(path.join(c, 'Resources'), { recursive: true });
  fs.writeFileSync(path.join(c, 'Resources', 'launch.sh'), MAC_LAUNCHER, { mode: 0o755 });
  fs.copyFileSync(macIcon(), path.join(c, 'Resources', 'EVOLPE.icns'));
  extractNode(t, await nodeArchive(t), path.join(c, 'Resources', 'bin', 'node'));
  copyApp(path.join(c, 'Resources', 'app'));
  // アプリ全体に簡易の署名(ad-hoc)を付ける。署名がないと、Mac が「同じアプリ」だとわからず、
  // 「書類」へのアクセスなどを起動のたびに聞いてくる。中の node は Node.js の正式な署名のまま残す(--deep を使わない)
  run('xattr', ['-cr', app]); // コピーしたファイルに付いた付加情報(拡張属性)があると署名できない
  run('codesign', ['--force', '--sign', '-', '--identifier', 'app.evolpe', app]);
  run('codesign', ['--verify', '--strict', app]);
  const zip = path.join(DIST, `EVOLPE-${t}.zip`);
  rm(zip);
  run('ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', app, zip]);
  return zip;
}

// ---- Windows: フォルダの中の「EVOLPE.vbs」をダブルクリック(黒い画面を出さずに起動する) ----
const WIN_LAUNCHER = `' EVOLPE の入り口: 同梱の Node でサーバーを起動して、ブラウザで開く(もう動いていれば、開くだけ)
Set sh = CreateObject("WScript.Shell")
Set fso = CreateObject("Scripting.FileSystemObject")
d = fso.GetParentFolderName(WScript.ScriptFullName)
sh.Environment("Process")("EVOLPE_APP") = "1"
sh.Environment("Process")("PATH") = sh.Environment("Process")("PATH") & ";" & d & "\\runtime"
sh.Run """" & d & "\\runtime\\node.exe"" """ & d & "\\app\\Server.js""", 0, False
`;
async function buildWin(t) {
  const out = path.join(DIST, t), dir = path.join(out, 'EVOLPE');
  rm(out);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'EVOLPE.vbs'), WIN_LAUNCHER.replace(/\n/g, '\r\n'));
  extractNode(t, await nodeArchive(t), path.join(dir, 'runtime', 'node.exe'));
  copyApp(path.join(dir, 'app'));
  const zip = path.join(DIST, `EVOLPE-${t}.zip`);
  rm(zip);
  run('ditto', ['-c', '-k', '--norsrc', '--noextattr', '--noacl', '--keepParent', dir, zip]); // Mac だけの隠しファイル(._*)を入れない
  return zip;
}

(async () => {
  fs.mkdirSync(DIST, { recursive: true });
  for (const t of targets) {
    const zip = TARGETS[t].os === 'mac' ? await buildMac(t) : await buildWin(t);
    console.log(`できました: ${path.relative(ROOT, zip)}(${(fs.statSync(zip).size / 1024 / 1024).toFixed(1)}MB)`);
  }
})().catch(e => { console.error(e.message); process.exit(1); });
