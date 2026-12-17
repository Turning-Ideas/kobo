// 単位 Z1: 形のデータと描き方(設計書 書き戻し 2 の 3 章・6 章 Z1・10-4・10-5)
// 動かし方: node --test tests/z1-shape.test.mjs
// 見る物: 形の 8 値 × 箱・絵 / 断る 3 通り(知らない値・箱と絵のほか・タブレットとスマホ) / 版 2・3(画面・サーバー・ネット版の保存) /
//         clip-path は決まった表から(見本のプレビューの SH と同じ値) / 縦横の比 / 形なしのサイトは 1 字も変わらない(指紋は render.test.mjs の W2-0)。
// 書き先は 出力/_tmp/ の下だけ(終わりに片づけ)。外へ通信しない。番号は使わない。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import {
  newSite, checkSite, checkStyleBlock, STYLE_NAMES, SHAPE_NAMES,
  FORMAT_VERSION, NEW_ITEMS_VERSION, NEWEST_FORMAT_VERSION, READABLE_VERSIONS,
  usesNewItems, formatVersionFor, stampFormatVersion,
} from '../public/shared/model.mjs';
import { renderCss, renderSite, renderPage, styleToDecls, SHAPE_CLIP } from '../public/shared/render.mjs';
import { stampVersion } from '../public/v4/saver.mjs';
import { createStore } from '../lib/store.mjs';
import { createKuchi } from '../public/net/kuchi-net.mjs';
import { createSagyou, createMemoryStore } from '../public/net/sagyou.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `z1-shape-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { safeCleanTmp(TMP, { workDir: ROOT }); });

const NOW = '2026-12-16T22:00:00+09:00';
const clone = (x) => JSON.parse(JSON.stringify(x));
const ASSET = { id: 'a1', ファイル: 'a1.webp', 種類: 'image/webp', 横: 1200, 縦: 800, バイト: 1000, 元の名前: 'shop.webp', 隠す: false, 向き: 1 };
const BOX = (id, 見た目, 子 = [], extra = {}) => ({ id, 種類: 'box', 中身: {}, 子, ...(見た目 ? { 見た目 } : {}), ...extra });
const IMG = (id, 見た目) => ({ id, 種類: 'image', 中身: { 絵: 'a1', 説明: '店の写真' }, ...(見た目 ? { 見た目 } : {}) });
const TXT = (id, 見た目) => ({ id, 種類: 'text', 中身: { 字: 'あ', 見出しの段: 'p' }, ...(見た目 ? { 見た目 } : {}) });
function site(children, rootLook) {
  const s = newSite('形の試験', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = BOX('e1', rootLook, children);
  s.絵 = [clone(ASSET)];
  return s;
}
const errorsOf = (s) => checkSite(s).errors;
const mustPass = (s, label) => assert.equal(checkSite(s).ok, true, `${label}: ${JSON.stringify(errorsOf(s).slice(0, 3))}`);
function mustFail(s, code, label) {
  const r = checkSite(s);
  assert.equal(r.ok, false, `${label}: 通ってしまった`);
  assert.ok(r.errors.some((e) => e.コード === code), `${label}: ${JSON.stringify(r.errors.slice(0, 3))}`);
}
const ruleOf = (css, cls) => { const m = new RegExp(`\\.${cls}\\{([^}]*)\\}`).exec(css); return m ? m[1] : null; };
const pcPart = (css) => css.split('@media')[0];
const mediaPart = (css, q) => { const i = css.indexOf(`@media ${q}`); if (i < 0) return ''; const rest = css.slice(i); const j = rest.indexOf('@media', 6); return j < 0 ? rest : rest.slice(0, j); };

// ---------- データ ----------
test('Z1-1 形の名簿: 8 つの値・箱と絵だけ・PC だけ', () => {
  assert.deepEqual([...SHAPE_NAMES], ['四角', '丸', '三角', 'ひし形', '五角形', '六角形', '星', '矢印']);
  const spec = STYLE_NAMES.get('形');
  assert.deepEqual([...spec.選べる物], [...SHAPE_NAMES]);
  assert.deepEqual([...spec.使える種類], ['box', 'image']);
  assert.equal(spec.PCだけ, true);
});

test('Z1-2 8 つの値 × 箱・絵 が通る(16 通り)', () => {
  let n = 0;
  for (const v of SHAPE_NAMES) {
    mustPass(site([BOX('e2', { pc: { 形: v, 幅: 120, 高さ: 120 } })]), `箱 ${v}`); n++;
    mustPass(site([IMG('e2', { pc: { 形: v, 幅: 120, 高さ: 120 } })]), `絵 ${v}`); n++;
    assert.equal(checkStyleBlock({ 形: v }, 'box').ok, true);
    assert.equal(checkStyleBlock({ 形: v }, 'image').ok, true);
  }
  assert.equal(n, 16);
});

test('Z1-3 断る 1: 知らない値(名簿の外・数・空・CSS の書き方)', () => {
  for (const v of ['楕円', 'まる', '', 1, null, ['丸'], 'ellipse(50% 50%)', 'polygon(0 0,100% 0,50% 100%)']) {
    mustFail(site([BOX('e2', { pc: { 形: v } })]), typeof v === 'string' && /\(/.test(v) ? '選べる物の外' : '選べる物の外', `箱 ${JSON.stringify(v)}`);
    mustFail(site([IMG('e2', { pc: { 形: v } })]), '選べる物の外', `絵 ${JSON.stringify(v)}`);
  }
  mustFail(site([BOX('e2', { pc: { 形: 'url(x)' } })]), '使えない書き方', 'url( は自由な CSS の守りが先に断る');
});

test('Z1-4 断る 2: 箱と絵のほかの種類(文字・ボタン・問い・フォーム・動画・項目)', () => {
  const others = [
    TXT('e2', { pc: { 形: '丸' } }),
    { id: 'e2', 種類: 'button', 中身: { 字: '押す' }, 見た目: { pc: { 形: '丸' } } },
    { id: 'e2', 種類: 'qa', 中身: { 問い: 'a', 答え: 'b' }, 見た目: { pc: { 形: '丸' } } },
    { id: 'e2', 種類: 'form', 中身: {}, 子: [], 見た目: { pc: { 形: '丸' } } },
  ];
  for (const el of others) mustFail(site([el]), '部品に合わない', el.種類);
  for (const kind of ['text', 'button', 'qa', 'form', 'video', 'field', 'kit']) {
    const r = checkStyleBlock({ 形: '丸' }, kind);
    assert.equal(r.ok, false, kind);
    assert.equal(r.errors[0].コード, '部品に合わない', kind);
  }
});

test('Z1-5 断る 3: タブレット・スマホの見た目に書いた形(値が正しくても)', () => {
  for (const bp of ['tablet', 'phone']) {
    mustFail(site([BOX('e2', { pc: { 形: '丸' }, [bp]: { 形: '三角' } })]), '幅に合わない', `箱 ${bp}`);
    mustFail(site([IMG('e2', { [bp]: { 形: '四角' } })]), '幅に合わない', `絵 ${bp}`);
    const r = checkStyleBlock({ 形: '丸' }, 'box', bp);
    assert.equal(r.ok, false);
    assert.equal(r.errors[0].コード, '幅に合わない');
  }
  assert.equal(checkStyleBlock({ 形: '丸' }, 'box', 'pc').ok, true);
  assert.equal(checkStyleBlock({ 形: '丸' }, 'box', 'wide').ok, false, '知らない幅の名前');
  // ほかの名前は、今までどおりタブレット・スマホに書ける
  mustPass(site([BOX('e2', { pc: { 形: '丸', 幅: 400, 高さ: 400 }, tablet: { 幅: 300, 高さ: 300 }, phone: { 幅: 200 } })]), '幅と高さは幅ごと');
});

// ---------- 版 ----------
test('Z1-6 版の数: 書くのは 2・新しい項目つきは 3・開けるのは 1・2・3・4 は断る', () => {
  assert.equal(FORMAT_VERSION, 2);
  assert.equal(NEW_ITEMS_VERSION, 3);
  assert.equal(NEWEST_FORMAT_VERSION, 3);
  assert.deepEqual([...READABLE_VERSIONS], [1, 2, 3]);
  const s = site([BOX('e2', { pc: { 形: '丸' } })]);
  for (const v of [1, 2, 3]) mustPass({ ...s, 形の版: v }, `版 ${v}`);
  const r = checkSite({ ...s, 形の版: 4 });
  assert.equal(r.ok, false);
  assert.equal(r.新しい版, true);
});

test('Z1-7 usesNewItems: 形の名前があれば true(ページ・2 枚目・深い所・作業スペース・保存した部品)・無ければ false・こわれた形でも投げない', () => {
  const plain = site([BOX('e2', { pc: { 幅: 120, 丸み: 8 } }), IMG('e3', { pc: { はめ方: '切る' } })]);
  assert.equal(usesNewItems(plain), false);
  assert.equal(formatVersionFor(plain), 2);
  const shaped = site([BOX('e2', null, [BOX('e3', null, [IMG('e4', { pc: { 形: '星' } })])])]);
  assert.equal(usesNewItems(shaped), true);
  assert.equal(formatVersionFor(shaped), 3);
  // 「四角」でも名前があれば新しい項目(前の版の工房は、名前そのものを知らない)
  assert.equal(usesNewItems(site([BOX('e2', { pc: { 形: '四角' } })])), true);
  const p2 = clone(plain);
  p2.ページ.push({ id: 'p2', ファイル名: 'menu', 名前: 'メニュー', 中身: BOX('e9', null, [BOX('e10', { pc: { 形: '矢印' } })]) });
  mustPass(p2, '2 枚目');
  assert.equal(usesNewItems(p2), true);
  const ws = clone(plain);
  ws.作業スペース = [{ 要素: BOX('e2', { pc: { 形: '丸' } }), 左: 0, 上: 0, 幅: 200 }];
  mustPass(ws, '作業スペース');
  assert.equal(usesNewItems(ws), true);
  const parts = clone(plain);
  parts.部品 = [{ id: 'b1', 名前: '丸い箱', 要素: BOX('e2', { pc: { 形: '丸' } }) }];
  mustPass(parts, '部品');
  assert.equal(usesNewItems(parts), true);
  for (const bad of [null, undefined, 1, 'x', [], {}, { ページ: 5 }, { ページ: [null, { 中身: 7 }, { 中身: { 見た目: 'x', 子: [null, 3] } }] }, { 作業スペース: [1], 部品: [{ 要素: null }] }]) {
    assert.equal(usesNewItems(bad), false, JSON.stringify(bad));
  }
});

test('Z1-8 stampFormatVersion・stampVersion: 使えば 3・使わなければ 2・元は書きかえない・知らない版は触らない', () => {
  const plain = site([BOX('e2', { pc: { 幅: 120 } })]);
  const shaped = site([BOX('e2', { pc: { 形: '丸' } })]);
  for (const stamp of [stampFormatVersion, stampVersion]) {
    assert.equal(stamp(plain), plain, '版 2・形なしは元のまま(写しを作らない)');
    assert.equal(stamp({ ...plain, 形の版: 1 }).形の版, 2);
    assert.equal(stamp({ ...plain, 形の版: 3 }).形の版, 2, '使わなくなった版 3 は 2 に戻る');
    const st = stamp(shaped);
    assert.equal(st.形の版, 3);
    assert.equal(shaped.形の版, 2, '元の形は書きかえない');
    assert.deepEqual(Object.keys(st), Object.keys(shaped), '名前の順は同じ');
    assert.equal(stamp({ ...shaped, 形の版: 1 }).形の版, 3);
    const v3 = { ...shaped, 形の版: 3 };
    assert.equal(stamp(v3), v3);
    assert.equal(stamp({ ...shaped, 形の版: 4 }).形の版, 4);
    assert.equal(stamp({ ...plain, 形の版: 99 }).形の版, 99);
    for (const x of [null, undefined, 5, 'a']) assert.equal(stamp(x), x);
    const arr = [];
    assert.equal(stamp(arr), arr);
  }
  // raise:false(サーバー・ネット版が受ける時): 2 と 3 の境目だけ直す。版 1・版なしは、そのまま
  const keep = (s) => stampFormatVersion(s, { raise: false });
  assert.equal(keep({ ...plain, 形の版: 1 }).形の版, 1);
  assert.equal(keep({ ...plain, 形の版: 3 }).形の版, 2);
  assert.equal(keep(shaped).形の版, 3);
  assert.equal(keep({ ...shaped, 形の版: 1 }).形の版, 3);
  const noVer = clone(plain); delete noVer.形の版;
  assert.equal('形の版' in keep(noVer), false, '版なしは足さない(確かめが断る)');
});

test('Z1-9 PC 版の保存(lib/store.mjs): 形を使ったサイトだけ版 3 でファイルに書く・外すと 2 に戻る・残す(createFrom)も同じ', () => {
  const store = createStore({ outDir: path.join(TMP, 'pc') });
  const made = store.createSite('版の試験');
  assert.equal(made.ok, true);
  const id = made.site.id;
  const onDisk = () => JSON.parse(fs.readFileSync(store.siteFile(id), 'utf8'));
  assert.equal(onDisk().形の版, 2);
  const withShape = clone(made.site);
  withShape.ページ[0].中身.子 = [BOX('e2', { pc: { 形: '丸', 幅: 120, 高さ: 120 } })];
  // 画面が版 2 のまま送っても(古い画面の控え)、書く時に 3 になる
  const r1 = store.saveSite(id, made.site.保存の番号, withShape);
  assert.equal(r1.ok, true, JSON.stringify(r1));
  assert.equal(r1.site.形の版, 3);
  assert.equal(onDisk().形の版, 3);
  assert.equal(store.openSite(id).site.形の版, 3, '版 3 を開ける');
  const kept = store.createFrom(id, r1.site);
  assert.equal(kept.ok, true, JSON.stringify(kept));
  assert.equal(kept.site.形の版, 3);
  // 形を外して保存すると 2 に戻る(版 3 のまま送っても)
  const noShape = clone(r1.site);
  noShape.ページ[0].中身.子 = [BOX('e2', { pc: { 幅: 120, 高さ: 120 } })];
  const r2 = store.saveSite(id, r1.site.保存の番号, noShape);
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.equal(onDisk().形の版, 2);
  // 版 1 のまま・形なしは、今までどおり 1 のまま書く(サーバーは上げない)
  const r3 = store.saveSite(id, r2.site.保存の番号, { ...r2.site, 形の版: 1 });
  assert.equal(r3.ok, true);
  assert.equal(onDisk().形の版, 1);
  // 知らない版(4)は断り、ファイルは変わらない
  const before = fs.readFileSync(store.siteFile(id), 'utf8');
  const r4 = store.saveSite(id, r3.site.保存の番号, { ...withShape, 形の版: 4 });
  assert.equal(r4.ok, false);
  assert.equal(r4.status, 422);
  assert.equal(fs.readFileSync(store.siteFile(id), 'utf8'), before);
});

test('Z1-10 ネット版の保存(kuchi-net.mjs): 形を使ったサイトだけ版 3・外すと 2・残すも同じ', async () => {
  const sagyou = createSagyou({ store: createMemoryStore(), channel: null });
  const k = createKuchi({ sagyou, fetchFn: async () => ({ ok: false, status: 404, text: async () => '', arrayBuffer: async () => new ArrayBuffer(0), headers: { get: () => null } }), origin: 'https://koubou.example', makeUrl: () => 'blob:x' });
  const made = await k.createSite('版の試験');
  assert.equal(made.ok, true, JSON.stringify(made));
  const s0 = made.body.サイト;
  assert.equal(s0.形の版, 2);
  const withShape = clone(s0);
  withShape.ページ[0].中身.子 = [IMG('e2', { pc: { 形: '六角形', 幅: 200, 高さ: 200 } })];
  const r1 = await k.saveSite(s0.id, s0.保存の番号, withShape);
  assert.equal(r1.ok, true, JSON.stringify(r1));
  assert.equal(r1.body.サイト.形の版, 3);
  assert.equal((await k.openSite(s0.id)).body.サイト.形の版, 3);
  const noShape = clone(r1.body.サイト);
  noShape.ページ[0].中身.子 = [];
  const r2 = await k.saveSite(s0.id, r1.body.保存の番号, noShape);
  assert.equal(r2.ok, true, JSON.stringify(r2));
  assert.equal(r2.body.サイト.形の版, 2);
  const r3 = await k.saveAsNew(s0.id, withShape);
  assert.equal(r3.ok, true, JSON.stringify(r3));
  assert.equal(r3.body.サイト.形の版, 3);
});

// ---------- 描き方 ----------
// 共有の置き場(kobo)には プレビュー/ を入れないので、見本が無い時は飛ばす(ミスの記録 B-63)
test('Z1-11 clip-path の表: 7 つ・四角は無い・値は見本(プレビュー/index.html の SH)と同じ・入れた字は使わない', { skip: !fs.existsSync(path.join(ROOT, 'プレビュー', 'index.html')) && '置き場には見本が無い' }, () => {
  assert.deepEqual([...SHAPE_CLIP.keys()], SHAPE_NAMES.filter((n) => n !== '四角'));
  const html = fs.readFileSync(path.join(ROOT, 'プレビュー', 'index.html'), 'utf8');
  const line = /const SH=\{(.*?)\};/.exec(html);
  assert.ok(line, '見本に SH の表がある');
  const sample = new Map([...line[1].matchAll(/\w+:\['([^']+)','([^']*)'\]/g)].map((m) => [m[1], m[2]]));
  assert.equal(sample.size, 8);
  assert.equal(sample.get('四角'), '');
  for (const [name, clip] of SHAPE_CLIP) assert.equal(clip, sample.get(name), name);
  for (const clip of SHAPE_CLIP.values()) assert.match(clip, /^(ellipse|polygon)\([0-9%, ]+\)$/);
});

test('Z1-12 7 つの形 × 箱・絵: その物の決まりに clip-path が 1 つ出る(14 通り)。styleToDecls も同じ', () => {
  let n = 0;
  for (const [name, clip] of SHAPE_CLIP) {
    for (const mk of [BOX, IMG]) {
      const css = renderCss(site([mk('e2', { pc: { 形: name } })]));
      const rule = ruleOf(css, 'e2');
      assert.ok(rule && rule.includes(`clip-path:${clip}`), `${name}: ${rule}`);
      assert.equal(css.split('clip-path:').length - 1, 1, 'clip-path は 1 つだけ(PC の決まり)');
      assert.ok(!css.split('@media').slice(1).join('').includes('clip-path'), 'media の中には出ない');
      n++;
    }
    assert.deepEqual(styleToDecls('box', { 形: name }), [`clip-path:${clip}`]);
    assert.deepEqual(styleToDecls('image', { 形: name }), [`clip-path:${clip}`]);
  }
  assert.equal(n, 14);
  // 使えない種類・名簿の外の値は、描く側でも出さない
  for (const kind of ['text', 'button', 'form', 'qa']) assert.deepEqual(styleToDecls(kind, { 形: '丸' }), []);
  for (const v of ['楕円', 'polygon(0 0)', 1, null]) assert.deepEqual(styleToDecls('box', { 形: v }), []);
});

test('Z1-13 「四角」と形なしは、何も出ない(書き出しの全ファイルが、形を書かないサイトと 1 字も同じ)', () => {
  const look = { pc: { 幅: 400, 高さ: 400, 背景: '#336699' }, tablet: { 幅: 300 } };
  const none = site([BOX('e2', clone(look)), IMG('e3', { pc: { 幅: 400, 高さ: 300 } })]);
  const rect = site([BOX('e2', { ...clone(look), pc: { ...look.pc, 形: '四角' } }), IMG('e3', { pc: { 幅: 400, 高さ: 300, 形: '四角' } })]);
  mustPass(rect, '四角');
  assert.deepEqual(renderSite(rect).files, renderSite(none).files);
  const css = renderCss(none);
  for (const word of ['clip-path', 'aspect-ratio', 'align-self']) assert.ok(!css.includes(word), word);
  assert.ok(ruleOf(css, 'e2').includes('height:400px'), '形なしの高さは今までどおり px');
  // 編集の窓(canvas)の HTML も同じ
  assert.equal(renderPage(rect, rect.ページ[0].id, { mode: 'canvas' }).html, renderPage(none, none.ページ[0].id, { mode: 'canvas' }).html);
});

test('Z1-14 縦横の比: 幅も高さも数の形は height:auto + aspect-ratio。スマホで幅がいっぱいになっても高さの px は出ない', () => {
  const css = renderCss(site([BOX('e2', { pc: { 形: '丸', 幅: 400, 高さ: 400 } })]));
  assert.equal(ruleOf(pcPart(css), 'e2'), 'width:400px;max-width:100%;clip-path:ellipse(50% 50%);height:auto;aspect-ratio:400/400;align-self:flex-start');
  assert.equal(ruleOf(mediaPart(css, '(max-width:767px)'), 'e2'), 'width:100%', 'H4: スマホでは幅いっぱい。高さは比で決まる');
  assert.ok(!/\.e2\{[^}]*height:\d/.test(css), '高さの px は、どの幅にも出ない');
  // 比は幅ごとの値に付いていく
  const css2 = renderCss(site([BOX('e2', { pc: { 形: '星', 幅: 400, 高さ: 200 }, tablet: { 幅: 300, 高さ: 300 }, phone: { 高さ: 'いっぱい' } })]));
  assert.ok(ruleOf(pcPart(css2), 'e2').includes('aspect-ratio:400/200'));
  assert.ok(ruleOf(mediaPart(css2, '(max-width:1023px)'), 'e2').includes('aspect-ratio:300/300'));
  const ph = ruleOf(mediaPart(css2, '(max-width:767px)'), 'e2');
  assert.ok(ph.includes('height:100%') && ph.includes('aspect-ratio:auto') && ph.includes('align-self:auto'), `数でなくなったら比を外す: ${ph}`);
  // 幅か高さが数でなければ、比は出さない(高さは今までの出し方)
  for (const pc of [{ 形: '丸', 幅: 400 }, { 形: '丸', 高さ: 300 }, { 形: '丸', 幅: '50%', 高さ: 300 }, { 形: '丸', 幅: 'いっぱい', 高さ: 300 }, { 形: '丸' }]) {
    const c = renderCss(site([BOX('e2', { pc })]));
    assert.ok(!c.includes('aspect-ratio') && !c.includes('align-self'), JSON.stringify(pc));
    if (pc.高さ) assert.ok(ruleOf(c, 'e2').includes('height:300px'), JSON.stringify(pc));
  }
});

test('Z1-15 親の箱が「そろえ」を決めた幅では align-self を出さない(親に任せる)。途中の幅で決めたら、そこで auto に戻す', () => {
  const kid = () => BOX('e3', { pc: { 形: '丸', 幅: 200, 高さ: 200 } });
  const a = renderCss(site([BOX('e2', { pc: { 並び: '横', そろえ: '真ん中' } }, [kid()])]));
  assert.ok(!ruleOf(a, 'e3').includes('align-self'), ruleOf(a, 'e3'));
  const b = renderCss(site([BOX('e2', { pc: { 並び: '横' }, tablet: { そろえ: '終わり' } }, [kid()])]));
  assert.ok(ruleOf(pcPart(b), 'e3').includes('align-self:flex-start'));
  assert.equal(ruleOf(mediaPart(b, '(max-width:1023px)'), 'e3'), 'align-self:auto');
  assert.equal(ruleOf(mediaPart(b, '(max-width:767px)'), 'e3'), null, 'スマホはタブレットを受け継ぐ');
});

test('Z1-16 絵に形: はめ方を書いていなければ「切る」(object-fit:cover)。書いてあれば、その値。形なしの絵には足さない', () => {
  const css = renderCss(site([IMG('e2', { pc: { 形: '丸', 幅: 400, 高さ: 400 } })]));
  const r = ruleOf(pcPart(css), 'e2');
  assert.ok(r.includes('object-fit:cover') && r.includes('aspect-ratio:400/400') && r.includes('clip-path:ellipse(50% 50%)'), r);
  assert.equal(r.split('object-fit').length - 1, 1);
  const cut = ruleOf(renderCss(site([IMG('e2', { pc: { 形: '丸', はめ方: '切る' } })])), 'e2');
  assert.equal(cut.split('object-fit:cover').length - 1, 1, cut);
  const all = ruleOf(renderCss(site([IMG('e2', { pc: { 形: '丸', はめ方: '全部入れる' } })])), 'e2');
  assert.ok(all.includes('object-fit:contain') && !all.includes('cover'), all);
  assert.ok(!renderCss(site([IMG('e2', { pc: { 幅: 400, 高さ: 400 } })])).includes('object-fit'));
  assert.ok(!ruleOf(renderCss(site([BOX('e2', { pc: { 形: '丸' } })])), 'e2').includes('object-fit'), '箱には出さない');
});

test('Z1-17 書き出し: HTML に style= と <style は無い・CSS に url( などは無い・自由の物にも形が出る', () => {
  const s = site([BOX('e2', { pc: { 形: '六角形', 幅: 120, 高さ: 120, 位置: '自由', 置く所: { 左: 30, 上: 40 } }, tablet: { 位置: '並ぶ' } }), IMG('e3', { pc: { 形: '星', 幅: 200, 高さ: 200 } })]);
  mustPass(s, '見本');
  const { files } = renderSite(s);
  assert.ok(!/style=|<style/i.test(files['index.html']));
  const css = files['style.css'];
  assert.ok(!/url\(|expression|@import|javascript:|\\/i.test(css));
  const r = ruleOf(pcPart(css), 'e2');
  assert.ok(r.includes('position:absolute') && r.includes('left:30px') && r.includes('clip-path:polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)') && r.includes('aspect-ratio:120/120'), r);
});

test('Z1-18 編集の窓の係(canvas-agent.js)は、形の CSS を捨てない(捨てる決まりの式に当たらない・式が今のままである事)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'canvas-agent.js'), 'utf8');
  const m = /if \((\/@import\|url\\\(\|expression\\\(\|javascript:\|\[\\\\\]\/i)\.test\(css\)\) \{ css = ''; removed\+\+; \}/.exec(src);
  assert.ok(m, 'CSS を丸ごと捨てる式が、今の形のままある(変わったら、この試験を見直す)');
  const drop = /@import|url\(|expression\(|javascript:|[\\]/i;
  assert.equal(String(drop), m[1], '試験の式は、係の式と同じ字');
  for (const name of SHAPE_CLIP.keys()) {
    const css = renderCss(site([BOX('e2', { pc: { 形: name, 幅: 400, 高さ: 400 } }), IMG('e3', { pc: { 形: name, 幅: 300, 高さ: 200 } })]));
    assert.equal(drop.test(css), false, name);
    assert.ok(css.length < 2000000);
  }
  assert.equal(drop.test('.e2{background:url(x)}'), true, '〔対照〕当たる物は当たる');
});
