// 区切り C の点検の直し(コード点検・安全点検): 書き出すサイトに入る JS 4 本が、本物の Chrome(画面なし)で決まりを守る
// 動かし方: node tests/kits-cfix-browser.mjs   (JS の置き場を変えて「外すと落ちる」を見る時は KITS_SRC=<public に当たる道> を付ける)
// 確かめる事:
//   S1 横に送る(自動): 止める/動かすの押す所(aria-pressed)・押すと止まる/動く・一周を 2 回(子の数 × 2 回)送ったら自動で止まる
//   S3 流れる帯の写し([inert]・aria-hidden の中)では、横に送る・背景の絵・紙吹雪が動かない(本物は動く)
//   S4 背景の絵の画素の数は合計 400 万まで(倍率 2・3000 × 3000 の箱でも)
//   S5 紙吹雪は同時に 1 つまで(見えている 2 つが同時に出ても、全面の canvas は 1 枚)
//   S7 motion.js の data-power に下の限り(負の数でも、逆向きに動かない)
// 外へは通信しない(file:// だけ)。書き先は 出力/_tmp/cfix-<pid>/ だけ(終わりに掃除)。Chrome が無ければ飛ばして終わりの番号 3。落ちがあれば 1。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser, openCase } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `cfix-${process.pid}`);
const SRC = process.env.KITS_SRC ? path.resolve(process.env.KITS_SRC) : path.join(ROOT, 'public');
const js = (rel) => pathToFileURL(path.join(SRC, rel)).href;

// 時間を縮める(自動送りを速く見るため、setInterval の間隔を 1/50 にする。JS を読む前に入れる)
const FAST = '<script>(function(){var s=window.setInterval;window.setInterval=function(f,ms){return s(f,Math.max(20,ms/50))}})()</script>';
const page = (name, body, scripts) => {
  const f = path.join(TMP, name);
  fs.writeFileSync(f, `<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><title>${name}</title>${FAST}
<link rel="stylesheet" href="t.css">${scripts.map((s) => `<script src="${js(s)}" defer></script>`).join('')}</head><body>${body}</body></html>`);
  return pathToFileURL(f).href;
};
const CAR = (id) => `<div class="k5-car" id="${id}" data-auto="1" data-ms="15000"><div class="k5-track"><div>1</div><div>2</div><div>3</div></div></div>`;

async function main() {
  const avail = BROWSERS.filter((b) => fs.existsSync(b.exe));
  if (!avail.length) { console.log('Chrome が見つかりません。本物のブラウザの確かめは飛ばしました'); process.exit(3); }
  fs.mkdirSync(TMP, { recursive: true });
  fs.writeFileSync(path.join(TMP, 't.css'), `body{margin:0}
.k5-track{display:flex;width:300px;overflow-x:auto;scroll-snap-type:x mandatory}.k5-track>div{flex:none;width:300px;height:60px}
.k5-dots{display:flex}.k6-cv{display:block;width:3000px;height:3000px}.k6-cv.small{width:300px;height:100px}
.box{height:100px}`);
  const results = [];
  const rec = (name, pass, detail) => results.push({ name, pass, detail });
  const brs = [];
  try {
    const urlCar = page('car.html', `${CAR('real')}<div aria-hidden="true" inert>${CAR('copy')}</div>`, ['kits/carousel.js']);
    const urlBg = page('bg.html', `<canvas class="k6-cv" id="big" aria-hidden="true" data-k="a" data-c="#6aa7ff" data-n="20" data-s="2"></canvas>
<div aria-hidden="true" inert><canvas class="k6-cv small" id="copy" aria-hidden="true" data-k="a" data-c="#6aa7ff" data-n="20" data-s="2"></canvas></div>`, ['kits/bg-canvas.js']);
    const two = `<div class="box" id="c1"><span class="k6-cf" hidden data-c="#ff0000" data-q="3"></span>1</div><div class="box" id="c2"><span class="k6-cf" hidden data-c="#00aa00" data-q="3"></span>2</div>`;
    const urlCf = page('cf.html', two, ['kits/confetti.js']);
    const urlCfCopy = page('cf-copy.html', `<div aria-hidden="true" inert><div class="box"><span class="k6-cf" hidden data-c="#ff0000" data-q="3"></span>写し</div></div>`, ['kits/confetti.js']);
    const urlMo = page('mo.html', `<div id="m" data-scroll="up" data-power="-100">字</div>`, ['shared/motion.js']);
    for (const b of avail) {
      const br = await launch(b, path.join(TMP, 'prof-' + b.name)); brs.push(br);
      const L = (s) => `${b.name}: ${s}`;
      // ----- S1 / S3(横に送る) -----
      let p = await openCase(br.cdp, urlCar, { settle: 30 });
      const dots = await p.ev(`[document.querySelectorAll('#real .k5-dot').length, document.querySelectorAll('#copy .k5-dot').length, document.querySelectorAll('#copy [data-k5]').length, document.querySelectorAll('#copy .k5-pause').length]`);
      rec(L('S3 横に送る: 本物には点 3 つが出て、写し([inert]・aria-hidden の中)には何も足されない'), dots[0] === 3 && dots[1] === 0 && dots[2] === 0 && dots[3] === 0, dots);
      const pause = `document.querySelector('#real .k5-pause')`;
      const st = await p.ev(`(function(){var b=${pause};return b?{p:b.getAttribute('aria-pressed'),l:b.getAttribute('aria-label'),t:b.tagName}:null})()`);
      rec(L('S1 自動で送る: 止める/動かすの押す所(button・aria-label・aria-pressed=true)がある'), !!st && st.t === 'BUTTON' && st.p === 'true' && st.l === '自動で送る', st);
      const t0 = Date.now();
      let stopped = false;
      while (Date.now() - t0 < 8000) { if ((await p.ev(`${pause}.getAttribute('aria-pressed')`)) === 'false') { stopped = true; break; } await sleep(100); }
      rec(L('S1 自動で送る: 人が何もしなくても、一周を 2 回(6 回)送ったら自動で止まる(aria-pressed=false)'), stopped, { ms: Date.now() - t0 });
      await p.ev(`${pause}.click();1`);
      const again = await p.ev(`${pause}.getAttribute('aria-pressed')`);
      rec(L('S1 自動で送る: 止まったあとで押すと、また動く(aria-pressed=true)'), again === 'true', again);
      await p.ev(`${pause}.click();1`);
      await sleep(900); // 送りかけが終わるのを待つ
      const x1 = await p.ev(`document.querySelector('#real .k5-track').scrollLeft`);
      await sleep(600);
      const x2 = await p.ev(`document.querySelector('#real .k5-track').scrollLeft`);
      rec(L('S1 自動で送る: 動いている時に押すと止まる(aria-pressed=false・送られない)'), (await p.ev(`${pause}.getAttribute('aria-pressed')`)) === 'false' && x1 === x2, { x1, x2 });
      await p.close();
      // ----- S3 / S4(背景の絵) -----
      p = await openCase(br.cdp, urlBg, { settle: 300 });
      await p.S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 2, mobile: false });
      await sleep(900);
      const cv = await p.ev(`(function(){var c=document.getElementById('big');var k=document.getElementById('copy');return {w:c.width,h:c.height,px:c.width*c.height,mark:c.hasAttribute('data-k6'),copyMark:k.hasAttribute('data-k6')}})()`);
      rec(L('S4 背景の絵: 3000 × 3000 の箱・倍率 2 でも、画素の合計は 400 万まで(0 でもない)'), cv.mark && cv.px > 0 && cv.px <= 4000000 * 1.01, cv);
      rec(L('S3 背景の絵: 写しの中の canvas は動かない(印が付かない)'), cv.copyMark === false, cv);
      await p.close();
      // ----- S5(紙吹雪) -----
      p = await openCase(br.cdp, urlCf, { settle: 100 });
      let peak = 0;
      const tt = Date.now();
      while (Date.now() - tt < 2500) { peak = Math.max(peak, await p.ev(`document.querySelectorAll('.k6-cf-cv').length`)); await sleep(50); }
      rec(L('S5 紙吹雪: 見えている 2 つが同時に出ても、全面の canvas は同時に 1 枚まで(かつ 1 枚は出る)'), peak === 1, { 同時の最大: peak });
      await p.close();
      p = await openCase(br.cdp, urlCfCopy, { settle: 100 });
      let peak2 = 0;
      const t2 = Date.now();
      while (Date.now() - t2 < 1500) { peak2 = Math.max(peak2, await p.ev(`document.querySelectorAll('.k6-cf-cv').length`)); await sleep(50); }
      rec(L('S3 紙吹雪: 写しの中の印では、出ない(0 枚)'), peak2 === 0, { 同時の最大: peak2 });
      await p.close();
      // ----- S7(motion.js) -----
      p = await openCase(br.cdp, urlMo, { settle: 700 });
      const tf = await p.ev(`document.getElementById('m').style.transform`);
      rec(L('S7 motion.js: data-power が負の数でも、下の限り 0 で、逆向きには動かない(translateY(0px))'), /^translateY\(-?0(\.0)?px\)$/.test(tf), tf);
      await p.close();
    }
  } finally {
    for (const br of brs) await closeBrowser(br);
    await sleep(500);
    for (let i = 0; i < 4; i++) { try { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 1000 }); break; } catch (e) { if (i === 3) console.log('掃除できませんでした: ' + e.message); await sleep(500); } }
  }
  let nbad = 0;
  console.log(`ブラウザ:${avail.map((b) => b.name).join('・')} / JS の置き場: ${SRC}`);
  for (const r of results) {
    console.log(`${r.pass ? '○' : '×'} ${r.name}${r.pass ? '' : '  → ' + JSON.stringify(r.detail)}`);
    if (!r.pass) nbad++;
  }
  console.log(nbad ? `落ちた項目: ${nbad}` : `全部 ○(${results.length} 項目)`);
  process.exit(nbad ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
