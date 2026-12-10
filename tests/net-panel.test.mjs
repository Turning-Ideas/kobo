// 単位 N17: ネット版の押す所と止まる画面(public/net/net-panel.js)。Node で、文書と窓をまねた物で動かす。
// 実行: node --test tests/net-panel.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mountNetPanel } from '../public/net/net-panel.js';
import { NAMES, NOTICES } from '../public/v4/words.mjs';

const SRC = readFileSync(fileURLToPath(new URL('../public/net/net-panel.js', import.meta.url)), 'utf8');
const JA = /[぀-ヿ㐀-䶿一-鿿々]/;

// ---- 文書のまね ----
class El {
  constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.listeners = {}; this.className = ''; this._text = ''; this.hidden = false; this.parentNode = null; this.value = ''; }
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
function makeDoc() {
  const body = new El('body');
  return { body, head: new El('head'), createElement: (t) => new El(t) };
}
const all = (e, out = []) => { out.push(e); for (const c of e.children) all(c, out); return out; };
const find = (doc, pred) => all(doc.body).filter(pred);
const byText = (doc, t) => find(doc, (e) => e.tag === 'button' && e.textContent === t);
const byAttr = (doc, k, v) => find(doc, (e) => e.attrs[k] === v);
const flush = () => new Promise((r) => setTimeout(r, 0));
const settle = async () => { await flush(); await flush(); await flush(); };

function makeWin() {
  const w = { reloads: 0, assigned: [], timers: [], location: { assign: (u) => w.assigned.push(u), reload: () => { w.reloads++; } }, history: { replaced: [], replaceState: (...a) => w.history.replaced.push(a) } };
  w.addEventListener = () => {};
  w.removeEventListener = () => {};
  w.setTimeout = (fn, ms) => { w.timers.push([fn, ms]); return w.timers.length; };
  w.clearTimeout = () => {};
  w.setInterval = () => 1;
  w.clearInterval = () => {};
  return w;
}

function makeKuchi({ summary = { ok: true, あり: false }, second = false, last = null, saveRes, openRes, claimRes = null } = {}) {
  const k = {
    MODE: 'net', calls: [], released: [], cleared: 0, alt: [], summary,
    sagyou: { summary: async () => k.summary, isSecondTab: () => (claimRes ? k.claimed && !!claimRes.あと : second), claim: async () => { k.claims = (k.claims || 0) + 1; k.claimed = true; return claimRes || { ok: true, あと: second }; }, clear: async () => { k.cleared++; return { ok: true }; } },
    倉庫の様子: () => last,
    saveToFile: async (...a) => { k.calls.push(['saveToFile', a]); return saveRes || { ok: true, status: 200, body: { ok: true, ダウンロード: { 道: 'blob:x', 名前: 'a_工房.html', blob: {}, バイト: 1 } } }; },
    openFromFile: async (f) => { k.calls.push(['openFromFile', f]); return openRes || { ok: true, status: 200, body: { ok: true, サイト: { id: 'abcdefghij12' } } }; },
    openSite: async (id) => { k.calls.push(['openSite', id]); return { ok: true }; },
    放す: (p) => k.released.push(p),
    代わりに保存: async (dl) => { k.alt.push(dl); return { ok: true, 方法: 'tab' }; },
  };
  return k;
}
const stopped = (理由, extra = {}) => ({ ok: false, 理由, 詳しく: 'x', 保存を出せる: 理由 !== '埋め込み', ...extra });
const studioOf = (extra = {}) => ({ top: { add: () => {} }, on: () => () => {}, ...extra });
const TEXT_UNSAVED = { ok: true, あり: true, id: 'abcdefghij12', 名前: 'みせ', 書いた日時: '12/8', 保存した: false };

// ---- 1. 止まる画面 ----
test('N17-1 止まる画面 3 つ: 文が words.mjs から・「もう一度」・倉庫に物があれば「HTML保存」', async () => {
  const want = { 出どころ: NOTICES.npStopOrigin, 札: NOTICES.npStopFuda, 倉庫: NOTICES.npStopStore };
  for (const [reason, text] of Object.entries(want)) {
    const doc = makeDoc(); const win = makeWin();
    const k = makeKuchi({ summary: TEXT_UNSAVED });
    const p = mountNetPanel({ kuchi: k, doc, win, startup: stopped(reason, reason === '出どころ' ? { 正しい住所: 'https://k.pages.dev/' } : {}) });
    await p.ready;
    const screen = byAttr(doc, 'data-np', 'stop')[0];
    assert.ok(screen, reason);
    assert.ok(screen.textContent.includes(text), `${reason}: ${screen.textContent}`);
    assert.equal(byText(doc, NAMES.retry).length, 1);
    assert.equal(byAttr(doc, 'data-np', 'stop-save').length, 1, `${reason}: 保存が出る`);
    byText(doc, NAMES.retry)[0].click();
    assert.equal(win.reloads, 1);
    if (reason === '出どころ') assert.ok(screen.textContent.includes('https://k.pages.dev/'));
  }
});

test('N17-2 止まる画面: 「HTML保存」で saveToFile・倉庫が空なら出ない・保存を出せないなら出ない', async () => {
  let doc = makeDoc();
  let k = makeKuchi({ summary: TEXT_UNSAVED });
  let p = mountNetPanel({ kuchi: k, doc, win: makeWin(), startup: stopped('札') });
  await p.ready;
  byAttr(doc, 'data-np', 'stop-save')[0].click();
  await settle();
  assert.deepEqual(k.calls.map((c) => c[0]), ['saveToFile']);
  assert.ok(byAttr(doc, 'data-np', 'result')[0].textContent.includes('a_工房.html'));
  doc = makeDoc(); k = makeKuchi({ summary: { ok: true, あり: false } });
  p = mountNetPanel({ kuchi: k, doc, win: makeWin(), startup: stopped('札') }); await p.ready;
  assert.equal(byAttr(doc, 'data-np', 'stop-save').length, 0);
  doc = makeDoc(); k = makeKuchi({ summary: TEXT_UNSAVED });
  p = mountNetPanel({ kuchi: k, doc, win: makeWin(), startup: stopped('札', { 保存を出せる: false }) }); await p.ready;
  assert.equal(byAttr(doc, 'data-np', 'stop-save').length, 0);
});

test('N17-3 埋め込みでは何も出さない(保存も出さない)', () => {
  const doc = makeDoc(); const k = makeKuchi({ summary: TEXT_UNSAVED });
  const p = mountNetPanel({ kuchi: k, doc, win: makeWin(), startup: stopped('埋め込み') });
  assert.equal(p.stopped, true);
  assert.equal(doc.body.children.length, 0);
  assert.equal(k.calls.length, 0);
});

test('N17-4 ネット版でない口(MODE が違う)では動かない', () => {
  const doc = makeDoc();
  const p = mountNetPanel({ kuchi: { MODE: 'pc' }, doc, win: makeWin() });
  assert.equal(p.active, false);
  assert.equal(doc.body.children.length, 0);
});

// ---- 2. 帯 ----
test('N17-5 2 つ目のタブの帯と、倉庫に書けない帯(出す・出さない)', async () => {
  const mk = async (opt) => {
    const doc = makeDoc();
    const p = mountNetPanel({ kuchi: makeKuchi(opt), doc, win: makeWin(), studio: studioOf() });
    await p.ready;
    return find(doc, (e) => e.className === 'np-banner').map((e) => e.textContent);
  };
  assert.deepEqual(await mk({ second: true }), [NOTICES.npSecondTab]);
  assert.deepEqual(await mk({ last: { ok: false, 理由: 'いっぱい' } }), [NOTICES.npNoStore]);
  assert.deepEqual(await mk({ last: { ok: false, 理由: 'あとのタブ', 書かない: true } }), []);
  assert.deepEqual(await mk({ last: { ok: true } }), []);
  assert.deepEqual(await mk({}), []);
});

// ---- 3. 保存 ----
test('N17-6 保存を押す: studio.save を先に・番号なしで saveToFile・ダウンロードの a・印が出る/消える', async () => {
  const doc = makeDoc(); const win = makeWin();
  const k = makeKuchi({ summary: TEXT_UNSAVED });
  let saved = 0; const added = [];
  const studio = studioOf({ top: { add: (z, e) => added.push([z, e]) }, save: async () => { saved++; return true; }, saveState: () => 'saved' });
  const p = mountNetPanel({ kuchi: k, doc, win, studio }); await p.ready;
  assert.equal(added[0][0], 'right');
  const mark = byAttr(doc, 'data-np', 'mark')[0] || all(added[0][1]).find((e) => e.attrs['data-np'] === 'mark');
  assert.equal(mark.hidden, false, '保存していない印');
  assert.equal(mark.textContent, NOTICES.npUnsavedMark);
  const clicked = [];
  const origCreate = doc.createElement;
  doc.createElement = (t) => { const e = origCreate(t); if (t === 'a') e.click = () => clicked.push([e.attrs.href, e.attrs.download]); return e; };
  k.summary = { ...TEXT_UNSAVED, 保存した: true };
  all(added[0][1]).find((e) => e.tag === 'button' && e.textContent === NAMES.npSave).click();
  await settle();
  assert.equal(saved, 1);
  assert.deepEqual(k.calls, [['saveToFile', []]], '旧い番号を渡さない');
  assert.deepEqual(clicked, [['blob:x', 'a_工房.html']]);
  assert.equal(mark.hidden, true, '保存したら印が消える');
  byText(doc, NOTICES.npSaveTrouble)[0].click();
  await settle();
  assert.equal(k.alt.length, 1);
  assert.equal(byAttr(doc, 'data-np', 'np-note')[0].textContent, NOTICES.npAltTab);
  const [fn] = win.timers.find(([, ms]) => ms >= 60000);
  fn();
  assert.deepEqual(k.released, ['blob:x']);
});

test('N17-7 saveToFile が断った時は、その文を出す(404 は「保存する物がありません」)', async () => {
  const doc = makeDoc();
  const p = mountNetPanel({ kuchi: makeKuchi({ saveRes: { ok: false, status: 404, body: null } }), doc, win: makeWin(), studio: studioOf() }); await p.ready;
  await p.saveNow();
  assert.equal(byAttr(doc, 'data-np', 'np-note')[0].textContent, NOTICES.npNothing);
  const doc2 = makeDoc();
  const p2 = mountNetPanel({ kuchi: makeKuchi({ saveRes: { ok: false, status: 422, body: { message: 'こわれています' } } }), doc: doc2, win: makeWin(), studio: studioOf() }); await p2.ready;
  await p2.saveNow();
  assert.equal(byAttr(doc2, 'data-np', 'np-note')[0].textContent, 'こわれています');
});

// ---- 4. 進む前の問い ----
test('N17-8 保存していない時は先に問う: やめる・保存せずに進む・保存して進む・保存済みなら問わない', async () => {
  const mk = () => {
    const doc = makeDoc();
    const k = makeKuchi({ summary: TEXT_UNSAVED });
    const p = mountNetPanel({ kuchi: k, doc, win: makeWin(), studio: studioOf() });
    return { doc, k, p };
  };
  let ran = 0;
  { const { doc, p } = mk(); await p.ready;
    const g = p.guard(async () => { ran++; return 'x'; }); await settle();
    assert.ok(find(doc, (e) => e.attrs.role === 'dialog')[0].textContent.includes(NOTICES.npAskLeave));
    byText(doc, NAMES.cancel)[0].click();
    assert.deepEqual(await g, { ran: false }); assert.equal(ran, 0); }
  { const { doc, k, p } = mk(); await p.ready;
    const g = p.guard(async () => { ran++; return 'y'; }); await settle();
    byText(doc, NOTICES.npSkipGo)[0].click();
    assert.deepEqual(await g, { ran: true, value: 'y' }); assert.equal(k.calls.length, 0); }
  { const { doc, k, p } = mk(); await p.ready;
    const g = p.guard(async () => { ran++; return 'z'; }); await settle();
    byText(doc, NOTICES.npSaveGo)[0].click();
    assert.deepEqual(await g, { ran: true, value: 'z' }); assert.deepEqual(k.calls.map((c) => c[0]), ['saveToFile']); }
  const doc = makeDoc();
  const p = mountNetPanel({ kuchi: makeKuchi({ summary: { ok: true, あり: true, 保存した: true } }), doc, win: makeWin(), studio: studioOf() }); await p.ready;
  assert.deepEqual(await p.guard(async () => 1), { ran: true, value: 1 });
});

test('N17-9 はじめの画面: 途中の物の 1 行(続きを開く・消すは確かめつき)と、ファイルを開く', async () => {
  const doc = makeDoc(); const win = makeWin();
  const k = makeKuchi({ summary: TEXT_UNSAVED });
  const p = mountNetPanel({ kuchi: k, doc, win }); await p.ready;
  const line = byAttr(doc, 'data-np', 'resume')[0];
  assert.ok(line.textContent.includes(NOTICES.npResume) && line.textContent.includes('みせ'));
  byText(doc, NOTICES.npContinue)[0].click(); await settle();
  assert.deepEqual(win.assigned, ['?site=abcdefghij12']);
  byText(doc, NAMES.remove)[0].click(); await settle();
  assert.equal(k.cleared, 0, '確かめの前は消さない');
  const dlg = find(doc, (e) => e.attrs.role === 'dialog')[0];
  all(dlg).find((e) => e.tag === 'button' && e.textContent === NAMES.remove).click(); await settle();
  assert.equal(k.cleared, 1);
  const input = find(doc, (e) => e.tag === 'input')[0];
  assert.equal(input.attrs.accept, '.html,text/html');
  input.files = [{ name: 'f.html' }];
  for (const f of input.listeners.change) f({});
  await settle();
  byText(doc, NOTICES.npSkipGo)[0]?.click();
  await settle();
  assert.ok(k.calls.some((c) => c[0] === 'openFromFile'));
  assert.equal(win.assigned.at(-1), '?site=abcdefghij12');
});

test('N17-10 開けなかった時は、断りの文を出して画面を変えない', async () => {
  const doc = makeDoc(); const win = makeWin();
  const k = makeKuchi({ openRes: { ok: false, status: 422, body: { ok: false, message: 'こわれていて開けません' } } });
  const p = mountNetPanel({ kuchi: k, doc, win }); await p.ready;
  const input = find(doc, (e) => e.tag === 'input')[0];
  input.files = [{ name: 'f.html' }];
  for (const f of input.listeners.change) f({});
  await settle();
  assert.equal(byAttr(doc, 'data-np', 'np-note')[0].textContent, 'こわれていて開けません');
  assert.deepEqual(win.assigned, []);
});

test('N17-11 saveAsNew のあと: switchId で番号が変わり URL が書きかわる。保存は番号を渡さない', async () => {
  const doc = makeDoc(); const win = makeWin();
  const k = makeKuchi({});
  const p = mountNetPanel({ kuchi: k, doc, win, studio: studioOf() }); await p.ready;
  p.switchId('zzzzzzzzzz99');
  assert.equal(p.currentId, 'zzzzzzzzzz99');
  assert.equal(win.history.replaced[0][2], '?site=zzzzzzzzzz99');
  p.switchId('../evil');
  assert.equal(p.currentId, 'zzzzzzzzzz99');
  await p.saveNow();
  assert.deepEqual(k.calls[0], ['saveToFile', []]);
});

// ---- 5. 字・守り ----
test('N17-12 net-panel.js: 日本語の字は口の名前だけ・innerHTML 0・style 属性 0・外へ送らない', () => {
  const code = SRC.split('\n').map((l) => l.replace(/\/\/.*$/, '')).join('\n');
  const API_KEYS = new Set(['埋め込み', '出どころ', '札', '倉庫', 'やめた', 'できない', 'あとのタブ']);
  const literals = [...code.matchAll(/'([^'\n]*)'|`([^`\n]*)`/g)].map((m) => m[1] ?? m[2]).filter((s) => JA.test(s));
  assert.deepEqual(literals.filter((s) => !API_KEYS.has(s)), [], '画面の字を直接書いている(words.mjs へ)');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML/.test(code));
  assert.ok(!/setAttribute\('style'|\.style\s*=|cssText/.test(code));
  assert.match(code, /from '\.\.\/v4\/words\.mjs'/);
  assert.ok(!/\bfetch\s*\(|XMLHttpRequest|sendBeacon|WebSocket/.test(code));
});

test('N17-13 words.mjs のネット版の字がそろっている・STUDIO の字は無い', () => {
  for (const k of ['npOpenFile', 'npResume', 'npAskLeave', 'npSecondTab', 'npNoStore', 'npStopOrigin', 'npStopFuda', 'npStopStore']) assert.ok(NOTICES[k], k);
  for (const k of ['npSave', 'npSaveHtml', 'npHelp']) assert.ok(NAMES[k], k);
  for (const v of [...Object.values(NOTICES), ...Object.values(NAMES)]) assert.ok(!/STUDIO/i.test(v));
});

// ---- N13b: 画面点検の直し ----
test('N13b-9 保存の直後は、倉庫の「保存した」の印が追いつかなくても「保存していません」が消える・次に書きかえると戻る', async () => {
  const doc = makeDoc(); const win = makeWin();
  const k = makeKuchi({ summary: TEXT_UNSAVED }); // 保存した:false のまま(印が追いつかない)
  let state = 'saved'; let onEv = null;
  const added = [];
  const studio = studioOf({ top: { add: (z, e) => added.push(e) }, on: (fn) => { onEv = fn; return () => {}; }, save: async () => true, saveState: () => state });
  const p = mountNetPanel({ kuchi: k, doc, win, studio }); await p.ready;
  const mark = all(added[0]).find((e) => e.attrs['data-np'] === 'mark');
  assert.equal(mark.hidden, false);
  await p.saveNow();
  assert.equal(mark.hidden, true, '保存の直後に消える');
  await p.refresh();
  assert.equal(mark.hidden, true, '読み直しても消えたまま');
  state = 'dirty'; onEv({ type: 'save', state: 'dirty' }); await settle();
  assert.equal(mark.hidden, false, '書きかえたら戻る');
});

test('N13b-10 止まる画面: 倉庫に物がある時だけ短い 1 文が出る・倉庫が空なら出ない', async () => {
  let doc = makeDoc();
  let p = mountNetPanel({ kuchi: makeKuchi({ summary: TEXT_UNSAVED }), doc, win: makeWin(), startup: stopped('札') }); await p.ready;
  assert.ok(byAttr(doc, 'data-np', 'stop')[0].textContent.includes(NOTICES.npStopSaveHint));
  assert.ok(Array.from(NOTICES.npStopSaveHint).length <= 30);
  doc = makeDoc();
  p = mountNetPanel({ kuchi: makeKuchi(), doc, win: makeWin(), startup: stopped('札') }); await p.ready;
  assert.ok(!byAttr(doc, 'data-np', 'stop')[0].textContent.includes(NOTICES.npStopSaveHint));
});

test('N13b-11 ボタン名は「HTML保存」にそろう・「ファイルが出ない時」は押す事が分かる字', () => {
  assert.equal(NAMES.npSave, NAMES.npSaveHtml);
  assert.equal(NAMES.npSave, 'HTML保存');
  assert.match(NOTICES.npSaveTrouble, /押す/);
});

test('N13b-12 net-panel.css: .np-dialog と .np-resume に 15px・.np-start に横の余白', () => {
  const css = readFileSync(fileURLToPath(new URL('../public/net/net-panel.css', import.meta.url)), 'utf8');
  assert.match(css, /\.np-dialog \{[^}]*font-size: 15px/);
  assert.match(css, /\.np-resume \{[^}]*font-size: 15px/);
  assert.match(css, /\.np-start \{[^}]*padding: 0 16px/);
});

// ---- 2 つ目のタブの名のり(claim)を、画面が呼ぶこと ----
test('N17-claim あとのタブ({あと:true})は帯が出る・先のタブ({あと:false})は出ない・名のりは画面が呼ぶ', async () => {
  for (const [あと, 帯] of [[true, [NOTICES.npSecondTab]], [false, []]]) {
    const doc = makeDoc(); const win = makeWin();
    const k = makeKuchi({ claimRes: { ok: true, あと } });
    const p = mountNetPanel({ kuchi: k, doc, win, startup: { ok: true } });
    await p.ready;
    assert.equal(k.claims, 1, 'claim を 1 回呼ぶ');
    const rows = find(doc, (e) => e.className === 'np-banner').map((e) => e.textContent);
    assert.deepEqual(rows, 帯);
    p.destroy();
  }
});
