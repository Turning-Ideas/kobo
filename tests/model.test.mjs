// 単位 3: データの形の確かめ(public/shared/model.mjs)
// 実行: node --test tests/model.test.mjs
// 悪い見本は「断られた」だけでなく「その理由(コード)で断られた」事を見る。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  checkSite, checkStyleBlock, checkLink, checkFileName, newSite, newPage, newElement, newId,
  walkElements, LIMITS, STYLE_NAMES, FORMAT_VERSION, NEWEST_FORMAT_VERSION, READABLE_VERSIONS, KIT_TYPES,
} from '../public/shared/model.mjs';

const clone = (x) => JSON.parse(JSON.stringify(x));
const NOW = '2026-12-07T05:40:00+09:00';
const base = () => newSite('試験のサイト', { id: 's7k2m9q4x1ab', now: NOW });
const codes = (r) => new Set(r.errors.map((e) => e.コード));
function mustPass(site, label) {
  const r = checkSite(site);
  assert.equal(r.ok, true, `${label}: ${JSON.stringify(r.errors.slice(0, 3))}`);
}
function mustFail(site, code, label, placePart) {
  const r = checkSite(site);
  assert.equal(r.ok, false, `${label}: 通ってしまった`);
  assert.ok(codes(r).has(code), `${label}: 理由 ${code} が無い。出た理由=${[...codes(r)]}`);
  if (placePart) assert.ok(r.errors.some((e) => e.場所.includes(placePart) && e.コード === code), `${label}: 場所に「${placePart}」が無い`);
  for (const e of r.errors) assert.ok(e.場所 !== undefined && e.理由 && e.コード, `${label}: 場所・理由・コードがそろっていない`);
}
const root = (s) => s.ページ[0].中身;

// ---------- U3-1 よい見本 5 つ ----------

function fullSite() {
  const s = base();
  s.ページ.push({ id: 'p2', ファイル名: 'about', 名前: '店について', 中身: { id: 'e50', 種類: 'box', 子: [] } });
  const r = root(s);
  r.見た目 = {
    pc: { 並び: '横', 寄せ: '両はし', そろえ: '真ん中', すき間: 24, 折り返し: 'しない', はみ出し: '切る', 幅: 'いっぱい', 高さ: 600, 余白: [40, 24, 40, 24], 内余白: [0, 0, 0, 0], 背景: '#ffeedd', 字の色: '#112233', 丸み: 8, 影: '弱い' },
    tablet: { 並び: '縦', 幅: '80%' },
    phone: { すき間: 8, 高さ: '中身に合わせる' },
  };
  r.子 = [
    { id: 'e2', 種類: 'text', 中身: { 字: 'いらっしゃいませ\n(改行も入る)', 見出しの段: 'h1', リンク: { ページ: 'p2' } },
      見た目: { pc: { 字の大きさ: 32, 字の太さ: 700, 行の高さ: 150, 字の寄せ: '中央', 字の形: '明朝', ずらす: { 横: -24, 縦: 12, 重なり: 1 } }, tablet: { 字の大きさ: 28 }, phone: { ずらす: { 横: 0, 縦: 0, 重なり: 0 } } },
      動き: { 出てくる: '下から', 遅らせる: 100, 時間: 600 } },
    { id: 'e3', 種類: 'button', 中身: { 字: '予約', リンク: { 外: 'https://example.com/a?b=1' } } },
    { id: 'e4', 種類: 'button', 中身: { 字: 'メール', リンク: { 外: 'mailto:hello@example.com' } } },
    { id: 'e5', 種類: 'text', 中身: { 字: 'ここへ', リンク: { 箱: 'e50' } }, 動き: { スクロール: 'ゆっくり上へ', 強さ: '強い' } },
    { id: 'e6', 種類: 'image', 中身: { 絵: 'a1', 説明: '店の外の写真' }, 見た目: { pc: { はめ方: '切る', 幅: 400 } } },
    { id: 'e7', 種類: 'box', 中身: {}, 子: [{ id: 'e8', 種類: 'text', 中身: { 字: '' } }] },
  ];
  s.絵.push({ id: 'a1', ファイル: 'a1.webp', 種類: 'image/webp', 横: 1200, 縦: 800, バイト: 183000, 元の名前: 'shop.webp', 隠す: false, 向き: 1 });
  return s;
}
function maxSite() {
  const s = base();
  // 1 ページ目: 深さ 8 の鎖 + 要素ちょうど 300
  let cur = root(s);
  cur.id = 'e1';
  let n = 1;
  for (let d = 2; d <= LIMITS.深さ - 1; d++) { // 箱を 7 段目まで。葉は 8 段目
    const c = { id: `e${++n}`, 種類: 'box', 子: [] };
    cur.子 = [c];
    cur = c;
  }
  while (n < LIMITS.要素数) cur.子.push({ id: `e${++n}`, 種類: 'text', 中身: { 字: 'a' } });
  for (let i = 2; i <= LIMITS.ページ数; i++) {
    s.ページ.push({ id: `p${i}`, ファイル名: `page-${i}`, 名前: `ページ${i}`, 中身: { id: `q${i}`, 種類: 'box' } });
  }
  return s;
}

test('U3-1 よい見本 5 つが全部通る', () => {
  const samples = [
    ['新しいサイト', base()],
    ['全部の種類・リンク・動き・見た目', fullSite()],
    ['3 ページ', (() => { const s = base(); s.ページ.push(newPage(s, { ファイル名: 'menu', 名前: 'メニュー' })); s.ページ.push(newPage(s, { ファイル名: 'shop-2', 名前: '店' })); return s; })()],
    ['上限ぎりぎり(深さ 8・300 個・30 ページ)', maxSite()],
    ['絵(隠した絵・向き 6)と幅の差分', (() => { const s = fullSite(); s.絵.push({ id: 'a2', ファイル: 'a2.jpg', 種類: 'image/jpeg', 横: 8000, 縦: 1, バイト: 10 * 1024 * 1024, 元の名前: '', 隠す: true, 向き: 6 }); s.ページ[0].中身.子[0].見た目.phone = { 字の大きさ: 14, ずらす: { 横: -400, 縦: 400, 重なり: -10 } }; return s; })()],
  ];
  assert.equal(samples.length, 5);
  for (const [name, s] of samples) mustPass(s, name);
});

test('U3-1 JSON を通しても同じ(保存して読んでも通る)', () => {
  mustPass(JSON.parse(JSON.stringify(fullSite())), '全部入り');
});

test('U3-1 悪い見本 15 以上が、それぞれの理由で断られる', () => {
  const cases = [];
  const add = (label, code, mut, place) => cases.push({ label, code, mut, place });
  add('サイトに知らない名前', '知らない名前', (s) => { s.メモ = 1; });
  add('要素に知らない名前', '知らない名前', (s) => { root(s).class = 'x'; }, 'ページ[0]/中身');
  add('見た目に知らない名前(position)', '知らない名前', (s) => { root(s).見た目 = { pc: { position: 'absolute' } }; }, '見た目/pc');
  add('見た目の幅の名前が違う(desktop)', '知らない名前', (s) => { root(s).見た目 = { desktop: {} }; });
  add('中身に知らない名前', '知らない名前', (s) => { root(s).子 = [{ id: 'e2', 種類: 'text', 中身: { 字: 'a', html: '<b>' } }]; });
  add('動きに知らない名前', '知らない名前', (s) => { root(s).動き = { 回る: 1 }; });
  add('絵に知らない名前', '知らない名前', (s) => { s.絵 = [{ id: 'a1', ファイル: 'a1.png', 種類: 'image/png', 横: 1, 縦: 1, バイト: 1, 元の名前: 'x', 隠す: false, 向き: 1, extra: 1 }]; });
  add('形の版が無い', '足りない', (s) => { delete s.形の版; });
  add('知らない版', '版', (s) => { s.形の版 = NEWEST_FORMAT_VERSION + 1; });
  add('サイトの id が大文字', '形が違う', (s) => { s.id = 'S7K2M9Q4X1AB'; }, 'id');
  add('要素の種類が知らない物', '選べる物の外', (s) => { root(s).子 = [{ id: 'e2', 種類: 'marquee' }]; });
  add('文字に子がある', '部品に合わない', (s) => { root(s).子 = [{ id: 'e2', 種類: 'text', 中身: { 字: 'a' }, 子: [] }]; });
  add('文字に「並び」', '部品に合わない', (s) => { root(s).子 = [{ id: 'e2', 種類: 'text', 中身: { 字: 'a' }, 見た目: { pc: { 並び: '横' } } }]; });
  add('箱に「はめ方」', '部品に合わない', (s) => { root(s).見た目 = { pc: { はめ方: '切る' } }; });
  add('絵の要素に絵の id が無い', '足りない', (s) => { root(s).子 = [{ id: 'e2', 種類: 'image', 中身: {} }]; });
  add('要素の id が重なる', '重複', (s) => { root(s).子 = [{ id: 'e1', 種類: 'box' }]; });
  add('ページの id が重なる', '重複', (s) => { s.ページ.push({ id: s.ページ[0].id, ファイル名: 'x', 名前: 'x', 中身: { id: 'e9', 種類: 'box' } }); });
  add('ページの一番外が箱でない', '部品に合わない', (s) => { s.ページ[0].中身 = { id: 'e1', 種類: 'text', 中身: { 字: 'a' } }; });
  add('ページが 0 枚', '範囲外', (s) => { s.ページ = []; });
  add('動きの時間が範囲外', '範囲外', (s) => { root(s).動き = { 時間: 100 }; }, '動き/時間');
  add('動きの言葉が選べる物の外', '選べる物の外', (s) => { root(s).動き = { 出てくる: 'ぐるぐる' }; });
  add('日時の書き方', '日付', (s) => { s.保存した日時 = '昨日'; });
  add('保存の番号がマイナス', '範囲外', (s) => { s.保存の番号 = -1; });
  add('保存の番号が小数', '範囲外', (s) => { s.保存の番号 = 1.5; });
  add('絵が SVG', '選べる物の外', (s) => { s.絵 = [{ id: 'a1', ファイル: 'a1.svg', 種類: 'image/svg+xml', 横: 1, 縦: 1, バイト: 1, 元の名前: 'x', 隠す: false, 向き: 1 }]; });
  add('絵が 10MB を超える', '範囲外', (s) => { s.絵 = [{ id: 'a1', ファイル: 'a1.png', 種類: 'image/png', 横: 1, 縦: 1, バイト: 10 * 1024 * 1024 + 1, 元の名前: 'x', 隠す: false, 向き: 1 }]; });
  add('絵のファイル名が id と合わない', '形が違う', (s) => { s.絵 = [{ id: 'a1', ファイル: '../evil.png', 種類: 'image/png', 横: 1, 縦: 1, バイト: 1, 元の名前: 'x', 隠す: false, 向き: 1 }]; });
  add('幅が違う', '範囲外', (s) => { s.幅.phone = 360; });
  add('字に制御文字', '使えない書き方', (s) => { root(s).子 = [{ id: 'e2', 種類: 'text', 中身: { 字: 'a\u0000b' } }]; });
  assert.ok(cases.length >= 15);
  for (const c of cases) {
    const s = base();
    c.mut(s);
    mustFail(s, c.code, c.label, c.place);
  }
});

test('U3-1 サイトの形そのものが違う物を断る(投げない)', () => {
  for (const v of [null, undefined, 0, 'x', [], [1], () => 1, new Date(), new Map(), Symbol('s')]) {
    const r = checkSite(v);
    assert.equal(r.ok, false);
  }
});

test('U3-1 1 つの断りに 場所・理由が日本語で付く', () => {
  const s = base();
  root(s).子 = [{ id: 'e2', 種類: 'text', 中身: { 字: 'a' }, 見た目: { pc: { 字の大きさ: 13 } } }];
  const r = checkSite(s);
  assert.equal(r.ok, false);
  const e = r.errors[0];
  assert.match(e.場所, /ページ\[0\]\/中身\/子\[0\]\(e2\)\/見た目\/pc\/字の大きさ/);
  assert.match(e.理由, /14 から 120/);
});

// ---------- U3-2 名簿の外の値 ----------

test('U3-2 名簿の外の値を 10 以上、取りこぼし 0 で断る', () => {
  const badValues = [
    ['背景', 'url(http://x/a.png)'], ['背景', 'red;color:blue'], ['背景', '#fff}body{x:y'], ['背景', '<script>'],
    ['背景', 'expression(alert(1))'], ['背景', '#12345'], ['背景', '#GGGGGG'], ['背景', 'red'], ['背景', '#ffeedd00'],
    ['字の色', 'url(x)'], ['字の色', '#abc'], ['字の形', 'Arial; x'], ['字の形', 'Arial'], ['字の形', '明朝}'],
    ['幅', 'calc(100% - 4px)'], ['幅', '5%'], ['幅', '101%'], ['幅', 9], ['幅', 2001], ['幅', '100px'], ['幅', '50%;'],
    ['影', 'none; x'], ['影', '0 0 5px red'], ['並び', '横;'], ['並び', 'row'], ['寄せ', '<b>'],
    ['余白', [1, 2, 3]], ['余白', [-1, 0, 0, 0]], ['余白', [401, 0, 0, 0]], ['余白', ['1', 0, 0, 0]], ['余白', 'url(x)'],
    ['すき間', 201], ['すき間', -1], ['すき間', 1.5], ['字の大きさ', 13], ['字の大きさ', 121], ['字の大きさ', '20'],
    ['字の大きさ', NaN], ['字の大きさ', Infinity], ['字の太さ', 450], ['字の太さ', '700'], ['行の高さ', 99], ['丸み', 201],
    ['字の寄せ', 'justify'], ['折り返し', true], ['背景', null], ['背景', { a: 1 }], ['背景', ['#ffffff']],
  ];
  assert.ok(badValues.length >= 10);
  for (const [k, v] of badValues) {
    const r = checkStyleBlock({ [k]: v }, 'box');
    assert.equal(r.ok, false, `${k}=${JSON.stringify(v)} が通った`);
    assert.ok(r.errors.every((e) => e.場所 === `/${k}`), `${k} の場所`);
  }
  // 危ない書き方は「使えない書き方」という理由で断る
  for (const v of ['url(x)', 'a;b', 'a{b', 'a}b', '<b>', 'expression(1)', '@import x', 'a/*b']) {
    const r = checkStyleBlock({ 背景: v }, 'box');
    assert.ok(codes(r).has('使えない書き方'), `${v}`);
  }
  // 名簿の中の値は通る(通らなくなる直しに気づくため)
  const goodStyle = { 並び: '縦', すき間: 0, 余白: [0, 0, 0, 400], 背景: '#AbCdEf', 字の大きさ: 14, 字の太さ: 400, 幅: '100%', 高さ: 10, 影: 'なし', ずらす: { 横: 400 } };
  assert.equal(checkStyleBlock(goodStyle, 'box').ok, true);
});

test('U3-2 名簿は 2-2 の欄を全部持つ', () => {
  for (const k of ['並び', '寄せ', 'すき間', '折り返し', 'はみ出し', '幅', '高さ', '余白', '内余白', '背景', '字の色', '字の大きさ', '字の太さ', '行の高さ', '字の寄せ', '字の形', '丸み', '影', 'はめ方', 'ずらす']) {
    assert.ok(STYLE_NAMES.has(k), k);
  }
});

test('U3-2 サイトの中の見た目でも、タブレット・スマホの差分でも断る', () => {
  for (const bp of ['pc', 'tablet', 'phone']) {
    const s = base();
    root(s).見た目 = { [bp]: { 背景: 'url(javascript:1)' } };
    mustFail(s, '使えない書き方', bp, `見た目/${bp}/背景`);
  }
});

// ---------- U3-3 上限 ----------

test('U3-3 字 14 未満・深さ 9 段・要素 301 個・ページ 31 枚・ずらし 401・重なり 11 を断る', () => {
  // 字
  let s = base();
  root(s).子 = [{ id: 'e2', 種類: 'text', 中身: { 字: 'a' }, 見た目: { pc: { 字の大きさ: 13 } } }];
  mustFail(s, '範囲外', '字 13', '字の大きさ');
  // 深さ 9
  s = base();
  let cur = root(s);
  for (let d = 2; d <= 9; d++) { const c = { id: `d${d}`, 種類: 'box' }; cur.子 = [c]; cur = c; }
  mustFail(s, '上限', '深さ 9 段', '');
  assert.ok(checkSite(s).errors.some((e) => /8 段まで/.test(e.理由)));
  // 要素 301
  s = maxSite();
  let last = s.ページ[0].中身;
  while (last.子 && last.子[0] && last.子[0].種類 === 'box') last = last.子[0];
  last.子.push({ id: 'e301', 種類: 'text', 中身: { 字: 'a' } });
  mustFail(s, '上限', '要素 301', '');
  assert.ok(checkSite(s).errors.some((e) => /300 個まで/.test(e.理由)));
  // ページ 31
  s = maxSite();
  s.ページ.push({ id: 'p31', ファイル名: 'page-31', 名前: 'x', 中身: { id: 'q31', 種類: 'box' } });
  mustFail(s, '上限', 'ページ 31', 'ページ');
  // ずらし 401(横・縦)・重なり 11
  for (const [k, v] of [['横', 401], ['横', -401], ['縦', 401], ['縦', -401], ['重なり', 11], ['重なり', -11]]) {
    s = base();
    root(s).見た目 = { pc: { ずらす: { [k]: v } } };
    mustFail(s, '範囲外', `ずらす ${k}=${v}`, `ずらす/${k}`);
  }
  // ずらしが整数でない・形が違う
  for (const v of [{ 横: 1.5 }, { 横: '1' }, { 斜め: 1 }, 5, null, []]) {
    s = base();
    root(s).見た目 = { pc: { ずらす: v } };
    assert.equal(checkSite(s).ok, false, JSON.stringify(v));
  }
});

// ---------- U3-4 リンク ----------

test('U3-4 リンクは 4 種類だけ通る', () => {
  for (const l of [{ ページ: 'p2' }, { 箱: 'e12' }, { 外: 'https://example.com/' }, { 外: 'mailto:a@example.com' }]) {
    assert.equal(checkLink(l).ok, true, JSON.stringify(l));
  }
});

test('U3-4 javascript: など 5 種類以上を断る(理由はリンク)', () => {
  const bads = ['javascript:alert(1)', 'JaVaScRiPt:alert(1)', ' javascript:alert(1)', 'data:text/html,<b>', 'file:///C:/x', 'http://example.com', '//evil.example', 'vbscript:x', 'ftp://x/', 'https://', 'https://a b', 'mailto:', 'https://x/"onclick="', 'https://x/\njavascript:1', '/relative', ''];
  for (const url of bads) {
    const r = checkLink({ 外: url });
    assert.equal(r.ok, false, url);
    assert.equal(r.コード, 'リンク', url);
  }
  // 形の違う物
  for (const l of [null, 'https://a', [], {}, { 外: 1 }, { ページ: 'a b' }, { ページ: 'x'.repeat(13) }, { ページ: 'p1', 外: 'https://a' }, { href: 'https://a' }, { 外: 'https://' + 'a'.repeat(3000) }]) {
    assert.equal(checkLink(l).ok, false, JSON.stringify(l)?.slice(0, 40));
  }
  // サイトの中の文字・ボタンでも断る
  for (const kind of ['text', 'button']) {
    const s = base();
    root(s).子 = [{ id: 'e2', 種類: kind, 中身: { 字: 'a', リンク: { 外: 'javascript:alert(1)' } } }];
    mustFail(s, 'リンク', kind, '中身/リンク');
  }
  // 絵・箱にはリンクを持たせない
  const s = base();
  root(s).子 = [{ id: 'e2', 種類: 'image', 中身: { 絵: 'a1', リンク: { ページ: 'p1' } } }];
  mustFail(s, '知らない名前', '絵にリンク');
});

test('U3-4 行き先が無いリンクは断らない(2-5 の「気をつける事」で知らせる)', () => {
  const s = base();
  root(s).子 = [{ id: 'e2', 種類: 'text', 中身: { 字: 'a', リンク: { ページ: 'p99' } } }, { id: 'e3', 種類: 'text', 中身: { 字: 'a', リンク: { 箱: 'zz' } } }];
  mustPass(s, '切れたリンク');
});

// ---------- U3-5 ファイル名 ----------

test('U3-5 ファイル名: 重なり(大文字違い含む)・予約名・index の名前変え・2 つ目の index を断る', () => {
  // 重なり
  let r = checkFileName('about', { others: ['index', 'about'] });
  assert.deepEqual([r.ok, r.コード], [false, '重複']);
  // 大文字違い
  r = checkFileName('About', { others: ['index', 'about'] });
  assert.deepEqual([r.ok, r.コード], [false, '重複']);
  // 予約名
  for (const n of ['con', 'prn', 'aux', 'nul', 'com1', 'com9', 'lpt1', 'lpt9']) {
    r = checkFileName(n, { others: ['index'] });
    assert.deepEqual([r.ok, r.コード], [false, 'ファイル名'], n);
  }
  // 最初のページの名前は index から変えられない
  r = checkFileName('top', { first: true });
  assert.deepEqual([r.ok, r.コード], [false, 'index']);
  assert.equal(checkFileName('index', { first: true }).ok, true);
  // 2 つ目の index
  r = checkFileName('index', { others: ['index'] });
  assert.equal(r.ok, false);
  r = checkFileName('index', { first: false });
  assert.deepEqual([r.ok, r.コード], [false, 'index']);
  // 使えない字・長さ
  for (const n of ['', 'a'.repeat(41), 'a b', 'a/b', '../x', 'あ', 'a.html', 'con ', null, 5]) {
    assert.equal(checkFileName(n, { others: [] }).ok, false, String(n));
  }
  assert.equal(checkFileName('a'.repeat(40), {}).ok, true);
  assert.equal(checkFileName('menu-2', { others: ['index'] }).ok, true);
});

test('U3-5 サイトの中でも断る(4 種類とも)', () => {
  const mk = (names) => {
    const s = base();
    names.slice(1).forEach((n, i) => s.ページ.push({ id: `p${i + 2}`, ファイル名: n, 名前: n, 中身: { id: `q${i + 2}`, 種類: 'box' } }));
    s.ページ[0].ファイル名 = names[0];
    return s;
  };
  mustFail(mk(['index', 'about', 'About']), '重複', '大文字違い', 'ページ[2]/ファイル名');
  mustFail(mk(['index', 'about', 'about']), '重複', '同じ名前', 'ページ[2]/ファイル名');
  mustFail(mk(['index', 'con']), 'ファイル名', '予約名', 'ページ[1]/ファイル名');
  mustFail(mk(['top']), 'index', '最初のページの名前変え', 'ページ[0]/ファイル名');
  mustFail(mk(['index', 'index']), '重複', '2 つ目の index', 'ページ[1]/ファイル名');
  mustFail(mk(['index', 'Index']), '重複', '2 つ目の Index', 'ページ[1]/ファイル名');
  mustPass(mk(['index', 'about', 'menu']), '正しい名前');
});

// ---------- 落ちない・止まらない ----------

test('知らない名前は捨てずに断る(__proto__・constructor・prototype)', () => {
  for (const key of ['__proto__', 'constructor', 'prototype', 'toString', 'hasOwnProperty']) {
    // JSON.parse は __proto__ を自分の持ち物として作る
    const s = JSON.parse(JSON.stringify(base()));
    const el = JSON.parse(`{"id":"e2","種類":"box","${key}":{"x":1}}`);
    s.ページ[0].中身.子 = [el];
    mustFail(s, '知らない名前', `要素の ${key}`);
    const t = JSON.parse(JSON.stringify(base()).replace(/^\{/, `{"${key}":1,`));
    mustFail(t, '知らない名前', `サイトの ${key}`);
    const u = JSON.parse(JSON.stringify(base()));
    u.ページ[0].中身.見た目 = JSON.parse(`{"pc":{"${key}":"x"}}`);
    mustFail(u, '知らない名前', `見た目の ${key}`);
    assert.equal(checkStyleBlock(JSON.parse(`{"${key}":1}`), 'box').ok, false);
    assert.equal(checkLink(JSON.parse(`{"${key}":"https://a"}`)).ok, false);
  }
  // 名前を持たないはずの物に constructor が来ても、有る事にならない
  const s = base();
  delete s.ページ[0].名前;
  mustFail(s, '足りない', '名前なし');
});

test('とても深い入れ子・とても長い字・とても多い子でも、落ちずに止まって断る', () => {
  // 深さ 100000 の鎖(再帰で落ちない事)
  let s = base();
  let cur = root(s);
  for (let i = 0; i < 100000; i++) { const c = { id: 'e2', 種類: 'box' }; cur.子 = [c]; cur = c; }
  // 時間の上限(LIMIT_MS)は「無限に待たされない」事だけを見る目安。ふだんは 100ms 前後で終わる。ほかの試験と並べて動かして機械が重い時でも通るよう、30 秒にした(コード点検の指摘 13)
  const LIMIT_MS = 30000;
  let t0 = Date.now();
  let r = checkSite(s);
  assert.equal(r.ok, false);
  assert.ok(codes(r).has('上限'));
  assert.ok(Date.now() - t0 < LIMIT_MS, '遅すぎる');
  // 深さ 100000 の見た目(ずらす)の中の入れ子
  s = base();
  let deep = {};
  const top = deep;
  for (let i = 0; i < 100000; i++) { deep.x = {}; deep = deep.x; }
  root(s).見た目 = { pc: { ずらす: top } };
  assert.equal(checkSite(s).ok, false);
  // 長い字
  s = base();
  root(s).子 = [{ id: 'e2', 種類: 'text', 中身: { 字: 'あ'.repeat(5_000_000) } }];
  t0 = Date.now();
  mustFail(s, '長すぎる', '長い字');
  assert.ok(Date.now() - t0 < LIMIT_MS, '遅すぎる');
  s = base();
  s.名前 = 'x'.repeat(1_000_000);
  mustFail(s, '長すぎる', '長い名前');
  s = base();
  root(s).見た目 = { pc: { 背景: 'a'.repeat(1_000_000) } };
  mustFail(s, '長すぎる', '長い色');
  assert.equal(checkLink({ 外: 'https://' + 'a'.repeat(5_000_000) }).ok, false);
  assert.equal(checkFileName('a'.repeat(5_000_000), {}).ok, false);
  // とても多い子・ページ・絵・知らない名前
  s = base();
  root(s).子 = Array.from({ length: 200000 }, (_, i) => ({ id: `e${i + 2}`, 種類: 'text', 中身: { 字: 'a' } }));
  t0 = Date.now();
  mustFail(s, '上限', '子が多い');
  assert.ok(Date.now() - t0 < LIMIT_MS, '遅すぎる');
  s = base();
  s.ページ = Array.from({ length: 100000 }, (_, i) => ({ id: `p${i}`, ファイル名: `n${i}`, 名前: 'x', 中身: { id: `e${i}`, 種類: 'box' } }));
  mustFail(s, '上限', 'ページが多い');
  s = base();
  s.絵 = Array.from({ length: 100000 }, () => 1);
  mustFail(s, '上限', '絵が多い');
  s = base();
  for (let i = 0; i < 100000; i++) s[`k${i}`] = i;
  r = checkSite(s);
  assert.equal(r.ok, false);
  assert.ok(r.errors.length <= LIMITS.エラー数 + 1, '断りの数に上限が無い');
  // ぐるぐる回る物(循環)でも止まる
  s = base();
  root(s).子 = [root(s)];
  r = checkSite(s);
  assert.equal(r.ok, false);
});

test('こわれた入れ物(getter が投げる・Proxy)でも投げない', () => {
  const s = base();
  Object.defineProperty(s, '名前', { get() { throw new Error('boom'); }, enumerable: true });
  assert.equal(checkSite(s).ok, false);
  const p = new Proxy({}, { ownKeys() { throw new Error('boom'); } });
  assert.equal(checkSite(p).ok, false);
  assert.equal(checkStyleBlock(p, 'box').ok, false);
  assert.equal(checkLink(p).ok, false);
});

test('checkSite は渡された物を書きかえない', () => {
  const s = fullSite();
  const before = JSON.stringify(s);
  checkSite(s);
  const bad2 = clone(s);
  bad2.メモ = 1;
  const b2 = JSON.stringify(bad2);
  checkSite(bad2);
  assert.equal(JSON.stringify(s), before);
  assert.equal(JSON.stringify(bad2), b2);
});

// ---------- 作る関数 ----------

test('newSite・newPage・newElement が出す物は、自分の確かめを通る', () => {
  const s = newSite('はじめ');
  mustPass(s, 'newSite');
  assert.match(s.id, /^[a-z0-9]{12}$/);
  assert.equal(s.ページ[0].ファイル名, 'index');
  assert.notEqual(newId(), newId());
  for (let i = 0; i < 50; i++) assert.match(newId(), /^[a-z0-9]{12}$/);
  const p = newPage(s, { ファイル名: 'menu', 名前: 'メニュー' });
  assert.equal(p.id, 'p2');
  s.ページ.push(p);
  const ids = new Set();
  for (const kind of ['box', 'text', 'image', 'button']) {
    const el = newElement(s, kind);
    assert.ok(!ids.has(el.id));
    ids.add(el.id);
    s.ページ[0].中身.子 = [...(s.ページ[0].中身.子 || []), el];
  }
  assert.equal(new Set(ids).size, 4);
  mustPass(s, '部品を足した後');
  assert.throws(() => newElement(s, 'marquee'));
  // 同じ id を作らない
  const seen = [];
  walkElements(s.ページ[0].中身, (e) => seen.push(e.id));
  assert.equal(new Set(seen).size, seen.length);
  // 渡した 2 回の newSite で id が別
  assert.notEqual(newSite().id, newSite().id);
});

test('設計書の例(3-2・3-3)の形が通る', () => {
  const s = {
    形の版: 1, id: 's7k2m9q4x1ab', 名前: '喫茶店のサイト', 作った日時: '2026-12-06T23:30:00+09:00', 保存した日時: '2026-12-06T23:45:00+09:00', 保存の番号: 128,
    幅: { pc: 1280, tablet: 768, phone: 390 }, 境目: { tablet: 1023, phone: 767 },
    ページ: [{ id: 'p1', ファイル名: 'index', 名前: 'トップ', 中身: { id: 'e1', 種類: 'box', 子: [
      { id: 'e12', 種類: 'text', 中身: { 字: 'いらっしゃいませ', 見出しの段: 'h1', リンク: { ページ: 'p2' } },
        見た目: { pc: { 字の大きさ: 32, ずらす: { 横: -24, 縦: 12, 重なり: 1 } }, tablet: { 字の大きさ: 28 }, phone: { 字の大きさ: 22, ずらす: { 横: 0, 縦: 0, 重なり: 0 } } },
        動き: { 出てくる: '下から', 遅らせる: 100, 時間: 600 } },
      { id: 'e13', 種類: 'box', 見た目: { pc: { 並び: '横', すき間: 24, 余白: [40, 24, 40, 24] }, phone: { 並び: '縦' } }, 子: [] },
    ] } }],
    絵: [{ id: 'a1', ファイル: 'a1.webp', 種類: 'image/webp', 横: 1200, 縦: 800, バイト: 183000, 元の名前: 'shop.webp', 隠す: false, 向き: 1 }],
  };
  mustPass(s, '設計書の例');
});

// ---------- 第 4 版 W1(設計書 3-1・3-2・2-2) ----------

const v2 = (mut) => { const s = base(); s.形の版 = 2; mut(s); return s; };
const box = (extra = {}) => ({ id: 'e2', 種類: 'box', 中身: {}, 子: [], ...extra });
const withKid = (kid, version = 2) => { const s = base(); s.形の版 = version; root(s).子 = [kid]; return s; };

function goodW1() {
  return [
    ['形の版 2 の新しいサイト', v2(() => {})],
    ['形の版 1 がそのまま', base()],
    ['位置 自由+置く所(0,0)', withKid(box({ 見た目: { pc: { 位置: '自由', 置く所: { 左: 0, 上: 0 } } } }))],
    ['置く所の上限ぎりぎり(2000・10000)', withKid(box({ 見た目: { pc: { 位置: '自由', 置く所: { 左: 2000, 上: 10000 } } } }))],
    ['タブレットの差分に 位置 並ぶ・高さ 中身に合わせる', withKid(box({ 見た目: { pc: { 位置: '自由', 置く所: { 左: 120, 上: 40 }, 高さ: 300 }, tablet: { 位置: '並ぶ', 高さ: '中身に合わせる' } } }))],
    ['自由とずらす(重なり)を一緒に', withKid({ id: 'e2', 種類: 'text', 中身: { 字: 'a' }, 見た目: { pc: { 位置: '自由', 置く所: { 左: 5, 上: 6 }, ずらす: { 横: 1, 縦: 1, 重なり: 3 } } } })],
    ['qa(問い 2000 字ちょうど・答えは空)', withKid({ id: 'e2', 種類: 'qa', 中身: { 問い: 'あ'.repeat(2000), 答え: '' } })],
    ['kit 3 つ(値つき・値なし)', withKid(box({ 子: [
      { id: 'e3', 種類: 'kit', 中身: { 型: '回る印', 値: { 種類: '輪', 色: '#f2c14e', 大きさ: 48 } } },
      { id: 'e4', 種類: 'kit', 中身: { 型: 'はじめの幕', 値: { 字: 'ようこそ;{ }', 色: '#112233', 時間: 3000 } } },
      { id: 'e5', 種類: 'kit', 中身: { 型: 'ページの案内' } },
    ] }))],
    ['空の絵(絵 "")', withKid({ id: 'e2', 種類: 'image', 中身: { 絵: '', 説明: '' } })],
    ['元のテンプレート(40 字ちょうど)', v2((s) => { s.元のテンプレート = 'a-'.repeat(20); })],
    ['名前 60 字ちょうど', v2((s) => { s.名前 = 'あ'.repeat(60); })],
    ['qa に幅ごとの見た目', withKid({ id: 'e2', 種類: 'qa', 中身: { 問い: 'a', 答え: 'b' }, 見た目: { pc: { 字の大きさ: 20, 背景: '#ffffff' }, phone: { 字の大きさ: 16 } } })],
  ];
}

test('W1-1 よい見本 10 以上が全部通る(JSON を通しても同じ)', () => {
  const g = goodW1();
  assert.ok(g.length >= 10);
  for (const [label, s] of g) {
    mustPass(s, label);
    mustPass(JSON.parse(JSON.stringify(s)), `JSON ${label}`);
  }
});

test('W1-1 悪い見本 24 以上が、それぞれの理由で断られる', () => {
  const cases = [];
  const add = (label, code, site, place) => cases.push({ label, code, site, place });
  const free = (block) => withKid(box({ 見た目: { pc: block } }));
  const kit = (c) => withKid({ id: 'e2', 種類: 'kit', 中身: c });
  const qa = (c, more = {}) => withKid({ id: 'e2', 種類: 'qa', 中身: c, ...more });
  const withVer = (v) => { const s = base(); s.形の版 = v; return s; };
  add('左 −1', '範囲外', free({ 位置: '自由', 置く所: { 左: -1, 上: 0 } }), '置く所/左');
  add('左 2001', '範囲外', free({ 位置: '自由', 置く所: { 左: 2001, 上: 0 } }), '置く所/左');
  add('上 −1', '範囲外', free({ 位置: '自由', 置く所: { 左: 0, 上: -1 } }), '置く所/上');
  add('上 10001', '範囲外', free({ 位置: '自由', 置く所: { 左: 0, 上: 10001 } }), '置く所/上');
  add('左が小数', '形が違う', free({ 置く所: { 左: 1.5, 上: 0 } }), '置く所/左');
  add('左が文字', '形が違う', free({ 置く所: { 左: '10', 上: 0 } }), '置く所/左');
  add('上が無い', '足りない', free({ 置く所: { 左: 0 } }), '置く所');
  add('置く所に知らない名前', '知らない名前', free({ 置く所: { 左: 0, 上: 0, 右: 1 } }), '置く所');
  add('置く所が数', '形が違う', free({ 置く所: 5 }), '置く所');
  add('置く所が配列', '形が違う', free({ 置く所: [1, 2] }), '置く所');
  add('位置「浮く」', '選べる物の外', free({ 位置: '浮く' }), '位置');
  add('位置が真偽', '選べる物の外', free({ 位置: true }), '位置');
  add('position を直に書く', '知らない名前', free({ position: 'absolute', left: 10 }));
  add('kit の型「無い名前」', '選べる物の外', kit({ 型: '無い名前' }), '型');
  add('kit の型「問い合わせ」(入れない)', '選べる物の外', kit({ 型: '問い合わせ' }), '型');
  add('kit の型が無い', '足りない', kit({}));
  add('kit の項目が知らない名前', '知らない名前', kit({ 型: '天気', 値: { 速さ: 3 } }));
  add('kit の項目の値が選べる物の外', '選べる物の外', kit({ 型: '天気', 値: { 種類: '嵐' } }));
  add('kit の色が形違い', '選べる物の外', kit({ 型: '回る印', 値: { 色: 'red' } }));
  add('kit の大きさが範囲外', '範囲外', kit({ 型: '回る印', 値: { 大きさ: 5 } }));
  add('kit の幕の字が 61 字', '長すぎる', kit({ 型: 'はじめの幕', 値: { 字: 'あ'.repeat(61) } }));
  add('kit の値が配列', '形が違う', kit({ 型: '天気', 値: [] }));
  add('kit に知らない中身', '知らない名前', kit({ 型: '天気', html: 'x' }));
  add('kit に子', '部品に合わない', withKid({ id: 'e2', 種類: 'kit', 中身: { 型: '天気' }, 子: [] }));
  add('qa の答え 2001 字', '長すぎる', qa({ 問い: 'a', 答え: 'あ'.repeat(2001) }), '答え');
  add('qa の問い 2001 字', '長すぎる', qa({ 問い: 'あ'.repeat(2001), 答え: 'a' }), '問い');
  add('qa の答えが無い', '足りない', qa({ 問い: 'a' }));
  add('qa に子', '部品に合わない', qa({ 問い: 'a', 答え: 'b' }, { 子: [] }));
  add('qa の字に制御文字', '使えない書き方', qa({ 問い: 'a\u0000', 答え: 'b' }));
  add('qa に「並び」(箱だけ)', '部品に合わない', qa({ 問い: 'a', 答え: 'b' }, { 見た目: { pc: { 並び: '横' } } }));
  add('絵の id が数', '形が違う', withKid({ id: 'e2', 種類: 'image', 中身: { 絵: 5 } }));
  add('絵の id が記号', '形が違う', withKid({ id: 'e2', 種類: 'image', 中身: { 絵: '../x' } }));
  add('名前 61 字', '長すぎる', v2((s) => { s.名前 = 'あ'.repeat(61); }), '名前');
  add('ページの名前 61 字', '長すぎる', v2((s) => { s.ページ[0].名前 = 'あ'.repeat(61); }));
  add('形の版 4(新しい版)', '版', withVer(4));
  add('形の版 0', '版', withVer(0));
  add('形の版が文字 "2"', '版', withVer('2'));
  add('元のテンプレートが大文字', '形が違う', v2((s) => { s.元のテンプレート = 'Cafe'; }), '元のテンプレート');
  add('元のテンプレートが 41 字', '形が違う', v2((s) => { s.元のテンプレート = 'a'.repeat(41); }), '元のテンプレート');
  add('元のテンプレートが空', '形が違う', v2((s) => { s.元のテンプレート = ''; }));
  assert.ok(cases.length >= 24);
  for (const c of cases) mustFail(c.site, c.code, c.label, c.place);
});

test('W1-1 新しい版(4)は「新しい版」の旗が立ち、ほかを見ない', () => {
  const s = base();
  s.形の版 = 4;
  s.ばらばら = 1;
  const r = checkSite(s);
  assert.equal(r.新しい版, true);
  assert.equal(r.errors.length, 1);
});

test('W1-2 形の版 1・2・3 を開け、3 を超えると断る(版の数。3 は書き戻し 2 の 10-4)', () => {
  assert.equal(FORMAT_VERSION, 2, "新しい画面が書く版");
  assert.equal(NEWEST_FORMAT_VERSION, 3);
  assert.deepEqual([...READABLE_VERSIONS], [1, 2, 3]);
  mustPass(v2((s) => { s.形の版 = 3; }), '版 3');
  mustPass(base(), '版 1');
  mustPass(v2(() => {}), '版 2');
  assert.equal(checkSite(base()).新しい版, false);
});

test('W1-2 版 1 の見本(今の見た目・動きの全部入り)が、同じ中身の版 2 でも通る', () => {
  const s = fullSite();
  mustPass(s, '版 1');
  s.形の版 = 2;
  mustPass(s, '同じ中身の版 2');
});

test('W1-3 サイトとページの名前の上限は 60(model の LIMITS)', () => {
  assert.equal(LIMITS.名前字数, 60);
  const s = v2((x) => { x.名前 = 'あ'.repeat(60); });
  mustPass(s, '60 字');
  s.名前 += 'あ';
  mustFail(s, '長すぎる', '61 字', '名前');
});

// コード点検の指摘 1: 名前の字数の数(40・60)を lib/ に直書きしない。LIMITS を使う。
// 数の直書き = 字を切る(slice・substring・substr)か 長さを比べる 所に、40 か 60 がそのまま書いてある形。
// (古い画面の 40 は、W25 で 古い画面_第3版/ へ移した。残ったファイルに 40 が無いことは tests/server-flow.test.mjs の 名前-2 が見る)
const hardCodedNameLimit = (src) => {
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
  const re = /(?:slice|substring|substr)\(\s*[^()]*?,\s*(?:40|60)\s*\)|length\s*(?:[<>]=?|[!=]==?)\s*(?:40|60)\b|\b(?:40|60)\s*(?:[<>]=?)\s*[\w.]*length|(?:字数|maxlength|maxLength|max)\s*[:=]\s*(?:40|60)\b/g;
  return code.match(re) || [];
};

test('W1-3 lib/*.mjs に名前の字数の数(40・60)の直書きが無く、名前を切る所は LIMITS を使う', async () => {
  const { readdirSync, readFileSync } = await import('node:fs');
  const dir = new URL('../lib/', import.meta.url);
  const files = readdirSync(dir).filter((f) => f.endsWith('.mjs'));
  assert.ok(files.length >= 6, `lib の数 ${files.length}`);
  for (const f of files) assert.deepEqual(hardCodedNameLimit(readFileSync(new URL(f, dir), 'utf8')), [], `${f} に数の直書き`);
  // 名前を切る所(store・backup)は LIMITS.名前字数 を使っている
  for (const f of ['store.mjs', 'backup.mjs']) assert.ok(/LIMITS\.名前字数/.test(readFileSync(new URL(f, dir), 'utf8')), `${f} が LIMITS.名前字数 を使っていない`);
  // この見張り自体が効く(直書きの形を見つける・LIMITS や関係ない数は見つけない)
  for (const bad of ['x.slice(0, 60)', "Array.from(n).slice(0,40).join('')", 'if (name.length > 60)', 'if (60 < s.length)', 'const 字数 = 40', 'name.substring(0, 60)']) assert.equal(hardCodedNameLimit(bad).length, 1, bad);
  for (const good of ['x.slice(0, LIMITS.名前字数)', 'x.slice(0, Math.max(1, LIMITS.名前字数 - n))', '// x.slice(0, 60)', 'a.slice(0, 400)', 'if (n.length > 600)', 'setTimeout(f, 60 * 1000)']) assert.equal(hardCodedNameLimit(good).length, 0, good);
});

test('W1-3b ちょうどの確かめ: ページ名 60・qa の答え 2000・kit 幕の字 60 は通り、1 つ超えると断る', () => {
  const page = (n) => { const s = base(); s.ページ.push({ id: 'p2', ファイル名: 'about', 名前: 'あ'.repeat(n), 中身: { id: 'e50', 種類: 'box', 子: [] } }); return s; };
  mustPass(page(60), 'ページ名 60');
  mustFail(page(61), '長すぎる', 'ページ名 61', 'ページ[1]/名前');
  const qa = (n) => withKid({ id: 'e2', 種類: 'qa', 中身: { 問い: 'a', 答え: 'あ'.repeat(n) } });
  mustPass(qa(2000), 'qa の答え 2000');
  mustFail(qa(2001), '長すぎる', 'qa の答え 2001', '答え');
  const maku = (n) => withKid({ id: 'e2', 種類: 'kit', 中身: { 型: 'はじめの幕', 値: { 字: 'あ'.repeat(n) } } });
  mustPass(maku(60), '幕の字 60');
  mustFail(maku(61), '長すぎる', '幕の字 61', '値/字');
});

test('W1-3c kit の大きさ(16〜200)・時間(500〜5000)の境い目: 内側のぎりぎりは通り、1 外は断る', () => {
  const kit = (型, 値) => withKid({ id: 'e2', 種類: 'kit', 中身: { 型, 値 } });
  for (const [v, good] of [[15, false], [16, true], [200, true], [201, false]]) {
    for (const 型 of ['回る印', '待つ印']) {
      const s = kit(型, { 大きさ: v });
      if (good) mustPass(s, `${型} 大きさ ${v}`);
      else mustFail(s, '範囲外', `${型} 大きさ ${v}`, '値/大きさ');
    }
  }
  for (const [v, good] of [[499, false], [500, true], [5000, true], [5001, false]]) {
    const s = kit('はじめの幕', { 時間: v });
    if (good) mustPass(s, `幕の時間 ${v}`);
    else mustFail(s, '範囲外', `幕の時間 ${v}`, '値/時間');
  }
});

test('W1 名簿: 位置・置く所が見た目の名簿にあり、kit の型の名簿に問い合わせが無い', () => {
  assert.ok(STYLE_NAMES.has('位置') && STYLE_NAMES.has('置く所'));
  assert.deepEqual([...STYLE_NAMES.get('位置').選べる物], ['並ぶ', '自由']);
  assert.deepEqual([...LIMITS.置く左], [0, 2000]);
  assert.deepEqual([...LIMITS.置く上], [0, 10000]);
  assert.ok(!KIT_TYPES.has('問い合わせ'));
  assert.ok(KIT_TYPES.size >= 6);
});

test('W1 checkStyleBlock も 位置・置く所を同じに見る', () => {
  assert.equal(checkStyleBlock({ 位置: '自由', 置く所: { 左: 3, 上: 4 } }, 'text').ok, true);
  assert.equal(checkStyleBlock({ 位置: '並ぶ' }, 'qa').ok, true);
  assert.equal(checkStyleBlock({ 位置: '自由' }, 'kit').ok, true);
  assert.equal(checkStyleBlock({ 置く所: { 左: 3000, 上: 4 } }, 'box').ok, false);
  assert.equal(checkStyleBlock({}, 'marquee').ok, false);
});

test('W1 newElement: qa・kit も作れて、自分の確かめを通る(絵は今のまま)', () => {
  const s = base();
  s.形の版 = 2;
  const kids = ['qa', 'kit', 'image'].map((k) => newElement(s, k));
  root(s).子 = kids.map((k, i) => ({ ...k, id: `e${i + 2}` }));
  mustPass(s, 'qa・kit・絵');
  assert.equal(kids[2].中身.絵, 'a1');
});

test('W1 checkSite は新しい値を書きかえない', () => {
  const s = withKid(box({ 見た目: { pc: { 位置: '自由', 置く所: { 左: 1, 上: 2 } } } }));
  const before = JSON.stringify(s);
  checkSite(s);
  assert.equal(JSON.stringify(s), before);
});
