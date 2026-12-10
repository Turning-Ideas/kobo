// 単位 K4-3: 部品・動きのテンプレート(設計書 4-2 の 11〜15)が、本物の Chrome・幅 1280 で動く(画面なし)
// 動かし方: node tests/kits-k4-browser.mjs
// 見本 2 ページを描く部品で書き出して file:// で開く。
//   ページ A: 問い 1 + 回る印 3 + 待つ印 3 + 天気 4 = 11 種類(各 1 つ)。ページ B: はじめの幕(時間 3000)+ 下にリンクの押す所。
// 確かめる事:
//   A ふつうの設定: 種類ごとに、その物の animation(k4-…)が走る・種類ごとの絵を撮る(A の 11 + B の 1 = 12)・横のはみ出し 0・天気は svg が大きさを持つ
//   A 問い: 押すと開く(details.open)・印の色(::marker)と角が当たる
//   A 動きを減らす設定: 動いている animation が 0 / 編集の窓の印(data-still)があると k4 の animation が 0
//   B はじめの幕: 開いた時は全面を覆う(見える)が、出ている間も下のリンクを押せる(pointer-events:none)・時間のあと visibility:hidden になる・消えたあともリンクが押せる
//   B 動きを減らす設定: 幕が出ない(display:none)・編集の窓の印では全面を覆わず、小さな札になる
//   外すと落ちる: 「動きを減らす」の決まりを CSS から抜いた写しでは、同じ測りが「animation あり」「幕が出ている」と出る
// 待ちは状態(読み込み・animation の数・visibility)。外へは通信しない(file:// だけ)・番号は使わない(Chrome の口は port 0)。
// 書き先: 出力/_tmp/kits-k4/(撮った絵。残す)と 出力/_tmp/k4b-<pid>/(一時。終わりに掃除)だけ。
// Chrome が無ければ飛ばして終わりの番号 3。落ちがあれば 1。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { newSite, checkSite } from '../public/shared/model.mjs';
import { renderSite } from '../public/shared/render.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `k4b-${process.pid}`);
const PICS = path.join(ROOT, '出力', '_tmp', 'kits-k4');
const NOW = '2026-12-08T09:00:00+09:00';

const SPIN = ['輪', '点', '線'];
const LOAD = ['点が跳ねる', '棒が伸びる', '輪が満ちる'];
const WX = ['晴れ', 'くもり', '雨', '雪'];
const T = (id, 字, pc, 段 = 'p') => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 }, ...(pc ? { 見た目: { pc } } : {}) });
const BOX = (id, 子, pc) => ({ id, 種類: 'box', 中身: {}, 見た目: { pc }, 子 });
const KIT = (id, 型, 値) => ({ id, 種類: 'kit', 中身: { 型, 値 } });
const cell = (id, label, el) => BOX(`c${id}`, [T(`l${id}`, label, { 字の大きさ: 16, 字の色: '#223355' }), el],
  { 並び: '縦', すき間: 8, 内余白: [12, 12, 12, 12], 背景: '#f4f7fb', 幅: 300 });

const SHOTS = [['q0', '問い'], ...SPIN.map((k, i) => [`s${i}`, `回る印-${k}`]), ...LOAD.map((k, i) => [`d${i}`, `待つ印-${k}`]), ...WX.map((k, i) => [`w${i}`, `天気-${k}`])];
function siteA() {
  const s = newSite('K4 見本 A', { id: 's7k2m9q4x1ab', now: NOW });
  const cells = [
    cell('q0', '問い(印の色・角)', { id: 'q0', 種類: 'qa', 中身: { 問い: 'いつ開いていますか?', 答え: '朝 9 時から夜 6 時までです。' }, 見た目: { pc: { 問いの印の色: '#cc3366', 問いの角: 12 } } }),
    ...SPIN.map((k, i) => cell(`s${i}`, `回る印 ${k}`, KIT(`s${i}`, '回る印', { 種類: k, 色: '#336699', 大きさ: 64 }))),
    ...LOAD.map((k, i) => cell(`d${i}`, `待つ印 ${k}`, KIT(`d${i}`, '待つ印', { 種類: k, 色: '#cc6633', 大きさ: 64 }))),
    ...WX.map((k, i) => cell(`w${i}`, `天気 ${k}`, KIT(`w${i}`, '天気', { 種類: k, 色: '#3b82c4' }))),
  ];
  s.ページ[0].中身 = { id: 'e1', 種類: 'box', 中身: {}, 見た目: { pc: { すき間: 24, 内余白: [20, 20, 20, 20] } }, 子: [
    T('h1', 'K4 見本', undefined, 'h1'), BOX('grid', cells, { 並び: '横', 折り返し: '折り返す', すき間: 16 })] };
  return s;
}
function siteB() {
  const s = newSite('K4 見本 B', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = { id: 'e1', 種類: 'box', 中身: {}, 見た目: { pc: { すき間: 24, 内余白: [20, 20, 20, 20] } }, 子: [
    T('h1', 'はじめの幕の下の画面', undefined, 'h1'),
    KIT('sp', 'はじめの幕', { 字: 'ようこそ', 色: '#336699', 時間: 3000 }),
    { id: 'go', 種類: 'button', 中身: { 字: 'ここを押す', リンク: { 箱: 'tg' } } },
    BOX('tg', [T('tgt', '行き先', { 字の大きさ: 20 })], { 内余白: [400, 0, 0, 0] })] };
  return s;
}

function write(dir, make, { stripReduce = false } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const s = make();
  const r = checkSite(s);
  if (!r.ok) throw new Error('見本が形に合いません ' + JSON.stringify(r.errors.slice(0, 3)));
  const { files } = renderSite(s);
  for (const [name, text] of Object.entries(files)) {
    let t = text;
    if (stripReduce && name === 'style.css') { // 外すと落ちる用: 「動きを減らす」の塊を抜いた写し
      const i = t.indexOf('@media (prefers-reduced-motion:reduce){');
      if (i >= 0) { const j = t.indexOf('\n}', i); t = t.slice(0, i) + t.slice(j + 2); }
    }
    fs.writeFileSync(path.join(dir, name), t);
  }
  return files;
}

async function openPage(cdp, url, { width = 1280, height = 3200, reduce = false } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  let loadedResolve; const loaded = new Promise((r) => { loadedResolve = r; });
  const h = (m) => { if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') loadedResolve(); };
  cdp.handlers.push(h);
  await S('Page.enable'); await S('Runtime.enable');
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] });
  await S('Page.navigate', { url });
  await Promise.race([loaded, sleep(10000)]);
  const ev = async (expression) => {
    const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('ページの中で失敗: ' + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description));
    return r.result.value;
  };
  const waitFor = async (expr, ms = 6000) => { // 状態で待つ(決まった時間だけには頼らない)
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { try { if (await ev(expr)) return true; } catch { /* まだ */ } await sleep(60); }
    return false;
  };
  const rect = (id) => ev(`(function(){var r=document.querySelector('.e-${id}').getBoundingClientRect();return {x:r.left+scrollX,y:r.top+scrollY,w:r.width,h:r.height}})()`);
  const save = (name, data) => { fs.mkdirSync(PICS, { recursive: true }); fs.writeFileSync(path.join(PICS, name), Buffer.from(data, 'base64')); };
  const shot = async (id, name) => {
    const r = await rect(id);
    const pad = 8;
    const res = await S('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: Math.min(1280, r.w + pad * 2), height: r.h + pad * 2, scale: 1 } });
    save(name, res.data);
  };
  const whole = async (name) => { const res = await S('Page.captureScreenshot', { format: 'png' }); save(name, res.data); };
  const mouse = (type, x, y) => S('Input.dispatchMouseEvent', { type, x, y, button: 'none', buttons: 0, clickCount: 0 });
  const click = async (x, y) => {
    await mouse('mouseMoved', x, y);
    await S('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await S('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } };
  const cssReady = await waitFor(`getComputedStyle(document.body).marginTop==='0px'`);
  return { S, ev, waitFor, rect, shot, whole, mouse, click, close, cssReady };
}
const RUNNING = `document.getAnimations().filter(function(a){return a.playState==='running'||a.playState==='pending'}).map(function(a){return a.animationName||('transition:'+a.transitionProperty)})`;
// その物(.e-<id>)の中で走っている k4- の animation の数
const MINE = (id) => `document.getAnimations().filter(function(a){var t=a.effect&&a.effect.target;return t&&t.closest&&t.closest('.e-${id}')&&/^k4-/.test(a.animationName||'')&&a.playState==='running'}).length`;
const CS = (id, prop) => `getComputedStyle(document.querySelector('.e-${id}')).${prop}`;
const frames = `new Promise(function(r){requestAnimationFrame(function(){requestAnimationFrame(r)})})`;

async function main() {
  const avail = BROWSERS.filter((b) => fs.existsSync(b.exe));
  if (!avail.length) { console.log('Chrome も Edge も見つかりません。本物のブラウザの確かめは飛ばしました'); process.exit(3); }
  fs.mkdirSync(TMP, { recursive: true });
  const results = [];
  const rec = (name, pass, detail) => results.push({ name, pass, detail });
  const brs = [];
  let shotCount = 0;
  try {
    const dA = path.join(TMP, 'a'); const dABad = path.join(TMP, 'a-bad');
    const dB = path.join(TMP, 'b'); const dBBad = path.join(TMP, 'b-bad');
    const fa = write(dA, siteA); write(dABad, siteA, { stripReduce: true });
    const fb = write(dB, siteB); write(dBBad, siteB, { stripReduce: true });
    for (const [n, f] of [['A', fa], ['B', fb]]) {
      rec(`見本 ${n}: 書き出しに style= と <style と src の無い <script と on…= が 0`, !/style\s*=|<style|<script(?![^>]*\ssrc=)|<[^>]*\son[a-z]+\s*=/i.test(f['index.html']), '');
      rec(`見本 ${n}: style.css に !important が 0・< が 0`, !/!important|</.test(f['style.css']), '');
    }
    const url = (d) => pathToFileURL(path.join(d, 'index.html')).href;
    for (const b of avail) {
      const br = await launch(b, path.join(TMP, 'prof-' + b.name)); brs.push(br);
      const L = (s) => `${b.name} 幅 1280: ${s}`;

      // ===== A: ふつうの設定 =====
      let p = await openPage(br.cdp, url(dA), { height: 1400 });
      rec(L('A 見本が開き、CSS が当たっている'), p.cssReady, '');
      const kinds = SHOTS.filter(([id]) => id !== 'q0');
      const allRun = await p.waitFor(`(function(){return ${kinds.map(([id]) => `${MINE(id)}>0`).join('&&')}})()`, 8000);
      rec(L('A 回る印 3・待つ印 3・天気 4 とも、その物の animation(k4-…)が走っている'), allRun, await p.ev(`[${kinds.map(([id]) => MINE(id)).join(',')}]`));
      for (const [id, name] of SHOTS) { await p.shot(`c${id}`, `1280-${name}.png`); shotCount++; }
      const ov = await p.ev(`[document.documentElement.scrollWidth, document.documentElement.clientWidth]`);
      rec(L('A 横のはみ出しが 0(scrollWidth <= clientWidth)'), ov[0] <= ov[1], ov);
      for (let i = 0; i < 4; i++) {
        const r = await p.ev(`(function(){var e=document.querySelector('.e-w${i} svg');var r=e.getBoundingClientRect();return {w:r.width,h:r.height,role:e.getAttribute('role'),name:e.getAttribute('aria-label')}})()`);
        rec(L(`A 天気 ${WX[i]}: svg が 96×96 で出て、role="img" と名前(${WX[i]})がある`), r.w === 96 && r.h === 96 && r.role === 'img' && r.name === WX[i], r);
      }
      const sz = await p.ev(`[document.querySelector('.e-s0 .k4-i').offsetWidth, document.querySelector('.e-d0 .k4-i').offsetWidth]`);
      rec(L('A 回る印・待つ印の大きさ 64 が、そのまま 64px で出る'), sz[0] === 64 && sz[1] === 64, sz);
      // 問い
      const q0 = await p.ev(`(function(){var d=document.querySelector('.e-q0');var s=d.querySelector('summary');return {open:d.open,marker:getComputedStyle(s,'::marker').color,radius:getComputedStyle(d).borderTopLeftRadius,tag:d.tagName,sum:s.tagName}})()`);
      rec(L('A 問い: <details><summary>・閉じて始まる・印の色 #cc3366・角 12px'), q0.tag === 'DETAILS' && q0.sum === 'SUMMARY' && q0.open === false && q0.marker === 'rgb(204, 51, 102)' && q0.radius === '12px', q0);
      const sr = await p.ev(`(function(){var r=document.querySelector('.e-q0 summary').getBoundingClientRect();return {x:r.left+20,y:r.top+r.height/2}})()`);
      await p.click(sr.x, sr.y);
      rec(L('A 問い: 問いを押すと開く(details.open)'), await p.waitFor(`document.querySelector('.e-q0').open===true`, 3000), '');
      await p.shot('cq0', '1280-問い-開いた.png');
      // 編集の窓の印
      await p.ev(`document.documentElement.setAttribute('data-still','1');1`);
      rec(L('A 編集の窓の印(data-still)があると、k4 の animation が 0'), await p.waitFor(`${RUNNING}.filter(function(x){return /^k4-/.test(x)}).length===0`, 4000), await p.ev(RUNNING));
      await p.close();

      // ===== A: 動きを減らす設定(と、対照) =====
      for (const [dir, expectZero] of [[dA, true], [dABad, false]]) {
        p = await openPage(br.cdp, url(dir), { reduce: true, height: 1400 });
        await p.ev(frames); await sleep(300);
        const n = await p.ev(RUNNING);
        if (expectZero) {
          rec(L('A 動きを減らす設定: 動いている animation と transition が 0'), p.cssReady && n.length === 0, n);
          const vis = await p.ev(`[0,1,2].map(function(i){return document.querySelector('.e-s'+i+' .k4-i').offsetWidth})`);
          rec(L('A 動きを減らす設定: 止まった形は見える(回る印が大きさを持つ)'), vis.every((w) => w === 64), vis);
          await p.shot('cs0', '1280-動きを減らす-回る印.png');
          await p.shot('cw2', '1280-動きを減らす-天気.png');
        } else {
          rec(L('〔対照〕「動きを減らす」の決まりを抜いた写し: 動いている k4 の animation が出る(測りが本物を見つける)'), n.filter((x) => /^k4-/.test(x)).length > 0, n);
        }
        await p.close();
      }

      // ===== B: はじめの幕 =====
      p = await openPage(br.cdp, url(dB), { height: 800 });
      rec(L('B 見本が開き、CSS が当たっている'), p.cssReady, '');
      const start = await p.ev(`(function(){var e=document.querySelector('.e-sp');var r=e.getBoundingClientRect();var b=document.querySelector('.e-go').getBoundingClientRect();var top=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return {pos:getComputedStyle(e).position,vis:getComputedStyle(e).visibility,w:r.width,h:r.height,pe:getComputedStyle(e).pointerEvents,under:top&&top.className,txt:e.textContent}})()`);
      rec(L('B はじめの幕: 開いた時は全面(幅 1280・高さ 800)に出ていて、字(ようこそ)が見える'), start.pos === 'fixed' && start.vis === 'visible' && start.w === 1280 && start.h === 800 && start.txt === 'ようこそ', start);
      rec(L('B はじめの幕: 出ている間も、下のリンクがさわれる(pointer-events:none・点を探すと下のリンク)'), start.pe === 'none' && /btn/.test(start.under || ''), start);
      await p.whole('1280-はじめの幕.png'); shotCount++;
      const t0 = Date.now();
      const gone = await p.waitFor(`${CS('sp', 'visibility')}==='hidden'`, 8000);
      const took = Date.now() - t0;
      rec(L('B はじめの幕: 決まった時間(3000ms)のあと、visibility:hidden で消える'), gone && took > 1000 && took < 4500, { 消えるまで: took });
      const bx = await p.ev(`(function(){var b=document.querySelector('.e-go').getBoundingClientRect();return {x:b.left+b.width/2,y:b.top+b.height/2}})()`);
      await p.click(bx.x, bx.y);
      rec(L('B はじめの幕: 消えたあと、下のリンクを押すと進む(#tg へ)'), await p.waitFor(`location.hash==='#tg'`, 3000), await p.ev('location.hash'));
      await p.ev(`document.documentElement.setAttribute('data-still','1');1`);
      const still = await p.ev(`(function(){var e=document.querySelector('.e-sp');var r=e.getBoundingClientRect();return {pos:getComputedStyle(e).position,vis:getComputedStyle(e).visibility,w:r.width,h:r.height,an:getComputedStyle(e).animationName}})()`);
      rec(L('B 編集の窓の印: 全面を覆わず、小さな札(幅 < 400・高さ < 60・位置は流れの中・animation なし)で場所だけ見せる'), still.pos === 'static' && still.vis === 'visible' && still.w > 0 && still.w < 400 && still.h > 0 && still.h < 60 && still.an === 'none', still);
      await p.ev('scrollTo(0,0);1');
      await p.shot('sp', '1280-はじめの幕-編集の窓の札.png');
      await p.close();

      // 動きを減らす設定(と対照)
      for (const [dir, expectHidden] of [[dB, true], [dBBad, false]]) {
        p = await openPage(br.cdp, url(dir), { reduce: true, height: 800 });
        await p.ev(frames);
        const r = await p.ev(`(function(){var e=document.querySelector('.e-sp');return {display:getComputedStyle(e).display,vis:getComputedStyle(e).visibility,w:e.getBoundingClientRect().width}})()`);
        if (expectHidden) rec(L('B 動きを減らす設定: はじめの幕は出さない(display:none・幅 0)'), p.cssReady && r.display === 'none' && r.w === 0, r);
        else rec(L('〔対照〕「動きを減らす」の決まりを抜いた写し: 幕が出てしまう(測りが本物を見つける)'), r.display !== 'none' && r.w === 1280, r);
        await p.close();
      }
    }
  } finally {
    for (const br of brs) await closeBrowser(br);
    await sleep(1500);
    for (let i = 0; i < 4; i++) { try { safeCleanTmp(TMP, { workDir: ROOT }); break; } catch (e) { if (i === 3) console.log('掃除できませんでした: ' + e.message); await sleep(500); } }
  }
  let nbad = 0;
  console.log(`ブラウザ:${avail.map((b) => b.name).join('・')}`);
  for (const r of results) {
    console.log(`${r.pass ? '○' : '×'} ${r.name}${r.pass ? '' : '  → ' + JSON.stringify(r.detail)}`);
    if (!r.pass) nbad++;
  }
  const kindPics = fs.existsSync(PICS) ? fs.readdirSync(PICS).filter((f) => /^1280-(問い|回る印|待つ印|天気|はじめの幕)(-[^-]+)?\.png$/.test(f) && !/開いた|編集の窓/.test(f)).length : 0;
  const want = SHOTS.length + 1; // A の 11 + B の 1
  const last = { name: `撮った種類ごとの絵の数 = 種類の数(${SHOTS.length} + 幕 1 = ${want})`, pass: kindPics === want && shotCount === want * avail.length, detail: { 撮った数: shotCount, 絵のファイル: kindPics } };
  console.log(`${last.pass ? '○' : '×'} ${last.name}${last.pass ? '' : '  → ' + JSON.stringify(last.detail)}`);
  if (!last.pass) nbad++;
  console.log(nbad ? `落ちた項目: ${nbad}` : `全部 ○(${results.length + 1} 項目)`, `/ 絵の場所 ${PICS}`);
  process.exit(nbad ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
