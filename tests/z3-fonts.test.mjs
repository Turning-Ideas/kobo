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
      assert.match(w.ファイル, /^(400|700|v)-([0-9]{3}|[a-z-]+)\.woff2$/, where);
      assert.ok(!names.has(w.ファイル), `同じ名前が 2 つ: ${where}`);
      names.add(w.ファイル);
      const buf = fs.readFileSync(path.join(FONTS, f.id, w.ファイル));
      assert.equal(buf.subarray(0, 4).toString('latin1'), 'wOF2', where);
      assert.equal(buf.length, w.大きさ, where);
      assert.equal(sha(buf), w.指紋, where);
      assert.match(w.範囲, /^U\+[0-9a-f?]{1,6}(-[0-9a-f]{1,6})?(, U\+[0-9a-f?]{1,6}(-[0-9a-f]{1,6})?)*$/i, where);
      assert.match(w.住所, /^https:\/\/fonts\.gstatic\.com\/s\/[a-z0-9]+\/v\d+\/[A-Za-z0-9_.-]+\.woff2$/, where);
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

test('Z3-3: 名簿に無い物は 0(字のフォルダには woff2・LICENSE・face.json だけ。public/fonts には字のフォルダと名簿だけ)', () => {
  const top = fs.readdirSync(FONTS).sort();
  assert.deepEqual(top, [...roster.字.map((f) => f.id), '名簿.json'].sort());
  for (const f of roster.字) {
    const want = new Set([...faceOf(f.id).ファイル.map((w) => w.ファイル), 'LICENSE', 'face.json']);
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
  assert.equal(allowed.size, roster.字.reduce((s, f) => s + f.枚数 + 2, 0) + 1);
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
  const raw = fs.readFileSync(path.join(PUB, ...p.split('/')), 'utf8');
  const PORTS = /\b(8830|4800|4801|4910|8765|8770|8807|8820)\b/; // ネット用を確かめる.mjs の「会社の道具の番号」と同じ形
  assert.match(raw, PORTS, '元の字には、番号と同じ数字の範囲がある(この試験の前提)');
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
