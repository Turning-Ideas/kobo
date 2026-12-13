// 第 4 版 10 章「ワイヤーフレーム」と「作業スペースの見た目」の Node の試験(WF-1)
// ひな形 9 つ・3D の部品・ワイヤーフレームの CSS・作業スペースの物の中の要素を探す/直す/消す・見た目を変えてページへ入れても残る
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkSite, LIMITS } from '../public/shared/model.mjs';
import { renderPage, renderCss } from '../public/shared/render.mjs';
import { KIT_ROWS, resolveValues } from '../public/shared/kits.mjs';
import { WIRE_CSS } from '../public/shared/wire-css.mjs';
import { buildItem, itemHeightOf, SECTION_KEYS, allocIds } from '../public/v4/add-panel.js';
import { addNew, putIn, findWsElement, findWsRoot, removeInItem, pickInItem, findItem, takeOut } from '../public/v4/workspace-core.mjs';
import { readFileSync } from 'node:fs';
import { NAMES, NOTICES } from '../public/v4/words.mjs';

const T = (id, 字, look) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p' }, ...(look ? { 見た目: { pc: look } } : {}) });
function baseSite(kids = []) {
  return {
    形の版: 2, id: 'abcdefghijkl', 名前: 'WF', 作った日時: '2026-12-13T00:00:00Z', 保存した日時: '2026-12-13T00:00:00Z', 保存の番号: 1,
    幅: { pc: 1280, tablet: 768, phone: 390 }, 境目: { tablet: 1023, phone: 767 },
    ページ: [{ id: 'p1', ファイル名: 'index', 名前: 'トップ', 中身: { id: 'e1', 種類: 'box', 中身: {}, 子: kids } }],
    絵: [],
  };
}
const copy = (x) => JSON.parse(JSON.stringify(x));

// ---------- ひな形 ----------
test('WF-1a ひな形 9 つ: 名前と説明があり、どれも 1 つずつでも 9 つ全部でも checkSite を通る', () => {
  assert.equal(SECTION_KEYS.length, 9);
  for (const k of SECTION_KEYS) {
    assert.ok(NAMES[k], `名前 ${k}`);
    assert.ok(NOTICES['tip' + k.charAt(0).toUpperCase() + k.slice(1)], `説明 ${k}`);
    const s = baseSite();
    s.ページ[0].中身.子.push(buildItem(k, allocIds(s), []));
    const r = checkSite(s);
    assert.equal(r.ok, true, `${k}: ${JSON.stringify(r.errors).slice(0, 300)}`);
  }
  const all = baseSite();
  const nid = allocIds(all);
  for (const k of SECTION_KEYS) all.ページ[0].中身.子.push(buildItem(k, nid, []));
  assert.equal(checkSite(all).ok, true);
});

test('WF-1b ひな形は深さの上限の中(ページの一番外の箱 + ひな形の段数 <= 8)・数も上限の中', () => {
  for (const k of SECTION_KEYS) assert.ok(1 + itemHeightOf(k) <= LIMITS.深さ, `${k}: ${itemHeightOf(k)} 段`);
  let n = 0;
  const all = SECTION_KEYS.reduce((a, k) => { const nid = () => `x${++n}`; buildItem(k, nid, []); return a; }, 0);
  assert.ok(n < LIMITS.要素数, `9 つで ${n} 個`);
  void all;
});

test('WF-1c ひな形: 店内3D は 3D の部品を持つ・絵は空(あとで入れる)で説明がある・灰色と白のほかの色を使わない', () => {
  let n = 0;
  const nid = () => `x${++n}`;
  const flat = (el, out = []) => { out.push(el); for (const k of el.子 || []) flat(k, out); return out; };
  const three = flat(buildItem('sec3d', nid, []));
  assert.ok(three.some((e) => e.種類 === 'kit' && e.中身.型 === '3D'), '3D がある');
  const map = flat(buildItem('secMap', nid, []));
  const pic = map.find((e) => e.種類 === 'image');
  assert.equal(pic.中身.絵, '');
  assert.ok(pic.中身.説明.length > 0);
  const GRAY = /^#(ffffff|f3f4f6|eef0f5|e5e7eb)$/i;
  for (const k of SECTION_KEYS) for (const e of flat(buildItem(k, nid, []))) {
    const bg = e.見た目 && e.見た目.pc && e.見た目.pc.背景;
    if (bg) assert.ok(GRAY.test(bg), `${k}/${e.id}: ${bg}`);
  }
});

// ---------- 3D の部品 ----------
const row3d = KIT_ROWS.find((r) => r.型 === '3D');
const KIT = (id, 値) => ({ id, 種類: 'kit', 中身: { 型: '3D', 値 } });

test('WF-1d 3D: 名簿の行があり、model が値を確かめる(形・色・揺れ・向き。外の値は断る)', () => {
  assert.ok(row3d, '名簿に 3D の行');
  assert.equal(row3d.区分, '部品');
  assert.equal(row3d.js, null, 'JS は無い');
  assert.equal(checkSite(baseSite([KIT('e2', { 形: '台', 色: '#112233', 揺れ: '止める', 向き: '上から' })])).ok, true);
  for (const bad of [{ 形: '球' }, { 色: 'red' }, { 揺れ: 'ずっと' }, { 向き: '下から' }, { 大きさ: 3 }]) {
    assert.equal(checkSite(baseSite([KIT('e2', bad)])).ok, false, JSON.stringify(bad));
  }
  assert.deepEqual(resolveValues(row3d, { 形: '球', 色: 'x' }), { 形: '部屋', 色: '#c8a27a', 揺れ: 'ゆれる', 向き: '斜め' });
});

test('WF-1e 3D: 形 3 つを描くと立体の面が出る・名前(role="img")がある・動きは 5 秒以内で infinite が無い・動きを減らすで止まる', () => {
  for (const 形 of ['部屋', '箱', '台']) {
    const s = baseSite([KIT('e2', { 形 })]);
    const html = renderPage(s, 'p1', { mode: 'export' }).html;
    assert.match(html, /class="k3d-v" role="img" aria-label="3D [^"]+"/, 形);
    assert.ok((html.match(/k3d-f/g) || []).length >= 5, `${形}: 面が 5 枚以上`);
    const css = renderCss(s);
    assert.ok(!/infinite/.test(css), `${形}: infinite`);
    assert.match(css, /k3d-sway 2\.5s ease-in-out 2/);
    // 動きを減らす: @media (prefers-reduced-motion:reduce){ … } の中に、k3d-w の animation:none がある(外に出ていたら落ちる)
    const at = css.search(/@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{[^{}]*\.k3d-w/);
    assert.ok(at >= 0, '動きを減らすの塊に k3d-w がある');
    let depth = 0, end = -1;
    for (let i = css.indexOf('{', at); i < css.length; i++) { if (css[i] === '{') depth++; else if (css[i] === '}') { depth--; if (depth === 0) { end = i; break; } } }
    assert.match(css.slice(at, end + 1), /\.k3d-w\{animation:none\}/, '動きを減らすで止まる(塊の中)');
  }
  const still = renderCss(baseSite([KIT('e2', { 揺れ: '止める' })]));
  assert.ok(!/k3d-sway 2\.5s/.test(still), '止めるなら動かす決まりは出ない');
});

// ---------- ワイヤーフレームの CSS ----------
test('WF-1f ワイヤーフレームの CSS: 窓が断る書き方が無い・箱・字・ボタン・絵・3D の決まりがある', () => {
  assert.ok(!/@import|url\(|expression\(|javascript:|[\\]/i.test(WIRE_CSS), '窓が断る書き方');
  for (const sel of ['.box{', '.txt', '.btn{', 'img.pic{', '.kit-k-3d']) assert.ok(WIRE_CSS.includes(sel), sel);
  // 3D の札の名前は、render が出すクラスとつながっている(kit のクラスが変わったら落ちる)
  const html = renderPage(baseSite([KIT('e2', {})]), 'p1', { mode: 'export' }).html;
  assert.match(html, /class="[^"]*\bkit-k-3d\b/, 'render の 3D のクラス名');
  for (const c of ['k3d-v']) { assert.ok(html.includes(c), c); assert.ok(WIRE_CSS.includes('.' + c), c); }
  assert.ok(/animation:none!important/.test(WIRE_CSS), '動きを止める');
});

test('WF-1g ワイヤーフレームの CSS は書き出し・下見には入らない(render.mjs は WIRE_CSS を使わない)', () => {
  const s = baseSite(SECTION_KEYS.map((k, i) => buildItem(k, (() => { let n = 0; return () => `s${i}x${++n}`; })(), [])));
  assert.equal(checkSite(s).ok, true);
  const css = renderCss(s);
  const html = renderPage(s, 'p1', { mode: 'export' }).html;
  // WIRE_CSS の決まり 1 つずつが、書き出しの CSS にも HTML にも無い
  const rules = WIRE_CSS.split('}').map((r) => r.trim()).filter((r) => r.includes('{')).map((r) => r + '}');
  assert.ok(rules.length >= 8, '決まりを切り出せた');
  for (const r of rules) { assert.ok(!css.includes(r), `CSS に混ざった: ${r}`); assert.ok(!html.includes(r), `HTML に混ざった: ${r}`); }
  assert.ok(!/wire-css/.test(readFileSync(new URL('../public/shared/render.mjs', import.meta.url), 'utf8')), 'render.mjs は wire-css を読まない');
});

// ---------- 作業スペースの物の中の要素 ----------
function wsSite() {
  const s = baseSite([T('e2', 'PAGE')]);
  s.作業スペース = [{ 要素: { id: 'e1', 種類: 'box', 中身: {}, 子: [T('e2', 'A'), { id: 'e3', 種類: 'box', 中身: {}, 子: [T('e4', 'B')] }] }, 左: -400, 上: 0, 幅: 320 }];
  return s;
}
test('WF-1h findWsElement: 物の中の子を、ページの同じ id と取りちがえない', () => {
  const s = wsSite();
  assert.equal(checkSite(s).ok, true);
  assert.equal(findWsElement(s, 'e1', 'e2').中身.字, 'A'); // ページの e2 は PAGE
  assert.equal(findWsElement(s, 'e1', 'e4').中身.字, 'B');
  assert.equal(findWsElement(s, 'e1', 'e9'), null);
  assert.equal(findWsElement(s, 'zz', 'e2'), null);
});
test('WF-1i removeInItem: 子なら子だけ外す・根なら物ごと消す', () => {
  const s = wsSite();
  assert.equal(removeInItem(s, 'e1', 'e4'), true);
  assert.equal(findWsElement(s, 'e1', 'e4'), null);
  assert.ok(findItem(s, 'e1'));
  assert.equal(removeInItem(s, 'e1', 'e1'), true);
  assert.equal(findItem(s, 'e1'), null);
  assert.equal(removeInItem(s, 'e1', 'e2'), false);
});
test('WF-1j pickInItem: 点の下のいちばん小さい要素・外なら根', () => {
  const s = wsSite();
  const it = s.作業スペース[0];
  const cls = (id) => id;
  const items = [['e1', 0, 0, 320, 200], ['e2', 0, 0, 320, 40], ['e3', 0, 50, 320, 120], ['e4', 10, 60, 100, 30]];
  assert.equal(pickInItem(it, { x: 20, y: 70 }, items, cls), 'e4');
  assert.equal(pickInItem(it, { x: 200, y: 100 }, items, cls), 'e3');
  assert.equal(pickInItem(it, { x: 5, y: 10 }, items, cls), 'e2');
  assert.equal(pickInItem(it, { x: 900, y: 900 }, items, cls), 'e1');
  assert.equal(pickInItem(it, null, items, cls), 'e1');
  // 根と同じ大きさの子: 子を選ぶ(根ではない)
  const same = [['e1', 0, 0, 320, 200], ['e3', 0, 0, 320, 200], ['e4', 10, 60, 100, 30]];
  assert.equal(pickInItem(it, { x: 200, y: 150 }, same, cls), 'e3');
});
test('WF-1j2 findWsRoot: 物の木の根を返す・無い物は null', () => {
  const s = wsSite();
  assert.equal(findWsRoot(s, 'e1').id, 'e1');
  assert.equal(findWsRoot(s, 'zz'), null);
});

// ---------- 見た目を作業スペースで変えて、ページへ入れても残る ----------
test('WF-1k 作業スペースで変えた字・字の形・大きさ・色・太さ・背景は、ページへ入れても残る(並びでも自由でも)', () => {
  for (const free of [false, true]) {
    const s = baseSite([T('e2', 'PAGE')]);
    const r = addNew(s, { id: 'e2', 種類: 'box', 中身: {}, 子: [T('e3', 'before')] }, { left: -500, top: 0, width: 320 });
    assert.equal(r.ok, true);
    // 作業スペースの中で直す(右の欄 props-look.js と同じ: findWsElement で探して、その要素の 見た目.pc・中身 を直す)
    const t = findWsElement(s, r.id, 'e3');
    t.中身.字 = 'AFTER-TEXT';
    t.見た目 = { pc: { 字の形: '明朝', 字の大きさ: 40, 字の色: '#aa3311', 字の太さ: 700 } };
    findWsElement(s, r.id, r.id).見た目 = { pc: { 背景: '#123456' } };
    assert.equal(checkSite(s).ok, true);
    const target = free ? { parentId: 'e1', free: { kind: 'pc', left: 30, top: 40, boxH: 400 } } : { parentId: 'e1', index: 1 };
    const p = putIn(s, 'p1', r.id, target);
    assert.equal(p.ok, true);
    assert.equal(checkSite(s).ok, true);
    const box = s.ページ[0].中身.子.find((e) => e.id === p.id);
    assert.equal(box.見た目.pc.背景, '#123456');
    const inner = box.子[0];
    assert.equal(inner.中身.字, 'AFTER-TEXT');
    assert.deepEqual(inner.見た目.pc, { 字の形: '明朝', 字の大きさ: 40, 字の色: '#aa3311', 字の太さ: 700 });
    assert.ok(!s.作業スペース, '作業スペースは空');
    if (free) assert.equal(box.見た目.pc.位置, '自由');
  }
});

test('WF-1l ページから出して作業スペースで直し、また入れても見た目が残る(出す → 直す → 入れる)', () => {
  const s = baseSite([T('e2', 'KEEP'), T('e3', 'MOVE', { 字の大きさ: 20 })]);
  const o = takeOut(s, 'p1', 'e3', { left: -400, top: 0, width: 320 });
  assert.equal(o.ok, true);
  const el = findWsElement(s, o.id, o.id);
  el.見た目.pc.字の色 = '#00aa00';
  el.見た目.pc.字の形 = '丸ゴシック';
  const p = putIn(s, 'p1', o.id, { parentId: 'e1', index: 0 });
  assert.equal(p.ok, true);
  const back = s.ページ[0].中身.子[0];
  assert.deepEqual(back.見た目.pc, { 字の大きさ: 20, 字の色: '#00aa00', 字の形: '丸ゴシック' });
  assert.equal(checkSite(s).ok, true);
  void copy;
});
