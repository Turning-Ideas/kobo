// 単位 W19(テンプレートの欄・右の欄の動き)の試験(Node で確かめられる所): 行ごとの「どこへ書くか」の表・当てる/外す/値を変える命令・値の確かめ・部品を置く・
// 今の画面の動きの欄の決まり(tests/panels.test.mjs の U18)の写し。画面の動きは tests/v4-kits-browser.mjs。
// 動かし方: node --test tests/v4-kits.test.mjs
// ブラウザは使わない・外へ通信しない・ファイルは書かない。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHistory } from '../public/history.js';
import { newSite, checkSite, MOTION_NAMES, STYLE_NAMES, KIT_TYPES, walkElements } from '../public/shared/model.mjs';
import { KIT_ROWS, resolveValues } from '../public/shared/kits.mjs';
import { KIT_IDS, NAMES, NOTICES } from '../public/v4/words.mjs';
import * as M from '../public/v4/motion-panel.js';
import * as P from '../public/v4/kits-panel.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const clone = (x) => JSON.parse(JSON.stringify(x));

// ---------- 見本 ----------
function site() {
  const s = newSite('試験', { id: 'abcdefghij12', now: '2026-12-07T10:00:00+09:00' });
  s.絵 = [{ id: 'a1', ファイル: 'a1.png', 種類: 'image/png', 横: 10, 縦: 10, バイト: 1, 元の名前: 'x.png', 隠す: false, 向き: 1 }];
  s.ページ[0].中身.子 = [
    { id: 'e2', 種類: 'text', 中身: { 字: 'こんにちは', 見出しの段: 'p' } },
    { id: 'e4', 種類: 'image', 中身: { 絵: 'a1', 説明: '' } },
    { id: 'e5', 種類: 'box', 中身: {}, 子: [] },
    { id: 'e6', 種類: 'button', 中身: { 字: 'ボタン' } },
    { id: 'e7', 種類: 'qa', 中身: { 問い: 'a', 答え: 'b' } },
    { id: 'e8', 種類: 'box', 中身: {}, 子: [{ id: 'e81', 種類: 'text', 中身: { 字: '表', 見出しの段: 'p' } }, { id: 'e82', 種類: 'text', 中身: { 字: '裏', 見出しの段: 'p' } }] },
  ];
  return s;
}
const el = (s, id) => M.findEl(s, id);
// 行(id)を当てられる物の id(見本の中から)
const KIND_TO_ID = { box: 'e5', text: 'e2', image: 'e4', button: 'e6', qa: 'e7' };
const targetFor = (id) => KIND_TO_ID[M.kindOf(id) || 'box'];

test('W19 26 個の id・動き 18・部品 8(第 4 版 10 章の 3D・11 章のトグルを足した)・名前は words に全部ある', () => {
  assert.equal(KIT_IDS.length, 26);
  assert.equal(M.MOTION_IDS.length + M.PART_IDS.length, 26);
  assert.equal(M.MOTION_IDS.length, 18);
  assert.equal(M.PART_IDS.length, 8);
  for (const id of KIT_IDS) assert.ok(NAMES[id], id);
});

test('W19 表の漏れ: 名簿の動きの行はぜんぶ RECIPES にあり、項目の名前がぜんぶ「どこへ書くか」に入っている', () => {
  const rows = KIT_ROWS.filter((r) => !r.id.startsWith('sample-'));
  assert.equal(rows.length, 25);
  for (const r of rows) {
    if (r.区分 === '部品') { assert.ok(M.PART_IDS.includes(r.id), r.id); continue; }
    const rec = M.RECIPES[r.id];
    assert.ok(rec, `表にある: ${r.id}`);
    for (const it of r.項目) assert.ok(Object.hasOwn(rec.map, it.名前), `${r.id} の項目 ${it.名前} の書き先`);
    // 書き先の名前は、model が知っている名前(動き=MOTION_NAMES・見た目=STYLE_NAMES)
    for (const k of M.keysOf(r.id)) assert.ok((rec.at === 'motion' ? MOTION_NAMES : STYLE_NAMES).has(k), `${r.id}: ${k} は model の名前`);
  }
  assert.equal(M.rowOf('kitProductCard'), null, '商品カードの行は無い');
});

test('W19 行ごとに: 当てる → サイトの形の確かめを通り・名簿の「当てる」が値を読め・外すと元の形に戻る', () => {
  for (const id of M.RECIPE_IDS) {
    const s = site();
    const eid = targetFor(id);
    const before = clone(el(s, eid));
    const r = M.applyRecipe(el(s, eid), id);
    assert.equal(r.ok, true, id);
    assert.equal(checkSite(s).ok, true, `${id}: ${JSON.stringify(checkSite(s).errors || []).slice(0, 200)}`);
    assert.ok(M.isOn(el(s, eid), id), `${id} が当たっている`);
    assert.ok(M.appliedIds(el(s, eid)).includes(id), id);
    const row = M.rowOf(id);
    // 出てくる「ふわっと」など今の 5 種は、名簿の「当てる」では出ない(今の描き方が出す)。新しい 2 種に変えて、名簿が読めるのを見る
    if (id === 'kitReveal') { assert.equal(M.setItem(el(s, eid), id, '種類', 'ぼかしから').ok, true); }
    const got = row.当てる(el(s, eid));
    assert.ok(got, `${id}: 名簿の「当てる」が読める`);
    const vals = resolveValues(row, got);
    for (const it of row.項目) assert.ok(it.名前 in vals, `${id}: ${it.名前}`);
    // 外す
    assert.equal(M.dropRecipe(el(s, eid), id).ok, true, id);
    assert.deepEqual(el(s, eid), before, `${id}: 外すと元の形`);
    assert.equal(M.isOn(el(s, eid), id), false, id);
  }
});

test('W19 当てられない種類の物は断る(箱だけ・文字だけ・ボタンだけ・絵だけ・問いだけ)。決まった形(kit)には何も当てられない', () => {
  const kinds = ['box', 'text', 'image', 'button', 'qa'];
  for (const id of M.RECIPE_IDS) {
    const only = M.kindOf(id);
    for (const k of kinds) {
      const s = site();
      const e = el(s, KIND_TO_ID[k]);
      const before = clone(e);
      const r = M.applyRecipe(e, id);
      if (!only || only === k) assert.equal(r.ok, true, `${id} は ${k} に当てられる`);
      else { assert.equal(r.ok, false, `${id} は ${k} に当てられない`); assert.ok(r.text.length > 0); assert.deepEqual(e, before, '断ったら変えない'); }
    }
  }
  const kit = { id: 'k1', 種類: 'kit', 中身: { 型: '回る印', 値: {} } };
  for (const id of M.RECIPE_IDS) assert.equal(M.applyRecipe(kit, id).ok, false, id);
  // どの種類に当たるかの表(報告用に読める形)
  assert.equal(M.kindOf('kitReveal'), null);
  assert.equal(M.kindOf('kitHoverCard'), 'box');
  assert.equal(M.kindOf('kitButtonFeel'), 'button');
  assert.equal(M.kindOf('kitImageFeel'), 'image');
  assert.equal(M.kindOf('kitTextFx'), 'text');
  assert.equal(M.kindOf('kitCountUp'), 'text');
  assert.equal(M.kindOf('kitQa'), 'qa');
});

test('W19 項目の数は名簿どおり(スクロールだけ、動きの種類を選ぶ欄が 1 つ足される・順番は箱だけ)', () => {
  const s = site();
  for (const id of M.RECIPE_IDS) {
    const e = el(s, targetFor(id));
    const row = M.rowOf(id);
    const n = M.fieldsFor(e, id).length;
    if (id === 'kitScroll') assert.equal(n, row.項目.length + 1, id);
    else assert.equal(n, row.項目.length, id);
  }
  // 出てくる: 箱には 4 つ(種類・遅らせる・時間・順番)・文字には 3 つ
  assert.deepEqual(M.fieldsFor(el(s, 'e5'), 'kitReveal').map((f) => f.name), ['種類', '遅らせる', '時間', '順番']);
  assert.deepEqual(M.fieldsFor(el(s, 'e2'), 'kitReveal').map((f) => f.name), ['種類', '遅らせる', '時間']);
  for (const id of M.PART_IDS.filter((x) => x !== 'kitProductCard')) assert.equal(M.fieldsFor({ id: 'k', 種類: 'kit' }, id).length, M.rowOf(id).項目.length, id);
});

test('W19 項目の値: 名簿の選べる物ぜんぶ・範囲の両端・色・字が入り、サイトの形の確かめを通る。範囲の外・名簿の外・形の違いは断って、何も変えない', () => {
  for (const id of M.RECIPE_IDS) {
    const eid = targetFor(id);
    for (const f of M.fieldsFor(el(site(), eid), id)) {
      if (id === 'kitHoverCard' && f.name === '種類') continue; // 「裏返す」は子が 2 つの箱だけ(別の試験で見る)
      const goods = [];
      const t = f.spec.型;
      if (t === '選ぶ') goods.push(...f.spec.選べる物);
      else if (t === '整数') goods.push(f.spec.範囲[0], f.spec.範囲[1]);
      else if (t === '色') goods.push('#a1b2c3');
      else goods.push('', 'あ'.repeat(f.spec.字数));
      for (const v of goods) {
        const s = site();
        M.applyRecipe(el(s, eid), id);
        const r = M.setItem(el(s, eid), id, f.name, v);
        assert.equal(r.ok, true, `${id}/${f.name}=${v}`);
        assert.equal(checkSite(s).ok, true, `${id}/${f.name}=${v}`);
        if (f.name !== '種類' || id !== 'kitReveal') {
          const got = M.rowOf(id).当てる(el(s, eid));
          if (got && f.key in (M.RECIPES[id].map ? Object.fromEntries(Object.entries(M.RECIPES[id].map).map(([a, b]) => [b, a])) : {})) {
            const vals = resolveValues(M.rowOf(id), got);
            assert.equal(vals[f.name], v, `${id}/${f.name}: 名簿が同じ値を読む`);
          }
        }
      }
      const bads = [];
      if (t === '選ぶ') bads.push('ぐるぐる', '<b>', 'ふわっと ');
      else if (t === '整数') bads.push(String(f.spec.範囲[0] - 1), String(f.spec.範囲[1] + 1), '1.5', 'abc', '１', '1e3');
      else if (t === '色') bads.push('#12', 'red', '#gggggg', '#12345678');
      else bads.push('あ'.repeat(f.spec.字数 + 1));
      for (const v of bads) {
        const s = site();
        M.applyRecipe(el(s, eid), id);
        const e = el(s, eid);
        const before = clone(e);
        const r = M.setItem(e, id, f.name, v);
        assert.equal(r.ok, false, `${id}/${f.name}=${v} は断る`);
        assert.ok(r.text && r.text.length > 0);
        assert.deepEqual(e, before, '断ったら変えない');
      }
    }
  }
});

test('W19 「裏返す」は子が 2 つの箱だけ・数が増えると 1字ずつ出るは一緒に使えない・背景の絵の 4 種は 1 つだけ・出てくるを足しても他は消えない', () => {
  const s = site();
  M.applyRecipe(el(s, 'e5'), 'kitHoverCard');
  assert.equal(M.setItem(el(s, 'e5'), 'kitHoverCard', '種類', '裏返す').ok, false);
  assert.equal(el(s, 'e5').見た目.pc.さわると, '浮く');
  M.applyRecipe(el(s, 'e8'), 'kitHoverCard');
  assert.equal(M.setItem(el(s, 'e8'), 'kitHoverCard', '種類', '裏返す').ok, true);
  assert.equal(checkSite(s).ok, true);
  assert.ok(M.rowOf('kitHoverCard').当てる(el(s, 'e8')), '子が 2 つなら名簿が読める');
  // 数が増える ↔ 1字ずつ出る
  assert.equal(M.applyRecipe(el(s, 'e2'), 'kitCountUp').ok, true);
  const t = M.applyRecipe(el(s, 'e2'), 'kitTyping');
  assert.equal(t.ok, false); assert.equal(t.text, NOTICES.kitTogether);
  M.dropRecipe(el(s, 'e2'), 'kitCountUp');
  assert.equal(M.applyRecipe(el(s, 'e2'), 'kitTyping').ok, true);
  assert.equal(M.applyRecipe(el(s, 'e2'), 'kitCountUp').ok, false);
  // 背景の絵
  M.applyRecipe(el(s, 'e5'), 'kitCanvasA');
  M.setItem(el(s, 'e5'), 'kitCanvasA', '数', 7);
  M.applyRecipe(el(s, 'e5'), 'kitSeason');
  const pc = el(s, 'e5').見た目.pc;
  assert.equal(pc.背景の絵, '季節の粒');
  assert.equal('背景絵の数' in pc, false, '前の絵の値は引きつがない');
  assert.deepEqual(M.appliedIds(el(s, 'e5')).filter((x) => /Canvas|Season/.test(x)), ['kitSeason']);
  assert.equal(checkSite(s).ok, true);
  // 出てくる + スクロール + さわると が一緒に当たる
  M.applyRecipe(el(s, 'e5'), 'kitReveal'); M.applyRecipe(el(s, 'e5'), 'kitScroll');
  assert.ok(['kitReveal', 'kitScroll', 'kitHoverCard'].every((x) => M.applyRecipe(el(s, 'e5'), x).ok));
  assert.ok(['kitReveal', 'kitScroll', 'kitHoverCard', 'kitSeason'].every((x) => M.appliedIds(el(s, 'e5')).includes(x)));
  assert.equal(checkSite(s).ok, true);
});

test('W19 部品 7 つ: 置く → サイトの形の確かめを通り・種類 kit と型が名簿どおり・戻す 1 回で元・項目の値を直せる', () => {
  for (const id of M.PART_IDS) {
    const s0 = site();
    const h = createHistory(s0);
    const pageId = s0.ページ[0].id;
    let made = null;
    const ok = h.apply((d) => { const r = P.placeKit(d, pageId, id, { parentId: d.ページ[0].中身.id, index: 2 }, d.絵); assert.equal(r.ok, true, id); made = r.id; });
    assert.equal(ok, true, id);
    assert.equal(checkSite(h.get()).ok, true, `${id}: ${JSON.stringify(checkSite(h.get()).errors || []).slice(0, 200)}`);
    const e = el(h.get(), made);
    if (id === 'kitProductCard') {
      assert.equal(e.種類, 'box'); assert.equal(e.子.length, 4); assert.equal(e.見た目.pc.さわると, '浮く');
      assert.ok(M.rowOf('kitHoverCard').当てる(e));
    } else {
      assert.equal(e.種類, 'kit'); assert.equal(e.中身.型, M.rowOf(id).型); assert.deepEqual(e.中身.値, {}); assert.equal('子' in e, false);
      assert.deepEqual(M.appliedIds(e), [id]);
      assert.equal(KIT_TYPES.has(e.中身.型), true);
      for (const f of M.fieldsFor(e, id)) {
        const good = f.spec.型 === '選ぶ' ? f.spec.選べる物.at(-1) : f.spec.型 === '整数' ? f.spec.範囲[1] : f.spec.型 === '色' ? '#112233' : 'あ';
        const d = clone(h.get());
        assert.equal(M.setItem(el(d, made), id, f.name, good).ok, true, `${id}/${f.name}`);
        assert.equal(checkSite(d).ok, true, `${id}/${f.name}`);
        assert.equal(M.valueOf(el(d, made), id, f), good);
        assert.equal(M.setItem(el(d, made), id, f.name, f.spec.型 === '整数' ? String(f.spec.範囲[1] + 1) : f.spec.型 === '色' ? 'zz' : f.spec.型 === '字' ? 'あ'.repeat(f.spec.字数 + 1) : '<b>').ok, false);
      }
    }
    assert.equal(h.counts().戻せる, 1, `${id}: 1 回の変更`);
    h.undo();
    assert.deepEqual(h.get(), s0, `${id}: 戻す 1 回で元`);
  }
});

test('W19 部品の「自由に置く」: Alt の置き方(自由)でも置ける', () => {
  const s0 = site();
  const h = createHistory(s0);
  let made = null;
  assert.equal(h.apply((d) => { const r = P.placeKit(d, d.ページ[0].id, 'kitSpinner', { parentId: d.ページ[0].中身.id, free: { kind: 'pc', left: 20, top: 30, boxH: 400 } }, d.絵); made = r.id; assert.equal(r.ok, true); }), true);
  assert.equal(checkSite(h.get()).ok, true);
  assert.equal(el(h.get(), made).種類, 'kit');
  assert.equal(el(h.get(), made).見た目.pc.位置, '自由');
});

test('W19 動きを落とす先の選び方: 点の下の、当てられる物のうちいちばん小さい物', () => {
  const s = site();
  const rects = [['e1', 0, 0, 1000, 900], ['e5', 100, 100, 400, 300], ['e2', 120, 120, 200, 40], ['e8', 600, 100, 300, 100], ['e81', 610, 110, 100, 30]];
  const pick = (pt, id) => P.pickTarget(s, s.ページ[0].id, pt, rects, id);
  assert.equal(pick({ x: 130, y: 130 }, 'kitReveal').id, 'e2', '文字がいちばん小さい');
  assert.equal(pick({ x: 130, y: 130 }, 'kitHoverCard').id, 'e5', '箱だけに使える動きは、文字の上でも、その文字を入れている箱に当たる');
  assert.equal(pick({ x: 300, y: 300 }, 'kitHoverCard').id, 'e5', '箱の何も無い所なら箱');
  assert.equal(pick({ x: 300, y: 300 }, 'kitTextFx').ok, false, '文字だけの動きは、文字の無い所では当たらない');
  assert.equal(pick({ x: 130, y: 130 }, 'kitButtonFeel').ok, false, 'ボタンが無ければ当たらない');
  assert.equal(pick({ x: 620, y: 120 }, 'kitTextFx').id, 'e81');
  assert.equal(pick({ x: 5000, y: 5 }, 'kitReveal').ok, false);
});

// ---------- 今の画面の動きの欄の決まり(tests/panels.test.mjs の U18)を、新しい欄に写した物 ----------
const field = (e, id, name) => M.fieldsFor(e, id).find((f) => f.name === name);

test('U18 写し: 選べる言葉と範囲は model の名簿と同じ(自分では決めない)', () => {
  const e = el(site(), 'e5');
  assert.deepEqual(field(e, 'kitReveal', '種類').spec.選べる物, ['ふわっと', '下から', '左から', '右から', '大きくなる', 'ぼかしから', '回りながら']);
  assert.deepEqual(field(e, 'kitScroll', 'スクロール').spec.選べる物, ['ゆっくり上へ', 'ゆっくり下へ', 'うすくなる']);
  assert.deepEqual(field(e, 'kitScroll', '強さ').spec.選べる物, ['弱い', 'ふつう', '強い']);
  assert.deepEqual(field(e, 'kitReveal', '遅らせる').spec.範囲, [0, 1000]);
  assert.deepEqual(field(e, 'kitReveal', '時間').spec.範囲, [200, 1500]);
  const covered = new Set(M.RECIPE_IDS.flatMap((id) => M.keysOf(id)));
  for (const k of MOTION_NAMES.keys()) assert.ok(covered.has(k), `欄がある: ${k}`);
});
test('U18 写し: 言葉の値の確かめ(空は消す・名簿の外は断る・スクロールの言葉は出てくるに入れない)', () => {
  const rev = field(el(site(), 'e5'), 'kitReveal', '種類').spec;
  assert.deepEqual(M.checkItem(rev, ''), { ok: true, value: undefined });
  assert.deepEqual(M.checkItem(rev, '下から'), { ok: true, value: '下から' });
  for (const bad of ['ぐるぐる', 'ふわっと ', 'FADE', '<b>', '下から;color:red', 'うすくなる']) assert.equal(M.checkItem(rev, bad).ok, false, bad);
  assert.equal(M.checkItem(field(el(site(), 'e5'), 'kitScroll', 'スクロール').spec, 'うすくなる').ok, true);
  assert.equal(M.checkItem(field(el(site(), 'e5'), 'kitScroll', '強さ').spec, '最強').text, NOTICES.lkBadValue);
});
test('U18 写し: 数の値の境目(遅らせる 0〜1000・時間 200〜1500・整数だけ)', () => {
  const e = el(site(), 'e5');
  const wait = field(e, 'kitReveal', '遅らせる').spec;
  const dur = field(e, 'kitReveal', '時間').spec;
  for (const [sp, t, v] of [[wait, '0', 0], [wait, '1000', 1000], [wait, ' 250 ', 250], [dur, '200', 200], [dur, '1500', 1500], [dur, '600', 600]]) assert.deepEqual(M.checkItem(sp, t), { ok: true, value: v }, t);
  for (const [sp, t] of [[wait, '-1'], [wait, '1001'], [dur, '199'], [dur, '1501'], [dur, '0'], [wait, '1.5'], [wait, '1e3'], [wait, 'abc'], [wait, '９']]) assert.equal(M.checkItem(sp, t).ok, false, t);
  assert.deepEqual(M.checkItem(wait, ''), { ok: true, value: undefined });
  assert.deepEqual(M.checkItem(dur, '   '), { ok: true, value: undefined });
  assert.match(M.checkItem(wait, '1001').text, /0/);
  assert.match(M.checkItem(wait, '1001').text, /1000/);
});
test('U18 写し: 出す欄 — 当てた物だけ出る(出てくるがあれば待ち・時間・スクロールがあれば強さ)', () => {
  assert.deepEqual(M.appliedIds({ id: 'x', 種類: 'text' }), []);
  assert.deepEqual(M.appliedIds({ id: 'x', 種類: 'text', 動き: { 出てくる: '下から' } }), ['kitReveal']);
  assert.deepEqual(M.appliedIds({ id: 'x', 種類: 'text', 動き: { スクロール: 'うすくなる' } }), ['kitScroll']);
  assert.deepEqual(M.appliedIds({ id: 'x', 種類: 'text', 動き: { 出てくる: 'ふわっと', スクロール: 'うすくなる' } }), ['kitReveal', 'kitScroll']);
});
test('U18-1 写し: 出てくる 7 種・スクロール 3 種を入れる・消す・戻す。出てくるを消すと待ち・時間も消え、空になれば「動き」ごと消える', () => {
  const h = createHistory(site());
  const put = (id, name, v, opt) => h.apply((d) => { const e = el(d, 'e5'); if (!M.isOn(e, id)) M.applyRecipe(e, id); const r = M.setItem(e, id, name, v); if (!r.ok) throw new Error('refused'); }, opt);
  for (const v of ['ふわっと', '下から', '左から', '右から', '大きくなる', 'ぼかしから', '回りながら']) { put('kitReveal', '種類', v); assert.equal(el(h.get(), 'e5').動き.出てくる, v); assert.equal(checkSite(h.get()).ok, true, v); }
  for (const v of ['ゆっくり上へ', 'ゆっくり下へ', 'うすくなる']) { put('kitScroll', 'スクロール', v); assert.equal(el(h.get(), 'e5').動き.スクロール, v); assert.equal(checkSite(h.get()).ok, true, v); }
  assert.equal(put('kitScroll', 'スクロール', 'うすくなる'), false, '同じ値なら積まない');
  put('kitScroll', '強さ', '強い'); put('kitReveal', '遅らせる', 100); put('kitReveal', '時間', 800);
  assert.deepEqual(el(h.get(), 'e5').動き, { 出てくる: '回りながら', スクロール: 'うすくなる', 強さ: '強い', 遅らせる: 100, 時間: 800 });
  assert.equal(checkSite(h.get()).ok, true);
  h.apply((d) => { M.dropRecipe(el(d, 'e5'), 'kitReveal'); });
  assert.deepEqual(el(h.get(), 'e5').動き, { スクロール: 'うすくなる', 強さ: '強い' }, '出てくるを消すと 待ち・時間も消える');
  h.apply((d) => { M.dropRecipe(el(d, 'e5'), 'kitScroll'); });
  assert.equal('動き' in el(h.get(), 'e5'), false, '空になれば「動き」ごと消える');
  assert.equal(h.undo(), true);
  assert.deepEqual(el(h.get(), 'e5').動き, { スクロール: 'うすくなる', 強さ: '強い' });
  assert.equal(checkSite(h.get()).ok, true);
});
test('U18 写し: 数を続けて打っても、欄を出るまで履歴は 1 回(まとめ)・戻すで元に戻る', () => {
  const h = createHistory(site());
  h.apply((d) => { M.applyRecipe(el(d, 'e5'), 'kitReveal'); });
  const before = h.counts().戻せる;
  for (const n of [1, 12, 120, 150]) h.apply((d) => { M.setItem(el(d, 'e5'), 'kitReveal', '遅らせる', n); }, { まとめ: 'kit:e5:遅らせる' });
  h.close();
  assert.equal(h.counts().戻せる, before + 1);
  assert.equal(el(h.get(), 'e5').動き.遅らせる, 150);
  h.undo();
  assert.equal('遅らせる' in el(h.get(), 'e5').動き, false);
});
test('U18 写し: 悪い見本 — 範囲の外・知らない名前を直に入れても、サイトの形の確かめが断る', () => {
  const s = site();
  el(s, 'e5').動き = { 出てくる: '下から', 遅らせる: 1001 };
  assert.equal(checkSite(s).ok, false);
  el(s, 'e5').動き = { ぐるぐる: 1 };
  assert.equal(checkSite(s).ok, false);
  const t = site();
  M.applyRecipe(el(t, 'e5'), 'kitReveal'); M.setItem(el(t, 'e5'), 'kitReveal', '遅らせる', 1000);
  assert.equal(checkSite(t).ok, true);
});
test('U18 写し: 欄に出す今の値 — 無い時はふだんの値(0・600・ふつう)・あればその値', () => {
  const e = { id: 'x', 種類: 'box', 動き: {} };
  const v = (id, name) => M.valueOf(e, id, field(e, id, name));
  assert.equal(v('kitReveal', '遅らせる'), 0);
  assert.equal(v('kitReveal', '時間'), 600);
  assert.equal(v('kitScroll', '強さ'), 'ふつう');
  e.動き = { 時間: 250, 強さ: '弱い' };
  assert.equal(v('kitReveal', '時間'), 250);
  assert.equal(v('kitScroll', '強さ'), '弱い');
});

// ---------- 書き方の決まり ----------
const SRC = (f) => fs.readFileSync(path.join(ROOT, 'public', 'v4', f), 'utf8');
const noComments = (t) => t.split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
test('W19 書き方の決まり: innerHTML などを使わない・style 属性を書かない・CSS に style 指定の言葉が無い・字は 14px 以上・押す所は 44px 以上', () => {
  for (const f of ['kits-panel.js', 'motion-panel.js']) {
    const t = noComments(SRC(f));
    for (const bad of [/innerHTML/, /outerHTML/, /insertAdjacentHTML/, /document\.write/, /\beval\s*\(/, /new Function/, /setAttribute\(\s*['"]style/, /\.cssText/, /<style/]) assert.equal(bad.test(t), false, `${f}: ${bad}`);
  }
  const css = SRC('kits-panel.css');
  const sizes = [...css.matchAll(/font-size:\s*([0-9.]+)px/g)].map((m) => Number(m[1]));
  assert.ok(sizes.length > 5 && sizes.every((n) => n >= 14), `字の大きさ ${sizes}`);
  for (const sel of ['.kp-card', '.mp-input', '.mp-btn', '.mp-color']) {
    const m = css.match(new RegExp(sel.replace('.', '\\.') + '\\s*\\{[^}]*\\}'));
    assert.ok(m && /(min-height|height):\s*(4[4-9]|[5-9][0-9])px/.test(m[0]), `${sel} の高さ 44px 以上`);
  }
  // 画面に出す字は words.mjs から: 絵記号の名前は icons.mjs にある物だけ
  const w = noComments(SRC('kits-panel.js'));
  for (const m of w.matchAll(/kit[A-Za-z]+: '([a-zA-Z]+)'/g)) assert.ok(['motion', 'down', 'box', 'button', 'assets', 'text', 'look', 'stackH', 'add', 'part', 'flow'].includes(m[1]), m[1]);
});
test('W19 つなぎ: parts.mjs の名前と同じ名前のファイルがあり、どちらも mount を出す', () => {
  for (const f of ['kits-panel.js', 'motion-panel.js']) assert.equal(typeof { 'kits-panel.js': P, 'motion-panel.js': M }[f].mount, 'function');
  assert.ok(walkElements);
});
