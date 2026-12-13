// 単位 K2-3: 部品・動きのテンプレート(設計書 4-2 の 6〜8)が、本物の Chrome・幅 1280 で動く(画面なし)
// 動かし方: node tests/kits-k2-browser.mjs
// 見本 1 つ(文字の動き 3 + 背景の動き 9 + 流れる帯 1 = 13 種類)を描く部品で書き出して file:// で開く。
// 確かめる事:
//   ふつうの設定: 種類ごとに、その物の animation(k2-…)が走る・種類ごとの絵を撮る(撮った数 = 13)・横のはみ出し 0
//   流れる帯: 中身が 2 回並ぶ・写しは読み上げから外れている(aria-hidden・inert・AX の木に出ない)・流れる(transform が変わる)・乗せると止まる
//   編集の窓の印(html[data-still])がある間は、k2 の animation が 0
//   「動きを減らす」設定: 動いている animation が 0・流れる帯は写しが消えて、手で送れる
//   外すと落ちる: 「動きを減らす」の決まりを CSS から抜いた写しでは、同じ測りが「animation あり」と出る
// 待ちは状態(読み込み・animation の数・:hover)。外へは通信しない(file:// だけ)・番号は使わない(Chrome の口は port 0)。
// 書き先: 出力/_tmp/kits-k2/(撮った絵。残す)と 出力/_tmp/k2b-<pid>/(一時。終わりに掃除)だけ。
// Chrome が無ければ飛ばして終わりの番号 3。落ちがあれば 1。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { newSite, checkSite } from '../public/shared/model.mjs';
import { renderSite } from '../public/shared/render.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `k2b-${process.pid}`);
const PICS = path.join(ROOT, '出力', '_tmp', 'kits-k2');
const NOW = '2026-12-08T09:00:00+09:00';

const TEXTS = ['流れる色', '光沢', 'ずれ'];
const BGS = ['ストライプ', '市松', 'メッシュ', '浮かぶ図形', 'ボケ', '雲', '一日の空', '波紋', '溶岩'];
const T = (id, 字, pc, 段 = 'p') => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 }, ...(pc ? { 見た目: { pc } } : {}) });
const BOX = (id, 子, pc) => ({ id, 種類: 'box', 中身: {}, 見た目: { pc }, 子 });

function site() {
  const s = newSite('K2 見本', { id: 's7k2m9q4x1ab', now: NOW });
  const kids = [T('h1', 'K2 見本', undefined, 'h1')];
  TEXTS.forEach((k, i) => kids.push(T(`t${i}`, `文字の動き ${k} の見本です`, { 字の大きさ: 32, 字の色: '#223355', 文字の動き: k, 文字の色2: '#e0457b', 文字の速さ: 'ふつう' })));
  BGS.forEach((k, i) => kids.push(BOX(`g${i}`, [T(`g${i}t`, `背景の動き ${k}`, { 字の大きさ: 22, 字の色: '#223355' })],
    { 幅: 1180, 高さ: 140, 内余白: [16, 16, 16, 16], 背景: '#f4f7fb', 背景の動き: k, 背景の色2: '#3a86d9', 背景の速さ: 'ふつう', 背景の向き: i % 2 ? '左へ' : '右へ' })));
  kids.push(BOX('m1', ['お知らせ A', 'ロゴ B', '新商品 C', 'イベント D'].map((x, i) => T(`m1${i}`, x, { 字の大きさ: 24 })),
    { 幅: 1180, 内余白: [12, 0, 12, 0], 背景: '#fff4d6', 流れる帯: '左へ', 帯の速さ: 'ふつう', 乗せると止まる: 'はい' }));
  s.ページ[0].中身 = BOX('e1', kids, { すき間: 24, 内余白: [20, 20, 20, 20] });
  return s;
}
const SHOTS = [...TEXTS.map((k, i) => [`t${i}`, `文字-${k}`]), ...BGS.map((k, i) => [`g${i}`, `背景-${k}`]), ['m1', '流れる帯']];
const KEYF = { t: /^k2-tx-/, g: /^k2-bg-/, m: /^k2-mq-/ };

function write(dir, { stripReduce = false } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const s = site();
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
  const shot = async (id, name) => {
    fs.mkdirSync(PICS, { recursive: true });
    const r = await rect(id);
    const pad = 8;
    const res = await S('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: Math.min(1280, r.w + pad * 2), height: r.h + pad * 2, scale: 1 } });
    fs.writeFileSync(path.join(PICS, name), Buffer.from(res.data, 'base64'));
  };
  const mouse = (type, x, y) => S('Input.dispatchMouseEvent', { type, x, y, button: 'none', buttons: 0, clickCount: 0 });
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } };
  const cssReady = await waitFor(`getComputedStyle(document.body).marginTop==='0px'`);
  return { S, ev, waitFor, rect, shot, mouse, close, cssReady };
}
// 動いている animation の名前(動いていないものは数えない)
const RUNNING = `document.getAnimations().filter(function(a){return a.playState==='running'||a.playState==='pending'}).map(function(a){return a.animationName||('transition:'+a.transitionProperty)})`;
const NAMES = `document.getAnimations().map(function(a){return (a.animationName||'')+':'+a.playState})`;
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
    const dA = path.join(TMP, 'a'); const dBad = path.join(TMP, 'a-bad');
    const files = write(dA); write(dBad, { stripReduce: true });
    rec('見本: 書き出しに style= と <style と src の無い <script と on…= が 0', !/style\s*=|<style|<script(?![^>]*\ssrc=)|<[^>]*\son[a-z]+\s*=/i.test(files['index.html']), '');
    rec('見本: style.css に !important が 0・< が 0', !/!important|</.test(files['style.css']), '');
    const url = (d) => pathToFileURL(path.join(d, 'index.html')).href;
    for (const b of avail) {
      const br = await launch(b, path.join(TMP, 'prof-' + b.name)); brs.push(br);
      const L = (s) => `${b.name} 幅 1280: ${s}`;

      // ===== ふつうの設定 =====
      let p = await openPage(br.cdp, url(dA));
      rec(L('見本が開き、CSS が当たっている'), p.cssReady, '');
      const allRun = await p.waitFor(`(function(){var n=${RUNNING};return n.filter(function(x){return /^k2-/.test(x)}).length>=13})()`, 8000);
      rec(L('13 種類とも、その物の animation(k2-…)が走っている'), allRun, await p.ev(RUNNING));
      const run = await p.ev(RUNNING);
      for (const [id] of SHOTS) {
        const want = KEYF[id[0]];
        const mine = await p.ev(`document.getAnimations().filter(function(a){return a.effect&&a.effect.target&&a.effect.target.classList.contains('e-${id}')||a.effect&&a.effect.target&&a.effect.target.parentElement&&a.effect.target.parentElement.classList.contains('e-${id}')&&a.effect.target.classList.contains('k-marquee-run')}).map(function(a){return a.animationName})`);
        rec(L(`${id}: その物の animation が走る`), mine.some((n) => want.test(n) && (n.endsWith(`-e-${id}`) || (id.startsWith("m") && /-e-m[0-9]+[xy]$/.test(n) && n.slice(0, -1).endsWith(`-e-${id}`)))), mine);
      }
      void run;
      for (const [id, name] of SHOTS) { await p.shot(id, `1280-${name}.png`); shotCount++; }
      const ov = await p.ev(`[document.documentElement.scrollWidth, document.documentElement.clientWidth]`);
      rec(L('横のはみ出しが 0(scrollWidth <= clientWidth)'), ov[0] <= ov[1], ov);
      // 文字: 字が字の形で塗られている
      rec(L('文字の動き 流れる色: 字の塗りが透明で、切った絵で出る'), (await p.ev(`${CS('t0', 'webkitTextFillColor')}`)) === 'rgba(0, 0, 0, 0)' && /gradient/.test(await p.ev(CS('t0', 'backgroundImage'))), await p.ev(CS('t0', 'backgroundImage')));
      rec(L('文字の動き ずれ: text-shadow が付いている'), /rgb/.test(await p.ev(CS('t2', 'textShadow'))), await p.ev(CS('t2', 'textShadow')));
      for (let i = 0; i < 9; i++) rec(L(`背景 ${BGS[i]}: 背景の絵が出ている・使う人の背景の色(#f4f7fb)が残っている`), /gradient/.test(await p.ev(CS(`g${i}`, 'backgroundImage'))) && (await p.ev(CS(`g${i}`, 'backgroundColor'))) === 'rgb(244, 247, 251)', await p.ev(CS(`g${i}`, 'backgroundColor')));
      // 動いている(絵が変わる): 背景の位置か大きさが、少し待つと変わる
      for (let i = 0; i < 9; i++) {
        const prop = BGS[i] === '波紋' ? 'backgroundImage' : 'backgroundPosition';
        const a = await p.ev(CS(`g${i}`, prop));
        rec(L(`背景 ${BGS[i]}: 動く(${prop} が変わる)`), await p.waitFor(`${CS(`g${i}`, prop)}!==${JSON.stringify(a)}`, 5000), a);
      }

      // 流れる帯
      rec(L('流れる帯: 中身が 2 回並ぶ(k-marquee-track が 2 つ)'), (await p.ev(`document.querySelectorAll('.e-m1 .k-marquee-track').length`)) === 2, '');
      const copy = await p.ev(`(function(){var c=document.querySelectorAll('.e-m1 .k-marquee-track')[1];return {hidden:c.getAttribute('aria-hidden'),inert:c.inert,ids:c.querySelectorAll('[id]').length,text:c.textContent.length>0}})()`);
      rec(L('流れる帯: 写しは aria-hidden・さわれない(inert)・id が無い'), copy.hidden === 'true' && copy.inert === true && copy.ids === 0 && copy.text, copy);
      const ax = await p.S('Accessibility.getFullAXTree', {}).catch(() => null);
      if (ax) {
        const nodes = ax.nodes.filter((n) => !n.ignored && n.name && /お知らせ A/.test(String(n.name.value || '')));
        const txt = ax.nodes.filter((n) => !n.ignored && n.role && n.role.value === 'StaticText' && /お知らせ A/.test(String(n.name && n.name.value)));
        rec(L('流れる帯: 読み上げの木(AX)に「お知らせ A」が 1 回だけ出る(写しは出ない)'), txt.length === 1, { 数: txt.length, nodes: nodes.length });
      } else rec(L('流れる帯: 読み上げの木(AX)を取れた'), false, 'Accessibility.getFullAXTree が使えない');
      const m0 = await p.ev(CS('m1', 'transform'));
      rec(L('流れる帯: 流れる(中の帯の transform が変わる)'), await p.waitFor(`(function(){var t=getComputedStyle(document.querySelector('.e-m1 .k-marquee-run')).transform;return t!=='none'&&t!==${JSON.stringify(m0)}})()`, 5000), await p.ev(`getComputedStyle(document.querySelector('.e-m1 .k-marquee-run')).transform`));
      const r = await p.rect('m1');
      await p.mouse('mouseMoved', r.x + 100, r.y - (await p.ev('scrollY')) + r.h / 2);
      await p.waitFor(`document.querySelector('.e-m1').matches(':hover')`);
      rec(L('流れる帯: 乗せると止まる(animation が paused)'), await p.waitFor(`document.getAnimations().some(function(a){return /^k2-mq-/.test(a.animationName)&&a.playState==='paused'})`, 4000), await p.ev(NAMES));
      await p.mouse('mouseMoved', 2, 2);
      rec(L('流れる帯: 離すと、また流れる'), await p.waitFor(`document.getAnimations().some(function(a){return /^k2-mq-/.test(a.animationName)&&a.playState==='running'})`, 4000), '');

      // 編集の窓の印
      await p.ev(`document.documentElement.setAttribute('data-still','1');1`);
      rec(L('編集の窓の印(data-still)があると、k2 の animation が 0'), await p.waitFor(`${RUNNING}.filter(function(x){return /^k2-/.test(x)}).length===0`, 4000), await p.ev(RUNNING));
      await p.close();

      // ===== 動きを減らす設定(と、対照) =====
      for (const [label, dir, expectZero] of [['', dA, true], ['〔対照〕「動きを減らす」の決まりを抜いた写し: ', dBad, false]]) {
        p = await openPage(br.cdp, url(dir), { reduce: true });
        await p.ev(frames); await sleep(300);
        const n = await p.ev(RUNNING);
        if (expectZero) {
          rec(L('動きを減らす設定: 動いている animation と transition が 0'), p.cssReady && n.length === 0, n);
          const mq = await p.ev(`(function(){var c=document.querySelectorAll('.e-m1 .k-marquee-track')[1];return {copy:getComputedStyle(c).display,ox:getComputedStyle(document.querySelector('.e-m1')).overflowX}})()`);
          rec(L('動きを減らす設定: 流れる帯は、写しが消えて、手で横へ送れる(overflow-x:auto)'), mq.copy === 'none' && mq.ox === 'auto', mq);
          const sb = await p.ev(`(function(){var e=document.querySelector('.e-m1');e.style.width='200px';e.style.maxWidth='200px';var h=e.offsetHeight-e.clientHeight;var can=e.scrollWidth>e.clientWidth;e.scrollLeft=40;return {bar:h,can:can,moved:e.scrollLeft>0,sw:getComputedStyle(e).scrollbarWidth}})()`);
          rec(L('動きを減らす設定: 流れる帯の横の棒の高さは 0・それでも横に送れる(scrollLeft が動く)'), sb.bar === 0 && sb.can && sb.moved, sb);
          rec(L('動きを減らす設定: 止まった見た目が最初から見える(背景の絵・字の絵が出ている)'), /gradient/.test(await p.ev(CS('g0', 'backgroundImage'))) && /gradient/.test(await p.ev(CS('t0', 'backgroundImage'))), '');
          const ov2 = await p.ev(`[document.documentElement.scrollWidth, document.documentElement.clientWidth]`);
          rec(L('動きを減らす設定: 横のはみ出しが 0'), ov2[0] <= ov2[1], ov2);
          await p.shot('g0', '1280-動きを減らす-背景.png');
          await p.shot('m1', '1280-動きを減らす-流れる帯.png');
        } else {
          rec(L(`${label}動いている animation が出る(測りが本物を見つける)`), n.filter((x) => /^k2-/.test(x)).length > 0, n);
        }
        await p.close();
      }
    }
  } finally {
    for (const br of brs) await closeBrowser(br);
    await sleep(1500);
    for (let i = 0; i < 4; i++) { try { safeCleanTmp(TMP, { workDir: ROOT }); break; } catch (e) { if (i === 3) console.log('掃除できませんでした(一時の物): ' + TMP); else await sleep(1500); } }
  }
  let nbad = 0;
  console.log(`ブラウザ:${avail.map((b) => b.name).join('・')}`);
  for (const r of results) {
    console.log(`${r.pass ? '○' : '×'} ${r.name}${r.pass ? '' : '  → ' + JSON.stringify(r.detail)}`);
    if (!r.pass) nbad++;
  }
  const kindPics = fs.existsSync(PICS) ? fs.readdirSync(PICS).filter((f) => /^1280-(文字|背景)-|^1280-流れる帯\.png$/.test(f) && f.endsWith('.png')).length : 0;
  rec('撮った種類ごとの絵の数 = 種類の数(3 + 9 + 1 = 13)', kindPics === 13 && shotCount === 13 * avail.length, { 撮った数: shotCount, 絵のファイル: kindPics });
  const last = results[results.length - 1];
  console.log(`${last.pass ? '○' : '×'} ${last.name}${last.pass ? '' : '  → ' + JSON.stringify(last.detail)}`);
  if (!last.pass) nbad++;
  console.log(nbad ? `落ちた項目: ${nbad}` : `全部 ○(${results.length} 項目)`, `/ 絵の場所 ${PICS}`);
  process.exit(nbad ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
