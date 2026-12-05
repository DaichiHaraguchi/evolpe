// この PC に入っているフォントの一覧(OS ごとの方法で取得し、しばらく覚えておく)
// 結果: [{ name: 保存に使う正式名, label: 画面に出す名前(日本語名があれば日本語) }]
const { execFile } = require('child_process');

const run = (cmd, args) => new Promise(resolve => {
  execFile(cmd, args, { timeout: 20000, maxBuffer: 8 * 1024 * 1024 }, (err, stdout) => resolve(err ? '' : String(stdout)));
});

// フォント名として安全な文字だけ(引用符・記号など、表示の仕組みを壊せる文字は除く)
const SAFE = /^[^"'`\\;:<>{}()\[\]\n\r\t]{1,80}$/u;

async function fetchFonts() {
  if (process.platform === 'darwin') {
    const js = 'ObjC.import("AppKit"); const fm = $.NSFontManager.sharedFontManager;' +
      'JSON.stringify(ObjC.deepUnwrap(fm.availableFontFamilies).map(f => [f, ObjC.unwrap(fm.localizedNameForFamilyFace(f, $())) || f]))';
    try { return JSON.parse(await run('osascript', ['-l', 'JavaScript', '-e', js])).map(([name, label]) => ({ name, label })); } catch { return []; }
  }
  if (process.platform === 'win32') {
    const out = await run('powershell', ['-NoProfile', '-Command',
      'Add-Type -AssemblyName System.Drawing; (New-Object System.Drawing.Text.InstalledFontCollection).Families | ForEach-Object { $_.Name }']);
    return out.split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(name => ({ name, label: name }));
  }
  const out = await run('fc-list', [':', 'family']);
  const names = new Set(out.split('\n').map(l => l.split(',')[0].trim()).filter(Boolean));
  return [...names].map(name => ({ name, label: name }));
}

let cache = null;
async function listFonts() {
  if (!cache || Date.now() - cache.at > 10 * 60 * 1000) {
    const seen = new Set();
    const fonts = (await fetchFonts())
      .filter(f => SAFE.test(f.name) && !f.name.startsWith('.') && !seen.has(f.name) && seen.add(f.name))
      .map(f => ({ name: f.name, label: SAFE.test(f.label) ? f.label : f.name }))
      .sort((a, b) => a.label.localeCompare(b.label, 'ja'));
    cache = { at: Date.now(), fonts };
  }
  return cache.fonts;
}

module.exports = { listFonts };
