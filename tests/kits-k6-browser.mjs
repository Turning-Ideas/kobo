// 単位 K6-2〜K6-4: 部品・動きのテンプレート(設計書 4-2 の 21〜25。背景の絵 canvas 4 種+見えたら紙吹雪)が、本物の Chrome で動く(画面なし)
// 動かし方: node tests/kits-k6-browser.mjs
// 見本 1 ページを、サーバーの口で作って「書き出し」「下見」し、書き出した物を file:// で開く。
//   背景の絵 4 種(粒=ka・つなぐ点=kb・波=kc・季節の粒=ks)の箱 4 つ(各 1 つ。中に字とボタン)と、見えたら紙吹雪の箱(kf。ページの下の方)。
// 確かめる事:
//   幅 1280: 4 種を種類ごとに撮る(絵は canvas に描かれた画素がある=色の面だけでない)・動いている(絵が変わる)・字より後ろで、中のボタンが本物のクリックで押せる(canvas が上に被らない)
//        見えていない間(ページの下へ送った間)は止まる・窓の大きさを変えると描き直す・紙吹雪は見えたら出て、終わったら全面の canvas が残らず、もう出ない
//   動きを減らす設定: 4 種は止まった 1 枚(2 回見て同じ絵・画素はある)・紙吹雪は出ない
//   JS を切った写し: 色の面(画素 0・箱の背景の色)・隠れる字 0・ボタンが押せる
//   下見(サーバー)と file:// の両方で kits/bg-canvas.js と kits/confetti.js が配られ、描かれる
//   外すと落ちる: 動きを減らす設定を見ない写し(2 本)・見えない間の見張りを外した写し・取り除かない紙吹雪では、測りが本物との違いを見つける
// 待ちは状態(読み込み・画素・絵の変化)。外へは通信しない(127.0.0.1 と file:// だけ)・番号は空き番号(port 0)。
// 書き先: 出力/_tmp/kits-k6/(撮った絵。残す)と 出力/_tmp/k6b-<pid>/(一時。終わりに掃除)だけ。
// Chrome が無ければ飛ばして終わりの番号 3。落ちがあれば 1。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { call } from './e2e-sample.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `k6b-${process.pid}`);
const PICS = path.join(ROOT, '出力', '_tmp', 'kits-k6');

const T = (id, 字, pc, 段 = 'p') => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 }, ...(pc ? { 見た目: { pc } } : {}) });
const BOX = (id, 子, pc) => ({ id, 種類: 'box', 中身: {}, 見た目: { pc }, 子 });
const BTN = (id, 字) => ({ id, 種類: 'button', 中身: { 字 } });
const BG = '#f4f7fb';
const cell = (id, label, extra) => BOX(id, [
  T(`${id}t`, label, { 字の大きさ: 24, 字の色: '#223355' }),
  BTN(`${id}b`, '押す'),
], { 並び: '縦', すき間: 12, 高さ: 240, 内余白: [24, 24, 24, 24], 背景: BG, ...extra });
const KINDS = [
  ['ka', '粒', { 背景の絵: '粒', 背景絵の色2: '#3a86d9', 背景絵の数: 30 }],
  ['kb', 'つなぐ点', { 背景の絵: 'つなぐ点', 背景絵の色2: '#2a9d6f', 背景絵の数: 40 }],
  ['kc', '波', { 背景の絵: '波', 背景絵の色2: '#d9663a', 背景絵の数: 4 }],
  ['ks', '季節の粒', { 背景の絵: '季節の粒', 背景絵の色2: '#e0709a', 背景絵の数: 25, 季節の形: '桜' }],
];
const indexBody = () => BOX('e1', [
  T('h1', 'K6 見本', undefined, 'h1'),
  ...KINDS.map(([id, label, pc]) => cell(id, label, pc)),
  BOX('sp', [], { 高さ: 1500 }),
  cell('kf', '見えたら紙吹雪', { 紙吹雪: '見えたら', 紙吹雪の色: '#cc3366', 紙吹雪の量: '多い' }),
  BOX('sp2', [], { 高さ: 700 }),
], { すき間: 24, 内余白: [20, 20, 20, 20] });
const mustJson = (r, what) => { if (!r.json || r.json.ok === false || r.status >= 300) throw new Error(`${what}に失敗(${r.status}) ${r.buf.toString('utf8').slice(0, 200)}`); return r.json; };
async function buildSite(port) {
  const made = mustJson(await call(port, 'POST', '/api/sites', { json: { 名前: 'K6 見本' } }), '作る');
  const id = made.サイト.id;
  const opened = mustJson(await call(port, 'GET', `/api/sites/${id}`), '開く').サイト;
  const site = { ...opened, ページ: [{ ...opened.ページ[0], 中身: indexBody() }] };
  mustJson(await call(port, 'POST', `/api/sites/${id}/save`, { json: { 元の番号: opened.保存の番号, サイト: site } }), '保存');
  return id;
}

// 外すと落ちる用の写し(出力の下の別の場所。本物の public/kits/ は変えない)
function copyDir(src, dst, patches = {}) {
  fs.mkdirSync(path.join(dst, 'kits'), { recursive: true });
  for (const f of fs.readdirSync(src)) { const s = path.join(src, f); if (fs.statSync(s).isFile()) fs.copyFileSync(s, path.join(dst, f)); }
  for (const f of fs.readdirSync(path.join(src, 'kits'))) {
    const js = fs.readFileSync(path.join(src, 'kits', f), 'utf8');
    const patch = patches[f];
    const out = patch ? patch(js) : js;
    if (patch && out === js) throw new Error(`写しの直しが当たっていません(${f})`);
    fs.writeFileSync(path.join(dst, 'kits', f), out);
  }
}
function noJsCopy(src, dst) { // script の行を抜いた写し(JS が無い形)
  fs.mkdirSync(dst, { recursive: true });
  for (const f of fs.readdirSync(src)) {
    const s = path.join(src, f);
    if (!fs.statSync(s).isFile()) continue;
    let t = fs.readFileSync(s);
    if (f.endsWith('.html')) { const a = t.toString('utf8'); const b = a.replace(/<script[^>]*><\/script>\n?/g, ''); if (a === b) throw new Error('script の行がありません'); t = Buffer.from(b, 'utf8'); }
    fs.writeFileSync(path.join(dst, f), t);
  }
}

async function openPage(cdp, url, { width = 1280, height = 800, reduce = false } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const statuses = [], failed = [], idUrl = new Map(), errors = [];
  let loadedResolve; const loaded = new Promise((r) => { loadedResolve = r; });
  const h = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Page.loadEventFired') loadedResolve();
    else if (m.method === 'Network.requestWillBeSent') idUrl.set(p.requestId, p.request.url);
    else if (m.method === 'Network.responseReceived') statuses.push(`${p.response.status} ${p.response.url.replace(/^http:\/\/127\.0\.0\.1:\d+/, '')}`);
    else if (m.method === 'Network.loadingFailed' && !(idUrl.get(p.requestId) || '').endsWith('/favicon.ico')) failed.push(`${idUrl.get(p.requestId) || '?'} ${p.errorText}`);
    else if (m.method === 'Runtime.exceptionThrown') errors.push(JSON.stringify(p.exceptionDetails && p.exceptionDetails.text));
  };
  cdp.handlers.push(h);
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable');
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
  const save = (name, data) => { fs.mkdirSync(PICS, { recursive: true }); fs.writeFileSync(path.join(PICS, name), Buffer.from(data, 'base64')); };
  const shot = async (sel, name) => { // その箱を、窓の中へ入れて撮る
    await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({block:'center',behavior:'instant'});1`);
    await sleep(120);
    const r = await ev(`(function(){var r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.left,y:r.top,w:r.width,h:r.height}})()`);
    const res = await S('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, r.x - 8), y: Math.max(0, r.y - 8) + await ev('scrollY'), width: r.w + 16, height: r.h + 16, scale: 1 } });
    save(name, res.data);
  };
  const centerOf = (sel) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});e.scrollIntoView({block:'center',behavior:'instant'});var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  const click = async (sel) => {
    const c = await centerOf(sel);
    await S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: c.x, y: c.y, button: 'none', buttons: 0 });
    await S('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', buttons: 1, clickCount: 1 });
    await S('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', buttons: 0, clickCount: 1 });
  };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } };
  const cssReady = await waitFor(`getComputedStyle(document.body).marginTop==='0px'`);
  return { S, ev, waitFor, shot, centerOf, click, close, cssReady, statuses, failed, errors };
}
const CVS = (id) => `document.querySelector('.e-${id} canvas.k6-cv')`;
// 描かれた画素(透明でない点)の数
const PIX = (id) => `(function(){var c=${CVS(id)};var x=c.getContext('2d');var d=x.getImageData(0,0,c.width,c.height).data;var n=0;for(var i=3;i<d.length;i+=4)if(d[i]>0)n++;return n})()`;
// 絵の指紋(絵が変われば変わる)
const HASH = (id) => `(function(){var s=${CVS(id)}.toDataURL();var h=0;for(var i=0;i<s.length;i++)h=(h*31+s.charCodeAt(i))|0;return h})()`;
const READY = (id) => `!!${CVS(id)}&&${CVS(id)}.hasAttribute('data-k6')&&${PIX(id)}>0`;
const RUNNING = `document.getAnimations().filter(function(a){return a.playState==='running'||a.playState==='pending'}).length`;
const CF_N = `document.querySelectorAll('.k6-cf-cv').length`;
// 字とボタンが「いちばん上の物」として見える(canvas に隠れない): 中心の点で最前面の物が、その字・ボタンの中か
const TOPS = (id) => `(function(){var o={};[['t','${id}t'],['b','${id}b']].forEach(function(p){var e=document.querySelector('.e-'+p[1]);e.scrollIntoView({block:'center',behavior:'instant'});var r=e.getBoundingClientRect();var el=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);o[p[0]]=!!el&&(el===e||e.contains(el))});return o})()`;

async function main() {
  const avail = BROWSERS.filter((b) => fs.existsSync(b.exe));
  if (!avail.length) { console.log('Chrome も Edge も見つかりません。本物のブラウザの確かめは飛ばしました'); process.exit(3); }
  fs.mkdirSync(TMP, { recursive: true });
  const results = [];
  const rec = (name, pass, detail) => results.push({ name, pass, detail });
  const brs = [];
  let shotCount = 0;
  let app = null;
  try {
    app = await start({ port: 0, outDir: path.join(TMP, 'out'), backupEveryMs: 0 });
    const id = await buildSite(app.port);
    const ex = await call(app.port, 'POST', `/api/sites/${id}/export`, { json: {} });
    if (ex.status !== 200) throw new Error('書き出せませんでした ' + ex.buf.toString('utf8').slice(0, 200));
    const pv = await call(app.port, 'POST', `/api/sites/${id}/preview`, { json: {} });
    if (pv.status !== 200) throw new Error('下見を作れませんでした ' + pv.buf.toString('utf8').slice(0, 200));
    const dOut = path.join(TMP, 'out', '書き出し', id);
    const files = fs.readdirSync(dOut, { recursive: true }).map(String).sort();
    rec('書き出し: kits/ の下は bg-canvas.js と confetti.js の 2 本だけ・どちらも 8192 バイト以下', JSON.stringify(files.filter((f) => f.startsWith('kits'))) === JSON.stringify(['kits', path.join('kits', 'bg-canvas.js'), path.join('kits', 'confetti.js')])
      && ['bg-canvas.js', 'confetti.js'].every((f) => fs.statSync(path.join(dOut, 'kits', f)).size <= 8192), files);
    const html0 = fs.readFileSync(path.join(dOut, 'index.html'), 'utf8');
    rec('書き出し: style= と <style と src の無い <script と on…= が 0・canvas は背景の絵の数(4)・紙吹雪の印は 1', !/style\s*=|<style|<script(?![^>]*\ssrc=)|<[^>]*\son[a-z]+\s*=/i.test(html0) && (html0.match(/<canvas/g) || []).length === 4 && (html0.match(/class="k6-cf"/g) || []).length === 1, '');
    const dNoJs = path.join(TMP, 'nojs');
    noJsCopy(dOut, dNoJs);
    const BG_STILL = 'var go = visible && !d.hidden && !(reduce && reduce.matches);';
    const dBadBgReduce = path.join(TMP, 'bad-bg-reduce'); const dBadBgSeen = path.join(TMP, 'bad-bg-seen'); const dBadCfReduce = path.join(TMP, 'bad-cf-reduce'); const dBadCfKeep = path.join(TMP, 'bad-cf-keep');
    copyDir(dOut, dBadBgReduce, { 'bg-canvas.js': (js) => js.replace(BG_STILL, 'var go = visible && !d.hidden;') });
    copyDir(dOut, dBadBgSeen, { 'bg-canvas.js': (js) => js.replace(BG_STILL, 'var go = !(reduce && reduce.matches);') });
    copyDir(dOut, dBadCfReduce, { 'confetti.js': (js) => js.replace('if (reduce && reduce.matches) return;', '') });
    copyDir(dOut, dBadCfKeep, { 'confetti.js': (js) => js.replace('cv.parentNode.removeChild(cv);', 'void 0;') });
    const fileUrl = (d, f = 'index.html') => pathToFileURL(path.join(d, f)).href;

    for (const b of avail) {
      const br = await launch(b, path.join(TMP, 'prof-' + b.name)); brs.push(br);
      const L = (s) => `${b.name} 幅 1280: ${s}`;

      // ===== 動く・撮る・押せる =====
      let p = await openPage(br.cdp, fileUrl(dOut));
      rec(L('見本が開き、CSS が当たっている・JS の例外が 0'), p.cssReady && p.errors.length === 0, p.errors);
      for (const [cid, label] of KINDS) {
        // 種類ごとに新しいページ(前のクリックでマウスが次の箱の上に残ると、「乗せた」で止まるため。クリックの前に「動いている」を見る)
        const pk = await openPage(br.cdp, fileUrl(dOut));
        const ready = await pk.waitFor(READY(cid), 8000);
        const info = await pk.ev(`(function(){var c=${CVS(cid)};var box=c.parentNode;var r=c.getBoundingClientRect(),q=box.getBoundingClientRect();var s=getComputedStyle(c);return {w:c.width,cw:c.clientWidth,bw:box.clientWidth,same:Math.abs(r.width-q.width)<2&&Math.abs(r.height-q.height)<2,z:s.zIndex,pe:s.pointerEvents,pos:s.position,aria:c.getAttribute('aria-hidden'),pix:${PIX(cid)}}})()`);
        rec(L(`${label}: kits/bg-canvas.js が動き、canvas に画素が描かれている(色の面だけでない)・箱いっぱい・読み上げない`), ready && info.pix > 50 && info.same && info.aria === 'true' && info.w === info.cw, info);
        rec(L(`${label}: 字より後ろ(z-index -1)で押すのを邪魔しない(pointer-events:none)`), info.z === '-1' && info.pe === 'none' && info.pos === 'absolute', [info.z, info.pe, info.pos]);
        const tops = await pk.ev(TOPS(cid));
        rec(L(`${label}: 字とボタンの中心で、いちばん上の物が字・ボタン自身(canvas が被っていない)`), tops.t && tops.b, tops);
        const h0 = await pk.ev(HASH(cid));
        rec(L(`${label}: 動いている(絵が変わる)`), await pk.waitFor(`${HASH(cid)}!==${h0}`, 5000), { h0 });
        await pk.shot(`.e-${cid}`, `1280-${label}.png`); shotCount++;
        // 本物のクリックでボタンが押せる(押すと、ボタンにキーの的が移る)
        await pk.click(`.e-${cid}b`);
        rec(L(`${label}: 中のボタンを本物のクリックで押せる(キーの的がボタンへ)`), await pk.waitFor(`document.activeElement===document.querySelector('.e-${cid}b')`, 2000), '');
        await pk.close();
      }
      // 見えていない間は止まる(ページの下へ送ると、上の箱の絵は変わらない)
      await p.close();
      p = await openPage(br.cdp, fileUrl(dOut)); // 新しいページ(5 秒の数えが、まだ始まっていない)
      await p.ev(`window.scrollTo(0, document.documentElement.scrollHeight);1`);
      await sleep(300);
      const off1 = await p.ev(HASH('kb'));
      await sleep(900);
      rec(L('見えていない間は止まる(ページの下へ送ると、上の箱の絵が変わらない)'), (await p.ev(HASH('kb'))) === off1, { off1 });
      await p.ev(`${CVS('kb')}.scrollIntoView({block:'center',behavior:'instant'});1`);
      rec(L('見えたらまた動く(戻すと、絵が変わる)'), await p.waitFor(`${HASH('kb')}!==${off1}`, 5000), '');
      // 止まったらもう動かない: 見えたまま 5 秒たつと止まり、そのあと隠して戻しても動かない
      await sleep(5600);
      const st1 = await p.ev(HASH('kb'));
      await sleep(800);
      rec(L('5 秒たつと止まる(見えたまま 5.6 秒のあと、0.8 秒で絵が変わらない)'), (await p.ev(HASH('kb'))) === st1, { st1 });
      await p.ev(`window.scrollTo(0, document.documentElement.scrollHeight);1`);
      await sleep(300);
      await p.ev(`${CVS('kb')}.scrollIntoView({block:'center',behavior:'instant'});1`);
      await sleep(900);
      rec(L('止まったあとは、隠して戻しても、もう動かない'), (await p.ev(HASH('kb'))) === st1, { st1 });
      // 触ると止まる: 別のページで、押す前は動いていて、押したあとは動かない
      const pt = await openPage(br.cdp, fileUrl(dOut));
      await pt.waitFor(READY('kc'), 8000);
      await pt.ev(`${CVS('kc')}.scrollIntoView({block:'center',behavior:'instant'});1`);
      const h1 = await pt.ev(HASH('kc'));
      const moving = await pt.waitFor(`${HASH('kc')}!==${h1}`, 3000);
      await pt.click('.e-kcb');
      const tc1 = await pt.ev(HASH('kc'));
      await sleep(700);
      rec(L('触ると止まる(押す前は動いていて、押したあとは絵が変わらない)'), moving && (await pt.ev(HASH('kc'))) === tc1, { moving });
      await pt.close();
      // 窓の大きさを変えると描き直す
      const w0 = await p.ev(`${CVS('ka')}.clientWidth`);
      await p.S('Emulation.setDeviceMetricsOverride', { width: 900, height: 800, deviceScaleFactor: 1, mobile: false });
      rec(L('窓の大きさが変わると描き直す(canvas の幅が新しい箱の幅に合い、画素がある)'), await p.waitFor(`${CVS('ka')}.clientWidth!==${w0}&&${CVS('ka')}.width===${CVS('ka')}.clientWidth&&${PIX('ka')}>0`, 5000), { 前: w0, 後: await p.ev(`[${CVS('ka')}.clientWidth,${CVS('ka')}.width]`) });
      await p.S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
      await p.close();

      // ===== 紙吹雪: 見えたら 1 回・終わったら残らない・押すのを邪魔しない =====
      p = await openPage(br.cdp, fileUrl(dOut));
      await sleep(600);
      rec(L('紙吹雪: 見えるまでは出ない(全面の canvas が 0)'), (await p.ev(CF_N)) === 0, await p.ev(CF_N));
      await p.ev(`document.querySelector('.e-kf').scrollIntoView({block:'center',behavior:'instant'});1`);
      const shown = await p.waitFor(`${CF_N}===1`, 4000);
      const cf = shown ? await p.ev(`(function(){var c=document.querySelector('.k6-cf-cv');var s=getComputedStyle(c);var x=c.getContext('2d');var d=x.getImageData(0,0,c.width,c.height).data;var n=0;for(var i=3;i<d.length;i+=4)if(d[i]>0)n++;var top=document.elementFromPoint(300,300);return {pos:s.position,pe:s.pointerEvents,aria:c.getAttribute('aria-hidden'),w:c.width,iw:innerWidth,pix:n,topIsCanvas:top===c}})()`) : null;
      rec(L('紙吹雪: 見えたら全面の canvas が 1 つ出る(固定・読み上げない・押すのを邪魔しない=pointer-events:none)・紙が描かれている'), shown && cf.pos === 'fixed' && cf.pe === 'none' && cf.aria === 'true' && cf.w === cf.iw, cf);
      if (shown) { await sleep(900); await p.shot('.e-kf', '1280-紙吹雪-出ている.png'); shotCount++; }
      rec(L('紙吹雪: 数秒で終わり、全面の canvas が残らない(取り除かれる)'), await p.waitFor(`${CF_N}===0`, 9000), await p.ev(CF_N));
      await p.ev(`window.scrollTo(0,0);1`); await sleep(400);
      await p.ev(`document.querySelector('.e-kf').scrollIntoView({block:'center',behavior:'instant'});1`);
      await sleep(1200);
      rec(L('紙吹雪: 1 回だけ(もう一度見えても、出ない)'), (await p.ev(CF_N)) === 0, await p.ev(CF_N));
      const clickBtn = await (async () => { await p.click('.e-kfb'); return p.waitFor(`document.activeElement===document.querySelector('.e-kfb')`, 2000); })();
      rec(L('紙吹雪の箱の中のボタンも押せる'), clickBtn, '');
      await p.close();
      // 〔対照〕取り除かない写し: 終わっても全面の canvas が残る(測りが違いを見つける)
      p = await openPage(br.cdp, fileUrl(dBadCfKeep));
      await p.ev(`document.querySelector('.e-kf').scrollIntoView({block:'center',behavior:'instant'});1`);
      await p.waitFor(`${CF_N}===1`, 4000);
      await sleep(5200);
      rec(L('〔対照〕取り除かない写し: 終わっても全面の canvas が残る(測りが本物を見つける)'), (await p.ev(CF_N)) === 1, await p.ev(CF_N));
      await p.close();

      // ===== 動きを減らす設定 =====
      for (const [dir, expectStill] of [[dOut, true], [dBadBgReduce, false]]) {
        p = await openPage(br.cdp, fileUrl(dir), { reduce: true });
        const ready = await p.waitFor(`${READY('ka')}&&${READY('kb')}&&${READY('kc')}&&${READY('ks')}`, 8000);
        if (expectStill) {
          const a = await Promise.all(KINDS.map(([cid]) => p.ev(HASH(cid))));
          await sleep(1300);
          const bb = await Promise.all(KINDS.map(([cid]) => p.ev(HASH(cid))));
          const pix = await Promise.all(KINDS.map(([cid]) => p.ev(PIX(cid))));
          rec(L('動きを減らす設定: 4 種とも止まった 1 枚(画素がある・1.3 秒あけて 2 回見て同じ絵)・動いている animation が 0'), ready && a.every((x, i) => x === bb[i]) && pix.every((n) => n > 50) && (await p.ev(RUNNING)) === 0, { a, bb, pix });
          await p.shot('.e-kb', '1280-動きを減らす-つなぐ点.png'); shotCount++;
          await p.ev(`document.querySelector('.e-kf').scrollIntoView({block:'center',behavior:'instant'});1`);
          await sleep(1500);
          rec(L('動きを減らす設定: 紙吹雪は出ない(見えても全面の canvas が 0)'), (await p.ev(CF_N)) === 0, await p.ev(CF_N));
        } else {
          const h0 = await p.ev(HASH('kb'));
          rec(L('〔対照〕動きを減らす設定を見ない写し: 減らす設定でも絵が動く(測りが本物を見つける)'), await p.waitFor(`${HASH('kb')}!==${h0}`, 5000), '');
        }
        await p.close();
      }
      p = await openPage(br.cdp, fileUrl(dBadCfReduce), { reduce: true });
      await p.ev(`document.querySelector('.e-kf').scrollIntoView({block:'center',behavior:'instant'});1`);
      rec(L('〔対照〕動きを減らす設定を見ない紙吹雪の写し: 減らす設定でも出る(測りが本物を見つける)'), await p.waitFor(`${CF_N}===1`, 4000), '');
      await p.close();
      // 〔対照〕見えない間の見張りを外した写し: ページの下にいても、上の絵が動き続ける
      p = await openPage(br.cdp, fileUrl(dBadBgSeen));
      await p.waitFor(READY('kb'), 8000);
      await p.ev(`window.scrollTo(0, document.documentElement.scrollHeight);1`);
      await sleep(400);
      const o1 = await p.ev(HASH('kb'));
      rec(L('〔対照〕見えない間の見張りを外した写し: 下へ送っても上の絵が動き続ける(測りが本物を見つける)'), await p.waitFor(`${HASH('kb')}!==${o1}`, 4000), '');
      await p.close();

      // ===== JS を切っても(script の行を抜いた写し) =====
      p = await openPage(br.cdp, fileUrl(dNoJs));
      const stat = await p.ev(`[document.querySelectorAll('script').length, document.querySelectorAll('canvas.k6-cv').length]`);
      rec(L('JS が動いていない(script が 0・canvas の置き場は 4)'), p.cssReady && stat[0] === 0 && stat[1] === 4, stat);
      await sleep(400);
      for (const [cid, label] of KINDS) {
        const o = await p.ev(`(function(){var box=document.querySelector('.e-${cid}');var s=getComputedStyle(box);return {bg:s.backgroundColor,pix:${PIX(cid)},data:${CVS(cid)}.hasAttribute('data-k6')}})()`);
        const tops = await p.ev(TOPS(cid));
        rec(L(`JS なし ${label}: 色の面(箱の背景 #f4f7fb のまま・canvas は空)・隠れる字 0(字もボタンも見える)`), o.bg === 'rgb(244, 247, 251)' && o.pix === 0 && !o.data && tops.t && tops.b, { o, tops });
        if (cid === 'ka') { await p.shot('.e-ka', '1280-JSなし-色の面.png'); shotCount++; }
        await p.click(`.e-${cid}b`);
        rec(L(`JS なし ${label}: ボタンが押せる`), await p.waitFor(`document.activeElement===document.querySelector('.e-${cid}b')`, 2000), '');
      }
      await p.close();

      // ===== 下見(サーバー)と file:// の両方で、2 本の JS が配られ動く =====
      const base = `http://127.0.0.1:${app.port}/preview/${id}/`;
      for (const [label, url] of [['下見(サーバー)', base], ['file://', fileUrl(dOut)]]) {
        p = await openPage(br.cdp, url);
        const ok2 = await p.waitFor(READY('ka'), 8000);
        await p.ev(`document.querySelector('.e-kf').scrollIntoView({block:'center',behavior:'instant'});1`);
        const cfShown = await p.waitFor(`${CF_N}===1`, 4000);
        const js = p.statuses.filter((s) => /kits\/(bg-canvas|confetti)\.js/.test(s));
        const bad = p.failed.filter((x) => !/favicon/.test(x));
        rec(`${b.name} ${label}: kits/bg-canvas.js と kits/confetti.js が読まれ・背景が描かれ・紙吹雪が出て・読めない物が 0`,
          p.cssReady && ok2 && cfShown && bad.length === 0 && (label === 'file://' || (js.length === 2 && js.every((s) => s.startsWith('200 ')))), { 読んだ: js, 失敗: bad, 描かれた: ok2, 紙吹雪: cfShown });
        await p.close();
      }
    }
  } finally {
    for (const br of brs) await closeBrowser(br);
    await sleep(1500);
    if (app) await app.stop();
    for (let i = 0; i < 4; i++) { try { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 1000 }); break; } catch (e) { if (i === 3) console.log('掃除できませんでした: ' + e.message); await sleep(500); } }
  }
  let nbad = 0;
  console.log(`ブラウザ:${avail.map((b) => b.name).join('・')}`);
  for (const r of results) {
    console.log(`${r.pass ? '○' : '×'} ${r.name}${r.pass ? '' : '  → ' + JSON.stringify(r.detail)}`);
    if (!r.pass) nbad++;
  }
  const pics = fs.existsSync(PICS) ? fs.readdirSync(PICS) : [];
  const last = { name: `撮った絵の数(4 種 + 紙吹雪 + 動きを減らす + JS なし = ${KINDS.length + 3})`, pass: shotCount === (KINDS.length + 3) * avail.length && pics.length >= KINDS.length + 3, detail: { 撮った数: shotCount, ファイル: pics.length } };
  console.log(`${last.pass ? '○' : '×'} ${last.name}${last.pass ? '' : '  → ' + JSON.stringify(last.detail)}`);
  if (!last.pass) nbad++;
  console.log(nbad ? `落ちた項目: ${nbad}` : `全部 ○(${results.length + 1} 項目)`, `/ 絵の場所 ${PICS}`);
  process.exit(nbad ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
