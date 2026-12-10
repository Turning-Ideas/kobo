// 「試しに動かす」(U18-1。親→窓の手紙 try {id})の試験(Node だけ)。窓の中で本当に動く所は tests/panels-browser.mjs(本物の Chrome)。
// 動かし方: node --test tests/canvas-try.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { newSite } from '../public/shared/model.mjs';
import { createCanvas, NOTES } from '../public/canvas.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const WIN = { name: '窓' };
const ev = (data, over = {}) => ({ source: WIN, origin: 'null', data, ...over });
const HASH = `#${'ab12'.repeat(8)}`; // 親が窓の道に付ける合言葉
// 偽の管(親の側)と、窓の側の偽の MessageChannel(N6: 親⇔窓の手紙は管だけ)
const mkPort = () => ({ closed: false, onmessage: null, postMessage(m) { WIN.postMessage(m, '管'); }, close() { this.closed = true; } });
const mkChannel = (posted, tag) => class { constructor() { this.port1 = { onmessage: null, postMessage(m) { posted.push(m); } }; this.port2 = {}; tag.ch = this; } };
const NOW = '2026-12-07T05:40:00+09:00';

function siteWith(children) {
  const s = newSite('試験のサイト', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = { id: 'e1', 種類: 'box', 中身: {}, 子: children };
  return s;
}
const T = (id, 字) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p' } });

function fake(site, win = { addEventListener() {}, removeEventListener() {} }) {
  const posted = [];
  const notes = [];
  const timers = [];
  WIN.postMessage = (m, o) => posted.push({ m, o });
  const 工房 = {
    状態を読む: () => site, 今のページ: () => site.ページ[0].id, 選んでいる要素: () => null, 選ぶ() {},
    変わったら: () => () => {}, 今の幅: () => ({ 種類: 'pc', 幅: 1280, 縮め: 1 }),
  };
  const loadFns = []; let src = null;
  const frame = { contentWindow: WIN, addEventListener: (t, f) => { if (t === 'load') loadFns.push(f); }, removeEventListener() {}, set src(v) { src = v; } };
  const c = createCanvas({ 工房, frame, win, ui: { size() {}, layout() {}, note: (t) => notes.push(t) }, imageBlob: async () => ({ ok: false, status: 404, body: null }), setTimer: (f) => { timers.push(f); return 0; } });
  c.窓を入れる(); loadFns.forEach((f) => f()); // 窓の道を合言葉つきで入れる(合言葉の無い ready は捨てるので)
  c.readyMsg = () => ({ kind: 'ready', code: String(src).split('#')[1] });
  const raw = c.handle; // ready には、管を付けて渡す
  c.handle = (e) => raw(e && e.data && e.data.kind === 'ready' && !e.ports ? { ...e, ports: [mkPort()] } : e);
  return { c, posted, notes, timers };
}

test('親: 試す は {kind:"try", id} を 1 通だけ送る。窓の準備前・ページにない物・形の悪い id では送らない', () => {
  const { c, posted } = fake(siteWith([T('e2', 'あ'), T('e3', 'い')]));
  assert.equal(c.試す('e3'), false, '窓の準備ができる前は送らない');
  c.handle(ev(c.readyMsg()));
  const n0 = posted.length;
  assert.equal(c.試す('e3'), true);
  assert.deepEqual(posted.at(-1).m, { kind: 'try', id: 'e3' });
  assert.equal(posted.length, n0 + 1, '1 通だけ');
  for (const bad of ['e-nothere', 'e999', '', 'a b', '<x>', 'e3e3e3e3e3e3e3', null, 5, undefined, { id: 'e3' }]) assert.equal(c.試す(bad), false, String(bad));
  assert.equal(posted.length, n0 + 1, '悪い頼みでは送らない');
});

test('親: 「動きを減らす」設定の時は送らず、やさしい一言を出して、あとで消す', () => {
  const { c, posted, notes, timers } = fake(siteWith([T('e2', 'あ')]), { addEventListener() {}, removeEventListener() {}, matchMedia: () => ({ matches: true }) });
  c.handle(ev(c.readyMsg()));
  const n0 = posted.length;
  assert.equal(c.試す('e2'), false);
  assert.equal(posted.length, n0, '送らない');
  assert.equal(notes.at(-1), NOTES.reduce);
  assert.match(NOTES.reduce, /動きを減らす/);
  assert.ok(timers.length >= 1);
  timers.at(-1)();
  assert.equal(notes.at(-1), null, '一言は、あとで消える');
});

function loadAgent() {
  const ORIGIN = 'http://127.0.0.1:8848';
  const src = read('public', 'canvas-agent.js').split('"__PARENT_ORIGIN__"').join(JSON.stringify(ORIGIN));
  const posted = [];
  const listeners = {};
  const el = () => ({ style: {}, classList: [], hidden: false, className: '', appendChild() {}, replaceChildren() {}, querySelector: () => null, querySelectorAll: () => [], getBoundingClientRect: () => ({ width: 0, height: 0, left: 0, top: 0 }) });
  const P = { postMessage: (m) => posted.push(m) };
  const tag = {};
  const ctx = {
    MessageChannel: mkChannel(posted, tag),
    window: { parent: P, location: { hash: HASH }, addEventListener: (t, f) => { listeners[t] = f; } },
    document: { getElementById: () => el(), createElement: () => el(), adoptedStyleSheets: [], body: el(), addEventListener() {} },
    CSSStyleSheet: class { replaceSync() {} }, DOMParser: class {}, ResizeObserver: class { observe() {} },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, Blob: class {},
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  const mk = (o) => vm.runInContext(`(${JSON.stringify(o)})`, ctx);
  return { posted, mk, listeners, fire: (data) => tag.ch.port1.onmessage({ data }), src };
}

test('窓: 悪い try の手紙は何も起こさない・窓の JS に危ない書き方が無い', () => {
  const a = loadAgent();
  const sent0 = a.posted.length;
  a.fire(a.mk({ kind: 'try', id: 'e3', extra: 1 }));
  a.fire(a.mk({ kind: 'try', id: '<x>' }));
  a.fire(a.mk({ kind: 'try', id: 5 }));
  a.fire(a.mk({ kind: 'try' }));
  assert.equal(a.listeners.message, undefined, 'window の message は聞かない(親・ほかの窓からの try は届かない)');
  a.fire(a.mk({ kind: 'try', id: 'e3' })); // その物が窓に無い
  assert.equal(a.posted.length, sent0, '何も返さない');
  assert.ok(!/createElement\(\s*['"]script/.test(a.src) && !/unsafe-inline/.test(a.src), 'script を作らない・unsafe-inline を足さない');
  assert.ok(!/setAttribute\(\s*['"]style/.test(a.src) && !/createElement\(\s*['"]style/.test(a.src), 'style 属性・style タグを作らない');
  assert.ok(!/fetch\(|XMLHttpRequest|WebSocket|sendBeacon/.test(a.src), '外へ頼まない');
  assert.match(a.src, /t-prep/);
  assert.match(a.src, /t-run/);
});

// 入れかえ W25: 安全点検の 軽-1・軽-2(窓の JS の onTry)
test('W25 軽-1: 試しの間に止める印を外す前に、戻す保険のタイマーを張る(外した後の例外で、動いたままにならない)', () => {
  const src = read('public', 'canvas-agent.js');
  const body = src.slice(src.indexOf('function onTry'), src.indexOf('function onParentMessage'));
  const guard = body.indexOf('var guard = setTimeout');
  const off = body.indexOf('still(false)');
  const gi = body.indexOf('getAnimations({');
  assert.ok(guard > 0 && off > 0 && gi > 0);
  assert.ok(guard < off && off < gi, '保険のタイマー → 印を外す → getAnimations の順');
  assert.ok(body.indexOf('clearTimeout(guard)') > gi, '保険を外すのは、getAnimations が例外なく終わった後だけ(try/finally で必ず外す形にしない)');
  assert.ok(!/finally/.test(body.slice(guard, gi + 200)));
});
test('W25 軽-1 動き: getAnimations が例外を投げると、保険のタイマーが止めに戻す(窓の JS を偽の環境で動かす)', () => {
  const ORIGIN = 'http://127.0.0.1:8848';
  const src = read('public', 'canvas-agent.js').split('"__PARENT_ORIGIN__"').join(JSON.stringify(ORIGIN));
  const attrs = {}; const timers = []; const posted = [];
  const el = () => ({ style: {}, classList: [], hidden: false, className: '', appendChild() {}, replaceChildren() {}, querySelector: () => null, querySelectorAll: () => [], getBoundingClientRect: () => ({ width: 0, height: 0, left: 0, top: 0 }) });
  const target = { classList: { add() {}, remove() {} }, getAttribute: () => null, getAnimations: () => { throw new Error('わざと'); }, style: {} };
  const rootEl = { ...el(), querySelector: (q) => (q === '.e3' ? target : null), querySelectorAll: () => [] };
  const de = { setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; } };
  const listeners = {};
  const P = { postMessage: (m) => posted.push(m) };
  const tag = {};
  const ctx = {
    MessageChannel: mkChannel(posted, tag),
    window: { parent: P, location: { hash: HASH }, addEventListener: (t, f) => { listeners[t] = f; }, matchMedia: () => ({ matches: false }), getComputedStyle: () => ({ getPropertyValue: () => '' }) },
    document: { documentElement: de, getElementById: (id) => (id === 'root' ? rootEl : el()), createElement: () => el(), adoptedStyleSheets: [], body: el(), addEventListener() {} },
    CSSStyleSheet: class { replaceSync() {} }, DOMParser: class {}, ResizeObserver: class { observe() {} },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, Blob: class {},
    setTimeout: (f, ms) => { timers.push({ f, ms }); return timers.length; }, clearTimeout: (n) => { if (timers[n - 1]) timers[n - 1].f = null; }, requestAnimationFrame() {},
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx);
  assert.equal(attrs['data-still'], '1', 'はじめは止まっている');
  const mk = (o) => vm.runInContext(`(${JSON.stringify(o)})`, ctx);
  assert.throws(() => tag.ch.port1.onmessage({ data: mk({ kind: 'try', id: 'e3' }) }));
  assert.equal(attrs['data-still'], undefined, '例外の時点では、印が外れている');
  const pending = timers.filter((t) => t.f && t.ms === 3000);
  assert.equal(pending.length, 1, '3 秒の保険のタイマーが残っている');
  pending[0].f();
  assert.equal(attrs['data-still'], '1', '保険のタイマーが、止めに戻した');
});
test('W25 軽-2: onTry の中の var P が窓の親 P を隠さない・動かす強さの下の限りは 0', () => {
  const src = read('public', 'canvas-agent.js');
  const body = src.slice(src.indexOf('function onTry'), src.indexOf('function onParentMessage'));
  assert.ok(!/\bvar P\b/.test(body), 'onTry の中で P を作り直さない');
  assert.match(body, /var power = Math\.max\(0, Math\.min\(120,/);
});
