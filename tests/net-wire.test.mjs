// 単位 N13b: ネット版の確かめ・押す所を、作る画面(app.js)とはじめの画面(start.js)へつないだ所。
// 実行: node --test tests/net-wire.test.mjs
// Node で、文書と窓をまねた物と、口の偽物(MODE:'net' か 'pc')で動かす。画面の本物のブラウザの通しは N22。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { checkNet, wireNet } from '../public/net/net-panel.js';
import { NAMES, NOTICES } from '../public/v4/words.mjs';

const read = (rel) => readFileSync(fileURLToPath(new URL(rel, import.meta.url)), 'utf8');
const stripComments = (s) => s.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');

// ---- 文書のまね ----
class El {
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.listeners = {}; this.className = ''; this._text = ''; this.hidden = false; this.parentNode = null; }
  get firstChild() { return this.children[0] || null; }
  set textContent(t) { this._text = String(t); this.children = []; }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join(''); }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
  removeChild(c) { this.children = this.children.filter((x) => x !== c); c.parentNode = null; }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  addEventListener(n, f) { (this.listeners[n] ||= []).push(f); }
  click() { for (const f of this.listeners.click || []) f({}); }
  focus() {}
}
function makeDoc(origin = 'https://k.pages.dev') {
  const body = new El('body');
  const meta = new El('meta'); meta.setAttribute('name', 'koubou-origin'); meta.setAttribute('content', origin);
  return { body, head: new El('head'), createElement: (t) => new El(t), querySelector: (q) => (q === 'meta[name="koubou-origin"]' && origin !== null ? meta : null) };
}
const all = (e, out = []) => { out.push(e); for (const c of e.children) all(c, out); return out; };
const byAttr = (doc, k, v) => all(doc.body).filter((e) => e.attrs[k] === v);
const byText = (doc, t) => all(doc.body).filter((e) => e.tag === 'button' && e.textContent === t);
const flush = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => { await flush(); await flush(); await flush(); };
function makeWin() {
  const w = { location: { assign: () => {}, reload: () => {} }, history: { replaceState: () => {} } };
  w.addEventListener = () => {}; w.removeEventListener = () => {};
  w.setTimeout = () => 1; w.clearTimeout = () => {}; w.setInterval = () => 1; w.clearInterval = () => {};
  return w;
}
function makeKuchi(mode) {
  const k = {
    MODE: mode, calls: [],
    sagyou: { summary: async () => ({ ok: true, あり: false }), isSecondTab: () => false, clear: async () => ({ ok: true }) },
    倉庫の様子: () => null,
    saveToFile: async () => ({ ok: true, status: 200, body: { ok: true, ダウンロード: { 道: 'blob:x', 名前: 'a.html', blob: {}, バイト: 1 } } }),
    openFromFile: async () => ({ ok: false, status: 400, body: null }),
    放す: () => {}, 代わりに保存: async () => ({ ok: true, 方法: 'tab' }),
  };
  return k;
}

// ---- 1. 確かめ → 押す所 ----
test('N13b-1 確かめが ok:false なら、止まる画面だけが付く(panel は stopped)', async () => {
  const doc = makeDoc(); const k = makeKuchi('net'); let args = null;
  const checkFn = async (a) => { args = a; return { ok: false, 理由: '札', 詳しく: 'x', 保存を出せる: true }; };
  const w = await wireNet({ kuchi: k, doc, win: makeWin(), checkFn });
  await w.panel.ready;
  assert.equal(w.net, true);
  assert.equal(w.ok, false);
  assert.equal(w.panel.stopped, true);
  assert.equal(byAttr(doc, 'data-np', 'stop').length, 1);
  assert.equal(args.expectedOrigin, 'https://k.pages.dev', 'meta から読む');
  assert.equal(args.sagyou, k.sagyou);
});

test('N13b-2 確かめが ok なら、押す所の panel が付く(止まる画面は出ない)。出どころは引数でも渡せる', async () => {
  const doc = makeDoc(); const added = [];
  const studio = { top: { add: (z, e) => added.push([z, e]) }, on: () => () => {}, save: async () => true, saveState: () => 'saved' };
  const w = await wireNet({ kuchi: makeKuchi('net'), doc, win: makeWin(), studio, checkFn: async () => ({ ok: true, 見た: [] }) });
  await w.panel.ready;
  assert.equal(w.ok, true);
  assert.equal(w.panel.active, true);
  assert.equal(w.panel.stopped, false);
  assert.equal(byAttr(doc, 'data-np', 'stop').length, 0);
  assert.equal(added.length, 1, '上の帯に保存の押す所が付く');
  assert.equal(typeof w.panel.guard, 'function');
  let seen = null;
  await wireNet({ kuchi: makeKuchi('net'), doc: makeDoc(null), win: makeWin(), expectedOrigin: 'https://x.dev', checkFn: async (a) => { seen = a; return { ok: true }; } });
  assert.equal(seen.expectedOrigin, 'https://x.dev');
});

test('N13b-3 確かめが投げても・返事が変でも、通さず止める(例外を外へ出さない)', async () => {
  for (const checkFn of [async () => { throw new Error('x'); }, async () => null, async () => 'ok']) {
    const doc = makeDoc();
    const w = await wireNet({ kuchi: makeKuchi('net'), doc, win: makeWin(), checkFn });
    await w.panel.ready;
    assert.equal(w.ok, false);
    assert.equal(byAttr(doc, 'data-np', 'stop').length, 1);
  }
});

test('N13b-4 PC の口では、確かめも押す所も動かない(何も付かない)', async () => {
  const doc = makeDoc(); let called = 0;
  const w = await wireNet({ kuchi: makeKuchi('pc'), doc, win: makeWin(), checkFn: async () => { called++; return { ok: false }; } });
  assert.deepEqual({ net: w.net, ok: w.ok, panel: w.panel }, { net: false, ok: true, panel: null });
  assert.equal(called, 0);
  assert.equal(doc.body.children.length, 0);
  assert.deepEqual(await checkNet({ kuchi: { MODE: 'pc' }, doc, win: makeWin() }), { net: false });
});

test('N13b-5 guard は、保存していない物があると「作る」の前に問い、やめたら動かさない', async () => {
  const doc = makeDoc(); const k = makeKuchi('net');
  k.sagyou.summary = async () => ({ ok: true, あり: true, id: 'abcdefghij12', 名前: 'みせ', 書いた日時: '12/8', 保存した: false });
  const w = await wireNet({ kuchi: k, doc, win: makeWin(), checkFn: async () => ({ ok: true }) });
  await w.panel.ready;
  let created = 0;
  const p = w.panel.guard(async () => { created++; return 'x'; });
  await settle();
  assert.equal(created, 0, '問う前は動かさない');
  byText(doc, NAMES.cancel)[0].click();
  assert.deepEqual(await p, { ran: false });
  assert.equal(created, 0);
  const p2 = w.panel.guard(async () => { created++; return 'y'; });
  await settle();
  byText(doc, NOTICES.npSkipGo)[0].click();
  assert.deepEqual(await p2, { ran: true, value: 'y' });
  assert.equal(created, 1);
});

// ---- 2. つなぎの形(app.js・start.js の字を見る。外すと落ちる) ----
const APP = stripComments(read('../public/v4/app.js'));
const START = stripComments(read('../public/v4/start.js'));
const NETJS = stripComments(read('../public/net/net-panel.js'));

test('N13b-6 app.js: ネット版の時だけ読む・窓を作る前に確かめる・止まったら窓を作らない・新しい番号に切りかえる', () => {
  assert.match(APP, /import\(new URL\('\.\.\/net\/net-panel\.js', import\.meta\.url\)\.href\)/, '動的 import(PC では読まない)');
  assert.ok(!/^\s*import .*net\/(net-panel|fuda-check)/m.test(APP), '静的 import をしない');
  assert.match(APP, /if \(kuchi\.MODE !== 'net'\) return true;/, 'PC の口は何もしない');
  const boot = APP.slice(APP.indexOf('async function boot()'));
  assert.ok(boot.indexOf('netStartCheck()') > 0 && boot.indexOf('netStartCheck()') < boot.indexOf('mountCanvas('), '窓の前に確かめる');
  assert.match(boot, /if \(!\(await netStartCheck\(\)\)\) return;/, 'ok:false ならそこで止まる');
  assert.ok(boot.indexOf('netStartCheck()') < boot.indexOf('api.open(id)'), '開く前に確かめる');
  const gateFn = APP.slice(APP.indexOf('async function netStartCheck()'), APP.indexOf('// ---------- 開く'));
  assert.match(gateFn, /netGate = await netMod\.checkNet\(\{ kuchi, doc: document, win: window \}\)/, '本物の確かめを呼ぶ');
  assert.match(gateFn, /if \(netGate\.startup\.ok\) return true;[\s\S]*?\$\('v4-root'\)\.hidden = true;[\s\S]*?return false;/, 'ok:false なら窓を隠して false を返す');
  // コード点検(2026-12-08)の中 2 つ: 例外の時に通さない・止まる時に止まる画面を出す
  assert.match(gateFn, /catch \{\s*showFail\(NOTICES\.openFailed\);\s*return false;\s*\}/, '読み込みや確かめが例外の時は、開かない(false)');
  assert.ok(!/catch[^{]*\{[^}]*return true/.test(gateFn), '例外の時に true を返す形が無い');
  assert.match(gateFn, /hidden = true;\s*netPanel = netMod\.mountNetPanel\(\{[^}]*studio: null[^}]*startup: netGate\.startup \}\);\s*return false;/, 'ok:false の時は、止まる画面を出してから false');
  assert.ok(boot.indexOf('netStartCheck()') < boot.indexOf('buildChrome('), '枠を作る前に確かめる');
  assert.match(APP, /if \(netMod\) netPanel = netMod\.mountNetPanel/, '確かめが通ったら押す所を付ける');
  assert.match(APP, /mountNetPanel\(\{ kuchi, studio, doc: document, win: window, startup: netGate\.startup \}\)/);
  assert.match(APP, /netPanel\.switchId\(r\.body\[K\.site\]\.id\)/, '新しいサイトとして残した後');
});

test('N13b-7 start.js: ネット版の時だけ確かめる・止まったらカードを作らない・作る/テンプレートは guard を通す・ファイルを開く 1 行を置く', () => {
  assert.match(START, /if \(kuchi\.MODE === 'net'\)/);
  assert.match(START, /if \(!gate \|\| !gate\.startup\.ok\)[\s\S]{0,300}return true;/, '止まったら show に進まない');
  assert.ok(START.indexOf('!gate.startup.ok') < START.indexOf('await show(gate)'));
  const blank = START.slice(START.indexOf("blank.button.addEventListener('click'"), START.indexOf('const tr = await kuchi.listTemplates()'));
  assert.match(blank, /await guarded\(async \(\) => \{[\s\S]*kuchi\.createSite\(/, '作るは guard の中');
  const tpl = START.slice(START.indexOf("c.button.addEventListener('click'"), START.indexOf('// ---- 下: 作ったサイト'));
  assert.match(tpl, /await guarded\(async \(\) => \{[\s\S]*kuchi\.openTemplate\(/, 'テンプレートは guard の中');
  assert.match(START, /const g = await netPanel\.guard\(run\);/);
  assert.match(START, /mountNetPanel\(\{ kuchi, studio: null, doc: document, win: window, startup: gate\.startup, slot: netSlot, go \}\)/);
});

test('N13b-8 net-panel.js の確かめの読み込みは、ネット版の時だけ(静的 import しない)・外へ送らない', () => {
  assert.match(NETJS, /import\('\.\/fuda-check\.mjs'\)/);
  assert.ok(!/^import .*fuda-check/m.test(NETJS));
  assert.ok(!/\bfetch\s*\(/.test(NETJS));
});
