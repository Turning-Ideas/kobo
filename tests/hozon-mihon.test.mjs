// U2: 前の版で保存した HTML が、今の版の工房で開けて、中身が同じ(設計書_使いながら直すAI の 4-5。決定事項 2026-12-10 / 12)
// 見本は tests/保存の見本/(版 kobo-ban-20261210-1209 の芯で作って凍らせた物。作り直さない)。
// 外すと落ちる: データの字を 1 つ変えた写し・データの所を消した写しは、開けないか中身が違う事を見つける。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSaveHtml } from '../public/core/save-data.mjs';
import { checkSite } from '../public/shared/model.mjs';

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '保存の見本');
const NAMES = ['cafe', 'wire-works', 'blank'];
const load = (n) => [fs.readFileSync(path.join(DIR, `${n}.html`), 'utf8'), JSON.parse(fs.readFileSync(path.join(DIR, `${n}.site.json`), 'utf8'))];

test('U2-1 前の版の保存の見本 3 つが、今の版で開けて、サイトが同じ・形の確かめも通る', () => {
  for (const n of NAMES) {
    const [html, want] = load(n);
    const r = readSaveHtml(html);
    assert.equal(r.ok, true, `${n}: ${r.message}`);
    assert.deepEqual(r.site, want, n);
    assert.equal(checkSite(r.site).ok, true, n);
    assert.deepEqual(Object.keys(r.images), [], n);
  }
});

test('U2-2 外すと落ちる: データを 1 字変える・データの所を消すと、見つかる', () => {
  const [html, want] = load('cafe');
  const m = /<script[^>]*>([\s\S]*?)<\/script>/i.exec(html);
  assert.ok(m && m[1].length > 100, '見本の中にデータの所がある');
  const i = m.index + m[0].indexOf(m[1]) + Math.floor(m[1].length / 2); // データの所のまん中の 1 字
  const changed = html.slice(0, i) + (html[i] === 'A' ? 'B' : 'A') + html.slice(i + 1);
  const r1 = readSaveHtml(changed);
  assert.ok(!r1.ok || JSON.stringify(r1.site) !== JSON.stringify(want), '1 字変えた写しを見つける');
  const noData = html.replace(/<script[\s\S]*?<\/script>/i, '');
  assert.equal(readSaveHtml(noData).ok, false, 'データの所が無い写しは開けない');
});
