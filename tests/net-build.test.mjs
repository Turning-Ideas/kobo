// 単位 N21b: ネット用を確かめる.mjs(上げる前の見張り)の試験。動かし方: node --test tests/net-build.test.mjs
// ・今の本番の形(build で 出力/_tmp/ の下に作った物)は通る。
// ・悪い見本(当たりを 1 つずつ入れた写し)は全部止まる。「止まった」だけでなく、当たった理由の文まで見る。
// 書き先は 出力/_tmp/ の下だけ。後始末は safeCleanTmp(500 個の上限があるので、見本 1 つごとに片づける)。外へ通信しない。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { build, zipFingerprint } from '../ネット用に作る.mjs';
import { check } from '../ネット用を確かめる.mjs';
import { W, re } from '../外に出さない言葉.mjs';
import { makeZip, crc32 } from '../public/core/zip.mjs';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `net-check-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
const clean = (p) => safeCleanTmp(p, { workDir: ROOT });
after(() => { clean(TMP); });

const ORIGIN = 'https://koubou-test.pages.dev';
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

function walk(dir, base = dir, out = new Map()) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, base, out);
    else out.set(path.relative(base, p).split(path.sep).join('/'), fs.readFileSync(p));
  }
  return out;
}

// 本番の形(全部入り)は 1 回だけ作る。小さい試しの形も 1 回だけ作って、悪い見本の元にする
const fullBuild = build({ origin: ORIGIN, outBase: path.join(TMP, 'full') });
const miniBuild = build({ origin: ORIGIN, 試し: true, outBase: path.join(TMP, 'mini') });
const BASE = walk(miniBuild.中身);
assert.ok(BASE.size >= 8 && BASE.has('net/kakunin.js') && BASE.has('net/page.css') && BASE.has('_headers'), '元の見本が小さすぎる');

// ---- 見本の絵(バイトから作る) ----
const be32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n); return b; };
const chunk = (type, data) => { const t = Buffer.from(type, 'latin1'); return Buffer.concat([be32(data.length), t, data, be32(crc32(new Uint8Array(Buffer.concat([t, data]))))]); };
function png(extraChunks = []) {
  const ihdr = Buffer.concat([be32(1), be32(1), Buffer.from([8, 0, 0, 0, 0])]);
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr), ...extraChunks, chunk('IDAT', zlib.deflateSync(Buffer.from([0, 0]))), chunk('IEND', Buffer.alloc(0))]);
}
const text = (k, v) => chunk('tEXt', Buffer.from(`${k}\0${v}`, 'latin1'));
const seg = (marker, data) => { const len = Buffer.alloc(2); len.writeUInt16BE(data.length + 2); return Buffer.concat([Buffer.from([0xFF, marker]), len, Buffer.from(data)]); };
function jpeg(withComment) {
  const parts = [Buffer.from([0xFF, 0xD8]), seg(0xE0, Buffer.concat([Buffer.from('JFIF\0', 'latin1'), Buffer.from([1, 1, 0, 0, 1, 0, 1, 0, 0])]))];
  if (withComment) {
    parts.push(seg(0xE1, Buffer.from('http://ns.adobe.com/xap/1.0/\0<x:xmpmeta>GPSLatitude</x:xmpmeta>', 'latin1')));
    parts.push(seg(0xFE, Buffer.from('撮った場所のメモ', 'utf8')));
  }
  parts.push(seg(0xDB, Buffer.concat([Buffer.from([0]), Buffer.alloc(64, 8)])));
  parts.push(seg(0xC0, Buffer.from([8, 0, 1, 0, 1, 1, 1, 0x11, 0])));
  parts.push(seg(0xC4, Buffer.concat([Buffer.from([0x00]), Buffer.alloc(16, 0), Buffer.from([1])])));
  parts.push(seg(0xDA, Buffer.from([1, 1, 0, 0, 0x3F, 0])));
  parts.push(Buffer.from([0x12, 0x34, 0xFF, 0xD9]));
  return Buffer.concat(parts);
}

// ---- 悪い見本を作る道具 ----
// 元の見本の写しに変更を入れ、名簿(名簿.json のファイル一覧)と ZIP を作り直して書く。
// 「名簿を直さない」「ZIP を直さない」を選べば、その食い違いだけが当たりになる。
let nSample = 0;
function sample(mut, { 名簿 = true, zip = true, zipName = null } = {}) {
  const files = new Map(BASE);
  const extra = {};
  mut(files, extra);
  const dir = path.join(TMP, `s${++nSample}`);
  const root = path.join(dir, '中身');
  if (名簿) {
    const r = JSON.parse(files.get('名簿.json').toString('utf8'));
    r.ファイル = [...files.entries()].filter(([k, v]) => k !== '名簿.json' && v).map(([k, v]) => ({ 道: k, 大きさ: v.length, 指紋: sha(v) })).sort((a, b) => (a.道 < b.道 ? -1 : 1));
    if (extra.roster) extra.roster(r);
    files.set('名簿.json', Buffer.from(JSON.stringify(r, null, 1) + '\n', 'utf8'));
  }
  for (const [k, v] of files) {
    if (!v) continue;
    const dest = path.join(root, ...k.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, v);
  }
  if (zip) {
    const list = [...files.entries()].filter(([, v]) => v).map(([道, データ]) => ({ 道, データ })).sort((a, b) => (a.道 < b.道 ? -1 : 1));
    const zl = extra.zipList ? extra.zipList(list) : list;
    const z = makeZip(zl.map((f) => ({ 名前: f.道, データ: new Uint8Array(f.データ) })));
    const name = zipName ? zipName(list) : `nocode-koubou-net_${list.length}files_${zipFingerprint(list)}.zip`;
    fs.writeFileSync(path.join(dir, name), z.data);
    if (extra.secondZip) fs.writeFileSync(path.join(dir, 'nocode-koubou-net_1files_00000000.zip'), z.data);
  }
  return dir;
}
const append = (name, s) => (files) => files.set(name, Buffer.concat([files.get(name), Buffer.from(s, 'utf8')]));
const replaceIn = (name, a, b) => (files) => {
  const t = files.get(name).toString('utf8');
  assert.ok(t.includes(a), `${name} に「${a.slice(0, 30)}」が無い(見本の作り方が古い)`);
  files.set(name, Buffer.from(t.replace(a, () => b), 'utf8'));
};

const GOOD_SVG = '<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>';
// 悪い見本 1 つ: 作る → 確かめる → 理由の文まで見る → 片づける
function mustStop(label, dir, re, opts = { 本番: true }) {
  try {
    const ps = check(dir, opts);
    assert.ok(ps.length > 0, `${label}: 止まりませんでした`);
    assert.ok(ps.some((p) => re.test(p)), `${label}: 止まったが、狙った理由ではない:\n${ps.join('\n')}`);
  } finally { clean(dir); }
}

test('1 今の本番の形(全部入り)は通る。試しの形も通る', () => {
  assert.deepEqual(check(fullBuild.dir, { 本番: true }), []);
  assert.deepEqual(check(fullBuild.中身, { 本番: true }), []); // 「中身/」を渡しても同じ
  assert.deepEqual(check(miniBuild.dir, { 本番: false }), []);
  assert.ok(fullBuild.数 > 100);
});

test('2 元の見本(小さい形を写して作り直した物)は通る。見本づくりの確かめ', () => {
  const dir = sample(() => {});
  try { assert.deepEqual(check(dir, { 本番: true }), []); } finally { clean(dir); }
});

const BAD = [
  // --- 名簿 ---
  ['名簿に無いファイル(net/extra.js)', (f) => f.set('net/extra.js', Buffer.from('1;')), /名簿に無いファイル/, { 名簿: false }],
  ['名簿にあるのに無いファイル', (f) => f.set('net/page.css', null), /中身に無いファイル: net\/page\.css/, { 名簿: false }],
  ['名簿の指紋と中身が違う', append('net/kakunin.js', '\n// 変えた'), /指紋と中身が違います/, { 名簿: false }],
  ['名簿の大きさが違う', () => {}, /大きさと中身が違います/, { extra: { roster: (r) => { r.ファイル[0].大きさ += 1; } } }],
  ['名簿.json が無い', (f) => f.set('名簿.json', null), /名簿\.json がありません/, { 名簿: false }],
  ['元の名簿に載っていない物(中身も名簿も同じに足した)', (f) => f.set('net/extra2.js', Buffer.from('1;')), /元の名簿.*載っていない/],
  // --- 入れてはいけない名前・種類 ---
  ['出力/ の物', (f) => f.set('出力/x.html', Buffer.from('<p>x</p>')), /入れてはいけない/],
  ['tests/ の物', (f) => f.set('tests/a.mjs', Buffer.from('1;')), /入れてはいけない/],
  ['.md の物', (f) => f.set('net/README.md', Buffer.from('# x')), /\.md/],
  ['lib/ の物', (f) => f.set('lib/a.mjs', Buffer.from('1;')), /入れてはいけない/],
  ['server.mjs', (f) => f.set('server.mjs', Buffer.from('1;')), /入れてはいけない/],
  ['窓の JS の単独のファイル(canvas-agent.js)', (f) => f.set('canvas-agent.js', Buffer.from('1;')), /canvas-agent\.js/],
  ['点で始まる名前', (f) => f.set('net/.hidden.js', Buffer.from('1;')), /点で始まる/],
  ['入れてよい種類ではない(.exe)', (f) => f.set('net/a.exe', Buffer.from('MZ')), /種類/],
  // --- 社内の言葉・PC の道 ---
  ['社内の言葉(名前の 1 字)', append('net/page.css', `\n/* ${W.name} */`), re(W.name)],
  ['社内の言葉(会社のフォルダ)', append('net/fuda-check.mjs', `\n// ${W.co}`), re(W.co)],
  ['社内の言葉(部屋の名前)', replaceIn('net/kakunin.html', '</body>', `<p>${W.office}</p></body>`), re(W.office)],
  ['社内の言葉(役の名前)', append('net/kakunin.js', `\n// ${W.checker}`), re(W.checker)],
  ['アカウント名', append('net/kakunin.js', `\n// ${W.account}`), re(W.account)],
  ['PC の利用者名', append('net/kakunin.js', `\n// ${W.pcUser}`), re(W.namePart)],
  ['PC の道 C:\\Users\\', append('net/kakunin.js', '\n// C:\\Users\\x\\a.txt'), /C:\\/],
  ['PC のドライブの道 D:\\work', append('net/kakunin.js', '\n// D:\\work'), /ドライブ/],
  ['PC の道 /home/', append('net/kakunin.js', '\n// /home/x'), /\/home\//],
  ['PC の道 /Users/', append('net/kakunin.js', '\n// /Users/x'), /\/Users\//],
  ['PC の道(ダウンロード)', append('net/kakunin.js', `\n// ${W.downloads}`), re(W.downloads)],
  ['社内の道 会社/', append('net/kakunin.js', '\n// ../会社/x'), /会社\//],
  ['社内の言葉(作った物の置き場)', append('net/kakunin.js', `\n// ${W.works}`), re(W.works)],
  ['社内の道 出力/', append('net/kakunin.js', '\n// 出力/x'), /出力\//],
  ['localhost', append('net/kakunin.js', '\n// localhost'), /localhost/],
  ['会社の道具の番号 8830', append('net/kakunin.js', '\nconst p = 8830;'), /番号/],
  // --- 鍵・メール ---
  ['鍵の形 sk-', append('net/kakunin.js', '\n// sk-abcdefghijklmnop12345'), /sk-/],
  ['鍵の形 AKIA', append('net/kakunin.js', '\n// AKIA' + 'ABCDEFGHIJKLMNOP'), /AKIA/],
  ['鍵の形 ghp_', append('net/kakunin.js', '\n// ghp_abcdefghijklmnopqrst'), /ghp_/],
  ['鍵の形 -----BEGIN', append('net/kakunin.js', '\n// -----BEGIN ' + 'PRIVATE KEY-----'), /BEGIN/],
  ['鍵の置き場 .env', append('net/kakunin.js', '\n// read .env'), /\.env/],
  ['鍵の形 Bearer', append('net/kakunin.js', '\n// Authorization: Bearer abcdef123456'), /Bearer/],
  ['メールの形', append('net/kakunin.js', '\n// someone@example.com'), /メール/],
  // --- 通信 ---
  ['外の住所', append('net/kakunin.js', '\nfetch("https://evil.example.net/x");'), /外の住所/],
  ['sendBeacon', append('net/kakunin.js', '\nnavigator.sendBeacon("/x");'), /sendBeacon/],
  ['WebSocket', append('net/kakunin.js', '\nnew WebSocket("wss://x");'), /WebSocket/],
  ['XMLHttpRequest', append('net/kakunin.js', '\nnew XMLHttpRequest();'), /XMLHttpRequest/],
  // --- 絵の撮影情報 ---
  ['撮影情報つきの見本の絵(PNG の tEXt)', (f) => f.set('net/mihon.png', png([text('Comment', 'camera-owner')])), /撮影情報/],
  ['撮影情報つきの見本の絵(PNG の tEXt に C:\\Users\\ の道)', (f) => f.set('net/mihon.png', png([text('Source', 'C:\\Users\\someone\\Pictures\\a.png')])), /撮影情報|C:\\/],
  ['撮影情報つきの見本の絵(JPEG のコメントと XMP)', (f) => f.set('net/mihon.jpg', jpeg(true)), /撮影情報/],
  ['絵として読めない(.png の名前の字)', (f) => f.set('net/mihon.png', Buffer.from('not a png')), /絵/],
  // --- 札 ---
  ['_headers が 100 行を超える', (f) => f.set('_headers', Buffer.concat([f.get('_headers'), Buffer.from('# x\n'.repeat(100))])), /100 行/],
  ['窓の指紋が canvas.html と違う', ((f) => f.set('canvas.html', Buffer.from(f.get('canvas.html').toString('utf8').replace(/<script>/, '<script>/*x*/'), 'utf8'))), /窓の指紋/],
  ['HTML に札の規則が無い', (f) => f.set('_headers', Buffer.from(f.get('_headers').toString('utf8').replace('/net/kakunin\n', '/net/kakunin-x\n'), 'utf8')), /札の規則が無い/],
  ['札に unsafe-inline', (f) => f.set('_headers', Buffer.from(f.get('_headers').toString('utf8').replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"), 'utf8')), /札が基準に合いません/],
  ['CSP が同じ規則に 2 つ', (f) => f.set('_headers', Buffer.from(f.get('_headers').toString('utf8').replace('/404.html\n', "/404.html\n  Content-Security-Policy: default-src 'none'\n"), 'utf8')), /CSP が 2 個/],
  ['/* に CSP がある', (f) => f.set('_headers', Buffer.from(f.get('_headers').toString('utf8').replace('/*\n', "/*\n  Content-Security-Policy: default-src 'none'\n"), 'utf8')), /\/\*/],
  ['404.html が無い', (f) => f.set('404.html', null), /404\.html がありません/],
  // --- ZIP と数 ---
  ['ZIP の名前の数が違う', () => {}, /名前の数/, { opt: { zipName: (l) => `nocode-koubou-net_${l.length + 1}files_${zipFingerprint(l)}.zip` } }],
  ['ZIP の名前の指紋が違う', () => {}, /指紋が、中身と違います/, { opt: { zipName: (l) => `nocode-koubou-net_${l.length}files_${'0'.repeat(8)}.zip` } }],
  ['ZIP の名前の形が違う', () => {}, /名前の形/, { opt: { zipName: () => 'site.zip' } }],
  ['ZIP の中に 1 つ足りない', () => {}, /ZIP の中に無い/, { extra: { zipList: (l) => l.filter((f) => f.道 !== 'net/page.css') } }],
  ['ZIP の中の 1 つが 1 バイト違う', () => {}, /フォルダと違います/, { extra: { zipList: (l) => l.map((f) => (f.道 === 'net/page.css' ? { 道: f.道, データ: Buffer.concat([f.データ, Buffer.from(' ')]) } : f)) } }],
  ['ZIP にだけ入っているファイル', () => {}, /ZIP にだけ/, { extra: { zipList: (l) => [...l, { 道: 'net/zip-only.js', データ: Buffer.from('1;') }] } }],
  ['ZIP が無い', () => {}, /ZIP が 0 個/, { zip: false }],
  ['ZIP が 2 つ', () => {}, /ZIP が 2 個/, { extra: { secondZip: true } }],
  ['試しの ZIP の名前(本番では不可)', () => {}, /名前の形/, { opt: { zipName: (l) => `nocode-koubou-net-shiken_${l.length}files_${zipFingerprint(l)}.zip` } }],
  // --- N13c: 札の残りの項目・.svg・https: の無い住所 ---
  ['札: 工房の frame-src が self でない', (f) => f.set('_headers', Buffer.from(f.get('_headers').toString('utf8').replace("frame-src 'self'", "frame-src *"), 'utf8')), /札が基準に合いません/],
  ['札: 工房の base-uri が none でない', (f) => f.set('_headers', Buffer.from(f.get('_headers').toString('utf8').replace("base-uri 'none'", "base-uri 'self'"), 'utf8')), /札が基準に合いません/],
  ['札: 工房の form-action が none でない', (f) => f.set('_headers', Buffer.from(f.get('_headers').toString('utf8').replace("form-action 'none'", "form-action *"), 'utf8')), /札が基準に合いません/],
  ['札: 窓の img-src が blob: だけでない', (f) => f.set('_headers', Buffer.from(f.get('_headers').toString('utf8').replace('img-src blob:', 'img-src blob: https:'), 'utf8')), /札が基準に合いません/],
  ['札: 窓の style-src が self だけでない', (f) => f.set('_headers', Buffer.from(f.get('_headers').toString('utf8').replace("script-src 'sha256-{{", "script-src 'sha256-{{").replace(/(sha256-[A-Za-z0-9+/]{43}='; style-src) 'self'/, "$1 'self' 'unsafe-inline'"), 'utf8')), /札が基準に合いません/],
  ['.svg の中に <script', (f) => f.set('net/mihon.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>', 'utf8')), /<script/],
  ['.svg の中に onload=', (f) => f.set('net/mihon.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" onload="x()"></svg>', 'utf8')), /on…=/],
  ['絵があるのに、絵の道の札が無い', (f) => { f.set('net/mihon.svg', Buffer.from(GOOD_SVG, 'utf8')); f.set('_headers', Buffer.from(f.get('_headers').toString('utf8').replace('/*.svg', '/x.svg'), 'utf8')); }, /「\/\*\.svg」の規則がありません/],
  ['絵の道の札に sandbox が無い', (f) => { f.set('net/mihon.svg', Buffer.from(GOOD_SVG, 'utf8')); f.set('_headers', Buffer.from(f.get('_headers').toString('utf8').replace("img-src 'self' data:; sandbox;", "img-src 'self' data:;"), 'utf8')); }, /sandbox がありません/],
  ['.svg の中に外の住所', (f) => f.set('net/mihon.svg', Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><image href="https://evil.example.net/a.png"/></svg>', 'utf8')), /外の住所/],
  ['https: の無い外の住所 //名前.名前', append('net/kakunin.js', '\nconst u = "//evil.example.net/x.js";'), /外の住所/],
  // --- AI の欄(AI チャット欄 A9b): Anthropic の住所は net/ai-call.mjs の 1 か所・1 つの道だけ ---
  ['AI の送り先がほかのファイルにある', append('net/kakunin.js', '\nconst u = "https://api.anthropic.com/v1/messages";'), /net\/kakunin\.js: 外の住所/],
  ['ai-call.mjs に別の Anthropic の道', append('net/ai-call.mjs', '\nconst v = "https://api.anthropic.com/v1/files";'), /net\/ai-call\.mjs: 外の住所/],
  ['札: 編集画面でない道(/)に AI の送り先', replaceIn('_headers', "connect-src 'self'; font-src", "connect-src 'self' https://api.anthropic.com/v1/messages; font-src"), /札が基準に合いません/],
  // --- 大きい直し(設計書_使いながら直すAI 14 章): GitHub の住所は net/gh-call.mjs の 2 つだけ・試しの工房の形は net/ai-big-ui.js だけ ---
  ['GitHub の送り先がほかのファイルにある', append('net/kakunin.js', '\nconst u = "https://api.github.com";'), /net\/kakunin\.js: 外の住所/],
  ['gh-call.mjs に別の GitHub の道', (f) => f.set('net/gh-call.mjs', Buffer.from('export const API = "https://api.github.com";\nconst v = "https://api.github.com/repos/x/y";\n', 'utf8')), /net\/gh-call\.mjs: 外の住所/],
  ['試しの工房の形がほかのファイルにある', append('net/kakunin.js', '\nconst t = (pr) => `https://pr-${pr}.x`;'), /net\/kakunin\.js: 外の住所/],
  ['GitHub の鍵の形(github_pat_ + 20 字以上)', append('net/kakunin.js', `\nconst k = "github_pat_${'A1'.repeat(15)}";`), /鍵の形\(github_pat_\)/],
  ['札: 編集画面でない道(/)に GitHub', replaceIn('_headers', "connect-src 'self'; font-src", "connect-src 'self' https://api.github.com; font-src"), /札が基準に合いません/],
];

test('3 悪い見本の数が 40 通り以上ある', () => { assert.ok(BAD.length >= 40, `悪い見本が少ない: ${BAD.length}`); });
BAD.forEach(([label, mut, re, o = {}], i) => {
  test(`3-${i + 1} 悪い見本: ${label} → 止まる`, () => {
    const dir = sample((f, ex) => { mut(f); if (o.extra) Object.assign(ex, o.extra); }, { 名簿: o.名簿 !== false, zip: o.zip !== false, zipName: o.opt && o.opt.zipName });
    mustStop(label, dir, re);
  });
});

test('4 出どころが本番の形でないと止まる(127.0.0.1・pages.dev でない名前)', () => {
  for (const [label, origin, re] of [
    ['127.0.0.1(試験用の出どころ)', `http://127.0.0.1:${40000 + (process.pid % 10000)}`, /本番の出どころ|127\.0\.0\.1/],
    ['pages.dev でない名前', 'https://example.org', /本番の出どころ/],
  ]) {
    const r = build({ origin, 試し: true, outBase: path.join(TMP, `o${++nSample}`) });
    mustStop(label, r.dir, re);
    // 試験用の見張り(--本番 なし)なら 127.0.0.1 は通る
  }
  const r2 = build({ origin: 'http://127.0.0.1:45999', 試し: true, outBase: path.join(TMP, `o${++nSample}`) });
  try { assert.deepEqual(check(r2.dir, { 本番: false }), []); } finally { clean(path.dirname(r2.dir)); }
});

test('5 出どころの印(v4/index.html の meta)が名簿と違うと止まる', () => {
  // 全部入りの写しは大きいので、必要な 4 つだけを写した小さい形にする
  const dir = sample((f) => {
    f.set('v4/index.html', fullBuildFiles().get('v4/index.html'));
    f.set('v4/index.html', Buffer.from(f.get('v4/index.html').toString('utf8').replace(`content="${ORIGIN}"`, 'content="https://other.pages.dev"'), 'utf8'));
  });
  mustStop('meta の出どころが違う', dir, /出どころ」の印/);
});
let _fb = null;
const fullBuildFiles = () => (_fb ??= walk(fullBuild.中身));

test('6 命令の口: 通ると終わりの番号 0、止まると 1。当たりは 1 行ずつ日本語で出る', () => {
  const script = path.join(ROOT, 'ネット用を確かめる.mjs');
  const ok = spawnSync(process.execPath, [script, fullBuild.dir, '--本番'], { encoding: 'utf8' });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  assert.match(ok.stdout, /通りました/);
  const dir = sample(append('net/kakunin.js', `\n// ${W.name}`));
  try {
    const ng = spawnSync(process.execPath, [script, dir, '--本番'], { encoding: 'utf8' });
    assert.equal(ng.status, 1);
    assert.match(ng.stdout, re(`当たり: net/kakunin.js: 社内の言葉「${W.name}」`));
  } finally { clean(dir); }
  assert.equal(spawnSync(process.execPath, [script], { encoding: 'utf8' }).status, 2);
  assert.equal(spawnSync(process.execPath, [script, path.join(TMP, 'ない'), '--本番'], { encoding: 'utf8' }).status, 1);
});

test('7 道具は見るだけ: フォルダの中身を書きかえない・通信の命令を持たない', () => {
  const before = [...walk(fullBuild.dir)].map(([k, v]) => `${k}:${sha(v)}`).sort().join('\n');
  check(fullBuild.dir, { 本番: true });
  const after1 = [...walk(fullBuild.dir)].map(([k, v]) => `${k}:${sha(v)}`).sort().join('\n');
  assert.equal(after1, before);
  const src = fs.readFileSync(path.join(ROOT, 'ネット用を確かめる.mjs'), 'utf8');
  assert.ok(!/\bfetch\s*\(|node:http|node:https|node:net\b|child_process|writeFile|unlink|rmSync|rmdir/.test(src), '見るだけの道具に、書く・消す・通信の命令がある');
});

test('A9b 本番の形(鍵の窓 20 章): 工房の札には AI と GitHub の送り先がどこにも無い。編集画面の 3 つの道だけ、小窓に鍵の窓を入れてよい', () => {
  const h = fullBuildFiles().get('_headers').toString('utf8');
  const blocks = h.split(/\r?\n(?=\S)/);
  assert.deepEqual(blocks.filter((b) => b.includes('api.anthropic.com') || b.includes('api.github.com')), []);
  const withKagi = blocks.filter((b) => b.includes('frame-src \'self\' https://kagi.')).map((b) => b.split(/\r?\n/)[0].trim()).sort();
  assert.deepEqual(withKagi, ['/v4', '/v4/', '/v4/index.html']);
});
