// open.mjs : 「ノーコードサイト工房を開く.bat」が動かす物。8830 で工房を立てて、ブラウザで開く(設計書 4-1・U23-1)。
// 8830 がふさがっている時は、別の番号にせず、やさしい文を出して止まる(ほかの物は止めない)。止めるのはこの窓を閉じる(か Ctrl+C)。
// Node の標準の機能だけ。外へは通信しない。何も消さない。
// 試験用: 環境変数 NOCODE_KOUBOU_PORT で番号を変えられる(試験が空き番号で動かすため)。--ブラウザなし でブラウザを開かない。
import { spawn } from 'node:child_process';
import { startOrExplain, DEFAULT_PORT } from './server.mjs';

const major = Number(process.versions.node.split('.')[0]);
if (major < 20) {
  console.error(`\nこのパソコンの Node は古い版(${process.versions.node})です。Node 20 以上を入れてから、もう一度開いてください。`);
  process.exit(2);
}

// 環境変数の番号は、ほかの道具が使う番号(4800・4801・4910・8765・8820・8770)と、1024〜65535 の外を断る(区切り 3 の安全点検 3)
const FORBIDDEN_PORTS = [4800, 4801, 4910, 8765, 8820, 8770];
const envPort = process.env.NOCODE_KOUBOU_PORT;
let port = DEFAULT_PORT;
if (envPort !== undefined) {
  const n = /^\d{1,5}$/.test(envPort) ? Number(envPort) : NaN;
  if (!Number.isInteger(n) || n < 1024 || n > 65535 || FORBIDDEN_PORTS.includes(n)) {
    console.error('\n環境変数 NOCODE_KOUBOU_PORT の番号は使えません。1024 から 65535 までの数で、ほかの道具が使っている番号(' + FORBIDDEN_PORTS.join('・') + ')以外にしてください。');
    console.error('番号を決めなくてよければ、環境変数を空にして開いてください(ふだんは ' + DEFAULT_PORT + ' を使います)。');
    process.exit(2);
  }
  port = n;
}
// 試験用: 番号の確かめだけして、工房は立てずに終わる(禁止の番号の試験が、本当にその番号を使わないため)
if (process.argv.includes('--番号だけ確かめる')) { console.log(`番号 ${port} でよい`); process.exit(0); }
const r = await startOrExplain({ port });
if (!r.ok) {
  console.error(`\n${r.message}`);
  console.error('工房がもう開いているのかもしれません。開いているなら、ブラウザで http://127.0.0.1:' + port + '/ を見てください。');
  console.error('そうでなければ、その番号を使っている物を閉じてから、もう一度開いてください。');
  process.exit(2);
}

const url = `http://127.0.0.1:${r.app.port}/`;
console.log('\nノーコードサイト工房を始めました。');
console.log(`  ${url}`);
console.log('  ブラウザが開かない時は、上の行の道を、ブラウザの上の欄に貼ってください。');
console.log('  この窓を閉じると、工房も止まります(閉じる前に、画面で「保存済み」を確かめてください)。\n');

if (!process.argv.includes('--ブラウザなし')) {
  try {
    const child = process.platform === 'win32'
      ? spawn('cmd.exe', ['/c', 'start', '', url], { stdio: 'ignore', detached: true, windowsHide: true })
      : spawn(process.platform === 'darwin' ? 'open' : 'xdg-open', [url], { stdio: 'ignore', detached: true });
    child.on('error', () => console.log('ブラウザを自分で開けませんでした。上の道を貼って開いてください。'));
    child.unref();
  } catch { console.log('ブラウザを自分で開けませんでした。上の道を貼って開いてください。'); }
}
