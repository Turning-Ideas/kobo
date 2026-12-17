// 単位 10 の試験(Node だけ。ブラウザは使わない): 真ん中の窓の、手紙の確かめ・窓の JS の守り・サーバーの差しこみ。
// 動かし方: node --test tests/canvas.test.mjs   書き先は 出力/_tmp/ の下だけ。本物のブラウザの確かめは tests/canvas-browser.mjs(別)。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { newSite, checkSite } from '../public/shared/model.mjs';
import { renderPage } from '../public/shared/render.mjs';
import { KIT_ROWS, resolveValues } from '../public/shared/kits.mjs';
import { checkFromFrame, checkFromPort, createCanvas as realCreateCanvas, classOf, idFromClass, FROM_FRAME_KINDS, NOTES, makeToken, MAX_MOVES } from '../public/canvas.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `canvas-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { safeCleanTmp(TMP, { workDir: ROOT }); });
const read = (...p) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
const NOW = '2026-12-07T05:40:00+09:00';
const clone = (x) => JSON.parse(JSON.stringify(x));

// ---------- 見本 ----------
const T = (id, 字, 段 = 'p') => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 } });
const BOX = (id, 子) => ({ id, 種類: 'box', 中身: {}, 子 });
const ASSET = { id: 'a1', ファイル: 'a1.webp', 種類: 'image/webp', 横: 1200, 縦: 800, バイト: 1000, 元の名前: 'shop.webp', 隠す: false, 向き: 1 };
function withRoot(children) {
  const s = newSite('試験のサイト', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = BOX('e1', children);
  s.絵 = [clone(ASSET)];
  assert.equal(checkSite(s).ok, true);
  return s;
}
const samples = () => [
  withRoot([T('e2', 'いらっしゃいませ', 'h1'), T('e3', '朝 8 時から開いています'), BOX('e4', [{ id: 'e5', 種類: 'button', 中身: { 字: 'メニュー', リンク: { 外: 'https://example.com/m' } } }])]),
  withRoot([{ id: 'e2', 種類: 'image', 中身: { 絵: 'a1', 説明: '店の外の写真' } }, T('e3', '地図', 'h1'), BOX('e5', [{ id: 'e8', 種類: 'button', 中身: { 字: 'メール', リンク: { 外: 'mailto:a@example.com' } } }])]),
  withRoot([BOX('e2', [T('e3', '左'), BOX('e4', [T('e5', '右の上', 'h1'), T('e6', '右の下', 'h2')])])]),
];
const textOf = (html) => html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();

// ---------- 親の側(canvas.js)の手紙の確かめ ----------
const WIN = { name: '窓' };
const ev = (data, over = {}) => ({ source: WIN, origin: 'null', data, ...over });

// 偽の管(MessageChannel の片方)。親→窓の手紙は、ここへ出る(WIN.postMessage の試験用の記録へ、送り先の印 '管' つきで)
export const PORT_MARK = '管';
const mkPort = () => ({ closed: false, onmessage: null, postMessage(m) { WIN.postMessage(m, PORT_MARK); }, close() { this.closed = true; } });
// 本物の createCanvas の包み: 試験の「窓からの手紙」は ev(...) のまま c.handle(...) で渡せる。
//   ready=window の message(管つき)・それ以外=今の管から来た手紙(送り主 WIN・出どころ null の形の物だけ。形の悪い送り主は、窓の message として渡して捨てさせる)
function createCanvas(opts) {
  const c = realCreateCanvas(opts);
  const raw = c.handle;
  let last = null;
  c.handle = (e) => {
    const d = e && e.data;
    const isReady = d !== null && typeof d === 'object' && d.kind === 'ready';
    let res;
    if (isReady && e && !e.ports) res = raw({ ...e, ports: [mkPort()] });
    else if (!isReady && last && e && e.source === WIN && e.origin === 'null') res = c.管から受ける(last, d);
    else res = raw(e);
    if (c.今の管()) last = c.今の管();
    return res;
  };
  c.古い管へ = (d) => c.管から受ける(last, d); // 入れかわる前の管から届いた手紙(試験用)
  return c;
}

test('U10-8 親: 良い手紙(6 種類=今の 4 つと第 4 版の rects・text)は受ける', () => {
  assert.deepEqual([...FROM_FRAME_KINDS].sort(), ['pick', 'ready', 'rects', 'shown', 'size', 'text']);
  for (const d of [{ kind: 'ready', code: 'a'.repeat(32) }, { kind: 'pick', cls: 'e12' }, { kind: 'pick', cls: 'e-abc' }, { kind: 'pick', cls: null },
    { kind: 'size', h: 800 }, { kind: 'shown', rev: 1, loaded: 3, failed: 0, removed: 0 },
    { kind: 'rects', rev: 1, seq: 1, items: [['e1', 0, 0, 1280, 600.5]] }, { kind: 'text', cls: 'e3', token: 'a'.repeat(32), 字: 'こんにちは' }]) {
    const r = d.kind === 'ready' ? checkFromFrame(ev(d, { ports: [mkPort()] }), WIN) : checkFromPort(d);
    assert.equal(r.ok, true, JSON.stringify(d));
  }
});

const BAD = [
  ['送り主が窓でない', ev({ kind: 'ready' }, { source: { name: 'よその窓' } })],
  ['送り主が無い', ev({ kind: 'ready' }, { source: null })],
  ['出どころが null でない(親と同じ)', ev({ kind: 'ready' }, { origin: 'http://127.0.0.1:8830' })],
  ['出どころが null でない(別の番号)', ev({ kind: 'ready' }, { origin: 'http://localhost:8830' })],
  ['出どころが文字の "null" でなく中身が空', ev({ kind: 'ready' }, { origin: '' })],
  ['知らない種類', ev({ kind: 'save' })],
  ['種類が文字でない', ev({ kind: 1 })],
  ['種類が Object の名前', ev({ kind: 'constructor' })],
  ['形が配列', ev([{ kind: 'ready' }])],
  ['形が文字', ev('ready')],
  ['余計な項目(ready)', ev({ kind: 'ready', code: 'a'.repeat(32), site: {} })],
  ['合言葉の無い ready(W25。古い形は無くした)', ev({ kind: 'ready' })],
  ['余計な項目(pick)', ev({ kind: 'pick', cls: 'e1', 命令: 'x' })],
  ['足りない項目(pick)', ev({ kind: 'pick' })],
  ['pick: 印の形が違う(スクリプトの字)', ev({ kind: 'pick', cls: '"><script>' })],
  ['pick: 長すぎる印', ev({ kind: 'pick', cls: 'e-abcdefghijklmnop' })],
  ['pick: 数でなく字', ev({ kind: 'pick', cls: 5 })],
  ['size: 高さが文字', ev({ kind: 'size', h: '800' })],
  ['size: 高さが負', ev({ kind: 'size', h: -1 })],
  ['size: 高さが大きすぎる', ev({ kind: 'size', h: 100001 })],
  ['size: 高さが小数', ev({ kind: 'size', h: 10.5 })],
  ['size: 高さが NaN', ev({ kind: 'size', h: NaN })],
  ['shown: 数が範囲の外', ev({ kind: 'shown', rev: 1, loaded: 501, failed: 0, removed: 0 })],
  ['shown: 項目が足りない', ev({ kind: 'shown', rev: 1 })],
];
test(`U10-8 親: 悪い手紙 ${BAD.length} 種類を捨てる(全部 ok:false)`, () => {
  assert.ok(BAD.length >= 8);
  for (const [name, e] of BAD) assert.equal(checkFromFrame(e, WIN).ok, false, name);
  assert.equal(checkFromFrame(null, WIN).ok, false);
  assert.equal(checkFromFrame(ev({ kind: 'ready', code: 'a'.repeat(32) }), null).ok, false); // 窓がまだ無い時
});

// 親の動き(偽の工房と偽の窓で)
function fake工房(site, page = 'p1') {
  const listeners = [];
  let sel = null;
  const selCalls = [];
  const x = {
    状態を読む: () => site, 今のページ: () => page, 選んでいる要素: () => sel,
    選ぶ(id) { selCalls.push(id); if (id !== sel) { sel = id; listeners.forEach((f) => f({ 種類: '選び', id })); } },
    変わったら(fn) { listeners.push(fn); return () => {}; },
    今の幅: () => ({ 種類: 'pc', 幅: 1280, 縮め: 1 }),
    emit: (e) => listeners.forEach((f) => f(e)), selCalls,
  };
  return x;
}
function fakeCanvas(site, extra = {}) {
  const posted = [];
  const loadFns = [];
  let src = null;
  const frame = { contentWindow: WIN, addEventListener: (t, f) => { if (t === 'load') loadFns.push(f); }, removeEventListener() {}, set src(v) { src = v; } };
  WIN.postMessage = (m, o) => posted.push({ m, o });
  const notes = [];
  const sizes = [];
  const 工房 = fake工房(site);
  const winListeners = [];
  const win = { addEventListener: (t, f) => winListeners.push(f), removeEventListener() {} };
  const c = createCanvas({
    工房, frame, win, ui: { size: (h) => sizes.push(h), layout() {}, note: (t) => notes.push(t) },
    imageBlob: async () => ({ ok: false, status: 404, body: null }), setTimer: () => 0, ...extra,
  });
  // 窓の道を(合言葉つきで)入れ、iframe の load まで済ませる(合言葉の無い ready は必ず捨てるので、いつもこの形)
  c.窓を入れる(); loadFns.forEach((f) => f());
  c.readyMsg = () => ({ kind: 'ready', code: String(src).split('#')[1] });
  return { c, 工房, posted, notes, sizes };
}
const flush = () => new Promise((r) => setImmediate(r));

test('U10-8 親: 悪い手紙は選びも保存も動かさない(site の差 0・選ぶ 0 回)', () => {
  const site = samples()[0];
  const before = JSON.stringify(site);
  const { c, 工房, posted } = fakeCanvas(site);
  c.handle(ev(c.readyMsg())); // 管ができたあと(管のある窓に、悪い手紙を当てる)
  posted.length = 0;
  for (const [, e] of BAD) c.handle(e);
  c.handle(ev({ kind: 'pick', cls: 'e-nothere' })); // 形は良いが、このページにない物
  assert.equal(工房.selCalls.length, 0);
  assert.equal(JSON.stringify(site), before);
  assert.equal(c.状態().受けた手紙, 2, 'ready と、形が良い 1 通だけ受けたことになるが、選びは動かない');
  assert.equal(c.状態().捨てた手紙, BAD.length + 1);
  assert.equal(posted.length, 0, '悪い手紙には、何も送り返さない');
});

test('U10-3 親: 窓の「押した」で選ぶ・選びが変わると窓へ枠の頼み・ページにない物は選ばない', async () => {
  const site = samples()[0];
  const { c, 工房, posted } = fakeCanvas(site);
  c.handle(ev(c.readyMsg()));
  const page = posted.find((p) => p.m.kind === 'page');
  assert.ok(page, 'ready のあとに page を送る');
  c.handle(ev({ kind: 'pick', cls: classOf('e3') }));
  assert.deepEqual(工房.selCalls, ['e3']);
  assert.deepEqual(posted.at(-1).m, { kind: 'select', cls: 'e3' });
  c.handle(ev({ kind: 'pick', cls: null }));
  assert.deepEqual(工房.selCalls, ['e3', null]);
  assert.deepEqual(posted.at(-1).m, { kind: 'select', cls: null });
  await flush();
});

test('U10-1 親: 窓に送る html は、描く部品の canvas の出力そのもの・書き出しの body の中と文字の並びの差 0(見本 3 つ)', async () => {
  for (const site of samples()) {
    const { c, posted } = fakeCanvas(site);
    c.handle(ev(c.readyMsg()));
    const page = posted.find((p) => p.m.kind === 'page').m;
    const exp = renderPage(site, 'p1', { mode: 'export' }).html;
    const body = exp.slice(exp.indexOf('<body>') + 6, exp.indexOf('</body>'));
    assert.equal(page.html, renderPage(site, 'p1', { mode: 'canvas' }).html);
    assert.equal(textOf(page.html), textOf(body));
    assert.ok(!/<(style|script|meta|base|form|iframe|object)\b|\son\w+=|\sstyle=/i.test(page.html), '描く部品は、消される物を作らない');
    assert.equal(page.css.includes('url('), false);
    await flush();
  }
});

test('U10-7 親: 絵は親が取って手紙(Blob)で渡す・窓には絵の道を渡さない・失敗は null で知らせる', async () => {
  const site = samples()[1];
  const { posted } = fakeCanvas(site);
  const fetched = [];
  const png = new Blob([new Uint8Array([1, 2, 3])], { type: 'image/png' });
  const mkFrame = () => { const fns = []; let src = null; return { f: { contentWindow: WIN, addEventListener: (t, fn) => { if (t === 'load') fns.push(fn); }, removeEventListener() {}, set src(v) { src = v; } }, load: () => fns.forEach((fn) => fn()), code: () => String(src).split('#')[1] }; };
  const fr1 = mkFrame();
  const out = [];
  WIN.postMessage = (m, o) => out.push({ m, o });
  const c = createCanvas({
    工房: fake工房(site), frame: fr1.f, win: { addEventListener() {}, removeEventListener() {} },
    ui: { size() {}, layout() {}, note() {} }, setTimer: () => 0,
    imageBlob: async (id, key) => { fetched.push(`/site-img/${id}/${key}`); return { ok: true, status: 200, body: png }; },
  });
  c.窓を入れる(); fr1.load();
  c.handle(ev({ kind: 'ready', code: fr1.code() }));
  await flush(); await flush();
  assert.deepEqual(fetched, ['/site-img/s7k2m9q4x1ab/a1.webp']);
  const img = out.find((p) => p.m.kind === 'img').m;
  assert.deepEqual([img.id, img.key, img.blob === png], ['a1', 'a1.webp', true]);
  const page = out.find((p) => p.m.kind === 'page').m;
  assert.ok(!page.html.includes('src='), '窓に渡す html に、絵の道(src)は無い');
  assert.deepEqual(page.assets, { a1: 'a1.webp' });
  // 失敗(404)
  const out2 = [];
  WIN.postMessage = (m) => out2.push(m);
  const fr2 = mkFrame();
  const c2 = createCanvas({
    工房: fake工房(site), frame: fr2.f, win: { addEventListener() {}, removeEventListener() {} },
    ui: { size() {}, layout() {}, note() {} }, setTimer: () => 0, imageBlob: async () => ({ ok: false, status: 404, body: null }),
  });
  c2.窓を入れる(); fr2.load();
  c2.handle(ev({ kind: 'ready', code: fr2.code() }));
  await flush(); await flush();
  assert.equal(out2.find((m) => m.kind === 'img').blob, null);
  assert.equal(c2.状態().絵の失敗, 1);
  assert.equal(posted.length >= 0, true);
});

test('U10-3 親: 形が変わったら描き直す・ページが無い/形が壊れた時はやさしい文を出す・何も無いページは知らせる', async () => {
  const site = samples()[2];
  const { c, 工房, posted, notes } = fakeCanvas(site);
  c.handle(ev(c.readyMsg()));
  const n0 = posted.filter((p) => p.m.kind === 'page').length;
  工房.emit({ 種類: '形', 変更: 'apply' }); 工房.emit({ 種類: '形', 変更: 'apply' });
  await flush();
  assert.equal(posted.filter((p) => p.m.kind === 'page').length, n0 + 1, '続けて 2 回変わっても 1 回にまとめる');
  assert.ok(posted.filter((p) => p.m.kind === 'page').at(-1).m.rev > posted.find((p) => p.m.kind === 'page').m.rev);
  // 壊れた形
  const bad = fakeCanvas({ ...clone(site), ページ: 5 });
  bad.c.handle(ev(bad.c.readyMsg()));
  assert.equal(bad.notes.at(-1), NOTES.cannotRender);
  assert.equal(bad.posted.filter((p) => p.m.kind === 'page').length, 0);
  // 空のページ
  const empty = clone(site); empty.ページ[0].中身.子 = [];
  const e = fakeCanvas(empty);
  e.c.handle(ev(e.c.readyMsg()));
  assert.equal(e.notes.at(-1), NOTES.empty);
  assert.ok(notes.length >= 0);
  // 第 4 版の親は空の知らせを止める(空のページの黄色い帯を出さない)。止めても、窓へはページを送る
  const e2 = fakeCanvas(empty, { 空の知らせ: false });
  e2.c.handle(ev(e2.c.readyMsg()));
  assert.notEqual(e2.notes.at(-1), NOTES.empty, '空の知らせ=false では黄色い帯の文を出さない');
  assert.equal(e2.posted.filter((p) => p.m.kind === 'page').length, 1);
});

test('印と id の行き来(render.mjs の決まりと同じ)', () => {
  assert.equal(classOf('e12'), 'e12'); assert.equal(classOf('abc'), 'e-abc'); assert.equal(classOf('X9'), 'e-X9');
  assert.equal(idFromClass('e12'), 'e12'); assert.equal(idFromClass('e-abc'), 'abc');
  assert.equal(idFromClass('box'), null); assert.equal(idFromClass('e-'), null); assert.equal(idFromClass('e-a b'), null);
  const html = renderPage(samples()[0], 'p1', { mode: 'canvas' }).html;
  for (const id of ['e1', 'e2', 'e3', 'e4', 'e5']) assert.ok(html.includes(`class="${classOf(id)} `), id);
});

// ---------- 窓の側(canvas-agent.js)を、偽の環境の中で動かす ----------
const ORIGIN = 'http://127.0.0.1:8830';
const AGENT_HASH = `#${'ab12'.repeat(8)}`; // 親が窓の道に付ける合言葉(窓の JS は必ず合言葉つきで開かれる)
function loadAgent({ parentIsSelf = false, hash = AGENT_HASH, parser, srcText } = {}) {
  const src = (srcText || read('public', 'canvas-agent.js')).split('"__PARENT_ORIGIN__"').join(JSON.stringify(ORIGIN)); // サーバーと同じ置きかえ
  const posted = [];
  const listeners = {};
  const docListeners = {};
  const counts = { parse: 0, replaceSync: 0, createObjectURL: 0, replaceChildren: 0 };
  const el = () => ({
    style: {}, classList: [], hidden: false, className: '',
    appendChild() {}, replaceChildren(...n) { counts.replaceChildren++; counts.nodes = n; }, querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ width: 0, height: 0, left: 0, top: 0 }),
  });
  const P = { postMessage: (m, o, t) => posted.push([m, o, t]) };
  const channels = []; // 窓が作った管(偽の MessageChannel)
  const metas = []; // 窓の中の http-equiv の meta(偽)。試験が足す
  const observers = [];
  const win = { parent: P, addEventListener: (t, f) => { listeners[t] = f; }, stop() { counts.stop++; } };
  if (parentIsSelf) win.parent = win;
  if (hash !== null) win.location = { hash }; // null=窓の道に何も付かない(location が無い)
  counts.stop = 0;
  const ctx = {
    window: win,
    document: { getElementById: () => el(), createElement: () => el(), adoptedStyleSheets: [], body: el(), addEventListener: (t, f) => { docListeners[t] = f; },
      querySelectorAll: (q) => (q === 'meta[http-equiv]' ? metas.slice() : []) },
    MutationObserver: class { constructor(f) { this.f = f; } observe(target, opt) { observers.push({ f: this.f, target, opt }); } },
    CSSStyleSheet: class { replaceSync() { counts.replaceSync++; } },
    DOMParser: class { parseFromString(h) { counts.parse++; return parser ? parser(h) : { head: { children: [] }, body: { childNodes: [], removeChild() {} } }; } },
    ResizeObserver: class { observe() {} disconnect() {} },
    URL: { createObjectURL: () => { counts.createObjectURL++; return 'blob:x'; }, revokeObjectURL() {} },
    Blob: class { constructor(parts, o) { this.size = 3; this.type = (o && o.type) || ''; } },
    MessageChannel: class { constructor() { const port1 = { onmessage: null, postMessage(m) { posted.push([m, PORT_MARK]); } }; this.port1 = port1; this.port2 = { name: '親へ渡す片方' }; channels.push(this); } },
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: 'canvas-agent.js' });
  const mk = (obj) => vm.runInContext(`(${JSON.stringify(obj)})`, ctx); // 窓の中の Object で作る(形の確かめが同じ世界で動くように)
  // 親からの手紙は、管の port1 にだけ来る(window の message は聞かない)
  const fire = (data) => { const ch = channels[0]; if (!ch || typeof ch.port1.onmessage !== 'function') return; ch.port1.onmessage({ data }); };
  const addMeta = () => { const m = { parentNode: { removeChild: (x) => { metas.splice(metas.indexOf(x), 1); x.parentNode = null; } } }; metas.push(m); return m; };
  return { posted, listeners, docListeners, counts, P, mk, fire, ctx, ORIGIN, metas, observers, addMeta, channels };
}
const PAGE = { kind: 'page', rev: 1, html: '<div class="site"></div>', css: 'body{margin:0}', assets: {} };

test('U10-8 窓: 起動すると親の出どころへ ready を送る(星印でない)・単独で開かれた時は何もしない', () => {
  const a = loadAgent();
  assert.deepEqual(a.posted.map(([m, o]) => [m.kind, o]), [['ready', ORIGIN]]);
  const b = loadAgent({ parentIsSelf: true });
  assert.equal(b.posted.length, 0);
  assert.equal(b.listeners.message, undefined);
});

test('U10-8 窓: 親の出どころ・親そのものの手紙だけ受ける(良い手紙は動く)', () => {
  const a = loadAgent();
  a.fire(a.mk(PAGE));
  assert.equal(a.counts.parse, 1);
  assert.equal(a.counts.replaceSync, 2, '編集の層の CSS(起動時)と、ページの CSS');
  assert.equal(a.counts.replaceChildren, 1);
});

test('U10-8 窓: 悪い手紙 10 種類以上を捨てる(読まない・描かない・返さない)', () => {
  const a = loadAgent();
  const sent0 = a.posted.length;
  const blobBad = (o) => vm.runInContext(`({kind:'img',id:'a1',key:'a1.png',blob:${o}})`, a.ctx);
  const tries = [
    ['window の message(親・窓どうし・どこから来ても)は聞かない=聞き口が無い', () => assert.equal(a.listeners.message, undefined)],
    ['知らない種類', () => a.fire(a.mk({ ...PAGE, kind: 'eval' }))],
    ['形が文字', () => a.fire('page')],
    ['形が配列', () => a.fire(a.mk([PAGE]))],
    ['page: html が数', () => a.fire(a.mk({ ...PAGE, html: 5 }))],
    ['page: rev が負', () => a.fire(a.mk({ ...PAGE, rev: -1 }))],
    ['page: 余計な項目', () => a.fire(a.mk({ ...PAGE, 命令: 'x' }))],
    ['page: html が大きすぎる', () => a.fire(a.mk({ ...PAGE, html: 'a'.repeat(3000001) }))],
    ['page: assets の印が悪い', () => a.fire(a.mk({ ...PAGE, assets: { '<x>': 'a.png' } }))],
    ['page: assets の値が悪い', () => a.fire(a.mk({ ...PAGE, assets: { a1: '../../x' } }))],
    ['select: 印が悪い', () => a.fire(a.mk({ kind: 'select', cls: 'a b' }))],
    ['img: 古い手紙(assets に無い)', () => a.fire(blobBad('null'))],
  ];
  assert.ok(tries.length >= 10);
  for (const [, f] of tries) f();
  assert.equal(a.counts.parse, 0, '読まれない');
  assert.equal(a.counts.replaceSync, 1, '起動時の編集の層の分だけ');
  assert.equal(a.counts.replaceChildren, 0);
  assert.equal(a.counts.createObjectURL, 0);
  assert.equal(a.posted.length, sent0, '何も返さない');
});

test('U10-7 窓: 絵の手紙は、page で使うと言われた物だけ・形の合う Blob だけ blob: にする', () => {
  const a = loadAgent();
  a.fire(a.mk({ ...PAGE, assets: { a1: 'a1.png' } }));
  const blob = (type, size) => { const b = vm.runInContext(`new Blob([1],{type:${JSON.stringify(type)}})`, a.ctx); b.size = size; return b; };
  const img = (id, key, b) => { const m = vm.runInContext(`({kind:'img',id:${JSON.stringify(id)},key:${JSON.stringify(key)}})`, a.ctx); m.blob = b; return m; };
  a.fire(img('a1', 'a1.png', blob('text/html', 3)));        // 型が違う
  a.fire(img('a1', 'a1.png', blob('image/png', 11 * 1024 * 1024))); // 大きすぎる
  a.fire(img('a2', 'a2.png', blob('image/png', 3)));        // 使うと言われていない
  a.fire(img('a1', 'zzz.png', blob('image/png', 3)));       // 古い key
  assert.equal(a.counts.createObjectURL, 0);
  a.fire(img('a1', 'a1.png', blob('image/png', 3)));
  assert.equal(a.counts.createObjectURL, 1);
});

test('U10-2 窓: 押すと親に pick を送る(親の出どころ宛て)・移動の頼み(click/auxclick/submit)は止める', () => {
  const a = loadAgent();
  let prevented = 0;
  const e = { target: { nodeType: 1, classList: ['e5', 'btn'], parentNode: null }, preventDefault() { prevented++; }, stopPropagation() {} };
  a.docListeners.click(e);
  assert.deepEqual(JSON.parse(JSON.stringify(a.posted.at(-1))), [{ kind: 'pick', cls: 'e5' }, PORT_MARK]);
  assert.equal(prevented, 1);
  a.docListeners.auxclick(e); a.docListeners.submit(e);
  assert.equal(prevented, 3);
  const none = { target: { nodeType: 1, classList: ['site'], parentNode: null }, preventDefault() {}, stopPropagation() {} };
  a.docListeners.click(none);
  assert.deepEqual(JSON.parse(JSON.stringify(a.posted.at(-1)[0])), { kind: 'pick', cls: null });
  assert.deepEqual(a.posted.map(([, o]) => o), [ORIGIN, PORT_MARK, PORT_MARK], 'ready だけが親の出どころ宛て・あとは管の中');
});

// ---------- 書き方の線(コードの中身) ----------
test('N6 コード: 星印宛ての postMessage は、親にも窓にも 0 か所・親→窓は管の postMessage だけ・窓→親の window.postMessage は ready の 1 か所(親の出どころ宛て)', () => {
  const parent = read('public', 'canvas.js');
  const agent = read('public', 'canvas-agent.js');
  const star = /postMessage\([^)]*['"]\*['"]\s*[,)]/g;
  assert.equal((parent.match(star) || []).length, 0, '親: 星印宛てで送る所が 0');
  assert.equal((agent.match(star) || []).length, 0);
  assert.equal((parent.match(/contentWindow\.postMessage|\bw\.postMessage/g) || []).length, 0, '親: 窓の window へ送る口が無い');
  assert.equal((parent.match(/\.postMessage\(/g) || []).length, 1, '親: 送り口は管の 1 か所');
  assert.ok(/port\.postMessage\(msg\)/.test(parent));
  const pm = [...agent.matchAll(/(\w+)\.postMessage\(([^;]*)\);/g)];
  const toP = pm.filter((m) => m[1] === 'P');
  assert.equal(toP.length, 1, '窓→親の window.postMessage は ready の 1 か所');
  assert.match(toP[0][2], /kind: 'ready'.*\}, PARENT, \[ch\.port2\]\s*\)?$/, 'ready に管の片方を付け、親の出どころ宛て');
  assert.ok(pm.filter((m) => m[1] !== 'P').every((m) => m[1] === 'port'), 'ほかは管(port)だけ');
  assert.ok(!/addEventListener\('message'/.test(agent), '窓は window の message を聞かない');
});

test('N6 親: 管の外の手紙(window の message の ready 以外・管の無い ready・管が 2 つの ready)は、全部捨てる・管の中の ready も捨てる', () => {
  const { c, posted, 工房 } = fakeCanvas(samples()[0]);
  const good = c.readyMsg();
  for (const d of [{ kind: 'pick', cls: 'e3' }, { kind: 'size', h: 900 }, { kind: 'rects', rev: 1, seq: 1, items: [] }, { kind: 'shown', rev: 1, loaded: 0, failed: 0, removed: 0 }, { kind: 'text', cls: 'e3', token: 'a'.repeat(32), 字: 'x' }]) {
    c.handle(ev(d, { ports: [mkPort()] })); // 窓の message で来た(管を付けても ready 以外は受けない)
  }
  assert.equal(c.状態().捨てた理由.filter((r) => r === '管の外の手紙').length, 5);
  c.handle(ev(good, { ports: [] }));
  c.handle(ev(good, { ports: [mkPort(), mkPort()] }));
  c.handle(ev(good, { ports: [{}] }));
  assert.equal(c.状態().捨てた理由.filter((r) => r === '管が無い').length, 3);
  assert.equal(c.状態().準備できた, false);
  assert.equal(posted.length, 0);
  assert.equal(工房.selCalls.length, 0);
  assert.equal(checkFromPort(good).ok, false, '管の中の ready は受けない');
});

test('U10-2 コード: 窓の守りの線(4-6)を、書き方で確かめる', () => {
  const parent = read('public', 'canvas.js');
  const agent = read('public', 'canvas-agent.js');
  const html = read('public', 'canvas.html');
  const idx = read('public', 'v4', 'index.html');
  const css = read('public', 'v4', 'editor.css');
  assert.equal((parent.match(/setAttribute\('sandbox', '([^']*)'\)/) || [])[1], 'allow-scripts');
  assert.ok(!/allow-same-origin|allow-forms|allow-popups|allow-top-navigation/.test(parent));
  assert.ok(!/frame-src|unsafe-inline/.test(parent + agent + html + idx), '親の札を緩める字を書かない');
  assert.ok(!/<style|<script|\sstyle=|\son\w+=/i.test(html), '窓のページに style・script・on* を書かない');
  assert.equal((html.match(/<!--AGENT-->/g) || []).length, 1);
  assert.ok(!/createElement\(\s*['"`]script|currentScript|\bnonce\b|innerHTML|insertAdjacentHTML|document\.write|eval\(|new Function|setAttribute\(\s*['"]style|\.open\(|location\s*=|location\.href/.test(agent), '窓の JS: 禁じた書き方が無い');
  assert.ok(!/<\/script|<!--/i.test(agent), 'サーバーが断る字が無い');
  assert.ok(!/setAttribute\(\s*['"]style|innerHTML|\.cssText/.test(parent), '親も style 属性・innerHTML を使わない');
  assert.ok(!/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|importScripts/.test(agent), '窓の JS は自分で通信しない');
  assert.ok(!/<link|@import|url\(/.test(html));
  assert.equal((agent.match(/"__PARENT_ORIGIN__"/g) || []).length, 1);
  assert.ok(/\}, PARENT, \[ch\.port2\]/.test(agent) && /port\.onmessage = onParentMessage/.test(agent), '窓: 親の出どころ宛ての ready と管だけ');
  assert.ok(/e\.source !== frameWin/.test(parent) && /e\.origin !== 'null'/.test(parent), '親: 送り主と出どころを確かめる');
  assert.ok(/adoptedStyleSheets/.test(agent));
  // 字の大きさ: 窓まわりの字は 14px 以上
  for (const m of css.slice(css.indexOf('/* 真ん中の窓')).matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(m[1]) >= 14);
});

// ---------- サーバーの差しこみ(本物の server.mjs・本物の public/) ----------
function req(port, { method = 'GET', path: p = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const buf = Buffer.concat(chunks); resolve({ status: res.statusCode, headers: res.headers, body: buf.toString('utf8') }); });
    });
    r.on('error', reject);
    if (body !== undefined) r.write(body);
    r.end();
  });
}
let seq = 0;
async function withApp(fn) {
  const outDir = path.join(TMP, `o${++seq}`);
  const app = await start({ port: 0, outDir, backupEveryMs: 0 });
  try { await fn(app, outDir); } finally { await app.stop(); }
}

test('U10-2 サーバー: canvas.html は札つき・nonce つきの窓の JS が入る・親の出どころに置きかわる・毎回 nonce が変わる', async () => {
  await withApp(async (app) => {
    const a = await req(app.port, { path: '/canvas.html' });
    const b = await req(app.port, { path: '/canvas.html' });
    assert.equal(a.status, 200);
    const csp = a.headers['content-security-policy'];
    const nonce = /script-src 'nonce-([^']+)'/.exec(csp)[1];
    assert.ok(a.body.includes(`<script nonce="${nonce}">`));
    assert.notEqual(nonce, /script-src 'nonce-([^']+)'/.exec(b.headers['content-security-policy'])[1]);
    assert.match(csp, /sandbox allow-scripts/);
    assert.match(csp, /frame-ancestors 'self'/);
    assert.ok(!/unsafe-inline/.test(csp));
    assert.equal(a.headers['x-frame-options'], 'SAMEORIGIN');
    assert.match(a.headers['cache-control'], /no-store/);
    assert.ok(a.body.includes(JSON.stringify(`http://127.0.0.1:${app.port}`)));
    assert.ok(!a.body.includes('__PARENT_ORIGIN__') && !a.body.includes('<!--AGENT-->'));
    assert.equal((await req(app.port, { path: '/canvas-agent.js' })).status, 404);
    // 親の側のファイルと、道具の画面の札(frame-src などを足していない)
    const js = await req(app.port, { path: '/canvas.js' });
    assert.equal(js.status, 200);
    const top = await req(app.port, { path: '/' });
    assert.ok(!/frame-src/.test(top.headers['content-security-policy']));
    assert.match(top.headers['content-security-policy'], /frame-ancestors 'none'/);
  });
});

test('U10-5 窓の中(出どころ null・別のサイト扱い)からの保存の POST は 403・ファイル 0', async () => {
  await withApp(async (app, outDir) => {
    const made = JSON.parse((await req(app.port, { method: 'POST', path: '/api/sites', body: JSON.stringify({ 名前: 'せっけん' }), headers: { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${app.port}`, 'Sec-Fetch-Site': 'same-origin' } })).body).サイト;
    const file = path.join(outDir, 'サイト', made.id, 'site.json');
    const before = fs.readFileSync(file, 'utf8');
    const evil = { 元の番号: made.保存の番号, サイト: { ...made, 名前: 'のっとり' } };
    for (const h of [{ Origin: 'null', 'Sec-Fetch-Site': 'cross-site' }, { Origin: 'null' }, { 'Sec-Fetch-Site': 'cross-site' }, { Origin: 'http://localhost:8830', 'Sec-Fetch-Site': 'cross-site' }]) {
      const r = await req(app.port, { method: 'POST', path: `/api/sites/${made.id}/save`, body: JSON.stringify(evil), headers: { 'Content-Type': 'application/json', ...h } });
      assert.equal(r.status, 403, JSON.stringify(h));
    }
    assert.equal(fs.readFileSync(file, 'utf8'), before, 'site.json は変わらない');
  });
});

// ---------- 区切り 2 の安全点検の直し(指摘 1・2・3・5) ----------
function fakeFrameCanvas(site) {
  const posted = [];
  WIN.postMessage = (m, o) => posted.push({ m, o });
  const loadFns = [];
  let src = null;
  const frame = { contentWindow: WIN, addEventListener: (t, f) => { if (t === 'load') loadFns.push(f); }, removeEventListener() {}, set src(v) { src = v; } };
  const notes = [];
  const 工房 = fake工房(site);
  const c = createCanvas({ 工房, frame, win: { addEventListener() {}, removeEventListener() {} }, ui: { size() {}, layout() {}, note: (t) => notes.push(t) }, imageBlob: async () => ({ ok: false, status: 404, body: null }), setTimer: () => 0 });
  const readyMsg = () => ({ kind: 'ready', code: String(src).split('#')[1] });
  c.窓を入れる(); loadFns.forEach((f) => f()); // 窓の道を(合言葉つきで)入れて、load まで済ませる
  c.readyMsg = readyMsg;
  return { c, 工房, posted, notes, load: () => loadFns.forEach((f) => f()), readyMsg };
}

test('指摘 1: 窓が入れかわった(load)あとは、新しい ready が来るまで、親は手紙を 1 通も送らない', async () => {
  const site = samples()[0];
  const { c, 工房, posted, load, readyMsg } = fakeFrameCanvas(site);
  c.handle(ev(c.readyMsg())); // 窓の道を入れていない(合言葉なし)形
  assert.ok(posted.some((p) => p.m.kind === 'page'));
  load(); // 窓が別のページへ移った(親は窓の道を入れ直す)
  load(); // 入れ直した窓の読み込み
  assert.equal(c.状態().準備できた, false);
  const n = posted.length;
  工房.emit({ 種類: '形', 変更: 'apply' }); await flush();
  工房.選ぶ('e3'); // 選びの変わり
  工房.emit({ 種類: 'ページ' }); await flush();
  c.renderNow(); // 直に呼んでも送らない
  assert.equal(posted.length, n, '入れかわったあとの手紙は 0 通');
  // 新しい窓が(合言葉つきの)ready を送れば、また動く(ふつうの描き直し・選び)
  c.handle(ev(readyMsg()));
  assert.ok(posted.length > n && posted.slice(n).some((p) => p.m.kind === 'page'));
  const m = posted.length;
  工房.選ぶ('e5');
  assert.equal(posted.length, m + 1);
  assert.deepEqual(posted.at(-1).m, { kind: 'select', cls: 'e5' });
});

test('指摘 1: 窓の JS は、ページが読み終わってから ready を送る(親の load の後に届く)', () => {
  const src = read('public', 'canvas-agent.js');
  assert.match(src, /document\.readyState === 'loading'\) window\.addEventListener\('load'/);
  const a = loadAgent();
  assert.equal(a.posted.length, 1, 'readyState が無い偽の環境では、すぐ送る');
});

test('指摘 3: 捨てた理由・出るまで は 20 件まで・エラーの文は 200 字まで', async () => {
  const site = samples()[0];
  const { c, 工房, posted } = fakeFrameCanvas(site);
  c.handle(ev(c.readyMsg()));
  for (let i = 0; i < 40; i++) c.handle(ev({ kind: 'pick', cls: 'e-nothere' })); // 形は良いが、ページにない物
  for (let i = 0; i < 40; i++) c.handle(ev({ kind: 'save' }));
  assert.equal(c.状態().捨てた理由.length, 20);
  assert.equal(c.状態().捨てた手紙, 80, '数えるのは上限なし(記録だけ 20)');
  for (let i = 0; i < 30; i++) {
    工房.emit({ 種類: '形', 変更: 'apply' }); await flush();
    const rev = posted.filter((p) => p.m.kind === 'page').at(-1).m.rev;
    c.handle(ev({ kind: 'shown', rev, loaded: 0, failed: 0, removed: 0 }));
  }
  assert.equal(c.状態().出るまで.length, 20);
  // エラーの文
  const bad = fakeFrameCanvas(clone(site));
  bad.工房.今のページ = () => { throw new Error('あ'.repeat(5000)); }; // 描く所の中で、長い文の失敗を起こす
  bad.c.handle(ev(bad.c.readyMsg()));
  assert.equal(bad.c.状態().描けなかった.length, 200);
});

test('指摘 2: 窓の中の a は href を持たない(通った値は data-href へ)・リンクの見た目は窓の CSS で足す', () => {
  const src = read('public', 'canvas-agent.js');
  assert.ok(!/ATTRS\s*=\s*\{[^}]*\bhref\b/.test(src), '許す属性の一覧に href を入れない');
  assert.match(src, /setAttribute\('data-href'/);
  assert.match(src, /a\[data-href\]\)\{[^']*cursor:pointer/);
  assert.ok(src.includes('javascript:|[\\\\]/i.test(css)'), 'CSS の逃がし字(バックスラッシュ)も消す');
});

test('U10-6b 窓: http-equiv の meta(meta refresh)を見張り、見つけたら外して window.stop で移りを取り消す', () => {
  const a = loadAgent();
  assert.equal(a.counts.stop, 0, 'ふだん(meta が無い時)は止めない');
  assert.equal(a.observers.length, 1, '見張りは 1 つ');
  const o = a.observers[0];
  assert.equal(o.target, a.ctx.document, '文書全体を見張る');
  assert.equal(o.opt.childList, true); assert.equal(o.opt.subtree, true); assert.equal(o.opt.attributes, true);
  assert.deepEqual([...o.opt.attributeFilter].sort(), ['content', 'http-equiv']);
  a.addMeta(); a.addMeta();
  o.f([]);
  assert.equal(a.metas.length, 0, '外した');
  assert.equal(a.counts.stop, 1, '予約された移りを取り消した');
  o.f([]);
  assert.equal(a.counts.stop, 1, 'meta が無ければ止めない');
});

// =====================================================================================================
// 第 4 版 単位 W3(設計書 2-6・2-7 の 2〜5・7-3 の W3-1〜W3-6): 測る手紙・字の手紙・入れ直し・動きを止める
// =====================================================================================================
const TOK = 'a'.repeat(32);
const RECT_OK = { kind: 'rects', rev: 1, seq: 1, items: [['e1', 0, 0, 1280, 600], ['e-abc', 10.5, 20, 100, 30]] };
const itemsOf = (n) => Array.from({ length: n }, (_, i) => ['e' + (i + 1), 0, 0, 10, 10]);

// 悪い測る手紙(W3-3: 10 種以上)
const BAD_RECTS = [
  ['items が 311 個', { ...RECT_OK, items: itemsOf(311) }],
  ['items が配列でない(物)', { ...RECT_OK, items: { 0: ['e1', 0, 0, 1, 1] } }],
  ['items が文字', { ...RECT_OK, items: 'e1' }],
  ['1 つが数 4 個(足りない)', { ...RECT_OK, items: [['e1', 0, 0, 10]] }],
  ['1 つが 6 個(余る)', { ...RECT_OK, items: [['e1', 0, 0, 10, 10, 10]] }],
  ['クラス名が e と数字の形でない', { ...RECT_OK, items: [['box', 0, 0, 10, 10]] }],
  ['クラス名が字でない', { ...RECT_OK, items: [[5, 0, 0, 10, 10]] }],
  ['クラス名に記号(スクリプトの字)', { ...RECT_OK, items: [['"><script>', 0, 0, 10, 10]] }],
  ['数が NaN', { ...RECT_OK, items: [['e1', NaN, 0, 10, 10]] }],
  ['数が Infinity', { ...RECT_OK, items: [['e1', 0, 0, Infinity, 10]] }],
  ['数が 100001(範囲の外)', { ...RECT_OK, items: [['e1', 0, 100001, 10, 10]] }],
  ['数が -100001(範囲の外)', { ...RECT_OK, items: [['e1', -100001, 0, 10, 10]] }],
  ['数が文字', { ...RECT_OK, items: [['e1', '0', 0, 10, 10]] }],
  ['余計な項目', { ...RECT_OK, 命令: 'x' }],
  ['seq が無い', { kind: 'rects', rev: 1, items: [] }],
  ['seq が小数', { ...RECT_OK, seq: 1.5 }],
  ['seq が負', { ...RECT_OK, seq: -1 }],
  ['rev が負', { ...RECT_OK, rev: -1 }],
];

test('W3-3 親: 形の違う測る手紙 18 種を全部捨てる(10 種以上)・よい手紙は受ける(310 個まで・小数・0・負の位置)', () => {
  assert.ok(BAD_RECTS.length >= 10);
  for (const [name, d] of BAD_RECTS) assert.equal(checkFromPort(d).ok, false, name);
  for (const d of [RECT_OK, { ...RECT_OK, items: itemsOf(310) }, { ...RECT_OK, items: [] }, { ...RECT_OK, items: [['e1', -20.25, 0, 0, 0]] }, { ...RECT_OK, items: [['e1', -100000, 100000, 100000, 100000]] }]) {
    assert.equal(checkFromPort(d).ok, true, JSON.stringify(d).slice(0, 80));
  }
  // 送り手と出どころは、今までどおり見る
  assert.equal(checkFromFrame(ev(RECT_OK, { source: { name: 'よその窓' } }), WIN).ok, false);
  assert.equal(checkFromFrame(ev(RECT_OK, { origin: 'http://127.0.0.1:8830' }), WIN).ok, false);
});

// 第 4 版の親の動き(偽の工房・偽の窓・偽の iframe)
function fakeV4(site, extra = {}) {
  const posted = [];
  WIN.postMessage = (m, o) => posted.push({ m, o });
  const loadFns = [];
  const srcs = [];
  const frame = { contentWindow: WIN, addEventListener: (t, f) => { if (t === 'load') loadFns.push(f); }, removeEventListener() {}, set src(v) { srcs.push(v); } };
  const notes = []; const stops = []; const texts = []; const timers = []; const hides = [];
  let n = 0;
  const random = (k) => { n += 1; return Uint8Array.from({ length: k }, (_, i) => (n * 37 + i * 11) & 255); };
  const 工房 = fake工房(site);
  const c = createCanvas({
    工房, frame, win: { addEventListener() {}, removeEventListener() {} },
    ui: { size() {}, layout() {}, note: (t) => notes.push(t), stop: (on) => stops.push(on), hide: (on) => hides.push(on) },
    imageBlob: async () => ({ ok: false, status: 404, body: null }), setTimer: (f, ms) => { timers.push({ f, ms }); return 0; },
    onText: (id, t) => texts.push([id, t]), random, ...extra,
  });
  const loaded = () => loadFns.forEach((f) => f()); // iframe の load
  const sent = (kind) => posted.filter((p) => p.m.kind === kind).map((p) => p.m);
  // 親が窓の道を入れ → load → ready → page までを済ませた形
  const nonceOf = () => String(srcs.at(-1)).split('#')[1]; // いちばん新しく開いた窓の道の合言葉
  const readyMsg = () => ({ kind: 'ready', code: nonceOf() });
  const ready = () => c.handle(ev(readyMsg())); // 合言葉の合う ready
  const up = () => { c.窓を入れる(); loaded(); ready(); };
  return { c, 工房, posted, notes, stops, texts, srcs, timers, loaded, sent, up, ready, readyMsg, nonceOf, hides };
}
const revOf = (x) => x.sent('page').at(-1).rev;

test('W3-1 親: 測る手紙は、送ったページの rev と同じ rev の、いちばん新しい seq だけ使う・rev が違う間はドラッグを始めない', async () => {
  const x = fakeV4(samples()[0]);
  assert.equal(x.c.ドラッグできる(), false, 'ready の前');
  x.up();
  const r1 = revOf(x);
  assert.equal(x.c.ドラッグできる(), false, 'ページを送った後、同じ rev の測りが来るまで');
  x.c.handle(ev({ kind: 'rects', rev: r1, seq: 3, items: [['e1', 0, 0, 100, 50]] }));
  assert.equal(x.c.ドラッグできる(), true);
  assert.equal(x.c.測り().seq, 3);
  x.c.handle(ev({ kind: 'rects', rev: r1, seq: 2, items: [['e1', 9, 9, 9, 9]] })); // 古い seq
  x.c.handle(ev({ kind: 'rects', rev: r1, seq: 3, items: [['e1', 9, 9, 9, 9]] })); // 同じ seq
  x.c.handle(ev({ kind: 'rects', rev: r1 - 1, seq: 9, items: [['e1', 9, 9, 9, 9]] })); // 古いページの測り
  x.c.handle(ev({ kind: 'rects', rev: r1 + 1, seq: 9, items: [['e1', 9, 9, 9, 9]] })); // まだ送っていないページ
  assert.deepEqual(x.c.測り().items, [['e1', 0, 0, 100, 50]]);
  assert.equal(x.c.状態().測りの数, 1);
  x.c.handle(ev({ kind: 'rects', rev: r1, seq: 4, items: [['e1', 1, 2, 3, 4]] }));
  assert.equal(x.c.測り().seq, 4, 'いちばん新しい seq を使う');
  // 描き直す(rev が上がる)と、新しい rev の測りが来るまで、古い数もドラッグも使わない
  x.工房.emit({ 種類: '形', 変更: 'apply' });
  await flush();
  assert.ok(revOf(x) > r1);
  assert.equal(x.c.測り(), null);
  assert.equal(x.c.ドラッグできる(), false);
  x.c.handle(ev({ kind: 'rects', rev: r1, seq: 5, items: [['e1', 0, 0, 1, 1]] }));
  assert.equal(x.c.測り(), null, '古い rev の手紙は、seq が大きくても使わない');
  x.c.handle(ev({ kind: 'rects', rev: revOf(x), seq: 6, items: [['e1', 0, 0, 1, 1]] }));
  assert.equal(x.c.ドラッグできる(), true);
});

test('W3-1 親: 測る手紙は、窓が準備できていない間は受けない(入れかわった窓の古い手紙)', () => {
  const x = fakeV4(samples()[0]);
  x.up();
  const r = revOf(x);
  x.c.handle(ev({ kind: 'rects', rev: r, seq: 1, items: [] }));
  assert.equal(x.c.状態().測りの数, 1);
  x.loaded(); // 窓が自分で移った(準備できていない)
  x.c.handle(ev({ kind: 'rects', rev: r, seq: 2, items: [] }));
  assert.equal(x.c.状態().測りの数, 1);
  assert.ok(x.c.状態().捨てた理由.includes('古い管'), '入れかわった窓の古い管の手紙は捨てる');
  assert.equal(x.c.測り(), null);
});

test('W3-1 親: 「試しに動かす」を送ってから、しばらくはドラッグを始めない', () => {
  let t = 1000;
  const x = fakeV4(samples()[0], { now: () => t });
  x.up();
  x.c.handle(ev({ kind: 'rects', rev: revOf(x), seq: 1, items: [] }));
  assert.equal(x.c.ドラッグできる(), true);
  assert.equal(x.c.試す('e2'), true);
  assert.equal(x.c.試し中(), true);
  assert.equal(x.c.ドラッグできる(), false);
  t += 3000;
  assert.equal(x.c.試し中(), false);
  assert.equal(x.c.ドラッグできる(), true);
});

// ---------- W3-4 字の手紙 ----------
// 準備できた窓に、e3 の edit を送った形
function editing(extra) {
  const x = fakeV4(samples()[0], extra);
  x.up();
  assert.equal(x.c.編集を始める('e3'), true);
  const edit = x.sent('edit').at(-1);
  return { x, edit };
}
test('W3-4 親: edit は {kind, cls, token}・token は毎回ちがう乱数(32 字の 16 進)・ページにない物・準備前は送らない', () => {
  const { x, edit } = editing();
  assert.deepEqual(Object.keys(edit).sort(), ['cls', 'kind', 'token']);
  assert.equal(edit.cls, 'e3');
  assert.match(edit.token, /^[0-9a-f]{32}$/);
  x.c.編集を始める('e5');
  assert.notEqual(x.sent('edit').at(-1).token, edit.token);
  const n = x.posted.length;
  assert.equal(x.c.編集を始める('nothere'), false);
  assert.equal(x.c.編集を始める('e3; x'), false);
  const y = fakeV4(samples()[0]);
  assert.equal(y.c.編集を始める('e3'), false, '準備できていない窓には送らない');
  assert.equal(y.posted.length, 0);
  assert.equal(x.posted.length, n);
  // 乱数の作り方
  assert.match(makeToken(), /^[0-9a-f]{32}$/);
  assert.notEqual(makeToken(), makeToken());
  const code = read('public', 'canvas.js');
  assert.ok(/getRandomValues/.test(code) && !/Math\.random/.test(code), 'token は crypto.getRandomValues。Math.random は使わない');
});

const textMsg = (edit, over = {}) => ({ kind: 'text', cls: edit.cls, token: edit.token, 字: '新しい字', ...over });

test('W3-4 親: 直前の edit と cls・token が同じ text を、1 回だけ受ける(2 回目は捨てる)', () => {
  const { x, edit } = editing();
  x.c.handle(ev(textMsg(edit)));
  assert.deepEqual(x.texts, [['e3', '新しい字']]);
  assert.equal(x.c.状態().字を受けた, 1);
  const rejected = x.c.状態().捨てた手紙;
  x.c.handle(ev(textMsg(edit)));
  x.c.handle(ev(textMsg(edit, { 字: '別の字' })));
  assert.equal(x.texts.length, 1, '2 回目は受けない');
  assert.equal(x.c.状態().捨てた手紙, rejected + 2);
  assert.ok(x.c.状態().捨てた理由.includes('token は使い済み'));
});

const BAD_TEXT = [
  ['token 違い', (x, edit) => ev(textMsg(edit, { token: 'b'.repeat(32) }))],
  ['cls 違い(ほかの物)', (x, edit) => ev(textMsg(edit, { cls: 'e5' }))],
  ['送り手違い', (x, edit) => ev(textMsg(edit), { source: { name: 'よその窓' } })],
  ['出どころ違い', (x, edit) => ev(textMsg(edit), { origin: 'http://127.0.0.1:8830' })],
  ['2001 字', (x, edit) => ev(textMsg(edit, { 字: 'あ'.repeat(2001) }))],
  ['字が文字でない', (x, edit) => ev(textMsg(edit, { 字: 5 }))],
  ['token の形が違う(短い)', (x, edit) => ev(textMsg(edit, { token: 'a' }))],
  ['余計な項目', (x, edit) => ev({ ...textMsg(edit), 命令: 'x' })],
  ['項目が足りない(字が無い)', (x, edit) => ev({ kind: 'text', cls: edit.cls, token: edit.token })],
];
test(`W3-4 親: 悪い text ${BAD_TEXT.length} 種(token 違い・cls 違い・送り手違い・2001 字 ほか)を全部捨てる・そのあとのよい 1 通は受ける`, () => {
  for (const [name, mk] of BAD_TEXT) {
    const { x, edit } = editing();
    const n0 = x.c.状態().捨てた手紙;
    x.c.handle(mk(x, edit));
    assert.equal(x.texts.length, 0, name);
    assert.equal(x.c.状態().字を受けた, 0, name);
    assert.ok(x.c.状態().捨てた手紙 > n0, name);
    x.c.handle(ev(textMsg(edit)));
    assert.deepEqual(x.texts, [['e3', '新しい字']], `${name}: 悪い手紙のあとでも、よい 1 通は受ける(token を使い切っていない)`);
  }
  const { x, edit } = editing();
  x.c.handle(ev(textMsg(edit, { 字: 'あ'.repeat(2000) })));
  assert.equal(x.texts.length, 1, '2000 字は受ける');
});

test('W3-4 親: 2 通目の edit を送ると、前の token の text は捨てる(有効なのは直前の 1 通だけ)', () => {
  const { x, edit } = editing();
  x.c.編集を始める('e5');
  const second = x.sent('edit').at(-1);
  x.c.handle(ev(textMsg(edit)));
  assert.equal(x.texts.length, 0);
  x.c.handle(ev(textMsg(second)));
  assert.deepEqual(x.texts, [['e5', '新しい字']]);
});

test('W3-4 親: 取り消した edit・edit を送る前の text・ページから消えた物の text は捨てる', () => {
  const { x, edit } = editing();
  x.c.編集を取り消す();
  x.c.handle(ev(textMsg(edit)));
  assert.equal(x.texts.length, 0);
  const y = fakeV4(samples()[0]); y.up();
  y.c.handle(ev(textMsg({ cls: 'e3', token: TOK })));
  assert.equal(y.texts.length, 0, 'edit を送っていない');
  // 形が変わって e3 が無くなった
  const z = editing();
  z.x.工房.状態を読む().ページ[0].中身.子 = [];
  z.x.c.handle(ev(textMsg(z.edit)));
  assert.equal(z.x.texts.length, 0);
});

test('W3-4 親: 入れ直し(窓が移った)の後は、前の token の text を捨てる・新しい窓の ready が来ても生き返らない', () => {
  const { x, edit } = editing();
  x.loaded(); // 窓が自分で移った → 準備できていない・token を捨てる
  x.c.handle(ev(textMsg(edit)));
  assert.equal(x.texts.length, 0, '準備できていない間');
  x.loaded(); // 入れ直した窓の読み込み(自分が入れた分)
  x.ready(); // 入れ直した新しい窓
  x.c.handle(ev(textMsg(edit)));
  assert.equal(x.texts.length, 0, '新しい窓が準備できても、前の token は使えない');
  assert.ok(x.c.状態().捨てた理由.includes('直前の edit が無い'));
});

// ---------- W3-5 窓が数えていない読み込みをしたら、手紙を止めて入れ直す。3 回で止まる ----------
test('W3-5 親: 自分が入れた読み込みは数える(入れ直しにならない)・数えていない読み込みは、手紙 0 通・入れ直し 1 回・token 0', async () => {
  const { x, edit } = editing();
  assert.equal(x.srcs.length, 1);
  assert.match(x.srcs[0], /^\/canvas\.html#[0-9a-f]{32}$/);
  const n = x.posted.length;
  x.loaded(); // 数えていない読み込み(窓が自分で別の所へ移った)
  assert.equal(x.c.状態().準備できた, false, 'すぐ「準備できていない」に戻る');
  assert.equal(x.posted.length, n, '窓の道を入れ直すまでに送った手紙は 0 通');
  assert.deepEqual([x.c.状態().窓の移り, x.c.状態().入れ直し], [1, 1]);
  assert.equal(x.srcs.length, 2, '窓の道を入れ直した(1 回)');
  assert.match(x.srcs[1], /^\/canvas\.html#[0-9a-f]{32}$/);
  assert.notEqual(x.srcs[1], x.srcs[0], '合言葉は読み込みごとに変わる');
  // 準備できていない間は、形が変わっても選びが変わっても、手紙を送らない・edit も送らない
  x.工房.emit({ 種類: '形', 変更: 'apply' }); await flush(); x.工房.選ぶ('e3'); x.c.renderNow();
  assert.equal(x.c.編集を始める('e3'), false);
  assert.equal(x.posted.length, n);
  // 入れ直した窓の load(自分が入れた分)は、数えていた読み込み: 入れ直しにならない
  x.loaded();
  assert.equal(x.c.状態().入れ直し, 1);
  assert.equal(x.srcs.length, 2);
  x.ready();
  assert.ok(x.posted.length > n, '新しい窓が ready を送ってから、また描く');
  x.c.handle(ev(textMsg(edit)));
  assert.equal(x.texts.length, 0, '持っていた token は 0');
});

test(`W3-5 親: 続けて ${MAX_MOVES} 回目で入れ直しをやめ、窓を止める(灰色・「窓を止めました」)・止めたあとは、読み込みが来ても入れ直さず、手紙を受けも送りもしない`, async () => {
  assert.equal(MAX_MOVES, 3);
  const x = fakeV4(samples()[0]);
  x.up();
  for (let i = 1; i <= 2; i++) {
    x.loaded(); // 窓が移る → 入れ直す
    assert.equal(x.c.状態().入れ直し, i);
    x.loaded(); // 入れ直した窓が読めた(自分が入れた分)
    x.ready();
  }
  assert.equal(x.srcs.length, 3, '最初 + 入れ直し 2 回');
  x.loaded(); // 3 回目の移り
  const st = x.c.状態();
  assert.equal(st.窓を止めた, true);
  assert.equal(st.入れ直し, 2, '3 回目は入れ直さない');
  assert.equal(x.srcs.at(-1), 'about:blank', '止めた窓は中身の無い所に置く');
  assert.ok(x.notes.at(-1).includes('窓を止めました'));
  assert.deepEqual(x.stops, [true]);
  x.loaded(); // about:blank の読み込み(自分が入れた分)
  assert.ok(x.notes.at(-1).includes('窓を止めました'), '空の窓の読み込みで、文が「準備しています」に戻らない');
  x.loaded(); // 4 回目: もう入れ直さない
  assert.equal(x.srcs.length, 4);
  assert.ok(x.notes.at(-1).includes('窓を止めました'));
  assert.equal(x.c.状態().入れ直し, 2);
  const n = x.posted.length;
  x.c.handle(ev(x.readyMsg()));
  x.c.handle(ev({ kind: 'pick', cls: 'e3' }));
  x.工房.emit({ 種類: '形', 変更: 'apply' }); await flush(); x.c.renderNow();
  assert.equal(x.posted.length, n, '止めたあとは手紙を送らない');
  assert.equal(x.工房.selCalls.length, 0, '止めたあとは窓の言う事を聞かない');
  assert.equal(x.c.状態().準備できた, false);
  assert.equal(x.c.編集を始める('e3'), false);
});

test('W3-5 親: 入れ直した窓がしばらく(落ち着く時間)移らなければ「続けて」を数え直す・入れ直さない形は無い(W25)', () => {
  const x = fakeV4(samples()[0]);
  x.up();
  x.loaded(); x.loaded(); x.ready(); // 1 回目の入れ直し
  const calm = x.timers.filter((t) => t.ms === 10000);
  assert.equal(calm.length, 1, 'ready が来た時に、落ち着く時間の見張りを置く');
  calm[0].f(); // 10 秒、移らなかった
  x.loaded(); x.loaded(); x.ready(); // 2 回目: 数え直したので、また「1 回目」
  x.loaded();
  assert.equal(x.c.状態().窓を止めた, false, '数え直したので、まだ止めない');
  assert.equal(x.c.状態().入れ直し, 3);
  // 見張りの古い分(数え直す前に置いた物)は、あとの移りを数え直さない
  const y = fakeV4(samples()[0]);
  y.up(); y.loaded(); y.loaded(); y.ready();
  const old = y.timers.find((t) => t.ms === 10000);
  y.loaded(); // 2 回目の移り(見張りが働く前)
  old.f();
  y.loaded(); y.loaded(); y.ready();
  y.loaded(); // 3 回目 → 止まる
  assert.equal(y.c.状態().窓を止めた, true);
  // 入れ直さない形(入れ直す=false)は、W25 で無くした: 古い選びを渡しても、いつも入れ直す
  const z = fakeV4(samples()[0], { 入れ直す: false });
  z.up(); z.loaded();
  assert.equal(z.srcs.length, 2, '入れ直す=false を渡しても、窓が移れば窓の道を入れ直す(最初と入れ直しの 2 回)');
  assert.match(z.srcs.at(-1), /^\/canvas\.html#[0-9a-f]{32}$/, 'いつも合言葉つき');
});

// ---------- 窓の側(canvas-agent.js): 測る手紙・字の手紙・動きを止める ----------
function agentWorld({ nodes = [] } = {}) {
  const execCalls = [];
  const src = read('public', 'canvas-agent.js').split('"__PARENT_ORIGIN__"').join(JSON.stringify(ORIGIN));
  const posted = []; const L = {}; const D = {}; const fontL = {}; const attrs = {};
  const mkEl = (cls, { kids = [], rect = [0, 0, 10, 10], text = '', name = 'p' } = {}) => {
    const o = {
      localName: name, children: kids, childNodes: [], classList: Object.assign([cls], { add() {}, remove() {} }),
      style: {}, innerText: text, contentEditable: 'false', focused: 0, removed: [], restored: 0,
      focus() { o.focused++; }, removeAttribute(a) { o.removed.push(a); }, replaceChildren() { o.restored++; }, cloneNode() { return {}; },
      getBoundingClientRect: () => ({ left: rect[0], top: rect[1], width: rect[2], height: rect[3] }),
      contains: (t) => t === o,
    };
    return o;
  };
  const els = nodes.map((n) => mkEl(n.cls, n));
  const plainEl = () => ({
    style: {}, classList: [], hidden: false, className: '', appendChild() {}, replaceChildren() {}, querySelector: () => null, querySelectorAll: () => [],
    getBoundingClientRect: () => ({ width: 0, height: 0, left: 0, top: 0 }),
  });
  const rootEl = { ...plainEl(), querySelectorAll: (q) => (q === '*' ? els : []), querySelector: (q) => els.find((e) => `.${e.classList[0]}` === q) || null };
  const chans = [];
  const P = { postMessage: (m, o, t) => posted.push([JSON.parse(JSON.stringify(m)), o, t]), focus() { P.focused = (P.focused || 0) + 1; } };
  const win = { parent: P, location: { hash: AGENT_HASH }, addEventListener: (t, f) => { L[t] = f; }, getSelection: () => ({ removeAllRanges() {}, addRange() {} }), stop() {} };
  const ros = [];
  const ctx = {
    window: win,
    document: {
      getElementById: (id) => (id === 'root' ? rootEl : plainEl()), createElement: () => plainEl(), adoptedStyleSheets: [],
      body: plainEl(), addEventListener: (t, f) => { D[t] = f; }, querySelectorAll: () => [], createRange: () => ({ selectNodeContents() {}, collapse() {} }),
      documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, removeAttribute: (k) => { delete attrs[k]; } },
      execCommand: (...a) => { execCalls.push(a); return true; },
      fonts: { addEventListener: (t, f) => { fontL[t] = f; } },
    },
    MutationObserver: class { observe() {} }, CSSStyleSheet: class { replaceSync() {} },
    DOMParser: class { parseFromString() { return { head: { children: [] }, body: { childNodes: [], removeChild() {} } }; } },
    ResizeObserver: class { constructor(f) { ros.push(f); } observe() {} disconnect() {} },
    URL: { createObjectURL: () => 'blob:x', revokeObjectURL() {} }, Blob: class {},
    MessageChannel: class { constructor() { this.port1 = { onmessage: null, postMessage(m) { posted.push([JSON.parse(JSON.stringify(m)), PORT_MARK]); } }; this.port2 = {}; chans.push(this); } },
  };
  vm.createContext(ctx);
  vm.runInContext(src, ctx, { filename: 'canvas-agent.js' });
  const mk = (obj) => vm.runInContext(`(${JSON.stringify(obj)})`, ctx);
  const fire = (data) => { const ch = chans[0]; if (ch && typeof ch.port1.onmessage === 'function') ch.port1.onmessage({ data: mk(data) }); };
  const kinds = (k) => posted.map(([m]) => m).filter((m) => m.kind === k);
  return { posted, L, D, fontL, attrs, els, fire, kinds, P, ctx, ros, execCalls, chans };
}
const PAGE_N = (rev) => ({ kind: 'page', rev, html: '<div></div>', css: '', assets: {} });

test('W3-1 窓: 描いたあとに、全部の物の [クラス名, 左, 上, 幅, 高さ] を rects で送る(seq は送るたびに 1 増える・rev はページの番号・親の出どころ宛て)', () => {
  const w = agentWorld({ nodes: [{ cls: 'e1', rect: [0, 0, 1280, 600] }, { cls: 'e-abc', rect: [10.126, 20, 100, 30] }, { cls: 'site', rect: [0, 0, 9, 9] }] });
  assert.equal(w.kinds('rects').length, 0, 'ページが来る前は送らない');
  w.fire(PAGE_N(7));
  const r1 = w.kinds('rects');
  assert.equal(r1.length, 1);
  assert.deepEqual(r1[0], { kind: 'rects', rev: 7, seq: 1, items: [['e1', 0, 0, 1280, 600], ['e-abc', 10.13, 20, 100, 30]] }, 'e と数字の形でない印(site)は測らない');
  assert.deepEqual([...new Set(w.posted.map(([, o]) => o))].sort(), [ORIGIN, PORT_MARK].sort(), 'ready だけ親の出どころ宛て・あとは管');
  assert.equal(checkFromPort(r1[0]).ok, true, '窓が作る手紙は、親の確かめを通る');
  // 窓の大きさが変わった時・字の形が読めた時・物の大きさが変わった時
  w.L.resize(); assert.equal(w.kinds('rects').length, 2, '窓の大きさが変わった時');
  w.fontL.loadingdone(); assert.equal(w.kinds('rects').length, 3, '字の形が読めた時');
  w.ros[0](); assert.equal(w.kinds('rects').length, 4, '物の大きさが変わった時(ResizeObserver)');
  assert.deepEqual(w.kinds('rects').map((m) => m.seq), [1, 2, 3, 4]);
  assert.ok(w.kinds('rects').every((m) => m.rev === 7));
  w.fire(PAGE_N(8));
  assert.equal(w.kinds('rects').at(-1).rev, 8);
  assert.equal(w.kinds('rects').at(-1).seq, 5, 'seq は rev が変わっても増え続ける');
});

test('W3-1 窓: 物が 310 個を超えても、310 個で切って送る(親が捨てる形にしない)・悪い page は測りも出さない', () => {
  const nodes = Array.from({ length: 400 }, (_, i) => ({ cls: 'e' + (i + 1) }));
  const w = agentWorld({ nodes });
  w.fire(PAGE_N(1));
  assert.equal(w.kinds('rects')[0].items.length, 310);
  assert.equal(checkFromPort(w.kinds('rects')[0]).ok, true);
  const n = agentWorld({ nodes: [{ cls: 'e1' }] });
  n.fire({ ...PAGE_N(-1) });
  assert.equal(n.kinds('rects').length, 0);
});

test('W3-2 窓: 編集の窓は、はじめから動かさない印をつけ、動きを止める CSS を持つ・部品の JS を読み込む道が無い', () => {
  const w = agentWorld();
  assert.equal(w.attrs['data-still'], '1', '起動した時から印がある');
  const src = read('public', 'canvas-agent.js');
  assert.match(src, /html\[data-still\] \*[^']*animation:none!important;transition:none!important/);
  assert.ok(!/createElement\(\s*['"`]script|importScripts|\.src\s*=/.test(src), '窓は JS を足さない');
  assert.ok(!/<script/i.test(read('public', 'canvas.html').replace('<!--AGENT-->', '')), 'canvas.html に script を書かない');
  assert.equal((src.match(/function stillOffFor/g) || []).length, 1, '印を外す口は 1 つ(試しの間だけ)');
  assert.equal([...src.matchAll(/stillOffFor\(/g)].length, 4, '定義 1 つと、試しの 3 か所(始める時・動きの長さが分かった時・CSS の動きが見つかった時)だけが使う');
  assert.ok(!/import\(|\bimport\s|require\(/.test(src), '窓の JS は、ほかの JS を読み込まない');
});

// ---------- W3-4 窓の側: edit を受けて書きかえ可能にし、終わったら text を返す ----------
function editWorld() {
  const w = agentWorld({ nodes: [{ cls: 'e3', text: '朝 8 時から', name: 'p' }, { cls: 'e1', kids: [{ localName: 'p' }], name: 'div' }, { cls: 'e9', name: 'img' }] });
  return { w, e3: w.els[0], box: w.els[1], img: w.els[2] };
}
const key = (w, k, extra = {}) => { let pd = 0; w.D.keydown({ key: k, isComposing: false, keyCode: 0, shiftKey: false, preventDefault() { pd++; }, ...extra }); return pd; };

test('W3-4 窓: edit で 1 つの物だけ書きかえ可能に・Esc と Enter で終わり text を返す(token は親の物)・Shift+Enter は終わらない・変換中は見ない', () => {
  const { w, e3 } = editWorld();
  w.fire(PAGE_N(1));
  w.fire({ kind: 'edit', cls: 'e3', token: TOK });
  assert.equal(e3.contentEditable, 'plaintext-only');
  assert.equal(e3.focused, 1);
  assert.equal(key(w, 'Enter', { shiftKey: true }), 0);
  assert.equal(key(w, 'Escape', { isComposing: true }), 0, '変換の途中は見ない');
  assert.equal(key(w, 'Enter', { keyCode: 229 }), 0, '変換の途中(keyCode 229)は見ない');
  assert.equal(key(w, 'a'), 0);
  assert.equal(w.kinds('text').length, 0);
  e3.innerText = '朝 8 時から 開いています';
  assert.equal(key(w, 'Escape'), 1);
  assert.deepEqual(w.kinds('text'), [{ kind: 'text', cls: 'e3', token: TOK, 字: '朝 8 時から 開いています' }]);
  assert.equal(checkFromPort(w.kinds('text')[0]).ok, true);
  assert.ok(e3.removed.includes('contenteditable'));
  assert.equal(e3.restored, 1, '窓の中は、親が最後に描いた形に戻す');
  assert.equal(w.P.focused, 1, 'キーの的を親へ戻す');
  key(w, 'Escape'); key(w, 'Enter');
  assert.equal(w.kinds('text').length, 1, '終わったあとは、もう送らない(1 回だけ)');
  assert.equal(w.kinds('rects').length, 2, '字を直し終えた時にも測る(描いた時の 1 通 + 終わった時の 1 通)');
});

test('W3-4 窓: Enter(Shift なし)でも終わる・外を押す・直している物からフォーカスが出ると終わる・中を押しても終わらない・2000 字で切る', () => {
  const a = editWorld();
  a.w.fire({ kind: 'edit', cls: 'e3', token: TOK });
  key(a.w, 'Enter');
  assert.equal(a.w.kinds('text').length, 1);
  const b = editWorld();
  b.w.fire({ kind: 'edit', cls: 'e3', token: TOK });
  const click = (target) => b.w.D.click({ target, preventDefault() {}, stopPropagation() {} });
  click(b.e3);
  assert.equal(b.w.kinds('text').length, 0, '直している物の中を押しても続ける');
  assert.equal(b.w.kinds('pick').length, 0);
  click({ nodeType: 1, classList: ['e1'], parentNode: null });
  assert.equal(b.w.kinds('text').length, 1, '外を押したら終わる');
  assert.equal(b.w.kinds('pick').length, 1, '押した物は、いつもどおり pick で知らせる');
  const c = editWorld();
  c.w.fire({ kind: 'edit', cls: 'e3', token: TOK });
  c.w.D.focusout({ target: { other: 1 } });
  assert.equal(c.w.kinds('text').length, 0, 'ほかの物のフォーカス移りでは終わらない');
  c.w.D.focusout({ target: c.e3 });
  assert.equal(c.w.kinds('text').length, 1, '直している物からフォーカスが出たら終わる');
  const d = editWorld();
  d.w.fire({ kind: 'edit', cls: 'e3', token: TOK });
  d.e3.innerText = 'あ'.repeat(2500);
  key(d.w, 'Escape');
  assert.equal(d.w.kinds('text')[0]['字'].length, 2000);
});

test('W3-4 窓: 悪い edit(token の形・cls の形・余計な項目・子のある箱・絵・ない物・送り手違い)は何も書きかえ可能にしない', () => {
  const { w, e3, box, img } = editWorld();
  for (const d of [{ kind: 'edit', cls: 'e3', token: 'short' }, { kind: 'edit', cls: 'e3', token: 'A'.repeat(32) }, { kind: 'edit', cls: 'e3' }, { kind: 'edit', cls: 'a b', token: TOK },
    { kind: 'edit', cls: 'e3', token: TOK, 命令: 1 }, { kind: 'edit', cls: 'e1', token: TOK }, { kind: 'edit', cls: 'e9', token: TOK }, { kind: 'edit', cls: 'e77', token: TOK }]) w.fire(d);
  assert.equal(w.L.message, undefined, '窓の message は聞かない(送り主・出どころの確かめは、管そのもの)');
  assert.deepEqual([e3.contentEditable, box.contentEditable, img.contentEditable], ['false', 'false', 'false']);
  key(w, 'Escape');
  assert.equal(w.kinds('text').length, 0);
});

test('W3-4 窓: 続けて 2 つの edit を受けると、前の物は text を送らずに戻す・描き直し(page)が来たら、送らずに終える', () => {
  const w = agentWorld({ nodes: [{ cls: 'e3', text: 'あ' }, { cls: 'e5', text: 'い' }] });
  w.fire({ kind: 'edit', cls: 'e3', token: TOK });
  w.fire({ kind: 'edit', cls: 'e5', token: 'b'.repeat(32) });
  assert.equal(w.kinds('text').length, 0, '前の物の字は送らない(親は直前の edit しか受けない)');
  assert.equal(w.els[0].restored, 1);
  w.fire(PAGE_N(1));
  key(w, 'Escape');
  assert.equal(w.kinds('text').length, 0, '描き直したあとに、古い物の字は送らない');
});

test('W3-6 コード: 今の select・pick・try の受け口と、送り先・送り主の確かめは残っている(守りを緩めていない)', () => {
  const agent = read('public', 'canvas-agent.js');
  for (const k of ['page', 'img', 'select', 'try', 'edit']) assert.match(agent, new RegExp(`m\\.kind === '${k}'`));
  assert.ok(/port\.onmessage = onParentMessage/.test(agent) && !/addEventListener\('message'/.test(agent), '窓: 手紙は管だけから受ける');
  const parent = read('public', 'canvas.js');
  for (const k of ['ready', 'pick', 'size', 'shown', 'rects', 'text']) assert.ok(parent.includes(`${k}:`), k);
  assert.match(parent, /e\.origin !== 'null'/);
});

// ---------- W3 の安全点検の直し(#1 #2 #3 #4 #6) ----------
const timersOf = (x, ms) => x.timers.filter((t) => t.ms === ms);

test('W3-安全#1 親: 予定外の読み込みのあとの入れ直しの読み込み中に届いた ready は捨てる(合言葉が合っていても)・送った手紙 0 通', () => {
  const x = fakeV4(samples()[0]);
  x.up();
  const oldCode = x.nonceOf();
  const n = x.posted.length;
  x.loaded(); // 予定外の読み込み(窓が移った)→ 親が入れ直す(読み込み中)
  x.c.handle(ev({ kind: 'ready', code: oldCode })); // 前の合言葉つきの ready(入れ直しの読み込み中)
  x.c.handle(ev(x.readyMsg())); // 新しい合言葉でも、読み込みが終わる前は捨てる
  assert.equal(x.c.状態().準備できた, false);
  assert.ok(x.c.状態().捨てた理由.includes('入れ直しの読み込み中'));
  assert.equal(x.posted.length, n, '中身も絵も 1 通も送っていない');
  x.loaded(); // 入れ直した窓の読み込みが終わる
  x.ready();
  assert.equal(x.c.状態().準備できた, true);
  assert.ok(x.posted.length > n);
  // 入れ直さない形(今の画面)は無くした(W25): 合言葉の無い ready は、窓が移ったあとでも聞かない
  const z = fakeV4(samples()[0]);
  z.up(); z.loaded(); z.loaded();
  z.c.handle(ev({ kind: 'ready' }));
  assert.equal(z.c.状態().準備できた, false);
});

test('W3-安全#2 親: 窓の道に使い捨ての合言葉(32 字・毎回ちがう)を付ける・合言葉の無い/違う ready は捨てる・準備できた窓に違う ready が来たら手紙を止める', () => {
  const x = fakeV4(samples()[0]);
  x.c.窓を入れる(); x.loaded();
  const n = x.posted.length;
  x.c.handle(ev({ kind: 'ready' })); // 合言葉なし
  x.c.handle(ev({ kind: 'ready', code: 'b'.repeat(32) })); // 違う
  x.c.handle(ev({ kind: 'ready', code: 'zz' })); // 形が違う
  assert.equal(x.c.状態().準備できた, false);
  assert.equal(x.posted.length, n);
  assert.ok(x.c.状態().捨てた理由.includes('合言葉が違う'));
  x.ready();
  assert.equal(x.c.状態().準備できた, true);
  const m = x.posted.length;
  // 準備できたあとに違う ready: 窓が入れかわった疑い → 手紙を止める(合う ready が来なければ移りとして数える)
  x.c.handle(ev({ kind: 'ready', code: 'c'.repeat(32) }));
  assert.equal(x.c.状態().準備できた, false);
  x.工房.選ぶ('e3'); x.c.renderNow();
  assert.equal(x.posted.length, m, '止めたあとは 0 通');
  assert.equal(x.c.編集を始める('e3'), false);
  // 合言葉は暗号用の乱数・読み込みごとに変わる
  assert.ok(/getRandomValues/.test(read('public', 'canvas.js')));
  const y = fakeV4(samples()[0]);
  y.up(); y.loaded();
  assert.notEqual(y.srcs[0], y.srcs[1]);
});

test('W3-安全#2 親: 合う ready が来ない(5 秒)と移りとして数える・古い見張りは数えない・合う ready が来たら見張りは止まる・3 回で止まる', () => {
  const x = fakeV4(samples()[0]);
  x.c.窓を入れる(); x.loaded(); // load は来たが、合う ready が来ない
  const first = timersOf(x, 5000)[0];
  assert.ok(first, '窓の道を入れた時に見張りを置く');
  x.ready(); // 合う ready → 見張りは止まる
  first.f();
  assert.equal(x.c.状態().窓の移り, 0, '合う ready が来たあとは数えない');
  x.loaded(); // 移り 1(load)→ 入れ直し(新しい見張り)
  x.loaded();
  assert.equal(x.c.状態().窓の移り, 1);
  const stale = timersOf(x, 5000).at(-2);
  const cur = timersOf(x, 5000).at(-1);
  stale.f();
  assert.equal(x.c.状態().窓の移り, 1, '古い見張りは数えない');
  cur.f(); // 合う ready が来ないまま 5 秒
  assert.equal(x.c.状態().窓の移り, 2);
  assert.equal(x.c.状態().入れ直し, 2);
  x.loaded();
  timersOf(x, 5000).at(-1).f(); // もう一度来ない → 3 回目 = 止める
  assert.equal(x.c.状態().窓を止めた, true);
  assert.equal(x.srcs.at(-1), 'about:blank');
  // 自分が入れた読み込みがまだ終わっていない間は、数えず見張りを置き直す
  const y = fakeV4(samples()[0]);
  y.c.窓を入れる();
  const k = timersOf(y, 5000).length;
  timersOf(y, 5000)[0].f();
  assert.equal(y.c.状態().窓の移り, 0);
  assert.equal(timersOf(y, 5000).length, k + 1);
  // 入れ直さない形は無くした(W25): どんな選びを渡しても、見張りを置く
  const z = fakeV4(samples()[0], { 入れ直す: false });
  z.c.窓を入れる();
  assert.equal(timersOf(z, 5000).length, 1);
});

test('W3-安全#2・#3 親: 移った先がすぐもう一度移る・自分から ready を送り続ける形でも、手紙 0 通・3 回で止まる・落ち着く見張りは合う ready だけが置く', () => {
  const x = fakeV4(samples()[0]);
  x.up();
  const n = x.posted.length;
  for (let i = 0; i < 2; i++) {
    x.loaded(); // 移り(予定外)→ 入れ直し
    x.c.handle(ev({ kind: 'ready' })); // 移った先が ready を送る(合言葉なし)
    x.c.handle(ev({ kind: 'ready', code: '0'.repeat(32) }));
    x.loaded(); // 入れ直した窓の読み込み
    x.loaded(); // 入れ直した窓がすぐもう一度移る
    assert.equal(x.c.状態().準備できた, false);
  }
  assert.equal(x.c.状態().窓を止めた, true, '合う ready は 1 度も来ないまま、3 回で止まる');
  assert.equal(x.posted.length, n, '移ってからの手紙は 0 通');
  assert.equal(timersOf(x, 10000).length, 0, '合う ready が無いので、数え直しの見張りは置かない');
  assert.ok(x.texts.length === 0);
  // 合う ready を受けてから 10 秒で数え直す(合わない ready では数え直せない)
  const y = fakeV4(samples()[0]);
  y.up(); y.loaded(); y.loaded();
  y.c.handle(ev({ kind: 'ready', code: '1'.repeat(32) }));
  assert.equal(timersOf(y, 10000).length, 0);
  y.ready();
  assert.equal(timersOf(y, 10000).length, 1);
});

test('W3-安全#6 親: 描き直すと、送った edit の待ちも捨てる(窓は編集を捨てるので、あとから来る text は受けない)', () => {
  const { x, edit } = editing();
  x.c.renderNow();
  x.c.handle(ev(textMsg(edit)));
  assert.equal(x.texts.length, 0);
  assert.ok(x.c.状態().捨てた理由.includes('直前の edit が無い'));
});

test('W25 中-1 合言葉の無い古い形は無い: 合言葉の無い ready は、いつ来ても捨てる・窓の JS は合言葉が無ければ ready を送らない・窓の道はいつも合言葉つき', () => {
  // 窓の道を入れる前(合言葉を作る前)・入れたあと・窓が移ったあと、どの時でも、合言葉の無い ready は受けない
  const z = fakeV4(samples()[0]);
  z.c.handle(ev({ kind: 'ready' }));
  z.c.handle(ev({ kind: 'ready', code: 'a'.repeat(32) })); // 合言葉を作る前に来た、形だけ良い ready
  assert.equal(z.c.状態().準備できた, false);
  z.c.窓を入れる(); z.loaded();
  z.c.handle(ev({ kind: 'ready' }));
  assert.equal(z.c.状態().準備できた, false, '合言葉の無い ready は必ず捨てる');
  assert.equal(z.posted.length, 0, '手紙は 1 通も送らない');
  assert.ok(z.c.状態().捨てた手紙 >= 3);
  assert.deepEqual(z.srcs, ['/canvas.html#' + z.nonceOf()]);
  assert.match(z.nonceOf(), /^[0-9a-f]{32}$/);
  z.ready(); // 合う合言葉つきの ready だけが通る
  assert.equal(z.c.状態().準備できた, true);
  z.loaded(); // 移った
  z.c.handle(ev({ kind: 'ready' }));
  assert.equal(z.c.状態().準備できた, false);
  // 形の確かめ(checkFromFrame)も、合言葉の無い ready を断る
  assert.equal(checkFromFrame(ev({ kind: 'ready' }, { ports: [mkPort()] }), WIN).ok, false);
  assert.equal(checkFromFrame(ev({ kind: 'ready', code: 'a'.repeat(32) }, { ports: [mkPort()] }), WIN).ok, true);
  assert.equal(checkFromFrame(ev({ kind: 'ready', code: 'a'.repeat(32) }), WIN).理由, '管が無い', '管の無い ready は捨てる');
  assert.equal(checkFromFrame(ev({ kind: 'ready', code: 5 }, { ports: [mkPort()] }), WIN).ok, false);
  assert.equal(checkFromFrame(ev({ kind: 'ready', code: 'A'.repeat(32) }, { ports: [mkPort()] }), WIN).ok, false);
  assert.equal(checkFromFrame(ev({ kind: 'ready', nonce: 'a'.repeat(32) }, { ports: [mkPort()] }), WIN).ok, false, '知らない項目');
  // 窓の JS: 合言葉があれば写して送る・無い(短い・長い・大文字・location 自体が無い)なら ready を送らない
  const code = 'ab12'.repeat(8);
  assert.deepEqual(loadAgent({ hash: `#${code}` }).posted.map(([m]) => JSON.parse(JSON.stringify(m))), [{ kind: 'ready', code }]);
  for (const h of ['', '#', '#short', `#${code}x`, '#' + 'G'.repeat(32), '#' + 'A'.repeat(32), null]) {
    assert.deepEqual(loadAgent({ hash: h }).posted.map(([m]) => JSON.parse(JSON.stringify(m))), [], `${String(h)} では ready を送らない`);
  }
  // 古い形の道が、コードに残っていない
  const parent = read('public', 'canvas.js');
  const agent = read('public', 'canvas-agent.js');
  assert.ok(!/入れ直す\s*[=:]\s*(true|false)|opts\.入れ直す|m\.code === undefined|optional:\s*\['code'\]/.test(parent), 'canvas.js に、入れ直さない形・合言葉の無い ready を受ける形が無い');
  assert.ok(!/send\(\{ kind: 'ready' \}\)/.test(agent), 'canvas-agent.js に、合言葉の無い ready を送る所が無い');
});

test('W3-安全#4 窓: 字を直している間の貼りつけは字だけ(text/plain)を入れ、HTML は入れない・落とし込みは止める・直していない時は何もしない', () => {
  const { w, e3 } = editWorld();
  const calls = [];
  const paste = (data, extra = {}) => { let pd = 0; w.D.paste({ preventDefault() { pd++; }, clipboardData: { getData: (t) => { calls.push(t); return data[t] || ''; } }, ...extra }); return pd; };
  const drop = () => { let pd = 0; w.D.drop({ preventDefault() { pd++; } }); return pd; };
  assert.equal(paste({ 'text/plain': 'あ', 'text/html': '<b>x</b>' }), 0, '直していない時は触らない');
  assert.equal(drop(), 0);
  w.fire({ kind: 'edit', cls: 'e3', token: TOK });
  assert.equal(paste({ 'text/plain': '貼った字', 'text/html': '<img src=x onerror=alert(1)>' }), 1, 'ふつうの貼りつけは止める');
  assert.deepEqual(calls, ['text/plain'], 'HTML は読まない');
  assert.deepEqual(w.execCalls, [['insertText', false, '貼った字']]);
  assert.equal(drop(), 1, '落とし込みは止める');
  paste({ 'text/plain': 'あ'.repeat(3000) });
  assert.equal(w.execCalls.at(-1)[2].length, 2000);
  w.D.paste({ preventDefault() {} }); // clipboardData が無い
  assert.equal(w.execCalls.length, 2);
  void e3;
});

// ---------- V4-W5 無害化: 窓の表を広げた分(天気の SVG・メニュー・ページの案内・問い)。悪い見本は全部落ちる ----------
// 本物のブラウザの HTML の読み方の代わりに、小さな読み手を使う(要素の名前空間は、svg の中=SVG・foreignObject の中=HTML に分ける)。
// 本物のブラウザでの確かめは tests/v4-kits-canvas-browser.mjs の「悪い見本」。
const VOID = new Set(['br', 'img', 'input', 'meta', 'link', 'base', 'hr', 'source']);
const NS_HTML = 'http://www.w3.org/1999/xhtml';
const NS_SVG = 'http://www.w3.org/2000/svg';
function miniParse(wrapped) {
  const html = wrapped.slice(wrapped.indexOf('<body>') + 6, wrapped.lastIndexOf('</body>'));
  const gone = function (n) { this.childNodes.splice(this.childNodes.indexOf(n), 1); };
  const body = { nodeType: 1, namespaceURI: NS_HTML, localName: 'body', childNodes: [], removeChild: gone };
  const stack = [body];
  const re = /<!--[\s\S]*?-->|<\/([A-Za-z][^\s>]*)\s*>|<([A-Za-z][^\s/>]*)((?:\s+[^\s=>/]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?)*)\s*(\/?)>|([^<]+|<)/g;
  let m;
  while ((m = re.exec(html))) {
    const top = stack[stack.length - 1];
    if (m[0].startsWith('<!--')) continue;
    if (m[1]) { // 閉じ
      const nm = m[1].toLowerCase();
      for (let i = stack.length - 1; i > 0; i--) if (stack[i].localName.toLowerCase() === nm) { stack.length = i; break; }
      continue;
    }
    if (m[2]) {
      let name = m[2].toLowerCase();
      let ns = NS_HTML;
      if (name === 'svg') ns = NS_SVG;
      else if (top.namespaceURI === NS_SVG && top.localName !== 'foreignObject') ns = NS_SVG;
      if (ns === NS_SVG && name === 'foreignobject') name = 'foreignObject';
      const attrs = [];
      for (const a of m[3].matchAll(/\s+([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) {
        let an = a[1].toLowerCase();
        if (ns === NS_SVG && an === 'viewbox') an = 'viewBox';
        attrs.push({ name: an, value: a[2] ?? a[3] ?? a[4] ?? '' });
      }
      const node = {
        nodeType: 1, namespaceURI: ns, localName: name, attributes: attrs, childNodes: [], parentNode: top,
        getAttribute(k) { const f = this.attributes.find((x) => x.name === k); return f ? f.value : null; },
        removeAttribute(k) { this.attributes = this.attributes.filter((x) => x.name !== k); },
        setAttribute(k, v) { this.removeAttribute(k); this.attributes.push({ name: k, value: v }); },
        removeChild: gone,
      };
      top.childNodes.push(node);
      if (!m[4] && !(ns === NS_HTML && VOID.has(name))) stack.push(node);
      continue;
    }
    top.childNodes.push({ nodeType: 3, data: m[5] });
  }
  return { head: { children: [] }, body };
}
const serNode = (n) => (n.nodeType === 3 ? n.data : `<${n.localName}${(n.attributes || []).map((a) => ` ${a.name}="${a.value}"`).join('')}>${n.childNodes.map(serNode).join('')}</${n.localName}>`);
function sanitizeWith(srcText, html) {
  const a = loadAgent({ parser: miniParse, srcText });
  a.fire(a.mk({ ...PAGE, html }));
  const shown = a.posted.map(([m]) => m).filter((m) => m.kind === 'shown').pop();
  return { out: (a.counts.nodes || []).map(serNode).join(''), removed: shown ? shown.removed : -1, parsedOut: miniParse('<body>' + html + '</body>').body.childNodes.map(serNode).join('') };
}
const PAGES2 = { ページ: [{ 名前: 'トップ', ファイル名: 'index' }, { 名前: '会社', ファイル名: 'about' }], 今: 'index' };
const kitHtml = (id, vals = {}) => {
  const row = KIT_ROWS.find((r) => r.id === id);
  return row.html(resolveValues(row, vals), PAGES2);
};
const noHref = (t) => t.replace(/ (data-)?href="[^"]*"/g, ''); // 通った href は data-href へ移る(窓の決まり)ので、比べる時は外す
const DANGER = /<(script|foreignObject|use|image|animate|set|style|iframe|object|embed|form|input|meta|link|base)\b|\son\w+=|\shref=|xlink|javascript:|url\(|\sstyle=/i;
const GOODSAMPLES = [
  ['天気(晴れ)の SVG', () => kitHtml('kitWeather')],
  ['天気(雨)の SVG', () => kitHtml('kitWeather', { 種類: '雨' })],
  ['天気(雪)の SVG', () => kitHtml('kitWeather', { 種類: '雪' })],
  ['メニュー(details・summary・nav・ul・li・a)', () => kitHtml('kitMenu')],
  ['ページの案内(今のページに aria-current)', () => kitHtml('kitNav')],
  ['回る印(role・aria-label)', () => kitHtml('kitSpinner')],
  ['待つ印(role・aria-label)', () => kitHtml('kitLoader')],
  ['問い(details・summary・p)', () => '<details class="e5 qa"><summary class="qa-q">問い</summary><p class="qa-a">答え</p></details>'],
];
const BADSAMPLES = [
  ['svg の中の script', '<svg viewBox="0 0 96 96"><script>alert(1)</script><circle cx="1" cy="1" r="2"></circle></svg>'],
  ['svg の中の foreignObject(中に iframe)', '<svg><foreignObject><iframe src="https://example.com/"></iframe><div>x</div></foreignObject></svg>'],
  ['svg の use href', '<svg><use href="https://example.com/a.svg#x"></use></svg>'],
  ['svg の use xlink:href', '<svg><use xlink:href="#a"></use></svg>'],
  ['svg の a href javascript:', '<svg><a href="javascript:alert(1)"><circle cx="1" cy="1" r="2"></circle></a></svg>'],
  ['svg の onload', '<svg onload="alert(1)"><circle cx="1" cy="1" r="2"></circle></svg>'],
  ['svg の style 属性', '<svg><circle cx="1" cy="1" r="2" style="fill:red"></circle></svg>'],
  ['svg の style 要素', '<svg><style>circle{fill:url(https://example.com/x)}</style></svg>'],
  ['svg の animate', '<svg><circle cx="1" cy="1" r="2"><animate attributeName="r" from="1" to="9" dur="1s"></animate></circle></svg>'],
  ['svg の set', '<svg><circle cx="1" cy="1" r="2"><set attributeName="fill" to="red"></set></circle></svg>'],
  ['svg の image href', '<svg><image href="https://example.com/a.png"></image></svg>'],
  ['circle の href', '<svg><circle cx="1" cy="1" r="2" href="https://example.com/"></circle></svg>'],
  ['circle の xlink:href', '<svg><circle cx="1" cy="1" r="2" xlink:href="#a"></circle></svg>'],
  ['fill に url(', '<svg><circle cx="1" cy="1" r="2" fill="url(https://example.com/x)"></circle></svg>'],
  ['stroke に url(', '<svg><line x1="1" y1="1" x2="2" y2="2" stroke="url(#a)"></line></svg>'],
  ['transform に url(', '<svg><line x1="1" y1="1" x2="2" y2="2" transform="url(#a)"></line></svg>'],
  ['svg の text', '<svg><text x="1" y="1">x</text></svg>'],
  ['svg の path(要らないので通さない)', '<svg><path d="M0 0L9 9"></path></svg>'],
  ['data- の知らない名前', '<span data-evil="1" data-x="2">a</span>'],
  ['data-count に字', '<span data-count="1;alert(1)">a</span>'],
  ['details の ontoggle', '<details ontoggle="alert(1)"><summary>a</summary></details>'],
  ['summary の onclick', '<details><summary onclick="alert(1)">a</summary></details>'],
  ['nav の a の href javascript:', '<nav><ul><li><a href="javascript:alert(1)">a</a></li></ul></nav>'],
  ['role に知らない値', '<span role="button">a</span>'],
  ['aria-label に <', '<span aria-label="<img src=x>">a</span>'],
  ['iframe', '<iframe src="https://example.com/"></iframe>'],
  ['object', '<object data="https://example.com/a"></object>'],
  ['embed', '<embed src="https://example.com/a">'],
  ['form', '<form action="https://example.com/"><button>a</button></form>'],
  ['input', '<input type="text" value="x">'],
  ['meta refresh', '<meta http-equiv="refresh" content="0;url=https://example.com/">'],
  ['link', '<link rel="stylesheet" href="https://example.com/a.css">'],
  ['base', '<base href="https://example.com/">'],
  ['script', '<script>alert(1)</script>'],
  ['style 要素', '<style>a{background:url(https://example.com/x)}</style>'],
  ['canvas', '<canvas data-c="#fff"></canvas>'],
];

function checkAll(srcText) { // 失敗の一覧(本物の窓の JS なら空)
  const fails = [];
  for (const [name, f] of GOODSAMPLES) {
    const r = sanitizeWith(srcText, f());
    if (r.removed !== 0 || noHref(r.out) !== noHref(r.parsedOut) || r.out === '') fails.push(`良い見本が通らない: ${name} (消した ${r.removed})`);
  }
  for (const [name, html] of BADSAMPLES) {
    const r = sanitizeWith(srcText, html);
    if (DANGER.test(r.out) || r.removed < 1) fails.push(`悪い見本が残る: ${name} → ${r.out.slice(0, 120)}`);
  }
  return fails;
}

test(`V4-W5 窓の無害化: 広げた表で、良い見本 ${GOODSAMPLES.length} 種(天気・メニュー・ページの案内ほか)は 1 つも減らさずに通る`, () => {
  const src = read('public', 'canvas-agent.js');
  for (const [name, f] of GOODSAMPLES) {
    const r = sanitizeWith(src, f());
    assert.equal(r.removed, 0, `${name}: 落とした数 0`);
    assert.equal(noHref(r.out), noHref(r.parsedOut), `${name}: そのまま残る`);
    assert.ok(r.out.length > 20, name);
  }
});

test(`V4-W5 窓の無害化: 悪い見本 ${BADSAMPLES.length} 種(15 種以上)は、危ない物が全部落ちる・落とした数が 1 以上`, () => {
  assert.ok(BADSAMPLES.length >= 15);
  const src = read('public', 'canvas-agent.js');
  for (const [name, html] of BADSAMPLES) {
    const r = sanitizeWith(src, html);
    assert.ok(!DANGER.test(r.out), `${name}: 危ない物が残っている → ${r.out}`);
    assert.ok(r.removed >= 1, `${name}: 落とした数が 0`);
  }
  assert.ok(!/<div|<iframe/.test(sanitizeWith(src, BADSAMPLES[1][1]).out), 'foreignObject の中の物も一緒に消える');
});

test('V4-W5 窓の無害化: 通る a の href は data-href へ移る(メニュー・ページの案内の中の a)・SVG の要素は SVG の名前空間のまま残る', () => {
  const src = read('public', 'canvas-agent.js');
  const r = sanitizeWith(src, kitHtml('kitMenu'));
  assert.match(r.out, /<a [^>]*data-href="index\.html"/);
  assert.ok(!/\shref=/.test(r.out));
  const w = loadAgent({ parser: miniParse });
  w.fire(w.mk({ ...PAGE, html: kitHtml('kitWeather') }));
  const svg = w.counts.nodes[0];
  assert.equal(svg.namespaceURI, NS_SVG);
  assert.equal(svg.localName, 'svg');
});

test('V4-W5 窓の無害化: 「外すと落ちる」(表の守りを 1 つ外した写しは、この試験が落ちる)', () => {
  const src = read('public', 'canvas-agent.js');
  assert.deepEqual(checkAll(src), [], '本物は全部通る');
  const mutants = [
    ['SVG の表に script を足す', src.replace('var SVG_TAGS = { svg: 1,', 'var SVG_TAGS = { script: 1, svg: 1,')],
    ['SVG の表に foreignObject と use を足す', src.replace('var SVG_TAGS = { svg: 1,', 'var SVG_TAGS = { foreignObject: 1, use: 1, svg: 1,')],
    ['値の形の確かめを外す', src.replace('if (ok && VAL_RE[nm] && !VAL_RE[nm].test(v)) ok = false;', '')],
    ['SVG の属性に href と style を足す', src.replace('var SVG_ATTRS = { ', 'var SVG_ATTRS = { href: 1, style: 1, ')],
    ['SVG の名前空間なら何でも通す', src.replace('(isSvg && SVG_TAGS[n.localName] === 1)', 'isSvg')],
    ['HTML の表に iframe を足す', src.replace('var TAGS = { div: 1,', 'var TAGS = { iframe: 1, div: 1,')],
    ['data- を何でも通す', src.replace('var ok = (isSvg ? SVG_ATTRS[nm] : ATTRS[nm]) === 1;', 'var ok = (isSvg ? SVG_ATTRS[nm] : ATTRS[nm]) === 1 || /^data-/.test(nm);')],
  ];
  for (const [name, text] of mutants) {
    assert.notEqual(text, src, `${name}: 写しが変わっていない(試験の探す字が古い)`);
    assert.ok(checkAll(text).length > 0, `${name}: 外したのに落ちない`);
  }
});

test('V4-W5 コード: 窓の表に、通してはいけない名前が 1 つも入っていない・表は名前で 1 つずつ(まとめて通す正規表現にしない)', () => {
  const src = read('public', 'canvas-agent.js');
  const grab = (n) => (src.match(new RegExp(`var ${n} = \\{([^}]*)\\}`)) || [])[1] || '';
  const tags = grab('TAGS');
  const svgTags = grab('SVG_TAGS');
  const attrs = grab('ATTRS') + grab('SVG_ATTRS');
  assert.ok(tags.length > 20 && svgTags.length > 10 && attrs.length > 100, '表が読めた');
  for (const bad of ['script', 'iframe', 'object', 'embed', 'form', 'input', 'meta', 'link', 'base', 'style', 'canvas', 'textarea', 'select', 'video', 'audio']) assert.ok(!new RegExp(`\\b${bad}\\s*:`).test(tags), `HTML の表に ${bad} が無い`);
  for (const bad of ['script', 'foreignObject', 'use', 'image', 'a', 'animate', 'set', 'style', 'text', 'animateTransform', 'path']) assert.ok(!new RegExp(`\\b${bad}\\s*:`).test(svgTags), `SVG の表に ${bad} が無い`);
  for (const bad of ['href', 'xlink:href', 'style', 'src', 'srcdoc', 'action', 'formaction', 'contenteditable']) assert.ok(!new RegExp(`['"]?${bad}['"]?\\s*:`).test(attrs), `属性の表に ${bad} が無い`);
  assert.ok(!/\bon[a-z]+\s*:/.test(attrs), 'on… が無い');
  assert.ok(!/\^data-/.test(src), 'data- を名前なしで通す書き方が無い');
});

// ---------- ネット版 N6(設計書 4-5 の 1・2): 窓の管 ----------
test('N6 親: 窓の JS が ready を送った直後に移る形を 20 回 → 移った先に届いた手紙 0 通(管は閉じ・窓も管も何も受けない)', () => {
  for (let i = 0; i < 20; i++) {
    const x = fakeV4(samples()[0]);
    x.up(); // ready まで来て page を送った
    const port = x.c.今の管();
    assert.ok(port, '合う ready についてきた管を持つ');
    assert.ok(x.posted.length > 0 && x.posted.every((p) => p.o === PORT_MARK), '中身は管だけで送った(window 宛て 0)');
    x.posted.length = 0;
    x.loaded(); // 窓の JS が ready を送った直後に、別のページへ移った(予定外の load)
    assert.equal(port.closed, true, '古い管は閉じる');
    assert.equal(x.c.今の管(), null, '移った先は管を持たない');
    // 移ったあとにこちらから出せる全部の口(描き直し・選び・試す・字を直す)を動かしても、1 通も出ない
    x.工房.emit({ 種類: '形' }); x.c.renderNow(); x.工房.選ぶ('e3'); x.c.試す('e3'); x.c.編集を始める('e3');
    assert.equal(x.posted.length, 0, '移った先に届いた手紙 0 通(管にも window にも)');
    // 古い管から来る手紙(移る前の窓の物)は受けない
    const before = x.c.状態().受けた手紙;
    x.c.古い管へ({ kind: 'pick', cls: 'e3' });
    assert.equal(x.c.状態().受けた手紙, before);
  }
});

test('N6 親: 窓の load のたびに窓を見えなくし、合う ready が来たら見せる(移った先は、見えなくなるのが load の内)', () => {
  const x = fakeV4(samples()[0]);
  x.c.窓を入れる();
  assert.deepEqual(x.hides, [true], '入れた時から、合う ready が来るまで見せない');
  x.loaded();
  x.ready();
  assert.equal(x.hides.at(-1), false, '合う ready が来たら見せる');
  const n = x.hides.length;
  x.loaded(); // 窓が自分で移った
  assert.ok(x.hides.length > n, '移りの load で hide が呼ばれる');
  assert.equal(x.hides.at(-1), true, '移りの load の内に見えなくなる');
  assert.ok(x.notes.includes(NOTES.starting), '「準備しています」を出す');
  // 移った先が、合言葉の無い・合わない・管の無い ready を送り続けても見えるようにならない
  x.c.handle(ev({ kind: 'ready' }, { ports: [mkPort()] }));
  x.c.handle(ev({ kind: 'ready', code: 'f'.repeat(32) }, { ports: [mkPort()] }));
  x.c.handle(ev(x.readyMsg(), { ports: [] }));
  assert.equal(x.hides.at(-1), true);
  assert.equal(x.c.状態().準備できた, false);
  assert.equal(x.posted.filter((p) => p.m.kind === 'page').length, 1, '最初の 1 回だけ(移ったあとは、page を送っていない)');
});

test('N6 親: 捨てた ready についてきた管は閉じる・新しい合う ready の管に切りかわる・古い管の手紙は捨てる', () => {
  const x = fakeV4(samples()[0]);
  x.c.窓を入れる(); x.loaded();
  const bad = mkPort();
  x.c.handle(ev({ kind: 'ready', code: 'f'.repeat(32) }, { ports: [bad] }));
  assert.equal(bad.closed, true, '合言葉の違う ready の管は閉じる');
  const p1 = mkPort();
  x.c.handle(ev(x.readyMsg(), { ports: [p1] }));
  assert.equal(x.c.今の管(), p1);
  assert.equal(typeof p1.onmessage, 'function', '管の手紙を受ける口がつく');
  // 管の中の pick は受ける(管の onmessage 経由)
  p1.onmessage({ data: { kind: 'pick', cls: 'e3' } });
  assert.deepEqual(x.工房.selCalls, ['e3']);
  p1.onmessage({ data: { kind: 'ready', code: x.nonceOf() } }); // 管の中の ready は受けない
  p1.onmessage({ data: { kind: 'eval' } });
  assert.deepEqual(x.工房.selCalls, ['e3']);
  // 窓が入れかわる → 古い管の手紙は、もう受けない
  x.loaded();
  p1.onmessage = null; // (閉じたので口は外れている)
  x.c.管から受ける(p1, { kind: 'pick', cls: null });
  assert.deepEqual(x.工房.selCalls, ['e3']);
  assert.ok(x.c.状態().捨てた理由.includes('古い管'));
});

// 「外すと落ちる」: 管の代わりに '*' 宛てで送る形に戻した写しは、書き方の確かめが落ちる(写しは出力/_tmp/ へ書かず、文字列だけで見る)
const noStarSend = (src) => !/postMessage\([^)]*['"]\*['"]\s*[,)]/.test(src) && !/contentWindow\.postMessage|\bw\.postMessage/.test(src) && /port\.postMessage\(msg\)/.test(src);
test('N6 外すと落ちる: 管の送り口を「窓へ \'*\' 宛て」に戻した親の写しは、書き方の確かめが落ちる', () => {
  const real = read('public', 'canvas.js');
  assert.equal(noStarSend(real), true);
  const back = real.replace("try { port.postMessage(msg); } catch { return false; }", "frame.contentWindow.postMessage(msg, '*');");
  assert.notEqual(back, real, '写しは、ちゃんと変わっている');
  assert.equal(noStarSend(back), false, '星印宛てに戻すと落ちる');
  // 窓側: window の message を聞く形に戻した写しも、書き方の確かめが落ちる
  const agent = read('public', 'canvas-agent.js');
  const back2 = agent.replace("port.onmessage = onParentMessage;", "window.addEventListener('message', onParentMessage);");
  assert.notEqual(back2, agent);
  assert.ok(/addEventListener\('message'/.test(back2) && !/addEventListener\('message'/.test(agent));
});

// ---------- 字の形(設計書 第 4 版 書き戻し 2 の 10-3・単位 Z4): 親が字の中身を手紙で渡し、窓が中身から字を作る ----------
const FONT_DIR_Z4 = path.join(ROOT, 'public', 'fonts');
const fontBytesZ4 = (log) => async (rel) => { log.push(rel); try { return { ok: true, status: 200, body: new Uint8Array(fs.readFileSync(path.join(FONT_DIR_Z4, rel))) }; } catch { return { ok: false, status: 404, body: null }; } };
const waitFor = async (fn) => { for (let i = 0; i < 200 && !fn(); i++) await flush(); };

test('Z4-窓1 親: 字の形を使ったページだけ、使う枚の中身(ArrayBuffer)を font の手紙で渡す。道や url( は渡さない。同じ枚は 2 回送らない。窓が入れかわると送り直す', async () => {
  const site = samples()[0];
  site.ページ[0].中身.子.push({ id: 'zf1', 種類: 'text', 中身: { 字: 'Hello', 見出しの段: 'p' }, 見た目: { pc: { 字の形: 'montserrat' } } });
  const log = [];
  const { c, posted, 工房 } = fakeCanvas(site, { fontBytes: fontBytesZ4(log) });
  c.handle(ev(c.readyMsg()));
  await waitFor(() => posted.some((p) => p.m.kind === 'font'));
  const fonts = posted.filter((p) => p.m.kind === 'font');
  assert.ok(fonts.length >= 1 && fonts.length <= 3, String(fonts.length));
  for (const { m, o } of fonts) {
    assert.equal(o, PORT_MARK, '管でだけ送る');
    assert.deepEqual(Object.keys(m).sort(), ['buf', 'family', 'key', 'kind', 'range', 'weight']);
    assert.equal(m.family, 'Montserrat');
    assert.equal(m.weight, '400 700');
    assert.match(m.key, /^montserrat\/v-[a-z-]+\.woff2$/);
    assert.match(m.range, /^[U+0-9A-Fa-f, -]+$/);
    assert.ok(m.buf instanceof ArrayBuffer && m.buf.byteLength === fs.statSync(path.join(FONT_DIR_Z4, m.key)).size);
  }
  const page = posted.find((p) => p.m.kind === 'page').m;
  assert.ok(page.css.includes('font-family:"Montserrat",') && !page.css.includes('url(') && !page.css.includes('@font-face'));
  assert.ok(log.every((r) => r.startsWith('montserrat/')), log.join());
  assert.equal(c.状態().字の枚, fonts.length);
  // 描き直しても、同じ枚は送らない・読み直さない
  const n = posted.length; const asked = log.length;
  工房.emit({ 種類: '形' }); c.renderNow();
  await flush(); await flush(); await flush();
  assert.equal(posted.slice(n).filter((p) => p.m.kind === 'font').length, 0);
  assert.equal(log.length, asked);
});

test('Z4-窓2 親: 字の形を使わないサイトは、字を 1 回も読まず、font の手紙も送らない。字が読めなくても、ページは出す', async () => {
  const log = [];
  const a = fakeCanvas(samples()[0], { fontBytes: fontBytesZ4(log) });
  a.c.handle(ev(a.c.readyMsg()));
  await flush(); await flush();
  assert.equal(log.length, 0);
  assert.equal(a.posted.filter((p) => p.m.kind === 'font').length, 0);
  const site = samples()[0];
  site.字の形 = 'inter';
  const b = fakeCanvas(site, { fontBytes: async () => { throw new Error('x'); } });
  b.c.handle(ev(b.c.readyMsg()));
  await flush(); await flush(); await flush();
  assert.equal(b.posted.filter((p) => p.m.kind === 'page').length, 1);
  assert.equal(b.posted.filter((p) => p.m.kind === 'font').length, 0);
});

test('Z4-窓3 窓: font の手紙は、形が合う物だけ字にする(名前・太さ・範囲・中身の大きさ)。同じ枚は 1 回だけ。読みに行かない(道を使わない)', () => {
  const w = agentWorld({ nodes: [{ cls: 'e1' }] });
  const made = []; const added = [];
  w.ctx.FontFace = class { constructor(family, src, desc) { made.push({ family, src, desc }); } load() { return { then() {} }; } };
  w.ctx.document.fonts.add = (f) => added.push(f);
  const send = (over, bufExpr = 'new ArrayBuffer(8)') => {
    const m = vm.runInContext(`(Object.assign(${JSON.stringify({ kind: 'font', key: 'montserrat/v-latin.woff2', family: 'Montserrat', weight: '400 700', range: 'U+0000-00FF, U+0131', ...over })}, { buf: ${bufExpr} }))`, w.ctx);
    return m;
  };
  // agentWorld の fire は JSON を通すので(ArrayBuffer が消える)、ここでは管の受け口へ直に渡す
  const go = (over, bufExpr) => w.chans[0].port1.onmessage({ data: send(over, bufExpr) });
  go({});
  assert.equal(made.length, 1);
  assert.equal(added.length, 1);
  assert.equal(made[0].family, 'Montserrat');
  assert.equal(Object.prototype.toString.call(made[0].src), '[object ArrayBuffer]', '中身から作る(道の字ではない)');
  assert.equal(made[0].desc.weight, '400 700');
  assert.equal(made[0].desc.unicodeRange, 'U+0000-00FF, U+0131');
  go({});
  assert.equal(made.length, 1, '同じ枚は 1 回だけ');
  const BAD = [
    [{ key: 'montserrat/v-latin2.woff2', family: 'Mont"serrat' }],
    [{ key: 'montserrat/v-latin3.woff2', family: 'url(http://x)' }],
    [{ key: 'montserrat/v-latin4.woff2', weight: '900' }],
    [{ key: 'montserrat/v-latin5.woff2', weight: '400;x' }],
    [{ key: 'montserrat/v-latin6.woff2', range: 'U+0-7F}x{' }],
    [{ key: '../v-latin.woff2' }],
    [{ key: 'http://x/a.woff2' }],
    [{ key: 'montserrat/v-latin7.woff2', extra: 1 }],
    [{ key: 'montserrat/v-latin8.woff2' }, '"url(x.woff2)"'],
    [{ key: 'montserrat/v-latin9.woff2' }, 'new ArrayBuffer(0)'],
    [{ key: 'montserrat/v-latin10.woff2' }, 'new Uint8Array(8)'],
    [{ key: 'montserrat/v-latin11.woff2' }, 'new ArrayBuffer(2 * 1024 * 1024 + 1)'],
  ];
  for (const [over, buf] of BAD) go(over, buf);
  assert.equal(made.length, 1, '形の合わない手紙は、字にしない');
  go({ key: 'zen-maru-gothic/400-012.woff2', family: 'Zen Maru Gothic', weight: '400', range: 'U+3042' });
  assert.equal(made.length, 2);
  // 窓の JS は、字を読みに行く書き方を持たない
  const src = read('public', 'canvas-agent.js');
  assert.ok(!/@font-face|url\(['"]?[^)]*woff|fetch\(|XMLHttpRequest/.test(src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n')));
});
