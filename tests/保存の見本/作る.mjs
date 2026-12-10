// 保存の見本を作る(1 回だけ。設計書_使いながら直すAI の 4-5・U2。決定事項 2026-12-10 / 12)
// 版 kobo-ban-20261210-1209 の芯で「HTML保存」した物を、ここに凍らせて置く。
// 後の版の工房がこの見本を開けるかを tests/hozon-mihon.test.mjs が見る(保存の形を変えて、前の版の作業が開けなくなる事を止める)。
// 作り直さない事。作り直すと「前の版の保存」の意味が無くなる(足すのはよい: 新しい名前で)。
// 動かし方: node tests/保存の見本/作る.mjs   書き先はこのフォルダだけ。今ある見本は上書きしない。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildSaveHtml } from '../../public/core/save-view.mjs';
import { renderSite } from '../../public/shared/render.mjs';
import { newSite } from '../../public/shared/model.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TPL = path.resolve(HERE, '..', '..', 'public', 'templates');
const NOW = '2026-12-10T00:00:00.000Z';
const sites = [
  ['cafe', JSON.parse(fs.readFileSync(path.join(TPL, 'cafe', 'site.json'), 'utf8'))],
  ['wire-works', JSON.parse(fs.readFileSync(path.join(TPL, 'wire-works', 'site.json'), 'utf8'))],
  ['blank', newSite('空白の見本', { id: 'mihonblank01', now: NOW })],
];
for (const [name, site] of sites) {
  const html = path.join(HERE, `${name}.html`);
  if (fs.existsSync(html)) { console.log('あるので作らない: ' + name); continue; }
  const r = buildSaveHtml({ site, images: {}, render: renderSite, savedAt: NOW });
  if (!r.ok) throw new Error(name + ': ' + r.message);
  fs.writeFileSync(html, r.html);
  fs.writeFileSync(path.join(HERE, `${name}.site.json`), JSON.stringify(site, null, 2) + '\n');
  console.log('作りました: ' + name);
}
