// 守りの見張り(見張り.mjs)の試験。設計書_使いながら直すAI の 6 章 U1・10 章・12 章。決定事項 2026-12-10 / 12
// 外すと落ちる: 段 1 の外・足す/消す・数と行の上限・CSS の危ない形・テンプレートの外の URL と形・絵の形を、1 つずつ落とす。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkChange, kindOf, LIMITS } from '../見張り.mjs';
import { checkSite } from '../public/shared/model.mjs';
import { TEMPLATE_NAMES } from '../public/core/template-core.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const css = (p, before, after, n = 2) => ({ path: p, status: 'M', added: n, removed: 0, before, after });
const ok = (files, opt) => checkChange({ files }, opt);
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(100)]);

test('U1-1 段 1 の CSS だけの直しは通る', () => {
  const r = ok([css('public/v4/editor.css', '.a{color:red}', '.a{color:#0f766e;border-radius:22px}')]);
  assert.deepEqual(r, { ok: true, reasons: [], needOwner: false });
});

test('U1-2 段 1 の外は落ちる(net・core・shared・tests・.github・JS・words・道のずる)', () => {
  for (const p of ['public/net/ai-chat.css', 'public/net/ai-key.mjs', 'public/core/template-core.mjs', 'public/shared/model.mjs', 'tests/a.test.mjs',
    '.github/workflows/x.yml', 'public/v4/start.js', 'public/v4/words.mjs', 'public/kits/carousel.js', '見張り.mjs', 'public/v4/../net/a.css', 'public\\v4\\a.css', 'public/canvas.css']) {
    assert.equal(kindOf(p), null, p);
    const r = ok([css(p, 'a', 'b')]);
    assert.equal(r.ok, false, p);
    assert.match(r.reasons.join(), /段 1 で変えてよい所の外/, p);
  }
});

test('U1-3 足す・消す・名前を変えるは落ちる(直すだけ)', () => {
  for (const s of ['A', 'D', 'R100', 'C']) {
    const r = ok([{ ...css('public/v4/editor.css', 'a', 'b'), status: s }]);
    assert.equal(r.ok, false, s);
    assert.match(r.reasons.join(), /直すだけ/);
  }
});

test('U1-4 ファイル 11 個・501 行は落ちる。10 個・500 行は通る', () => {
  const many = (n) => Array.from({ length: n }, (_, i) => css(`public/v4/x${i}.css`, 'a', 'b', 1));
  assert.equal(ok(many(LIMITS.files)).ok, true);
  assert.match(ok(many(LIMITS.files + 1)).reasons.join(), /ファイルが多すぎ/);
  assert.equal(ok([css('public/v4/a.css', 'a', 'b', 500)]).ok, true);
  assert.match(ok([css('public/v4/a.css', 'a', 'b', 501)]).reasons.join(), /行が多すぎ/);
  assert.match(ok([]).reasons.join(), /ありません/);
});

test('U1-5 CSS の危ない形を増やすと落ちる', () => {
  const cases = [
    ['@import', '@import url(x.css);'],
    ['外を指す url(', '.a{background:url(https://example.invalid/a.png)}'],
    ['外を指す url(', ".a{background:url('//example.invalid/a.png')}"],
    ['content: の字', '.a::after{content:"鍵をここに貼る"}'],
    ['content: の字', ".a::after{content: attr(title)}"],
    ['expression(', '.a{width:expression(1)}'],
    ['behavior:', '.a{behavior:url(x.htc)}'],
    ['-moz-binding', '.a{-moz-binding:url(x)}'],
    ['javascript:', '.a{background:url(javascript:alert(1))}'],
    ['\\ の書き方', '.a::after{content:""}.b{font-family:"\\9375"}'],
  ];
  for (const [name, add] of cases) {
    const r = ok([css('public/v4/editor.css', '.a{color:red}', '.a{color:red}' + add)]);
    assert.equal(r.ok, false, add);
    assert.ok(r.reasons.some((x) => x.includes(name)), add + ' → ' + r.reasons.join());
  }
});

test('U1-6 CSS: 前からある形・空の content・justify-content・data の絵は落とさない', () => {
  const before = '.a::after{content:"✓"}';
  const after = '.a::after{content:"✓"} .b{justify-content:center;align-content:start} .c::before{content:""} .d{background:url(data:image/png;base64,AAAA)}';
  assert.deepEqual(ok([css('public/v4/editor.css', before, after)]), { ok: true, reasons: [], needOwner: false });
});

test('U1-7 テンプレートの site.json: 今の 8 つは全部通る(直すだけなら使える)', () => {
  for (const n of TEMPLATE_NAMES) {
    const p = `public/templates/${n}/site.json`;
    const text = fs.readFileSync(path.join(ROOT, p), 'utf8');
    const r = ok([{ path: p, status: 'M', added: 1, removed: 1, before: text, after: text }], { checkSite });
    assert.deepEqual(r, { ok: true, reasons: [], needOwner: false }, n + ': ' + r.reasons.join());
  }
});

test('U1-8 テンプレートの site.json: 外の URL・読めない JSON・形の確かめの落ちは落ちる', () => {
  const p = 'public/templates/cafe/site.json';
  const text = fs.readFileSync(path.join(ROOT, p), 'utf8');
  const site = JSON.parse(text);
  const withUrl = JSON.stringify({ ...site, 名前: 'https://example.invalid/' });
  assert.match(ok([{ path: p, status: 'M', added: 1, removed: 1, before: text, after: withUrl }], { checkSite }).reasons.join(), /外の URL/);
  assert.match(ok([{ path: p, status: 'M', added: 1, removed: 1, before: text, after: '{こわれた' }], { checkSite }).reasons.join(), /JSON として読めません/);
  const broken = JSON.stringify({ ...site, ページ: 'ページではない' });
  assert.match(ok([{ path: p, status: 'M', added: 1, removed: 1, before: text, after: broken }], { checkSite }).reasons.join(), /形の確かめで落ちました/);
});

test('U1-9 見本.png: PNG でない物・200KB を超える物は落ちる。正しい PNG は通る', () => {
  const p = 'public/templates/cafe/見本.png';
  assert.equal(ok([{ path: p, status: 'M', before: PNG, after: PNG }]).ok, true);
  assert.match(ok([{ path: p, status: 'M', before: PNG, after: Buffer.from('<svg></svg>') }]).reasons.join(), /PNG の絵ではありません/);
  const big = Buffer.concat([PNG, Buffer.alloc(LIMITS.pngBytes)]);
  assert.match(ok([{ path: p, status: 'M', before: PNG, after: big }]).reasons.join(), /大きすぎ/);
});

// ---- 設計書 15-5 の 4・7(批判 第 4 回) ----
test('U1-10 CSS: 数は同じでも、行き先や字を入れかえたら落とす(前と同じ字だけ許す)', () => {
  const before = '.a{background:url(https://a.example/x.png)}';
  const swapped = '.a{background:url(https://evil.example/x.png)}';
  const r = ok([css('public/v4/editor.css', before, swapped)]);
  assert.equal(r.ok, false);
  assert.match(r.reasons.join(), /前に無かった 外を指す url\( が 1 個/);
  assert.equal(ok([css('public/v4/editor.css', before, before + '.b{color:red}')]).ok, true, '前と同じ字は残してよい');
  const c1 = '.a::before{content:"A"}';
  assert.equal(ok([css('public/v4/editor.css', c1, '.a::before{content:"B"}')]).ok, false, 'content の字の入れかえ');
  assert.equal(ok([css('public/v4/editor.css', '@import "a.css";', '@import "b.css";')]).ok, false, '@import の入れかえ');
  assert.equal(ok([css('public/v4/editor.css', '.a{x:1}', '.a{x:1}')]).ok, true);
});

test('U1-11 段 1 の外の道は、名前を理由に出さず数だけ言う(@ で人を呼べない)', () => {
  const r = ok([{ path: '@someone-x/.github/a.yml', status: 'M', added: 1, removed: 0 }, { path: 'server.mjs', status: 'M', added: 1, removed: 0 }]);
  assert.equal(r.ok, false);
  const all = r.reasons.join('\n');
  assert.match(all, /段 1 で変えてよい所の外の物が 2 個/);
  assert.ok(!all.includes('@someone') && !all.includes('server.mjs'), all);
});

test('U1-12 作り手の形: 段 1 の外も通る・機械と守りを変える時は持ち主の印が要る・道の形が変なら落とす', () => {
  const m = (files) => checkChange({ files }, { mode: 'maker' });
  const plain = m([{ path: 'server.mjs', status: 'M' }, { path: 'public/v4/new.js', status: 'A' }]);
  assert.deepEqual(plain, { ok: true, reasons: [], needOwner: false });
  for (const p of ['.github/workflows/kobo-check.yml', '機械/門.mjs', '見張り.mjs', '置き場の型/CLAUDE.md', 'CLAUDE.md']) {
    assert.equal(m([{ path: p, status: 'M' }]).needOwner, true, p);
  }
  for (const p of ['../x', 'a\\b', '/etc/x', '']) assert.equal(m([{ path: p, status: 'M' }]).ok, false, p);
  assert.equal(m([]).ok, false);
});
