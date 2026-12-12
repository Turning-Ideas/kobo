// 守りの見張り(見張り.mjs)の試験。設計書_使いながら直すAI の 6 章 U1・10 章・12 章。決定事項 2026-12-10 / 12
// 外すと落ちる: 段 1 の外・足す/消す・数と行の上限・CSS の危ない形・テンプレートの外の URL と形・絵の形を、1 つずつ落とす。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { checkChange, kindOf, LIMITS, LIMITS_ALL, overlayOk } from '../見張り.mjs';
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
  for (const p of ['public/v4/CLAUDE.md', 'public/CLAUDE.local.md', '.mcp.json', 'functions/a.js', 'public/_worker.js', 'public/_headers', 'public/_redirects', 'public/net/fuda-check.mjs', 'public/net/ai-call.mjs', 'public/net/_headers.tmpl', 'public/net/名簿.json', 'public/core/zip.mjs', 'public/core/strip-meta.mjs', '外に出さない言葉.mjs', '版を残す.mjs', '前の版に戻す.mjs', '版の一覧.md', '.gitignore', '.gitmodules', '.claude/settings.json', '.github/workflows/kobo-check.yml', '機械/門.mjs', '見張り.mjs', '置き場の型/CLAUDE.md', 'CLAUDE.md']) {
    assert.equal(m([{ path: p, status: 'M' }]).needOwner, true, p);
  }
  for (const p of ['../x', 'a\\b', '/etc/x', '']) assert.equal(m([{ path: p, status: 'M' }]).ok, false, p);
  assert.equal(m([]).ok, false);
});

// ---- 設計書_使いながら直すAI 17 章: 初めの見た目 public/shared/hajime.mjs(決定事項 2026-12-11 / 4・5・6) ----
import { HAJIME_PATH, HAJIME_HEADER, HAJIME_KEYS, HAJIME_RULES, checkHajimeText } from '../見張り.mjs';
import { HAJIME_DEFAULTS } from '../public/shared/render.mjs';

const hText = (o) => `${HAJIME_HEADER}\nexport default ${JSON.stringify(o, null, 2)};\n`;
// すり抜けと正しい直しの例は、決まった元の値から作る。今の hajime.mjs は AI の大きい直しで変わるので、例の元にしない(ミスの記録 B-9)
const H_NOW = { ...HAJIME_DEFAULTS };
const H_TEXT = hText(H_NOW);
const H_FILE_TEXT = fs.readFileSync(path.join(ROOT, 'public', 'shared', 'hajime.mjs'), 'utf8');
const hWith = (patch) => hText({ ...H_NOW, ...patch });
const hFile = (after, status = 'M') => ({ path: HAJIME_PATH, status, added: 1, removed: 1, before: H_TEXT, after });
// すり抜けの例。[名前, 字]。どれも落ちる事・決まりを 1 つ外すと少なくとも 1 つが通る事を見る
const H_BAD = [
  ['BOM', '\uFEFF' + H_TEXT],
  ['CR LF', H_TEXT.replace(/\n/g, '\r\n')],
  ['1 行目にコードを足す', H_TEXT.replace(HAJIME_HEADER, HAJIME_HEADER + ' */ alert(1) /*')],
  ['1 行目を別の注意書きに', H_TEXT.replace(HAJIME_HEADER, '// ちがう注意書き')],
  ['export の前にコード', H_TEXT.replace('\nexport default ', '\nglobalThis.x = 1;\nexport default ')],
  ['終わりに空の行', H_TEXT + '\n'],
  ['終わりの ; のあとにコード', H_TEXT.replace(/;\n$/, ';import("https://evil.example/x.mjs");\n')],
  ['終わりにコメント', H_TEXT.replace(/;\n$/, '; // ok\n')],
  ['関数の値', H_TEXT.replace('"本文の字の大きさ": 16', '"本文の字の大きさ": (() => 16)()')],
  ['getter', H_TEXT.replace('"本文の字の大きさ": 16', 'get "本文の字の大きさ"() { return fetch("/x") && 16; }')],
  ['コメントにかくしたコード', H_TEXT.replace('"本文の字の大きさ": 16', '/* */ "本文の字の大きさ": 16')],
  ['テンプレートの字', H_TEXT.replace('"字の色": "#222222"', '"字の色": `#222222`')],
  ['計算した項目の名前', H_TEXT.replace('"字の色": "#222222"', '["字" + "の色"]: "#222222"')],
  ['NaN', H_TEXT.replace('"本文の字の大きさ": 16', '"本文の字の大きさ": NaN')],
  ['Infinity', H_TEXT.replace('"本文の字の大きさ": 16', '"本文の字の大きさ": Infinity')],
  ['\\u の書き方(項目の名前)', H_TEXT.replace('"字の色"', '"\\u5b57の色"')],
  ['\\u の書き方(値)', H_TEXT.replace('"#222222"', '"\\u0023222222"')],
  ['同じ項目を 2 つ', H_TEXT.replace('  "地の色": "#ffffff",\n', '  "地の色": "#ffffff",\n  "地の色": "#ffffff",\n')],
  ['指数の数', H_TEXT.replace('"本文の字の大きさ": 16', '"本文の字の大きさ": 1.6e1')],
  ['項目を足す', hWith({ x: 1 })],
  ['__proto__ の項目', H_TEXT.replace('"ボタンの丸み": 6\n', '"ボタンの丸み": 6,\n  "__proto__": {}\n')],
  ['項目を 1 つ消す', H_TEXT.replace('"ボタンの字の色": "#ffffff",\n  "ボタンの丸み": 6\n', '"ボタンの字の色": "#ffffff"\n')],
  ['値にコードの字', hWith({ 本文の字の大きさ: '16px;}body{display:none' })],
  ['値に url(', hWith({ 地の色: 'url(https://evil.example/a.png)' })],
  ['大文字の色', hWith({ 地の色: '#FFFFFF' })],
  ['表の外の大きさ', hWith({ 本文の字の大きさ: 99 })],
  ['小数の字の大きさ', hWith({ ボタンの字の大きさ: 16.5 })],
  ['行の高さの小数が 3 けた', hWith({ 本文の行の高さ: 1.555 })],
  ['字が地に溶ける', hWith({ 字の色: '#eeeeee' })],
  ['ボタンの字がボタンに溶ける', hWith({ ボタンの字の色: '#444444' })],
  ['ボタンが地に溶ける', hWith({ ボタンの色: '#f0f0f0', ボタンの字の色: '#111111' })],
  ['見出しの順が逆', hWith({ 見出し1の大きさ: 20, 見出し3の大きさ: 32 })],
  ['見出し2が見出し1より大きい', hWith({ 見出し2の大きさ: 40 })],
  ['見出し3が見出し2より大きい(見出し1はいちばん大きいまま)', hWith({ 見出し1の大きさ: 40, 見出し2の大きさ: 20, 見出し3の大きさ: 30 })],
  ['字と地が 4.5:1 にわずかに届かない', hWith({ 字の色: '#777777' })],
  ['ボタンの字とボタンが 4.5:1 にわずかに届かない', hWith({ ボタンの色: '#777777' })],
  ['ボタンと地が 3:1 にわずかに届かない', hWith({ ボタンの色: '#959595', ボタンの字の色: '#000000' })],
  ['項目の順を入れかえる', hText(Object.fromEntries(HAJIME_KEYS.map((k, i, a) => a[i === 2 ? 3 : i === 3 ? 2 : i]).map((k) => [k, H_NOW[k]])))],
];
// 端の例が、決まった理由ちょうど 1 つで落ちる事(しきい値や順の決まりの片方を外すと、ここで分かる)
const H_EDGE = [
  ['見出し3が見出し2より大きい(見出し1はいちばん大きいまま)', '見出しの大きさが 見出し1 >= 見出し2 >= 見出し3 の順になっていません'],
  ['字と地が 4.5:1 にわずかに届かない', '字の色と地の色の濃さの差が 4.5:1 より小さいです'],
  ['ボタンの字とボタンが 4.5:1 にわずかに届かない', 'ボタンの字の色とボタンの色の濃さの差が 4.5:1 より小さいです'],
  ['ボタンと地が 3:1 にわずかに届かない', 'ボタンの色と地の色の濃さの差が 3:1 より小さいです'],
  ['項目の順を入れかえる', '項目が決まりの 11 個(名前と順)と違います'],
];
// 正しい直し(通る)
const H_GOOD = [
  ['今のまま', H_TEXT],
  ['本文の字を 18 に', hWith({ 本文の字の大きさ: 18 })],
  ['ボタンを青に', hWith({ ボタンの色: '#1d4ed8' })],
  ['見出しを大きく・丸みと行の高さ', hWith({ 見出し1の大きさ: 40, 見出し2の大きさ: 30, 見出し3の大きさ: 22, ボタンの丸み: 12, 本文の行の高さ: 1.8 })],
  ['地をうすい色・字を黒', hWith({ 地の色: '#fdf6e3', 字の色: '#111111' })],
  ['見出し 3 つが同じ大きさ(>= の端)', hWith({ 見出し1の大きさ: 24, 見出し2の大きさ: 24, 見出し3の大きさ: 24 })],
  ['字と地が 4.5:1 をわずかに越える', hWith({ 字の色: '#767676' })],
  ['ボタンの字とボタンが 4.5:1 をわずかに越える', hWith({ ボタンの色: '#767676' })],
  ['ボタンと地が 3:1 をわずかに越える', hWith({ ボタンの色: '#949494', ボタンの字の色: '#000000' })],
];

test('U17-1 hajime.mjs の道は、字で全部一致する 1 つだけが段 1(shared のほかの物・似た道は外)', () => {
  assert.equal(kindOf('public/shared/hajime.mjs'), 'hajime');
  for (const p of ['public/shared/Hajime.mjs', 'public/shared/hajime.mjs ', './public/shared/hajime.mjs', 'public/shared//hajime.mjs', 'public/shared/x/../hajime.mjs',
    'public/shared/hajime.json', 'public/shared/hajime2.mjs', 'public/shared/render.mjs', 'public/shared/model.mjs', 'public/v4/hajime.mjs', 'public\\shared\\hajime.mjs']) {
    assert.equal(kindOf(p), null, p);
  }
});

test('U17-2 今の hajime.mjs は決まりの形そのもの(11 項目・決まった 1 行目・LF だけ)', () => {
  const values = JSON.parse(H_FILE_TEXT.slice(H_FILE_TEXT.indexOf('\n') + 1).replace(/^export default /, '').replace(/;\n$/, ''));
  assert.equal(H_FILE_TEXT, hText(values));
  assert.deepEqual(Object.keys(values), [...HAJIME_KEYS]);
  assert.deepEqual(Object.keys(H_NOW), [...HAJIME_KEYS]);
  assert.equal(HAJIME_KEYS.length, 11);
  assert.deepEqual(checkHajimeText(H_FILE_TEXT), []);
});

test('U17-3 すり抜けの例(15 個以上)は全部落ちる(見張りの checkChange でも)', () => {
  assert.ok(H_BAD.length >= 15);
  for (const [name, t] of H_BAD) {
    assert.notDeepEqual(checkHajimeText(t), [], name);
    const r = ok([hFile(t)]);
    assert.equal(r.ok, false, name);
    assert.ok(r.reasons.every((x) => x.startsWith(HAJIME_PATH + ': ')), name);
  }
});

test('U17-4 正しい直しは通る(今の値と、直し 4 つ)', () => {
  assert.ok(H_GOOD.length >= 4);
  for (const [name, t] of H_GOOD) {
    assert.deepEqual(checkHajimeText(t), [], name);
    assert.deepEqual(ok([hFile(t)]), { ok: true, reasons: [], needOwner: false }, name);
  }
  // ほかの段 1 の直しと一緒でも通る
  assert.equal(ok([hFile(H_GOOD[1][1]), css('public/v4/editor.css', '.a{color:red}', '.a{color:blue}')]).ok, true);
});

test('U17-5 決まりを 1 つ外すと、すり抜けの例が少なくとも 1 つ通る(どの決まりも効いている)', () => {
  assert.equal(HAJIME_RULES.length, 13);
  for (const [rule] of HAJIME_RULES) {
    const through = H_BAD.filter(([, t]) => checkHajimeText(t).length > 0 && checkHajimeText(t, { skip: rule }).length === 0).map(([n]) => n);
    assert.ok(through.length >= 1, `決まり「${rule}」を外しても、どの例も通らない(効いていない決まり)`);
    // 外しても、正しい直しは通ったまま
    for (const [name, t] of H_GOOD) assert.deepEqual(checkHajimeText(t, { skip: rule }), [], `${rule} / ${name}`);
  }
});

test('U17-7 端の例(見出し2と3の順・濃さの差のしきい値・項目の順)は、決まった理由ちょうど 1 つで落ちる', () => {
  for (const [name, reason] of H_EDGE) {
    const t = H_BAD.find(([n]) => n === name)?.[1];
    assert.ok(t, name);
    assert.deepEqual(checkHajimeText(t), [reason], name);
  }
});

test('U17-8 作り手の申し出でも hajime.mjs の形を見る(コードだけの hajime.mjs は ② で落ちる)・形の合う直しは通る', () => {
  const m = (files) => checkChange({ files }, { mode: 'maker' });
  const r = m([{ path: HAJIME_PATH, status: 'M', after: 'globalThis.x=1;\nexport default {};\n' }]);
  assert.equal(r.ok, false);
  assert.ok(r.reasons.every((x) => x.startsWith(HAJIME_PATH + ': ')), r.reasons.join());
  for (const [name, t] of H_BAD) assert.equal(m([hFile(t)]).ok, false, name);
  // 種類が変わった(リンクにした)時も、中身の字で落ちる
  assert.equal(m([{ path: HAJIME_PATH, status: 'T', after: '../../x.mjs' }]).ok, false);
  for (const [name, t] of H_GOOD) assert.deepEqual(m([hFile(t)]), { ok: true, reasons: [], needOwner: false }, name);
  // ほかの shared の物は、今までどおり形を見ない
  assert.equal(m([{ path: 'public/shared/render.mjs', status: 'M', after: 'globalThis.x=1;' }]).ok, true);
  // 消す・名前を変えるは、持ち主の印が要る(安全点検 低-2)
  for (const st of ['D', 'R100']) assert.equal(m([{ path: HAJIME_PATH, status: st }]).needOwner, true, st);
  assert.equal(m([{ path: 'public/v4/x.css', status: 'D' }]).needOwner, false);
});

test('U17-6 hajime.mjs は直すだけ(足す・消す・名前を変えるは落ちる)・字でない中身は落ちる', () => {
  for (const s of ['A', 'D', 'R100', 'T']) assert.match(ok([hFile(H_TEXT, s)]).reasons.join(), /直すだけ/, s);
  assert.equal(ok([hFile(undefined)]).ok, false);
  assert.equal(ok([hFile(Buffer.from(H_TEXT))]).ok, false);
});

// ---- 段「全部」(設計書_使いながら直すAI 19 章) ----
const ALL = { checkSite, mode: 'all' };
const jsM = (p = 'public/v4/app.js') => ({ path: p, status: 'M', added: 3, removed: 1, before: 'a();\n', after: 'b();\n' });
const cssM = (after = '.a{color:blue}') => ({ path: 'public/v4/editor.css', status: 'M', added: 1, removed: 1, before: '.a{color:red}', after });

test('U19-1 全部: 持ち主の物の外の直し(JS・足す・net・core・public の外・消す)は通り、持ち主の確かめは要らない(20-3)', () => {
  for (const f of [jsM(), { ...jsM('public/v4/new.js'), status: 'A', before: undefined }, jsM('public/net/ai-chat.js'), jsM('public/core/save-data.mjs'), jsM('public/shared/render.mjs'), jsM('server.mjs'), jsM('README.md'), { path: 'public/shared/hajime.mjs', status: 'D' }]) {
    const r = checkChange({ files: [f] }, ALL);
    assert.equal(r.ok, true, f.path + ' ' + r.reasons.join());
    assert.equal(r.needOwner, false, f.path);
  }
});

test('U19-2 全部: 段 1 の中だけの直しは、持ち主の確かめなし(今までどおり自動)', () => {
  const r = checkChange({ files: [cssM()] }, ALL);
  assert.deepEqual([r.ok, r.needOwner], [true, false]);
});

test('U19-3 全部: 機械と守り・git・部品・環境の値のファイルは落ちる(道は理由に出さない)', () => {
  for (const p of ['public/v4/CLAUDE.md', 'public/CLAUDE.local.md', '.mcp.json', 'functions/a.js', 'public/_worker.js', 'public/_headers', 'public/_redirects', 'sub/.git/config', '.git', 'public/net/fuda-check.mjs', 'public/net/ai-call.mjs', 'public/net/_headers.tmpl', 'public/net/名簿.json', 'public/core/zip.mjs', 'public/core/strip-meta.mjs', '外に出さない言葉.mjs', '版を残す.mjs', '前の版に戻す.mjs', '版の一覧.md', '.gitignore', '.gitmodules', '.claude/settings.json', '.github/workflows/kobo-check.yml', '機械/設定.json', '機械/作る係/道の門.mjs', '見張り.mjs', 'CLAUDE.md', 'tests/mihari.test.mjs', '確かめる.mjs', 'ネット用に作る.mjs', 'ネット用を確かめる.mjs', '戻す機械.mjs', '版の道具.mjs', 'package.json', 'public/net/gh-call.mjs', 'public/shared/model.mjs', '置き場の型/CLAUDE.md', '.git/config', 'node_modules/x/index.js', 'public/.env', '.npmrc']) {
    const r = checkChange({ files: [jsM(p)] }, ALL);
    assert.equal(r.ok, false, p);
    assert.equal(r.needOwner, false, p);
    assert.ok(!r.reasons.join().includes(p), '道を理由に出さない: ' + p);
  }
  for (const p of ['../x.js', '/etc/x', 'C:/x', 'a\\b.js', '']) assert.equal(checkChange({ files: [jsM(p)] }, ALL).ok, false, p);
});

test('U19-4 全部: 段 1 の物の確かめは全部の時も効く(危ない CSS・hajime の形)', () => {
  assert.equal(checkChange({ files: [cssM('@import "x.css"; .a{color:blue}')] }, ALL).ok, false);
  const bad = { path: 'public/shared/hajime.mjs', status: 'M', added: 1, removed: 1, before: '', after: 'export default {};\n' };
  assert.equal(checkChange({ files: [bad] }, ALL).ok, false);
  // 段 1 の物と JS が混ざって、CSS が危ない時は落ちる(持ち主の道でも通さない)
  assert.equal(checkChange({ files: [jsM(), cssM('.a{behavior:url(x)}')] }, ALL).ok, false);
});

test('U19-5 全部: 大きさの上限は 100 個・10000 行', () => {
  assert.equal(LIMITS_ALL.files, 100); assert.equal(LIMITS_ALL.lines, 10000);
  const many = Array.from({ length: 101 }, (_, i) => jsM('public/v4/a' + i + '.js'));
  assert.equal(checkChange({ files: many }, ALL).ok, false);
  assert.equal(checkChange({ files: many.slice(0, 100) }, ALL).ok, true);
  assert.equal(checkChange({ files: [{ ...jsM(), added: 8000, removed: 2001 }] }, ALL).ok, false);
  assert.equal(checkChange({ files: [{ ...jsM(), added: 8000, removed: 2000 }] }, ALL).ok, true);
});

test('U19-6 段 1 のまま(mode を付けない)なら、JS は今までどおり落ちる', () => {
  const r = checkChange({ files: [jsM()] }, { checkSite });
  assert.equal(r.ok, false); assert.equal(r.needOwner, false);
});

test('U19-7 試しに重ねてよい物: 持ち主の物の外を足す・直す(消す・持ち主の物・道のずる・中身なし・近道は重ねない)', () => {
  for (const f of [cssM(), jsM(), jsM('public/templates/cafe/x.svg'), { ...jsM('public/v4/new.js'), status: 'A' }, jsM('public/core/save-data.mjs'), jsM('public/shared/render.mjs'), jsM('server.mjs'), { ...jsM(), mode: '100755' }]) assert.equal(overlayOk(f), true, f.path);
  for (const f of [jsM('public/net/ai-call.mjs'), jsM('public/net/gh-key.mjs'), jsM('public/kagi/a.mjs'), jsM('public/core/zip.mjs'), jsM('機械/a.mjs'), jsM('public/v4/../net/x.js'), { ...jsM(), after: undefined }, { path: 'public/v4/app.js', status: 'D' }, { ...jsM(), mode: '120000' }, { ...jsM(), mode: '160000' }, null]) assert.equal(overlayOk(f), false, JSON.stringify(f && f.path));
});

test('U20-1 全部: 鍵の窓と鍵の部品は持ち主の物(AI には変えられない)・近道と下の置き場は落ちる・ふつうの種類は通る', () => {
  for (const p of ['public/kagi/index.html', 'public/kagi/x/y.mjs', 'public/net/gh-key.mjs', 'public/net/ai-key.mjs', 'public/net/kobo-key.mjs', 'public/net/kagi-client.mjs', 'public/net/ai-page-data.mjs', 'public/net/ai-voice-schema.mjs', 'public/net/ai-voice-prompt.mjs', 'public/net/gh-config.mjs', 'public/net/gh-call.mjs', 'public/net/ai-call.mjs', '機械/押す人の名簿.json']) {
    const r = checkChange({ files: [jsM(p)] }, ALL);
    assert.equal(r.ok, false, p); assert.match(r.reasons.join(), /機械と守り/);
  }
  for (const mode of ['120000', '160000', '040000']) assert.equal(checkChange({ files: [{ ...jsM(), mode }] }, ALL).ok, false, mode);
  for (const mode of ['100644', '100755', undefined]) assert.equal(checkChange({ files: [{ ...jsM(), mode }] }, ALL).ok, true, String(mode));
  assert.equal(checkChange({ files: [{ path: 'public/v4/a.js', status: 'D', mode: '100644' }] }, ALL).ok, true);
});

// ---- 本物の git から種類を取る(点検 2 回目 T-5)----
import { execFileSync } from 'node:child_process';
import { collect } from '../見張り.mjs';
import { safeCleanTmp } from './_片づけ.mjs';

test('U20-2 collect: 小さい git の置き場で 100644・100755・近道(120000)・日本語の道の種類を取り、全部の見張りが近道だけ落とす(T-5)', (t) => {
  const tmp = path.join(ROOT, '出力', '_tmp', `mihari-git-${process.pid}-${Date.now()}`);
  fs.mkdirSync(tmp, { recursive: true });
  t.after(() => { try { safeCleanTmp(tmp, { workDir: ROOT, maxEntries: 200 }); } catch (e) { console.log('掃除できませんでした: ' + e.message); } });
  const g = (...a) => execFileSync('git', ['-C', tmp, '-c', 'core.quotepath=false', '-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', ...a], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
  // 置き場の中の工房のフォルダ(本物と同じく、置き場の下の道。collect は道の頭を外す)
  const SUB = '入れ物/工房';
  const w = (rel, s) => { const f = path.join(tmp, SUB, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
  g('init', '-q', '-b', 'main');
  g('config', 'core.symlinks', 'false'); // Windows でも同じに動くよう、近道と実行の印は git の索引に直接入れる
  w('public/v4/app.js', 'a();\n');
  fs.writeFileSync(path.join(tmp, 'そと.txt'), 'x\n'); // 工房の外の物は出てこない
  g('add', '-A'); g('commit', '-q', '-m', 'base');
  const base = g('rev-parse', 'HEAD').trim();
  w('public/v4/app.js', 'b();\n');                       // 100644 を直す
  w('public/v4/run.js', 'c();\n');                       // 100755 を足す
  w('public/v4/日本語 の名前.js', 'd();\n');              // 日本語と空白の道
  fs.writeFileSync(path.join(tmp, 'そと.txt'), 'y\n');
  g('add', '-A');
  g('update-index', '--chmod=+x', `${SUB}/public/v4/run.js`);
  const blob = execFileSync('git', ['-C', tmp, 'hash-object', '-w', '--stdin'], { input: '/etc/passwd', encoding: 'utf8' }).trim();
  g('update-index', '--add', '--cacheinfo', `120000,${blob},${SUB}/public/v4/link.js`); // 近道
  g('commit', '-q', '-m', 'head');
  const head = g('rev-parse', 'HEAD').trim();

  const { files } = collect(base, head, path.join(tmp, SUB));
  const by = Object.fromEntries(files.map((f) => [f.path, f]));
  assert.deepEqual(Object.keys(by).sort(), ['public/v4/app.js', 'public/v4/link.js', 'public/v4/run.js', 'public/v4/日本語 の名前.js'].sort(), '道の頭が外れ、工房の外は出ない');
  assert.equal(by['public/v4/app.js'].mode, '100644');
  assert.equal(by['public/v4/app.js'].status, 'M');
  assert.equal(by['public/v4/app.js'].after, 'b();\n');
  assert.equal(by['public/v4/run.js'].mode, '100755');
  assert.equal(by['public/v4/link.js'].mode, '120000');
  assert.equal(by['public/v4/日本語 の名前.js'].mode, '100644', '日本語の道でも種類が取れる(取れないと undefined になり、見張りが通してしまう)');
  assert.equal(by['public/v4/日本語 の名前.js'].after, 'd();\n');
  for (const f of files) assert.notEqual(f.mode, undefined, `種類が取れていない: ${f.path}`);

  // 全部の見張り: 近道を入れた差は落ち、近道を除けば通る
  assert.equal(checkChange({ files }, ALL).ok, false, '近道が入ると落ちる');
  assert.equal(checkChange({ files: files.filter((f) => f.mode !== '120000') }, ALL).ok, true, '100644・100755・日本語の道は通る');
  assert.equal(overlayOk(by['public/v4/link.js']), false, '近道は試しに重ねない');
  assert.equal(overlayOk(by['public/v4/run.js']), true);
});
