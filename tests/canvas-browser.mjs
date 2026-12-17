// 単位 10 の本物のブラウザの確かめ(Chrome を頭なしで動かす。この PC の中・127.0.0.1 だけ)。
// 入れかえ(W25)で、新しい画面の親(/v4/)で同じ守り(U10-2・U10-4〜U10-8)を見る形に書きかえた。U10-6b は、分かっている弱い所なので × のまま(ゆるめない)。
// 動かし方: node tests/canvas-browser.mjs [--速さ]   (--速さ = U10-9 の速さの測りだけ)
// 外へは通信しない。サーバーは空き番号(port 0)。8830・4800・4801・4910・8765・8820・8770 には触れない。
// 書き先: 出力/_tmp/(一時・終わりに掃除)・出力/点検/窓_1280.png ほか(画面撮り)・出力/_tmp/canvas-browser-result.json(数)
import fs from 'node:fs';
import path from 'node:path';
import net from 'node:net';
import zlib from 'node:zlib';
import http from 'node:http';
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { newSite } from '../public/shared/model.mjs';
import { renderPage } from '../public/shared/render.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `canvasb-${process.pid}`);
const SHOT = path.join(ROOT, '出力', '点検');
const SPEED_ONLY = process.argv.includes('--速さ');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const NOW = '2026-12-07T05:40:00+09:00';
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = { pass: !!pass, ...detail }; console.log(pass ? '○' : '×', name, JSON.stringify(detail)); };

// ---------- 絵(本物の PNG を作る) ----------
function png(w, h, pixel) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const [r, g, b] = pixel(x, y); const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; } }
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}
const colorPng = (i) => png(320, 200, (x, y) => [(x * 255 / 320 + i * 40) % 256, (y * 255 / 200) % 256, (i * 70) % 256]);
const bigPng = () => { const w = 1800; const rnd = crypto.randomBytes(w * w * 3); return png(w, w, (x, y) => { const o = (y * w + x) * 3; return [rnd[o], rnd[o + 1], rnd[o + 2]]; }); };

// ---------- サイトを作る(サーバーの保存の入れものに、直接書く) ----------
const T = (id, 字, 段 = 'p', extra = {}) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 }, ...extra });
const BOX = (id, 子, extra = {}) => ({ id, 種類: 'box', 中身: {}, 子, ...extra });
const IMG = (id, 絵, 説明) => ({ id, 種類: 'image', 中身: { 絵, 説明 }, 見た目: { pc: { 幅: 300 } } });
const assetRow = (id, ファイル, 横, 縦, バイト) => ({ id, ファイル, 種類: 'image/png', 横, 縦, バイト, 元の名前: ファイル, 隠す: false, 向き: 1 });

function makeSite(app, name, build, files = {}) {
  const made = app.store.createSite(name);
  const s = made.site;
  const dir = app.store.siteDir(s.id);
  const site = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8'));
  build(site);
  fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify(site));
  fs.mkdirSync(path.join(dir, '絵'), { recursive: true });
  for (const [f, buf] of Object.entries(files)) fs.writeFileSync(path.join(dir, '絵', f), buf);
  return site.id;
}
const A = { 見た目: { pc: { 並び: '縦', すき間: 16, 内余白: [24, 24, 24, 24], 背景: '#FFFFFF' } } };
function samples(app, trapPort) {
  const ids = {};
  ids.A = makeSite(app, '見本A', (s) => {
    s.ページ[0].中身 = BOX('e1', [
      T('e2', 'いらっしゃいませ', 'h1', { 見た目: { pc: { 字の大きさ: 32, 字の色: '#AA0000' } }, 動き: { 出てくる: 'ふわっと' } }),
      T('e3', '朝 8 時から開いています'),
      BOX('e4', [{ id: 'e5', 種類: 'button', 中身: { 字: 'メニュー', リンク: { 外: `https://127.0.0.1:${trapPort}/out` } } }]),
      T('e6', 'お問い合わせは下のボタンから', 'p', { 動き: { 出てくる: '下から', 遅らせる: 100 } }),
    ], A);
  });
  ids.B = makeSite(app, '見本B', (s) => {
    s.絵 = [assetRow('a1', 'a1.png', 320, 200, 0), assetRow('a2', 'a2.png', 320, 200, 0), assetRow('a3', 'a3.png', 320, 200, 0)];
    s.ページ[0].中身 = BOX('e1', [
      T('e2', '絵が 3 まいあります', 'h1'),
      BOX('e3', [IMG('e4', 'a1', '赤っぽい絵'), IMG('e5', 'a2', '緑っぽい絵'), IMG('e6', 'a3', '青っぽい絵')], { 見た目: { pc: { 並び: '横', 折り返し: '折り返す', すき間: 12 } } }),
    ], A);
  }, { 'a1.png': colorPng(0), 'a2.png': colorPng(3), 'a3.png': colorPng(5) });
  ids.C = makeSite(app, '見本C', (s) => {
    s.ページ[0].中身 = BOX('e1', [
      BOX('e2', [T('e3', '左'), BOX('e4', [T('e5', '右の上', 'h1'), T('e6', '右の下', 'h2')], { 見た目: { pc: { 並び: '縦' } } })],
        { 見た目: { pc: { 並び: '横', 寄せ: '両はし', そろえ: '真ん中' }, phone: { 並び: '縦' } } }),
    ], A);
  });
  return ids;
}
function bigSites(app) {
  const ids = {};
  ids.big = makeSite(app, '大きい絵', (s) => {
    s.絵 = [assetRow('a1', 'a1.png', 1800, 1800, 0)];
    s.ページ[0].中身 = BOX('e1', [T('e2', '大きい絵 1 まい', 'h1'), { id: 'e3', 種類: 'image', 中身: { 絵: 'a1', 説明: '大きい絵' }, 見た目: { pc: { 幅: 600 } } }], A);
  }, { 'a1.png': bigPng() });
  const files = {}; const assets = []; const kids = [T('e2', '絵 30 まい', 'h1')];
  for (let i = 1; i <= 30; i++) { files[`a${i}.png`] = colorPng(i); assets.push(assetRow(`a${i}`, `a${i}.png`, 320, 200, 0)); kids.push({ id: `p${i}`, 種類: 'image', 中身: { 絵: `a${i}`, 説明: `絵 ${i}` }, 見た目: { pc: { 幅: 200 } } }); }
  ids.many = makeSite(app, '絵 30 まい', (s) => { s.絵 = assets; s.ページ[0].中身 = BOX('e1', kids, { 見た目: { pc: { 並び: '横', 折り返し: '折り返す' } } }); }, files);
  return ids;
}

// ---------- 外へ出た頼みを数える相手(127.0.0.1 の中だけ) ----------
function trap() {
  let n = 0;
  const srv = net.createServer((sock) => { n++; sock.destroy(); });
  return new Promise((r) => srv.listen(0, '127.0.0.1', () => r({ port: srv.address().port, count: () => n, close: () => new Promise((x) => srv.close(x)) })));
}

// 入れかえ W25: この台本は、新しい画面の親(/v4/)で窓の守りを見る。古い画面の口(window.工房・工房窓)は、新しい画面の口(window.v4studio)につなぐ写しを、ページが開く前に置く
const SHIM = `
// N7: 窓(iframe.canvas-frame)の見え方(style の visibility)が変わるたびに記録する(窓が移った直後に見えなくなる事を見る)
window.__vis = [];
new MutationObserver((ms) => { for (const m of ms) { const t = m.target; if (t && t.classList && t.classList.contains('canvas-frame')) window.__vis.push([Math.round(performance.now()), t.style.visibility]); } }).observe(document, { subtree: true, attributes: true, attributeFilter: ['style'] });
// 入れかえ W25: 古い画面(window.工房・window.工房窓)は無くなったので、新しい画面の口(window.v4studio)につなぐ小さな写しを置く(台本の本体は変えない)
(() => {
  const S = () => window.v4studio;
  const EV = { site: '形', page: 'ページ', select: '選び', width: '幅' };
  Object.defineProperty(window, '工房', { configurable: true, get() {
    return {
      状態を読む: () => S().site.read(), 今のページ: () => S().page(), 選んでいる要素: () => S().selected(), 選ぶ: (id) => S().select(id),
      変わったら: (fn) => S().on((e) => { if (EV[e.type]) fn({ 種類: EV[e.type] }); }),
      今の幅: () => { const w = S().width(); return { 種類: w.kind, 幅: w.px, 縮め: w.zoom }; },
      命令を積む: (fn) => S().change(fn), 幅を変える: (k) => S().setWidth(k), 閉じる: () => S().closeGroup(),
    };
  } });
  Object.defineProperty(window, '工房窓', { configurable: true, get() { return window.__cv || (window.v4studio && window.v4studio.canvas); }, set(v) { window.__cv = v; } });
})();
`;
// ---------- ブラウザの 1 画面 ----------
async function openPage(cdp, url, { width = 1900, height = 1000 } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const contexts = [], logs = [], reqs = [], kids = [];
  const h = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Target.attachedToTarget') kids.push({ sessionId: p.sessionId, url: p.targetInfo.url, type: p.targetInfo.type });
    else if (m.method === 'Runtime.executionContextCreated') contexts.push({ id: p.context.id, frameId: p.context.auxData && p.context.auxData.frameId, origin: p.context.origin });
    else if (m.method === 'Log.entryAdded') logs.push(`${p.entry.source}/${p.entry.level}: ${(p.entry.text || '').slice(0, 200)}`);
    else if (m.method === 'Network.requestWillBeSent') reqs.push(p.request.url);
  };
  cdp.handlers.push(h);
  await S('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable'); await S('Log.enable');
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await S('Page.addScriptToEvaluateOnNewDocument', { source: SHIM });
  const t0 = Date.now();
  await S('Page.navigate', { url });
  const ev = async (expr, ctxId) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, ...(ctxId ? { contextId: ctxId } : {}) });
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const frameCtx = async () => {
    const t = (await S('Page.getFrameTree')).frameTree;
    const c = (t.childFrames || [])[0];
    if (!c) return null;
    const found = [...contexts].reverse().find((x) => x.frameId === c.frame.id);
    return found ? { id: found.id, url: c.frame.url, origin: c.frame.securityOrigin || found.origin } : null;
  };
  const fev = async (expr) => {
    const k = [...kids].reverse().find((x) => x.type === "iframe");
    if (k) {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, k.sessionId);
      if (r.exceptionDetails) throw new Error('窓の評価の失敗: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
      return r.result.value;
    }
    const c = await frameCtx(); if (!c) { console.log('DEBUG', JSON.stringify({ kids, contexts, tree: (await S('Page.getFrameTree')).frameTree.childFrames, targets: (await cdp.send('Target.getTargets')).targetInfos.map((t) => [t.type, t.url]) })); throw new Error('窓の中に入れません'); } return ev(expr, c.id);
  };
  const waitFor = async (expr, ms = 20000) => { const t = Date.now(); for (;;) { let v = null; try { v = await ev(expr); } catch { /* まだ */ } if (v) return Date.now() - t0; if (Date.now() - t > ms) throw new Error('待ちきれません: ' + expr.slice(0, 80)); await sleep(30); } };
  const shot = async (file, clip) => { const r = await S('Page.captureScreenshot', { format: 'png', ...(clip ? { clip: { ...clip, scale: 1 } } : {}) }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); return file; };
  return { S, ev, fev, frameCtx, waitFor, shot, logs, reqs, contexts, t0, close: async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } } };
}
const SHOWN = `!!(window.工房窓 && window.工房窓.状態().最後の知らせ)`;
const STATE = `JSON.stringify(window.工房窓.状態())`;
const click = async (pg, x, y) => { for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await pg.S('Input.dispatchMouseEvent', { type, x, y, button: 'left', clickCount: type === 'mouseMoved' ? 0 : 1 }); };

async function main() {
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), backupEveryMs: 0 });
  const base = `http://127.0.0.1:${app.port}`;
  const tr = await trap();
  let br = null;
  const copies = []; // 守りを外した写しのサーバー(終わりに止める)
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    const cdp = br.cdp;

    if (!SPEED_ONLY) {
      const ids = samples(app, tr.port);
      const siteJson = (id) => path.join(app.store.siteDir(id), 'site.json');
      const hashOf = (id) => crypto.createHash('sha256').update(fs.readFileSync(siteJson(id))).digest('hex');

      // ===== U10-1 と U10-2(sandbox)・見本 3 つ =====
      const u1 = [];
      for (const k of ['A', 'B', 'C']) {
        const pg = await openPage(cdp, `${base}/v4/?site=${ids[k]}`);
        await pg.waitFor(SHOWN);
        const site = JSON.parse(fs.readFileSync(siteJson(ids[k]), 'utf8'));
        const exp = renderPage(site, 'p1', { mode: 'export' }).html;
        const body = exp.slice(exp.indexOf('<body>') + 6, exp.indexOf('</body>'));
        const expText = body.replace(/<[^>]*>/g, '').replace(/&amp;|&lt;|&gt;|&quot;|&#39;/g, '').replace(/\s+/g, '');
        const expTags = [...body.matchAll(/<([a-z0-9]+)[\s>]/g)].map((m) => m[1]).join(',');
        const got = JSON.parse(await pg.fev(`JSON.stringify({text: document.getElementById('root').textContent.replace(/\\s+/g,''), tags: [...document.getElementById('root').querySelectorAll('*')].map(e=>e.localName).join(','), layerOutsideRoot: !document.getElementById('root').contains(document.getElementById('edit-layer')), bodyKids: [...document.body.children].map(e=>e.id||e.localName).join(',')})`));
        const st = JSON.parse(await pg.ev(STATE));
        u1.push({ 見本: k, 文字の並びの差: got.text === expText.replace(/&amp;|&lt;|&gt;|&quot;|&#39;/g, '') ? 0 : 1, 木の差: got.tags === expTags ? 0 : 1, 消した数: st.最後の知らせ.消した数, 編集の層は本文の外: got.layerOutsideRoot, 本体の子: got.bodyKids });
        if (k === 'A') {
          const fr = await pg.frameCtx();
          const attr = await pg.ev(`document.querySelector('iframe.canvas-frame').getAttribute('sandbox')`);
          const csp = await pg.ev(`fetch('/canvas.html').then(r=>r.headers.get('content-security-policy'))`);
          const parentCsp = await pg.ev(`fetch('/').then(r=>r.headers.get('content-security-policy'))`);
          // 窓の出どころは null・window.open も top.location も止まる
          const probe = JSON.parse(await pg.fev(`(()=>{const r={origin:location.origin}; try{ r.open=String(window.open('about:blank'))}catch(e){r.open='error:'+e.name} try{ top.location.href='about:blank'; r.top='moved?'}catch(e){r.top='error:'+e.name} return JSON.stringify(r)})()`));
          // 窓の中のリンクを押す: 窓の道が変わらない(窓が自分で移ろうとした数 0)。注: 本物のマウスで押すと、ブラウザが先回りの接続を張ることがあるので、JS の click と分けて数える
          const iframeUrl = async () => (await cdp.send('Target.getTargets')).targetInfos.filter((t) => t.type === 'iframe').map((t) => t.url);
          const urlBefore = await iframeUrl();
          const before0 = tr.count();
          await pg.fev(`document.querySelector('a.btn').click()`);
          await sleep(700);
          const jsClick = tr.count() - before0;
          const rect = JSON.parse(await pg.fev(`(()=>{const r=document.querySelector('a.btn').getBoundingClientRect();return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2})})()`));
          const fr0 = JSON.parse(await pg.ev(`(()=>{const r=document.querySelector('iframe.canvas-frame').getBoundingClientRect();return JSON.stringify({x:r.left,y:r.top})})()`));
          const before1 = tr.count();
          await click(pg, fr0.x + rect.x, fr0.y + rect.y);
          await sleep(900);
          const mouseClick = tr.count() - before1;
          const urlAfter = await iframeUrl();
          const linkAttrs = JSON.parse(await pg.fev(`JSON.stringify({hasHref: document.querySelector('a.btn').hasAttribute('href'), dataHref: document.querySelector('a.btn').getAttribute('data-href'), anyHref: document.querySelectorAll('a[href]').length, cursor: getComputedStyle(document.querySelector('a.btn')).cursor})`));
          const origin = await pg.ev(`window.工房窓.状態().窓の出どころ`);
          const selNow = await pg.ev(`window.工房.選んでいる要素()`);
          ok('U10-2 窓の sandbox・移らない', attr === 'allow-scripts' && JSON.stringify(urlBefore) === JSON.stringify(urlAfter) && urlAfter[urlAfter.length - 1].split('#')[0].endsWith('/canvas.html') && jsClick === 0 && mouseClick === 0 && !linkAttrs.hasHref && linkAttrs.anyHref === 0 && /^https:/.test(linkAttrs.dataHref || '') && origin === 'null' && !/unsafe-inline|frame-src/.test(parentCsp), {
            sandbox属性: attr, 親が見た窓の出どころ: origin, 窓の道_押す前と後: [urlBefore, urlAfter], JSのclickで外の相手に届いた接続: jsClick, マウスで押して外の相手に届いた接続: mouseClick, 窓の中のリンク: linkAttrs, 窓のopen: probe.open, 窓のtop: probe.top, 親の札: parentCsp, 窓の札: csp, 押して選んだ物: selNow,
          });
        }
        await pg.close();
      }
      ok('U10-1 見本 3 つ: 描き方・本文の並び', u1.every((x) => x.文字の並びの差 === 0 && x.木の差 === 0 && x.消した数 === 0 && x.編集の層は本文の外), { 見本: u1 });

      // ===== U10-3 選ぶ・枠・出てくる物・描き直し・幅 =====
      {
        const pg = await openPage(cdp, `${base}/v4/?site=${ids.A}`);
        await pg.waitFor(SHOWN);
        const visible = JSON.parse(await pg.fev(`JSON.stringify([...document.querySelectorAll('[data-in]')].map(e=>({tag:e.localName, opacity:getComputedStyle(e).opacity})))`));
        const rootBefore = await pg.fev(`document.getElementById('root').getElementsByTagName('*').length`);
        const pickAt = async (clsSel) => {
          const r = JSON.parse(await pg.fev(`(()=>{const r=document.querySelector(${JSON.stringify(clsSel)}).getBoundingClientRect();return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2,l:r.left,t:r.top,w:r.width,h:r.height})})()`));
          const f = JSON.parse(await pg.ev(`(()=>{const r=document.querySelector('iframe.canvas-frame').getBoundingClientRect();return JSON.stringify({x:r.left,y:r.top})})()`));
          // T2(ミスの記録): 窓が縮んでいる時も押す所が合うように、縮めを掛ける。押す前に、窓の大きさが落ち着くのを少し待つ
          await sleep(300);
          const k = Number(await pg.ev(`window.工房.今の幅().縮め`)) || 1;
          const f2 = JSON.parse(await pg.ev(`(()=>{const r=document.querySelector('iframe.canvas-frame').getBoundingClientRect();return JSON.stringify({x:r.left,y:r.top})})()`));
          await click(pg, f2.x + r.x * k, f2.y + r.y * k); await sleep(250); return { ...r, 縮め: k, 押す前の窓: f };
        };
        const r3 = await pickAt('.e3');
        const sel3 = await pg.ev(`window.工房.選んでいる要素()`);
        const frameBox = JSON.parse(await pg.fev(`(()=>{const s=document.querySelector('.sel');const b=s.getBoundingClientRect();return JSON.stringify({hidden:s.hidden,l:b.left,t:b.top,w:b.width,h:b.height,inRoot:document.getElementById('root').contains(s),count:document.querySelectorAll('.sel').length})})()`));
        const rootAfter = await pg.fev(`document.getElementById('root').getElementsByTagName('*').length`);
        const dir = path.join(SHOT, '窓_1280.png');
        await pg.shot(dir);
        // 親から選ぶと窓の枠が動く
        await pg.ev(`window.工房.選ぶ('e6')`); await sleep(250);
        const sel6 = JSON.parse(await pg.fev(`(()=>{const s=document.querySelector('.sel');const t=document.querySelector('.e6').getBoundingClientRect();const b=s.getBoundingClientRect();return JSON.stringify({hidden:s.hidden,dl:Math.abs(b.left-(t.left-2)),dt:Math.abs(b.top-(t.top-2))})})()`));
        // 何もない所を押すと選びが外れる
        await pg.ev(`window.工房.選ぶ('e3')`); await sleep(100);
        // 形が変わると描き直す
        const rev0 = JSON.parse(await pg.ev(STATE)).描いた数;
        await pg.ev(`window.工房.命令を積む((d)=>{d.ページ[0].中身.子[1].中身.字='書きかえました'})`); await sleep(400);
        const txt = await pg.fev(`document.querySelector('.e3').textContent`);
        const rev1 = JSON.parse(await pg.ev(STATE)).描いた数;
        const keptSel = JSON.parse(await pg.fev(`JSON.stringify({hidden:document.querySelector('.sel').hidden})`));
        // 幅
        const widths = {};
        for (const [kind, w] of [['tablet', 768], ['phone', 390], ['pc', 1280]]) {
          await pg.ev(`window.工房.幅を変える('${kind}')`); await sleep(500);
          widths[kind] = JSON.parse(await pg.ev(`(()=>{const f=document.querySelector('iframe.canvas-frame');return JSON.stringify({iframe:f.getBoundingClientRect().width,box:document.querySelector('.canvas-box').getBoundingClientRect().width})})()`));
          widths[kind].窓の中の幅 = await pg.fev('innerWidth');
          // (前は 窓_390.png・窓_768.png に 1900 幅の絵を書いていた。名前と中身が合わないので、書かない。新しい絵は下の 窓_スマホの幅.png ほか)
        }
        ok('U10-3 押すと選べる・枠は編集の層・出てくる物は見える・描き直す・幅', sel3 === 'e3' && !frameBox.hidden && !frameBox.inRoot && frameBox.count === 1 && rootBefore === rootAfter && visible.every((v) => v.opacity === '1') && !sel6.hidden && sel6.dl <= 1 && sel6.dt <= 1 && txt === '書きかえました' && rev1 > rev0 && !keptSel.hidden
          && widths.tablet.窓の中の幅 === 768 && widths.phone.窓の中の幅 === 390 && widths.pc.窓の中の幅 === 1280, {
          押して選ばれた: sel3, 枠の数: frameBox.count, 枠は本文の外: !frameBox.inRoot, 本文の中に足した物: rootAfter - rootBefore, 出てくる物の濃さ: visible, 親から選んだ枠のずれ: [sel6.dl, sel6.dt], 書きかえ後の字: txt, 描いた数: [rev0, rev1], 幅: widths, 押した所: r3,
        });
        await pg.close();
      }

      // ===== 窓が狭い時(縮めて見せる)で押しても合う =====
      {
        const pg = await openPage(cdp, `${base}/v4/?site=${ids.A}`, { width: 1100, height: 900 });
        await pg.waitFor(SHOWN);
        await sleep(300);
        const z = JSON.parse(await pg.ev(`(()=>{const z=window.工房.今の幅();const f=document.querySelector('iframe.canvas-frame');const b=document.querySelector('.canvas-box');const st=document.getElementById('v4-stage');return JSON.stringify({縮め:z.縮め,box:b.getBoundingClientRect().width,stageContent:st.clientWidth,scroll:st.scrollWidth-st.clientWidth,transform:f.style.transform,boxL:b.getBoundingClientRect().left,boxR:b.getBoundingClientRect().right,stL:st.getBoundingClientRect().left,stR:st.getBoundingClientRect().right})})()`));
        const r = JSON.parse(await pg.fev(`(()=>{const r=document.querySelector('.e3').getBoundingClientRect();return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2})})()`));
        const f = JSON.parse(await pg.ev(`(()=>{const r=document.querySelector('iframe.canvas-frame').getBoundingClientRect();return JSON.stringify({x:r.left,y:r.top,w:r.width})})()`));
        await click(pg, f.x + r.x * z.縮め, f.y + r.y * z.縮め); await sleep(250);
        const sel = await pg.ev(`window.工房.選んでいる要素()`);
        await pg.shot(path.join(SHOT, '窓_縮め.png'));
        // 作業スペース(白い画面の周りの空き)が出来てから、真ん中は横にスクロールできる。見るのは「白い画面が、見えている所に全部入っている」事
        ok('U10-3 狭い画面で縮めても、押した物が合う', z.縮め < 1 && sel === 'e3' && z.box <= z.stageContent + 1 && z.boxL >= z.stL - 1 && z.boxR <= z.stR + 1, { ...z, 押して選ばれた: sel });
        await pg.close();
      }

      // (区切り 3 の指摘 1「左右の欄をしまう・縮め文」は、古い画面の物だった。新しい画面の欄と縮めは tests/v4-shell-browser.mjs が見る)
      // 見る幅(PC・タブレット・スマホ)の絵(窓の部分だけ。名前と幅が合う)
      {
        const pg = await openPage(cdp, `${base}/v4/?site=${ids.A}`, { width: 1900, height: 900 });
        await pg.waitFor(SHOWN);
        const clipOf = async () => JSON.parse(await pg.ev(`(()=>{const r=document.querySelector('.canvas-box').getBoundingClientRect();return JSON.stringify({x:r.left,y:r.top,width:r.width,height:Math.min(r.height,600)})})()`));
        for (const [kind, name] of [['phone', 'スマホ'], ['tablet', 'タブレット']]) {
          await pg.ev(`window.工房.幅を変える('${kind}')`); await sleep(500);
          await pg.shot(path.join(SHOT, `窓_${name}の幅.png`), await clipOf());
        }
        await pg.close();
      }

      // (指摘 1「窓が別のページへ入れかわったあと、親は手紙を送らない」は、新しい画面の親が、移った窓をすぐ入れ直す形になった(安全点検 A#2)。
      //  移った先に届く手紙 0・入れ直し・3 回で止める は、tests/v4-canvas-browser.mjs の W3-5 と「W3 安全」が見る)

      // ===== U10-5・U10-7・U10-8(窓の中の様子) =====
      {
        const pg = await openPage(cdp, `${base}/v4/?site=${ids.B}`);
        await pg.waitFor(SHOWN);
        const imgs = JSON.parse(await pg.fev(`JSON.stringify([...document.querySelectorAll('img')].map(i=>({src:i.src.slice(0,5), w:i.naturalWidth, h:i.naturalHeight, alt:i.alt})))`));
        const direct = await pg.fev(`new Promise(ok=>{const i=new Image();i.onload=()=>ok('出た');i.onerror=()=>ok('出ない');i.src='/site-img/${ids.B}/a1.png';setTimeout(()=>ok('時間切れ'),2500)})`);
        const before = hashOf(ids.B);
        const saveTry = await pg.fev(`fetch('/api/sites/${ids.B}/save',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({元の番号:1,サイト:{}})}).then(r=>'届いた '+r.status).catch(e=>'届かない '+e.name)`);
        const readTry = await pg.fev(`fetch('/api/sites/${ids.B}').then(r=>'届いた '+r.status).catch(e=>'届かない '+e.name)`);
        await sleep(300);
        const st = JSON.parse(await pg.ev(STATE));
        await pg.shot(path.join(SHOT, '窓_絵.png'));
        const csp = pg.logs.filter((l) => /Content Security Policy|Refused/i.test(l));
        ok('U10-7 絵は blob: で出る・直接読みは出ない', imgs.length === 3 && imgs.every((i) => i.src === 'blob:' && i.w > 0 && i.h > 0) && direct === '出ない', { 窓の絵: imgs, 直接読み: direct, 絵の失敗: st.絵の失敗 });
        ok('U10-5 窓の中から保存の口へ POST しても書かれない', before === hashOf(ids.B) && /届かない/.test(saveTry) && /届かない/.test(readTry), { 保存の口へ: saveTry, 読みに行く: readTry, site_jsonの差: before === hashOf(ids.B) ? 0 : 1, 札の違反の記録数: csp.length });
        await pg.close();
      }
      {
        // 悪い手紙を窓へ送る(親の画面から。親の手紙は窓が受け、無害化が働く)。親へ偽の手紙を送る
        const pg = await openPage(cdp, `${base}/v4/?site=${ids.C}`);
        await pg.waitFor(SHOWN);
        const evil = `<div class="site"><div class="e2 box" onclick="alert(1)" style="color:red"><script>window.hacked=1</script><meta http-equiv="refresh" content="0;url=https://127.0.0.1:${tr.port}/x"><base href="https://127.0.0.1:${tr.port}/"><form action="https://127.0.0.1:${tr.port}/f"><input name=x></form><iframe src="https://127.0.0.1:${tr.port}/i"></iframe><object data="https://127.0.0.1:${tr.port}/o"></object><link rel=stylesheet href="https://127.0.0.1:${tr.port}/c.css"><style>*{display:none}</style><img src="https://127.0.0.1:${tr.port}/img.png" onerror="window.hacked=2"><a href="javascript:window.hacked=3">js</a><a href="data:text/html,x">d</a><a href="//127.0.0.1:${tr.port}/p">proto</a><a href="https://127.0.0.1:${tr.port}/ok" target="_blank" rel="noopener noreferrer">外</a><a href="#e2">箱</a><a href="menu.html">頁</a><a href="mailto:a@example.com">メール</a><svg><a href="javascript:window.hacked=4"><text>svg字</text></a><image href="https://127.0.0.1:${tr.port}/svg.png"></image></svg><math><mi>m</mi><a href="https://127.0.0.1:${tr.port}/math">math字</a></math><a name="nm1" href="#e2">名前つき</a><img id="root" alt="かたり"><p class="e9">残る字</p></div></div>`;
        const evilCss = `body{margin:0}.e2{background:\\75rl(https://127.0.0.1:${tr.port}/css.png)}`; // CSS の逃がし字で url( を書く
        const before = tr.count();
        // N7: 窓へ window.postMessage('*') で直接送る道は無くなった(窓は window の message を聞かない)。悪い HTML は、親が持つ管(今の管)で送る=本物の送り口
        await pg.ev(`(()=>{const f=document.querySelector('iframe.canvas-frame'); f.contentWindow.postMessage({kind:'page',rev:776,html:'<div class="site"><div class="e2 box"><p>直接送った字</p></div></div>',css:'',assets:{}},'*')})()`);
        await sleep(500);
        const directSeen = JSON.parse(await pg.fev(`JSON.stringify({text: document.getElementById('root').textContent.includes('直接送った字')})`));
        const st776 = JSON.parse(await pg.ev(STATE));
        ok('N7 窓へ window.postMessage で直接送った page は届かない(窓の中に字が出ない・知らせの rev が 776 にならない)', directSeen.text === false && !(st776.最後の知らせ && st776.最後の知らせ.rev === 776), { 直接送った字が出た: directSeen.text, 最後の知らせ: st776.最後の知らせ });
        await pg.ev(`window.工房窓.今の管().postMessage({kind:'page',rev:777,html:${JSON.stringify(evil)},css:${JSON.stringify(evilCss)},assets:{}})`);
        await pg.waitFor(`window.工房窓.状態().最後の知らせ && window.工房窓.状態().最後の知らせ.rev === 777`);
        const info = JSON.parse(await pg.fev(`JSON.stringify({hacked: window.hacked||0, bad: document.getElementById('root').querySelectorAll('script,meta,base,form,input,iframe,object,link,style,[onclick],[onerror],[style]').length, hrefs:[...document.querySelectorAll('a')].map(a=>a.getAttribute('href')), dataHrefs:[...document.querySelectorAll('a')].map(a=>a.getAttribute('data-href')), foreign: document.getElementById('root').querySelectorAll('svg,math,svg *,math *').length, names: document.getElementById('root').querySelectorAll('[name]').length, rootTag: document.getElementById('root').localName, rootCount: document.querySelectorAll('#root').length, cssRules: document.adoptedStyleSheets[0].cssRules.length, e2bg: getComputedStyle(document.querySelector('.e2')||document.body).backgroundImage, text: document.getElementById('root').textContent, 目: document.querySelectorAll('img').length, imgSrc:[...document.querySelectorAll('img')].map(i=>i.getAttribute('src'))})`));
        await sleep(700);
        const st = JSON.parse(await pg.ev(STATE));
        // 親へ偽の手紙(親自身から・窓以外の送り主)
        const sel0 = await pg.ev(`window.工房.選んでいる要素()`);
        const dropped0 = st.捨てた手紙;
        await pg.ev(`window.postMessage({kind:'pick',cls:'e2'},'*')`); await sleep(200);
        const st2 = JSON.parse(await pg.ev(STATE));
        const sel1 = await pg.ev(`window.工房.選んでいる要素()`);
        
        ok('U10-8 無害化: 悪い HTML を入れても、消す物が消え、外へ頼みが出ない', info.hacked === 0 && info.bad === 0 && tr.count() === before && st.最後の知らせ.消した数 >= 10
          && info.hrefs.every((h) => h === null) && info.dataHrefs.every((h) => h === null || /^(https:\/\/127\.0\.0\.1:\d+\/ok|#e2|menu\.html|mailto:a@example\.com)$/.test(h)) && info.dataHrefs.filter((h) => h !== null).length === 5
          && info.foreign === 0 && info.names === 0 && info.rootTag === 'div' && info.cssRules === 0 && info.e2bg === 'none' && info.text.includes('残る字') && info.imgSrc.every((s) => s === null), {
          窓のdata_href: info.dataHrefs, svgとmathの数: info.foreign, nameの数: info.names, rootの名前: info.rootTag, ページのCSSの規則数: info.cssRules, 逃がし字のCSSの背景: info.e2bg,
          消した数: st.最後の知らせ.消した数, 残ったリンク: info.hrefs, 外の相手に届いた頼み: tr.count() - before, 動いた字: info.hacked, 危ない要素の数: info.bad, 残った字: info.text, 絵のsrc: info.imgSrc,
        });
        ok('U10-8 親: 窓以外から来た偽の手紙は捨てて、選びを変えない', sel0 === sel1 && st2.捨てた手紙 === dropped0 + 1, { 捨てた手紙の数: [dropped0, st2.捨てた手紙], 選び: [sel0, sel1] });
        await pg.close();
      }

      // ===== U10-4 別の出どころの親から、窓(canvas.html)を入れても出ない / U10-6 窓の中の移りの形(8 つ) =====
      // 本体の窓(作る画面の真ん中の iframe)で見る。「戻したら落ちる」: 守りを外した写し(出どころの札だけ・親の札だけ)で、同じ台本が × になるのを見る
      {
        const T_URL = `http://127.0.0.1:${tr.port}/nav`;
        const iframeTargets = async () => (await cdp.send('Target.getTargets')).targetInfos.filter((t) => t.type === 'iframe').map((t) => t.url);
        // 窓のJSが動いたか(窓の中に編集の枠 .sel があるか)を、窓の画面へ入って見る。エラーの画面なら入れても無い
        const probeFrames = async () => {
          const out = [];
          for (const t of (await cdp.send('Target.getTargets')).targetInfos.filter((x) => x.type === 'iframe')) {
            let ran = false;
            try {
              const lim = (p) => Promise.race([p, new Promise((_, ng) => setTimeout(() => ng(new Error('時間切れ')), 4000))]);
              const { sessionId } = await lim(cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: true }));
              const r = await lim(cdp.send('Runtime.evaluate', { expression: `!!document.querySelector('.sel') && !!document.getElementById('root')`, returnByValue: true }, sessionId));
              ran = r.result && r.result.value === true;
              try { await cdp.send('Target.detachFromTarget', { sessionId }); } catch { /* もう無い */ }
            } catch { /* 入れない(エラーの画面など) */ }
            out.push({ url: t.url, ran });
          }
          return out;
        };
        const parentPage = (src) => new Promise((r) => {
          const html = `<!doctype html><meta charset="utf-8"><title>よその親</title><iframe id="f" src="${src}" width="800" height="500"></iframe><script>window.msgs=[];addEventListener('message',function(e){msgs.push(e.data&&e.data.kind)})</script>`;
          const srv = http.createServer((q, res) => { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); res.end(html); });
          srv.listen(0, '127.0.0.1', () => r({ port: srv.address().port, close: () => new Promise((x) => { srv.close(x); srv.closeAllConnections(); }) }));
        });
        const foreignParents = async (label, appPort) => {
          const rows = [];
          for (const [親, 窓の宛先] of [['localhost', `http://127.0.0.1:${appPort}/canvas.html`], ['127.0.0.1', `http://127.0.0.1:${appPort}/canvas.html`], ['127.0.0.1', `http://localhost:${appPort}/canvas.html`]]) {
            const ps = await parentPage(窓の宛先);
            const pg = await openPage(cdp, `http://${親}:${ps.port}/`);
            await sleep(1800);
            const msgs = JSON.parse(await pg.ev(`JSON.stringify(window.msgs)`));
            const fr = await probeFrames();
            rows.push({ 親の出どころ: `http://${親}:${ps.port}`, 窓の宛先, 窓の画面: fr.map((f) => f.url.slice(0, 40)), 窓のJSが動いた: fr.some((f) => f.ran), 親に届いた手紙: msgs.length });
            await pg.close(); await ps.close();
          }
          return rows;
        };
        const makeCopy = async (name, edits) => {
          const dir = path.join(TMP, name); fs.mkdirSync(dir, { recursive: true });
          fs.copyFileSync(path.join(ROOT, 'server.mjs'), path.join(dir, 'server.mjs'));
          fs.cpSync(path.join(ROOT, 'lib'), path.join(dir, 'lib'), { recursive: true });
          fs.cpSync(path.join(ROOT, 'public'), path.join(dir, 'public'), { recursive: true });
          for (const [f, from, to] of edits) { const fp = path.join(dir, f); const t = fs.readFileSync(fp, 'utf8'); if (!t.includes(from)) throw new Error('写しに直す所が無い: ' + from); fs.writeFileSync(fp, t.split(from).join(to)); }
          const m = await import(pathToFileURL(path.join(dir, 'server.mjs')).href);
          const a = await m.start({ port: 0, outDir: path.join(dir, 'out'), backupEveryMs: 0 });
          copies.push(a);
          return a;
        };
        // 窓の中の移りの 8 つの形。窓の JS(本物の窓の中)から動かし、外の相手(127.0.0.1 の罠)へ届いた接続と、窓の道の変わりを見る
        const FORMS = [
          ['リンクの click(JS で足した a)', `(()=>{const a=document.createElement('a');a.href=${JSON.stringify(T_URL)};document.body.appendChild(a);a.click();return 'ok'})()`],
          ['リンクの click(HTML の中の a を本物のマウスで)', 'html-click'],
          ['location.href', `(()=>{try{location.href=${JSON.stringify(T_URL)};return 'ok'}catch(e){return e.name}})()`],
          ['meta refresh(JS で足す)', `(()=>{const m=document.createElement('meta');m.httpEquiv='refresh';m.content='0;url=${T_URL}';document.head.appendChild(m);return 'ok'})()`],
          ['meta refresh(HTML の中)', 'html-meta'],
          ['form の送信(JS)', `(()=>{const f=document.createElement('form');f.action=${JSON.stringify(T_URL)};f.method='get';document.body.appendChild(f);try{f.submit();return 'ok'}catch(e){return e.name}})()`],
          ['target=_blank のリンク', `(()=>{const a=document.createElement('a');a.href=${JSON.stringify(T_URL)};a.target='_blank';document.body.appendChild(a);a.click();return 'ok'})()`],
          ['window.open', `(()=>{try{return String(window.open(${JSON.stringify(T_URL)}))}catch(e){return e.name}})()`],
        ];
        const runForms = async (appRef, siteId, only = null) => {
          const rows = [];
          for (const [名前, how] of FORMS.filter(([n]) => !only || only.includes(n))) {
            const pg = await openPage(cdp, `http://127.0.0.1:${appRef.port}/?site=${siteId}`);
            await pg.waitFor(SHOWN);
            await pg.ev('window.__vis = []');
            const before = tr.count(); const urls0 = await iframeTargets();
            let note = '';
            if (how === 'html-click' || how === 'html-meta') {
              const html = how === 'html-click'
                ? `<div class="site"><div class="e2 box"><a class="lk" href="${T_URL}" style="display:block;padding:20px">外へ</a></div></div>`
                : `<div class="site"><div class="e2 box"><meta http-equiv="refresh" content="0;url=${T_URL}"><p>字</p></div></div>`;
              await pg.ev(`window.工房窓.今の管().postMessage({kind:'page',rev:901,html:${JSON.stringify(html)},css:'',assets:{}})`); // N7: 親の管で送る
              await pg.waitFor(`window.工房窓.状態().最後の知らせ && window.工房窓.状態().最後の知らせ.rev === 901`);
              if (how === 'html-click') {
                const rc = JSON.parse(await pg.fev(`(()=>{const r=document.querySelector('.lk').getBoundingClientRect();return JSON.stringify({x:r.left+r.width/2,y:r.top+r.height/2})})()`));
                const f0 = JSON.parse(await pg.ev(`(()=>{const r=document.querySelector('iframe.canvas-frame').getBoundingClientRect();return JSON.stringify({x:r.left,y:r.top})})()`));
                await pg.fev(`document.querySelector('.lk').click()`);
                await click(pg, f0.x + rc.x, f0.y + rc.y);
              } else {
                note = await pg.fev(`(()=>{document.head.insertAdjacentHTML('beforeend','<meta http-equiv="refresh" content="0;url=${T_URL}">');return 'ok'})()`);
              }
            } else {
              note = await pg.fev(how);
            }
            await sleep(1100);
            const urls1 = await iframeTargets();
            const vis = JSON.parse(await pg.ev('JSON.stringify(window.__vis)'));
            const st1 = JSON.parse(await pg.ev(STATE));
            rows.push({ 形: 名前, 外の相手に届いた接続: tr.count() - before, 窓の道: urls1.map((u) => u.slice(0, 60)), 窓の道が変わった: JSON.stringify(urls0) !== JSON.stringify(urls1), 窓の返事: note, 見えなくなった回数: vis.filter((v) => v[1] === 'hidden').length, 窓の移り: st1.窓の移り, 準備できた: st1.準備できた });
            await pg.close();
          }
          return rows;
        };

        // ---- U10-4(本物) ----
        const f4 = await foreignParents('本物', app.port);
        ok('U10-4 別の出どころの親(localhost・127.0.0.1 の別の番号)から窓を入れても出ない', f4.length === 3 && f4.every((r) => !r.窓のJSが動いた && r.親に届いた手紙 === 0), { 親ごと: f4 });
        // ---- U10-6(本物) ----
        const f6 = await runForms(app, ids.A);
        const NAV3 = ['location.href', 'meta refresh(JS で足す)', 'meta refresh(HTML の中)'];
        const stopped = (r) => r.外の相手に届いた接続 === 0 && !r.窓の道が変わった && r.窓の道.length >= 1 && r.窓の道.every((u) => u.includes('/canvas.html'));
        ok('U10-6a 窓の中の移りの 5 つの形(click JS・click HTML+本物のマウス・form の送信・target=_blank・window.open)で、外の相手へ届いた接続 0・窓の道が変わらない', f6.length === 8 && f6.filter((r) => !NAV3.includes(r.形)).length === 5 && f6.filter((r) => !NAV3.includes(r.形)).every(stopped), { 形ごと: f6.filter((r) => !NAV3.includes(r.形)) });
        // 設計書 U10-6 の本命(親の札を既定のまま=frame-src を足さない)で止まるはずの 3 つの形。止まらなければ × のまま残す(試験はゆるめない。原因は本体の守りの側)
        // N7(設計書 6-4): 窓が自分で移ったら、親は、その移りの load の内に窓を見えなくし、入れ直して合う ready で戻る。移らない形(meta refresh を止められた形)は、接続 0・窓の道が変わらない。
        // 移った先に届く手紙 0 は、v4-canvas-browser.mjs の「移った先のページ」(自分から ready を送り続ける先)と「ready 直後に移る 20 回」で見る
        const nav3 = f6.filter((r) => NAV3.includes(r.形));
        const hideOk = (r) => (r.窓の道が変わった ? r.見えなくなった回数 >= 1 && r.窓の移り >= 1 : r.外の相手に届いた接続 === 0);
        ok('U10-6b 窓が自分で移る形(location.href・meta refresh の 2 つ)は、移ったら親が窓を見えなくして入れ直す(移らない形は接続 0・窓の道が変わらない)', nav3.length === 3 && nav3.every(hideOk) && nav3.some((r) => r.窓の道が変わった), { 形ごと: nav3.map((r) => ({ 形: r.形, 見えなくなった回数: r.見えなくなった回数, 窓の移り: r.窓の移り, 準備できた: r.準備できた, 窓の道が変わった: r.窓の道が変わった, 接続: r.外の相手に届いた接続 })) });
        ok('U10-6b 残り(分かっている弱い所) 窓が location.href で移る時の外への接続は 1 つまで(行き先の住所だけ。中身は管で止まっていて送れない)', nav3.length === 3 && nav3.every((r) => r.外の相手に届いた接続 <= 1), { 接続の数: nav3.map((r) => [r.形, r.外の相手に届いた接続]), 前提: '窓で工房の JS 以外が動く事。札と無害化が止めている(設計書 4-5 の 2・Q5 受け入れ)' });

        // ---- 戻したら落ちる: 守りを外した写し(出どころ 2 か所: frame-ancestors と X-Frame-Options / 親の札の default-src) ----
        const loose1 = await makeCopy('copy-framing', [['server.mjs', "frame-ancestors 'self'", 'frame-ancestors *'], ['server.mjs', "res.setHeader('X-Frame-Options', 'SAMEORIGIN');", "res.removeHeader('X-Frame-Options');"]]);
        const c4 = await foreignParents('写し', loose1.port);
        const cRan = c4.filter((r) => r.親の出どころ.startsWith('http://127.0.0.1') && r.窓の宛先.startsWith('http://127.0.0.1'));
        ok('U10-4(戻したら落ちる) 守り(frame-ancestors・X-Frame-Options)を外した写しでは、別の出どころの親にも窓の JS が動く(=本物の守りが効いている証)', cRan.length === 1 && cRan[0].窓のJSが動いた === true, { 親ごと: c4 });
        // 窓の JS が click を止める手(preventDefault)を外した写し: 本物では止まる click の形が、外へ届く
        const loose2 = await makeCopy('copy-click', [['public/canvas-agent.js', "document.addEventListener('click', function (e) {\n    e.preventDefault();\n    e.stopPropagation();", "document.addEventListener('click', function (e) {"]]);
        const ctl = samples(loose2, tr.port);
        const c6 = await runForms(loose2, ctl.A);
        const leaked = c6.filter((r) => !NAV3.includes(r.形) && (r.外の相手に届いた接続 > 0 || r.窓の道が変わった));
        ok('U10-6a(戻したら落ちる) 窓の JS の click を止める手を外した写しでは、click の形(JS・HTML)が外へ届く(=本物の手が止めている証)', leaked.some((r) => /click/.test(r.形)), { 外へ届いた形: leaked.map((r) => r.形), 形ごと: c6.filter((r) => !NAV3.includes(r.形)) });
        // 窓の JS が meta refresh を取り消す手(window.stop)を外した写し: 本物では止まる meta refresh の 2 つの形が、外へ届く
        const META2 = ['meta refresh(JS で足す)', 'meta refresh(HTML の中)'];
        const loose3 = await makeCopy('copy-refresh', [['public/canvas-agent.js', "removeChild(ms[i]);\n    window.stop();", 'removeChild(ms[i]);']]);
        const ctl3 = samples(loose3, tr.port);
        const c6b = await runForms(loose3, ctl3.A, META2);
        ok('U10-6b(戻したら落ちる) 窓の JS の meta refresh を取り消す手(window.stop)を外した写しでは、meta refresh の 2 つの形が外へ届く(=本物の手が止めている証)', c6b.length === 2 && c6b.every((r) => r.外の相手に届いた接続 > 0 || r.窓の道が変わった), { 形ごと: c6b });
      }
    }

    // ===== U10-9 大きい絵の速さ =====
    {
      const ids = bigSites(app);
      const out = {};
      for (const [k, label] of [['big', '10MB 近い絵 1 つ'], ['many', '絵 30 枚']]) {
        out[k] = { 見本: label, 回: [] };
        for (let i = 0; i < 3; i++) {
          const pg = await openPage(cdp, `${base}/v4/?site=${ids[k]}`, { width: 1900, height: 1000 });
          const total = await pg.waitFor(SHOWN, 60000);
          const st = JSON.parse(await pg.ev(STATE));
          const s = st.出るまで[0];
          out[k].回.push({ 開いてから窓に出るまで_ms: total, 手紙を送ってから出るまで_ms: s && s.ms, 絵の数: s && s.絵, 絵の失敗: st.最後の知らせ.絵の失敗 });
          if (i === 0 && k === 'big') await pg.shot(path.join(SHOT, '窓_大きい絵.png'));
          await pg.close();
        }
      }
      const bigSize = fs.statSync(path.join(app.store.siteDir(ids.big), '絵', 'a1.png')).size;
      R.速さ = { 大きい絵のバイト: bigSize, ...out };
      ok('U10-9 速さを測った(基準は未定)', out.big.回.every((r) => r.絵の数 === 1 && r.絵の失敗 === 0) && out.many.回.every((r) => r.絵の数 === 30 && r.絵の失敗 === 0), { 大きい絵のバイト: bigSize, 結果: out });
    }
  } finally {
    if (br) {
      await closeBrowser(br);
      // 自分が起こしたブラウザ(自分の profile の道を持つ物)だけ止める。ほかのブラウザには触れない
      const ps = "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe'\" | Where-Object { $_.CommandLine -like ('*' + $env:CANVASB_PROFILE + '*') } | ForEach-Object { try { Stop-Process -Id $_.ProcessId -Force -ErrorAction Stop } catch {} }";
      try { spawnSync('powershell', ['-NoProfile', '-Command', ps], { stdio: 'ignore', env: { ...process.env, CANVASB_PROFILE: path.basename(TMP) } }); } catch { /* もう無い */ }
    }
    await sleep(2500);
    for (const c of copies) { try { await c.stop(); } catch { /* もう止まった */ } }
    await tr.close();
    await app.stop();
    fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'canvas-browser-result.json'), JSON.stringify(R, null, 1));
    for (let i = 0; i < 4; i++) { try { safeCleanTmp(TMP, { workDir: ROOT }); break; } catch (e) { if (i === 3) console.log('掃除できませんでした(あとで消してください): ' + e.message); else await sleep(2500); } }
  }
  const bad = Object.entries(R.項目).filter(([, v]) => !v.pass).map(([k]) => k);
  console.log(bad.length ? `落ちた: ${bad.join(' / ')}` : '全部 ○');
  process.exit(bad.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
