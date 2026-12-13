// kits-s2.test.mjs : N8 止まらない動きを止める(設計書_ネット版 4-5 の 3。安全点検 S2)
// 文字の動き・背景の動きは合計 5 秒以内・流れる帯は JS が無い時 3 周(止めるボタンを足した時だけ .is-loop でずっと流す。第 4 版 11 章)・canvas の背景は 5 秒で止まる(乗せる・触るでも止まる)。
// BG_CANVAS_FILE: 「外すと落ちる」を見るための、わざと壊した canvas の写しの場所(ふだんは本物)。CSS 側は、kits-css-b.mjs の MQ_LAPS を infinite に戻すと S2-3・S2-4 が落ちる。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { newSite, checkSite } from '../public/shared/model.mjs';
import { renderSite, renderCss } from '../public/shared/render.mjs';
import { resolveValues } from '../public/shared/kits.mjs'; // kits.mjs から先に読む
import { KITS_B } from '../public/shared/kits-css-b.mjs';

const NOW = '2026-12-08T00:00:00.000Z';
const BOX = (id, 子, pc) => ({ id, 種類: 'box', 中身: {}, 子, 見た目: { pc } });
const T = (id, 字 = '字', pc, 段 = 'p') => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 }, ...(pc ? { 見た目: { pc } } : {}) });
const siteOf = (el) => {
  const s = newSite('試験のサイト', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = BOX('e1', [T('e9', '見出し', undefined, 'h1'), el], { 背景: '#ffffff' });
  return s;
};
const css = (el) => {
  const s = siteOf(el);
  assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors.slice(0, 3)));
  return renderCss(s);
};
const SP = ['ゆっくり', 'ふつう', '速い'];
const BGS = ['ストライプ', '市松', 'メッシュ', '浮かぶ図形', 'ボケ', '雲', '一日の空', '波紋', '溶岩'];

test('S2-1 文字の動き 3 種 × 3 速さ: infinite が無く、秒 × 回数が 5 秒以内', () => {
  for (const k of ['流れる色', '光沢', 'ずれ']) for (const sp of SP) {
    const c = css(T('e2', '字', { 文字の動き: k, 文字の色2: '#cc3366', 文字の速さ: sp }));
    assert.equal(/infinite/.test(c), false, `${k}/${sp}: infinite`);
    const m = /animation:k2-tx-e2 ([\d.]+)s \S+ (\w+)/.exec(c);
    assert.ok(m, `${k}/${sp}: animation が出ない`);
    assert.ok(/^\d+$/.test(m[2]) && Number(m[1]) * Number(m[2]) <= 5, `${k}/${sp}: ${m[1]}s × ${m[2]}`);
  }
});

test('S2-2 背景の動き 9 種 × 4 向き × 3 速さ: infinite が無く、合計 5 秒以内・往復は偶数回で元に戻る', () => {
  let n = 0;
  for (const k of BGS) for (const d of ['右へ', '左へ', '上へ', '下へ']) for (const sp of SP) {
    const c = css(BOX('e2', [T('e3', '中')], { 背景: '#ffffff', 背景の動き: k, 背景の色2: '#33aa77', 背景の速さ: sp, 背景の向き: d }));
    assert.equal(/infinite/.test(c), false, `${k}/${d}/${sp}: infinite`);
    const m = /animation:k2-bg-e2 ([\d.]+)s (\S+) (\d+)([^};]*)/.exec(c);
    assert.ok(m, `${k}/${d}/${sp}: animation が出ない`);
    const sec = Number(m[1]), cnt = Number(m[3]);
    assert.ok(sec * cnt <= 5, `${k}/${d}/${sp}: ${sec}s × ${cnt}`);
    if (/alternate/.test(m[4])) assert.equal(cnt % 2, 0, `${k}/${d}/${sp}: 往復は偶数回`);
    n++;
  }
  assert.equal(n, 108);
});

test('S2-3 流れる帯(ループの箱): JS が無い時は 3 周で止まる・ずっと流すのは止めるボタンを足した時(.is-loop)だけ・キーの的で止まる・乗せると止まるは選べる(第 4 版 11 章)', () => {
  const row = KITS_B.find((r) => r.id === 'kitMarquee');
  assert.deepEqual(row.項目.map((x) => x.名前), ['速さ', '向き', 'スマホの向き', '乗せると止まる']);
  for (const old of ['はい', 'いいえ', undefined]) for (const dir of ['左へ', '右へ']) {
    const pc = { 流れる帯: dir, 帯の速さ: 'ふつう' };
    if (old) pc.乗せると止まる = old;
    const c = css(BOX('e2', [T('e3', 'A'), T('e4', 'B')], pc));
    assert.equal((c.match(/infinite/g) || []).length, (c.match(/\.is-loop\{animation-iteration-count:infinite\}/g) || []).length, `${old}/${dir}: infinite は .is-loop だけ`);
    assert.equal((c.match(/k2-mq-e2x var\(--mqt,20s\) linear 3(?: reverse)?\}/g) || []).length, 1, `${old}/${dir}: 3 周`);
    assert.ok(c.includes('.e2:focus-within>.k-marquee-run'), `${old}/${dir}: キーの的`);
    assert.equal(c.includes('.e2:hover>.k-marquee-run'), old !== 'いいえ', `${old}/${dir}: 乗せると止まる`);
    assert.ok(c.includes('animation-play-state:paused'), `${old}/${dir}: paused`);
  }
  assert.deepEqual(resolveValues(row, { 速さ: 60, 向き: '左へ', 乗せると止まる: 'いいえ' }), { 速さ: 60, 向き: '左へ', スマホの向き: '同じ', 乗せると止まる: 'いいえ' });
  // ボタンを足すのは kits/marquee.js(ボタンが無いのに .is-loop を付けない)
  const js = fs.readFileSync(new URL('../public/kits/marquee.js', import.meta.url), 'utf8');
  assert.ok(js.indexOf("box.appendChild(b)") > 0 && js.indexOf("box.appendChild(b)") < js.indexOf("classList.add('is-loop')"));
});

test('S2-4 動き 3 種を全部使ったサイトの書き出しの CSS に infinite は、ループの箱の .is-loop(止めるボタンがある時)だけ', () => {
  const s = newSite('全部', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = BOX('e1', [
    T('e2', '字', { 文字の動き: '光沢', 文字の色2: '#cc3366', 文字の速さ: 'ゆっくり' }),
    BOX('e3', [T('e4', '中')], { 背景: '#ffffff', 背景の動き: '波紋', 背景の色2: '#33aa77', 背景の速さ: 'ゆっくり', 背景の向き: '右へ' }),
    BOX('e5', [T('e6', 'A')], { 流れる帯: '左へ', 帯の速さ: 'ゆっくり' }),
  ], { 背景: '#ffffff' });
  assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors.slice(0, 3)));
  const all = renderSite(s).files['style.css'];
  assert.equal((all.match(/infinite/g) || []).length, (all.match(/\.is-loop\{animation-iteration-count:infinite\}/g) || []).length);
});

// ---------- canvas の背景(bg-canvas.js)を、まねの画面で動かす ----------
const SRC = fs.readFileSync(process.env.BG_CANVAS_FILE || new URL('../public/kits/bg-canvas.js', import.meta.url), 'utf8');
function run() {
  const log = { draws: 0 };
  let cb = null, id = 0;
  const handlers = {};
  const attrs = { 'data-k': 'a', 'data-c': '#6aa7ff', 'data-n': '10', 'data-s': '3', 'data-f': '' };
  const ctx = new Proxy({}, { get: (_, p) => (p === 'clearRect' ? () => { log.draws++; } : () => {}), set: () => true });
  const box = { addEventListener: (n, f) => { handlers[n] = f; }, closest: () => null };
  const cv = {
    getContext: () => ctx, hasAttribute: (n) => n in attrs, setAttribute: (n, v) => { attrs[n] = v; }, getAttribute: (n) => (n in attrs ? attrs[n] : null),
    clientWidth: 300, clientHeight: 200, parentNode: box,
  };
  const doc = { hidden: false, documentElement: { hasAttribute: () => false }, querySelectorAll: () => [cv], addEventListener() {} };
  const win = {
    matchMedia: () => ({ matches: false, addEventListener() {} }), devicePixelRatio: 1,
    requestAnimationFrame: (f) => { cb = f; return ++id; }, cancelAnimationFrame: () => { cb = null; },
    addEventListener() {},
  };
  vm.runInNewContext(SRC, { document: doc, window: win, Math, parseInt, isNaN, Object });
  let now = 0;
  const step = (ms) => { now += ms; const f = cb; cb = null; if (f) f(now); };
  return { log, handlers, step, running: () => cb !== null };
}

test('S2-5 canvas の背景: 5 秒で止まる(それ以後は絵を描かない・次のコマも頼まない)', () => {
  const r = run();
  assert.ok(r.running(), '最初は動く');
  for (let i = 0; i < 18; i++) r.step(250); // 4.5 秒
  assert.ok(r.running(), '5 秒の前は動いている');
  for (let i = 0; i < 4; i++) r.step(250);
  assert.equal(r.running(), false, '5 秒を過ぎたら次のコマを頼まない');
  const d = r.log.draws;
  for (let i = 0; i < 10; i++) r.step(1000);
  assert.equal(r.log.draws, d, '止まったあとは描かない');
});

test('S2-6 canvas の背景: 乗せる・触る・キーの的で止まる', () => {
  for (const ev of ['pointerenter', 'pointerdown', 'focusin']) {
    const r = run();
    assert.equal(typeof r.handlers[ev], 'function', `${ev} を聞いている`);
    r.step(100); r.step(100);
    r.handlers[ev]();
    assert.equal(r.running(), false, `${ev}: 止まる`);
  }
});

// ---------- 25 個の部品の全部(設計書 6-4 の N8) ----------
import { KIT_ROWS } from '../public/shared/kits.mjs';
test('S2-7 25 個の部品の全部: 選べる物を 1 つずつ変えて出した CSS(と共通の CSS)に infinite は、ループの箱の .is-loop だけ', () => {
  assert.equal(KIT_ROWS.length, 25); // 第 4 版 11 章でトグルを足した。26 個のうち 2 つ(集まり・商品カード)は名簿に行が無い(kits-parts-b.mjs の注)+ 第 4 版 10 章の 3D
  let n = 0, anim = 0;
  for (const row of KIT_ROWS) {
    const cases = [{}];
    for (const it of row.項目) if (it.型 === '選ぶ') for (const o of it.選べる物) cases.push({ [it.名前]: o });
    for (const raw of cases) {
      const v = resolveValues(row, raw);
      const parts = [...[].concat(row.css(v, '.e2')), ...[].concat(row.共通css ? row.共通css(v) : [])].join('\n');
      assert.equal((parts.match(/infinite/g) || []).length, (parts.match(/\.is-loop\{animation-iteration-count:infinite\}/g) || []).length, `${row.id} ${JSON.stringify(raw)}: infinite`);
      for (const m of parts.matchAll(/animation:[^;}]*/g)) { // 回数を書かない動き(1 回きり)は 1 回。止まらない物だけを断る
        anim++;
        assert.equal(/\binfinite\b|animation-iteration-count:\s*infinite/.test(m[0]), false, `${row.id}: ${m[0]}`);
      }
      n++;
    }
  }
  assert.ok(n > 25 && anim > 10, `${n} / ${anim}`);
});
