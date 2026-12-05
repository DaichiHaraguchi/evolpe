// OS 標準の「フォルダを選ぶ」「ファイルを開く」画面を出す
// (ブラウザからは PC の場所を直接知ることができないので、サーバー側で出す)
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');

// コマンドを実行して、選ばれたパスを返す。キャンセルなら null
function run(cmd, args, env) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { env: { ...process.env, ...env } }, (err, stdout) => {
      if (err && err.code === 'ENOENT') return reject(new Error('このPCでは選択画面を開けません'));
      if (err) return resolve(null); // キャンセル
      resolve(stdout.trim() || null);
    });
  });
}
const startAt = dir => (dir && fs.existsSync(dir) ? dir : os.homedir());

// macOS: 選んだ場所は argv で渡す(スクリプトに文字列を埋め込まない)
const mac = chooser => `on run argv
  activate
  set p to ${chooser} default location (POSIX file (item 1 of argv))
  return POSIX path of p
end run`;

function pickFolder(dir) {
  const start = startAt(dir);
  if (process.platform === 'darwin') {
    return run('osascript', ['-e', mac('choose folder with prompt "保存する場所を選んでください"'), start]);
  }
  if (process.platform === 'win32') {
    return run('powershell', ['-NoProfile', '-STA', '-Command',
      'Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; ' +
      '$d.SelectedPath = $env:BD_START; if ($d.ShowDialog() -eq "OK") { $d.SelectedPath }'], { BD_START: start });
  }
  return run('zenity', ['--file-selection', '--directory', '--title=保存する場所を選んでください', `--filename=${start}/`]);
}

function pickFile(dir) {
  const start = startAt(dir);
  if (process.platform === 'darwin') {
    return run('osascript', ['-e', mac('choose file with prompt "開くプロジェクトを選んでください"'), start]);
  }
  if (process.platform === 'win32') {
    return run('powershell', ['-NoProfile', '-STA', '-Command',
      'Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.OpenFileDialog; ' +
      '$d.Filter = "以前の Branch Deck のファイル (*.branchdeck)|*.branchdeck"; $d.InitialDirectory = $env:BD_START; ' +
      'if ($d.ShowDialog() -eq "OK") { $d.FileName }'], { BD_START: start });
  }
  return run('zenity', ['--file-selection', '--title=開くプロジェクトを選んでください',
    '--file-filter=以前の Branch Deck のファイル | *.branchdeck', `--filename=${start}/`]);
}

module.exports = { pickFolder, pickFile };
