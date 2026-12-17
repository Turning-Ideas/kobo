// プレビューの枠の小さな試し(設計書 第 4 版 書き戻し 2 の 4 章。批判 高-2)。本物の工房は変えない。外へ通信しない。
//   node 試し/プレビューの枠_試し.mjs [テンプレートの名前=cafe]
// 見る事: 書き出しと同じ中身(planExport の Map)を、sandbox の枠 pv.html に手紙で渡し、
//         その中の blob: の枠で開いた時に、(1) 札(CSP)に止められないか (2) CSS・部品の JS が効くか
//         (3) 書き出したファイルをそのまま開いた時と、物の場所と大きさが同じか (4) ページの間のリンクを受け取れるか
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { renderSite } from '../public/shared/render.mjs';
import { planExport } from '../public/core/export-core.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const name = process.argv[2] || 'cafe';
const site = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'templates', name, 'site.json'), 'utf8'));

const core = planExport({
  site,
  render: renderSite,
  readMotion: () => fs.readFileSync(path.join(ROOT, 'public', 'shared', 'motion.js')),
  readKit: (n) => fs.readFileSync(path.join(ROOT, 'public', 'kits', `${n}.js`)),
  readImage: () => null,
  strip: (b) => ({ ok: true, data: b }),
});
if (!core.ok) { console.log('書き出しの芯が断った', core.message); process.exit(1); }
const plan = core.plan;
const files = {};
for (const [k, v] of plan) files[k] = Buffer.from(v).toString('base64');
const pages = [...plan.keys()].filter((k) => k.endsWith('.html'));
console.log('ファイル', [...plan.keys()].join(' '));

// 枠の札(案)。外の住所は 1 つも無い。blob: は、この枠が自分で作った物だけ
const PV_CSP = "default-src 'none'; script-src 'self' blob:; style-src blob:; img-src blob:; font-src blob:; media-src blob:; frame-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; sandbox allow-scripts";
// 親(編集画面)の札は、今のネット版と同じ考え方(枠は同じ出どころだけ)
const HOST_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'none'";

const PV_HTML = '<!DOCTYPE html><html><head><meta charset="utf-8"><title>pv</title></head><body><script src="/pv-agent.js"></script></body></html>';
// 枠の中の係: 受けたファイルを blob: にし、HTML の中の道を書きかえ、中の枠で開く
const PV_AGENT = `
const TYPES = { html: 'text/html;charset=utf-8', css: 'text/css', js: 'text/javascript', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', woff2: 'font/woff2' };
const INNER_CSP = "default-src 'none'; style-src blob:; img-src blob:; font-src blob:; media-src blob:; script-src blob:; base-uri 'none'; form-action 'none'";
let urls = {}, files = null, frame = null;
const dec = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
const text = (b64) => new TextDecoder().decode(dec(b64));
const esc = (s) => s.replace(/[.*+?^\${}()|[\\]\\\\]/g, '\\\\$&');
// リンクを押した時に、枠の外へ知らせる小さな係(中の枠に足す。書き出しには無い物)
const LINK_JS = "addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;if(!a)return;var h=a.getAttribute('href');if(h.charAt(0)==='#')return;e.preventDefault();parent.postMessage({pv:'link',href:h},'*')},true);";
function show(page) {
  let html = text(files[page]);
  html = html.replace(/(<meta http-equiv="Content-Security-Policy" content=")[^"]*(">)/, '$1' + INNER_CSP + '$2');
  for (const k of Object.keys(urls)) {
    if (k.endsWith('.html')) continue;
    html = html.replace(new RegExp('((?:src|href)=")' + esc(k) + '(")', 'g'), '$1' + urls[k] + '$2');
  }
  html = html.replace('</body>', '<script src="' + urls['__link.js'] + '"></script></body>');
  // 中の枠は使わない(sandbox の枠どうしは出どころが別になり、blob: を読めないと分かった)。この枠そのものに書きこむ
  parent.postMessage({ pv: 'shown', page }, '*');
  document.open(); document.write(html); document.close();
}
addEventListener('message', (e) => {
  const d = e.data || {};
  if (d.pv === 'files') {
    files = d.files; urls = {};
    for (const k of Object.keys(files)) {
      if (k.endsWith('.html')) continue;
      const ext = k.split('.').pop();
      urls[k] = URL.createObjectURL(new Blob([dec(files[k])], { type: TYPES[ext] || 'application/octet-stream' }));
    }
    urls['__link.js'] = URL.createObjectURL(new Blob([LINK_JS], { type: TYPES.js }));
    show(d.page);
  }
});
parent.postMessage({ pv: 'ready' }, '*');
`;
const HOST_HTML = '<!DOCTYPE html><html><head><meta charset="utf-8"><link rel="stylesheet" href="/host.css"></head><body><iframe id="pv" sandbox="allow-scripts" src="/pv.html"></iframe><script src="/host.js"></script></body></html>';
const HOST_JS = `
window.log = [];
addEventListener('message', (e) => { window.log.push(e.data); if (e.data && e.data.pv === 'link' && window.FILES[String(e.data.href).split('#')[0]]) { window.PAGE = String(e.data.href).split('#')[0]; document.getElementById('pv').src = '/pv.html?' + window.log.length; } if (e.data && e.data.pv === 'ready') document.getElementById('pv').contentWindow.postMessage({ pv: 'files', files: window.FILES, page: window.PAGE }, '*'); });
`;

// 物の場所と大きさを全部はかる(クラスが e で始まる物)
const MEASURE = () => {
  const out = [];
  for (const el of document.querySelectorAll('[class]')) {
    if (!/(^| )e\d+( |$)/.test(el.className)) continue;
    const r = el.getBoundingClientRect();
    out.push([el.className.split(' ')[0], Math.round(r.x + scrollX), Math.round(r.y + scrollY), Math.round(r.width), Math.round(r.height), getComputedStyle(el).fontFamily.slice(0, 20), getComputedStyle(el).opacity]);
  }
  return { n: out.length, h: document.documentElement.scrollHeight, list: out };
};

const b = await chromium.launch();
const errs = [];
let ok = true;
for (const width of [1280, 768, 390]) {
  const ctx = await b.newContext({ viewport: { width, height: 844 }, reducedMotion: 'reduce' });
  await ctx.route('**/*', (route) => {
    const u = new URL(route.request().url());
    if (u.hostname === 'kobo.test') {
      if (u.pathname === '/host.html') return route.fulfill({ status: 200, contentType: 'text/html', headers: { 'Content-Security-Policy': HOST_CSP }, body: HOST_HTML });
      if (u.pathname === '/host.css') return route.fulfill({ status: 200, contentType: 'text/css', body: 'body{margin:0}#pv{border:0;display:block;width:100vw;height:100vh}' });
      if (u.pathname === '/host.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: `window.FILES=${JSON.stringify(files)};window.PAGE=${JSON.stringify(pages[0])};` + HOST_JS });
      if (u.pathname === '/pv.html') return route.fulfill({ status: 200, contentType: 'text/html', headers: { 'Content-Security-Policy': PV_CSP }, body: PV_HTML });
      if (u.pathname === '/pv-agent.js') return route.fulfill({ status: 200, contentType: 'text/javascript', body: PV_AGENT });
    }
    if (u.hostname === 'site.test') {
      const rel = decodeURIComponent(u.pathname.slice(1)) || pages[0];
      if (plan.has(rel)) { const ext = rel.split('.').pop(); return route.fulfill({ status: 200, contentType: { html: 'text/html; charset=utf-8', css: 'text/css', js: 'text/javascript' }[ext] || 'application/octet-stream', body: Buffer.from(plan.get(rel)) }); }
    }
    errs.push('外へ行こうとした: ' + u.href);
    return route.abort();
  });
  // ア: 書き出したファイルをそのまま開く
  const p1 = await ctx.newPage();
  p1.on('console', (m) => { if (m.type() === 'error') errs.push(`[そのまま ${width}] ` + m.text()); });
  await p1.goto('http://site.test/' + pages[0]);
  await p1.waitForTimeout(1500);
  const a = await p1.evaluate(MEASURE);
  // イ: 枠に手紙で渡して開く
  const p2 = await ctx.newPage();
  p2.on('console', (m) => { if (m.type() === 'error') errs.push(`[枠 ${width}] ` + m.text()); });
  p2.on('pageerror', (e) => errs.push(`[枠 ${width}] ` + e.message));
  await p2.goto('http://kobo.test/host.html');
  await p2.waitForFunction(() => window.log.some((d) => d && d.pv === 'shown'));
  await p2.waitForTimeout(1500);
  const inner = p2.frames().find((f) => f.url().includes('/pv.html'));
  if (!inner) { console.log(`幅 ${width}: 中の枠が開かなかった`); ok = false; await ctx.close(); continue; }
  const c = await inner.evaluate(MEASURE);
  const same = JSON.stringify(a.list) === JSON.stringify(c.list);
  const diff = a.list.filter((x, i) => JSON.stringify(x) !== JSON.stringify(c.list[i])).slice(0, 3);
  console.log(`幅 ${width}: 物 ${a.n} / ${c.n}・高さ ${a.h} / ${c.h}・場所と大きさと字と濃さが同じ=${same}`, same ? '' : JSON.stringify(diff));
  if (!same) ok = false;
  if (width === 1280) {
    const scripts = await inner.evaluate(() => [...document.scripts].length);
    console.log('中の枠の script の数', scripts, '・書き出しの script の数', await p1.evaluate(() => document.scripts.length));
    // ページの間のリンク
    const href = await inner.evaluate(() => { const l = [...document.querySelectorAll('a[href]')].find((x) => /\.html/.test(x.getAttribute('href'))); if (l) l.click(); return l ? l.getAttribute('href') : null; });
    if (href) {
      await p2.waitForFunction(() => window.log.filter((d) => d && d.pv === 'shown').length >= 2).catch(() => {});
      console.log('リンク', href, '→ 手紙', JSON.stringify(await p2.evaluate(() => window.log.filter((d) => d && d.pv !== 'ready').map((d) => d.pv + ':' + (d.page || d.href)))));
    } else console.log('ページの間のリンクが無いテンプレート');
    // 枠の中から親へ届くか(届かないのが正しい)
    const reach = await inner.evaluate(() => { const r = {}; try { r.parentDoc = !!parent.document; } catch { r.parentDoc = false; } try { r.ls = !!localStorage; } catch { r.ls = false; } return r; });
    console.log('枠の中から 親の画面・保存に届くか', JSON.stringify(reach));
    if (reach.parentDoc || reach.ls) ok = false;
  }
  await ctx.close();
}
await b.close();
console.log('止められた物・エラー', errs.length, errs.slice(0, 6).join('\n'));
console.log(ok && !errs.length ? 'RESULT OK' : 'RESULT NG');
