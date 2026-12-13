// 単位 W14: キーの近道・右クリックの品書き・工房の中の写し(public/v4/keys.js・menu.js)
// W14-1(表の 20 行 × 期待どおり・字を打っている間・変換中は 0 件)・W14-2(11 行 = 13 の押す所が期待の命令・四隅ではみ出し 0)
// ほか: 戻す 1 回で元・id が重ならない・深さ 8 段と 300 個の断り・消した後に親を選ぶ(7-4 の 15)
// 実行: node --test tests/v4-keys.test.mjs   (本物の history.js・model.mjs に偽の骨組みをつなぐ。本物のブラウザは 出力/_tmp/ の台本)
// V4_KEYS_PUBLIC=<public の写しの道> で、写しを差しかえて動かせる(「外すと落ちる」の確かめ用)
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { createHistory } from '../public/history.js';
import { newSite, newPage, checkSite, LIMITS } from '../public/shared/model.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PUB = process.env.V4_KEYS_PUBLIC ? path.resolve(process.env.V4_KEYS_PUBLIC) : path.join(HERE, '..', 'public');
const load = (rel) => import(pathToFileURL(path.join(PUB, rel)).href);
const KEYS = await load('v4/keys.js');
const MENU = await load('v4/menu.js');
const WORDS = await load('v4/words.mjs');
const { keyToCommand, commands, KEY_ROWS, clearClip, hasClip } = KEYS;

const J = (x) => JSON.stringify(x);

// ---------- 見本のサイト ----------
// ページ p1: 根 e1 の中に 箱 e2(自由の文字 e3・並ぶ文字 e4・e5)と 文字 e6。ページ p2: 根 e20 の中に 文字 e21
function base() {
  const s = newSite('試験', { id: 'abcdefghij12', now: '2026-12-08T10:00:00+09:00' });
  s.ページ[0].中身.子 = [
    { id: 'e2', 種類: 'box', 中身: {}, 子: [
      { id: 'e3', 種類: 'text', 中身: { 字: 'あ', 見出しの段: 'p' }, 見た目: { pc: { 位置: '自由', 置く所: { 左: 40, 上: 20 }, 高さ: 200 } } },
      { id: 'e4', 種類: 'text', 中身: { 字: 'い', 見出しの段: 'p' } },
      { id: 'e5', 種類: 'text', 中身: { 字: 'う', 見出しの段: 'p' } },
    ], 見た目: { pc: { 高さ: 300 } } },
    { id: 'e6', 種類: 'text', 中身: { 字: 'え', 見出しの段: 'p' } },
  ];
  const p2 = newPage(s, 'ふたつめ');
  p2.中身 = { id: 'e20', 種類: 'box', 中身: {}, 子: [{ id: 'e21', 種類: 'text', 中身: { 字: 'お', 見出しの段: 'p' } }] };
  s.ページ.push(p2);
  return s;
}
const walk = (n, fn, d = 1) => { fn(n, d); (n.子 || []).forEach((k) => walk(k, fn, d + 1)); };
const find = (s, id) => { let f = null; for (const p of s.ページ) walk(p.中身, (n) => { if (n.id === id) f = n; }); return f; };
const parentOf = (s, id) => { let f = null; for (const p of s.ページ) walk(p.中身, (n) => { if ((n.子 || []).some((k) => k.id === id)) f = n; }); return f; };
const allIds = (s) => { const a = []; for (const p of s.ページ) walk(p.中身, (n) => a.push(n.id)); return a; };
const okSite = (s) => { const c = checkSite(s); assert.equal(c.ok, true, J(c.errors)); };
const uniqueIds = (s) => assert.equal(new Set(allIds(s)).size, allIds(s).length, `id が重なっている ${allIds(s)}`);

// 偽の骨組み: 本物の history.js につなぐ。app.js と同じく、選んだ物が消えたら選びを null にして知らせる
function makeStudio({ site = base(), kind = 'pc', readOnly = false, rects } = {}) {
  const H = createHistory(site);
  let selected = null;
  let page = 'p1';
  let width = kind;
  const ls = new Set();
  const notes = [];
  const emit = (e) => { for (const f of [...ls]) f(e); };
  const exists = (id) => !!find(H.get(), id);
  H.subscribe((ev) => {
    if (ev.種類 === 'close') return;
    if (selected && !exists(selected)) { selected = null; emit({ type: 'select', id: null }); }
    emit({ type: 'site' });
  });
  const R = rects || { e2: { x: 0, y: 0, w: 600, h: 300 }, e3: { x: 40, y: 20, w: 100, h: 30 } };
  const panes = { left: { open: false, key: null }, right: { open: false, key: null } };
  const pane = (p) => ({
    isOpen: () => p.open, current: () => (p.open ? p.key : null), close: () => { const was = p.open; p.open = false; return was; },
    open: (k) => { p.open = true; p.key = k || p.key; return true; }, toggle(k) { if (p.open && (!k || k === p.key)) { p.open = false; return false; } p.open = true; p.key = k; return true; },
    has: () => true,
  });
  const studio = {
    site: { read: () => H.get() },
    change: (fn, opt = {}) => {
      const before = H.get();
      let refused = null;
      let changed = false;
      try {
        changed = H.apply((d) => { const r = fn(d); const next = r === undefined ? d : r; const c = checkSite(next); if (!c.ok) { refused = c.errors; return before; } return next; }, opt.group ? { まとめ: opt.group } : {});
      } catch { return { ok: false, changed: false, errors: [] }; }
      return { ok: refused === null, changed, errors: refused || [] };
    },
    closeGroup: () => H.close(), undo: () => H.undo(), redo: () => H.redo(),
    selected: () => selected,
    select: (id) => { const v = id || null; if (v === selected) return; selected = v; emit({ type: 'select', id: v }); },
    page: () => page,
    selectPage: (id) => { page = id; selected = null; emit({ type: 'page', id }); emit({ type: 'select', id: null }); },
    width: () => ({ kind: width, px: 1280, zoom: 1 }),
    setWidth: (k) => { width = k; emit({ type: 'width' }); },
    get readOnly() { return readOnly; },
    notify: (t, o) => notes.push({ t, o }),
    on: (fn) => { ls.add(fn); return () => ls.delete(fn); },
    left: pane(panes.left), right: pane(panes.right),
    overlay: { stageRectOf: (id) => (R[id] ? { ...R[id] } : null) },
  };
  return { studio, H, notes, panes };
}
const undoCount = (H) => H.counts().戻せる;
// 1 回の命令が戻す 1 回で元に戻る事
function oneUndo(ctx, run) {
  const { studio, H } = ctx;
  const before = J(H.get());
  const n = undoCount(H);
  run();
  assert.equal(undoCount(H), n + 1, '積まれたのは 1 回');
  okSite(H.get());
  studio.undo();
  assert.equal(J(H.get()), before, '戻す 1 回で元');
  studio.redo();
}

// ---------- W14-1: キー → 命令 ----------
const ev = (o) => ({ key: '', code: '', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, isComposing: false, keyCode: 0, target: { tagName: 'BODY' }, ...o });
const S = { textEditing: false, hasSelection: true, hasClip: true, readOnly: false };
// 表の行 → [キーの形, 期待]。矢印の 2 行は、4 方向ずつ
const CASES = [
  [1, ev({ key: 'Escape' }), { name: 'selectParent' }],
  [2, ev({ key: 'Enter' }), { name: 'firstChild' }],
  [3, ev({ key: 'Tab' }), { name: 'nextSibling' }],
  [4, ev({ key: 'Tab', shiftKey: true }), { name: 'prevSibling' }],
  [5, ev({ key: 'Delete' }), { name: 'remove' }],
  [6, ev({ key: 'Backspace' }), { name: 'remove' }],
  [7, ev({ key: 'd', ctrlKey: true }), { name: 'duplicate' }],
  [8, ev({ key: 'c', ctrlKey: true }), { name: 'copy' }],
  [9, ev({ key: 'x', ctrlKey: true }), { name: 'cut' }],
  [10, ev({ key: 'v', ctrlKey: true }), { name: 'paste' }],
  [11, ev({ key: 'g', ctrlKey: true }), { name: 'group' }],
  [12, ev({ key: 'G', ctrlKey: true, shiftKey: true }), { name: 'ungroup' }],
  [13, ev({ key: 'ArrowLeft' }), { name: 'nudge', arg: { dx: -1, dy: 0, step: 1 } }],
  [13, ev({ key: 'ArrowRight' }), { name: 'nudge', arg: { dx: 1, dy: 0, step: 1 } }],
  [13, ev({ key: 'ArrowUp' }), { name: 'nudge', arg: { dx: 0, dy: -1, step: 1 } }],
  [13, ev({ key: 'ArrowDown' }), { name: 'nudge', arg: { dx: 0, dy: 1, step: 1 } }],
  [14, ev({ key: 'ArrowLeft', shiftKey: true }), { name: 'nudge', arg: { dx: -1, dy: 0, step: 10 } }],
  [14, ev({ key: 'ArrowRight', shiftKey: true }), { name: 'nudge', arg: { dx: 1, dy: 0, step: 10 } }],
  [14, ev({ key: 'ArrowUp', shiftKey: true }), { name: 'nudge', arg: { dx: 0, dy: -1, step: 10 } }],
  [14, ev({ key: 'ArrowDown', shiftKey: true }), { name: 'nudge', arg: { dx: 0, dy: 1, step: 10 } }],
  [15, ev({ key: 'ArrowUp', altKey: true }), { name: 'moveUp' }],
  [16, ev({ key: 'ArrowDown', altKey: true }), { name: 'moveDown' }],
  [17, ev({ key: ']', ctrlKey: true }), { name: 'front' }],
  [18, ev({ key: '[', ctrlKey: true }), { name: 'back' }],
  [19, ev({ key: '.', ctrlKey: true }), { name: 'togglePanes' }],
  ...[1, 2, 3, 4, 5].map((n) => [20, ev({ key: String(n), code: `Digit${n}`, altKey: true }), { name: 'openPane', arg: n }]),
];

test('W14-1a 表の 20 行が、それぞれ期待の命令になる(矢印は 4 方向・Alt+数字は 5 つ)', () => {
  assert.equal(KEY_ROWS.length, 20);
  assert.deepEqual(KEY_ROWS.map((r) => r.row), Array.from({ length: 20 }, (_, i) => i + 1));
  const rows = new Set();
  for (const [row, e, want] of CASES) {
    assert.deepEqual(keyToCommand(e, S), want, `行 ${row} ${J(e.key)}`);
    rows.add(row);
    assert.equal(KEY_ROWS[row - 1].name, want.name, `表の行 ${row} の名前`);
  }
  assert.equal(rows.size, 20, '20 行ぜんぶ試した');
  assert.ok(Object.keys(commands).length >= 20);
  for (const r of KEY_ROWS) assert.equal(typeof commands[r.name], 'function', r.name);
});

test('W14-1b 字の欄・窓の中で字を直している間・日本語の変換中は 0 件', () => {
  let n = 0;
  for (const [, e] of CASES) {
    for (const tag of ['INPUT', 'TEXTAREA', 'SELECT']) { assert.equal(keyToCommand({ ...e, target: { tagName: tag } }, S), null, `${tag} ${e.key}`); n++; }
    assert.equal(keyToCommand({ ...e, target: { tagName: 'DIV', isContentEditable: true } }, S), null); n++;
    assert.equal(keyToCommand(e, { ...S, textEditing: true }), null); n++;
    assert.equal(keyToCommand({ ...e, isComposing: true }, S), null); n++;
    assert.equal(keyToCommand({ ...e, keyCode: 229 }, S), null); n++;
    assert.equal(keyToCommand({ ...e, key: 'Process' }, S), null); n++;
  }
  assert.ok(n >= 25 * 7);
  assert.equal(keyToCommand(ev({ key: 'Delete' }), S) !== null, true, '字の欄の外では効く(比べ)');
});

test('W14-1c 骨組みの Ctrl+Z / Ctrl+Y・選んでいない時・見るだけ・欄の押す所の上では効かない', () => {
  for (const e of [ev({ key: 'z', ctrlKey: true }), ev({ key: 'Z', ctrlKey: true, shiftKey: true }), ev({ key: 'y', ctrlKey: true }), ev({ key: 'z', metaKey: true })]) assert.equal(keyToCommand(e, S), null, e.key);
  for (const [, e] of CASES) {
    const n = e.key;
    const free = ['.', '1', '2', '3', '4', '5'].includes(n);
    const r = keyToCommand(e, { ...S, hasSelection: false, hasClip: false });
    if (free) assert.ok(r, `選びが無くても効く: ${n}`); else assert.equal(r, null, `選びが無い: ${n}${e.ctrlKey ? ' Ctrl' : ''}`);
  }
  // Ctrl+V は、写しがある時だけ(無い時は、ブラウザの貼りつけを止めない)
  assert.equal(keyToCommand(ev({ key: 'v', ctrlKey: true }), { ...S, hasClip: false }), null);
  // 見るだけ: 変える命令は 0。選ぶ・コピー・欄の開け閉めは効く
  for (const [, e, want] of CASES) {
    const r = keyToCommand(e, { ...S, readOnly: true });
    const keeps = ['selectParent', 'firstChild', 'nextSibling', 'prevSibling', 'copy', 'togglePanes', 'openPane'].includes(want.name);
    assert.equal(r !== null, keeps, `見るだけ ${want.name}`);
  }
  // 欄の押す所に的がある時、Enter・Tab・矢印は欄のもの
  for (const k of ['Enter', 'Tab', 'ArrowLeft']) assert.equal(keyToCommand(ev({ key: k, target: { tagName: 'BUTTON' } }), S), null, k);
  assert.ok(keyToCommand(ev({ key: 'Delete', target: { tagName: 'BUTTON' } }), S), '消すは、押す所に的があっても効く');
});

test('W14-1d 本物の流れ: document の keydown → 命令。字を直している間は、何も変わらない', () => {
  const ctx = makeStudio();
  const map = new Map();
  const doc = { addEventListener: (t, f) => map.set(t, f), removeEventListener: (t) => map.delete(t) };
  const off = KEYS.mount(ctx.studio, doc);
  const fire = (o) => { const e = { ...ev(o), prevented: false, preventDefault() { this.prevented = true; } }; map.get('keydown')(e); return e; };
  ctx.studio.select('e4');
  const n = undoCount(ctx.H);
  ctx.studio.textEditing = true;
  assert.equal(fire({ key: 'Delete' }).prevented, false);
  assert.ok(find(ctx.H.get(), 'e4'));
  ctx.studio.textEditing = false;
  assert.equal(fire({ key: 'Delete', defaultPrevented: true }).prevented, false, '先に受けた物があれば(引いている間の Esc など)効かない');
  assert.ok(find(ctx.H.get(), 'e4'));
  const e = fire({ key: 'Delete' });
  assert.equal(e.prevented, true);
  assert.equal(find(ctx.H.get(), 'e4'), null);
  assert.equal(undoCount(ctx.H), n + 1);
  assert.equal(ctx.studio.selected(), 'e2');
  assert.equal(typeof ctx.studio.commands.remove, 'function');
  off();
  assert.equal(map.size, 0);
});

// ---------- 命令 ----------
test('W14-1e 消す: 戻す 1 回で元・親を選ぶ・根は消せない', () => {
  const ctx = makeStudio();
  ctx.studio.select('e4');
  oneUndo(ctx, () => { const r = commands.remove(ctx.studio); assert.equal(r.ok && r.changed, true); assert.equal(find(ctx.H.get(), 'e4'), null); });
  ctx.studio.select('e1');
  assert.equal(commands.remove(ctx.studio).ok, false);
  assert.ok(find(ctx.H.get(), 'e1'));
});

test('W14-1f 複製: 戻す 1 回で元・id が重ならない・すぐ後ろに入り、複製を選ぶ・箱は中身ごと', () => {
  const ctx = makeStudio();
  ctx.studio.select('e2');
  oneUndo(ctx, () => {
    commands.duplicate(ctx.studio);
    const kids = ctx.H.get().ページ[0].中身.子;
    assert.equal(kids.length, 3);
    assert.equal(kids[0].id, 'e2');
    assert.notEqual(kids[1].id, 'e2');
    assert.equal(kids[1].子.length, 3);
    assert.equal(ctx.studio.selected(), kids[1].id);
    uniqueIds(ctx.H.get());
  });
});

test('W14-1g コピー・貼りつけ・切り取り: id を振り直す・別の幅・別のページにも貼れる・写しは OS のクリップボードを使わない', () => {
  clearClip();
  const ctx = makeStudio();
  ctx.studio.select('e2');
  assert.equal(commands.copy(ctx.studio).ok, true);
  assert.equal(hasClip(), true);
  ctx.studio.select('e6');
  oneUndo(ctx, () => {
    commands.paste(ctx.studio);
    const kids = ctx.H.get().ページ[0].中身.子;
    assert.equal(kids.length, 3);
    assert.equal(kids[2].子.length, 3, 'e6 の後ろに貼る');
    uniqueIds(ctx.H.get());
    assert.equal(ctx.studio.selected(), kids[2].id);
  });
  // 箱を選んで貼ると、その中の最後
  ctx.studio.select('e2');
  commands.paste(ctx.studio);
  assert.equal(find(ctx.H.get(), 'e2').子.length, 4);
  uniqueIds(ctx.H.get());
  // 別の幅・別のページ
  ctx.studio.setWidth('phone');
  ctx.studio.selectPage('p2');
  ctx.studio.select('e21');
  const n = allIds(ctx.H.get()).length;
  commands.paste(ctx.studio);
  assert.equal(allIds(ctx.H.get()).length, n + 4);
  uniqueIds(ctx.H.get());
  okSite(ctx.H.get());
  // 切り取り: 消えて、貼ると戻る
  clearClip();
  ctx.studio.select('e21');
  oneUndo(ctx, () => { commands.cut(ctx.studio); assert.equal(hasClip(), true); assert.equal(find(ctx.H.get(), 'e21'), null); });
  // 写しが無ければ、貼れない
  clearClip();
  assert.equal(commands.paste(ctx.studio).ok, false);
});

test('W14-1h 貼りつけ: 深さ 8 段を超える・300 個を超える時は断り、何も変えない', () => {
  clearClip();
  // 深さ: 根(1)から箱を 6 つ入れ子(深さ 7)にして、その中の箱へ「高さ 3 の写し」を貼ると 7+3 > 8
  const s = newSite('深い', { id: 'abcdefghij12', now: '2026-12-08T10:00:00+09:00' });
  let cur = s.ページ[0].中身;
  for (let i = 2; i <= 7; i++) { const b = { id: `e${i}`, 種類: 'box', 中身: {}, 子: [] }; cur.子.push(b); cur = b; }
  okSite(s);
  const deep = makeStudio({ site: s });
  const clipSite = { id: 'ex', 種類: 'box', 中身: {}, 子: [{ id: 'ey', 種類: 'box', 中身: {}, 子: [{ id: 'ez', 種類: 'text', 中身: { 字: 'あ', 見出しの段: 'p' } }] }] };
  const holder = makeStudio({ site: (() => { const t = newSite('x', { id: 'abcdefghij13', now: '2026-12-08T10:00:00+09:00' }); t.ページ[0].中身.子 = [clipSite]; return t; })() });
  holder.studio.select('ex');
  commands.copy(holder.studio);
  deep.studio.select('e7');
  const before = J(deep.H.get());
  const r = commands.paste(deep.studio);
  assert.equal(r.ok, false);
  assert.equal(r.reason, 'tooDeep');
  assert.equal(J(deep.H.get()), before);
  assert.equal(undoCount(deep.H), 0);
  assert.equal(deep.notes.at(-1).t, WORDS.NOTICES.tooDeep);
  // 高さ 1 の写しなら、同じ所へ貼れる(8 段ちょうど)
  holder.studio.select('ez');
  commands.copy(holder.studio);
  assert.equal(commands.paste(deep.studio).ok, true);
  okSite(deep.H.get());
  // 個数: 根 + 299 個 = 300。ここへ 1 つ足すと 301
  const t = newSite('多い', { id: 'abcdefghij12', now: '2026-12-08T10:00:00+09:00' });
  for (let i = 2; i <= 300; i++) t.ページ[0].中身.子.push({ id: `e${i}`, 種類: 'text', 中身: { 字: 'あ', 見出しの段: 'p' } });
  okSite(t);
  assert.equal(LIMITS.要素数, 300);
  const many = makeStudio({ site: t });
  many.studio.select('e2');
  commands.copy(many.studio);
  const b2 = J(many.H.get());
  assert.equal(commands.paste(many.studio).reason, 'tooMany');
  assert.equal(commands.duplicate(many.studio).reason, 'tooMany');
  assert.equal(commands.group(many.studio).reason, 'tooMany');
  assert.equal(J(many.H.get()), b2);
  assert.equal(many.notes.filter((x) => x.o && x.o.kind === 'error').length, 3);
  clearClip();
});

test('W14-1i 箱で包む・包みを解く: 戻す 1 回で元・自由の物は包みの箱が場所を引き継ぐ', () => {
  const ctx = makeStudio();
  ctx.studio.select('e4');
  oneUndo(ctx, () => {
    commands.group(ctx.studio);
    const box = ctx.studio.selected();
    assert.notEqual(box, 'e4');
    assert.equal(parentOf(ctx.H.get(), 'e4').id, box);
    assert.equal(find(ctx.H.get(), box).種類, 'box');
    assert.deepEqual(find(ctx.H.get(), 'e2').子.map((k) => k.id), ['e3', box, 'e5']);
    uniqueIds(ctx.H.get());
  });
  // 自由の e3 を包む
  ctx.studio.select('e3');
  commands.group(ctx.studio);
  const b = find(ctx.H.get(), ctx.studio.selected());
  assert.equal(b.見た目.pc.位置, '自由');
  assert.deepEqual(b.見た目.pc.置く所, { 左: 40, 上: 20 });
  assert.equal(find(ctx.H.get(), 'e3').見た目?.pc?.位置, undefined);
  // 解く: 箱が消えて、子が同じ所に並ぶ
  oneUndo(ctx, () => {
    const id = ctx.studio.selected();
    commands.ungroup(ctx.studio);
    assert.equal(find(ctx.H.get(), id), null);
    assert.equal(ctx.studio.selected(), 'e3');
  });
  // 文字は解けない・根は包めない
  ctx.studio.select('e6');
  assert.equal(commands.ungroup(ctx.studio).ok, false);
  ctx.studio.select('e1');
  assert.equal(commands.group(ctx.studio).ok, false);
});

test('W14-1j 矢印: 自由の物は左・上を 1 / 10・並ぶ物はずらすを 1 / 10・端で止まる・戻す 1 回で元', () => {
  const ctx = makeStudio();
  ctx.studio.select('e3');
  const pos = () => find(ctx.H.get(), 'e3').見た目.pc.置く所;
  oneUndo(ctx, () => { commands.nudge(ctx.studio, { dx: 1, dy: 0, step: 1 }); assert.deepEqual(pos(), { 左: 41, 上: 20 }); });
  oneUndo(ctx, () => { commands.nudge(ctx.studio, { dx: 0, dy: 1, step: 10 }); assert.deepEqual(pos(), { 左: 41, 上: 30 }); });
  assert.equal(find(ctx.H.get(), 'e3').見た目.pc.高さ, 200, '自由の物の高さは変えない');
  // 端: 左 0 のとき、さらに左へ
  for (let i = 0; i < 5; i++) commands.nudge(ctx.studio, { dx: -1, dy: 0, step: 10 });
  assert.equal(pos().左, 0);
  const n = undoCount(ctx.H);
  assert.equal(commands.nudge(ctx.studio, { dx: -1, dy: 0, step: 1 }).changed, false);
  assert.equal(undoCount(ctx.H), n, '動かなければ積まない');
  // 並ぶ物
  ctx.studio.select('e4');
  const sh = () => find(ctx.H.get(), 'e4').見た目.pc.ずらす;
  oneUndo(ctx, () => { commands.nudge(ctx.studio, { dx: 1, dy: 0, step: 10 }); assert.equal(sh().横, 10); });
  oneUndo(ctx, () => { commands.nudge(ctx.studio, { dx: 0, dy: -1, step: 1 }); assert.equal(sh().縦, -1); });
  // 範囲の外(400 を超える)は断り、変えない
  for (let i = 0; i < 40; i++) commands.nudge(ctx.studio, { dx: 1, dy: 0, step: 10 });
  assert.equal(sh().横, LIMITS.ずらし);
  const m = undoCount(ctx.H);
  assert.equal(commands.nudge(ctx.studio, { dx: 1, dy: 0, step: 1 }).ok, false);
  assert.equal(undoCount(ctx.H), m);
  // 根は動かない
  ctx.studio.select('e1');
  assert.equal(commands.nudge(ctx.studio, { dx: 1, dy: 0, step: 1 }).ok, false);
});

test('W14-1k 手前へ・奥へ(重なり ±1・範囲で止まる)と 上へ・下へ(並びの順)', () => {
  const ctx = makeStudio();
  ctx.studio.select('e4');
  const z = () => (find(ctx.H.get(), 'e4').見た目?.pc?.ずらす?.重なり ?? 0);
  oneUndo(ctx, () => { commands.front(ctx.studio); assert.equal(z(), 1); });
  oneUndo(ctx, () => { commands.back(ctx.studio); assert.equal(z(), 0); });
  commands.back(ctx.studio); assert.equal(z(), -1);
  commands.front(ctx.studio); commands.front(ctx.studio); assert.equal(z(), 1);
  commands.back(ctx.studio);
  for (let i = 0; i < LIMITS.重なり + 3; i++) commands.front(ctx.studio);
  assert.equal(z(), LIMITS.重なり);
  const kids = () => find(ctx.H.get(), 'e2').子.map((k) => k.id);
  oneUndo(ctx, () => { commands.moveUp(ctx.studio); assert.deepEqual(kids(), ['e4', 'e3', 'e5']); });
  oneUndo(ctx, () => { commands.moveDown(ctx.studio); assert.deepEqual(kids(), ['e3', 'e4', 'e5']); }); // 直前の「上へ」は戻していないので、e4 が先頭から 1 つ下へ
  ctx.studio.select('e3');
  assert.equal(commands.moveUp(ctx.studio).ok, false, '先頭の上へは動かない');
  ctx.studio.select('e5');
  assert.equal(commands.moveDown(ctx.studio).ok, false, '最後の下へは動かない');
});

test('W14-1l 選ぶ: 親を選ぶ(根で選びをやめる)・最初の子・となり', () => {
  const ctx = makeStudio();
  const { studio } = ctx;
  studio.select('e4');
  commands.selectParent(studio); assert.equal(studio.selected(), 'e2');
  commands.selectParent(studio); assert.equal(studio.selected(), 'e1');
  commands.selectParent(studio); assert.equal(studio.selected(), null);
  studio.select('e2');
  commands.firstChild(studio); assert.equal(studio.selected(), 'e3');
  commands.nextSibling(studio); assert.equal(studio.selected(), 'e4');
  commands.nextSibling(studio); assert.equal(studio.selected(), 'e5');
  assert.equal(commands.nextSibling(studio).ok, false); assert.equal(studio.selected(), 'e5');
  commands.prevSibling(studio); assert.equal(studio.selected(), 'e4');
  studio.select('e6');
  assert.equal(commands.firstChild(studio).ok, false);
});

test('W14-1m 欄の開け閉め: Ctrl+. で出す/しまう・Alt+1〜5 で左の 5 つ', () => {
  const ctx = makeStudio();
  const { studio, panes } = ctx;
  studio.left.open('layers'); studio.right.open('look');
  commands.togglePanes(studio);
  assert.deepEqual([panes.left.open, panes.right.open], [false, false]);
  commands.togglePanes(studio);
  assert.deepEqual([panes.left.open, panes.right.open, panes.left.key, panes.right.key], [true, true, 'layers', 'look']);
  const want = ['add', 'pages', 'layers', 'assets', 'templates'];
  want.forEach((k, i) => { studio.left.close(); commands.openPane(studio, i + 1); assert.equal(panes.left.key, k); assert.equal(panes.left.open, true); });
});

test('W14-1n 消した後・戻した後に選んでいる物: 残っていればその物・消えていれば親(7-4 の 15)', () => {
  const ctx = makeStudio();
  const off = KEYS.mount(ctx.studio, { addEventListener() {}, removeEventListener() {} });
  const { studio } = ctx;
  studio.select('e4');
  // 複製を選んでいる時に「戻す」: 複製が消えるので、親を選ぶ
  commands.duplicate(studio);
  const copyId = studio.selected();
  assert.notEqual(copyId, 'e4');
  studio.undo();
  assert.equal(find(ctx.H.get(), copyId), null);
  assert.equal(studio.selected(), 'e2');
  // 残っている物を選んでいる時は、そのまま
  studio.select('e4');
  commands.duplicate(studio);
  studio.select('e4');
  studio.undo();
  assert.equal(studio.selected(), 'e4');
  // 入れ子が 2 段消えるとき(貼った箱の中の物を選んで戻す)は、残っている先祖まで上がる
  studio.redo();
  studio.select('e2');
  clearClip();
  commands.copy(studio);
  studio.select('e6');
  commands.paste(studio);
  const pasted = studio.selected();
  const inner = find(ctx.H.get(), pasted).子[0].id;
  studio.select(inner);
  studio.undo();
  assert.equal(find(ctx.H.get(), pasted), null);
  assert.equal(studio.selected(), 'e1');
  // 何も無い所を押して選びをやめた時は、親を選ばない
  studio.select('e4');
  studio.select(null);
  assert.equal(studio.selected(), null);
  // 消す
  studio.select('e5');
  commands.remove(studio);
  assert.equal(studio.selected(), 'e2');
  studio.undo();
  assert.equal(studio.selected(), 'e2');
  clearClip();
  off();
});

// ---------- W14-2: 右クリックの品書き ----------
test('W14-2a 品書きは 12 行・14 の押す所(第 4 版 11 章で「部品として保存」を足した)。ぜんぶ keys.js の命令で、名前と近道の字が words.mjs のもの', () => {
  assert.equal(MENU.MENU_ROWS.length, 12);
  const cells = MENU.MENU_ROWS.flat();
  assert.equal(cells.length, 14);
  assert.deepEqual(MENU.MENU_ROWS.map((r) => r.map((c) => c.cmd)), [
    ['duplicate'], ['copy'], ['cut'], ['paste'], ['remove'], ['group'], ['ungroup'], ['saveComp'], ['place'],
    ['front', 'back'], ['moveUp', 'moveDown'], ['selectParent'],
  ]);
  const ctx = makeStudio();
  ctx.studio.select('e4');
  const st = MENU.menuState(ctx.studio);
  assert.equal(st.rows.length, 12);
  const flat = st.rows.flat();
  assert.deepEqual(flat.map((c) => c.cmd), ['duplicate', 'copy', 'cut', 'paste', 'remove', 'group', 'ungroup', 'saveComp', 'toFree', 'front', 'back', 'moveUp', 'moveDown', 'selectParent']);
  for (const c of flat) {
    assert.equal(typeof commands[c.cmd], 'function', c.cmd);
    assert.ok(WORDS.NAMES[c.name] || (c.cmd === 'saveComp' && WORDS.NOTICES[c.name]), `名前 ${c.name}`);
    assert.ok(WORDS.PROVISIONAL[c.icon] || c.cmd === 'saveComp', `絵記号 ${c.icon}`);
    if (c.keys) assert.ok(WORDS.KEYS[c.keys], `近道の字 ${c.keys}`);
  }
  // 近道の字を、本当のキーに直すと、同じ命令になる(品書きと近道が食い違わない)
  const toEvent = (text) => {
    const parts = text.split('+');
    const k = parts.pop();
    const e = ev({ ctrlKey: parts.includes('Ctrl'), shiftKey: parts.includes('Shift'), altKey: parts.includes('Alt') });
    e.key = { Esc: 'Escape', '↑': 'ArrowUp', '↓': 'ArrowDown' }[k] || (k.length === 1 ? k.toLowerCase() : k);
    return e;
  };
  for (const c of flat.filter((x) => x.keys)) {
    const r = keyToCommand(toEvent(WORDS.KEYS[c.keys]), S);
    assert.ok(r, `${c.cmd} の近道 ${WORDS.KEYS[c.keys]}`);
    assert.equal(r.name, c.cmd, `${c.cmd} の近道は、同じ名前の命令になる`);
  }
  assert.equal(flat.filter((x) => x.keys).length, 12, '近道の字を持つ押す所は 12(自由に置く / 並びに戻すと、部品として保存は字が無い)');
  // 「自由に置く / 並びに戻す」は、今の置き方で入れかわる
  ctx.studio.select('e3');
  const free = MENU.menuState(ctx.studio).rows[8][0];
  assert.deepEqual([free.cmd, free.name], ['toFlow', 'backToFlow']);
});

test('W14-2b 使えない行はうすく(押せない)する: 根・先頭と最後・箱でない物・写しが無い時・見るだけ', () => {
  clearClip();
  const en = (studio) => Object.fromEntries(MENU.menuState(studio).rows.flat().map((c) => [c.cmd, c.enabled]));
  const ctx = makeStudio();
  ctx.studio.select('e1');
  const root = en(ctx.studio);
  for (const k of ['duplicate', 'copy', 'cut', 'paste', 'remove', 'group', 'ungroup', 'saveComp', 'toFree', 'front', 'back', 'moveUp', 'moveDown', 'selectParent']) assert.equal(root[k], false, `根の ${k}`);
  ctx.studio.select('e4');
  const mid = en(ctx.studio);
  assert.equal(mid.paste, false, '写しが無い');
  assert.equal(mid.ungroup, false, '文字は解けない');
  for (const k of ['duplicate', 'copy', 'cut', 'remove', 'group', 'toFree', 'front', 'back', 'moveUp', 'moveDown', 'selectParent']) assert.equal(mid[k], true, k);
  commands.copy(ctx.studio);
  assert.equal(en(ctx.studio).paste, true);
  ctx.studio.select('e3');
  assert.equal(en(ctx.studio).moveUp, false, '先頭');
  ctx.studio.select('e5');
  assert.equal(en(ctx.studio).moveDown, false, '最後');
  ctx.studio.select('e2');
  assert.equal(en(ctx.studio).ungroup, true, '子のある箱は解ける');
  const ro = makeStudio({ readOnly: true });
  ro.studio.select('e4');
  const r = en(ro.studio);
  assert.deepEqual(Object.keys(r).filter((k) => r[k]).sort(), ['copy', 'selectParent']);
  clearClip();
});

test('W14-2c 品書きの 13 の押す所を命令で押す: どれも期待どおりに変わり、戻す 1 回で元', () => {
  clearClip();
  const seed = makeStudio();
  seed.studio.select('e4');
  commands.copy(seed.studio);
  let ctx = null; let studio = null; let H = null;
  const cases = [
    ['e4', 'duplicate', () => assert.equal(find(H.get(), 'e2').子.length, 4)],
    ['e4', 'cut', () => assert.equal(find(H.get(), 'e4'), null)],
    ['e6', 'paste', () => assert.equal(H.get().ページ[0].中身.子.length, 3)],
    ['e4', 'remove', () => assert.equal(find(H.get(), 'e4'), null)],
    ['e4', 'group', () => assert.equal(find(H.get(), 'e2').子.length, 3)],
    ['e2', 'ungroup', () => assert.equal(H.get().ページ[0].中身.子.length, 4)],
    ['e4', 'toFree', () => assert.equal(find(H.get(), 'e4').見た目.pc.位置, '自由')],
    ['e3', 'toFlow', () => assert.equal(find(H.get(), 'e3').見た目?.pc?.位置, undefined)],
    ['e4', 'front', () => assert.equal(find(H.get(), 'e4').見た目.pc.ずらす.重なり, 1)],
    ['e4', 'back', () => assert.equal(find(H.get(), 'e4').見た目.pc.ずらす.重なり, -1)],
    ['e4', 'moveUp', () => assert.deepEqual(find(H.get(), 'e2').子.map((k) => k.id), ['e4', 'e3', 'e5'])],
    ['e4', 'moveDown', () => assert.deepEqual(find(H.get(), 'e2').子.map((k) => k.id), ['e3', 'e5', 'e4'])],
  ];
  for (const [id, cmd, check] of cases) {
    ctx = makeStudio(); studio = ctx.studio; H = ctx.H;
    studio.select(id);
    oneUndo(ctx, () => { const r = commands[cmd](studio); assert.equal(r.ok, true, cmd); check(); });
  }
  studio.select('e4');
  commands.selectParent(studio);
  assert.equal(studio.selected(), 'e2');
  assert.equal(cases.length, 12, '12 + 親を選ぶ = 13');
  clearClip();
});

test('W14-2d 自由に置く / 並びに戻す: 位置と左・上・箱の高さが 1 回の変更・タブレットの差分も入る', () => {
  const ctx = makeStudio({ rects: { e2: { x: 0, y: 0, w: 600, h: 300 }, e4: { x: 15, y: 45, w: 100, h: 30 } } });
  ctx.studio.select('e4');
  oneUndo(ctx, () => {
    commands.toFree(ctx.studio);
    const e4 = find(ctx.H.get(), 'e4');
    assert.deepEqual([e4.見た目.pc.位置, e4.見た目.pc.置く所, e4.見た目.tablet.位置], ['自由', { 左: 15, 上: 45 }, '並ぶ']);
  });
});

test('W14-2e 品書きの場所: 四隅・真ん中・どの大きさでも画面の外にはみ出さない', () => {
  const sizes = [[1280, 720], [1024, 600], [800, 480], [390, 700]];
  const menus = [[320, 500], [340, 520], [320, 380], [600, 900]];
  let n = 0;
  for (const [vw, vh] of sizes) for (const [w, h] of menus) {
    const pts = [[0, 0], [vw, 0], [0, vh], [vw, vh], [Math.floor(vw / 2), Math.floor(vh / 2)], [vw - 1, 1], [1, vh - 1]];
    for (const [x, y] of pts) {
      const p = MENU.placeMenu(x, y, w, h, vw, vh);
      assert.ok(p.left >= 0 && p.top >= 0, `${vw}x${vh} 点 ${x},${y} 左上 ${J(p)}`);
      assert.ok(p.left + p.w <= vw, `${vw}x${vh} 点 ${x},${y} 右 ${J(p)}`);
      assert.ok(p.top + p.h <= vh, `${vw}x${vh} 点 ${x},${y} 下 ${J(p)}`);
      n++;
    }
  }
  assert.equal(n, 4 * 4 * 7);
  // 入る時は点のそば: 右下に入るなら点のまま・入らなければ左へ・上へ
  assert.deepEqual(MENU.placeMenu(100, 100, 320, 500, 1280, 720), { left: 100, top: 100, h: 500, w: 320 });
  assert.equal(MENU.placeMenu(1200, 100, 320, 500, 1280, 720).left, 1200 - 320);
  assert.equal(MENU.placeMenu(100, 700, 320, 500, 1280, 720).top, 700 - 500);
});

// ====================================================================
// 区切り B のコード点検の直し(中 1・3・4・5・7)
// ====================================================================
const NOTICES = WORDS.NOTICES;
const NOTICE_FNS = WORDS.NOTICE_FNS;
const lk = (id, 箱) => ({ id, 種類: 'text', 中身: { 字: 'へ', 見出しの段: 'p', リンク: { 箱 } } });
const linkOf = (s, id) => { const n = find(s, id); return n && n.中身 ? n.中身.リンク : undefined; };
function linked() { // e8 → e3(箱 e2 の中)・e9 → e6(箱の外)
  const s = base();
  s.ページ[0].中身.子.push(lk('e8', 'e3'), lk('e9', 'e6'));
  return s;
}
const lastNote = (ctx) => (ctx.notes.length ? ctx.notes[ctx.notes.length - 1].t : null);

test('点検 中 1a 消す: その箱(と中の物)を指すリンクは外れ、数を知らせる・自分の中のリンクは数えない・戻すとリンクも戻る', () => {
  const ctx = makeStudio({ site: linked() });
  ctx.studio.select('e2');
  const before = J(ctx.H.get());
  assert.equal(commands.remove(ctx.studio).ok, true);
  assert.equal(linkOf(ctx.H.get(), 'e8'), undefined, '消えた箱の中の物を指すリンクは外れる');
  assert.deepEqual(linkOf(ctx.H.get(), 'e9'), { 箱: 'e6' }, 'ほかのリンクはそのまま');
  assert.equal(lastNote(ctx), NOTICE_FNS.linkCut[0](1));
  assert.equal(ctx.studio.undo(), true);
  assert.equal(J(ctx.H.get()), before, '戻す 1 回で、リンクも戻る');
  assert.deepEqual(linkOf(ctx.H.get(), 'e8'), { 箱: 'e3' });
  // 箱の中どうしのリンクだけなら、数えない・知らせない
  const t = makeStudio({ site: (() => { const s = base(); find(s, 'e4').中身.リンク = { 箱: 'e2' }; return s; })() });
  t.studio.select('e2');
  commands.remove(t.studio);
  assert.equal(t.notes.length, 0, '自分の中のリンクは数えない');
  // リンクが無ければ知らせない
  const u = makeStudio();
  u.studio.select('e4');
  commands.remove(u.studio);
  assert.equal(u.notes.length, 0);
});

test('点検 中 1b 切り取り: 消す時と同じにリンクが外れる。写しの中のリンクは貼ると生きる', () => {
  clearClip();
  const s = base();
  find(s, 'e5').中身.リンク = { 箱: 'e3' }; // 箱の中どうし
  s.ページ[0].中身.子.push(lk('e8', 'e3'));
  const ctx = makeStudio({ site: s });
  ctx.studio.select('e2');
  oneUndo(ctx, () => {
    assert.equal(commands.cut(ctx.studio).ok, true);
    assert.equal(linkOf(ctx.H.get(), 'e8'), undefined);
    assert.equal(lastNote(ctx), NOTICE_FNS.linkCut[0](1));
  });
  ctx.studio.select('e6');
  assert.equal(commands.paste(ctx.studio).ok, true);
  const kids = ctx.H.get().ページ[0].中身.子;
  assert.deepEqual(kids.map((k) => k.id).slice(0, 1), ['e6']);
  const pasted = kids[1]; // e6 の次
  assert.equal(pasted.子.length, 3);
  assert.deepEqual(pasted.子[2].中身.リンク, { 箱: pasted.子[0].id }, '写しの中どうしのリンクは、新しい id に付けかわる');
  assert.equal(linkOf(ctx.H.get(), 'e8'), undefined, '外れたリンクは、貼っても戻らない');
  okSite(ctx.H.get());
});

test('点検 中 1c 複製・貼りつけ(同じページ): 写しの中どうしのリンクは新しい id へ・外を指すリンクはそのまま', () => {
  clearClip();
  const s = base();
  find(s, 'e5').中身.リンク = { 箱: 'e3' }; // 中どうし
  find(s, 'e4').中身.リンク = { 箱: 'e6' }; // 外
  const ctx = makeStudio({ site: s });
  ctx.studio.select('e2');
  commands.duplicate(ctx.studio);
  let kids = ctx.H.get().ページ[0].中身.子;
  const dup = kids[1];
  assert.deepEqual(dup.子[2].中身.リンク, { 箱: dup.子[0].id });
  assert.notEqual(dup.子[0].id, 'e3');
  assert.deepEqual(dup.子[1].中身.リンク, { 箱: 'e6' }, '外を指すリンクはそのまま');
  assert.deepEqual(linkOf(ctx.H.get(), 'e5'), { 箱: 'e3' }, '元は変わらない');
  assert.equal(ctx.notes.length, 0);
  // 貼りつけ(同じページ)も同じ
  ctx.studio.select('e2');
  commands.copy(ctx.studio);
  ctx.notes.length = 0;
  ctx.studio.select('e6');
  commands.paste(ctx.studio);
  kids = ctx.H.get().ページ[0].中身.子;
  const pst = kids[kids.length - 1];
  assert.deepEqual(pst.子[2].中身.リンク, { 箱: pst.子[0].id });
  assert.deepEqual(pst.子[1].中身.リンク, { 箱: 'e6' });
  assert.equal(ctx.notes.length, 0);
  uniqueIds(ctx.H.get());
  okSite(ctx.H.get());
});

test('点検 中 1d 別のページへ貼る: そのページに無い箱を指すリンクは外れ、数を知らせる。中どうしは付けかわる', () => {
  clearClip();
  const s = base();
  find(s, 'e5').中身.リンク = { 箱: 'e3' };
  find(s, 'e4').中身.リンク = { 箱: 'e6' };
  const ctx = makeStudio({ site: s });
  ctx.studio.select('e2');
  commands.copy(ctx.studio);
  ctx.studio.selectPage('p2');
  ctx.studio.select('e21');
  ctx.notes.length = 0;
  oneUndo(ctx, () => {
    assert.equal(commands.paste(ctx.studio).ok, true);
    const root = ctx.H.get().ページ[1].中身;
    const pst = root.子[root.子.length - 1];
    assert.equal(pst.子[1].中身.リンク, undefined, 'p2 に e6 は無いので、リンクは外れる');
    assert.deepEqual(pst.子[2].中身.リンク, { 箱: pst.子[0].id });
    assert.equal(lastNote(ctx), NOTICE_FNS.linkCut[0](1));
  });
  // p2 にある箱を指すリンクは、そのまま
  const s2 = base();
  find(s2, 'e4').中身.リンク = { 箱: 'e20' };
  const c2 = makeStudio({ site: s2 });
  c2.studio.select('e2');
  commands.copy(c2.studio);
  c2.studio.selectPage('p2');
  c2.studio.select('e21');
  commands.paste(c2.studio);
  const r2 = c2.H.get().ページ[1].中身;
  assert.deepEqual(r2.子[r2.子.length - 1].子[1].中身.リンク, { 箱: 'e20' });
});

test('点検 中 5 切り取り → 貼りつけ: 貼ると、選んでいる物の次(箱を選んでいる時は、その箱の最後)に、元の中身で入る', () => {
  clearClip();
  const ctx = makeStudio();
  ctx.studio.select('e4');
  assert.equal(commands.cut(ctx.studio).ok, true);
  assert.deepEqual(find(ctx.H.get(), 'e2').子.map((k) => k.id), ['e3', 'e5']);
  assert.equal(ctx.studio.selected(), 'e2', '切ったあとは親(箱)を選ぶ');
  // 箱 e2 を選んで貼る = e2 の中の最後
  assert.equal(commands.paste(ctx.studio).ok, true);
  let e2 = find(ctx.H.get(), 'e2');
  assert.equal(e2.子.length, 3);
  assert.deepEqual(e2.子.slice(0, 2).map((k) => k.id), ['e3', 'e5']);
  const a = e2.子[2];
  assert.equal(a.中身.字, 'い', '切った物の中身');
  assert.equal(parentOf(ctx.H.get(), a.id).id, 'e2');
  assert.equal(ctx.studio.selected(), a.id);
  // 箱でない物(e6=根の 2 番目)を選んで貼る = その次(根の 3 番目)
  ctx.studio.select('e6');
  assert.equal(commands.paste(ctx.studio).ok, true);
  const rootKids = ctx.H.get().ページ[0].中身.子;
  assert.deepEqual(rootKids.slice(0, 2).map((k) => k.id), ['e2', 'e6']);
  assert.equal(rootKids.length, 3);
  assert.equal(rootKids[2].中身.字, 'い');
  assert.equal(parentOf(ctx.H.get(), rootKids[2].id).id, 'e1');
  uniqueIds(ctx.H.get());
  okSite(ctx.H.get());
  // 戻す 1 回で、貼る前
  ctx.studio.undo();
  assert.equal(ctx.H.get().ページ[0].中身.子.length, 2);
});

test('点検 中 3 矢印の連続: 10 回続けて押しても戻す 1 回で元・キーを離すと次は別の 1 回・少しあくと閉じる', () => {
  const ctx = makeStudio();
  ctx.studio.select('e4');
  const before = J(ctx.H.get());
  const n = undoCount(ctx.H);
  for (let i = 0; i < 10; i++) commands.nudge(ctx.studio, { dx: 1, dy: 0, step: 1 });
  assert.equal(find(ctx.H.get(), 'e4').見た目.pc.ずらす.横, 10);
  assert.equal(undoCount(ctx.H), n + 1, '10 回押しても積まれたのは 1 回');
  assert.equal(ctx.studio.undo(), true);
  assert.equal(J(ctx.H.get()), before, '戻す 1 回で元');
  ctx.studio.redo();
  // 自由の物も同じ
  ctx.studio.select('e3');
  const n2 = undoCount(ctx.H);
  for (let i = 0; i < 6; i++) commands.nudge(ctx.studio, { dx: 0, dy: 1, step: 1 });
  assert.equal(undoCount(ctx.H), n2 + 1);
  assert.equal(find(ctx.H.get(), 'e3').見た目.pc.置く所.上, 26);
  ctx.studio.undo();
  assert.equal(find(ctx.H.get(), 'e3').見た目.pc.置く所.上, 20);
  ctx.studio.redo();
  // キーを離す(keyup)と閉じる: 次の押しは別の 1 回
  const map = new Map();
  const doc = { addEventListener: (t, f) => map.set(t, f), removeEventListener: (t) => map.delete(t) };
  const off = KEYS.mount(ctx.studio, doc);
  ctx.studio.select('e4');
  const base0 = undoCount(ctx.H);
  commands.nudge(ctx.studio, { dx: 1, dy: 0, step: 1 });
  map.get('keyup')({ key: 'ArrowRight' });
  commands.nudge(ctx.studio, { dx: 1, dy: 0, step: 1 });
  assert.equal(undoCount(ctx.H), base0 + 2, 'keyup をはさむと別の 1 回');
  off();
  assert.equal(map.size, 0);
});

test('点検 中 3b 矢印の連続: 少しあくと(時計が進むと)閉じて、次の押しは別の 1 回', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const ctx = makeStudio();
  ctx.studio.select('e4');
  const base0 = undoCount(ctx.H);
  commands.nudge(ctx.studio, { dx: 1, dy: 0, step: 1 });
  commands.nudge(ctx.studio, { dx: 1, dy: 0, step: 1 });
  assert.equal(undoCount(ctx.H), base0 + 1);
  t.mock.timers.tick(KEYS.NUDGE_IDLE + 10);
  commands.nudge(ctx.studio, { dx: 1, dy: 0, step: 1 });
  assert.equal(undoCount(ctx.H), base0 + 2, 'あいた後の押しは別の 1 回');
  t.mock.timers.reset();
});

test('点検 中 4 引いている間(dragging)は近道を止める: 消す・複製・矢印・戻す系は効かず、終わると効く', () => {
  for (const name of ['Delete', 'ArrowRight', 'Tab', 'Enter']) assert.equal(keyToCommand(ev({ key: name }), { ...S, dragging: true }), null, name);
  assert.equal(keyToCommand(ev({ key: 'd', ctrlKey: true }), { ...S, dragging: true }), null);
  assert.equal(keyToCommand(ev({ key: 'Delete' }), { ...S, dragging: false }).name, 'remove');
  const ctx = makeStudio();
  const map = new Map();
  const doc = { addEventListener: (t, f) => map.set(t, f), removeEventListener: (t) => map.delete(t) };
  const off = KEYS.mount(ctx.studio, doc);
  const fire = (o) => { const e = { ...ev(o), prevented: false, preventDefault() { this.prevented = true; } }; map.get('keydown')(e); return e; };
  ctx.studio.select('e4');
  const n = undoCount(ctx.H);
  ctx.studio.dragging = true;
  for (const k of ['Delete', 'ArrowRight']) assert.equal(fire({ key: k }).prevented, false, k);
  assert.equal(fire({ key: 'd', ctrlKey: true }).prevented, false);
  assert.ok(find(ctx.H.get(), 'e4'));
  assert.equal(undoCount(ctx.H), n, '引いている間は何も積まない');
  ctx.studio.dragging = false;
  assert.equal(fire({ key: 'Delete' }).prevented, true);
  assert.equal(find(ctx.H.get(), 'e4'), null);
  off();
});

test('点検 中 7 断られた時の知らせ: 根を自由にできない・checkSite が断った(change が ok:false)・見るだけ', () => {
  const ctx = makeStudio();
  ctx.studio.select('e1');
  assert.equal(commands.toFree(ctx.studio).ok, false);
  assert.equal(lastNote(ctx), NOTICES.rootNotFree);
  assert.equal(ctx.notes.at(-1).o.kind, 'error');
  // checkSite が断った(骨組みの change が ok:false を返す)
  const c2 = makeStudio();
  c2.studio.select('e4');
  const real = c2.studio.change;
  c2.studio.change = () => ({ ok: false, changed: false, errors: [{}] });
  for (const name of ['remove', 'duplicate', 'group', 'moveUp']) {
    c2.notes.length = 0;
    const r = commands[name](c2.studio);
    assert.equal(r.ok, false, name);
    assert.equal(lastNote(c2), NOTICES.keyRefused, `${name} は断られたら知らせる`);
  }
  c2.notes.length = 0;
  commands.toFree(c2.studio);
  assert.equal(lastNote(c2), NOTICES.keyRefused, '自由にできない時');
  // 見るだけ
  c2.studio.change = real;
  const c3 = makeStudio();
  c3.studio.select('e4');
  c3.studio.change = () => ({ ok: false, changed: false, errors: [] });
  Object.defineProperty(c3.studio, 'readOnly', { get: () => true });
  commands.remove(c3.studio);
  assert.equal(lastNote(c3), NOTICES.readOnly);
  // 通った時・何も変わらない時は知らせない
  const c4 = makeStudio();
  c4.studio.select('e4');
  commands.moveDown(c4.studio);
  assert.equal(c4.notes.length, 0);
});
