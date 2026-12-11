// 単位 4: 描く部品(public/shared/render.mjs)
// 実行: node --test tests/render.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  escapeHtml, renderCss, renderPage, renderSite, styleToDecls, RenderError, CSP_TEXT,
} from '../public/shared/render.mjs';
import { escapeHtml as mamoriEscape } from '../lib/mamori.mjs';
import { newSite, checkSite, KIT_TYPES } from '../public/shared/model.mjs';
import { KIT_ROWS } from '../public/shared/kits.mjs';

const NOW = '2026-12-07T05:40:00+09:00';
const clone = (x) => JSON.parse(JSON.stringify(x));
const flat = (s) => s.replace(/\s+/g, '');
const count = (s, re) => (s.match(re) || []).length;

const T = (id, 字, 段 = 'p', extra = {}) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 }, ...extra });
const BOX = (id, 子, extra = {}) => ({ id, 種類: 'box', 中身: {}, 子, ...extra });
const ASSET = { id: 'a1', ファイル: 'a1.webp', 種類: 'image/webp', 横: 1200, 縦: 800, バイト: 1000, 元の名前: 'shop.webp', 隠す: false, 向き: 1 };

function withRoot(children, rootExtra = {}) {
  const s = newSite('試験のサイト', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = BOX('e1', children, rootExtra);
  s.絵 = [clone(ASSET)];
  return s;
}
const ok = (s) => assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors.slice(0, 3)));

// ---------- 見本 3 つ ----------
function sampleA() { // 見出し・文・箱の中にボタン
  const s = withRoot([
    T('e2', 'いらっしゃいませ', 'h1', { 見た目: { pc: { 字の大きさ: 32, 字の色: '#AA0000' }, tablet: { 字の大きさ: 28 }, phone: { 字の大きさ: 22 } } }),
    T('e3', '朝 8 時から開いています'),
    BOX('e4', [{ id: 'e5', 種類: 'button', 中身: { 字: 'メニュー', リンク: { ページ: 'p2' } } }]),
  ], { 見た目: { pc: { 並び: '縦', すき間: 24, 内余白: [40, 24, 40, 24], 背景: '#FFFFFF' }, phone: { 内余白: [16, 16, 16, 16] } } });
  s.ページ.push({ id: 'p2', ファイル名: 'menu', 名前: 'メニュー', 中身: BOX('e6', [T('e7', 'メニュー', 'h1')]) });
  ok(s);
  return s;
}
function sampleB() { // 絵・外のリンク・箱へのリンク・動き
  const s = withRoot([
    { id: 'e2', 種類: 'image', 中身: { 絵: 'a1', 説明: '店の外の写真' }, 見た目: { pc: { 幅: 800, はめ方: '切る', 丸み: 8 } } },
    { id: 'e3', 種類: 'text', 中身: { 字: '地図', 見出しの段: 'h1', リンク: { 外: 'https://example.com/map?a=1&b=2' } }, 動き: { 出てくる: '下から', 遅らせる: 100, 時間: 600 } },
    { id: 'e4', 種類: 'button', 中身: { 字: '下へ', リンク: { 箱: 'e5' } }, 動き: { スクロール: 'ゆっくり上へ', 強さ: '強い' } },
    BOX('e5', [{ id: 'e8', 種類: 'button', 中身: { 字: 'メール', リンク: { 外: 'mailto:a@example.com' } } }]),
  ]);
  ok(s);
  return s;
}
function sampleC() { // 入れ子 3 段・横並び・折り返し
  const s = withRoot([
    BOX('e2', [T('e3', '左'), BOX('e4', [T('e5', '右の上', 'h1'), T('e6', '右の下', 'h2')], { 見た目: { pc: { 並び: '縦' } } })], { 見た目: { pc: { 並び: '横', 寄せ: '両はし', そろえ: '真ん中', 折り返し: '折り返す', はみ出し: '切る' }, phone: { 並び: '縦' } } }),
  ]);
  ok(s);
  return s;
}

test('U4-1 見本 3 つ: 要素の数・クラス・字・CSS の決まり', () => {
  const a = renderPage(sampleA(), 'p1');
  assert.equal(count(a.html, /<(div|h1|h2|h3|p|a|button|img)\b[^>]*class="e\d+ /g), 5);
  for (const c of ['e1', 'e2', 'e3', 'e4', 'e5']) assert.ok(a.html.includes(`class="${c} `), c);
  assert.ok(a.html.includes('<h1 class="e2 txt">いらっしゃいませ</h1>'));
  assert.ok(a.html.includes('<a class="e5 btn" href="menu.html">メニュー</a>'));
  const cssA = flat(renderCss(sampleA()));
  assert.ok(cssA.includes('.e2{color:#aa0000;font-size:32px}'));
  assert.ok(cssA.includes('.e1{flex-direction:column;gap:24px;padding:40px24px40px24px;background-color:#ffffff}'));

  const b = renderPage(sampleB(), 'p1');
  assert.equal(count(b.html, /class="e\d+ /g), 6);
  assert.ok(b.html.includes('<img class="e2 pic" src="img/a1.webp" alt="店の外の写真"'));
  assert.ok(b.html.includes('<a href="https://example.com/map?a=1&amp;b=2" rel="noopener noreferrer">地図</a>'));
  assert.ok(b.html.includes('href="#e5"'));
  assert.ok(b.html.includes('href="mailto:a@example.com"'));
  assert.deepEqual(b.使う絵.map((x) => x.id), ['a1']);
  const cssB = flat(renderCss(sampleB()));
  assert.ok(cssB.includes('.e2{width:800px;max-width:100%;border-radius:8px;object-fit:cover}'));
  assert.ok(cssB.includes('--md:100ms;--mt:600ms'));

  const c = renderPage(sampleC(), 'p1');
  assert.equal(count(c.html, /class="e\d+ /g), 6);
  assert.ok(c.html.includes('<h2 class="e6 txt">右の下</h2>'));
  const cssC = flat(renderCss(sampleC()));
  assert.ok(cssC.includes('.e2{flex-direction:row;justify-content:space-between;align-items:center;flex-wrap:wrap;overflow:hidden}'));
  assert.ok(cssC.includes('@media(max-width:767px){.e2{flex-direction:column}}'));
});

test('U4-2 幅の差分が 1023 → 767 の順に、タブレット・スマホの値で出る', () => {
  const css = flat(renderCss(sampleA()));
  const t = css.indexOf('@media(max-width:1023px)');
  const p = css.indexOf('@media(max-width:767px)');
  assert.ok(t > 0 && p > t, '1023 の後に 767');
  const pc = css.indexOf('.e2{color:#aa0000;font-size:32px}');
  assert.ok(pc > 0 && pc < t, 'PC が先');
  assert.ok(css.slice(t, p).includes('.e2{font-size:28px}'));
  assert.ok(css.slice(p).includes('.e2{font-size:22px}'));
  assert.ok(css.slice(p).includes('.e1{padding:16px16px16px16px}'));
  // タブレットの差分が無い物は、タブレットの塊に出ない
  assert.ok(!css.slice(t, p).includes('.e1{'));
  // 差分がどの幅にも無ければ、メディアクエリ自体を出さない
  const css2 = renderCss(withRoot([T('e2', 'a', 'h1')]));
  assert.ok(!css2.includes('@media (max-width'));
});

test('C10 ずらし: 重なりが負の値(-2・下限 -10)でも、z-index に負の数がそのまま出て、箱は isolation:isolate・style= は出ない', () => {
  for (const z of [-2, -10]) {
    const s = withRoot([T('e2', 'x', 'h1', { 見た目: { pc: { ずらす: { 横: 0, 縦: 0, 重なり: z } } } })]);
    ok(s);
    const c = flat(renderCss(s));
    assert.ok(c.includes(`.e2{position:relative;z-index:${z}}`), c);
    assert.ok(!c.includes('translate'), '横と縦が 0 なら translate は出ない');
    assert.ok(c.includes('.e1{isolation:isolate}'), `${z}: 負の重なりが箱の外へ出ないよう isolate: ${c}`);
    assert.ok(!/style=/i.test(renderPage(s, 'p1').html));
  }
  // 負の重なりと横ずらしを一緒に
  const m = flat(renderCss(withRoot([T('e2', 'x', 'h1', { 見た目: { pc: { ずらす: { 横: -24, 縦: 0, 重なり: -1 } } } })])));
  assert.ok(m.includes('.e2{position:relative;z-index:-1;translate:-24px0px}'), m);
});

test('U4-3 ずらし: translate・position:relative・z-index。transform と style= は使わない', () => {
  const mk = (pc, extra = {}) => withRoot([T('e2', 'x', 'h1', { 見た目: { pc, ...extra } })]);
  const cssOf = (s) => flat(renderCss(s));
  // 1 横と縦と重なり
  const c1 = cssOf(mk({ ずらす: { 横: -24, 縦: 12, 重なり: 1 } }));
  assert.ok(c1.includes('.e2{position:relative;z-index:1;translate:-24px12px}'), c1);
  // 2 重なりだけ
  const c2 = cssOf(mk({ ずらす: { 横: 0, 縦: 0, 重なり: 3 } }));
  assert.ok(c2.includes('.e2{position:relative;z-index:3}'), c2);
  assert.ok(!c2.includes('translate'));
  // 3 つとも 0 は何も出ない
  const c3 = renderCss(mk({ ずらす: { 横: 0, 縦: 0, 重なり: 0 } }));
  assert.ok(!c3.includes('translate') && !c3.includes('z-index') && !c3.includes('.e2{'));
  // 4 スマホでだけ 0 に戻す
  const c4 = cssOf(mk({ ずらす: { 横: 40, 縦: 0, 重なり: 0 } }, { phone: { ずらす: { 横: 0, 縦: 0, 重なり: 0 } } }));
  assert.ok(c4.includes('.e2{position:relative;translate:40px0px}'), c4);
  assert.ok(c4.includes('@media(max-width:767px){.e2{translate:none}}'), c4);
  for (const c of [c1, c2, c4]) assert.ok(!/transform:/.test(c.replace(/html\.m-on[^}]*\}/g, '')), 'ずらしに transform を使わない');
  // 重なりを使った子を持つ箱は isolation:isolate(H11)
  assert.ok(c1.includes('.e1{isolation:isolate}'), c1);
  // HTML に style= が出ない
  assert.ok(!/style=/i.test(renderPage(mk({ ずらす: { 横: 5, 縦: 5, 重なり: 1 } }), 'p1').html));
});

const EVIL = [
  '<script>alert(1)</script>', '"onerror="alert(1)', "'><img src=x onerror=alert(1)>", '</style><script>x</script>',
  '<svg/onload=alert(1)>', '&lt;b&gt;', '`${alert(1)}`', '<a href="javascript:alert(1)">x</a>', '</h1><h1>', '<!-- -->',
];

test('U4-4 入れた字が無害に出る(10 種類)。字・説明・ページ名・サイト名', () => {
  for (const e of EVIL) {
    const s = withRoot([
      T('e2', e, 'h1'),
      { id: 'e3', 種類: 'image', 中身: { 絵: 'a1', 説明: e } },
      { id: 'e4', 種類: 'button', 中身: { 字: e } },
    ]);
    s.名前 = e.slice(0, 60);
    s.ページ[0].名前 = e.slice(0, 60);
    const html = renderPage(s, 'p1').html;
    // 入れた字の < > " ' が、そのままでは 1 つも残らない(自分が出した作りの外)
    const body = html.slice(html.indexOf('<body>'));
    assert.ok(!/<script/i.test(html), e);
    assert.ok(!/<svg/i.test(html) && !/<a href="javascript/i.test(html), e);
    assert.ok(body.includes(escapeHtml(e)), `無害にした字が出ていない: ${e}`);
    assert.equal(count(body, /<h1\b/g), 1, `h1 が増えた: ${e}`);
    assert.equal(count(body, /<img\b/g), 1, `img が増えた: ${e}`);
    assert.ok(!/ on\w+=/i.test(body.replace(/alt="[^"]*"/g, '').replace(/>[^<]*</g, '><')), e);
    assert.ok(!html.includes('</style>'), e);
  }
});

test('escapeHtml は守りの部品と同じ結果', () => {
  for (const v of [...EVIL, '', null, undefined, 0, 12, '日本語&<>"\'`', { a: 1 }]) assert.equal(escapeHtml(v), mamoriEscape(v));
});

test('U4-5 ファイルを読み書きしない・Node の機能を使わない(コードの行)', () => {
  const src = readFileSync(new URL('../public/shared/render.mjs', import.meta.url), 'utf8');
  const code = src.split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
  assert.ok(!/from\s+['"]node:|from\s+['"](fs|path|os|child_process)['"]|require\(|process\.|Buffer|readFile|writeFile|\bfs\b/.test(code));
  // 読みこむ先は、決まった 3 つの中だけ(行の数でなく、読みこむ先の名前で見る。設計書_使いながら直すAI 17 章)
  const ALLOW = ['./model.mjs', './kits.mjs', './hajime.mjs'];
  const targets = [...code.matchAll(/\b(?:from|import)\s*['"]([^'"]+)['"]/g)].map((m) => m[1]);
  assert.ok(targets.length >= 3, targets.join());
  for (const t of targets) assert.ok(ALLOW.includes(t), '許していない読みこみ先: ' + t);
  assert.deepEqual([...new Set(targets)].sort(), [...ALLOW].sort());
  assert.ok(!/\bimport\s*\(/.test(code), 'あとから読みこむ import( は使わない');
  assert.ok(!/\bexport\s*\*|\bexport\s*\{[^}]*\}\s*from\b/.test(code), 'ほかのファイルを出し直さない');
});

// ---------- 名簿の外の値は CSS に出ない ----------
const BAD_VALUES = [
  'red;}body{display:none', 'url(http://x/a.png)', '}', '{', '<', 'expression(alert(1))', '@import "x"', '/*', '\\', '#GGGGGG', '#12345', 'a;b',
];

test('CSS を壊す字が CSS に 1 つも出ない: 名簿の外の値は styleToDecls が出さない', () => {
  const names = ['並び', '寄せ', 'そろえ', 'すき間', '折り返し', 'はみ出し', '幅', '高さ', '余白', '内余白', '背景', '字の色', '字の大きさ', '字の太さ', '行の高さ', '字の寄せ', '字の形', '丸み', '影', 'はめ方', 'ずらす'];
  for (const n of names) for (const v of BAD_VALUES) {
    for (const kind of ['box', 'text', 'image', 'button']) {
      const d = styleToDecls(kind, { [n]: v }, { 幅: true });
      assert.deepEqual(d, [], `${n}=${v} が出た: ${d}`);
      const d2 = styleToDecls(kind, { [n]: [v, v, v, v] }, { 幅: true });
      assert.deepEqual(d2, [], `${n}=[${v}] が出た`);
    }
  }
  // 範囲の外・部品に合わない物も出ない
  assert.deepEqual(styleToDecls('text', { 並び: '横' }), []);
  assert.deepEqual(styleToDecls('box', { 字の大きさ: 13 }), []);
  assert.deepEqual(styleToDecls('box', { 丸み: 201 }), []);
  assert.deepEqual(styleToDecls('box', { 字の大きさ: 20.5 }), []);
  assert.deepEqual(styleToDecls('box', { 並び: 'constructor' }), []);
  assert.deepEqual(styleToDecls('box', null), []);
});

test('名簿の外の値が入った木は、出さずに投げる(HTML も CSS も)', () => {
  for (const v of BAD_VALUES) {
    const s = withRoot([T('e2', 'x', 'h1', { 見た目: { pc: { 背景: v } } })]);
    assert.throws(() => renderCss(s), RenderError);
    assert.throws(() => renderPage(s, 'p1'), RenderError);
    assert.throws(() => renderSite(s), RenderError);
  }
  const s2 = withRoot([T('e2', 'x', 'h1', { 見た目: { pc: { ずらす: { 横: 401, 縦: 0, 重なり: 0 } } } })]);
  assert.throws(() => renderCss(s2), RenderError);
  const s3 = withRoot([{ id: 'e2', 種類: 'button', 中身: { 字: 'x', リンク: { 外: 'javascript:alert(1)' } } }]);
  assert.throws(() => renderPage(s3, 'p1'), RenderError);
});

test('出た CSS の全部の文が、名簿の形だけ(全見本・全値)', () => {
  const full = withRoot([
    T('e2', 'a', 'h1', { 見た目: { pc: { 字の色: '#12aB9f', 字の太さ: 700, 字の形: '明朝', 字の寄せ: '中央', 行の高さ: 150, 余白: [1, 2, 3, 4], 影: '強い', 高さ: '50%', 幅: '中身に合わせる' } } }),
    BOX('e3', [], { 見た目: { pc: { 並び: '横', 寄せ: '始め', そろえ: '終わり', すき間: 5, 折り返し: 'しない', はみ出し: '見せる', 幅: 'いっぱい', 高さ: 300, 背景: '#000000' } } }),
  ]);
  ok(full);
  for (const s of [full, sampleA(), sampleB(), sampleC()]) {
    const css = renderCss(s);
    assert.ok(!/url\(|expression|@import|[<\\]|\/\*/i.test(css));
    const rules = css.replace(/@media[^{]*\{/g, '').split('\n').filter(Boolean);
    for (const r of rules) {
      if (r === '}') continue;
      const m = /^([^{}]+)\{([^{}]*)\}$/.exec(r);
      assert.ok(m, `形が違う行: ${r}`);
      for (const decl of m[2].split(/;(?![^"]*"[^"]*(?:"[^"]*"[^"]*)*$)/)) {
        const i = decl.indexOf(':');
        const val = decl.slice(i + 1);
        assert.ok(/^[A-Za-z0-9#%.,\s"\-():]+$/.test(val) || /^"[^"]*"/.test(val), `文が変: ${decl}`);
        assert.ok(!/[{};<>\\]/.test(val.replace(/"[^"]*"/g, '')), decl);
      }
    }
  }
});

// ---------- 札・H1〜H11 ----------
test('書き出し: 札(H1)の位置と文・lang・viewport・h1・style 無し(H8・H10)', () => {
  const s = sampleB();
  const html = renderPage(s, 'p1').html;
  assert.equal(count(html, /Content-Security-Policy/g), 1);
  assert.ok(html.includes(`content="${CSP_TEXT}"`));
  assert.equal(CSP_TEXT, "default-src 'none'; style-src 'self'; img-src 'self'; script-src 'self'; base-uri 'none'; form-action 'none'");
  const iCharset = html.indexOf('<meta charset');
  const iCsp = html.indexOf('Content-Security-Policy');
  const iLink = html.indexOf('<link');
  const iScript = html.indexOf('<script');
  assert.ok(iCharset >= 0 && iCsp > iCharset && iLink > iCsp && iScript > iCsp, '札は charset の次・読みこみの前');
  assert.ok(html.slice(iCharset).startsWith('<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy"'), 'charset のすぐ後');
  assert.ok(html.includes('<html lang="ja">') && html.includes('<meta name="viewport"'));
  assert.ok(html.includes('<script src="motion.js" defer></script>') && !html.includes('type="module"'));
  assert.ok(!/style=/i.test(html) && !/<style/i.test(html));
  assert.equal(count(html, /<h1\b/g), 1);
  assert.ok(!/(src|href)="(https?:)?\/\/(?!)/.test(html.replace(/<a [^>]*>/g, '')));
  // 動きを使っていないページには motion.js を出さない
  const h2 = renderPage(sampleA(), 'p1');
  assert.equal(h2.動きあり, false);
  assert.ok(!h2.html.includes('motion.js'));
});

test('外枠 .site と H11・H4・H3・動きを減らす設定(H6)', () => {
  const s = sampleA();
  const html = renderPage(s, 'p1').html;
  assert.ok(html.includes('<body>\n<div class="site">'));
  const css = flat(renderCss(s));
  assert.ok(css.includes('.site{overflow-x:hidden;overflow-x:clip;max-width:100%}'));
  assert.ok(css.includes('.pic{display:block;max-width:100%;height:auto}'));
  assert.ok(css.includes('overflow-wrap:anywhere'));
  // H3: 字の大きさは 14 未満が出ない(基本の CSS も)
  for (const m of renderCss(sampleC()).matchAll(/font-size:(\d+)px/g)) assert.ok(Number(m[1]) >= 14, m[0]);
  // 動き: 減らす設定の時だけ隠す。html.m-on が無ければ全部見える
  const cssB = flat(renderCss(sampleB()));
  assert.ok(cssB.includes('@media(prefers-reduced-motion:no-preference){html.m-on[data-in]{opacity:0'));
  assert.ok(!/^\[data-in\]/m.test(renderCss(sampleB())));
  const b = renderPage(sampleB(), 'p1').html;
  assert.ok(b.includes('data-in="up"') && b.includes('data-scroll="up" data-power="120"'));
});

test('H4: 幅の数が、その幅の範囲の下の端より大きければ、その範囲ではいっぱい', () => {
  const s = withRoot([{ id: 'e2', 種類: 'image', 中身: { 絵: 'a1', 説明: 'a' }, 見た目: { pc: { 幅: 700 } } }, T('e3', 'x', 'h1')]);
  const css = flat(renderCss(s));
  assert.ok(css.includes('.e2{width:700px;max-width:100%}'), css);
  // 700 は PC(1024〜)ではそのまま・タブレット(768〜)ではそのまま、スマホ(360〜)では 100%
  assert.ok(!css.includes('@media(max-width:1023px){.e2'), css);
  assert.ok(css.includes('@media(max-width:767px){.e2{width:100%}}'), css);
  const s2 = withRoot([{ id: 'e2', 種類: 'image', 中身: { 絵: 'a1', 説明: 'a' }, 見た目: { pc: { 幅: 1200 } } }, T('e3', 'x', 'h1')]);
  const c2 = flat(renderCss(s2));
  assert.ok(c2.includes('.e2{width:100%}'), c2);
});

test('リンク(4-7)・知らせ・改行・絵なし', () => {
  const s = withRoot([
    T('e2', '1 行目\n2 行目', 'h1'),
    { id: 'e3', 種類: 'button', 中身: { 字: 'a', リンク: { ページ: 'zz' } } },
    { id: 'e4', 種類: 'image', 中身: { 絵: 'nope', 説明: '' } },
    { id: 'e5', 種類: 'button', 中身: { 字: '押す' } },
  ]);
  const r = renderPage(s, 'p1');
  assert.ok(r.html.includes('1 行目<br>2 行目'));
  assert.ok(r.html.includes('<button type="button" class="e5 btn">押す</button>'));
  assert.ok(r.html.includes('<img class="e4 pic" alt="">') || r.html.includes('<img class="e4 pic" alt=""'));
  const codes = r.知らせ.map((x) => x.コード);
  for (const c of ['リンク切れ', '絵なし', '説明なし']) assert.ok(codes.includes(c), c);
  const none = renderPage(withRoot([T('e2', 'x')]), 'p1');
  assert.ok(none.知らせ.some((x) => x.コード === 'h1なし'));
  assert.throws(() => renderPage(s, 'nope'), RenderError);
});

test('真ん中の窓用(canvas): 本文だけ・札なし・src なしで data-asset・imgSrc で変えられる', () => {
  const s = sampleB();
  const r = renderPage(s, 'p1', { mode: 'canvas' });
  assert.ok(r.html.startsWith('<div class="site">') && r.html.endsWith('</div>'));
  assert.ok(!r.html.includes('<html') && !r.html.includes('<meta') && !r.html.includes('<script'));
  assert.ok(r.html.includes('data-asset="a1"') && !r.html.includes('src='));
  assert.ok(!/style=/i.test(r.html));
  const r2 = renderPage(s, 'p1', { mode: 'canvas', imgSrc: (a) => `blob:x/${a.id}` });
  assert.ok(r2.html.includes('src="blob:x/a1"'));
});

test('renderSite: ページごとの html と style.css・使う絵・動きあり', () => {
  const r = renderSite(sampleA());
  assert.deepEqual(Object.keys(r.files).sort(), ['index.html', 'menu.html', 'style.css']);
  assert.equal(r.動きあり, false);
  const rb = renderSite(sampleB());
  assert.equal(rb.動きあり, true);
  assert.deepEqual(rb.使う絵.map((x) => x.ファイル), ['a1.webp']);
  for (const [name, text] of Object.entries(rb.files)) {
    if (name.endsWith('.html')) assert.ok(!/style=|<style/i.test(text), name);
  }
  // 箱へのリンクがあれば、なめらかなスクロール(動きを減らす設定の時は無し)
  assert.ok(flat(rb.files['style.css']).includes('@media(prefers-reduced-motion:no-preference){html.m-on'));
  const s = withRoot([T('e2', 'x', 'h1'), { id: 'e3', 種類: 'button', 中身: { 字: 'a', リンク: { 箱: 'e1' } } }]);
  assert.ok(flat(renderCss(s)).includes('@media(prefers-reduced-motion:no-preference){html{scroll-behavior:smooth}}'));
});

test('同じ入力なら同じ出力・入れた木を書きかえない', () => {
  const s = sampleB();
  const before = JSON.stringify(s);
  const a = renderSite(s);
  const b = renderSite(s);
  assert.deepEqual(a, b);
  assert.equal(JSON.stringify(s), before);
});

// ミスの記録 R1: 見出し(h1〜h3)の既定の字の大きさが、その物のクラス(.eN)より強いと、右の欄で入れた字の大きさが出ない
test('R1: 見出しの既定は、物ごとのクラスより強くない(字の大きさが出る)', () => {
  const site = withRoot([T('e2', '大きい見出し', 'h1', { 見た目: { pc: { 字の大きさ: 44 } } })]);
  ok(site);
  const css = withHajime(HAJIME_DEFAULTS, () => renderCss(site));
  // 既定の決まりに、要素の名前とクラスを足した強い形(h1.txt など)が無い
  assert.equal(count(css, /(^|[},])h[123]\.txt\{/g), 0);
  assert.equal(count(css, /:where\(h1\)\.txt\{font-size:32px/g), 1);
  // 物の決まりが、既定より後ろにあり、44px を持つ
  const iDefault = css.indexOf(':where(h1).txt{');
  const iOwn = css.search(/\.e2\{[^}]*font-size:44px/);
  assert.ok(iOwn > iDefault && iDefault >= 0, `既定 ${iDefault} / 物 ${iOwn}`);
});

// ---------- W2(第 4 版の単位 W2): 自由・並びに戻す・箱の高さ・qa・kit・空の絵 ----------
import { createHash } from 'node:crypto';
const sha = (o) => createHash('sha256').update(JSON.stringify(o)).digest('hex');

// 版 1 の見本をあと 2 つ(コード点検の指摘 2): ずらす・箱の高さ・幅 %・影・字の形・h2/h3。
// 書きかえたのは posState・shiftDecls なので、ずらすの分岐・高さと幅の分岐を壊すと指紋が変わる形にする
function sampleD() { // ずらす(PC とタブレット・スマホの差分)・影・字の形・h2/h3
  const s = withRoot([
    T('e2', '店の名前', 'h2', { 見た目: { pc: { 字の形: '明朝', 字の太さ: 700, 字の寄せ: '中央', ずらす: { 横: -24, 縦: 12, 重なり: 2 } }, tablet: { ずらす: { 横: 8, 縦: 0, 重なり: 0 } }, phone: { ずらす: { 横: 0, 縦: -6, 重なり: 1 }, 字の大きさ: 20 } } }),
    T('e3', 'ひとこと', 'h3', { 見た目: { pc: { 影: '強い', 字の形: '丸ゴシック', 行の高さ: 180 }, phone: { 影: 'なし' } } }),
    BOX('e4', [{ id: 'e5', 種類: 'button', 中身: { 字: '予約', リンク: { 外: 'https://example.com/r' } }, 見た目: { pc: { 影: '弱い', 丸み: 12, ずらす: { 横: 5, 縦: 5, 重なり: 3 } }, tablet: { ずらす: { 横: 0, 縦: 0, 重なり: 0 } } } }], { 見た目: { pc: { 影: '弱い', 丸み: 16, 背景: '#EEEEEE', 内余白: [8, 8, 8, 8] }, tablet: { 影: 'なし' }, phone: { 影: '強い' } } }),
  ]);
  ok(s);
  return s;
}
function sampleE() { // 箱の高さ px と「中身に合わせる」・幅 % と「中身に合わせる」・いっぱい
  const s = withRoot([
    BOX('e2', [T('e3', 'あ')], { 見た目: { pc: { 高さ: 300, 幅: '50%' }, tablet: { 高さ: '中身に合わせる', 幅: '80%' }, phone: { 幅: 'いっぱい', 高さ: 200 } } }),
    BOX('e4', [T('e5', 'い')], { 見た目: { pc: { 高さ: '中身に合わせる', 幅: '中身に合わせる' }, phone: { 高さ: 120, 幅: '100%' } } }),
    BOX('e6', [{ id: 'e7', 種類: 'image', 中身: { 絵: 'a1', 説明: '写真' }, 見た目: { pc: { 幅: '60%', 高さ: 240, はめ方: '全部入れる' }, tablet: { 幅: 300 } } }], { 見た目: { pc: { 並び: '横', 高さ: 500, はみ出し: '切る' }, tablet: { 並び: '縦' } } }),
  ]);
  ok(s);
  return s;
}

function sampleF() { // 「強さ」だけの動き(区切り C のコード点検 1。見本の動きを本番の名簿から外した。K0 の前=3652c06 の指紋で見る)
  const s = withRoot([
    T('e2', '見出し', 'h1'), T('e3', '強い字', 'p', { 動き: { 強さ: '強い' } }), T('e4', '弱い字', 'p', { 動き: { 強さ: '弱い' } }),
    T('e5', '動くスクロール', 'p', { 動き: { スクロール: 'うすくなる', 強さ: '強い' } }),
  ]);
  ok(s);
  return s;
}

test('W2-0 版 1 のサイトの書き出しは 1 バイトも変わらない(見本 6 つの全ファイルの指紋。作り直し前の版 3652c06 と同じ)', () => {
  // 指紋は、決まった元の値で取る(初めの見た目 hajime.mjs は AI の大きい直しで変わる。ミスの記録 B-9)
  const got = withHajime(HAJIME_DEFAULTS, () => [sampleA(), sampleB(), sampleC(), sampleD(), sampleE(), sampleF()].map((s) => sha(renderSite(s).files)));
  assert.deepEqual(got, ['56ebfd3a407e229f6ca4a8f27cc35448852820f8af6d1d707f3a6d502ac0f13c', 'ccace60754b6e9bad6a23ef10852a58a70fb04a54a40721668b8a62d5b7d8fa2', '338ba8551a936500009108e9a8c12d8a83857d11613821f136f1e7c3a07f59c4', 'cb974c288d3588b60dd3e500aadf739cfc9c82aaf4dcab5d48333f39a72241e1', '94f56cd37f1adb4338bcfa8c6510d09d01e74ff2b09167d125aefa89721301a5', '4626b74c4fa955822365b397212b3eca0dbe1f7a468470953c95400c46bc71f2']);
});

const FREE = (id, 字, left, top, extra = {}) => T(id, 字, 'p', { 見た目: { pc: { 位置: '自由', 置く所: { 左: left, 上: top } }, tablet: { 位置: '並ぶ' }, ...extra } });
const sheetOf = (s) => flat(renderCss(s));

test('W2-1 自由: 物に position:absolute;left;top・親の箱だけ relative・自由の子が無い箱に relative は 0', () => {
  const s = withRoot([BOX('e5', [FREE('e12', 'ここ', 120, 40), T('e13', 'ならぶ')]), BOX('e6', [T('e14', '並び')])]);
  ok(s);
  const css = renderCss(s);
  assert.ok(css.includes('.e12{position:absolute;left:120px;top:40px}'), css);
  assert.ok(css.includes('.e5{position:relative}'));
  assert.equal(count(css, /\.e6\{[^}]*position/g), 0); // 自由の子が無い箱
  assert.equal(count(css, /\.e13\{[^}]*position/g), 0); // 並びの物
  // 左・上が無ければ 0・0
  const s2 = withRoot([BOX('e5', [T('e12', 'x', 'p', { 見た目: { pc: { 位置: '自由' } } })])]);
  ok(s2);
  assert.ok(renderCss(s2).includes('.e12{position:absolute;left:0px;top:0px}'));
  // 書き出した HTML に style= と <style と src の無い <script が 0
  const r = renderSite(s);
  for (const [n, t] of Object.entries(r.files)) if (n.endsWith('.html')) assert.ok(!/style=|<style|<script(?![^>]*\ssrc=)/i.test(t), n);
});

test('W2-1b 自由の箱は absolute のまま・ずらすとも一緒に使える・ページの一番外の箱は自由にならない', () => {
  const s = withRoot([BOX('e5', [FREE('e12', 'a', 10, 20)], { 見た目: { pc: { 位置: '自由', 置く所: { 左: 5, 上: 6 } } } })]);
  ok(s);
  const css = renderCss(s);
  assert.ok(css.includes('.e5{position:absolute;left:5px;top:6px}'), css);
  assert.equal(count(css, /\.e5\{[^}]*position:relative/g), 0);
  const sh = withRoot([BOX('e5', [T('e12', 'a', 'p', { 見た目: { pc: { 位置: '自由', 置く所: { 左: 1, 上: 2 }, ずらす: { 横: 10, 縦: 0, 重なり: 3 } } } })])]);
  ok(sh);
  const c2 = renderCss(sh);
  assert.ok(c2.includes('.e12{position:absolute;left:1px;top:2px;z-index:3;translate:10px 0px}'), c2);
  assert.equal(count(c2, /\.e12\{[^}]*position:relative/g), 0);
  const root = withRoot([T('e2', 'x')], { 見た目: { pc: { 位置: '自由' } } });
  ok(root);
  assert.equal(count(renderCss(root), /\.e1\{[^}]*position/g), 0);
});

test('W2-2 タブレットで並びに戻す・箱の高さを自動に戻す(箱が自動だった物・px だった物)', () => {
  const a = withRoot([BOX('e5', [FREE('e12', 'x', 120, 40)])]); // 箱は自動のまま
  ok(a);
  const ca = sheetOf(a);
  assert.ok(ca.includes('@media(max-width:1023px){.e12{position:relative;left:auto;top:auto}}'), ca);
  assert.equal(count(ca, /.e5{[^}]*height/g), 0);
  const b = withRoot([BOX('e5', [FREE('e12', 'x', 120, 40)], { 見た目: { pc: { 高さ: 300 }, tablet: { 高さ: '中身に合わせる' } } })]); // px にして、タブレットで自動へ
  ok(b);
  const cb = sheetOf(b);
  assert.ok(cb.includes('.e5{height:300px;position:relative}'), cb);
  assert.ok(cb.includes('@media(max-width:1023px){.e5{height:auto}.e12{position:relative;left:auto;top:auto}}'), cb);
  assert.equal(count(cb, /@media\(max-width:767px\)/g), 0); // スマホはタブレットを受け継ぐ
  const c = withRoot([BOX('e5', [T('e12', 'x', 'p', { 見た目: { pc: { 位置: '自由', 置く所: { 左: 120, 上: 40 } }, tablet: { 位置: '並ぶ' }, phone: { 位置: '自由', 置く所: { 左: 8, 上: 9 } } } })])]);
  ok(c); // スマホだけ置き直す
  assert.ok(sheetOf(c).includes('@media(max-width:767px){.e12{position:absolute;left:8px;top:9px}}'), sheetOf(c));
  const d = withRoot([BOX('e5', [T('e12', 'x', 'p', { 見た目: { tablet: { 位置: '自由', 置く所: { 左: 3, 上: 4 } } } })])]);
  ok(d); // タブレットだけ自由
  const cd = sheetOf(d);
  assert.ok(cd.includes('@media(max-width:1023px){.e12{position:absolute;left:3px;top:4px}}'), cd);
  assert.ok(cd.includes('.e5{position:relative}'));
});

test('W2-4 qa は details と summary・行ができた型の kit は出る・行が無い型の kit は何も出さない・空の絵は書き出しに出さず知らせに出す', () => {
  // 行がまだ無い型(K5 でメニュー・ページの案内の行ができると 0 個になる。その時は「行が無い型」の部分は飛ばす)
  const noRow = [...KIT_TYPES.keys()].filter((t) => !KIT_ROWS.some((r) => r.区分 === '部品' && r.型 === t));
  const bare = [
    T('e2', '見出し', 'h1'),
    { id: 'e3', 種類: 'qa', 中身: { 問い: '<b>いつ開く?</b>', 答え: '朝 8 時\nから & 夜' } },
    { id: 'e4', 種類: 'kit', 中身: { 型: '回る印', 値: { 色: '#336699' } }, 見た目: { pc: { 背景: '#FF0000' } } },
    { id: 'e6', 種類: 'image', 中身: { 絵: '', 説明: '' } },
    BOX('e7', [{ id: 'e8', 種類: 'kit', 中身: { 型: '天気', 値: {} } }]),
  ];
  const s = withRoot(bare);
  ok(s);
  const r = renderPage(s, 'p1');
  assert.ok(r.html.includes('<details class="e3 qa"><summary class="qa-q">&lt;b&gt;いつ開く?&lt;/b&gt;</summary><p class="qa-a">朝 8 時<br>から &amp; 夜</p></details>'), r.html);
  assert.ok(r.html.includes('<div class="e4 kit kit-k-spinner" id="e4">'), r.html); // 行ができた型は出る
  assert.ok(r.html.includes('<div class="e8 kit kit-k-weather" id="e8"><svg class="k4-wx"'), r.html);
  assert.equal(count(r.html, /<img|<b>/g), 0);
  const css = renderCss(s);
  assert.ok(/\.e4\{[^}]*background-color:#ff0000/.test(css), css);
  assert.ok(css.includes('.e4{--k4c:#336699;--k4s:48px}'), css);
  // 行が無い型は、木に入れても書き出しの HTML は 1 字も変わらない
  if (noRow.length) {
    const withNo = clone(s);
    noRow.forEach((t, i) => withNo.ページ[0].中身.子.push({ id: `e${20 + i}`, 種類: 'kit', 中身: { 型: t, 値: {} } }));
    ok(withNo);
    assert.equal(renderPage(withNo, 'p1').html, r.html);
    assert.equal(renderCss(withNo), css);
  }
  assert.equal(r.使う絵.length, 0);
  const emp = r.知らせ.filter((w) => w.コード === '絵が空');
  assert.equal(emp.length, 1);
  assert.equal(r.知らせ.some((w) => w.コード === '説明なし' || w.コード === '絵なし'), false);
  assert.ok(css.includes('.qa-q{cursor:pointer;font-weight:700}'));
  const cv = renderPage(s, 'p1', { mode: 'canvas' }); // 窓: 空の絵は場所だけ残す
  assert.ok(cv.html.includes('<img class="e6 pic" alt="">'), cv.html);
  assert.equal(cv.html.includes('data-asset'), false);
  assert.equal(renderCss(sampleA()).includes('.qa'), false); // qa を使わないサイトの style.css に出ない
});

// ---------- 区切り A のコード点検の直し(中 3・中 4) ----------
test('W2-1c(中 3) ページのいちばん外の箱が自由の子の親なら、その箱(.e1)に position:relative が付く', () => {
  const s = withRoot([FREE('e12', 'ここ', 30, 50), T('e13', 'ならぶ')]);
  ok(s);
  const css = renderCss(s);
  assert.equal(count(css, /\.e1\{[^}]*position:relative/g), 1, css);
  assert.ok(css.includes('.e12{position:absolute;left:30px;top:50px}'), css);
  // 自由の子が 1 つも無い根には付かない
  const none = withRoot([T('e12', 'a'), T('e13', 'b')]);
  ok(none);
  assert.equal(count(renderCss(none), /\.e1\{[^}]*position/g), 0);
  // タブレットだけ自由の子でも、根は relative
  const tab = withRoot([T('e12', 'a', 'p', { 見た目: { tablet: { 位置: '自由', 置く所: { 左: 1, 上: 2 } } } })]);
  ok(tab);
  assert.equal(count(renderCss(tab), /\.e1\{[^}]*position:relative/g), 1);
});

test('W2-4b(中 4) qa の問い・答えに 10 種の悪い字を入れても、書き出しに生では出ない', () => {
  for (const e of EVIL) {
    const s = withRoot([{ id: 'e2', 種類: 'qa', 中身: { 問い: e, 答え: e } }]);
    ok(s);
    const html = renderPage(s, 'p1').html;
    const body = html.slice(html.indexOf('<body>'));
    assert.ok(body.includes(`<summary class="qa-q">${escapeHtml(e)}</summary><p class="qa-a">${escapeHtml(e)}</p>`), `無害にした字が出ていない: ${e}`);
    assert.ok(!/<script/i.test(html) && !/<svg/i.test(html) && !/<a href="javascript/i.test(html), e);
    assert.equal(count(body, /<details\b/g), 1, `details が増えた: ${e}`);
    assert.equal(count(body, /<summary\b/g), 1, `summary が増えた: ${e}`);
    assert.equal(count(body, /<p\b/g), 1, `p が増えた: ${e}`);
    assert.equal(count(body, /<h1\b/g), 0, `h1 が増えた: ${e}`);
    assert.ok(!/ on\w+=/i.test(body.replace(/>[^<]*</g, '><')), e);
    assert.ok(!html.includes('</style>'), e);
  }
});

// ---------- 初めの見た目 hajime.mjs(設計書_使いながら直すAI 17 章 17-7 の表) ----------
import { withHajime, hajimeValues, HAJIME_DEFAULTS } from '../public/shared/render.mjs';
import HAJIME from '../public/shared/hajime.mjs';

// 項目 -> 変わってよい CSS の行(行の頭)と、そこに出る字。本文の字の大きさは body と .txt の 2 行・ボタンの物は .btn の 1 行
const H_MAP = [
  ['本文の字の大きさ', 18, ['body{', '.txt{'], 'font-size:18px'],
  ['本文の行の高さ', 1.8, ['body{'], 'line-height:1.8'],
  ['字の色', '#111111', ['body{'], 'color:#111111'],
  ['地の色', '#fdf6e3', ['body{'], 'background-color:#fdf6e3'],
  ['見出し1の大きさ', 40, [':where(h1).txt{'], 'font-size:40px'],
  ['見出し2の大きさ', 30, [':where(h2).txt{'], 'font-size:30px'],
  ['見出し3の大きさ', 22, [':where(h3).txt{'], 'font-size:22px'],
  ['ボタンの字の大きさ', 18, ['.btn{'], 'font-size:18px'],
  ['ボタンの色', '#1d4ed8', ['.btn{'], 'background-color:#1d4ed8'],
  ['ボタンの字の色', '#fefefe', ['.btn{'], 'color:#fefefe'],
  ['ボタンの丸み', 12, ['.btn{'], 'border-radius:12px'],
];
const H_SITE = () => {
  const s = withRoot([T('e2', '見出し', 'h1'), T('e3', '本文'), { id: 'e4', 種類: 'button', 中身: { 字: 'ボタン', リンク: { 箱: 'e3' } } }]);
  return s;
};

test('R17-1 項目を 1 つ変えると、表の行だけが変わる(ほかの行は 1 字も変わらない)', () => {
  assert.equal(H_MAP.length, 11);
  assert.deepEqual(H_MAP.map((r) => r[0]), Object.keys(HAJIME_DEFAULTS));
  const site = H_SITE();
  ok(site);
  const now = renderCss(site);
  const base = withHajime(HAJIME_DEFAULTS, () => renderCss(site)).split('\n');
  for (const [k, v, heads, decl] of H_MAP) {
    const after = withHajime({ ...HAJIME_DEFAULTS, [k]: v }, () => renderCss(site)).split('\n');
    assert.equal(after.length, base.length, k);
    const changed = base.map((l, i) => (l === after[i] ? null : i)).filter((i) => i !== null);
    assert.deepEqual(changed.map((i) => heads.find((h) => base[i].startsWith(h))), heads, `${k}: 変わった行 ${changed.map((i) => base[i].slice(0, 20)).join(' / ')}`);
    for (const i of changed) assert.ok(after[i].includes(decl), `${k}: ${after[i]}`);
  }
  assert.equal(renderCss(site), now, '終わると必ず戻る');
});

test('R17-1b 今の hajime.mjs の値が、そのまま CSS になる(元の値に勝手に戻らない)', () => {
  assert.deepEqual({ ...hajimeValues(HAJIME) }, HAJIME);
  const site = H_SITE();
  assert.equal(renderCss(site), withHajime(HAJIME, () => renderCss(site)));
});

test('R17-2 表の外の値・読めない組は CSS に出ない(元の値に戻る)', () => {
  const site = H_SITE();
  const base = withHajime(HAJIME_DEFAULTS, () => renderCss(site));
  for (const bad of [{ 本文の字の大きさ: '16px;}body{display:none' }, { 地の色: 'url(https://evil.example/a.png)' }, { 字の色: '#eeeeee' }, { 見出し1の大きさ: 10 },
    { ボタンの色: '#f0f0f0', ボタンの字の色: '#111111' }, { 見出し2の大きさ: 90 }, { 本文の行の高さ: 9 },
    // 端: 見出し3 > 見出し2 だけ(見出し1 はいちばん大きいまま)・濃さの差がわずかに足りない組(4.5・4.5・3)
    { 見出し1の大きさ: 40, 見出し2の大きさ: 20, 見出し3の大きさ: 30 }, { 字の色: '#777777' }, { ボタンの色: '#777777' }, { ボタンの色: '#959595', ボタンの字の色: '#000000' }]) {
    assert.equal(withHajime({ ...HAJIME_DEFAULTS, ...bad }, () => renderCss(site)), base, JSON.stringify(bad));
  }
  // 端: わずかに足りる組・3 つとも同じ見出しは、そのまま CSS に出る
  for (const [good, decl] of [[{ 字の色: '#767676' }, 'color:#767676'], [{ ボタンの色: '#767676' }, 'background-color:#767676'],
    [{ ボタンの色: '#949494', ボタンの字の色: '#000000' }, 'background-color:#949494'], [{ 見出し1の大きさ: 24, 見出し2の大きさ: 24, 見出し3の大きさ: 24 }, ':where(h1).txt{font-size:24px']]) {
    assert.ok(withHajime({ ...HAJIME_DEFAULTS, ...good }, () => renderCss(site)).includes(decl), JSON.stringify(good));
  }
});

test('R17-3 窓(canvas)と書き出しは、同じ CSS を使う(窓は renderCss・書き出しは renderSite の style.css)', () => {
  const site = H_SITE();
  for (const vals of [HAJIME_DEFAULTS, { ...HAJIME_DEFAULTS, 本文の字の大きさ: 20, ボタンの色: '#1d4ed8' }]) {
    withHajime(vals, () => assert.equal(renderSite(site).files['style.css'], renderCss(site)));
  }
  const canvasJs = readFileSync(new URL('../public/canvas.js', import.meta.url), 'utf8');
  assert.match(canvasJs, /import \{ renderPage, renderCss \} from '\.\/shared\/render\.mjs';/);
  assert.match(canvasJs, /css = renderCss\(site\)/);
});
