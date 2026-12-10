// 単位 K3-3: 数が増える・1 字ずつ出る(設計書 4-2 の 9・10)が、本物の Chrome・幅 1280 で動く(画面なし)
// 動かし方: node tests/kits-k3-browser.mjs
// 見本(数が増える 1・1 字ずつ 2)を描く部品で書き出し、motion.js を横に置いて file:// で開く。確かめる事:
//   ふつうの設定: 数が 0 から終わりの数(1200)まで増える(途中の数を見る・増えるだけ・最後は終わりの数・約 と 人 は残る)
//                1 字ずつ増えて最後は全部(見える字の数が 増えるだけ・最初は全部ではない・最後は全部)・読み上げの木(AX)に字が 1 回ずつだけ出る
//   動きを減らす設定: 最初から終わりの形(数 1200・字は分かれない・全部見える)・書きかえが 0
//   JS を切った(motion.js を止めた): 終わりの形(数 1200・全部の字が見える)
//   編集の窓の印(html[data-still])がある時: 動かない(終わりの形のまま)
//   外すと落ちる: 見えない字の決まりを CSS から抜いた写しでは、「最初は全部ではない」の測りが落ちる
// 待ちは状態(読み込み・数・字の数)。外へは通信しない(file:// だけ)・番号は使わない(Chrome の口は port 0)。
// 書き先: 出力/_tmp/kits-k3/(撮った絵。残す)と 出力/_tmp/k3b-<pid>/(一時。終わりに掃除)だけ。
// Chrome が無ければ飛ばして終わりの番号 3。落ちがあれば 1。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { newSite, checkSite } from '../public/shared/model.mjs';
import { renderSite } from '../public/shared/render.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `k3b-${process.pid}`);
const PICS = path.join(ROOT, '出力', '_tmp', 'kits-k3');
const NOW = '2026-12-08T09:00:00+09:00';
const TYPED = 'こんにちは世界です、よろしく'; // 14 字
const T = (id, 字, pc, 段 = 'p') => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 }, ...(pc ? { 見た目: { pc } } : {}) });

function site() {
  const s = newSite('K3 見本', { id: 's7k2m9q4x1ab', now: NOW });
  s.ページ[0].中身 = { id: 'e1', 種類: 'box', 中身: {}, 見た目: { pc: { すき間: 24, 内余白: [20, 20, 20, 20] } }, 子: [
    T('h1', 'K3 見本', undefined, 'h1'),
    T('c1', '使わない字', { 字の大きさ: 48, 字の色: '#223355', 数が増える: 1200, 数の時間: 1500, 数の前: '約', 数の後: '人' }),
    T('y1', TYPED, { 字の大きさ: 28, 字の色: '#223355', '1字ずつ出る': 'ゆっくり' }),
  ] };
  return s;
}

function write(dir, { stripHidden = false } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const s = site();
  const r = checkSite(s);
  if (!r.ok) throw new Error('見本が形に合いません ' + JSON.stringify(r.errors.slice(0, 3)));
  const { files } = renderSite(s);
  for (const [name, text] of Object.entries(files)) {
    let t = text;
    if (stripHidden && name === 'style.css') t = t.replace(/[^\n]*k3-h\{opacity:0\}\n/, ''); // 外すと落ちる用
    fs.writeFileSync(path.join(dir, name), t);
  }
  fs.copyFileSync(path.join(ROOT, 'public', 'shared', 'motion.js'), path.join(dir, 'motion.js')); // 書き出しが写す物と同じ
  return files;
}

// 数と字の変わり方を、ページの中で全部記録する(待っている間に取りこぼさない)
const RECORDER = `
window.__c = []; window.__t = [];
function snap() {
  var c = document.querySelector('.e-c1 [data-count]'); if (c) { var v = c.textContent; if (window.__c[window.__c.length - 1] !== v) window.__c.push(v); }
  var y = document.querySelector('.e-y1'); if (y) { var n = y.querySelectorAll('[data-type] span').length, hid = y.querySelectorAll('.k3-h').length; var k = n + ':' + hid; if (window.__t[window.__t.length - 1] !== k) window.__t.push(k); }
}
new MutationObserver(snap).observe(document, { childList: true, subtree: true, characterData: true, attributes: true });
document.addEventListener('DOMContentLoaded', snap);
`;

async function openPage(cdp, url, { width = 1280, height = 700, reduce = false, block = false, still = false } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  let loadedResolve; const loaded = new Promise((r) => { loadedResolve = r; });
  const h = (m) => { if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') loadedResolve(); };
  cdp.handlers.push(h);
  await S('Page.enable'); await S('Runtime.enable');
  if (block) { await S('Network.enable'); await S('Network.setBlockedURLs', { urls: ['*motion.js'] }); }
  await S('Page.addScriptToEvaluateOnNewDocument', { source: RECORDER + (still ? `document.addEventListener('readystatechange',function(){document.documentElement.setAttribute('data-still','1')});` : '') });
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] });
  await S('Page.navigate', { url });
  await Promise.race([loaded, sleep(10000)]);
  const ev = async (expression) => {
    const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('ページの中で失敗: ' + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description));
    return r.result.value;
  };
  const waitFor = async (expr, ms = 8000) => { // 状態で待つ
    const t0 = Date.now();
    while (Date.now() - t0 < ms) { try { if (await ev(expr)) return true; } catch { /* まだ */ } await sleep(60); }
    return false;
  };
  const shot = async (sel, name) => {
    fs.mkdirSync(PICS, { recursive: true });
    const r = await ev(`(function(){var r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}})()`);
    const res = await S('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, r.x - 8), y: Math.max(0, r.y - 8), width: Math.min(1280, r.w + 16), height: r.h + 16, scale: 1 } });
    fs.writeFileSync(path.join(PICS, name), Buffer.from(res.data, 'base64'));
  };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } };
  const cssReady = await waitFor(`getComputedStyle(document.body).marginTop==='0px'`);
  return { S, ev, waitFor, shot, close, cssReady };
}
const COUNT = `document.querySelector('.e-c1').textContent`;
const TYPE_TEXT = `document.querySelector('.e-y1').textContent`;
const VISIBLE = `[].filter.call(document.querySelectorAll('.e-y1 [data-type] span'),function(s){return getComputedStyle(s).opacity!=='0'}).length`;
const TOTAL = `document.querySelectorAll('.e-y1 [data-type] span').length`;

async function main() {
  const avail = BROWSERS.filter((b) => fs.existsSync(b.exe));
  if (!avail.length) { console.log('Chrome も Edge も見つかりません。本物のブラウザの確かめは飛ばしました'); process.exit(3); }
  fs.mkdirSync(TMP, { recursive: true });
  const results = [];
  const rec = (name, pass, detail) => results.push({ name, pass, detail });
  const brs = [];
  try {
    const dA = path.join(TMP, 'a'); const dBad = path.join(TMP, 'a-bad');
    const files = write(dA); write(dBad, { stripHidden: true });
    rec('見本: 書き出しに style= と <style と src の無い <script と on…= が 0・motion.js の script がある', !/style\s*=|<style|<script(?![^>]*\ssrc=)|<[^>]*\son[a-z]+\s*=/i.test(files['index.html']) && files['index.html'].includes('<script src="motion.js" defer>'), '');
    rec('見本: 数が増えるの HTML に終わりの数(約1200人)が書いてあり、1 字ずつの HTML に全部の字がある', files['index.html'].includes('約<span data-count="1200"') && files['index.html'].includes(TYPED), '');
    const url = (d) => pathToFileURL(path.join(d, 'index.html')).href;
    for (const b of avail) {
      const br = await launch(b, path.join(TMP, 'prof-' + b.name)); brs.push(br);
      const L = (s) => `${b.name} 幅 1280: ${s}`;

      // ===== ふつうの設定 =====
      let p = await openPage(br.cdp, url(dA));
      rec(L('見本が開き、CSS が当たっている'), p.cssReady, '');
      const doneC = await p.waitFor(`${COUNT}==='約1200人'&&window.__c.length>2&&window.__c[window.__c.length-1]==='1200'`, 8000); // 最初から終わりの数が書いてあるので、数え上げが終わるまで待つ
      const logC = await p.ev('window.__c');
      const nums = logC.map(Number);
      rec(L('数が増える: 最後は終わりの数(約1200人)になり、約と人は残る'), doneC, logC.slice(-3));
      rec(L('数が増える: 0 から始まり、途中の数(0 より大きく 1200 より小さい)を通り、増えるだけで、最後は 1200'), nums[nums.length - 1] === 1200 && nums.includes(0) && nums.some((n) => n > 0 && n < 1200) && nums.every((n, i) => i === 0 || n >= nums[i - 1] || (i === 1 && nums[0] === 1200)), logC);
      const doneT = await p.waitFor(`${VISIBLE}===${TOTAL}&&${TOTAL}===${[...TYPED].length}&&window.__t.length>2`, 12000);
      const logT = await p.ev('window.__t');
      rec(L('1 字ずつ: 最後は全部の字が見える(字の数 14・見えない字 0)'), doneT, logT.slice(-2));
      const hid = logT.map((x) => Number(x.split(':')[1]));
      rec(L('1 字ずつ: 最初は全部ではなく(見えない字がある)、見えない字が減るだけで、途中の形(一部だけ見える)を通る'), hid[0] === 0 || hid.some((x) => x > 0) ? hid.some((x) => x > 0 && x < 14) && hid.every((x, i) => i === 0 || x <= hid[i - 1] || hid[i - 1] === 0) : false, logT);
      const ax = await p.S('Accessibility.getFullAXTree', {}).catch(() => null);
      if (ax) {
        const joined = ax.nodes.filter((n) => !n.ignored && n.role && n.role.value === 'StaticText').map((n) => String(n.name && n.name.value || '')).join('');
        rec(L('1 字ずつ: 読み上げの木(AX)に、全部の字が 1 回だけ出る'), joined.split(TYPED).length - 1 === 1, joined);
      } else rec(L('読み上げの木(AX)を取れた'), false, 'Accessibility.getFullAXTree が使えない');
      rec(L('1 字ずつ: aria-label も見えない写しも作っていない'), (await p.ev(`document.querySelectorAll('[aria-label],[aria-hidden],[inert]').length`)) === 0, '');
      rec(L('横のはみ出しが 0'), await p.ev(`document.documentElement.scrollWidth<=document.documentElement.clientWidth`), '');
      await p.shot('.site', '1280-数と1字ずつ.png');
      await p.close();

      // ===== 動きを減らす設定 =====
      p = await openPage(br.cdp, url(dA), { reduce: true });
      await sleep(1500);
      rec(L('動きを減らす設定: 最初から終わりの形(約1200人)・字は分けない・全部見える・書きかえ 0'),
        p.cssReady && (await p.ev(COUNT)) === '約1200人' && (await p.ev(TOTAL)) === 0 && (await p.ev(TYPE_TEXT)) === TYPED && (await p.ev('window.__c')).length <= 1, await p.ev('[window.__c,window.__t]'));
      rec(L('動きを減らす設定: 字の色が見えている(opacity が 0 の字 0)'), (await p.ev(`[].filter.call(document.querySelectorAll('.e-y1, .e-y1 *'),function(s){return getComputedStyle(s).opacity==='0'}).length`)) === 0, '');
      await p.close();

      // ===== JS を切る =====
      p = await openPage(br.cdp, url(dA), { block: true });
      await sleep(1200);
      rec(L('JS を切った(motion.js を止めた): 終わりの形(約1200人)・全部の字が見える(分かれず・隠れず)'),
        (await p.ev(COUNT)) === '約1200人' && (await p.ev(TYPE_TEXT)) === TYPED && (await p.ev(TOTAL)) === 0 && (await p.ev(`getComputedStyle(document.querySelector('.e-y1')).opacity`)) === '1', await p.ev('[window.__c,window.__t]'));
      await p.close();

      // ===== 編集の窓の印 =====
      p = await openPage(br.cdp, url(dA), { still: true });
      await sleep(1500);
      rec(L('編集の窓の印(data-still)がある時: 動かない(終わりの形のまま・書きかえ 0)'), (await p.ev(COUNT)) === '約1200人' && (await p.ev(TOTAL)) === 0 && (await p.ev('window.__c')).length <= 1, await p.ev('[window.__c,window.__t]'));
      await p.close();

      // ===== 外すと落ちる(対照): 見えない字の決まりを抜いた写しでは、「最初は全部ではない」が出ない =====
      p = await openPage(br.cdp, url(dBad));
      await p.waitFor(`${TOTAL}===14`, 6000);
      const first = await p.ev(`[${VISIBLE},${TOTAL}]`);
      rec(L('〔対照〕見えない字の決まりを抜いた写し: 字を分けても見えている(測りが「隠れていない」を見つける)'), first[1] > 0 && first[0] === first[1] || first[1] === 0, first);
      await p.close();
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
  console.log(nbad ? `落ちた項目: ${nbad}` : `全部 ○(${results.length} 項目)`, `/ 絵の場所 ${PICS}`);
  process.exit(nbad ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
