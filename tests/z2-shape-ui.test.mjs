// 単位 Z2: 図形のカードと「形」の欄(設計書 書き戻し 2 の 2-1・2-2・10-5)。Node で確かめられる所(画面なしの決まり)
// 動かし方: node --test tests/z2-shape-ui.test.mjs   (本物の画面は tests/z2-shape-ui-browser.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHistory } from '../public/history.js';
import { newSite, checkSite, SHAPE_NAMES, formatVersionFor } from '../public/shared/model.mjs';
import { SHAPE_CLIP, renderCss } from '../public/shared/render.mjs';
import { 気をつける事, 種類名, まとめる } from '../public/shared/checks.mjs';
import * as A from '../public/v4/add-panel.js';
import * as P from '../public/v4/props-look.js';
import { NAMES } from '../public/v4/words.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const nameKey = (id) => `sh${id.charAt(0).toUpperCase()}${id.slice(1)}`;

function site() {
  const s = newSite('試験', { id: 'abcdefghij12', now: '2026-12-16T10:00:00+09:00' });
  s.絵 = [{ id: 'a1', ファイル: 'a1.png', 種類: 'image/png', 横: 10, 縦: 10, バイト: 1, 元の名前: 'x.png', 隠す: false, 向き: 1 }];
  s.ページ[0].中身.子 = [
    { id: 'e2', 種類: 'text', 中身: { 字: 'こんにちは', 見出しの段: 'h1' } },
    { id: 'e4', 種類: 'image', 中身: { 絵: 'a1', 説明: '絵' }, 見た目: { pc: { はめ方: '全部入れる' }, tablet: { はめ方: '切る' }, phone: { はめ方: '全部入れる' } } },
    { id: 'e5', 種類: 'box', 中身: {}, 子: [], 見た目: { pc: { 丸み: 8, 影: '弱い' } } },
  ];
  return s;
}

test('Z2-1 形の名前の表: 絵の名前 8 つは model の SHAPE_NAMES と同じ順・名前は words のとおり・カードは 7 枚(四角は無い)', () => {
  assert.equal(A.SHAPE_IDS.length, 8);
  assert.equal(SHAPE_NAMES.length, 8);
  A.SHAPE_IDS.forEach((id, i) => assert.equal(NAMES[nameKey(id)], SHAPE_NAMES[i], id));
  assert.deepEqual(A.SHAPE_KEYS, A.SHAPE_IDS.slice(1).map(nameKey));
  assert.equal(A.SHAPE_KEYS.length, 7);
  assert.equal(A.shapeOfKey('shRect'), null);
  assert.equal(A.shapeOfKey('box'), null);
  assert.equal(A.shapeOfKey('shift'), null);
  assert.deepEqual(A.SHAPE_KEYS.map((k) => A.shapeOfKey(k).value), SHAPE_NAMES.slice(1));
  assert.equal(NAMES.shapes, '図形');
  assert.equal(NAMES.lkShape, '形');
  assert.throws(() => A.buildItem('shRect', () => 'x1', []));
});

test('Z2-2 小さい絵の CSS(editor.css)の clip-path は、書き出しの表(SHAPE_CLIP)と同じ値。四角は切らない', () => {
  const css = read('public/v4/editor.css');
  A.SHAPE_IDS.forEach((id, i) => {
    const m = new RegExp(`\\.v4-shape-ic\\[data-shape="${id}"\\] \\{ clip-path: ([^;]+); \\}`).exec(css);
    if (i === 0) assert.equal(m, null, '四角の決まりは無い');
    else assert.equal(m && m[1], SHAPE_CLIP.get(SHAPE_NAMES[i]), id);
  });
});

test('Z2-3 図形を足す: 形つきの箱・幅 120・高さ 120・塗りの色 1 色。並びでも自由でも model の確かめを通り、版は 3', () => {
  for (const key of A.SHAPE_KEYS) {
    const want = A.shapeOfKey(key).value;
    for (const free of [false, true]) {
      const s = site();
      const root = s.ページ[0].中身;
      const target = free ? { parentId: root.id, free: { kind: 'pc', left: 40, top: 60, boxH: 300 } } : { parentId: root.id, index: 0 };
      const r = A.applyAdd(s, 'p1', key, target, s.絵);
      assert.ok(r.ok, `${key} ${free}`);
      const el = P.findElement(s, r.id);
      assert.equal(el.種類, 'box');
      assert.deepEqual(el.子, []);
      assert.equal(el.見た目.pc.形, want);
      assert.equal(el.見た目.pc.幅, 120);
      assert.equal(el.見た目.pc.高さ, 120);
      assert.match(el.見た目.pc.背景, /^#[0-9A-F]{6}$/);
      assert.deepEqual(Object.keys(el.見た目.pc).sort(), (free ? ['位置', '置く所', '幅', '形', '背景', '高さ'] : ['幅', '形', '背景', '高さ']).sort());
      if (free) assert.deepEqual(el.見た目.pc.置く所, { 左: 40, 上: 60 });
      const c = checkSite(s);
      assert.ok(c.ok, JSON.stringify(c.errors || c).slice(0, 300));
      assert.equal(formatVersionFor(s), 3);
      assert.ok(renderCss(s).includes(`clip-path:${SHAPE_CLIP.get(want)}`), `${key} の clip-path が CSS に出る`);
    }
  }
});

test('Z2-4 欄の名簿: 「形」は箱と絵だけ(文字・ボタン・フォームには出ない)。組は 1 番上', () => {
  const has = (k) => P.fieldsFor(k).some((s) => s.fields.includes('形'));
  assert.ok(has('box') && has('image'));
  assert.ok(!has('text') && !has('button') && !has('form') && !has('qa'));
  assert.equal(P.fieldsFor('box')[0].id, 'shape');
  assert.deepEqual(P.fieldsFor('box')[0].fields, ['形']);
});

test('Z2-5 形を 8 通りに変える(箱・絵): 値は PC だけに入る・四角は名前ごと消える・どれも model の確かめを通る', () => {
  for (const id of ['e5', 'e4']) {
    const s = site();
    const el = P.findElement(s, id);
    SHAPE_NAMES.forEach((v, i) => {
      assert.equal(P.setShape(el, v), true);
      assert.equal(P.shapeIndex(el), i, `${id} ${v}`);
      if (i === 0) assert.ok(!el.見た目 || !el.見た目.pc || !('形' in el.見た目.pc), '四角は名前を残さない');
      else assert.equal(el.見た目.pc.形, v);
      for (const w of ['tablet', 'phone']) assert.ok(!el.見た目 || !el.見た目[w] || !('形' in el.見た目[w]), `${w} に形を書かない`);
      assert.ok(checkSite(s).ok, `${id} ${v}`);
    });
    // 逆の順でも(矢印 → … → 四角)
    for (let i = 7; i >= 0; i--) { P.setShape(el, SHAPE_NAMES[i]); assert.equal(P.shapeIndex(el), i); }
    assert.equal(formatVersionFor(s), 2, '四角に戻すと、新しい項目は無くなる');
  }
});

test('Z2-6 知らない形・箱と絵のほかは書かない', () => {
  const s = site();
  const before = JSON.stringify(s);
  assert.equal(P.setShape(P.findElement(s, 'e2'), '丸'), false);
  assert.equal(P.setShape(P.findElement(s, 'e5'), 'はーと'), false);
  assert.equal(P.setShape(P.findElement(s, 'e5'), 'polygon(0 0)'), false);
  assert.equal(P.setShape(null, '丸'), false);
  assert.equal(JSON.stringify(s), before);
  assert.equal(P.shapeIndex(P.findElement(s, 'e2')), 0);
  assert.equal(P.shapeIndex({ 種類: 'box', 見た目: { pc: { 形: 'はーと' } } }), 0);
});

test('Z2-7 絵に四角以外の形をつけると、はめ方が全部の幅で「切る」になる。箱には、はめ方を書かない。戻す 1 回で形も はめ方も元', () => {
  const h = createHistory(site());
  const before = JSON.stringify(h.get());
  h.apply((d) => { P.setShape(P.findElement(d, 'e4'), '星'); });
  assert.equal(h.counts().戻せる, 1);
  const el = P.findElement(h.get(), 'e4');
  assert.equal(el.見た目.pc.形, '星');
  for (const w of ['pc', 'tablet', 'phone']) assert.equal(P.effectiveValue(el, w, 'はめ方'), '切る', w);
  assert.ok(!el.見た目.tablet && !el.見た目.phone, '下の幅の差分は残らない');
  h.undo();
  assert.equal(JSON.stringify(h.get()), before, '戻す 1 回で元');
  // 四角を選んだだけでは、はめ方は変えない
  const s = site();
  P.setShape(P.findElement(s, 'e4'), '四角');
  assert.equal(P.findElement(s, 'e4').見た目.pc.はめ方, '全部入れる');
  // 箱
  P.setShape(P.findElement(s, 'e5'), '丸');
  assert.ok(!('はめ方' in P.findElement(s, 'e5').見た目.pc));
});

test('Z2-8 形が四角以外の間は「丸み」「影」を出さない(値は消さない)。四角に戻すと出る', () => {
  const s = site();
  const el = P.findElement(s, 'e5');
  assert.deepEqual([...P.SHAPE_HIDES].sort(), ['丸み', '影'].sort());
  for (const n of ['丸み', '影']) assert.equal(P.hiddenByShape(el, n), false);
  P.setShape(el, '六角形');
  for (const n of ['丸み', '影']) assert.equal(P.hiddenByShape(el, n), true);
  assert.equal(P.hiddenByShape(el, '背景'), false);
  assert.equal(el.見た目.pc.丸み, 8);
  assert.equal(el.見た目.pc.影, '弱い');
  P.setShape(el, '四角');
  for (const n of ['丸み', '影']) assert.equal(P.hiddenByShape(el, n), false);
});

test('Z2-9 気をつける事: 形つきの箱に子がある時だけ 1 行(はみ出た所は切れる)。子が無い・四角・形なしは 0', () => {
  const shaped = (形, 子) => {
    const s = site();
    s.ページ[0].中身.子.push({ id: 'e9', 種類: 'box', 中身: {}, 子, 見た目: { pc: { ...(形 ? { 形 } : {}), 幅: 120, 高さ: 120 } } });
    return 気をつける事(s).filter((x) => x.種類 === 種類名.形で切れる);
  };
  const kid = [{ id: 'e10', 種類: 'text', 中身: { 字: '中の字。', 見出しの段: 'p' } }];
  const hit = shaped('丸', kid);
  assert.equal(hit.length, 1);
  assert.match(hit[0].場所, /\/e9$/);
  assert.match(hit[0].文, /切れます/);
  assert.equal(まとめる(hit)[0].件数, 1);
  for (const v of SHAPE_NAMES.slice(1)) assert.equal(shaped(v, kid).length, 1, v);
  assert.equal(shaped('丸', []).length, 0);
  assert.equal(shaped('四角', kid).length, 0);
  assert.equal(shaped(null, kid).length, 0);
  assert.equal(shaped('はーと', kid).length, 0);
});
