// 単位 Z3: 字の形のファイル(public/fonts/)と名簿の試験(設計書 第 4 版 書き戻し 2 の 10-3)。動かし方: node --test tests/z3-fonts.test.mjs
// 見る事: 名簿の全部の行にファイル・ライセンス・出どころがある / 名簿にあるファイルは全部ある・名簿に無い物は 0 / woff2 の頭が wOF2 /
//   指紋が名簿と同じ(中身を変えていない)/ 合計 18MiB 以内 / PC の工房が .woff2 を font/woff2 で返す / ネット用の中身に全部入り、見張りを通る。
// ブラウザは使わない。外へ通信しない。番号は空き番号。書き先は 出力/_tmp/ の下だけ。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { build, rosterProblem } from '../ネット用に作る.mjs';
import { check, fontsAllowed, hideRanges, FONT_FACE_PATH } from '../ネット用を確かめる.mjs';
import { safeCleanTmp, fontEntries } from './_片づけ.mjs';
import { ownerOnly } from '../見張り.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const FONTS = path.join(PUB, 'fonts');
const TMP = path.join(ROOT, '出力', '_tmp', `z3-fonts-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 3000 }); }); // 全部入りの中身を 5 つ置く(字のほかの物が 1 つ約 300 個。字の分は片づけの道具が足す)

const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const readJson = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const MAX_FONTS = 18 * 1024 * 1024; // 字の合計の上限(10-3)
const MAX_ZIP = 25 * 1024 * 1024;   // ネット版の ZIP の上限(10-3)
const roster = readJson(path.join(FONTS, '名簿.json'));
const faceOf = (id) => readJson(path.join(FONTS, id, 'face.json'));
const MOTO = path.join(ROOT, '試し', '字の束', '元'); // 束にする前の Google の分け方(設計書_字の束.md 1 章)
const BUNDLE_SPLIT = 'google-120-16束';
const BUNDLE_SAMPLE = '400-mihon.woff2';
const MAX_RANGE = 20000; // 範囲の文字列の上限(render.mjs の RANGE_OK・canvas-agent.js の FONT_RANGE)
const MAX_SHEET = 2 * 1024 * 1024; // 1 枚の上限(canvas.js の MAX_FONT_SHEET)
// 範囲(U+3042, U+3044-3046)を字の番号の一覧に(試験の中で独自に読む。製品の読み方を使わない)
const cps = (r) => r.split(',').flatMap((p) => { const m = /^\s*U\+([0-9a-f]+)(?:-([0-9a-f]+))?\s*$/i.exec(p); assert.ok(m, p); const a = parseInt(m[1], 16); const b = m[2] ? parseInt(m[2], 16) : a; return Array.from({ length: b - a + 1 }, (_, i) => a + i); });

// 入れると決めた字(決定事項 2026-12-16 / 25)。id → [名前, 分類, 太さ]
const WANT = {
  'zen-kaku-gothic-new': ['Zen Kaku Gothic New', 'ゴシック', [400, 700]],
  'zen-maru-gothic': ['Zen Maru Gothic', '丸ゴシック', [400, 700]],
  'zen-old-mincho': ['Zen Old Mincho', '明朝', [400, 700]],
  'yusei-magic': ['Yusei Magic', '手書き', [400]],
  'dela-gothic-one': ['Dela Gothic One', '見出し', [400]],
  inter: ['Inter', '欧文', [400, 700]],
  montserrat: ['Montserrat', '欧文', [400, 700]],
};

test('Z3-1: 名簿の全部の行に、id・名前・分類・太さ・ファイルの一覧・ライセンス・出どころがある(決めた 7 つと同じ)', () => {
  assert.equal(roster.版, 1);
  assert.deepEqual(roster.字.map((f) => f.id).sort(), Object.keys(WANT).sort());
  for (const f of roster.字) {
    assert.match(f.id, /^[a-z-]+$/, f.id);
    const [name, kind, weights] = WANT[f.id];
    assert.equal(f.名前, name);
    assert.equal(f.分類, kind);
    assert.deepEqual(f.太さ, weights);
    assert.equal(typeof f.可変, 'boolean');
    assert.equal(f.一覧, 'face.json');
    assert.ok(Number.isInteger(f.枚数) && f.枚数 > 0 && Number.isInteger(f.大きさ) && f.大きさ > 0, f.id);
    assert.deepEqual(Object.keys(f.ライセンス).sort(), ['ファイル', '名前', '指紋'].sort());
    assert.equal(f.ライセンス.名前, 'SIL Open Font License 1.1');
    assert.equal(f.ライセンス.ファイル, 'LICENSE');
    assert.match(f.出どころ.字, /^https:\/\/fonts\.googleapis\.com\/css2\?family=[A-Za-z+]+:wght@[0-9;]+&display=swap$/);
    assert.match(f.出どころ.ライセンス, /^https:\/\/raw\.githubusercontent\.com\/google\/fonts\/main\/ofl\/[a-z]+\/OFL\.txt$/);
    assert.equal(f.出どころ.取った日, '2026-12-16');
    assert.match(f.出どころ.配られた版, /^v\d+$/);
    // 日本語の 5 書体は束にした(設計書_字の束.md 3-2)。名簿に束の欄があり、face.json の作り方と同じ
    const face = faceOf(f.id);
    if (f.分類 === '欧文') { assert.equal(f.束, undefined, f.id); assert.equal(face.作り方, undefined, f.id); continue; }
    assert.deepEqual(f.束, { 分け方: BUNDLE_SPLIT, 作った日: face.作り方.作った日, 見本: BUNDLE_SAMPLE }, f.id);
  }
});

test('Z3-2: 名簿にあるファイルは全部ある・頭の 4 バイトが wOF2・大きさと指紋が名簿と同じ(中身を変えていない)', () => {
  let total = 0;
  for (const f of roster.字) {
    const face = faceOf(f.id);
    assert.equal(face.id, f.id);
    assert.equal(face.名前, f.名前);
    assert.equal(face.可変, f.可変);
    assert.equal(face.ファイル.length, f.枚数, f.id);
    let sum = 0;
    const seenWeights = new Set();
    const names = new Set();
    for (const w of face.ファイル) {
      const where = `${f.id}/${w.ファイル}`;
      // 欧文(配られたまま)は v-latin などの名前。日本語は束の名前(400-b01 など)だけ(古い 400-012 の形が残っていない)
      assert.match(w.ファイル, f.分類 === '欧文' ? /^v-[a-z-]+\.woff2$/ : /^(400|700)-b\d{2}\.woff2$/, where);
      assert.ok(!names.has(w.ファイル), `同じ名前が 2 つ: ${where}`);
      names.add(w.ファイル);
      const buf = fs.readFileSync(path.join(FONTS, f.id, w.ファイル));
      assert.equal(buf.subarray(0, 4).toString('latin1'), 'wOF2', where);
      assert.equal(buf.length, w.大きさ, where);
      assert.equal(sha(buf), w.指紋, where);
      assert.match(w.範囲, /^U\+[0-9a-f?]{1,6}(-[0-9a-f]{1,6})?(, U\+[0-9a-f?]{1,6}(-[0-9a-f]{1,6})?)*$/i, where);
      if (f.分類 === '欧文') assert.match(w.住所, /^https:\/\/fonts\.gstatic\.com\/s\/[a-z0-9]+\/v\d+\/[A-Za-z0-9_.-]+\.woff2$/, where);
      else { assert.equal(w.住所, undefined, where); assert.ok(Array.isArray(w.元) && w.元.length >= 1, where); }
      assert.ok(w.範囲.length <= MAX_RANGE && buf.length <= MAX_SHEET, `${where}: 範囲の文字列 ${w.範囲.length} 字・${buf.length} バイト`);
      // 可変の字は 1 つのファイルに 400 と 700 が入り、名前の頭が v。可変でない字は、太さ 1 つで、名前の頭がその太さ
      if (f.可変) { assert.deepEqual(w.太さ, [400, 700], where); assert.ok(w.ファイル.startsWith('v-'), where); }
      else { assert.equal(w.太さ.length, 1, where); assert.ok(w.ファイル.startsWith(`${w.太さ[0]}-`), where); }
      w.太さ.forEach((x) => seenWeights.add(x));
      sum += buf.length;
      assert.equal(rosterProblem(`fonts/${where}`), null, where); // ネット用の名簿の決まりを通る名前
    }
    assert.deepEqual([...seenWeights].sort(), f.太さ, `${f.id}: 名簿の太さと、ファイルの太さが違う`);
    assert.equal(sum, f.大きさ, f.id);
    total += sum;
  }
  assert.equal(total, roster.大きさ);
});

test('Z3-2b: 束(日本語 5 書体)── 元の細かい枚をちょうど 1 回ずつ使う・範囲の和が元と同じ・束どうしの範囲の重なり 0・b01 が太さごとの最後・作り方と見本の形', () => {
  const ja = roster.字.filter((f) => f.分類 !== '欧文');
  assert.deepEqual(ja.map((f) => f.id).sort(), ['dela-gothic-one', 'yusei-magic', 'zen-kaku-gothic-new', 'zen-maru-gothic', 'zen-old-mincho']);
  for (const f of ja) {
    const face = faceOf(f.id);
    const moto = readJson(path.join(MOTO, `${f.id}.face.json`));
    // 作り方: google/fonts の決まった commit の元の字・指紋・道具の版・分け方
    assert.equal(face.作り方.分け方, BUNDLE_SPLIT, f.id);
    assert.equal(face.作り方.元の枚の一覧, `試し/字の束/元/${f.id}.face.json`, f.id);
    assert.deepEqual(face.作り方.道具, { fonttools: '4.69.1', brotli: '1.2.1' }, f.id);
    assert.deepEqual(face.作り方.元の字.map((x) => x.太さ), f.太さ, f.id);
    for (const x of face.作り方.元の字) {
      assert.match(x.住所, /^https:\/\/raw\.githubusercontent\.com\/google\/fonts\/[0-9a-f]{40}\/ofl\/[a-z]+\/[A-Za-z]+-(Regular|Bold)\.ttf$/, f.id);
      assert.match(x.指紋, /^[0-9a-f]{64}$/, f.id);
    }
    for (const w of f.太さ) {
      const mine = face.ファイル.filter((x) => x.太さ.includes(w));
      const motoRows = moto.ファイル.filter((x) => x.太さ.includes(w));
      // 元の細かい枚を、ちょうど 1 回ずつ使う
      const used = mine.flatMap((x) => x.元);
      assert.deepEqual([...used].sort(), motoRows.map((x) => x.ファイル.replace(/\.woff2$/, '')).sort(), `${f.id} ${w}: 元の枚の使い方`);
      assert.ok(mine.length >= 2 && mine.length <= 16, `${f.id} ${w}: 束 ${mine.length}`);
      // 範囲の和が元と同じ・重なり 0
      const want = new Set();
      for (const x of motoRows) for (const c of cps(x.範囲)) want.add(c);
      const got = new Set();
      let over = 0;
      for (const x of mine) for (const c of cps(x.範囲)) { if (got.has(c)) over++; got.add(c); }
      assert.equal(over, 0, `${f.id} ${w}: 束どうしの範囲の重なり`);
      assert.equal(got.size, want.size, `${f.id} ${w}: 範囲の和の字の数`);
      for (const c of want) assert.ok(got.has(c), `${f.id} ${w}: U+${c.toString(16)} がどの束の範囲にも無い`);
      // よく使う字の束(b01)は、太さごとの最後(今までの latin と同じ並び)
      assert.equal(mine[mine.length - 1].ファイル, `${w}-b01.woff2`, `${f.id} ${w}`);
    }
    // 見本の枚: 太さ 400 の見本の字だけ。「ファイル」には無い(書き出しに入らない)
    assert.equal(face.見本.ファイル, BUNDLE_SAMPLE, f.id);
    assert.equal(face.見本.範囲, 'U+20-7E, U+3042, U+3044, U+3046, U+6C38, U+9060', f.id);
    assert.ok(!face.ファイル.some((x) => x.ファイル === BUNDLE_SAMPLE), f.id);
    const buf = fs.readFileSync(path.join(FONTS, f.id, face.見本.ファイル));
    assert.equal(buf.subarray(0, 4).toString('latin1'), 'wOF2', f.id);
    assert.equal(buf.length, face.見本.大きさ, f.id);
    assert.equal(sha(buf), face.見本.指紋, f.id);
    assert.equal(rosterProblem(`fonts/${f.id}/${face.見本.ファイル}`), null, f.id);
  }
});

test('Z3-3: 名簿に無い物は 0(字のフォルダには woff2・LICENSE・face.json だけ。public/fonts には字のフォルダと名簿だけ)', () => {
  const top = fs.readdirSync(FONTS).sort();
  assert.deepEqual(top, [...roster.字.map((f) => f.id), '名簿.json'].sort());
  for (const f of roster.字) {
    const face = faceOf(f.id);
    const want = new Set([...face.ファイル.map((w) => w.ファイル), ...(face.見本 ? [face.見本.ファイル] : []), 'LICENSE', 'face.json']);
    for (const e of fs.readdirSync(path.join(FONTS, f.id), { withFileTypes: true })) {
      assert.ok(e.isFile(), `${f.id}/${e.name}: ファイルではない`);
      assert.ok(want.has(e.name), `名簿に無いファイル: ${f.id}/${e.name}`);
    }
  }
});

test('Z3-4: ライセンスの文が字ごとにある(OFL 1.1 の全文・取った時の指紋と同じ)', () => {
  for (const f of roster.字) {
    const buf = fs.readFileSync(path.join(FONTS, f.id, 'LICENSE'));
    const text = buf.toString('utf8');
    assert.equal(sha(buf), f.ライセンス.指紋, f.id);
    assert.match(text, /^Copyright /, f.id);
    assert.match(text, /SIL OPEN FONT LICENSE Version 1\.1 - 26 February 2007/, f.id);
    assert.match(text, /PERMISSION & CONDITIONS/, f.id);
    assert.match(text, /OTHER DEALINGS IN THE FONT SOFTWARE\.\s*$/, f.id); // 最後の文まである
    assert.ok(!text.includes('\r'), `${f.id}: CRLF が入っている`);
  }
});

test('Z3-5: 大きさ ── public/fonts の合計が 18MiB 以内・1 つが 25MiB 以内・数が 20,000 より少ない', () => {
  let bytes = 0; let n = 0;
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else { const s = fs.statSync(p).size; assert.ok(s <= MAX_ZIP, p); bytes += s; n++; } } };
  walk(FONTS);
  assert.ok(bytes <= MAX_FONTS, `字の合計 ${bytes} バイトが、上限 ${MAX_FONTS} を超えた`);
  assert.equal(roster.上限, MAX_FONTS);
  assert.ok(roster.大きさ <= bytes);
  assert.ok(n < 20000);
});

function get(port, p) {
  return new Promise((resolve, reject) => {
    p = p.replace(/[^\x21-\x7e]/g, (c) => encodeURIComponent(c));
    const r = http.request({ host: '127.0.0.1', port, method: 'GET', path: p, headers: { Host: `127.0.0.1:${port}` } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, buf: Buffer.concat(chunks) }));
    });
    r.on('error', reject);
    r.end();
  });
}

test('Z3-6: PC の工房が .woff2 を font/woff2 で返す(中身は 1 バイトも違わない)。名簿と face.json は JSON で返す', async () => {
  const app = await start({ port: 0, outDir: path.join(TMP, 'out') });
  try {
    const port = app.address.port;
    for (const f of roster.字) {
      const w = faceOf(f.id).ファイル[0];
      const r = await get(port, `/fonts/${f.id}/${w.ファイル}`);
      assert.equal(r.status, 200, `${f.id}/${w.ファイル}`);
      assert.equal(r.headers['content-type'], 'font/woff2');
      assert.equal(sha(r.buf), w.指紋);
    }
    const list = await get(port, '/fonts/名簿.json');
    assert.equal(list.status, 200);
    assert.equal(list.headers['content-type'], 'application/json; charset=utf-8');
    assert.equal(JSON.parse(list.buf.toString('utf8')).字.length, roster.字.length);
    assert.equal((await get(port, '/fonts/inter/face.json')).status, 200);
    assert.equal((await get(port, '/fonts/inter/v-nai.woff2')).status, 404); // 無い枚は 404
  } finally { await app.stop(); }
});

// ---- ネット版 ----
const ORIGIN = 'https://koubou-test.pages.dev';
let _full = null;
const full = () => (_full ??= build({ origin: ORIGIN, outBase: path.join(TMP, 'full') }));

test('Z3-7: ネット用の中身に、字のファイル・ライセンス・face.json・名簿が全部入る(中身は同じ)。見張り(--本番)の当たりは 0。ZIP は 25MiB 以内', () => {
  const b = full();
  const allowed = fontsAllowed(PUB);
  assert.equal(allowed.size, roster.字.reduce((s, f) => s + f.枚数 + 2 + (faceOf(f.id).見本 ? 1 : 0), 0) + 1); // 枚・LICENSE・face.json・見本の枚 + 名簿
  // ネット用の名簿の「写す」の fonts/ の行は、字の名簿に載った物とちょうど同じ(「フォルダ」には入れない)
  const net = readJson(path.join(PUB, 'net', '名簿.json'));
  assert.deepEqual(net.写す.filter((p) => p.startsWith('fonts/')).sort(), [...allowed.keys()].sort());
  assert.ok(!net.フォルダ.includes('fonts/'));
  assert.ok(ownerOnly('public/fonts/名簿.json') && ownerOnly('public/net/名簿.json'), '名簿は持ち主の物');
  for (const [p, print] of allowed) {
    const out = fs.readFileSync(path.join(b.中身, ...p.split('/')));
    assert.equal(sha(out), print, p);
    assert.equal(sha(fs.readFileSync(path.join(PUB, ...p.split('/')))), print, p);
  }
  assert.equal(fontEntries(b.dir), allowed.size + roster.字.length + 1); // 後片づけが数える、字のフォルダ(fonts)の下の数(ファイル+字のフォルダ+fonts)
  assert.deepEqual(check(b.dir, { 本番: true }), []);
  const zip = fs.statSync(b.zipPath).size;
  assert.ok(zip <= MAX_ZIP, `ZIP ${zip} バイトが 25MiB を超えた`);
});

test('Z3-8: 見張りが止める ── 字のファイルを 1 バイト変えた・名簿に無い woff2 を足した・ライセンスの文を変えた', () => {
  const b = full();
  const copy = path.join(TMP, 'bad');
  const fresh = (name) => { const d = path.join(copy, name); fs.cpSync(b.dir, d, { recursive: true }); return d; };
  {
    const d = fresh('a');
    const p = path.join(d, '中身', 'fonts', 'inter', 'v-latin.woff2');
    const buf = fs.readFileSync(p); buf[buf.length - 1] ^= 1; fs.writeFileSync(p, buf);
    assert.ok(check(d, { 本番: true }).some((m) => /^fonts\/inter\/v-latin\.woff2: 字の名簿の指紋と中身が違います/.test(m)));
  }
  {
    const d = fresh('b');
    fs.copyFileSync(path.join(FONTS, 'inter', 'v-latin.woff2'), path.join(d, '中身', 'fonts', 'inter', 'v-yokei.woff2'));
    const got = check(d, { 本番: true });
    assert.ok(got.includes('元の名簿(public/net/名簿.json)に載っていない物です: fonts/inter/v-yokei.woff2'));
    assert.ok(got.includes('字の名簿(public/fonts/名簿.json)に載っていない物です: fonts/inter/v-yokei.woff2'));
  }
  {
    const d = fresh('c');
    fs.appendFileSync(path.join(d, '中身', 'fonts', 'montserrat', 'LICENSE'), 'x');
    assert.ok(check(d, { 本番: true }).some((m) => /^fonts\/montserrat\/LICENSE: 字の名簿の指紋と中身が違います/.test(m)));
  }
});

test('Z3-9: face.json の字の範囲(U+8805-8807 など)は、会社の道具の番号として当たらない。範囲の形でない同じ数字は当たる', () => {
  const p = 'fonts/zen-kaku-gothic-new/face.json';
  assert.match(p, FONT_FACE_PATH);
  assert.doesNotMatch('fonts/名簿.json', FONT_FACE_PATH);
  assert.doesNotMatch('net/fonts/x/face.json', FONT_FACE_PATH);
  // 本物の face.json に、番号と同じ数字の範囲があるかは、束の分け方しだい。前提は試験が足した範囲で作る(本物の中身に頼らない)
  const raw = fs.readFileSync(path.join(PUB, ...p.split('/')), 'utf8') + '\n' + JSON.stringify({ 範囲: 'U+8805-8807, U+4800-4801, U+8765' });
  const PORTS = /\b(8830|4800|4801|4910|8765|8770|8807|8820)\b/; // ネット用を確かめる.mjs の「会社の道具の番号」と同じ形
  assert.match(raw, PORTS, '範囲に、番号と同じ数字がある(この試験の前提)');
  assert.doesNotMatch(hideRanges(raw), PORTS);
  assert.equal(hideRanges('U+8805-8807, U+20, U+1f100-1f10c'), 'U+, U+, U+');
  assert.match(hideRanges('"大きさ": 8807, "範囲": "U+8807"'), PORTS); // 範囲でない数字は伏せない
  // 中身に入れた face.json に、範囲でない形で番号を書くと、見張りが止める
  const d = path.join(TMP, 'bad', 'd');
  fs.cpSync(full().dir, d, { recursive: true });
  fs.appendFileSync(path.join(d, '中身', ...p.split('/')), '\n8807\n');
  assert.ok(check(d, { 本番: true }).some((m) => m === `${p}: 会社の道具の番号が入っています`));
});

test('Z3-10: 入れた字は 7 つ。どのライセンスの文の頭(著作権の行)にも Reserved Font Name が無い(ある字は、分けた枚をその名前で配ってよいかを決められないので、入れない)', () => {
  assert.equal(roster.字.length, 7);
  assert.deepEqual(roster.字.filter((f) => f.分類 === '欧文').map((f) => f.id), ['inter', 'montserrat']);
  // public/fonts/ の下のフォルダは、名簿の字だけ(外した字のフォルダが残っていない)
  const dirs = fs.readdirSync(FONTS, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  assert.deepEqual(dirs, roster.字.map((f) => f.id).sort());
  for (const f of roster.字) {
    const text = fs.readFileSync(path.join(FONTS, f.id, 'LICENSE'), 'utf8');
    // ライセンスの本文(「This Font Software is licensed under …」より前)が、字ごとの著作権の行。本文の中の言葉の説明("Reserved Font Name" refers to …)は、どの字にもある
    const at = text.indexOf('This Font Software is licensed under the SIL Open Font License');
    assert.ok(at > 0, `${f.id}: ライセンスの本文の頭が見つからない`);
    const head = text.slice(0, at);
    assert.match(head, /^Copyright /, f.id);
    assert.ok(!/reserved\s+font\s+name/i.test(head), `${f.id}: 著作権の行に Reserved Font Name がある`);
    assert.ok(!/\bRFN\b/.test(head), f.id);
  }
});

test('Z3-11: 束にした後は、前の台本(試し/字を取る.mjs)が何も書かずに止まる(--名簿だけ でも。設計書_字の束.md 3-5)', async () => {
  const { bundledFonts } = await import('../試し/字を取る.mjs');
  assert.deepEqual(bundledFonts().sort(), ['dela-gothic-one', 'yusei-magic', 'zen-kaku-gothic-new', 'zen-maru-gothic', 'zen-old-mincho']);
  // 止める所は main のいちばん初め(どのファイルを書くよりも前)。動かして確かめると、止めが壊れた時に本物の名簿を書きかえるので、形で見る
  const src = fs.readFileSync(path.join(ROOT, '試し', '字を取る.mjs'), 'utf8').replace(/\r\n/g, '\n');
  assert.match(src, /\nasync function main\(\) \{\n  const bundled = bundledFonts\(\);\n  if \(bundled\.length\) \{\n[^\n]*\n    process\.exit\(1\);\n  \}\n/);
  // 束にした字が無い置き場では止めない(止めが空振りしない)
  const empty = path.join(TMP, 'no-bundle');
  fs.mkdirSync(path.join(empty, 'inter'), { recursive: true });
  fs.writeFileSync(path.join(empty, 'inter', 'face.json'), JSON.stringify({ id: 'inter', ファイル: [] }));
  assert.deepEqual(bundledFonts(empty), []);
});

test('Z3-12: 束を作る道具の守り ── 分け方が今の束と同じ・枚を 1 回ずつ使う・上限で止まる・venv の Python だけ・通信の相手は 1 つ・決めた設定が入っている(ミスの記録 A-外・A-時・A-字頭)', async () => {
  const t = await import('../試し/字を束にする.mjs');
  // (1) 元の分け方から作り直した束の名前・元の枚・範囲が、public の face.json と同じ(道具と public が食い違っていない)
  for (const id of t.JA.map((f) => f.id)) {
    const moto = readJson(path.join(MOTO, `${id}.face.json`));
    const face = faceOf(id);
    for (const w of Object.keys(t.JA.find((f) => f.id === id).太さ).map(Number)) {
      const plan = t.planBands(moto.ファイル, w);
      const now = face.ファイル.filter((x) => x.太さ.includes(w));
      assert.deepEqual(plan.map((b) => [b.名前, b.元, b.範囲]), now.map((x) => [x.ファイル, x.元, x.範囲]), `${id} ${w}`);
    }
  }
  // (2) 作り話の枚で: b01 が最後・b01 の字を他の束から外す・上限を越えたら投げる・使わない枚があれば投げる
  const fake = [{ ファイル: '400-119.woff2', 太さ: [400], 範囲: 'U+3042-3044' }, { ファイル: '400-050.woff2', 太さ: [400], 範囲: 'U+3044-3046, U+4E00' }, { ファイル: '400-latin.woff2', 太さ: [400], 範囲: 'U+20-7E' }];
  const p = t.planBands(fake, 400);
  assert.deepEqual(p.map((b) => b.名前), ['400-b11.woff2', '400-b01.woff2']);
  assert.deepEqual(p.map((b) => b.範囲), ['U+3045-3046, U+4e00', 'U+20-7e, U+3042-3044']);
  const wide = Array.from({ length: 6000 }, (_, i) => `U+${(0x4e00 + i * 2).toString(16)}`).join(', ');
  assert.throws(() => t.planBands([{ ファイル: '400-050.woff2', 太さ: [400], 範囲: wide }], 400), /上限/);
  assert.throws(() => t.planBands([{ ファイル: '400-120.woff2', 太さ: [400], 範囲: 'U+3042' }], 400), /1 回ずつ/);
  // (3) ライセンスの頭の見張りは Z3-10 と同じ切り方(本文の説明の言葉では止めない・頭にあれば止める)
  for (const id of t.JA.map((f) => f.id)) assert.equal(t.licenseHeadOk(fs.readFileSync(path.join(FONTS, id, 'LICENSE'), 'utf8')), true, id);
  const lic = fs.readFileSync(path.join(FONTS, 'yusei-magic', 'LICENSE'), 'utf8');
  assert.equal(t.licenseHeadOk(lic.replace(/^Copyright[^\n]*/, '$&, with Reserved Font Name "Yusei"')), false);
  // (4) 形で見る(動かすと元の字を取りに外へ行くので): venv の Python を -I で・pip を使わない・curl は転送について行かない
  const js = fs.readFileSync(path.join(ROOT, '試し', '字を束にする.mjs'), 'utf8');
  assert.match(js, /const PY = path\.join\(WORK, 'venv', /);
  assert.match(js, /const WORK = path\.join\(ROOT, '出力', '字の道具'\);/);
  assert.equal((js.match(/execFileSync\(PY, \['-I', /g) || []).length, 1);
  assert.match(js, /spawn\(PY, \['-I', '-X', 'utf8', \.\.\.args\]/);
  assert.doesNotMatch(js, /\bpip\b|--user|'-L'/);
  assert.match(js, /'--proto', '=https', '--max-redirs', '0'/);
  assert.equal((js.match(/https:\/\//g) || []).length, 1, '外へ行く相手は raw.githubusercontent.com の 1 つだけ');
  assert.match(js, /`https:\/\/raw\.githubusercontent\.com\/google\/fonts\/\$\{COMMIT\}\/ofl\//);
  // (5) Python の係: 時刻を書きかえない・字の名前と Mac の名前・版を確かめる(どれかが元に戻ると、束の中身や指紋が変わる)
  const cut = fs.readFileSync(path.join(ROOT, '試し', '字の束', '切り出す.py'), 'utf8');
  assert.match(cut, /recalcTimestamp=False/);
  assert.match(cut, /opts\.glyph_names = True/);
  assert.match(cut, /opts\.name_legacy = False/);
  assert.ok(cut.includes(`WANT_FONTTOOLS = '${t.TOOLS.fonttools}'`));
  assert.ok(cut.includes(`WANT_BROTLI = '${t.TOOLS.brotli}'`));
  const cmp = fs.readFileSync(path.join(ROOT, '試し', '字の束', '比べる.py'), 'utf8');
  for (const k of ["'head.modified'", "'post.formatType'", 'names(nf.t) != names(mem[0].t)', '範囲に書いた字が', '束の中の字の和', '範囲の和が違います', 'ちょうど 1 回ずつ']) assert.ok(cmp.includes(k), k);
  // (6) 束の数の線(設計書_字の束.md C1): public/fonts の woff2 は 150 以下
  let n = 0;
  for (const d of fs.readdirSync(FONTS, { withFileTypes: true })) if (d.isDirectory()) n += fs.readdirSync(path.join(FONTS, d.name)).filter((x) => x.endsWith('.woff2')).length;
  assert.ok(n <= 150, `woff2 が ${n} 枚`);
});
