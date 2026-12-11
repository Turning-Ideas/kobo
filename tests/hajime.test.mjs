// 初めの見た目 public/shared/hajime.mjs の確かめ(設計書_使いながら直すAI 17 章。決定事項 2026-12-11 / 4・5・6)
// 確かめ ③(node 確かめる.mjs)で、段 1 の申し出でも作り手の申し出でも、毎回動く。
// hajime.mjs が読みこめないと render.mjs ごと読みこめず、窓も書き出しも止まるので、ここで「読める・11 項目ちょうど・見張りの形」を見る。
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test, after } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import HAJIME from '../public/shared/hajime.mjs';
import { HAJIME_DEFAULTS, HAJIME_RULES, HAJIME_PAIRS as PAIRS_R, hajimeValues, renderCss, withHajime } from '../public/shared/render.mjs';
import { newSite } from '../public/shared/model.mjs';
import { HAJIME_KEYS, HAJIME_RANGES, HAJIME_PAIRS as PAIRS_W, HAJIME_HEADER, checkHajimeText, contrastRatio as cr1 } from '../見張り.mjs';
import { contrastRatio as cr2 } from '../public/shared/render.mjs';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TEXT = fs.readFileSync(path.join(ROOT, 'public', 'shared', 'hajime.mjs'), 'utf8');

test('HJ-1 hajime.mjs は読みこめて、項目は 11 個ちょうど・名前と順は決まりのとおり', () => {
  assert.ok(HAJIME && typeof HAJIME === 'object' && !Array.isArray(HAJIME));
  assert.equal(Object.keys(HAJIME).length, 11);
  assert.deepEqual(Object.keys(HAJIME), [...HAJIME_KEYS]);
  assert.equal(Object.getPrototypeOf(HAJIME), Object.prototype);
});

test('HJ-2 hajime.mjs の字は、見張りの形をそのまま通る(作り手が直した時も、ここで止まる)', () => {
  assert.deepEqual(checkHajimeText(TEXT), []);
});

test('HJ-3 render.mjs は hajime.mjs の値をそのまま使う(どの値も今の値に戻されていない)', () => {
  assert.deepEqual({ ...hajimeValues(HAJIME) }, { ...HAJIME });
});

test('HJ-4 render.mjs と見張りの「許す値」が同じ(項目・範囲の端・色の形・濃さの式)', () => {
  assert.deepEqual(Object.keys(HAJIME_DEFAULTS), [...HAJIME_KEYS]);
  assert.deepEqual(Object.keys(HAJIME_RULES), [...HAJIME_KEYS]);
  const probes = [0, 1, 1.05, 1.555, 2.5, 2.51, 11, 12, 13, 14, 16, 16.5, 20, 32, 33, 40, 41, 96, 97, -1, NaN, Infinity, '16', '#ffffff', '#FFFFFF', '#fff', '#12345g', null, true];
  for (const k of HAJIME_KEYS) for (const v of probes) assert.equal(HAJIME_RULES[k](v), HAJIME_RANGES[k](v), `${k} ${String(v)}`);
  for (const [a, b] of [['#222222', '#ffffff'], ['#333333', '#ffffff'], ['#777777', '#ffffff'], ['#1d4ed8', '#ffffff'], ['#000000', '#000000']]) {
    assert.equal(cr1(a, b), cr2(a, b), `${a} ${b}`);
  }
  // 濃さの組と、いちばん小さい差(4.5・4.5・3)も同じ。片方だけ下げると、ここで落ちる
  assert.deepEqual(PAIRS_R, PAIRS_W);
  assert.deepEqual(PAIRS_W.map(([, min]) => min), [4.5, 4.5, 3]);
});

test('HJ-5 render.mjs のもう一度の確かめ: 外れた項目は今の値・濃さの組は 2 つとも・見出しの順は 3 つとも今の値に戻す', () => {
  const D = HAJIME_DEFAULTS;
  // 1 つだけ外れ: その項目だけ戻る
  assert.equal(hajimeValues({ ...D, 本文の字の大きさ: 99, 見出し1の大きさ: 40 }).本文の字の大きさ, 16);
  assert.equal(hajimeValues({ ...D, 本文の字の大きさ: 99, 見出し1の大きさ: 40 }).見出し1の大きさ, 40);
  assert.equal(hajimeValues({ ...D, 字の色: 'red;}body{x' }).字の色, D.字の色);
  // 字と地の組が読めない: 2 つとも戻る
  const v1 = hajimeValues({ ...D, 字の色: '#eeeeee', 地の色: '#f5f5f5' });
  assert.equal(v1.字の色, D.字の色); assert.equal(v1.地の色, D.地の色);
  // ボタンの字とボタン
  const v2 = hajimeValues({ ...D, ボタンの字の色: '#444444', ボタンの色: '#3a3a3a' });
  assert.equal(v2.ボタンの字の色, D.ボタンの字の色); assert.equal(v2.ボタンの色, D.ボタンの色);
  // ボタンと地(戻した地で、字と地がまた外れる時も、変わらなくなるまで戻す)
  const v3 = hajimeValues({ ...D, 地の色: '#000000', 字の色: '#ffffff', ボタンの色: '#111111', ボタンの字の色: '#ffffff' });
  assert.deepEqual([v3.地の色, v3.字の色, v3.ボタンの色], [D.地の色, D.字の色, D.ボタンの色]);
  // 見出しの順
  const v4 = hajimeValues({ ...D, 見出し1の大きさ: 20, 見出し2の大きさ: 26, 見出し3の大きさ: 18 });
  assert.deepEqual([v4.見出し1の大きさ, v4.見出し2の大きさ, v4.見出し3の大きさ], [32, 26, 20]);
  // 見出し3 > 見出し2 だけが外れ(見出し1 はいちばん大きいまま)でも、3 つとも戻る
  const v5 = hajimeValues({ ...D, 見出し1の大きさ: 40, 見出し2の大きさ: 20, 見出し3の大きさ: 30 });
  assert.deepEqual([v5.見出し1の大きさ, v5.見出し2の大きさ, v5.見出し3の大きさ], [32, 26, 20]);
  // 見出しが 3 つとも同じ大きさは、そのまま(>= の端)
  const v6 = hajimeValues({ ...D, 見出し1の大きさ: 24, 見出し2の大きさ: 24, 見出し3の大きさ: 24 });
  assert.deepEqual([v6.見出し1の大きさ, v6.見出し2の大きさ, v6.見出し3の大きさ], [24, 24, 24]);
  // 濃さの差の端: わずかに足りない組は戻し、わずかに足りる組はそのまま(4.5・4.5・3 の端)
  for (const [patch, keep] of [
    [{ 字の色: '#777777' }, false], [{ 字の色: '#767676' }, true],
    [{ ボタンの色: '#777777' }, false], [{ ボタンの色: '#767676' }, true],
    [{ ボタンの色: '#959595', ボタンの字の色: '#000000' }, false], [{ ボタンの色: '#949494', ボタンの字の色: '#000000' }, true],
  ]) {
    const v = hajimeValues({ ...D, ...patch });
    for (const k of Object.keys(patch)) assert.equal(v[k], keep ? patch[k] : D[k], `${JSON.stringify(patch)} ${k}`);
  }
  // 正しい直しは、そのまま
  const good = { ...D, 本文の字の大きさ: 18, ボタンの色: '#1d4ed8', 本文の行の高さ: 1.8 };
  assert.deepEqual({ ...hajimeValues(good) }, good);
  // 形の違う物(null・配列・ほかの項目)でも止まらない
  assert.deepEqual({ ...hajimeValues(null) }, { ...D });
  assert.deepEqual({ ...hajimeValues([1, 2]) }, { ...D });
  assert.equal('x' in hajimeValues({ ...D, x: 1 }), false);
  assert.equal(Object.isFrozen(hajimeValues(D)), true);
});

test('HJ-7 値は 1 回だけ読む: 読むたびに違う値を返す物(getter)でも、確かめていない字は CSS に出ない', () => {
  const D = HAJIME_DEFAULTS;
  let reads = 0;
  const raw = { ...D };
  Object.defineProperty(raw, '字の色', { enumerable: true, get: () => (++reads === 1 ? '#222222' : '#222222;}body{background:url(https://example.invalid/x)') });
  const v = hajimeValues(raw);
  assert.equal(reads, 1);
  assert.equal(v.字の色, '#222222');
  // 2 回目から悪い字を返す物でも、CSS は今の値の CSS と同じ
  const site = newSite('試し', { id: 'hajimetest07', now: '2026-01-01T00:00:00.000Z' });
  const base = withHajime(D, () => renderCss(site));
  let n = 0;
  const raw2 = { ...D };
  Object.defineProperty(raw2, '字の色', { enumerable: true, get: () => (++n === 1 ? '#222222' : '#222222;}body{background:url(https://example.invalid/x)') });
  const css = withHajime(raw2, () => renderCss(site));
  assert.equal(css, base);
  assert.ok(!css.includes('example.invalid'));
  // 読むと投げる物でも止まらず、今の値を使う
  const raw3 = { ...D };
  Object.defineProperty(raw3, '地の色', { enumerable: true, get: () => { throw new Error('x'); } });
  assert.equal(hajimeValues(raw3).地の色, D.地の色);
});

// render.mjs の BASE_CSS は、読みこんだ hajime.mjs の値から組む(今の値と hajime.mjs の値が同じでも見分けられるよう、写しで違う値を読ませる)
const TMP = path.join(ROOT, '出力', '_tmp', `hajime-${process.pid}`);
after(() => { safeCleanTmp(TMP, { workDir: ROOT }); });

test('HJ-8 render.mjs の CSS は hajime.mjs の値で組まれる(今の値の HAJIME_DEFAULTS ではない)', async () => {
  const site = newSite('試し', { id: 'hajimetest08', now: '2026-01-01T00:00:00.000Z' });
  // 今の hajime.mjs: 何も渡さない CSS と、hajime.mjs の値を渡した CSS は同じ・hajime.mjs の値の行が出る
  const css = renderCss(site);
  assert.equal(css, withHajime(HAJIME, () => renderCss(site)));
  assert.ok(css.includes(`font-size:${HAJIME.本文の字の大きさ}px;line-height:${HAJIME.本文の行の高さ};color:${HAJIME.字の色};background-color:${HAJIME.地の色}`), css.slice(0, 300));
  // 写し: public/shared の物を写し、hajime.mjs だけ違う値(見張りを通る形)にして読みこむ
  const dir = path.join(TMP, 'shared');
  fs.mkdirSync(dir, { recursive: true });
  const src = path.join(ROOT, 'public', 'shared');
  for (const f of fs.readdirSync(src)) if (/\.(mjs|js)$/.test(f)) fs.copyFileSync(path.join(src, f), path.join(dir, f));
  // 今の値は混ぜない(暗い地や大きい見出しの直しで、混ぜた値が決まりに外れる。ミスの記録 B-9)。本文の字は、今の値と必ず違う方
  const body = HAJIME.本文の字の大きさ === 19 ? 17 : 19;
  const other = { ...HAJIME_DEFAULTS, 本文の字の大きさ: body, ボタンの色: '#1d4ed8', 見出し1の大きさ: 41 };
  const text = `${HAJIME_HEADER}\nexport default ${JSON.stringify(other, null, 2)};\n`;
  assert.deepEqual(checkHajimeText(text), []);
  fs.writeFileSync(path.join(dir, 'hajime.mjs'), text);
  const r2 = await import(pathToFileURL(path.join(dir, 'render.mjs')).href);
  const css2 = r2.renderCss(site);
  assert.notEqual(css2, css);
  assert.equal(css2, withHajime(other, () => renderCss(site)));
  assert.ok(css2.includes(`font-size:${body}px`));
  assert.ok(css2.includes('background-color:#1d4ed8'));
  assert.ok(css2.includes(':where(h1).txt{font-size:41px'));
});

test('HJ-6 ネット版: render.mjs が読みこむ物(hajime.mjs を含む)は、全部ネット用の名簿の「写す」にある', () => {
  const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'net', '名簿.json'), 'utf8'));
  const src = fs.readFileSync(path.join(ROOT, 'public', 'shared', 'render.mjs'), 'utf8');
  const targets = [...src.matchAll(/\bfrom\s*['"]\.\/([^'"]+)['"]/g)].map((m) => 'shared/' + m[1]);
  assert.ok(targets.includes('shared/hajime.mjs'), targets.join());
  for (const t of targets) assert.ok(roster.写す.includes(t), t);
});
