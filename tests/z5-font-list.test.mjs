// 単位 Z5: 字の形の一覧の「中身の決まり」(設計書 第 4 版 書き戻し 2 の 2-3・6 章 Z5・10-6)
// 実行: node --test tests/z5-font-list.test.mjs
// 見る物: 一覧の行(全部・分類・さがす・0 件)と、見本の字の枚の表(public/v4/font-samples.mjs)を、字の名簿(public/fonts/)と突き合わせる。
// 画面の動き(開く・選ぶ・戻す)は tests/v4-props-look.test.mjs の Z5-6〜 と、台本 tests/z5-font-list-browser.mjs。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FONT_LIST, OLD_FONT_NAMES, FONT_VALUES } from '../public/shared/model.mjs';
import { FONT_CATS, fontChoices, faceName, loadSamples } from '../public/v4/font-list.js';
import { SAMPLE_EN, SAMPLE_TAIL, SAMPLE_FILES, SAMPLE_MAX_ONE, SAMPLE_MAX_ALL, sampleFamily } from '../public/v4/font-samples.mjs';
import { NAMES, NOTICES } from '../public/v4/words.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FONTS = path.join(ROOT, 'public', 'fonts');
const roster = JSON.parse(fs.readFileSync(path.join(FONTS, '名簿.json'), 'utf8')).字;
const values = (rows) => rows.map((r) => r.value);

test('Z5-1 一覧に、名簿の全部と、今までの 4 つが出る。いちばん上は「同じ」', () => {
  const rows = fontChoices();
  assert.equal(rows.length, 1 + roster.length + OLD_FONT_NAMES.length);
  assert.equal(rows[0].kind, 'same');
  assert.equal(rows[0].value, undefined);
  assert.deepEqual(values(rows.filter((r) => r.kind === 'font')), roster.map((f) => f.id), '名簿の順のまま、全部');
  assert.deepEqual(rows.filter((r) => r.kind === 'font').map((r) => r.name), roster.map((f) => f.名前));
  assert.deepEqual(values(rows.filter((r) => r.kind === 'pc')), [...OLD_FONT_NAMES], '今までの字も選べるまま');
  assert.deepEqual(values(rows).slice(1), [...FONT_VALUES.slice(OLD_FONT_NAMES.length), ...OLD_FONT_NAMES], '書ける値の全部が、1 回ずつ');
  assert.equal(fontChoices({ same: false }).length, rows.length - 1);
});

test('Z5-2 分類で絞れる: 分類は名簿にある物の全部。絞った行は、名簿のその分類と同じ。絞ると「同じ」の行は出ない', () => {
  assert.deepEqual([...FONT_CATS].sort(), [...new Set(roster.map((f) => f.分類))].sort());
  assert.deepEqual(FONT_CATS.slice(0, 3), ['ゴシック', '明朝', '丸ゴシック']);
  let total = 0;
  for (const c of FONT_CATS) {
    const rows = fontChoices({ cat: c });
    assert.ok(rows.length >= 1, c);
    assert.ok(rows.every((r) => r.kind !== 'same' && r.cat === c), c);
    assert.deepEqual(values(rows.filter((r) => r.kind === 'font')), roster.filter((f) => f.分類 === c).map((f) => f.id), c);
    assert.deepEqual(values(rows.filter((r) => r.kind === 'pc')), OLD_FONT_NAMES.filter((n) => n === c), c);
    total += rows.length;
  }
  assert.equal(total, roster.length + 3, '等幅は、どの分類にも入らない(「すべて」と、さがした時だけ)');
  assert.equal(fontChoices({ cat: '知らない分類' }).length, fontChoices().length, '知らない分類は「すべて」と同じ');
});

test('Z5-3 名前の一部で探せる(大文字と小文字を分けない)。0 件の時は行が 0', () => {
  assert.deepEqual(values(fontChoices({ query: 'zen' })), ['zen-kaku-gothic-new', 'zen-maru-gothic', 'zen-old-mincho']);
  assert.deepEqual(values(fontChoices({ query: '  MARU ' })), ['zen-maru-gothic']);
  assert.deepEqual(values(fontChoices({ query: 'Montserr' })), ['montserrat']);
  assert.deepEqual(values(fontChoices({ query: '等幅' })), ['等幅']);
  assert.deepEqual(values(fontChoices({ query: '明朝' })), ['zen-old-mincho', '明朝'], '分類の名前でも当たる');
  assert.deepEqual(values(fontChoices({ query: 'zen', cat: '明朝' })), ['zen-old-mincho'], '分類と一緒に効く');
  assert.deepEqual(fontChoices({ query: 'そんな字は無い' }), []);
  assert.deepEqual(fontChoices({ query: 'inter', cat: '明朝' }), []);
  assert.equal(NOTICES.fnNone, '見つかりません');
});

test('Z5-4 値 -> 出す名前: 入れた字は字の名前・今までの字は値のまま・知らない値は null', () => {
  for (const f of FONT_LIST) assert.equal(faceName(f.id), f.名前);
  for (const n of OLD_FONT_NAMES) assert.equal(faceName(n), n);
  for (const bad of [undefined, null, '', 'Arial', 'zen', 3]) assert.equal(faceName(bad), null);
});

// 範囲の字 'U+3042, U+20-7E' -> [[a, b], …]
const parse = (text) => String(text).split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
  const m = /^U\+([0-9A-Fa-f]{1,6})(?:-([0-9A-Fa-f]{1,6}))?$/.exec(s);
  assert.ok(m, `範囲の形: ${s}`);
  const a = parseInt(m[1], 16);
  return [a, m[2] ? parseInt(m[2], 16) : a];
});
const inside = (ranges, cp) => ranges.some(([a, b]) => a <= cp && cp <= b);

test('Z5-5 見本の字の枚の表: 名簿の全部の字にある・枚は face.json にあって太さ 400・範囲は枚の中・見本の字を全部ふくむ・合計 1MB 以内', () => {
  assert.deepEqual(Object.keys(SAMPLE_FILES).sort(), roster.map((f) => f.id).sort(), '表は、名簿の字と同じ(多くも少なくもない)');
  assert.equal(SAMPLE_MAX_ALL, 1024 * 1024);
  let total = 0;
  let count = 0;
  for (const f of roster) {
    const face = JSON.parse(fs.readFileSync(path.join(FONTS, f.id, 'face.json'), 'utf8'));
    const sample = f.分類 === '欧文' ? SAMPLE_EN : `${NAMES.fnSample}${SAMPLE_TAIL}`;
    const need = new Set([...sample].map((c) => c.codePointAt(0)));
    const names = new Set();
    for (const [file, range] of SAMPLE_FILES[f.id]) {
      assert.ok(!names.has(file), `${f.id}/${file} が 2 回`);
      names.add(file);
      // 日本語の字は、見本の枚(face.json の「見本」の欄)だけを読む。見本の枚は「ファイル」に無い(書き出しに入らない。設計書_字の束.md 2 章)
      let row = face.ファイル.find((x) => x.ファイル === file);
      if (f.分類 !== '欧文') {
        assert.equal(row, undefined, `${f.id}/${file} は見本の枚なので、face.json の「ファイル」には書かない`);
        assert.ok(face.見本 && face.見本.ファイル === file, `${f.id}/${file} が face.json の「見本」に無い`);
        row = { ...face.見本, 太さ: [400] };
      }
      assert.ok(row, `${f.id}/${file} が face.json に無い`);
      assert.ok(Math.min(...row.太さ) <= 400 && 400 <= Math.max(...row.太さ), `${f.id}/${file} は太さ 400 の枚でない`);
      const whole = parse(row.範囲);
      const mine = parse(range);
      for (const [a, b] of mine) for (let cp = a; cp <= b; cp++) {
        // 欧文の U+20-7E は、枚の範囲(U+0000-00FF など)の中にある事を、全部の番号で見る
        assert.ok(inside(whole, cp), `${f.id}/${file}: U+${cp.toString(16)} は、その枚に無い`);
        need.delete(cp);
      }
      const size = fs.statSync(path.join(FONTS, f.id, file)).size;
      assert.equal(size, row.大きさ, `${f.id}/${file} の大きさ`);
      assert.ok(size <= SAMPLE_MAX_ONE, `${f.id}/${file} が 1 枚の上限より大きい`);
      total += size;
      count++;
    }
    assert.deepEqual([...need].map((c) => String.fromCodePoint(c)), [], `${f.id}: 見本の字のうち、どの枚にも無い字`);
    assert.match(sampleFamily(f.id), /^v4s-[a-z0-9-]+$/);
    assert.notEqual(sampleFamily(f.id), f.名前, '見本の名前は、サイトの字の名前と別');
  }
  assert.ok(total <= SAMPLE_MAX_ALL, `見本の枚の合計 ${total} バイトが 1MB を越えた`);
  assert.ok(total > 100 * 1024 && count >= roster.length, `合計 ${total}・${count} 枚`);
});

test('Z5-5b 見本を読む口: 画面(FontFace)が無い所では何も読まない。画面では、表の枚だけを 1 回ずつ読み、2 回目は読み直さない。大きすぎる返事は使わない', async () => {
  let asked = [];
  const bytes = async (rel) => { asked.push(rel); return { ok: true, status: 200, body: new Uint8Array(1000) }; };
  assert.deepEqual(await loadSamples({}, bytes), { bytes: 0, files: 0, failed: 0 });
  assert.deepEqual(asked, []);
  const added = [];
  class FF { constructor(family, buf, d) { this.family = family; this.size = buf.byteLength; this.d = d; } async load() { return this; } }
  const doc = { defaultView: { FontFace: FF }, fonts: { add: (f) => added.push(f) } };
  const want = Object.entries(SAMPLE_FILES).flatMap(([id, list]) => list.map(([file]) => `${id}/${file}`));
  const s = await loadSamples(doc, bytes);
  assert.deepEqual([...asked].sort(), [...want].sort(), '読むのは、表の枚だけ(face.json も、ほかの枚も読まない)');
  assert.deepEqual(s, { bytes: want.length * 1000, files: want.length, failed: 0 });
  assert.ok(added.every((f) => /^v4s-/.test(f.family) && f.d.weight === '400' && /^U\+/.test(f.d.unicodeRange)));
  asked = [];
  assert.equal(await loadSamples(doc, bytes), s);
  assert.deepEqual(asked, [], '2 回目は読み直さない');
  // こわれる道: 読めない枚・大きすぎる枚は飛ばす(止まらない)
  const doc2 = { defaultView: { FontFace: FF }, fonts: { add: () => {} } };
  let n = 0;
  const s2 = await loadSamples(doc2, async () => { n++; if (n === 1) return { ok: false, status: 404, body: null }; if (n === 2) throw new Error('x'); if (n === 3) return { ok: true, status: 200, body: new Uint8Array(SAMPLE_MAX_ONE + 1) }; return { ok: true, status: 200, body: new Uint8Array(10) }; });
  assert.equal(s2.failed, 3);
  assert.equal(s2.files, want.length - 3);
  // 合計の上限: 1 枚ずつは通る大きさでも、合計が 1MB を越える分は使わない
  const doc3 = { defaultView: { FontFace: FF }, fonts: { add: () => {} } };
  const s3 = await loadSamples(doc3, async () => ({ ok: true, status: 200, body: new Uint8Array(SAMPLE_MAX_ONE) }));
  assert.ok(s3.bytes <= SAMPLE_MAX_ALL && s3.failed > 0, JSON.stringify(s3));
});
