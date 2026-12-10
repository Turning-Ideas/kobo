// motion.js(単位 17)の試験。にせの document・window で動かす(外の部品は使わない)。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderSite, renderCss } from '../public/shared/render.mjs';
import { newSite } from '../public/shared/model.mjs';

const dir = path.dirname(fileURLToPath(import.meta.url));
const SRC = fs.readFileSync(path.join(dir, '..', 'public', 'shared', 'motion.js'), 'utf8');

function mkEl(attrs, rect = { top: 0, height: 100 }) {
  const cls = new Set();
  return {
    attrs, style: {}, classList: { add: (c) => cls.add(c), has: (c) => cls.has(c) },
    getAttribute: (k) => (k in attrs ? attrs[k] : null), hasAttribute: (k) => k in attrs,
    getBoundingClientRect: () => rect,
  };
}

// opts: reduce(動きを減らす)・noIO・els(要素)
function run(els, opts = {}) {
  const htmlCls = new Set();
  const observers = [];
  const rafs = [];
  const listeners = {};
  class IO {
    constructor(cb) { this.cb = cb; this.watch = []; this.un = []; observers.push(this); }
    observe(e) { this.watch.push(e); }
    unobserve(e) { this.un.push(e); }
  }
  const document = {
    documentElement: { classList: { add: (c) => htmlCls.add(c) }, hasAttribute: (k) => k === 'data-still' && !!opts.still },
    createElement: () => ({ className: '', textContent: '' }),
    createDocumentFragment: () => ({ kids: [], appendChild(c) { this.kids.push(c); } }),
    querySelectorAll: (sel) => {
      const k = sel.slice(1, -1);
      return els.filter((e) => k in e.attrs);
    },
  };
  const window = {
    innerHeight: 800,
    matchMedia: () => ({ matches: !!opts.reduce }),
    requestAnimationFrame: (f) => rafs.push(f),
    addEventListener: (n, f, o) => { (listeners[n] = listeners[n] || []).push({ f, o }); },
    document,
  };
  if (!opts.noIO) window.IntersectionObserver = IO;
  if (opts.noRaf) delete window.requestAnimationFrame;
  vm.runInNewContext(SRC, { window, document });
  return { htmlCls, observers, rafs, listeners };
}

test('大きさ・書き方の約束(U17-2): 4096 バイト以下・module なし・外と通信なし・禁止の書き方なし', () => {
  assert.ok(Buffer.byteLength(SRC) <= 4096, `大きさ ${Buffer.byteLength(SRC)}`);
  for (const bad of [/\bimport\b/, /\bexport\b/, /\beval\s*\(/, /new\s+Function/, /innerHTML/, /outerHTML/, /document\.write/, /https?:\/\//, /XMLHttpRequest/, /\bfetch\b/, /WebSocket/, /sendBeacon/, /setAttribute\(\s*['"]style/, /type\s*=\s*['"]module/]) {
    assert.ok(!bad.test(SRC), String(bad));
  }
});

test('動きの要素が無ければ何もしない(印をつけない)', () => {
  const r = run([]);
  assert.equal(r.htmlCls.size, 0);
  assert.equal(r.observers.length, 0);
});

test('動きを減らす設定があれば、印 m-on をつけず、見張りも付けない(H6)', () => {
  const e = mkEl({ 'data-in': 'up' });
  const s = mkEl({ 'data-scroll': 'up', 'data-power': '60' });
  const r = run([e, s], { reduce: true });
  assert.equal(r.htmlCls.size, 0);
  assert.equal(r.observers.length, 0);
  assert.equal(r.listeners.scroll, undefined);
  assert.deepEqual(s.style, {});
});

test('IntersectionObserver が無い古いブラウザでは、印をつけず全部見える', () => {
  const r = run([mkEl({ 'data-in': 'fade' })], { noIO: true });
  assert.equal(r.htmlCls.size, 0);
  const r2 = run([mkEl({ 'data-in': 'fade' })], { noRaf: true });
  assert.equal(r2.htmlCls.size, 0);
});

test('出てくる: m-on がつき、見えた物に m-seen がつく(1 回だけ=見張りをやめる)', () => {
  const a = mkEl({ 'data-in': 'up' }), b = mkEl({ 'data-in': 'zoom' });
  const r = run([a, b]);
  assert.ok(r.htmlCls.has('m-on'));
  const io = r.observers[0];
  assert.deepEqual(io.watch, [a, b]);
  io.cb([{ target: a, isIntersecting: true }, { target: b, isIntersecting: false }]);
  assert.ok(a.classList.has('m-seen') && !b.classList.has('m-seen'));
  assert.deepEqual(io.un, [a]);
});

test('スクロール: 見えている物だけ、1 コマ 1 回で動かす・上限は 120', () => {
  const up = mkEl({ 'data-scroll': 'up', 'data-power': '120' }, { top: 0, height: 100 }); // 中心 50 → p≈0.875
  const down = mkEl({ 'data-scroll': 'down', 'data-power': '999' }, { top: 0, height: 100 });
  const hidden = mkEl({ 'data-scroll': 'up', 'data-power': '60' });
  const fade = mkEl({ 'data-scroll': 'fade', 'data-power': '30' }, { top: 350, height: 100 }); // 真ん中
  const r = run([up, down, hidden, fade]);
  assert.ok(!r.htmlCls.has('m-on'), '出てくるが無ければ隠す印はつけない');
  const vo = r.observers[0];
  // 見えた知らせを 3 回続けても rAF は 1 つ
  vo.cb([{ target: up, isIntersecting: true }, { target: down, isIntersecting: true }, { target: fade, isIntersecting: true }]);
  r.listeners.scroll[0].f(); r.listeners.scroll[0].f();
  assert.equal(r.rafs.length, 1);
  r.rafs.shift()();
  const pUp = (400 - 50) / 400;
  assert.equal(up.style.transform, `translateY(${(-pUp * 120).toFixed(1)}px)`);
  assert.equal(down.style.transform, `translateY(${(pUp * 120).toFixed(1)}px)`, '上限 120 を超えない');
  assert.deepEqual(hidden.style, {}, '見えていない物は触らない');
  assert.equal(fade.style.opacity, '1.00');
  assert.ok(r.listeners.scroll[0].o && r.listeners.scroll[0].o.passive === true);
  // 次の scroll でまた 1 つだけ
  r.listeners.scroll[0].f();
  assert.equal(r.rafs.length, 1);
});

test('出てくる+スクロール(上へ): 出てくる側の透明度の動きを壊さない', () => {
  const e = mkEl({ 'data-in': 'fade', 'data-scroll': 'fade', 'data-power': '60' });
  const r = run([e]);
  assert.equal(e.style.transitionProperty, 'opacity');
  r.observers[1].cb([{ target: e, isIntersecting: true }]);
  r.rafs.shift()();
  assert.equal(e.style.opacity, undefined, 'data-in の opacity と ぶつからない');
});

// ---------- render との約束(U17-1・U17-5) ----------
function motionSite(mos) {
  const s = newSite('動き試験', { id: 's7k2m9q4x1ab', now: '2026-12-07T00:00:00+09:00' });
  const kids = [{ id: 'e2', 種類: 'text', 中身: { 字: '見出し', 見出しの段: 'h1' } }];
  mos.forEach((m, i) => kids.push({ id: `e${i + 3}`, 種類: 'text', 中身: { 字: `文${i}` }, 動き: m }));
  s.ページ[0].中身 = { id: 'e1', 種類: 'box', 中身: {}, 子: kids };
  return s;
}

test('U17-1: 出てくる 5 つ・スクロール 3 つ・ページの中へ飛ぶが書き出される', () => {
  const ins = [['ふわっと', 'fade'], ['下から', 'up'], ['左から', 'left'], ['右から', 'right'], ['大きくなる', 'zoom']];
  const scs = [['ゆっくり上へ', 'up'], ['ゆっくり下へ', 'down'], ['うすくなる', 'fade']];
  const s = motionSite([...ins.map(([n]) => ({ 出てくる: n })), ...scs.map(([n]) => ({ スクロール: n, 強さ: 'ふつう' }))]);
  const r = renderSite(s);
  const html = r.files['index.html'];
  assert.equal(r.動きあり, true);
  for (const [, v] of ins) assert.ok(html.includes(`data-in="${v}"`), v);
  for (const [, v] of scs) assert.ok(html.includes(`data-scroll="${v}" data-power="60"`), v);
  assert.ok(html.includes('<script src="motion.js" defer></script>'));
  const css = r.files['style.css'];
  for (const v of ['up', 'left', 'right', 'zoom']) assert.ok(css.includes(`html.m-on [data-in=${v}]`), v);
  assert.ok(css.includes('html.m-on [data-in].m-seen'));
  assert.ok(css.includes('html.m-on [data-in]{opacity:0'), 'ふわっと=透明から');
  // ページの中へ飛ぶ(箱へのリンクがあるとき)
  const s2 = motionSite([]);
  s2.ページ[0].中身.子.push({ id: 'e9', 種類: 'button', 中身: { 字: 'a', リンク: { 箱: 'e1' } } });
  assert.ok(renderCss(s2).includes('scroll-behavior:smooth'));
});

test('U17-5・H6: ずらしは translate・動きは transform と opacity で別。隠すのは減らす設定でない時だけ', () => {
  const s = motionSite([{ 出てくる: '下から' }]);
  s.ページ[0].中身.子[1].見た目 = { pc: { ずらす: { 横: 24, 縦: 12, 重なり: 0 } } };
  const css = renderCss(s);
  assert.ok(css.includes('translate:24px 12px'));
  assert.ok(css.includes('@media (prefers-reduced-motion:no-preference){\nhtml.m-on [data-in]'));
  assert.ok(!/(^|\n)\[data-in\]/.test(css), 'html.m-on なしでは隠さない');
  assert.ok(!/\.e\d+\{[^}]*transform:/.test(css), 'クラスの決まりに transform を書かない');
  // motion.js は scale を style.translate には書かない(ずれを消さない)
  assert.ok(!/style\.translate/.test(SRC));
});

// ---------- K3-1: 数が増える・1 字ずつ(設計書 4-2 の 9・10。2×2: 動く / 減らす設定) ----------
const mkCount = (to, ms, text = String(to)) => ({ ...mkEl({ 'data-count': String(to), 'data-ms': String(ms) }), textContent: text });
function mkType(chars, ms = 60) {
  const el = mkEl({ 'data-type': String(ms) });
  el.childNodes = [{ nodeType: 3, nodeValue: chars }];
  el.replaceChild = (fr, old) => { const i = el.childNodes.indexOf(old); el.childNodes.splice(i, 1, ...fr.kids); };
  return el;
}
const seen = (r, el) => { const io = r.observers.find((o) => o.watch.includes(el)); io.cb([{ target: el, isIntersecting: true }]); return io; };
const frames = (r, ...ts) => { for (const t of ts) { const f = r.rafs.shift(); if (f) f(t); } };

test('K3-1 数が増える × ふつう: 見える前は終わりの数のまま・見えたら 0 から増え、最後は終わりの数・1 回だけ', () => {
  const e = mkCount(1200, 1000);
  const r = run([e]);
  assert.equal(e.textContent, '1200', '見える前は終わりの数');
  assert.equal(r.htmlCls.size, 0, '出てくるの印 m-on はつけない');
  const io = seen(r, e);
  assert.deepEqual(io.un, [e], '1 回だけ');
  assert.equal(e.textContent, '0');
  frames(r, 100); assert.equal(e.textContent, '0');
  frames(r, 600);
  const mid = Number(e.textContent);
  assert.ok(mid > 0 && mid < 1200, `途中 ${mid}`);
  frames(r, 1100);
  assert.equal(e.textContent, '1200');
  assert.equal(r.rafs.length, 0, '終わったら止まる');
  // 0 や上限
  const z = mkCount(0, 500); const big = mkCount(99999999, 500);
  const r2 = run([z, big]); seen(r2, z); seen(r2, big);
  frames(r2, 0, 0); frames(r2, 9999, 9999);
  assert.equal(z.textContent, '0'); assert.equal(big.textContent, '99999999');
});

test('K3-1 数が増える × 動きを減らす設定: 何もしない(最初から終わりの数・見張りも付けない)・編集の窓(data-still)でも動かさない', () => {
  const e = mkCount(500, 1000);
  const r = run([e], { reduce: true });
  assert.equal(e.textContent, '500'); assert.equal(r.observers.length, 0); assert.equal(r.rafs.length, 0);
  const e2 = mkCount(500, 1000);
  const r2 = run([e2], { still: true });
  seen(r2, e2);
  assert.equal(e2.textContent, '500'); assert.equal(r2.rafs.length, 0);
  // 古いブラウザ(IntersectionObserver なし)でも、そのまま終わりの数
  const e3 = mkCount(500, 1000);
  run([e3], { noIO: true });
  assert.equal(e3.textContent, '500');
});

test('K3-1 1 字ずつ × ふつう: 見える前は全部の字・見えたら 1 字ずつ増えて、最後は全部の字(読み上げ用の写しも aria-label も作らない)', () => {
  const e = mkType('あいう', 60);
  const r = run([e]);
  assert.equal(e.childNodes.length, 1, '見える前は字のまま');
  seen(r, e);
  assert.equal(e.childNodes.length, 3);
  assert.deepEqual(e.childNodes.map((c) => c.textContent), ['あ', 'い', 'う'], '字は 1 回ずつ・順に');
  assert.deepEqual(e.childNodes.map((c) => c.className), ['k3-h', 'k3-h', 'k3-h']);
  frames(r, 1000); // 最初の 1 字は、すぐ
  assert.deepEqual(e.childNodes.map((c) => c.className), ['', 'k3-h', 'k3-h']);
  frames(r, 1065);
  assert.deepEqual(e.childNodes.map((c) => c.className), ['', '', 'k3-h']);
  frames(r, 5000);
  assert.deepEqual(e.childNodes.map((c) => c.className), ['', '', '']);
  assert.equal(r.rafs.length, 0);
  assert.equal(e.attrs['aria-label'], undefined);
});

test('K3-1 1 字ずつ × 動きを減らす設定・編集の窓・長い文: 字を分けない(全部の字のまま)', () => {
  const e = mkType('あいう');
  const r = run([e], { reduce: true });
  assert.equal(e.childNodes.length, 1); assert.equal(r.observers.length, 0);
  const e2 = mkType('あいう'); const r2 = run([e2], { still: true }); seen(r2, e2);
  assert.equal(e2.childNodes.length, 1);
  const e3 = mkType('あ'.repeat(301)); const r3 = run([e3]); seen(r3, e3);
  assert.equal(e3.childNodes.length, 1, '300 字より長い文は、そのまま');
  const e4 = mkType('あ'.repeat(300)); const r4 = run([e4]); seen(r4, e4);
  assert.equal(e4.childNodes.length, 300);
});

test('K3-1 バイト数: motion.js は 4096 バイト以下・K3 の中で innerHTML・style 書きかえ・外へ通信を使わない', () => {
  const n = Buffer.byteLength(SRC);
  assert.ok(n <= 4096, `大きさ ${n}`);
  assert.ok(/data-count/.test(SRC) && /data-type/.test(SRC) && /data-still/.test(SRC));
  assert.ok(!/aria-label|setAttribute|\.style\.(opacity|visibility|display)\s*=/.test(SRC.slice(SRC.indexOf('function count'), SRC.indexOf('var io'))), 'K3 は class と textContent だけ');
});
