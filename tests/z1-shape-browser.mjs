// 単位 Z1: 形(clip-path)と縦横の比を、本物の Chrome で見る(画面なし。設計書 書き戻し 2 の 6 章 Z1・10-5・10-6)
// 動かし方: node tests/z1-shape-browser.mjs
// A. 書き出し: 見本 1 つを描く部品(render.mjs)で書き出して file:// で開き、幅 390・768・1280 で測る。
//    形のある物: 縦横の比が PC の値のまま(差 1px 以内)・clip-path が表の値で効いている(角は当たらず、真ん中は当たる)・絵は「切る」で読めている。
//    〔対照〕形の無い 400×400 の箱は、幅 390 で縦横がずれる(測りが、ずれを見つけられる事)。
// B. 編集の窓: 同じ見本を工房(/v4/)で開き、窓の中でも同じ clip-path・比で出ている事(窓の係が CSS を捨てていない事)。
// 待ちは状態(CSS が当たる・絵が読める・窓に物が出るまで)。決まった時間だけには頼らない(ミスの記録 T1)。
// 外へは通信しない(file:// と 127.0.0.1 だけ)。サーバーは空き番号(port 0)。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 書き先は 出力/_tmp/(終わりに片づけ)だけ。Chrome が無ければ、飛ばして終わりの番号 3。落ちがあれば 1。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { newSite, checkSite } from '../public/shared/model.mjs';
import { renderSite, SHAPE_CLIP } from '../public/shared/render.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `z1sb-${process.pid}`);
const WIDTHS = [390, 768, 1280];

function png(w, h, pixel) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) { const [r, g, b] = pixel(x, y); const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; } }
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}
const PIC = png(320, 200, (x, y) => [(x * 255 / 320) % 256, (y * 255 / 200) % 256, 90]);

// 見本: 形のある物 5 つ(並びの箱・絵・横並びで背の高いとなりがある箱・自由に置いた箱・横長の矢印)と、形の無い箱 1 つ(対照)
const BOX = (id, 見た目, 子 = []) => ({ id, 種類: 'box', 中身: {}, 子, ...(見た目 ? { 見た目 } : {}) });
// [id, 形, PC の幅, PC の高さ, 種類]
const SHAPED = [
  ['e2', '丸', 400, 400, 'box'],
  ['e3', '丸', 400, 400, 'image'],
  ['e5', '六角形', 200, 200, 'box'],
  ['e8', '星', 300, 300, 'box'],
  ['e10', '矢印', 400, 200, 'box'],
  ['e11', '三角', 120, 120, 'box'],
  ['e12', 'ひし形', 120, 120, 'image'],
  ['e13', '五角形', 120, 120, 'box'],
];
function fill(s) {
  s.絵 = [{ id: 'a1', ファイル: 'a1.png', 種類: 'image/png', 横: 320, 縦: 200, バイト: PIC.length, 元の名前: 'a1.png', 隠す: false, 向き: 1 }];
  const look = (形, 幅, 高さ, more = {}) => ({ pc: { 形, 幅, 高さ, 背景: '#336699', ...more } });
  s.ページ[0].中身 = BOX('e1', { pc: { 並び: '縦', すき間: 8, 背景: '#FFFFFF' } }, [
    BOX('e2', look('丸', 400, 400)),
    { id: 'e3', 種類: 'image', 中身: { 絵: 'a1', 説明: '色の絵' }, 見た目: { pc: { 形: '丸', 幅: 400, 高さ: 400 } } },
    BOX('e4', { pc: { 並び: '横', すき間: 8 } }, [BOX('e5', look('六角形', 200, 200)), BOX('e6', { pc: { 幅: 100, 高さ: 500, 背景: '#999999' } })]),
    BOX('e7', { pc: { 高さ: 360 }, tablet: { 高さ: '中身に合わせる' } }, [BOX('e8', { pc: { 形: '星', 幅: 300, 高さ: 300, 背景: '#CC6600', 位置: '自由', 置く所: { 左: 20, 上: 20 } }, tablet: { 位置: '並ぶ' } })]),
    BOX('e9', { pc: { 幅: 400, 高さ: 400, 背景: '#888888' } }), // 対照: 形なし
    BOX('e10', look('矢印', 400, 200)),
    BOX('e11', look('三角', 120, 120)),
    { id: 'e12', 種類: 'image', 中身: { 絵: 'a1', 説明: '色の絵' }, 見た目: { pc: { 形: 'ひし形', 幅: 120, 高さ: 120 } } },
    BOX('e13', look('五角形', 120, 120)),
  ]);
  const r = checkSite(s);
  if (!r.ok) throw new Error('見本が形に合いません ' + JSON.stringify(r.errors.slice(0, 3)));
  return s;
}

// ページの中で動く測り(書き出しと窓の両方で使う)。hit=true の時は、角と真ん中の当たりも見る
const probe = (hit) => `(async function(){
  var LIST = ${JSON.stringify(SHAPED.map(([id, name, w, h, kind]) => ({ id, clip: SHAPE_CLIP.get(name), w, h, kind })))};
  var first = document.querySelector('.e2');
  if (!first || getComputedStyle(first).clipPath === 'none') return null; // CSS がまだ
  var imgs = [].slice.call(document.querySelectorAll('img'));
  if (${hit ? 'true' : 'false'} && imgs.some(function(i){ return !(i.complete && i.naturalWidth > 0); })) return null; // 絵がまだ
  var ref = document.createElement('div'); document.body.appendChild(ref);
  var out = { W: innerWidth, items: {} };
  LIST.forEach(function(it){
    var el = document.querySelector('.' + it.id);
    if (!el) { out.items[it.id] = null; return; }
    ref.style.clipPath = it.clip;
    var cs = getComputedStyle(el), o = { clip: cs.clipPath, want: getComputedStyle(ref).clipPath, ratio: cs.aspectRatio, fit: cs.objectFit };
    if (${hit ? 'true' : 'false'}) {
      el.scrollIntoView({ block: 'start' });
      var r = el.getBoundingClientRect();
      o.w = r.width; o.h = r.height;
      o.corner = document.elementFromPoint(r.left + 2, r.top + 2) === el;
      o.center = document.elementFromPoint(r.left + r.width / 2, r.top + r.height * (it.id === 'e11' ? 0.7 : 0.5)) === el;
      if (it.kind === 'image') o.loaded = el.complete && el.naturalWidth > 0;
    } else { var q = el.getBoundingClientRect(); o.w = q.width; o.h = q.height; }
    out.items[it.id] = o;
  });
  ref.remove();
  var p = document.querySelector('.e9').getBoundingClientRect();
  out.plain = { w: p.width, h: p.height, clip: getComputedStyle(document.querySelector('.e9')).clipPath };
  var site = document.querySelector('.site');
  out.over = document.documentElement.scrollWidth > innerWidth + 1 || (site ? site.scrollWidth > site.clientWidth + 1 : false);
  return out;
})()`;

// ---------- ブラウザの 1 画面(窓の中へ入る口つき。tests/v4-canvas-browser.mjs と同じやり方) ----------
async function openPage(cdp, url, { width = 1280, height = 900 } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const contexts = [], kids = [];
  const h = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Target.attachedToTarget') kids.push({ sessionId: p.sessionId, type: p.targetInfo.type });
    else if (m.method === 'Runtime.executionContextCreated') contexts.push({ id: p.context.id, frameId: p.context.auxData && p.context.auxData.frameId });
  };
  cdp.handlers.push(h);
  await S('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  await S('Page.enable'); await S('Runtime.enable');
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  for (let i = 0; i < 40; i++) { // 画面の大きさが効くまで待つ(状態で待つ)
    const r = await S('Runtime.evaluate', { expression: `innerWidth===${width}`, returnByValue: true }).catch(() => null);
    if (r && r.result && r.result.value === true) break;
    await sleep(50);
  }
  await S('Page.navigate', { url });
  const evIn = async (expr, session, ctxId) => {
    const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, ...(ctxId ? { contextId: ctxId } : {}) }, session);
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text));
    return r.result.value;
  };
  const ev = (expr) => evIn(expr, sessionId);
  // 窓(iframe)の中で評価する
  const fev = async (expr) => {
    const k = [...kids].reverse().find((x) => x.type === 'iframe');
    if (k) return evIn(expr, k.sessionId);
    const c = ((await S('Page.getFrameTree')).frameTree.childFrames || [])[0];
    const found = c && [...contexts].reverse().find((x) => x.frameId === c.frame.id);
    if (!found) throw new Error('窓の中に入れません');
    return evIn(expr, sessionId, found.id);
  };
  // 状態を待つ(値が返るまで。決まった時間だけ待たない)
  const waitFor = async (expr, { ms = 20000, inFrame = false } = {}) => {
    const t = Date.now();
    for (;;) {
      let v = null;
      try { v = inFrame ? await fev(expr) : await ev(expr); } catch { /* まだ */ }
      if (v) return v;
      if (Date.now() - t > ms) return null;
      await sleep(60);
    }
  };
  return { ev, fev, waitFor, close: async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } } };
}

async function main() {
  const avail = BROWSERS.filter((b) => fs.existsSync(b.exe));
  if (!avail.length) { console.log('Chrome も Edge も見つかりません。本物のブラウザの確かめは飛ばしました'); process.exit(3); }
  fs.mkdirSync(TMP, { recursive: true });
  const results = [];
  const rec = (name, pass, detail) => results.push({ name, pass: !!pass, detail });
  const brs = [];
  let app = null;
  try {
    // ---- A. 書き出し ----
    const dir = path.join(TMP, 'site');
    fs.mkdirSync(path.join(dir, 'img'), { recursive: true });
    const site = fill(newSite('形の見本', { id: 's7k2m9q4x1ab', now: '2026-12-16T22:00:00+09:00' }));
    const out = renderSite(site);
    for (const [name, text] of Object.entries(out.files)) fs.writeFileSync(path.join(dir, name), text);
    fs.writeFileSync(path.join(dir, 'img', 'a1.png'), PIC);
    rec('書き出しの HTML に style= と <style が 0・CSS に clip-path が 8 つ', !/style=|<style/i.test(out.files['index.html']) && out.files['style.css'].split('clip-path:').length - 1 === SHAPED.length, out.files['style.css'].split('clip-path:').length - 1);
    const url = pathToFileURL(path.join(dir, 'index.html')).href;

    // ---- B. 編集の窓(工房を空き番号で動かす) ----
    app = await start({ port: 0, outDir: path.join(TMP, 'out'), backupEveryMs: 0 });
    const base = `http://127.0.0.1:${app.port}`;
    const made = app.store.createSite('形の見本');
    const sdir = app.store.siteDir(made.site.id);
    const stored = fill(JSON.parse(fs.readFileSync(path.join(sdir, 'site.json'), 'utf8')));
    fs.writeFileSync(path.join(sdir, 'site.json'), JSON.stringify(stored));
    fs.mkdirSync(path.join(sdir, '絵'), { recursive: true });
    fs.writeFileSync(path.join(sdir, '絵', 'a1.png'), PIC);

    for (const b of avail) {
      const br = await launch(b, path.join(TMP, 'prof-' + b.name)); brs.push(br);
      for (const w of WIDTHS) {
        const pg = await openPage(br.cdp, url, { width: w, height: 800 });
        const v = await pg.waitFor(probe(true));
        await pg.close();
        if (!v) { rec(`${b.name} 書き出し 幅 ${w}: 測れた`, false, '測りが返らなかった'); continue; }
        const bad = [];
        for (const [id, , pw, ph, kind] of SHAPED) {
          const it = v.items[id];
          if (!it) { bad.push(`${id}: 無い`); continue; }
          const diff = Math.abs(it.h - it.w * ph / pw); // 縦横の比が PC の値のまま(400×400 の丸は、縦横の差 1px 以内)
          if (diff > 1) bad.push(`${id}: 比がずれた ${it.w}×${it.h}`);
          if (it.clip === 'none' || it.clip !== it.want) bad.push(`${id}: clip-path ${it.clip}`);
          if (it.corner) bad.push(`${id}: 角が当たる(切り抜かれていない)`);
          if (!it.center) bad.push(`${id}: 真ん中が当たらない`);
          if (kind === 'image' && !(it.fit === 'cover' && it.loaded)) bad.push(`${id}: 絵 ${it.fit} ${it.loaded}`);
        }
        const e2 = v.items.e2 || {};
        rec(`${b.name} 書き出し 幅 ${w}: 形のある 8 つが、比のまま・clip-path が効いている(丸 e2 = ${Math.round(e2.w)}×${Math.round(e2.h)})`, bad.length === 0, bad);
        rec(`${b.name} 書き出し 幅 ${w}: 横のはみ出し 0・形の無い箱に clip-path は無い`, !v.over && v.plain.clip === 'none', { over: v.over, clip: v.plain.clip });
        if (w === 390) {
          rec(`${b.name} 書き出し 幅 390: PC で 400×400 の丸が、縦横の差 1px 以内で、幅は画面に収まる`, Math.abs(e2.w - e2.h) <= 1 && e2.w <= 390 && e2.w > 300, { w: e2.w, h: e2.h });
          rec(`${b.name} 書き出し 幅 390: 〔対照〕形の無い 400×400 の箱は、縦横がずれる(測りがずれを見つけられる)`, Math.abs(v.plain.w - v.plain.h) > 1, v.plain);
        }
        if (w === 1280) {
          const e5 = v.items.e5 || {};
          rec(`${b.name} 書き出し 幅 1280: 400×400・横並びの 200×200(となりは高さ 500)が、PC の大きさのまま`, Math.abs(e2.w - 400) <= 1 && Math.abs(e2.h - 400) <= 1 && Math.abs(e5.w - 200) <= 1 && Math.abs(e5.h - 200) <= 1, { e2: [e2.w, e2.h], e5: [e5.w, e5.h] });
        }
      }
      // 編集の窓
      const pg = await openPage(br.cdp, `${base}/v4/?site=${made.site.id}`, { width: 1400, height: 900 });
      const c = await pg.waitFor(probe(false), { inFrame: true });
      await pg.close();
      if (!c) { rec(`${b.name} 編集の窓: 測れた`, false, '窓の中に形の CSS が出なかった(係が CSS を捨てた・窓が開かない)'); continue; }
      const bad = [];
      for (const [id, , pw, ph, kind] of SHAPED) {
        const it = c.items[id];
        if (!it) { bad.push(`${id}: 無い`); continue; }
        if (it.clip === 'none' || it.clip !== it.want) bad.push(`${id}: clip-path ${it.clip}`);
        if (it.ratio !== `${pw} / ${ph}`) bad.push(`${id}: aspect-ratio ${it.ratio}`);
        if (Math.abs(it.h - it.w * ph / pw) > 1) bad.push(`${id}: 比がずれた ${it.w}×${it.h}`);
        if (kind === 'image' && it.fit !== 'cover') bad.push(`${id}: 絵 ${it.fit}`);
      }
      rec(`${b.name} 編集の窓: 形のある 8 つが、書き出しと同じ clip-path・aspect-ratio で出ている(係が CSS を捨てていない)`, bad.length === 0, bad);
    }
  } finally {
    for (const br of brs) await closeBrowser(br);
    await sleep(1500);
    if (app) await app.stop();
    for (let i = 0; i < 4; i++) { try { safeCleanTmp(TMP, { workDir: ROOT }); break; } catch (e) { if (i === 3) console.log('掃除できませんでした(一時の物): ' + TMP); else await sleep(1500); } }
  }
  let nbad = 0;
  console.log(`ブラウザ:${avail.map((b) => b.name).join('・')}`);
  for (const r of results) {
    console.log(`${r.pass ? '○' : '×'} ${r.name}${r.pass ? '' : '  → ' + JSON.stringify(r.detail)}`);
    if (!r.pass) nbad++;
  }
  console.log(nbad ? `落ちた項目: ${nbad}` : `全部 ○(${results.length} 項目)`);
  process.exit(nbad ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
