// 試し/字の束/画素を比べる.mjs : 設計書_字の束.md の C10。前の細かい枚と、今の束で、同じ字を同じ Chrome で描き、画面の絵が 1 バイトも違わないかを見る。
// 使い方: node 試し/字の束/画素を比べる.mjs [前の枚の置き場] [束の置き場]
//   前の枚の置き場 … 決めなければ 出力/字の道具/古い枚(試し/字を束にする.mjs が、細かい枚が最後にあった版から写す)
//   束の置き場     … 決めなければ public/fonts
// 外へは通信しない: 小さい配り口は 127.0.0.1 の空き番号だけ。Chrome は 127.0.0.1 のほかの名前を引けない(--host-resolver-rules)。
// 読んだ物を全部見て、127.0.0.1 の外が 1 つでもあれば止まる。書くのは 出力/字の道具/画素/ だけ。ふつうの試験(確かめる.mjs)は、これを動かさない。
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { BROWSERS, launch, closeBrowser, openCase } from '../cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, '出力', '字の道具', '画素');
const [OLD, NEW] = [process.argv[2] || path.join(ROOT, '出力', '字の道具', '古い枚'), process.argv[3] || path.join(ROOT, 'public', 'fonts')].map((p) => path.resolve(p));
const MOTO = path.join(ROOT, '試し', '字の束', '元');
const JA = ['zen-kaku-gothic-new', 'zen-maru-gothic', 'zen-old-mincho', 'yusei-magic', 'dela-gothic-one'];
const BLOCKED = [8830, 4800, 4801, 4910, 8765, 8820, 8770, 8807];
const RANGE_OK = /^U\+[0-9a-fA-F]{1,6}(?:-[0-9a-fA-F]{1,6})?(?:, U\+[0-9a-fA-F]{1,6}(?:-[0-9a-fA-F]{1,6})?)*$/;
const FILE_OK = /^[a-z0-9-]+\.woff2$/;

// 見本の文: テンプレートの字を全部(site.json の文字列)+ かな・カタカナ・よく使う漢字・欧文・記号・数字・カーニングの組
const tplChars = new Set();
const walk = (v) => { if (typeof v === 'string') for (const c of v) tplChars.add(c); else if (v && typeof v === 'object') for (const x of Object.values(v)) walk(x); };
for (const t of fs.readdirSync(path.join(ROOT, 'public', 'templates'))) {
  const p = path.join(ROOT, 'public', 'templates', t, 'site.json');
  if (fs.existsSync(p)) walk(JSON.parse(fs.readFileSync(p, 'utf8')));
}
const extra = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをんがぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽぁぃぅぇぉっゃゅょゎー'
  + 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲンガギグゲゴヴッャュョー'
  + '日本語永遠世界東京大阪名古屋営業時間予約電話番号住所地図料金税込円月火水木金土祝休季節限定新着情報会社概要採用問合'
  + 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789'
  + '!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~、。・「」『』()【】〜!?:;'
  + ' AVATAR To Wa Yo LT Ty P. V. 1/2 ffi fl —– …';
const lines = [];
let cur = '';
for (const c of [...new Set([...extra, ...tplChars])].filter((c) => c !== '\n' && c !== '\r' && c !== '\t')) {
  cur += c;
  if ([...cur].length >= 40) { lines.push(cur); cur = ''; }
}
if (cur) lines.push(cur);
// 並んだ字の組(カーニング)も見る: 文として続く行
lines.push('AVATAR To Wa Yo LT Ty P. V. ffi fl', 'こんにちは、世界。日本語の文章です。営業時間は10:00〜18:00です。', 'Café & Bar <Open> "2026" ¥1,000 (税込)');

function page(dir, id, face, w) {
  const rows = face.ファイル.filter((x) => x.太さ.includes(w));
  for (const x of rows) if (!FILE_OK.test(x.ファイル) || !RANGE_OK.test(x.範囲)) throw new Error(`${id}: face.json の名前か範囲の形が違います(${x.ファイル})`);
  const css = rows.map((x) => `@font-face{font-family:"T";font-weight:${w};src:url(/${dir}/${id}/${x.ファイル}) format("woff2");unicode-range:${x.範囲};font-display:block}`).join('\n');
  const body = lines.map((l) => `<div>${l.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</div>`).join('');
  return `<!doctype html><meta charset="utf-8"><style>${css}\nhtml,body{margin:0;background:#fff}#t{font-family:"T";font-weight:${w};font-size:28px;line-height:44px;color:#000;padding:8px;width:1200px;-webkit-font-smoothing:antialiased}</style><div id="t">${body}</div>`;
}

const pages = new Map();
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]);
  if (pages.has(u)) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return res.end(pages.get(u)); }
  const m = /^\/(old|new)\/([a-z0-9-]+)\/([a-z0-9-]+\.woff2)$/.exec(u);
  if (m) {
    const p = path.join(m[1] === 'old' ? OLD : NEW, m[2], m[3]);
    if (fs.existsSync(p)) { res.writeHead(200, { 'content-type': 'font/woff2' }); return res.end(fs.readFileSync(p)); }
  }
  res.writeHead(404); res.end();
});
let port;
do { await new Promise((r) => server.listen(0, '127.0.0.1', r)); port = server.address().port; if (BLOCKED.includes(port)) await new Promise((r) => server.close(r)); } while (BLOCKED.includes(port));

fs.mkdirSync(OUT, { recursive: true });
const br = await launch(BROWSERS[0], path.join(OUT, 'profile'), ['--force-device-scale-factor=1', '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1']);
let bad = 0;
try {
  for (const id of JA) {
    const oldFace = JSON.parse(fs.readFileSync(path.join(MOTO, `${id}.face.json`), 'utf8'));
    const newFace = JSON.parse(fs.readFileSync(path.join(NEW, id, 'face.json'), 'utf8'));
    for (const w of [400, 700]) {
      if (!oldFace.ファイル.some((x) => x.太さ.includes(w))) continue;
      const shots = [];
      for (const [dir, face] of [['old', oldFace], ['new', newFace]]) {
        const key = `/${dir}-${id}-${w}.html`;
        pages.set(key, page(dir, id, face, w));
        const pg = await openCase(br.cdp, `http://127.0.0.1:${port}${key}`, { settle: 300 });
        await pg.S('Emulation.setDeviceMetricsOverride', { width: 1240, height: 800, deviceScaleFactor: 1, mobile: false });
        await pg.ev('document.fonts.ready.then(() => 1)');
        // 全部の字の枚が読み終わるまで待つ(読みかけの枚があると、予備の字で描かれる)
        for (let i = 0; i < 100 && (await pg.ev('[...document.fonts].some((f) => f.status === "loading") ? 1 : 0')); i++) await new Promise((r) => setTimeout(r, 100));
        const loaded = await pg.ev('[...document.fonts].filter((f) => f.status === "loaded").length');
        const r = JSON.parse(await pg.ev('JSON.stringify((() => { const b = document.getElementById("t").getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height }; })())'));
        const shot = await pg.S('Page.captureScreenshot', { format: 'png', clip: { x: r.x, y: r.y, width: r.w, height: r.h, scale: 1 }, captureBeyondViewport: true });
        // 読めた物も読めなかった物も、全部 127.0.0.1 の配り口からか
        const got = JSON.parse(await pg.ev('JSON.stringify([location.href, ...performance.getEntriesByType("resource").map((e) => e.name)])'));
        const outside = [...got, ...pg.failed.map((f) => f.url)].filter((u) => !u.startsWith(`http://127.0.0.1:${port}/`));
        if (outside.length) throw new Error('127.0.0.1 の外へ行こうとした: ' + outside[0]);
        shots.push({ buf: Buffer.from(shot.data, 'base64'), loaded });
        await pg.close();
      }
      const same = Buffer.compare(shots[0].buf, shots[1].buf) === 0;
      if (!same) {
        bad++;
        fs.writeFileSync(path.join(OUT, `${id}-${w}-前.png`), shots[0].buf);
        fs.writeFileSync(path.join(OUT, `${id}-${w}-束.png`), shots[1].buf);
      }
      console.log(`${same ? '○' : '×'} ${id} ${w}: 字 ${[...lines.join('')].length}・読んだ枚 前 ${shots[0].loaded} / 束 ${shots[1].loaded}・絵 ${shots[0].buf.length} / ${shots[1].buf.length} バイト`);
    }
  }
} finally {
  await closeBrowser(br);
  server.close();
}
console.log(bad ? `違いあり ${bad}(絵は ${path.relative(ROOT, OUT)})` : '画素の違い 0');
process.exit(bad ? 1 : 0);
