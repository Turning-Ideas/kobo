// 単位 F4: はみ出したら箱を伸ばす見張り(public/v4/box-fit.js)の計画 planFit と applyFit
// 実行: node --test tests/v4-box-fit.test.mjs   (本物のブラウザは tests/v4-freedom-fit-browser.mjs)
import test from 'node:test';
import assert from 'node:assert/strict';
import { newSite, checkSite } from '../public/shared/model.mjs';
import { planFit, applyFit, mount } from '../public/v4/box-fit.js';

const J = (x) => JSON.stringify(x);
const copy = (x) => JSON.parse(J(x));

// 根(高さ 200 の px)の中に 並ぶ文字 e2・自由の文字 e3(上 50)
function base(rootView) {
  const s = newSite('試験', { id: 'abcdefghij12', now: '2026-12-08T10:00:00+09:00' });
  const root = s.ページ[0].中身;
  if (rootView) root.見た目 = rootView;
  root.子 = [
    { id: 'e2', 種類: 'text', 中身: { 字: 'あ', 見出しの段: 'p' } },
    { id: 'e3', 種類: 'text', 中身: { 字: 'い', 見出しの段: 'p' }, 見た目: { pc: { 位置: '自由', 置く所: { 左: 10, 上: 50 } }, tablet: { 位置: '並ぶ' } } },
  ];
  return s;
}
const pid = (s) => s.ページ[0].id;
const rootId = (s) => s.ページ[0].中身.id;
const R = (y, h) => ({ x: 0, y, w: 100, h });
// 根は 0〜200。e2 は 0〜30、e3 は 50〜80(はみ出さない形)
const fit = (id) => ({ [id]: R(0, 200), e2: R(0, 30), e3: R(50, 30) });
const PX = { pc: { 高さ: 200 } };
const pc = { widthKind: 'pc' };

test('はみ出し無し=空', () => {
  const s = base(PX);
  assert.deepEqual(planFit(s, pid(s), fit(rootId(s)), pc), []);
});
test('1px までの誤差は直さない・2px 超えたら直す', () => {
  const s = base(PX);
  const r = fit(rootId(s));
  r.e3 = R(50, 151); // 下端 201
  assert.deepEqual(planFit(s, pid(s), r, pc), []);
  r.e3 = R(50, 152); // 下端 202
  assert.deepEqual(planFit(s, pid(s), r, pc), [{ id: rootId(s), height: 202 }]);
});
test('並ぶ子がはみ出す=数(下の内余白を足す)', () => {
  const s = base({ pc: { 高さ: 200, 内余白: [10, 10, 24, 10] } });
  const r = fit(rootId(s));
  r.e2 = R(0, 300); // 並ぶ子の下端 300 + 内余白 24
  assert.deepEqual(planFit(s, pid(s), r, pc), [{ id: rootId(s), height: 324 }]);
});
test('自由の子がはみ出す=数(余白は足さない・切り上げ)', () => {
  const s = base({ pc: { 高さ: 200, 内余白: [10, 10, 24, 10] } });
  const r = fit(rootId(s));
  r.e3 = R(350.2, 60); // 下端 410.2
  assert.deepEqual(planFit(s, pid(s), r, pc), [{ id: rootId(s), height: 411 }]);
});
test('箱の上端が 0 でない時は、上端からの高さ', () => {
  const s = base(PX);
  const r = fit(rootId(s));
  r[rootId(s)] = R(100, 200);
  r.e2 = R(100, 30);
  r.e3 = R(150, 300); // 下端 450 → 450 - 100
  assert.deepEqual(planFit(s, pid(s), r, pc), [{ id: rootId(s), height: 350 }]);
});
test('2000 を超える=auto(中身に合わせる)・ちょうど 2000 は数', () => {
  const s = base(PX);
  const r = fit(rootId(s));
  r.e3 = R(50, 2000); // 下端 2050
  assert.deepEqual(planFit(s, pid(s), r, pc), [{ id: rootId(s), height: 'auto' }]);
  r.e3 = R(50, 1950); // 下端 2000
  assert.deepEqual(planFit(s, pid(s), r, pc), [{ id: rootId(s), height: 2000 }]);
});
test('「切る」の箱=空', () => {
  const s = base({ pc: { 高さ: 200, はみ出し: '切る' } });
  const r = fit(rootId(s));
  r.e3 = R(50, 900);
  assert.deepEqual(planFit(s, pid(s), r, pc), []);
});
test('自由の子が無い px の箱=空', () => {
  const s = base(PX);
  delete s.ページ[0].中身.子[1].見た目;
  const r = fit(rootId(s));
  r.e2 = R(0, 900);
  assert.deepEqual(planFit(s, pid(s), r, pc), []);
});
test('高さが「中身に合わせる」(指定なし)の箱=空', () => {
  const s = base(null);
  const r = fit(rootId(s));
  r.e3 = R(50, 900);
  assert.deepEqual(planFit(s, pid(s), r, pc), []);
});
test('タブレット・スマホの幅=空', () => {
  const s = base(PX);
  const r = fit(rootId(s));
  r.e3 = R(50, 900);
  assert.deepEqual(planFit(s, pid(s), r, { widthKind: 'tablet' }), []);
  assert.deepEqual(planFit(s, pid(s), r, { widthKind: 'phone' }), []);
  assert.deepEqual(planFit(s, pid(s), r, {}), []);
});
test('測り無し=空(箱の測りが無い・測り自体が無い・子の測りが無い)', () => {
  const s = base(PX);
  const r = fit(rootId(s));
  r.e3 = R(50, 900);
  const noBox = copy(r);
  delete noBox[rootId(s)];
  assert.deepEqual(planFit(s, pid(s), noBox, pc), []);
  assert.deepEqual(planFit(s, pid(s), () => null, pc), []);
  assert.deepEqual(planFit(s, pid(s), null, pc), []);
  const noKid = copy(r);
  delete noKid.e3;
  assert.deepEqual(planFit(s, pid(s), noKid, pc), []);
});
test('Map でも関数でも同じ答え・別のページ id=空', () => {
  const s = base(PX);
  const r = fit(rootId(s));
  r.e3 = R(50, 900);
  const want = [{ id: rootId(s), height: 950 }];
  assert.deepEqual(planFit(s, pid(s), new Map(Object.entries(r)), pc), want);
  assert.deepEqual(planFit(s, pid(s), (id) => r[id] || null, pc), want);
  assert.deepEqual(planFit(s, 'zzz', r, pc), []);
});
test('入れ子の箱: 中の px の箱だけ直す', () => {
  const s = newSite('試験', { id: 'abcdefghij12', now: '2026-12-08T10:00:00+09:00' });
  s.ページ[0].中身.子 = [
    { id: 'e2', 種類: 'box', 中身: {}, 見た目: { pc: { 高さ: 100 } }, 子: [
      { id: 'e3', 種類: 'text', 中身: { 字: 'あ', 見出しの段: 'p' }, 見た目: { pc: { 位置: '自由', 置く所: { 左: 0, 上: 0 } } } },
    ] },
  ];
  const root = rootId(s);
  const plan = planFit(s, pid(s), { [root]: R(0, 400), e2: R(10, 100), e3: R(10, 250) }, pc);
  assert.deepEqual(plan, [{ id: 'e2', height: 250 }]);
});

test('形が四角以外の箱(丸・星 など)は伸ばさない(比を保つ物)。形なし・「四角」は今までどおり伸ばす', () => {
  const mk = (shape) => {
    const s = newSite('試験', { id: 'abcdefghij12', now: '2026-12-08T10:00:00+09:00' });
    s.ページ[0].中身.子 = [
      { id: 'e2', 種類: 'box', 中身: {}, 見た目: { pc: { 高さ: 100, ...(shape ? { 形: shape } : {}) } }, 子: [
        { id: 'e3', 種類: 'text', 中身: { 字: 'あ', 見出しの段: 'p' }, 見た目: { pc: { 位置: '自由', 置く所: { 左: 0, 上: 0 } } } },
      ] },
    ];
    return s;
  };
  const rects = (s) => ({ [rootId(s)]: R(0, 400), e2: R(10, 100), e3: R(10, 250) });
  for (const shape of ['丸', '三角', 'ひし形', '五角形', '六角形', '星', '矢印']) {
    const s = mk(shape);
    assert.equal(checkSite(s).ok, true, `${shape}: 試験のサイトの形が正しい`);
    assert.deepEqual(planFit(s, pid(s), rects(s), pc), [], shape);
  }
  // 〔対照〕同じ測りで、形なし・「四角」は伸ばす(上の「空」が、測りのせいではない事)
  for (const shape of [null, '四角']) {
    const s = mk(shape);
    assert.deepEqual(planFit(s, pid(s), rects(s), pc), [{ id: 'e2', height: 250 }], String(shape));
  }
});

test('出した計画を入れた形が checkSite を通る・PC の高さだけ変わる(タブレットの差分は触らない)', () => {
  const s = base({ pc: { 高さ: 200 }, tablet: { 高さ: '中身に合わせる' } });
  const r = fit(rootId(s));
  r.e3 = R(50, 900);
  const d = copy(s);
  assert.equal(applyFit(d, planFit(s, pid(s), r, pc)), 1);
  assert.equal(checkSite(d).ok, true);
  assert.equal(d.ページ[0].中身.見た目.pc.高さ, 950);
  assert.equal(d.ページ[0].中身.見た目.tablet.高さ, '中身に合わせる');
  const r2 = fit(rootId(s));
  r2.e3 = R(50, 2500);
  const d2 = copy(s);
  applyFit(d2, planFit(s, pid(s), r2, pc));
  assert.equal(checkSite(d2).ok, true);
  assert.equal(d2.ページ[0].中身.見た目.pc.高さ, '中身に合わせる');
});
test('直したあとの測りでもう一度見ると空(止まる)', () => {
  const s = base(PX);
  const r = fit(rootId(s));
  r.e3 = R(50, 900);
  const d = copy(s);
  applyFit(d, planFit(s, pid(s), r, pc));
  r[rootId(s)] = R(0, 950);
  assert.deepEqual(planFit(d, pid(d), r, pc), []);
});

// ---- 動き(mount)を、偽の studio で ----
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// 偽の studio: 箱が はみ出している形・測りは live・描いた数は bump() で増える。change の呼びを数える
function fake({ width = 'pc', page = 'p1' } = {}) {
  const site = base(PX);
  const rects = fit(rootId(site));
  rects.e3 = R(50, 900); // はみ出している
  const f = {
    site, changes: [], listeners: new Set(), drawnN: 1, dragging: false, textEditing: false, readOnly: false, w: width, pg: page,
    canvas: { 状態: () => ({ 描いた数: f.drawnN }) },
    overlay: { live: () => true, stageRectOf: (id) => rects[id] || null },
    width: () => ({ kind: f.w }),
    page: () => pid(site),
    site_: null,
    on(fn) { f.listeners.add(fn); return () => f.listeners.delete(fn); },
    emit(e) { for (const fn of [...f.listeners]) fn(e); },
    change(fn, opt) { f.changes.push(opt); fn(site); return { ok: true }; },
  };
  f.site = { read: () => site, raw: site };
  return f;
}
const hookDoc = (el) => ({ activeElement: el });

test('N3: 変更の種類が apply の時だけ動く(assets・undo・redo・replace では動かない)', async () => {
  for (const change of ['assets', 'undo', 'redo', 'replace']) {
    const f = fake();
    mount(f, { waitMax: 300, doc: hookDoc(null) });
    f.emit({ type: 'site', change });
    f.drawnN++;
    await sleep(250);
    assert.equal(f.changes.length, 0, change);
  }
  const f = fake();
  mount(f, { waitMax: 300, doc: hookDoc(null) });
  f.emit({ type: 'site', change: 'apply' });
  f.drawnN++;
  await sleep(250);
  assert.equal(f.changes.length, 1);
  assert.deepEqual(f.changes[0], { amend: true });
});
test('N3: assets は、待っている最中の見張りを切らない(apply の待ちはそのまま直す)', async () => {
  const f = fake();
  mount(f, { waitMax: 600, doc: hookDoc(null) });
  f.emit({ type: 'site', change: 'apply' });
  f.emit({ type: 'site', change: 'assets' });
  f.drawnN++;
  await sleep(250);
  assert.equal(f.changes.length, 1);
});
test('N4: 待つ間にページか幅が変わったら、その回は捨てる', async () => {
  for (const type of ['page', 'width']) {
    const f = fake();
    mount(f, { waitMax: 600, doc: hookDoc(null) });
    f.emit({ type: 'site', change: 'apply' });
    f.emit({ type, id: 'x', value: 'pc' });
    f.drawnN++;
    await sleep(250);
    assert.equal(f.changes.length, 0, type);
  }
});
test('N2: 字をその場で直している間・文字の欄に的がある間・引いている間は直さず、終わってから 1 回直す', async () => {
  const cases = [
    ['編集中', (f) => { f.textEditing = true; }, (f) => { f.textEditing = false; }, hookDoc(null)],
    ['引いている間', (f) => { f.dragging = true; }, (f) => { f.dragging = false; }, hookDoc(null)],
  ];
  for (const [name, on, off, doc] of cases) {
    const f = fake();
    on(f);
    mount(f, { waitMax: 300, doc });
    f.emit({ type: 'site', change: 'apply' });
    f.drawnN++;
    await sleep(500); // waitMax(300)より長く待っても、待ち続ける
    assert.equal(f.changes.length, 0, name);
    off(f);
    await sleep(200);
    assert.equal(f.changes.length, 1, name + ' 終わってから 1 回');
  }
  for (const [tag, type, typing] of [['INPUT', 'number', true], ['TEXTAREA', '', true], ['INPUT', 'checkbox', false], ['BUTTON', '', false]]) {
    const f = fake();
    const el = { tagName: tag, type, isContentEditable: false };
    const doc = hookDoc(el);
    mount(f, { waitMax: 300, doc });
    f.emit({ type: 'site', change: 'apply' });
    f.drawnN++;
    await sleep(300);
    assert.equal(f.changes.length, typing ? 0 : 1, tag + type);
    if (typing) { doc.activeElement = null; await sleep(200); assert.equal(f.changes.length, 1, tag + ' 欄を出てから 1 回'); }
  }
  const f = fake();
  const doc = hookDoc({ tagName: 'DIV', isContentEditable: true });
  mount(f, { waitMax: 300, doc });
  f.emit({ type: 'site', change: 'apply' });
  f.drawnN++;
  await sleep(300);
  assert.equal(f.changes.length, 0, 'contenteditable');
  doc.activeElement = null; // 待ちを終わらせる(終わらないと試験の処理が終わらない)
  await sleep(200);
  assert.equal(f.changes.length, 1);
});
