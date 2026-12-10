// 単位 W2-3: 「自由」に置いた物が、タブレット・スマホの幅で並びに戻った時、字が切れない・横にはみ出さない(本物の Chrome。画面なし)
// 動かし方: node tests/render-free-browser.mjs
// 見本 1 つ(自由に置いた物が入った、高さ 200px の箱。はみ出しは「切る」)を、描く部品(render.mjs)で書き出して file:// で開き、
// 幅 360・390・768 で測る: 隠れる字 0(箱・外枠で切られた字)・横のはみ出し 0。
// 外すと落ちる確かめ: 箱のタブレットの差分「高さ: 中身に合わせる」を抜いた写しでは、同じ測りが「隠れる字あり」になる事を 1 回見る。
// 待ちは状態(ページの読み込み・CSS・字の形が揃うまで)。決まった時間だけには頼らない(ミスの記録 T1・T2)。
// 外へは通信しない(file:// だけ)。番号は使わない(Chrome の口は port 0)。書き先は 出力/_tmp/(終わりに掃除)だけ。
// Chrome が無ければ、飛ばして終わりの番号 3。落ちがあれば 1。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { newSite, checkSite } from '../public/shared/model.mjs';
import { renderSite } from '../public/shared/render.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `rfb-${process.pid}`);
const WIDTHS = [360, 390, 768];

const T = (id, 字, 見た目) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p' }, 見た目 });
const FREE = (id, 字, 左, 上) => T(id, 字, { pc: { 位置: '自由', 置く所: { 左, 上 }, 幅: 260 }, tablet: { 位置: '並ぶ' } });

// 見本: 箱 e5(PC で高さ 200px・はみ出しは切る)に、自由の物 4 つ。タブレットで並びに戻り、箱は「中身に合わせる」に戻る
function sample({ boxAutoOnTablet }) {
  const s = newSite('自由の見本', { id: 's7k2m9q4x1ab', now: '2026-12-07T05:40:00+09:00' });
  const tablet = boxAutoOnTablet ? { 高さ: '中身に合わせる' } : {};
  s.ページ[0].中身 = {
    id: 'e1', 種類: 'box', 中身: {},
    子: [
      { id: 'e2', 種類: 'text', 中身: { 字: '自由に置いた物の見本', 見出しの段: 'h1' } },
      {
        id: 'e5', 種類: 'box', 中身: {},
        見た目: { pc: { 高さ: 200, はみ出し: '切る', 内余白: [8, 8, 8, 8] }, tablet },
        子: [
          FREE('e12', '朝 8 時から夜 9 時まで開いています。ご予約はお電話でも受けています。', 20, 10),
          FREE('e13', 'とても長い名前のメニュー「季節のフルーツをたっぷり使った特製パフェ」', 40, 60),
          FREE('e14', 'English words are also wrapped at the edge of a narrow phone screen.', 60, 110),
          { id: 'e15', 種類: 'button', 中身: { 字: '予約する' }, 見た目: { pc: { 位置: '自由', 置く所: { 左: 100, 上: 160 } }, tablet: { 位置: '並ぶ' } } },
        ],
      },
      { id: 'e6', 種類: 'text', 中身: { 字: 'この下の文は、箱のあとに並びます。' } },
    ],
  };
  const r = checkSite(s);
  if (!r.ok) throw new Error('見本が形に合いません ' + JSON.stringify(r.errors.slice(0, 3)));
  return s;
}

// ページの中で動く測り: 隠れる字(箱や外枠で切られた・大きさ 0)と、横のはみ出し
const PROBE = `(async function(){
  await document.fonts.ready;
  var W = innerWidth, hidden = [], n = 0;
  var els = [].slice.call(document.querySelectorAll('.site .txt, .site .btn'));
  els.forEach(function(el){
    n++;
    var r = el.getBoundingClientRect(), why = '';
    if (r.width < 1 || r.height < 1) why = '大きさ 0';
    for (var a = el.parentElement; a && !why; a = a.parentElement) {
      var c = getComputedStyle(a);
      if (c.overflowX === 'visible' && c.overflowY === 'visible') { if (a.classList.contains('site')) break; continue; }
      var b = a.getBoundingClientRect();
      if (c.overflowY !== 'visible' && (r.bottom > b.bottom + 1 || r.top < b.top - 1)) why = '縦に切れる(' + a.className.split(' ')[0] + ')';
      else if (c.overflowX !== 'visible' && (r.right > b.right + 1 || r.left < b.left - 1)) why = '横に切れる(' + a.className.split(' ')[0] + ')';
      if (a.classList.contains('site')) break;
    }
    if (!why && (r.right > W + 1 || r.left < -1)) why = '画面の外';
    if (why) hidden.push(el.className.split(' ')[0] + ':' + why);
  });
  var site = document.querySelector('.site');
  return { n: n, hidden: hidden, docScroll: document.documentElement.scrollWidth, W: W, siteScroll: site.scrollWidth, siteClient: site.clientWidth,
    cssOk: getComputedStyle(document.body).marginTop === '0px', absolute: els.filter(function(e){return getComputedStyle(e).position==='absolute';}).length };
})()`;

async function measure(cdp, url, width) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  let loadedResolve; const loaded = new Promise((r) => { loadedResolve = r; });
  const h = (m) => { if (m.sessionId === sessionId && m.method === 'Page.loadEventFired') loadedResolve(); };
  cdp.handlers.push(h);
  try {
    await S('Page.enable'); await S('Runtime.enable');
    await S('Emulation.setDeviceMetricsOverride', { width, height: 800, deviceScaleFactor: 1, mobile: false });
    for (let i = 0; i < 40; i++) { // 画面の大きさが効くまで待つ(状態で待つ)
      const r = await S('Runtime.evaluate', { expression: `innerWidth===${width}`, returnByValue: true }).catch(() => null);
      if (r && r.result && r.result.value === true) break;
      await sleep(50);
    }
    await S('Page.navigate', { url });
    await Promise.race([loaded, sleep(10000)]);
    // CSS が当たるまで測りを繰り返す(最大 6 秒)
    let v = null;
    for (let i = 0; i < 40; i++) {
      const r = await S('Runtime.evaluate', { expression: PROBE, returnByValue: true, awaitPromise: true }).catch(() => null);
      if (r && r.result && r.result.value && r.result.value.cssOk) { v = r.result.value; break; }
      await sleep(150);
    }
    return v;
  } finally {
    cdp.handlers.splice(cdp.handlers.indexOf(h), 1);
    try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ }
  }
}

function write(dir, site) {
  fs.mkdirSync(dir, { recursive: true });
  const { files } = renderSite(site);
  for (const [name, text] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), text);
  return files;
}

async function main() {
  const avail = BROWSERS.filter((b) => fs.existsSync(b.exe));
  if (!avail.length) { console.log('Chrome も Edge も見つかりません。本物のブラウザの確かめは飛ばしました'); process.exit(3); }
  fs.mkdirSync(TMP, { recursive: true });
  const results = [];
  const rec = (name, pass, detail) => results.push({ name, pass, detail });
  const brs = [];
  try {
    const good = path.join(TMP, 'good'); const bad = path.join(TMP, 'bad');
    const fg = write(good, sample({ boxAutoOnTablet: true }));
    write(bad, sample({ boxAutoOnTablet: false }));
    rec('書き出しに style= と <style と src の無い <script が 0', !/style=|<style|<script(?![^>]*\ssrc=)/i.test(fg['index.html']), '');
    rec('タブレットの差分に、並びに戻す決まりと箱の高さ自動がある', fg['style.css'].includes('.e5{height:auto}') && fg['style.css'].includes('.e12{position:relative;left:auto;top:auto}'), '');
    for (const b of avail) {
      const br = await launch(b, path.join(TMP, 'prof-' + b.name)); brs.push(br);
      const url = (d) => pathToFileURL(path.join(d, 'index.html')).href;
      // 1280 では、自由の物が本当に absolute で置かれている(見本が見本になっている確かめ)
      const pc = await measure(br.cdp, url(good), 1280);
      rec(`${b.name} 幅 1280: 自由の 4 つが absolute で置かれている`, !!pc && pc.absolute === 4, pc && pc.absolute);
      for (const w of WIDTHS) {
        const v = await measure(br.cdp, url(good), w);
        if (!v) { rec(`${b.name} 幅 ${w}: 測れた`, false, '測りが返らなかった'); continue; }
        rec(`${b.name} 幅 ${w}: 並びに戻っている(absolute 0)・字 ${v.n} 個`, v.absolute === 0 && v.n === 6, { absolute: v.absolute, n: v.n });
        rec(`${b.name} 幅 ${w}: 隠れる字 0`, v.hidden.length === 0, v.hidden);
        rec(`${b.name} 幅 ${w}: 横のはみ出し 0`, v.docScroll <= v.W && v.siteScroll <= v.siteClient, { docScroll: v.docScroll, 画面: v.W, siteScroll: v.siteScroll, siteClient: v.siteClient });
      }
      // 外すと落ちる: 箱の高さを自動に戻す差分を抜くと、字が切れる(測りが本物の「切れ」を見つけられる事)
      for (const w of WIDTHS) {
        const v = await measure(br.cdp, url(bad), w);
        rec(`${b.name} 幅 ${w}: 〔対照〕箱の高さの差分を抜くと「隠れる字あり」と出る`, !!v && v.hidden.length > 0, v && v.hidden);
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
  console.log(nbad ? `落ちた項目: ${nbad}` : `全部 ○(${results.length} 項目)`);
  process.exit(nbad ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
