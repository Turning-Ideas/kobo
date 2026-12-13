// 第 4 版 9 章「画面の外の作業スペース」の画面なしの確かめ(W-1)
//   model.mjs の鍵「作業スペース」の確かめ・public/v4/workspace-core.mjs の計算(出す・置く・動かす・消す・入れる・id の付けかえ・上限)・
//   書き出し(renderSite)に作業スペースの物が入らないこと
// 動かし方: node --test tests/workspace.test.mjs   (どこにも書かない)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkSite, newSite, WORKSPACE_LIMITS } from '../public/shared/model.mjs';
import { renderSite } from '../public/shared/render.mjs';
import { usageOf } from '../public/v4/assets-panel.js';
import {
  wsList, findItem, takeOut, addNew, moveItem, removeItem, planIn, putIn, previewSite, stripPlace, reId, WS_MAX,
} from '../public/v4/workspace-core.mjs';

const copy = (x) => JSON.parse(JSON.stringify(x));
const T = (id, 字) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p' } });
const BOX = (id, 子, pc = {}) => ({ id, 種類: 'box', 中身: {}, 子, 見た目: { pc } });
function base() {
  const s = newSite('WS試し', { id: 'abcdefghijkl', now: '2026-12-13T00:00:00.000Z' });
  s.ページ[0].中身 = BOX('e1', [T('e2', 'PAGE-A'), BOX('e3', [T('e4', 'IN-BOX')]), { ...T('e5', 'FREE-ONE'), 見た目: { pc: { 位置: '自由', 置く所: { 左: 40, 上: 20 } }, tablet: { 位置: '並ぶ' } } }]);
  return s;
}
const item = (el, 左 = -300, 上 = 40, 幅 = 320) => ({ 要素: el, 左, 上, 幅 });
const pageText = (s) => JSON.stringify(s.ページ);

test('W-1a 作業スペースつきのサイトは model の確かめを通る・無くても通る', () => {
  const s = base();
  assert.equal(checkSite(s).ok, true);
  s.作業スペース = [item(T('e2', 'WS-ONLY'))]; // ページの id と同じでもよい(別の帳面)
  assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors));
  s.作業スペース = [];
  assert.equal(checkSite(s).ok, true);
});

test('W-1b 形の違う作業スペースは断る(並びでない・51 個・場所と幅の範囲・知らない鍵・足りない鍵・要素の形・中での id の重なり)', () => {
  const bad = (ws) => { const s = base(); s.作業スペース = ws; return checkSite(s).ok; };
  assert.equal(bad({}), false);
  assert.equal(bad(Array.from({ length: WORKSPACE_LIMITS.数 + 1 }, (_, i) => item(T(`w${i}`, 'x')))), false);
  assert.equal(bad(Array.from({ length: WORKSPACE_LIMITS.数 }, (_, i) => item(T(`w${i}`, 'x')))), true);
  assert.equal(bad([item(T('w1', 'x'), 20001)]), false);
  assert.equal(bad([item(T('w1', 'x'), -20000, 20000)]), true);
  assert.equal(bad([item(T('w1', 'x'), 0, 0, 9)]), false);
  assert.equal(bad([item(T('w1', 'x'), 0, 0, 2001)]), false);
  assert.equal(bad([item(T('w1', 'x'), 1.5)]), false);
  assert.equal(bad([{ ...item(T('w1', 'x')), 色: 'red' }]), false);
  assert.equal(bad([{ 要素: T('w1', 'x'), 左: 0, 上: 0 }]), false);
  assert.equal(bad([item({ id: 'w1', 種類: 'nazo', 中身: {} })]), false);
  assert.equal(bad([item(T('w1', 'x')), item(T('w1', 'y'))]), false);
});

test('W-1c 出す: ページから外れて作業スペースに入る・場所と幅は範囲に収める・位置と置く所は外す・根は出せない', () => {
  const s = base();
  const r = takeOut(s, s.ページ[0].id, 'e5', { left: 1500.4, top: -99999, width: 5000 });
  assert.equal(r.ok, true);
  assert.equal(pageText(s).includes('FREE-ONE'), false);
  const f = findItem(s, r.id);
  assert.equal(f.item.左, 1500);
  assert.equal(f.item.上, -20000);
  assert.equal(f.item.幅, 2000);
  assert.equal(f.item.要素.見た目, undefined, '位置・置く所を外した後、空の見た目は無くす');
  assert.equal(checkSite(s).ok, true);
  assert.deepEqual(takeOut(s, s.ページ[0].id, 'e1', { left: 0, top: 0, width: 300 }), { ok: false, reason: 'root' });
  assert.deepEqual(takeOut(s, s.ページ[0].id, 'nai', { left: 0, top: 0, width: 300 }), { ok: false, reason: 'missing' });
});

test('W-1d 箱ごと出すと中の子も一緒・作業スペースの中で id が重ならないよう付けかえる', () => {
  const s = base();
  s.作業スペース = [item(T('e3', 'OLD'))];
  const r = takeOut(s, s.ページ[0].id, 'e3', { left: 0, top: 0, width: 400 });
  assert.equal(r.ok, true);
  assert.notEqual(r.id, 'e3');
  const f = findItem(s, r.id);
  assert.equal(JSON.stringify(f.item.要素).includes('IN-BOX'), true);
  assert.equal(checkSite(s).ok, true);
});

test('W-1e 置く(新しい物)・動かす・消す。50 個より多くは置けない。最後の 1 つを消すと鍵ごと外れる', () => {
  const s = base();
  const r = addNew(s, BOX('e9', [], { 位置: '自由', 置く所: { 左: 1, 上: 1 } }), { left: -100, top: 50, width: 320 });
  assert.equal(r.ok, true);
  assert.equal(moveItem(s, r.id, -250.6, 70), true);
  assert.deepEqual([findItem(s, r.id).item.左, findItem(s, r.id).item.上], [-251, 70]);
  assert.equal(removeItem(s, r.id), true);
  assert.equal(Object.hasOwn(s, '作業スペース'), false);
  for (let i = 0; i < WS_MAX; i++) assert.equal(addNew(s, T('x', 'n'), { left: 0, top: 0, width: 100 }).ok, true);
  assert.deepEqual(addNew(s, T('x', 'n'), { left: 0, top: 0, width: 100 }), { ok: false, reason: 'full' });
  assert.equal(new Set(wsList(s).map((it) => it.要素.id)).size, WS_MAX, '50 個の id は全部ちがう');
  assert.equal(checkSite(s).ok, true);
  assert.deepEqual(takeOut(s, s.ページ[0].id, 'e2', { left: 0, top: 0, width: 300 }), { ok: false, reason: 'full' });
});

test('W-1f 入れる(並び): 先の箱の決めた番目に入り、作業スペースから消える・ページの id と重なれば付けかえる', () => {
  const s = base();
  s.作業スペース = [item(T('e2', 'WS-IN'))];
  const pid = s.ページ[0].id;
  const r = putIn(s, pid, 'e2', { parentId: 'e1', index: 1 });
  assert.equal(r.ok, true);
  assert.notEqual(r.id, 'e2');
  assert.equal(s.ページ[0].中身.子[1].中身.字, 'WS-IN');
  assert.equal(Object.hasOwn(s, '作業スペース'), false);
  assert.equal(checkSite(s).ok, true);
});

test('W-1g 入れる(自由): 置く所が入り、タブレットは並びに戻す・箱の高さが自動なら測った高さを入れる・中身の無い箱は 320×160', () => {
  const s = base();
  s.作業スペース = [item(BOX('w1', []))];
  const pid = s.ページ[0].id;
  const r = putIn(s, pid, 'w1', { parentId: 'e3', free: { kind: 'pc', left: 30, top: 12, boxH: 222 } });
  assert.equal(r.ok, true);
  const box = s.ページ[0].中身.子[1];
  const el = box.子[box.子.length - 1];
  assert.deepEqual(el.見た目.pc.置く所, { 左: 30, 上: 12 });
  assert.equal(el.見た目.pc.位置, '自由');
  assert.equal(el.見た目.tablet.位置, '並ぶ');
  assert.deepEqual([el.見た目.pc.幅, el.見た目.pc.高さ], [320, 160]);
  assert.equal(box.見た目.pc.高さ, 222);
  assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors));
});

test('W-1h 入れられない: 先が箱でない・無い・深さ 8 段を超える・1 ページ 300 個を超える', () => {
  const s = base();
  const pid = s.ページ[0].id;
  s.作業スペース = [item(T('w1', 'x'))];
  assert.equal(planIn(s, pid, 'w1', { parentId: 'e2', index: 0 }).reason, 'outside');
  assert.equal(planIn(s, pid, 'w1', { parentId: 'nai', index: 0 }).reason, 'outside');
  assert.equal(planIn(s, pid, 'nai', { parentId: 'e1', index: 0 }).reason, 'missing');
  let deep = T('d7', 'deep');
  for (let i = 6; i >= 1; i--) deep = BOX(`d${i}`, [deep]);
  s.作業スペース = [item(deep)];
  assert.equal(planIn(s, pid, 'd1', { parentId: 'e3', index: 0 }).reason, 'tooDeep');
  assert.equal(planIn(s, pid, 'd1', { parentId: 'e1', index: 0 }).ok, true);
  // ちょうど 300 個は入る(ページは 5 個。5 + 295 = 300)・301 個は断る
  const exact = BOX('x0', Array.from({ length: 294 }, (_, i) => T(`x${i + 1}`, 'x')));
  s.作業スペース = [item(exact)];
  assert.equal(planIn(s, pid, 'x0', { parentId: 'e1', index: 0 }).ok, true);
  const over = BOX('y0', Array.from({ length: 295 }, (_, i) => T(`y${i + 1}`, 'x')));
  s.作業スペース = [item(over)];
  assert.equal(planIn(s, pid, 'y0', { parentId: 'e1', index: 0 }).reason, 'tooMany');
  const many = BOX('m0', Array.from({ length: 297 }, (_, i) => T(`m${i + 1}`, 'x')));
  s.作業スペース = [item(many)];
  assert.equal(planIn(s, pid, 'm0', { parentId: 'e1', index: 0 }).reason, 'tooMany');
  const before = copy(s);
  assert.equal(putIn(s, pid, 'm0', { parentId: 'e1', index: 0 }).ok, false);
  assert.deepEqual(s, before, '入れられない時は何も変えない');
});

test('W-1i 書き出し(renderSite)と、小さな窓の見本のサイトに、作業スペースの物が入らない', () => {
  const s = base();
  s.作業スペース = [item(T('w1', 'WS-SECRET-TEXT')), item(BOX('w2', [T('w3', 'WS-BOX-TEXT')]), 1400, 0, 600)];
  assert.equal(checkSite(s).ok, true);
  const out = renderSite(s);
  const files = out.files instanceof Map ? [...out.files.values()] : Object.values(out.files || {});
  const all = files.map((x) => (typeof x === 'string' ? x : x && typeof x === 'object' && 'data' in x ? String(x.data) : JSON.stringify(x))).join('\n');
  assert.ok(files.length >= 1);
  assert.equal(all.includes('PAGE-A'), true);
  assert.equal(all.includes('WS-SECRET-TEXT'), false);
  assert.equal(all.includes('WS-BOX-TEXT'), false);
  const p = previewSite(s, s.作業スペース[1]);
  assert.equal(Object.hasOwn(p, '作業スペース'), false);
  assert.equal(p.ページ.length, 1);
  assert.equal(JSON.stringify(p).includes('PAGE-A'), false);
  assert.equal(checkSite(p).ok, true);
});

test('W-1j stripPlace・reId の小さな確かめ', () => {
  const el = { ...T('a', 'x'), 見た目: { pc: { 位置: '自由', 置く所: { 左: 1, 上: 2 }, 字の大きさ: 20 }, tablet: { 位置: '並ぶ' } } };
  stripPlace(el);
  assert.deepEqual(el.見た目, { pc: { 字の大きさ: 20 } });
  const t = BOX('e1', [T('e1', 'dup'), T('e2', 'x')]);
  const used = new Set(['e2']);
  reId(t, used);
  const ids = [t.id, t.子[0].id, t.子[1].id];
  assert.equal(new Set(ids).size, 3);
  assert.equal(ids.includes('e2'), false);
});

test('W-1k 白い画面(窓の iframe が入っている)を DOM の中で動かさない(ミスの記録 B-43)', () => {
  const src = fs.readFileSync(new URL('../public/v4/workspace.js', import.meta.url), 'utf8').replace(/\/\/[^\n]*/g, '');
  assert.equal(/\.(append|appendChild|prepend|replaceWith|before|after)\([^)]*\bscreen\b/.test(src), false, 'screen を append などで動かしている');
  assert.equal(/insertBefore\(\s*screen\b/.test(src), false, 'screen を insertBefore で動かしている');
  assert.equal(/insertBefore\(\s*world\s*,\s*screen\s*\)/.test(src), true, '広い地は白い画面の前に足す形');
});

test('W-1n 縮みが変わっても縦は px のまま・白い画面の上と下の位置を返す口がある(ミスの記録 B-45)', () => {
  const src = fs.readFileSync(new URL('../public/v4/workspace.js', import.meta.url), 'utf8').replace(/\/\/[^\n]*/g, '');
  assert.equal(/ay\s*=\s*\(?\s*stage\.scrollTop\s*-\s*geo\.oy\s*\)?\s*\/\s*geo\.z/.test(src), false, '縦の位置を縮みで割っている(右の欄が開くと見る場所がずれる)');
  assert.equal(/stage\.scrollTop\s*=\s*oy\s*\+\s*ay\s*;/.test(src), true, '縦は px のまま戻す');
  assert.equal(/homeTop\s*:/.test(src) && /homeBottom\s*:/.test(src), true, 'homeTop と homeBottom の口');
  // 今までのブラウザの試験で、地の scrollTop を 0 や scrollHeight にして「画面の上・下」とみなす所は、口を通す
  const dir = new URL('./', import.meta.url);
  const bad = [];
  for (const f of fs.readdirSync(dir)) {
    if (!/^v4-(move-flow|freedom-f3)-browser\.mjs$/.test(f)) continue;
    const t = fs.readFileSync(new URL(f, dir), 'utf8');
    if (/v4-stage"?\)?\.scrollTop = 0['"]/.test(t) || /stage\.scrollTop = 0['"]/.test(t) || /s\.scrollTop = s\.scrollHeight;/.test(t)) bad.push(f);
  }
  assert.deepEqual(bad, []);
});

test('W-1l 入れる時に id を付けかえたら、木の中のリンク {箱: id} も新しい id に直す(外の箱へのリンクはそのまま)', () => {
  const s = base();
  const btn = { id: 'e9', 種類: 'button', 中身: { 字: '行く', リンク: { 箱: 'e2' } } };
  const out = { id: 'w8', 種類: 'button', 中身: { 字: '外', リンク: { 箱: 'e3' } } };
  s.作業スペース = [item(BOX('w1', [T('e2', 'TARGET'), btn, out]))];
  const r = putIn(s, s.ページ[0].id, 'w1', { parentId: 'e1', index: 0 });
  assert.equal(r.ok, true);
  const tree = s.ページ[0].中身.子[0];
  const target = tree.子.find((x) => x.中身.字 === 'TARGET');
  assert.notEqual(target.id, 'e2', 'ページの e2 と重なるので付けかえる');
  assert.equal(tree.子.find((x) => x.中身.字 === '行く').中身.リンク.箱, target.id);
  assert.equal(tree.子.find((x) => x.中身.字 === '外').中身.リンク.箱, 'e3');
  assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors));
});

test('W-1m 絵の欄の「使っている数」は、作業スペースの絵の部品も数える(作業スペースだけで使う絵を隠さないため)', () => {
  const s = base();
  s.作業スペース = [item({ id: 'w1', 種類: 'image', 中身: { 絵: 'a1' } })];
  assert.equal(usageOf(s).get('a1'), 1);
  delete s.作業スペース;
  assert.equal(usageOf(s).get('a1'), undefined);
});
