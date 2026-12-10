// N10(ネット版)保存の HTML の見た目の所を、本物のブラウザ(頭なしの Chrome。file:// で直接開く)で確かめる台本。
// 動かし方: node tests/save-view-browser.mjs     (この PC の中だけ。外へは通信しない。番号は使わない=ファイルを開くだけ)
//   B1 1 ページ目だけが出る(ほかのページは隠れている)・札(CSP)の違反 0・読めなかった物 0・絵が出る(naturalWidth > 0)
//   B2 リンクで全部のページへ移れる(#page-xxx のリンクを押す。リンクが無いページは、住所の #page-xxx で)
//   B3 別ページの箱へのリンク(#箱)を押すと、その箱を含むページが出る
//   B4 JS が動いた跡 0: <script> は データの所(type=application/json)の 1 つだけ。
//      わざと <script> を足した写しでは、script が止まる(札が効いている印)・札の違反が記録される
//   見本 2 つ(絵のある 3 ページ・箱のリンク)+テンプレート 5 つ
// 書き先は 出力/_tmp/(終わりに掃除)だけ。Chrome も Edge も無ければ、飛ばして番号 3 で終わる。落ちがあれば 1。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BROWSERS, launch, closeBrowser, openCase } from '../試し/cdp-lib.mjs';
import { renderSite } from '../public/shared/render.mjs';
import { newSite } from '../public/shared/model.mjs';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `save-view-browser-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
const NOW = '2026-12-08T00:00:00.000Z';

// 外すと落ちる事を見る時(SAVE_VIEW_BREAK=hide): 「1 ページ目を隠す CSS」を外した写しを 出力/_tmp/ に作って使う
const SRC = path.join(ROOT, 'public', 'core', 'save-view.mjs');
let modUrl = pathToFileURL(SRC).href;
if (process.env.SAVE_VIEW_BREAK === 'hide') {
  const core = (n) => pathToFileURL(path.join(ROOT, 'public', 'core', n)).href;
  const from = "  'main:has(:target)>.koubou-page:first-of-type{display:none}',\n";
  const text = fs.readFileSync(SRC, 'utf8');
  if (!text.includes(from)) throw new Error('写しの元の字が見つからない');
  const f = path.join(TMP, 'save-view-broken.mjs');
  fs.writeFileSync(f, text.replace(/from '\.\/([a-z-]+\.mjs)'/g, (_, n) => `from '${core(n)}'`).replace(from, ''));
  modUrl = pathToFileURL(f).href;
}
const { buildSaveHtml } = await import(modUrl);

// ---- 見本(小さな PNG は、色つきの 8x8) ----
const CRC_T = (() => { const t = []; for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
const crc = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC_T[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type, 'latin1'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(body)); return Buffer.concat([len, body, c]); };
function png8() {
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(8, 0); ihdr.writeUInt32BE(8, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc(8 * (1 + 24));
  for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) { const o = y * 25 + 1 + x * 3; raw[o] = 200; raw[o + 1] = 80 + x * 10; raw[o + 2] = 60; }
  return new Uint8Array(Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}
const T = (id, 字, 段 = 'p') => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 } });
const BOX = (id, 子) => ({ id, 種類: 'box', 中身: {}, 子 });
const REC = (n) => ({ id: `a${n}`, ファイル: `a${n}.png`, 種類: 'image/png', 横: 8, 縦: 8, バイト: 100, 元の名前: `p${n}.png`, 隠す: false, 向き: 1 });
const IMG = (id, 絵) => ({ id, 種類: 'image', 中身: { 絵, 説明: `絵 ${絵}` } });
const BTN = (id, 字, リンク) => ({ id, 種類: 'button', 中身: { 字, リンク } });
const page = (id, file, name, kids, root) => ({ id, ファイル名: file, 名前: name, 中身: BOX(root, kids) });

function sampleSites() {
  const a = newSite('三ページの店', { id: 'view00000001', now: NOW });
  a.ページ[0].中身 = BOX('e1', [T('e2', 'ひとつめのページ', 'h1'), IMG('e3', 'a1'), BTN('e4', 'ふたつめへ', { ページ: 'p2' })]);
  a.ページ.push(page('p2', 'menu', 'ふたつめ', [T('e7', 'ふたつめのページ', 'h1'), IMG('e8', 'a1'), BTN('e9', 'みっつめへ', { ページ: 'p3' })], 'e6'));
  a.ページ.push(page('p3', 'about', 'みっつめ', [T('e11', 'みっつめのページ', 'h1')], 'e10'));
  a.絵 = [REC(1)];
  const b = newSite('箱のリンク', { id: 'view00000002', now: NOW });
  b.ページ[0].中身 = BOX('e1', [T('e2', 'ひとつめのページ', 'h1'), BTN('e3', 'ふたつめの下へ', { 箱: 'e8' })]);
  b.ページ.push(page('p2', 'second', 'ふたつめ', [T('e7', 'ふたつめのページ', 'h1'), BOX('e8', [T('e9', 'ふたつめの下')])], 'e6'));
  const out = [['三ページ・絵', a, { 'a1.png': png8() }], ['箱のリンク', b, {}]];
  const dir = path.join(ROOT, 'public', 'templates');
  for (const n of fs.readdirSync(dir).sort()) {
    const f = path.join(dir, n, 'site.json');
    if (!fs.existsSync(f)) continue;
    const site = JSON.parse(fs.readFileSync(f, 'utf8'));
    const imgs = {};
    for (const r of site.絵 || []) imgs[r.ファイル] = new Uint8Array(fs.readFileSync(path.join(dir, n, r.ファイル)));
    out.push([`テンプレート ${n}`, site, imgs]);
  }
  return out;
}

let fails = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log(`  × ${msg}`); } };

const PAGE_STATE = `(() => [...document.querySelectorAll('main > section.koubou-page')].map(s => ({ id: s.id, shown: getComputedStyle(s).display !== 'none' && s.getBoundingClientRect().height > 0 })))()`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const onlyShown = (st) => st.filter((s) => s.shown).map((s) => s.id);

async function checkSite(br, name, site, imgs, idx) {
  const built = buildSaveHtml({ site, images: imgs, render: renderSite, savedAt: NOW });
  ok(built.ok, `${name}: 保存の HTML が作れない ${built.message || ''}`);
  if (!built.ok) return;
  const file = path.join(TMP, `s${idx}.html`);
  fs.writeFileSync(file, built.html);
  const url = pathToFileURL(file).href;
  const c = await openCase(br.cdp, url, { settle: 400 });
  try {
    const ids = site.ページ.map((p) => `page-${p.ファイル名}`);
    // B1
    let st = await c.ev(PAGE_STATE);
    ok(st.length === ids.length, `${name}: section の数 ${st.length}`);
    ok(onlyShown(st).join() === ids[0], `${name}: 1 ページ目だけが出る(出ている: ${onlyShown(st)})`);
    ok(c.failed.length === 0, `${name}: 読めなかった物 ${JSON.stringify(c.failed)}`);
    ok(!c.logs.some((l) => /Content Security Policy|Refused/i.test(l)), `${name}: 札の違反 ${c.logs.filter((l) => /Content Security Policy|Refused/i.test(l)).join(' / ')}`);
    const pics = await c.ev(`(() => [...document.querySelectorAll('img[src]')].map(i => i.naturalWidth))()`);
    ok(pics.every((w) => w > 0), `${name}: 絵が出ない ${JSON.stringify(pics)}`);
    const wanted = Object.keys(imgs).length ? (built.絵の数 > 0) : true;
    ok(wanted, `${name}: 絵が入っていない`);
    // B2: リンク(あれば)か住所で、全部のページへ
    for (let i = 1; i < ids.length; i++) {
      const hasLink = await c.ev(`!!document.querySelector('main a[href="#${ids[i]}"]')`);
      if (hasLink) await c.ev(`document.querySelector('main a[href="#${ids[i]}"]').click()`);
      else await c.ev(`location.hash = '#${ids[i]}'`);
      await sleep(150);
      st = await c.ev(PAGE_STATE);
      ok(onlyShown(st).join() === ids[i], `${name}: ${ids[i]} へ移れない(出ている: ${onlyShown(st)}。${hasLink ? 'リンク' : '住所'})`);
    }
    await c.ev(`location.hash = '#${ids[0]}'`); await sleep(150);
    st = await c.ev(PAGE_STATE);
    ok(onlyShown(st).join() === ids[0], `${name}: 1 ページ目へ戻れない`);
    // B4: JS の跡 0
    const scripts = await c.ev(`[...document.scripts].map(s => s.type + ':' + s.id)`);
    ok(scripts.length === 1 && scripts[0] === 'application/json:nocode-koubou-data', `${name}: script ${JSON.stringify(scripts)}`);
    ok(!(await c.ev(`document.documentElement.hasAttribute('data-ran')`)), `${name}: JS が動いた跡`);
    if (idx === 0) { // 写しにわざと script を足す。札が効いていれば、動かない
      const evil = built.html.replace('<main>', `<main><script>document.documentElement.setAttribute('data-ran','1')</script>`);
      const ef = path.join(TMP, 'evil.html');
      fs.writeFileSync(ef, evil);
      const e = await openCase(br.cdp, pathToFileURL(ef).href, { settle: 400 });
      try {
        ok(!(await e.ev(`document.documentElement.hasAttribute('data-ran')`)), '札: わざと足した script が動いた(札が効いていない)');
        ok(e.logs.some((l) => /Content Security Policy|Refused/i.test(l)), '札: 違反の記録が出ない(札が効いている印が無い)');
      } finally { await e.close(); }
    }
    // B3
    if (name === '箱のリンク') {
      await c.ev(`document.querySelector('main a[href="#e8"]').click()`);
      await sleep(150);
      st = await c.ev(PAGE_STATE);
      ok(onlyShown(st).join() === 'page-second', `${name}: 箱へのリンクで、箱を含むページが出ない(出ている: ${onlyShown(st)})`);
    }
  } finally { await c.close(); }
}

const browsers = BROWSERS.filter((b) => fs.existsSync(b.exe));
if (!browsers.length) { console.log('Chrome も Edge も見つからないので、飛ばします'); process.exit(3); }
const br = await launch(browsers[0], path.join(TMP, 'profile'));
console.log(`ブラウザ: ${br.version}`);
try {
  let i = 0;
  for (const [name, site, imgs] of sampleSites()) { await checkSite(br, name, site, imgs, i++); console.log(`  ${name} 済`); }
} finally {
  await closeBrowser(br);
  try { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 3000 }); } catch { /* 残っても出力/ の中 */ }
}
console.log(fails ? `落ち ${fails} / 確かめ ${checks}` : `全部通りました(確かめ ${checks})`);
process.exit(fails ? 1 : 0);
