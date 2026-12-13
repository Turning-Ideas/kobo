// 単位 W5: 画面の字と絵記号の名前の表(public/v4/words.mjs・icons.mjs)
// 実行: node --test tests/v4-words.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as words from '../public/v4/words.mjs';
import { NAMES, NOTICES, NOTICE_FNS, KEYS, PROVISIONAL, KIT_IDS, tip } from '../public/v4/words.mjs';
import { ICONS, ICON_IDS, PATHS, icon } from '../public/v4/icons.mjs';
import { IN_REPO } from './_片づけ.mjs'; // 共有の置き場の中か(作り手の記録は置き場に無い)

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const V4 = join(ROOT, 'public', 'v4');
const DESIGN = join(ROOT, '設計書_第4版.md');
const JA = /[぀-ヿ㐀-䶿一-鿿々]/;
const len = (s) => [...s].length;
const commas = (s) => (s.match(/、/g) || []).length;

// ソースから、コメントを除いた物(コードと文字列)を取り出す。文字列の中の // や /* は、コメントにしない。
export function stripComments(src) {
  let out = '';
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const n = src[i + 1];
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; continue; }
    if (c === '"' || c === "'" || c === '`') {
      out += c; i++;
      while (i < src.length && src[i] !== c) {
        if (src[i] === '\\') { out += src[i++]; }
        if (i < src.length) out += src[i++];
      }
      if (i < src.length) { out += src[i++]; }
      continue;
    }
    out += c; i++;
  }
  return out;
}

function jsFiles(dir) {
  const found = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) found.push(...jsFiles(p));
    else if (/\.(mjs|js|cjs)$/.test(name)) found.push(p);
  }
  return found;
}

// 1-4 の「絵記号の名前の表」と同じ名前(設計書の表の名前 44 個)。同じ形を使い回す 2 つは MERGED に。
const EXPECTED = [
  ['add', '足す'], ['pages', 'ページ'], ['layers', 'レイヤー'], ['assets', '絵'], ['templates', 'テンプレート'],
  ['menu', 'メニュー'], ['pc', 'PC'], ['tablet', 'タブレット'], ['phone', 'スマホ'], ['undo', '戻す'],
  ['redo', 'やり直す'], ['preview', '下見'], ['export', '書き出す'],
  ['look', '見た目'], ['motion', '動き'], ['close', '閉じる'], ['play', '試しに動かす'], ['flow', '並ぶ'],
  ['free', '自由'], ['resetWidth', '上の幅に戻す'], ['alignLeft', '左そろえ'], ['alignCenter', '真ん中そろえ'],
  ['alignRight', '右そろえ'], ['stackV', '縦に並べる'], ['stackH', '横に並べる'],
  ['duplicate', '複製'], ['copy', 'コピー'], ['paste', '貼りつけ'], ['cut', '切り取り'], ['remove', '消す'],
  ['group', 'まとめる'], ['ungroup', 'まとめを解く'], ['front', '手前へ'], ['back', '奥へ'], ['up', '上へ'], ['down', '下へ'],
  ['box', '箱'], ['text', '文字'], ['button', 'ボタン'], ['part', '部品'],
  ['warn', '気をつける事'], ['selectParent', '親を選ぶ'],
];
// 表にあるが、同じ形を使い回すので別の絵記号にしない名前(→ 使う絵記号)
const MERGED = { '大きな＋': 'add', '場所をコピー': 'copy' };

// ---------- W5-1 ----------
test('W5-1 名前は 1〜6 字・字の種類は 3 つだけ', () => {
  for (const [k, v] of Object.entries(NAMES)) {
    assert.equal(typeof v, 'string', k);
    assert.ok(len(v) >= 1 && len(v) <= 6, `名前 ${k}=「${v}」は ${len(v)} 字(6 字まで)`);
    assert.equal(commas(v), 0, `名前 ${k} に「、」`);
  }
  assert.ok(Object.keys(NAMES).length >= 100);
  // words.mjs の出し物は、決めた 6 つ(+ 関数 tip)だけ。説明の文を入れる置き場を作らない
  assert.deepEqual(Object.keys(words).sort(), ['KEYS', 'KIT_IDS', 'NAMES', 'NOTICES', 'NOTICE_FNS', 'PROVISIONAL', 'tip'].sort());
});

test('W5-1 断りと知らせは 30 字まで・「、」2 つまで(差しこみの文は、試す引数の組ぜんぶで)', () => {
  const all = [];
  for (const [k, v] of Object.entries(NOTICES)) all.push([k, v]);
  for (const [k, [fn, samples]] of Object.entries(NOTICE_FNS)) {
    assert.ok(samples.length >= 2, `${k}: 試す引数の組は 2 つ以上`);
    for (const args of samples) all.push([`${k}(${args.join(',')})`, fn(...args)]);
  }
  assert.ok(all.length >= 20);
  for (const [k, v] of all) {
    assert.equal(typeof v, 'string', k);
    assert.ok(len(v) >= 1 && len(v) <= 30, `知らせ ${k}=「${v}」は ${len(v)} 字(30 字まで)`);
    assert.ok(commas(v) <= 2, `知らせ ${k} の「、」が ${commas(v)} つ`);
    assert.ok(!/undefined|NaN|\[object/.test(v), `知らせ ${k} に抜けた値: ${v}`);
  }
});

test('W5-1 キーは ASCII だけ・ツールチップは「名前 キー」', () => {
  for (const [k, v] of Object.entries(KEYS)) {
    assert.ok(Object.hasOwn(NAMES, k), `KEYS ${k} の名前が無い`);
    assert.ok(!JA.test(v), `KEYS ${k} に日本語`);
  }
  assert.equal(tip('duplicate'), '複製 Ctrl+D');
  assert.equal(tip('box'), '箱');
  assert.throws(() => tip('nothing'));
});

test('W5-1 部品 26 個の名前(問い合わせは入れない。第 4 版 10 章で 3D・11 章でトグルを足した)', () => {
  assert.equal(KIT_IDS.length, 26);
  assert.equal(new Set(KIT_IDS).size, 26);
  for (const id of KIT_IDS) assert.ok(Object.hasOwn(NAMES, id), `部品 ${id} の名前が無い`);
  for (const [k, v] of Object.entries(NAMES)) {
    assert.ok(!/問い合わせ/.test(v), `${k}=${v}: 問い合わせの部品は入れない`); // 「フォーム」は決定事項 2026-12-13 / 2 で入れる(送らない。メールの置き場)
    assert.ok(!/STUDIO/i.test(v), `${k}: STUDIO の名前は使わない`);
  }
});

test('W5-1 stripComments: 字の中の // や /* はコメントにしない・コメントは外す', () => {
  assert.ok(!JA.test(stripComments('// 日本語\nconst a = 1; /* 日本語 */')));
  assert.ok(JA.test(stripComments("const a = 'x // 日本語';")));
  assert.ok(JA.test(stripComments('const a = `${1}日本語`;')));
  assert.ok(JA.test(stripComments('const a = "\\" 日本語";')));
  assert.ok(JA.test(stripComments('const a = 1; // ok\nconst b = "日本語";')));
});

test('W5-1 public/v4/ の JS に、日本語の並び 0(words.mjs とコメントを除く。今ある全部を毎回読む)', () => {
  const files = jsFiles(V4);
  assert.ok(files.some((f) => f.endsWith('words.mjs')));
  assert.ok(files.some((f) => f.endsWith('icons.mjs')));
  const bad = [];
  for (const f of files) {
    if (f === join(V4, 'words.mjs')) continue;
    const code = stripComments(readFileSync(f, 'utf8'));
    const m = code.split('\n').map((line, i) => [i + 1, line]).filter(([, line]) => JA.test(line));
    for (const [no, line] of m) bad.push(`${relative(ROOT, f)}:${no}: ${line.trim().slice(0, 40)}`);
  }
  assert.deepEqual(bad, [], '画面の JS に日本語を直接書いている。words.mjs に移す');
});

// ---------- W5-2 ----------
test('W5-2 絵記号の名前の表: 数(35〜45)と 1-4 の表と同じ名前', { skip: IN_REPO ? '設計書は作り手の PC にだけある' : false }, () => {
  assert.ok(ICON_IDS.length >= 35 && ICON_IDS.length <= 45, `数 ${ICON_IDS.length}`);
  assert.equal(ICON_IDS.length, EXPECTED.length);
  assert.deepEqual([...ICON_IDS].sort(), EXPECTED.map(([id]) => id).sort());
  for (const [id, ja] of EXPECTED) assert.equal(NAMES[id], ja, `${id} の名前`);
  // 設計書の表にその名前がある(表と食い違ったら落ちる)
  assert.ok(existsSync(DESIGN), '設計書_第4版.md が無い');
  const doc = readFileSync(DESIGN, 'utf8');
  const a = doc.indexOf('**絵記号の名前の表');
  const b = doc.indexOf('- 数:', a);
  assert.ok(a > 0 && b > a, '設計書の表が見つからない');
  const table = doc.slice(a, b);
  for (const [, ja] of EXPECTED) assert.ok(table.includes(ja), `設計書の表に「${ja}」が無い`);
  for (const [ja, id] of Object.entries(MERGED)) {
    assert.ok(table.includes(ja), `設計書の表に「${ja}」が無い`);
    assert.ok(ICON_IDS.includes(id), `${ja} は ${id} の形を使う`);
  }
});

test('W24 PATHS: 42 個全部に線のデータ・仮の字 0・Lucide の名前は icons/ にある・タグと属性は名簿の物だけ', () => {
  assert.equal(Object.keys(PATHS).length, ICON_IDS.length);
  assert.deepEqual(Object.keys(PATHS).filter((id) => !ICON_IDS.includes(id)), [], '表に無い名前の線');
  const TAGS = ['path', 'circle', 'rect', 'line', 'polyline', 'polygon', 'ellipse'];
  const ATTRS = ['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'points'];
  for (const id of ICON_IDS) {
    assert.match(ICONS[id].lucide, /^[a-z0-9]+(-[a-z0-9]+)*$/, `${id} の Lucide の名前`);
    assert.ok(existsSync(join(V4, 'icons', `${ICONS[id].lucide}.svg`)), `${id}: icons/${ICONS[id].lucide}.svg が無い`);
    assert.ok(Array.isArray(PATHS[id]) && PATHS[id].length > 0, `${id} に線のデータが無い`);
    for (const [tag, attrs] of PATHS[id]) {
      assert.ok(TAGS.includes(tag), `${id}: タグ ${tag}`);
      for (const k of Object.keys(attrs)) assert.ok(ATTRS.includes(k), `${id}: 属性 ${k}`);
    }
  }
  // 仮の字の残り 0: icons.mjs は words.mjs の仮の字を読まない
  const src = readFileSync(join(V4, 'icons.mjs'), 'utf8');
  assert.ok(!/PROVISIONAL|words\.mjs'/.test(stripComments(src)), 'icons.mjs が仮の字を読んでいる');
});

test('W24 PATHS の中身は icons/*.svg と同じ(試験の中で SVG を読んで比べる)', () => {
  for (const id of ICON_IDS) {
    const svg = readFileSync(join(V4, 'icons', `${ICONS[id].lucide}.svg`), 'utf8');
    const parts = [...svg.matchAll(/<(\w+)\s+([^>]*?)\s*\/>/g)].map((m) => [m[1], Object.fromEntries([...m[2].matchAll(/([a-z0-9-]+)="([^"]*)"/g)].map((x) => [x[1], x[2]]))]);
    assert.ok(parts.length > 0, id);
    const mine = PATHS[id].map(([t, at]) => [t, Object.fromEntries(Object.entries(at).map(([k, v]) => [k, String(v)]))]);
    assert.deepEqual(mine, parts, `${id}(${ICONS[id].lucide}) が SVG と違う`);
  }
});

// 作り物の document(Node の試験用)。innerHTML に入れたら落ちる。
function fakeDoc() {
  const mk = (ns, tag) => {
    const el = {
      ns, tag, attrs: {}, children: [], _text: '',
      setAttribute(k, v) { this.attrs[k] = v; },
      appendChild(c) { this.children.push(c); return c; },
      get textContent() { return this._text; },
      set textContent(v) { this._text = v; },
    };
    Object.defineProperty(el, 'innerHTML', { set() { throw new Error('innerHTML は使わない'); }, get() { return ''; } });
    return el;
  };
  return { createElement: (t) => mk(null, t), createElementNS: (ns, t) => mk(ns, t) };
}

test('W24 icon(): 全部 SVG・知らない名前と悪いタグは例外・無い線は空の span・innerHTML なし', () => {
  const doc = fakeDoc();
  for (const id of ICON_IDS) {
    const el = icon(id, doc);
    assert.equal(el.tag, 'svg', id);
    assert.equal(el.ns, 'http://www.w3.org/2000/svg');
    assert.equal(el.attrs.viewBox, '0 0 24 24');
    assert.equal(el.attrs.stroke, 'currentColor');
    assert.equal(el.attrs['stroke-width'], '2');
    assert.equal(el.attrs['aria-hidden'], 'true');
    assert.equal(el.children.length, PATHS[id].length);
    assert.equal(el.textContent, '');
    assert.equal(el.children[0].ns, 'http://www.w3.org/2000/svg');
  }
  assert.throws(() => icon('nothing', doc), /unknown name/);
  assert.throws(() => icon('toString', doc), /unknown name/);
  const keep = PATHS.add;
  try {
    PATHS.add = [['script', {}]];
    assert.throws(() => icon('add', doc), /bad tag/);
    PATHS.add = [['path', { d: 'M0 0', onload: 'x' }]];
    assert.throws(() => icon('add', doc), /bad attribute/);
    delete PATHS.add;
    const empty = icon('add', doc);
    assert.equal(empty.tag, 'span');
    assert.equal(empty.textContent, '');
  } finally {
    PATHS.add = keep;
  }
  const src = readFileSync(join(V4, 'icons.mjs'), 'utf8');
  assert.ok(!/innerHTML|insertAdjacentHTML|outerHTML|document\.write/.test(stripComments(src)), 'HTML の文字列で絵記号を作らない');
  assert.ok(/LICENSE|ISC License/.test(src) && /MIT License/.test(src), 'ライセンスの文が頭に無い');
  assert.ok(!JA.test(stripComments(src)), 'icons.mjs に日本語');
});
