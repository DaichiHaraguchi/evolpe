// スライドを画像にするときの合言葉(サーバーと、アシスタント用の MCP サーバーの間だけで使う)
// MCP サーバーは別のプロセスなので、画面にスライドを描いてもらうときは、サーバーの HTTP の窓口に頼む。
// その窓口を、ほかのプログラムから使われないように、起動のたびに作る合言葉で確かめる(server/features/assistant.js が MCP サーバーに渡す)
const crypto = require('crypto');
module.exports = process.env.EVOLPE_RENDER_TOKEN || crypto.randomBytes(24).toString('hex');
