// 画像・動画: プロジェクトのフォルダ(images/・videos/)に保存し、プロジェクトの部品として扱う
// 安全のため、決まった種類だけを受け付け、ファイルの先頭の数バイトで種類を確かめる(拡張子では決めない)
// - 画像: PNG / JPEG / GIF / WebP(SVG はスクリプトを含められるので受け付けない)
// - 動画: MP4 / WebM(中の形式が再生できるかは、画面で読み込んで確かめる)
const crypto = require('crypto');

const MAX_BYTES = 10 * 1024 * 1024;

// ファイルの中身から種類を判定する
function sniff(buf) {
  if (buf.length >= 8 && buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'image/png';
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.length >= 6 && /^GIF8[79]a$/.test(buf.subarray(0, 6).toString('latin1'))) return 'image/gif';
  if (buf.length >= 12 && buf.subarray(0, 4).toString('latin1') === 'RIFF' && buf.subarray(8, 12).toString('latin1') === 'WEBP') return 'image/webp';
  return null;
}

// base64 の画像を検証して { id, mime, data } にする。id は中身から作る(同じ画像は同じ id)
function fromBase64(data) {
  if (typeof data !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(data)) throw new Error('画像のデータが正しくありません');
  const buf = Buffer.from(data, 'base64');
  if (!buf.length) throw new Error('画像が空です');
  if (buf.length > MAX_BYTES) throw new Error('画像が大きすぎます(10MB まで)');
  const mime = sniff(buf);
  if (!mime) throw new Error('PNG / JPEG / GIF / WebP の画像だけ追加できます');
  const id = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 32);
  return { id, mime, data: buf.toString('base64') };
}

const EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp' };
const MIME = Object.fromEntries(Object.entries(EXT).map(([m, e]) => [e, m]));

// ---- 動画 ----
const VIDEO_MAX_BYTES = 500 * 1024 * 1024;

// 動画ファイルの先頭から種類を判定する
// - MP4: 4〜8 バイト目が「ftyp」。QuickTime(.mov。ブランド「qt  」)は受け付けない
// - WebM: EBML の印(1A 45 DF A3)と、先頭近くの DocType「webm」(Matroska の .mkv は受け付けない)
function sniffVideo(buf) {
  if (buf.length >= 12 && buf.subarray(4, 8).toString('latin1') === 'ftyp' && buf.subarray(8, 12).toString('latin1') !== 'qt  ') return 'video/mp4';
  if (buf.length >= 4 && buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    const head = buf.subarray(0, 64).toString('latin1');
    const at = head.indexOf('\x42\x82'); // DocType の要素
    if (at >= 0 && head.slice(at + 3, at + 7) === 'webm') return 'video/webm';
  }
  return null;
}
const VIDEO_EXT = { 'video/mp4': 'mp4', 'video/webm': 'webm' };
const VIDEO_MIME = { mp4: 'video/mp4', webm: 'video/webm' };

module.exports = { fromBase64, EXT, MIME, MAX_BYTES, sniffVideo, VIDEO_EXT, VIDEO_MIME, VIDEO_MAX_BYTES };
