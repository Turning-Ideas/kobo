// 単位 W12: 右の欄の頭と「位置と大きさ」(public/v4/props-place.js)。W12-1・W12-2 と、W8-2・W8-3 に当たる toFree・toFlow の期待
// 実行: node --test tests/v4-props-place.test.mjs   (偽の画面と偽の骨組みで動かす。本物のブラウザでの見え方は撮ってもらう)
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createHistory } from '../public/history.js';
import { newSite, checkSite } from '../public/shared/model.mjs';
import { NAMES, NOTICES, NOTICE_FNS } from '../public/v4/words.mjs';
import * as PP from '../public/v4/props-place.js';

const { toFree, toFlow, mount } = PP;
const J = (x) => JSON.stringify(x);
const copy = (x) => JSON.parse(J(x));
const tick = () => new Promise((r) => setTimeout(r, 0));

// ---------- 見本のサイト ----------
function base() {
  const s = newSite('試験', { id: 'abcdefghij12', now: '2026-12-08T10:00:00+09:00' });
  s.ページ[0].中身.子 = [
    { id: 'e10', 種類: 'box', 中身: {}, 子: [
      { id: 'e11', 種類: 'text', 中身: { 字: 'あ', 見出しの段: 'p' } },
      { id: 'e12', 種類: 'button', 中身: { 字: 'い' } },
    ] },
    { id: 'e20', 種類: 'text', 中身: { 字: 'う', 見出しの段: 'p' } },
  ];
  return s;
}
const find = (s, id) => PP.locate(s, id).el;
const ok = (s) => { const c = checkSite(s); assert.equal(c.ok, true, J(c.errors)); };

// ====================================================================
// toFree・toFlow(W8-2・W8-3。画面なし)
// ====================================================================

test('W8-2 見本 1: 箱が指定なしの高さ → 箱の px とタブレットの「中身に合わせる」・物のタブレットは「並ぶ」(期待の site.json と差 0)', () => {
  const s = base();
  const want = copy(s);
  want.ページ[0].中身.子[0].子[0].見た目 = { pc: { 位置: '自由', 置く所: { 左: 40, 上: 20 } }, tablet: { 位置: '並ぶ' } };
  want.ページ[0].中身.子[0].見た目 = { pc: { 高さ: 300 }, tablet: { 高さ: '中身に合わせる' } };
  const r = toFree(s, 'e11', { kind: 'pc', left: 40, top: 20, boxSize: 300 });
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(s, want);
  ok(s);
  // 同じ箱のもう 1 つの子を自由にしても、箱はもう px なので、箱は変わらない
  toFree(s, 'e12', { kind: 'pc', left: 5, top: 6, boxSize: 999 });
  assert.deepEqual(find(s, 'e10').見た目, { pc: { 高さ: 300 }, tablet: { 高さ: '中身に合わせる' } });
  assert.deepEqual(find(s, 'e12').見た目, { pc: { 位置: '自由', 置く所: { 左: 5, 上: 6 } }, tablet: { 位置: '並ぶ' } });
});

test('W8-2 見本 2: 箱の高さが px の時は箱に触れない・物の元の見た目(幅)は残る・「中身に合わせる」と書いてある箱は見本 1 と同じ', () => {
  const s = base();
  find(s, 'e10').見た目 = { pc: { 高さ: 480 } };
  find(s, 'e11').見た目 = { pc: { 幅: 200 } };
  const want = copy(s);
  want.ページ[0].中身.子[0].子[0].見た目 = { pc: { 幅: 200, 位置: '自由', 置く所: { 左: 10, 上: 0 } }, tablet: { 位置: '並ぶ' } };
  assert.deepEqual(toFree(s, 'e11', { kind: 'pc', left: 10, top: 0, boxSize: 123 }), { ok: true });
  assert.deepEqual(s, want);
  ok(s);
  const t = base();
  find(t, 'e10').見た目 = { pc: { 高さ: '中身に合わせる' } };
  toFree(t, 'e11', { kind: 'pc', left: 0, top: 0, boxSize: 250 });
  assert.deepEqual(find(t, 'e10').見た目, { pc: { 高さ: 250 }, tablet: { 高さ: '中身に合わせる' } });
  ok(t);
});

test('W8-2 すでにタブレットの「位置」「高さ」を持つ時は、書きかえない', () => {
  const s = base();
  find(s, 'e11').見た目 = { tablet: { 位置: '自由', 置く所: { 左: 7, 上: 8 } } };
  find(s, 'e10').見た目 = { tablet: { 高さ: 90 } };
  toFree(s, 'e11', { kind: 'pc', left: 1, top: 2, boxSize: 300 });
  assert.equal(find(s, 'e11').見た目.tablet.位置, '自由');
  assert.equal(find(s, 'e10').見た目.tablet.高さ, 90);
  assert.equal(find(s, 'e10').見た目.pc.高さ, 300);
});

test('W8-3 タブレットを選んで自由にすると、その幅だけ変わる(PC の値の変化 0・タブレットは期待どおり・スマホは受け継ぐ)', () => {
  const s = base();
  find(s, 'e11').見た目 = { pc: { 幅: 200 } };
  const pcBefore = copy([find(s, 'e11').見た目.pc, find(s, 'e10').見た目 || null]);
  const r = toFree(s, 'e11', { kind: 'tablet', left: 30, top: 12, boxSize: 260 });
  assert.deepEqual(r, { ok: true });
  assert.deepEqual(find(s, 'e11').見た目, { pc: { 幅: 200 }, tablet: { 位置: '自由', 置く所: { 左: 30, 上: 12 } } });
  assert.deepEqual(find(s, 'e10').見た目, { tablet: { 高さ: 260 } });
  assert.equal(J([find(s, 'e11').見た目.pc, null]), J([pcBefore[0], null]));
  assert.equal(find(s, 'e10').見た目.pc, undefined, '箱の PC の値は増えない');
  assert.equal(PP.effectivePosition(find(s, 'e11'), 'pc'), 'flow');
  assert.equal(PP.effectivePosition(find(s, 'e11'), 'tablet'), 'free');
  assert.equal(PP.effectivePosition(find(s, 'e11'), 'phone'), 'free');
  ok(s);
  // スマホで自由にする: スマホの差分だけ
  const p = base();
  toFree(p, 'e11', { kind: 'phone', left: 3, top: 4, boxSize: 100 });
  assert.deepEqual(find(p, 'e11').見た目, { phone: { 位置: '自由', 置く所: { 左: 3, 上: 4 } } });
  assert.deepEqual(find(p, 'e10').見た目, { phone: { 高さ: 100 } });
  ok(p);
});

test('W8-3 PC が自由の物を、タブレットで自由にする(「並ぶ」の差分が消えて、PC と同じ置き方になる)', () => {
  const s = base();
  toFree(s, 'e11', { kind: 'pc', left: 40, top: 20, boxSize: 300 });
  assert.deepEqual(find(s, 'e11').見た目.tablet, { 位置: '並ぶ' });
  toFree(s, 'e11', { kind: 'tablet', left: 40, top: 20, boxSize: 260 });
  assert.equal(find(s, 'e11').見た目.tablet, undefined);
  assert.equal(find(s, 'e10').見た目.tablet.高さ, 260);
  ok(s);
});

test('toFlow: 並ぶに戻す(PC は位置を消す・タブレットの「並ぶ」も消える・置く所と箱の高さは残す)・タブレットだけ並ぶに戻す', () => {
  const s = base();
  toFree(s, 'e11', { kind: 'pc', left: 40, top: 20, boxSize: 300 });
  assert.deepEqual(toFlow(s, 'e11', { kind: 'pc' }), { ok: true });
  assert.deepEqual(find(s, 'e11').見た目, { pc: { 置く所: { 左: 40, 上: 20 } } });
  assert.equal(PP.effectivePosition(find(s, 'e11'), 'pc'), 'flow');
  ok(s);
  const t = base();
  toFree(t, 'e11', { kind: 'pc', left: 1, top: 1, boxSize: 300 });
  find(t, 'e11').見た目.tablet = {};
  toFlow(t, 'e11', { kind: 'tablet' });
  assert.deepEqual(find(t, 'e11').見た目.tablet, { 位置: '並ぶ' });
  assert.equal(PP.effectivePosition(find(t, 'e11'), 'tablet'), 'flow');
  ok(t);
});

test('toFree・toFlow の断り: いちばん外の箱・知らない物・知らない幅・数でない左・測りが無い自動の箱は、draft に 1 文字も触れない', () => {
  const s = base();
  const before = J(s);
  assert.deepEqual(toFree(s, 'e1', { kind: 'pc', left: 0, top: 0, boxSize: 100 }), { ok: false, reason: 'root' });
  assert.deepEqual(toFree(s, 'zzz', { kind: 'pc', left: 0, top: 0, boxSize: 100 }), { ok: false, reason: 'missing' });
  assert.deepEqual(toFree(s, 'e11', { kind: 'wide', left: 0, top: 0, boxSize: 100 }), { ok: false, reason: 'kind' });
  assert.deepEqual(toFree(s, 'e11', { kind: 'pc', left: NaN, top: 0, boxSize: 100 }), { ok: false, reason: 'range' });
  assert.deepEqual(toFree(s, 'e11', { kind: 'pc', left: '5', top: 0, boxSize: 100 }), { ok: false, reason: 'range' });
  assert.deepEqual(toFree(s, 'e11', { kind: 'pc', left: 0, top: 0 }), { ok: false, reason: 'box' });
  assert.deepEqual(toFree(s, 'e11', { kind: 'pc', left: 0, top: 0, boxSize: Infinity }), { ok: false, reason: 'box' });
  assert.deepEqual(toFlow(s, 'e1', { kind: 'pc' }), { ok: false, reason: 'root' });
  assert.deepEqual(toFlow(s, 'e11', { kind: 'x' }), { ok: false, reason: 'kind' });
  assert.equal(J(s), before);
  // 範囲の外の数は、範囲に丸める(左 0〜2000・上 0〜10000・箱 10〜2000)
  const t = base();
  toFree(t, 'e11', { kind: 'pc', left: -5.4, top: 99999, boxSize: 5 });
  assert.deepEqual(find(t, 'e11').見た目.pc.置く所, { 左: 0, 上: 10000 });
  assert.equal(find(t, 'e10').見た目.pc.高さ, 10);
  toFree(t, 'e12', { kind: 'pc', left: 2001, top: 1.6, boxSize: 5 });
  assert.deepEqual(find(t, 'e12').見た目.pc.置く所, { 左: 2000, 上: 2 });
  ok(t);
});

// ====================================================================
// 偽の画面と偽の骨組み(app.js の口の約束どおり)
// ====================================================================

class FEl {
  constructor(tag) { this.tag = tag; this.attrs = {}; this.children = []; this.listeners = {}; this._text = ''; this.hidden = false; this.disabled = false; this.value = ''; }
  setAttribute(k, v) { this.attrs[k] = String(v); }
  getAttribute(k) { return this.attrs[k]; }
  append(...nodes) { for (const n of nodes) this.children.push(n); }
  appendChild(n) { this.children.push(n); return n; }
  get textContent() { return this._text; }
  set textContent(v) { this._text = String(v); this.children = []; }
  set innerHTML(_v) { throw new Error('innerHTML は使わない'); }
  get innerHTML() { return ''; }
  addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); }
  fire(t, ev = {}) { for (const fn of this.listeners[t] || []) fn(ev); }
}
const fakeDoc = { createElement: (t) => new FEl(t), createElementNS: (ns, t) => new FEl(t) };
function dfs(el, fn) { fn(el); for (const c of el.children) dfs(c, fn); }
function ui(root, key) {
  let hit = null;
  dfs(root, (e) => { if (!hit && e.attrs && e.attrs['data-pp'] === key) hit = e; });
  assert.ok(hit, `data-pp=${key} が無い`);
  return hit;
}
function typeInto(input, text, { commit = true } = {}) { input.value = text; input.fire('input'); if (commit) input.fire('change'); }
function pick(select, v) { select.value = v; select.fire('change'); }

const RECTS = [ // [class, x, y, w, h]。e10 の中の e11 は箱の左上から (40, 20)
  ['e1', 0, 0, 1280, 800], ['e10', 100, 100, 600, 300], ['e11', 140, 120, 250, 40], ['e12', 140, 200, 120, 44], ['e20', 100, 420, 300, 30],
];

function setup({ site = base(), withCanvas = true } = {}) {
  const H = createHistory(site);
  const listeners = new Set();
  const emit = (e) => { for (const fn of [...listeners]) fn(e); };
  const notes = [];
  let selected = null;
  let kind = 'pc';
  let open = false;
  const surfaces = {};
  const right = {
    add(k, el) { surfaces[k] = el; },
    has: (k) => Object.hasOwn(surfaces, k),
    isOpen: () => open,
    current: () => (open ? 'look' : null),
    open() { open = true; emit({ type: 'pane', side: 'right', open: true, key: 'look' }); return true; },
    close() { if (!open) return false; open = false; emit({ type: 'pane', side: 'right', open: false, key: 'look' }); return true; },
  };
  H.subscribe((e) => { if (e.種類 !== 'close') emit({ type: 'site' }); });
  const studio = {
    site: { read: () => H.get() },
    // app.js の change と同じ
    change(fn, opt = {}) {
      const before = H.get();
      let refused = null;
      const o = {};
      if (typeof opt.group === 'string' && opt.group) o['まとめ'] = opt.group;
      const changed = H.apply((draft) => {
        const r = fn(draft);
        const next = r === undefined ? draft : r;
        const c = checkSite(next);
        if (!c.ok) { refused = c.errors; return before; }
        return next;
      }, o);
      return { ok: refused === null, changed, errors: refused || [] };
    },
    closeGroup: () => H.close(),
    undo: () => H.undo(),
    selected: () => selected,
    // app.js の select と同じ(選ぶと、右の欄に面があって閉じていれば開く)
    select(id) {
      const v = id || null;
      if (v === selected) return;
      selected = v;
      emit({ type: 'select', id: v });
      if (v && right.has('look') && !right.isOpen()) right.open();
    },
    width: () => ({ kind, px: { pc: 1280, tablet: 768, phone: 390 }[kind], zoom: 1 }),
    setWidth(k) { kind = k; emit({ type: 'width' }); },
    on: (fn) => { listeners.add(fn); return () => listeners.delete(fn); },
    notify: (text, o) => notes.push({ text, kind: o && o.kind }),
    right,
    readOnly: false,
    canvas: withCanvas ? { 測り: () => ({ rev: 1, seq: 1, items: RECTS }) } : null,
  };
  const api = mount(studio, fakeDoc);
  return { studio, H, right, notes, root: surfaces.look, api, site: () => H.get() };
}

// ---------- W12-1 ----------
test('W12-1 面は「見た目」に 1 つ・続きの入れものは studio.propsHost(面の中)・最初は右の欄が閉じている', () => {
  const t = setup();
  assert.ok(t.root, 'right.add(look) された');
  assert.equal(t.studio.propsHost, t.api.host);
  let inside = false;
  dfs(t.root, (e) => { if (e === t.studio.propsHost) inside = true; });
  assert.equal(inside, true);
  assert.equal(t.right.isOpen(), false);
  assert.equal(ui(t.root, 'group').hidden, true, '何も選んでいない時は組を出さない');
  assert.equal(ui(t.root, 'name').textContent, NAMES.look);
});

test('W12-1 3 つの場合: ① 選ぶと開く ② 閉じる印で閉じ、閉じたままなら選んでも開かない ③ 手で開き直すと、次の選びでも開いたまま', async () => {
  const t = setup();
  t.studio.select('e11');
  assert.equal(t.right.isOpen(), true, '① 選ぶと開く');
  ui(t.root, 'close').fire('click');
  assert.equal(t.right.isOpen(), false, '② 閉じる印で閉じる');
  await tick();
  t.studio.select('e20');
  assert.equal(t.right.isOpen(), false, '② 閉じたまま、選んでも開かない');
  t.studio.select(null);
  await tick();
  t.studio.select('e12');
  assert.equal(t.right.isOpen(), false, '② 選びなおしても閉じたまま');
  assert.equal(ui(t.root, 'name').textContent, NAMES.button, '閉じていても欄の中身は選んだ物に合う');
  await tick();
  t.right.open(); // 手で開き直す(選びとは関係なく)
  assert.equal(t.right.isOpen(), true);
  await tick();
  t.studio.select('e20');
  assert.equal(t.right.isOpen(), true, '③ 開き直したら、選んでも開いたまま');
  // 欄の頭の別の閉じる印(骨組みの面の外)で閉じた時も、閉じたまま
  t.right.close();
  await tick();
  t.studio.select('e11');
  assert.equal(t.right.isOpen(), false);
});

test('W12-1 頭: 種類の絵記号の名前と名前(箱・文字・ボタン・絵・問い・部品)。いちばん外の箱は位置の行を出さない', () => {
  const s = base();
  s.ページ[0].中身.子.push(
    { id: 'e30', 種類: 'image', 中身: { 絵: '', 説明: '' } },
    { id: 'e31', 種類: 'qa', 中身: { 問い: 'a', 答え: 'b' } },
  );
  const t = setup({ site: s });
  const want = { e10: NAMES.box, e11: NAMES.text, e12: NAMES.button, e30: NAMES.image, e31: NAMES.qa };
  for (const [id, name] of Object.entries(want)) {
    t.studio.select(id);
    assert.equal(ui(t.root, 'name').textContent, name, id);
    assert.equal(ui(t.root, 'group').hidden, false);
    assert.equal(ui(t.root, 'pos-row').hidden, false);
  }
  t.studio.select('e1');
  assert.equal(ui(t.root, 'name').textContent, NAMES.box);
  assert.equal(ui(t.root, 'pos-row').hidden, true);
  assert.equal(ui(t.root, 'left-row').hidden, true);
  assert.equal(ui(t.root, 'width-row').hidden, false);
});

// ---------- W12-2 ----------
const kindOf = (t, id) => PP.locate(t.site(), id).el;
// 断る文は、words.mjs の文か、words.mjs の関数に今の範囲を入れた文だけ(30 字まで)
const allWords = () => new Set([
  ...Object.values(NOTICES),
  ...[[0, 2000], [0, 10000], [10, 2000]].map((r) => NOTICE_FNS.outOfRange[0](...r)),
  NOTICE_FNS.outOfPercent[0](10, 100),
]);

test('W12-2 位置・左・上・幅・高さ・単位の 6 つが変えられる(戻す 1 回で元・打っている間は 1 回にまとまる)', () => {
  const t = setup();
  const start = J(t.site());
  t.studio.select('e11');
  // ① 位置: 自由 → 左・上は窓の測りから(箱の左上から 40・20)・箱は指定なしだったので 300px
  ui(t.root, 'pos-free').fire('click');
  let e = kindOf(t, 'e11');
  assert.deepEqual(e.見た目, { pc: { 位置: '自由', 置く所: { 左: 40, 上: 20 } }, tablet: { 位置: '並ぶ' } });
  assert.deepEqual(kindOf(t, 'e10').見た目, { pc: { 高さ: 300 }, tablet: { 高さ: '中身に合わせる' } });
  assert.equal(ui(t.root, 'pos-free').attrs['aria-pressed'], 'true');
  assert.equal(ui(t.root, 'left').value, '40');
  assert.equal(ui(t.root, 'left-row').hidden, false);
  assert.equal(t.studio.undo(), true);
  assert.equal(J(t.site()), start, '位置を自由にした 1 回の変更は、戻す 1 回で全部元(箱・タブレットの差分も)');
  ui(t.root, 'pos-free').fire('click');
  // ② 左: 打つ間(1 → 12 → 123)は 1 回にまとまる
  const stepsBefore = t.H.counts().戻せる;
  const left = ui(t.root, 'left');
  typeInto(left, '1', { commit: false });
  typeInto(left, '12', { commit: false });
  typeInto(left, '123');
  assert.equal(t.H.counts().戻せる, stepsBefore + 1, '打っている間は 1 回の変更');
  assert.deepEqual(kindOf(t, 'e11').見た目.pc.置く所, { 左: 123, 上: 20 });
  // ③ 上
  typeInto(ui(t.root, 'top'), '35');
  assert.deepEqual(kindOf(t, 'e11').見た目.pc.置く所, { 左: 123, 上: 35 });
  // ④ 幅: 単位を px にすると窓の測りの幅(250)・数を打つと 320
  pick(ui(t.root, 'width-unit'), 'px');
  assert.equal(kindOf(t, 'e11').見た目.pc.幅, 250);
  typeInto(ui(t.root, 'width-num'), '320');
  assert.equal(kindOf(t, 'e11').見た目.pc.幅, 320);
  // ⑤ 高さ: % → 打つと 50%
  pick(ui(t.root, 'height-unit'), 'percent');
  assert.equal(kindOf(t, 'e11').見た目.pc.高さ, '100%');
  typeInto(ui(t.root, 'height-num'), '50');
  assert.equal(kindOf(t, 'e11').見た目.pc.高さ, '50%');
  // ⑥ 単位: 自動・いっぱい(数の欄は隠れる)
  pick(ui(t.root, 'height-unit'), 'auto');
  assert.equal(kindOf(t, 'e11').見た目.pc.高さ, '中身に合わせる');
  assert.equal(ui(t.root, 'height-num').hidden, true);
  pick(ui(t.root, 'width-unit'), 'full');
  assert.equal(kindOf(t, 'e11').見た目.pc.幅, 'いっぱい');
  pick(ui(t.root, 'width-unit'), 'percent');
  assert.equal(kindOf(t, 'e11').見た目.pc.幅, '100%');
  ok(t.site());
  // 並ぶに戻す
  ui(t.root, 'pos-flow').fire('click');
  assert.equal(PP.effectivePosition(kindOf(t, 'e11'), 'pc'), 'flow');
  assert.equal(ui(t.root, 'left-row').hidden, true);
  ok(t.site());
});

test('W12-2 範囲の外・数でない字は断る(サイトは変わらない・断る文は words.mjs の物・欄は元の数に戻る)', () => {
  const t = setup();
  t.studio.select('e11');
  ui(t.root, 'pos-free').fire('click');
  pick(ui(t.root, 'width-unit'), 'px');
  typeInto(ui(t.root, 'width-num'), '320');
  const before = J(t.site());
  t.notes.length = 0;
  const bad = [
    ['left', '2001', NOTICE_FNS.outOfRange[0](0, 2000)],
    ['left', '-1', NOTICES.needNumber],
    ['left', 'abc', NOTICES.needNumber],
    ['left', '', NOTICES.needNumber],
    ['top', '10001', NOTICE_FNS.outOfRange[0](0, 10000)],
    ['width-num', '9', NOTICE_FNS.outOfRange[0](10, 2000)],
    ['width-num', '2001', NOTICE_FNS.outOfRange[0](10, 2000)],
    ['width-num', '1.5', NOTICES.needNumber],
    ['height-num', '', NOTICES.needNumber],
  ];
  pick(ui(t.root, 'height-unit'), 'px');
  const before2 = J(t.site());
  t.notes.length = 0;
  for (const [key, text, want] of bad) {
    const input = ui(t.root, key);
    const keep = input.value;
    typeInto(input, text);
    assert.equal(t.notes.at(-1).text, want, `${key}=「${text}」`);
    assert.equal(t.notes.at(-1).kind, 'error');
    assert.equal(input.value, keep, `${key} は元の数に戻る`);
    assert.equal(J(t.site()), before2, `${key}=「${text}」でサイトが変わった`);
  }
  // 割合の外
  pick(ui(t.root, 'width-unit'), 'percent');
  const before3 = J(t.site());
  for (const text of ['9', '101']) {
    typeInto(ui(t.root, 'width-num'), text);
    assert.equal(t.notes.at(-1).text, NOTICE_FNS.outOfPercent[0](10, 100));
  }
  assert.equal(J(t.site()), before3);
  const words = allWords();
  for (const n of t.notes) assert.ok(words.has(n.text), `断る文「${n.text}」が words.mjs に無い`);
  for (const n of t.notes) assert.ok([...n.text].length <= 30);
  assert.notEqual(before, before2); // 高さを px にした分は変わっている(確かめの足場)
  // 境目は通る
  typeInto(ui(t.root, 'width-num'), '10');
  assert.equal(kindOf(t, 'e11').見た目.pc.幅, '10%');
  pick(ui(t.root, 'width-unit'), 'px');
  typeInto(ui(t.root, 'width-num'), '2000');
  assert.equal(kindOf(t, 'e11').見た目.pc.幅, 2000);
  typeInto(ui(t.root, 'left'), '2000');
  typeInto(ui(t.root, 'top'), '10000');
  assert.deepEqual(kindOf(t, 'e11').見た目.pc.置く所, { 左: 2000, 上: 10000 });
  ok(t.site());
});

test('W12-2 全角の数字も受ける・大きすぎる数は打っている途中でも断る(小さい数は打ち終わるまで待つ)', () => {
  const t = setup();
  t.studio.select('e11');
  ui(t.root, 'pos-free').fire('click');
  t.notes.length = 0;
  typeInto(ui(t.root, 'left'), '５０');
  assert.deepEqual(kindOf(t, 'e11').見た目.pc.置く所, { 左: 50, 上: 20 });
  pick(ui(t.root, 'width-unit'), 'px');
  t.notes.length = 0;
  typeInto(ui(t.root, 'width-num'), '3', { commit: false }); // 10 より小さいが、続きを打つと直る
  assert.equal(t.notes.length, 0);
  typeInto(ui(t.root, 'width-num'), '99999', { commit: false });
  assert.equal(t.notes.at(-1).text, NOTICE_FNS.outOfRange[0](10, 2000));
});

test('W12-2 いちばん外の箱でも、幅と高さは変えられる(位置は出ない)', () => {
  const t = setup();
  t.studio.select('e1');
  pick(ui(t.root, 'height-unit'), 'px');
  typeInto(ui(t.root, 'height-num'), '700');
  assert.equal(kindOf(t, 'e1').見た目.pc.高さ, 700);
  ok(t.site());
});

test('W12-2 幅の差分: タブレットを選んで直すと、タブレットの差分だけが変わる・上の幅と同じ値にすると差分が消える・「上の幅に戻す」', () => {
  const t = setup();
  t.studio.select('e11');
  ui(t.root, 'pos-free').fire('click');
  typeInto(ui(t.root, 'left'), '50');
  const pcJson = J(kindOf(t, 'e11').見た目.pc);
  t.studio.setWidth('tablet');
  // タブレットでは「並ぶ」(守りの差分)・押す所は並ぶが押されている
  assert.equal(ui(t.root, 'pos-flow').attrs['aria-pressed'], 'true');
  assert.equal(ui(t.root, 'pos-reset').hidden, false, '上の幅と違う所には戻す印');
  // タブレットで自由にする(その幅の差分だけが変わる。PC の値の変化 0)
  ui(t.root, 'pos-free').fire('click');
  assert.equal(J(kindOf(t, 'e11').見た目.pc), pcJson, 'PC の値は変わらない');
  assert.equal(PP.effectivePosition(kindOf(t, 'e11'), 'tablet'), 'free');
  assert.deepEqual(kindOf(t, 'e11').見た目.tablet, { 置く所: { 左: 40, 上: 20 } }, '位置は PC と同じなので差分なし・置く所は PC と違うので差分');
  assert.deepEqual(PP.readSize(kindOf(t, 'e10'), 'tablet', '高さ'), { unit: 'px', n: 300, unset: false }, '箱の高さの守りはその幅に入る(PC と同じ 300 なので差分は要らない)');
  // タブレットの左だけ変える
  typeInto(ui(t.root, 'left'), '80');
  assert.deepEqual(kindOf(t, 'e11').見た目.tablet, { 置く所: { 左: 80, 上: 20 } });
  assert.equal(J(kindOf(t, 'e11').見た目.pc), pcJson);
  // 幅(タブレットだけ)
  pick(ui(t.root, 'width-unit'), 'percent');
  assert.equal(kindOf(t, 'e11').見た目.tablet.幅, '100%');
  assert.equal(kindOf(t, 'e11').見た目.pc.幅, undefined);
  assert.equal(ui(t.root, 'width-reset').hidden, false);
  ui(t.root, 'width-reset').fire('click');
  assert.equal(kindOf(t, 'e11').見た目.tablet.幅, undefined);
  // 位置を上の幅に戻す: タブレットの位置・置く所の差分が消える
  ui(t.root, 'pos-reset').fire('click');
  assert.equal(kindOf(t, 'e11').見た目.tablet, undefined);
  assert.equal(ui(t.root, 'pos-reset').hidden, true);
  ok(t.site());
});

test('W8-3(画面から) 自由にする・戻す・タブレットの自由 も、戻す 1 回で元の形', () => {
  const t = setup();
  t.studio.select('e11');
  t.studio.setWidth('tablet');
  const start = J(t.site());
  ui(t.root, 'pos-free').fire('click');
  assert.deepEqual(kindOf(t, 'e11').見た目, { tablet: { 位置: '自由', 置く所: { 左: 40, 上: 20 } } });
  assert.deepEqual(kindOf(t, 'e10').見た目, { tablet: { 高さ: 300 } });
  assert.equal(t.studio.undo(), true);
  assert.equal(J(t.site()), start);
  ui(t.root, 'pos-free').fire('click');
  const afterFree = J(t.site());
  ui(t.root, 'pos-flow').fire('click');
  assert.equal(PP.effectivePosition(kindOf(t, 'e11'), 'tablet'), 'flow');
  assert.equal(t.studio.undo(), true);
  assert.equal(J(t.site()), afterFree);
});

test('自由にできない時(窓の測りが無く箱が指定なし・いちばん外の箱)は、断って何も変えない', () => {
  const t = setup({ withCanvas: false });
  t.studio.select('e11');
  const before = J(t.site());
  ui(t.root, 'pos-free').fire('click');
  assert.equal(J(t.site()), before);
  assert.equal(t.notes.at(-1).text, NOTICES.somethingWrong);
  // 箱がもう px なら、測りが無くても左 0・上 0 で自由にできる
  const s = base();
  s.ページ[0].中身.子[0].見た目 = { pc: { 高さ: 400 } };
  const u = setup({ site: s, withCanvas: false });
  u.studio.select('e11');
  ui(u.root, 'pos-free').fire('click');
  assert.deepEqual(kindOf(u, 'e11').見た目.pc, { 位置: '自由', 置く所: { 左: 0, 上: 0 } });
});

test('読むだけの時は、押す所・欄が止まる', () => {
  const t = setup();
  t.studio.select('e11');
  t.studio.readOnly = true;
  t.api.paint();
  assert.equal(ui(t.root, 'left').disabled, true);
  assert.equal(ui(t.root, 'pos-free').disabled, true);
  assert.equal(ui(t.root, 'width-unit').disabled, true);
});

// ---------- 守りの確かめ(ソースの決まり) ----------
test('ソースの決まり: innerHTML・style 属性・style タグ・外への通信・日本語の直書き(コメントと words を除く)が無い', () => {
  const src = readFileSync(fileURLToPath(new URL('../public/v4/props-place.js', import.meta.url)), 'utf8');
  const code = src.split('\n').map((l) => l.replace(/\s\/\/.*$/, '')).filter((l) => !/^\s*(\/\/|\*)/.test(l)).join('\n');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(code));
  assert.ok(!/\.style\b|setAttribute\(\s*['"]style|<style/.test(code));
  assert.ok(!/fetch\(|XMLHttpRequest|WebSocket|import\(|eval\(|new Function/.test(code));
  assert.ok(!/[぀-ヿ㐀-䶿一-鿿]/.test(code), '日本語の直書き');
});
