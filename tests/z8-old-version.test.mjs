// 単位 Z8: 前の版の工房と、権利の表示の試験(設計書 第 4 版 書き戻し 2 の 10-1・10-3・6 章 Z8)
// 動かし方: node --test tests/z8-old-version.test.mjs
// 見る事:
//   (1) 新しい項目(形・新しい字・サイト全体の字)を使ったサイトは版 3 で書かれ、前の版の工房(開けるのは版 2 まで)は「新しい版」で断る。
//       使っていないサイトは版 2 のままで、前の版の工房でも開ける。
//   (2) 権利の表示(public/net/licenses.html)に、入れた字が全部ある(名前・ライセンスの名前・著作権の行・ライセンスの文への道。数は名簿と同じ)。
// 前の版の工房の見本: tests/fixtures/model-newest2.mjs(名札 kobo-ban-20261216-2130 の public/shared/model.mjs の写し。1 バイトも変えない)。
// ブラウザは使わない。外へ通信しない。番号は使わない。何も書かない。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { newSite, checkSite, stampFormatVersion, NEWEST_FORMAT_VERSION, FONT_LIST } from '../public/shared/model.mjs';
import * as old from './fixtures/model-newest2.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const OLD_FILE = path.join(HERE, 'fixtures', 'model-newest2.mjs');
const OLD_SHA = 'ca768a10c8b1365520e33996ab111132aee0cc409fb6eb1f1981aedd46ca6a68';
const NOW = '2026-12-16T23:00:00+09:00';
const BOX = (id, 見た目, 子 = []) => ({ id, 種類: 'box', 中身: {}, 子, ...(見た目 ? { 見た目 } : {}) });
const TXT = (id, 見た目) => ({ id, 種類: 'text', 中身: { 字: 'あ', 見出しの段: 'p' }, ...(見た目 ? { 見た目 } : {}) });
function site(children, extra = {}) {
  const s = newSite('版の試験', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = BOX('e1', null, children);
  return { ...s, ...extra };
}
const NEW_FONT = FONT_LIST[0].id;

test('Z8-1 見本は、前の版の工房の写しのまま(指紋が同じ・開けるのは版 2 まで)', () => {
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(OLD_FILE)).digest('hex'), OLD_SHA);
  assert.equal(old.NEWEST_FORMAT_VERSION, 2);
  assert.equal(NEWEST_FORMAT_VERSION, 3);
});

test('Z8-2 新しい項目を使ったサイトは版 3。前の版の工房は「新しい版」で断る(形・新しい字・サイト全体の字)', () => {
  const cases = [
    ['形', site([BOX('e2', { pc: { 形: '丸' } })])],
    ['新しい字', site([TXT('e2', { pc: { 字の形: NEW_FONT } })])],
    ['サイト全体の字', site([TXT('e2')], { 字の形: NEW_FONT })],
  ];
  for (const [label, raw] of cases) {
    const s = stampFormatVersion(raw);
    assert.equal(s.形の版, 3, label);
    assert.equal(checkSite(s).ok, true, `${label}: 今の工房で開けない ${JSON.stringify(checkSite(s).errors.slice(0, 2))}`);
    const r = old.checkSite(s);
    assert.equal(r.ok, false, `${label}: 前の版の工房が開けてしまった`);
    assert.equal(r.新しい版, true, label);
    assert.deepEqual(r.errors.map((e) => [e.場所, e.コード, e.理由]), [['形の版', '版', '新しい版の道具で作られたサイトです']], label);
  }
});

test('Z8-3 新しい項目を使っていないサイトは版 2 のまま。前の版の工房でも開ける', () => {
  const s = stampFormatVersion(site([TXT('e2', { pc: { 字の大きさ: 20 } }), BOX('e3', { pc: { 幅: 200, 高さ: 100 } })]));
  assert.equal(s.形の版, 2);
  assert.equal(checkSite(s).ok, true);
  const r = old.checkSite(s);
  assert.equal(r.ok, true, JSON.stringify(r.errors.slice(0, 2)));
  assert.equal(r.新しい版, false);
});

test('Z8-4 権利の表示に、入れた字が全部ある(名前・ライセンスの名前・著作権の行・文への道。数は名簿と同じ)', () => {
  const html = fs.readFileSync(path.join(ROOT, 'public', 'net', 'licenses.html'), 'utf8');
  const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'fonts', '名簿.json'), 'utf8'));
  const m = /<ul class="fonts">\n([\s\S]*?)\n<\/ul>/.exec(html);
  assert.ok(m, '字の一覧(ul.fonts)が無い');
  const rows = m[1].split('\n');
  assert.equal(roster.字.length, 7);
  assert.equal(rows.length, roster.字.length, '行の数が名簿と違う');
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  roster.字.forEach((f, i) => {
    const head = fs.readFileSync(path.join(ROOT, 'public', 'fonts', f.id, 'LICENSE'), 'utf8').split('\n')[0];
    assert.match(head, /^Copyright /, f.id);
    assert.equal(f.ライセンス.名前, 'SIL Open Font License 1.1', f.id);
    const want = `<li>${esc(f.名前)}<br>ライセンス: ${f.ライセンス.名前}<br>${esc(head)}<br>ライセンスの文: <a href="/fonts/${f.id}/LICENSE">/fonts/${f.id}/LICENSE</a></li>`;
    assert.equal(rows[i], want, f.id);
  });
  // 文の中の数も名簿と同じ。外した字の名前は無い
  assert.ok(html.includes(`工房に ${roster.字.length} つ入れています`));
  assert.ok(!/Lora|Playfair/.test(html));
  // 名簿に無い字への道は無い
  const ids = [...html.matchAll(/href="\/fonts\/([a-z0-9-]+)\/LICENSE"/g)].map((x) => x[1]);
  assert.deepEqual(ids, roster.字.map((f) => f.id));
});
