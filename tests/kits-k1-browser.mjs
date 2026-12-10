// 単位 K1-3: 部品・動きのテンプレート(設計書 4-2 の 1〜5)が、本物の Chrome・幅 1280 で動く(画面なし)
// 動かし方: node tests/kits-k1-browser.mjs
// 見本 2 つを描く部品で書き出して file:// で開く:
//   見本 A(さわる物): 浮く・ズーム・裏返す・枠が回る / へこむ・光る・波紋 / 絵のズーム・傾き。マウスを重ねる・押して、見た目の変わりと animation を数える
//   見本 B(出てくる物): ぼかしから・回りながら・順番に出す。画面の外に置き、スクロールで見えた時の変わりを見る
// 確かめる事:
//   ふつうの設定: さわると決まった変わりが出る(浮く=上へ・ズーム=大きく・裏返す=手前が裏返る・枠が回る=animation が走る・へこむ・光る=影・波紋=animation・絵のズーム・傾き)
//   編集の窓の印(html[data-still])がある間は、さわっても変わらない
//   「動きを減らす」設定: 全部さわっても、動いている animation と transition が 0・出てくる物は最初から見える
//   外すと落ちる: 「動きを減らす」の決まりを CSS から抜いた写しでは、同じ測りが「animation あり」と出る
// 待ちは状態(読み込み・見えた印・:hover)。外へは通信しない(file:// だけ)・番号は使わない(Chrome の口は port 0)。
// 書き先: 出力/_tmp/kits-k1/(撮った絵。残す)と 出力/_tmp/k1b-<pid>/(一時。終わりに掃除)だけ。
// Chrome が無ければ飛ばして終わりの番号 3。落ちがあれば 1。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { newSite, checkSite } from '../public/shared/model.mjs';
import { renderSite } from '../public/shared/render.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `k1b-${process.pid}`);
const PICS = path.join(ROOT, '出力', '_tmp', 'kits-k1');
const NOW = '2026-12-08T09:00:00+09:00';

// ---------- 見本の絵(PNG を自分で作る。外から取らない) ----------
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) { c = (crc ^ buf[n]) & 0xff; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crc = (crc >>> 8) ^ c; }
  return (crc ^ 0xffffffff) >>> 0;
}
function png(w, h) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = y * (w * 3 + 1); raw[o] = 0; raw[o + 1 + x * 3] = (x * 255 / w) | 0; raw[o + 2 + x * 3] = (y * 255 / h) | 0; raw[o + 3 + x * 3] = 160; }
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
const PNG = png(200, 120);

// ---------- 見本のサイト ----------
const T = (id, 字) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p' } });
const ROOTBOX = (子) => ({ id: 'e1', 種類: 'box', 中身: {}, 見た目: { pc: { すき間: 24, 内余白: [20, 20, 20, 20] } }, 子 });
const CARD = (id, 字, pc, 子) => ({ id, 種類: 'box', 中身: {}, 見た目: { pc: { 幅: 300, 高さ: 100, 内余白: [12, 12, 12, 12], 背景: '#eef3fb', ...pc } }, 子: 子 || [T(`${id}t`, 字)] });
const BTN = (id, pc) => ({ id, 種類: 'button', 中身: { 字: id }, 見た目: { pc: { 幅: 200, ...pc } } });
const IMG = (id, pc) => ({ id, 種類: 'image', 中身: { 絵: 'a1b2c3d4e5f6', 説明: '見本の絵' }, 見た目: { pc: { 幅: 200, ...pc } } });
const ASSET = { id: 'a1b2c3d4e5f6', ファイル: 'a1b2c3d4e5f6.png', 種類: 'image/png', 横: 200, 縦: 120, バイト: PNG.length, 元の名前: 'k1.png', 隠す: false, 向き: 1 };

function siteA() {
  const s = newSite('K1 さわる見本', { id: 's7k2m9q4x1ab', now: NOW });
  s.絵 = [ASSET];
  s.ページ[0].中身 = ROOTBOX([
    T('h1', 'K1 さわる見本'),
    CARD('c1', '浮く', { さわると: '浮く', 枠の色: '#cc3366' }),
    CARD('c2', 'ズーム', { さわると: 'ズーム', 枠の色: '#cc3366' }),
    CARD('c3', '', { さわると: '裏返す', 枠の色: '#cc3366' }, [T('c3f', '表の面'), T('c3b', '裏の面')]),
    CARD('c4', '枠が回る', { さわると: '枠が回る', 枠の色: '#cc3366', さわる速さ: '速い' }),
    BTN('b1', { ボタンのさわり方: 'へこむ' }),
    BTN('b2', { ボタンのさわり方: '光る', 光の色: '#33aa77' }),
    BTN('b3', { ボタンのさわり方: '波紋', 光の色: '#ffcc00' }),
    IMG('i1', { 絵のさわり方: 'ズーム', 絵の強さ: '強い' }),
    IMG('i2', { 絵のさわり方: '傾き', 絵の強さ: '強い' }),
  ]);
  return s;
}
function siteB() {
  const s = newSite('K1 出てくる見本', { id: 's7k2m9q4x1ab', now: NOW });
  const R = (id, 動き, 子) => ({ id, 種類: 'box', 中身: {}, 見た目: { pc: { 内余白: [8, 8, 8, 8] } }, 動き, 子: 子 || [T(`${id}t`, id)] });
  s.ページ[0].中身 = ROOTBOX([
    T('h1', 'K1 出てくる見本'),
    { id: 'sp', 種類: 'box', 中身: {}, 見た目: { pc: { 高さ: 1200 } }, 子: [] }, // 画面の外へ押し出す余白
    R('r1', { 出てくる: 'ぼかしから', 時間: 400 }),
    R('r2', { 出てくる: '回りながら', 時間: 400 }),
    R('r3', { 出てくる: '下から', 時間: 500, 順番: 300 }, [T('r3a', '1 つめ'), T('r3b', '2 つめ'), T('r3c', '3 つめ')]),
    { id: 'sp2', 種類: 'box', 中身: {}, 見た目: { pc: { 高さ: 600 } }, 子: [] },
  ]);
  return s;
}

function write(dir, site, { stripReduce = false } = {}) {
  fs.mkdirSync(path.join(dir, 'img'), { recursive: true });
  const r = checkSite(site);
  if (!r.ok) throw new Error('見本が形に合いません ' + JSON.stringify(r.errors.slice(0, 3)));
  const { files } = renderSite(site);
  for (const [name, text] of Object.entries(files)) {
    let t = text;
    if (stripReduce && name === 'style.css') { // 外すと落ちる用: 「動きを減らす」の塊を抜いた写し
      const i = t.indexOf('@media (prefers-reduced-motion:reduce){');
      if (i >= 0) { const j = t.indexOf('\n}', i); t = t.slice(0, i) + t.slice(j + 2); }
      t = t.split('@media (prefers-reduced-motion:no-preference){').join('@media all{'); // 「動きを減らす設定の時は当てない」の囲いも外す
    }
    fs.writeFileSync(path.join(dir, name), t);
  }
  fs.writeFileSync(path.join(dir, 'img', ASSET.ファイル), PNG);
  fs.copyFileSync(path.join(ROOT, 'public', 'shared', 'motion.js'), path.join(dir, 'motion.js'));
  return files;
}

// ---------- ブラウザの道具 ----------
async function openPage(cdp, url, { width = 1280, height = 2000, reduce = false } = {}) {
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
  const mouse = (type, x, y) => S('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: type === 'mouseMoved' ? 0 : 1 });
  const center = (id) => ev(`(function(){var r=document.querySelector('.e-${id}').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
  const shot = async (name) => {
    fs.mkdirSync(PICS, { recursive: true });
    const r = await S('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(PICS, name), Buffer.from(r.data, 'base64'));
  };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } };
  const cssReady = await waitFor(`getComputedStyle(document.body).marginTop==='0px'`);
  return { S, ev, waitFor, mouse, center, shot, close, cssReady };
}
// 動いている animation と transition の名前(動いていないものは数えない)
const RUNNING_FN = `function(){return document.getAnimations().filter(function(a){return a.playState==='running'||a.playState==='pending'}).map(function(a){return a.animationName||('transition:'+a.transitionProperty)})}`;
const RUNNING = `(${RUNNING_FN})()`;
const CS = (id, prop) => `getComputedStyle(document.querySelector('.e-${id}')).${prop}`;
const frames = `new Promise(function(r){requestAnimationFrame(function(){requestAnimationFrame(r)})})`;

async function hover(p, id) {
  const [x, y] = await p.center(id);
  await p.mouse('mouseMoved', x, y);
  await p.waitFor(`document.querySelector('.e-${id}').matches(':hover')`);
  await p.ev(frames);
}
async function away(p) { await p.mouse('mouseMoved', 2, 2); await p.waitFor(`!document.querySelector(':hover') || document.querySelector(':hover')===document.documentElement || document.querySelector(':hover')===document.body`); await p.ev(frames); }
async function press(p, id) {
  const [x, y] = await p.center(id);
  await p.mouse('mouseMoved', x, y);
  await p.mouse('mousePressed', x, y);
  await p.waitFor(`document.querySelector('.e-${id}').matches(':active')`);
  await p.ev(frames);
  return [x, y];
}
const release = (p, [x, y]) => p.mouse('mouseReleased', x, y);
const num = (m) => (/^matrix(3d)?\(/.test(m) ? m.replace(/^matrix(3d)?\(|\)$/g, '').split(',').map(Number) : null);

async function main() {
  const avail = BROWSERS.filter((b) => fs.existsSync(b.exe));
  if (!avail.length) { console.log('Chrome も Edge も見つかりません。本物のブラウザの確かめは飛ばしました'); process.exit(3); }
  fs.mkdirSync(TMP, { recursive: true });
  const results = [];
  const rec = (name, pass, detail) => results.push({ name, pass, detail });
  const brs = [];
  try {
    const dA = path.join(TMP, 'a'); const dB = path.join(TMP, 'b'); const dAbad = path.join(TMP, 'a-bad'); const dBbad = path.join(TMP, 'b-bad');
    const fa = write(dA, siteA()); const fb = write(dB, siteB());
    write(dAbad, siteA(), { stripReduce: true }); write(dBbad, siteB(), { stripReduce: true });
    for (const [n, f] of [['A', fa], ['B', fb]]) {
      const h = f['index.html'];
      rec(`見本 ${n}: 書き出しに style= と <style と src の無い <script と on…= が 0`, !/style\s*=|<style|<script(?![^>]*\ssrc=)|<[^>]*\son[a-z]+\s*=/i.test(h), '');
    }
    rec('見本 A の style.css に !important が 0・< が 0', !/!important|</.test(fa['style.css']), '');
    const url = (d) => pathToFileURL(path.join(d, 'index.html')).href;
    for (const b of avail) {
      const br = await launch(b, path.join(TMP, 'prof-' + b.name)); brs.push(br);
      const L = (s) => `${b.name} 幅 1280: ${s}`;

      // ===== 見本 A: ふつうの設定 =====
      let p = await openPage(br.cdp, url(dA));
      rec(L('見本 A が開き、CSS が当たっている'), p.cssReady, '');
      rec(L('さわる前: 動いている animation は 0'), (await p.ev(RUNNING)).length === 0, await p.ev(RUNNING));
      await p.shot('A-1280-はじめ.png');

      await hover(p, 'c1');
      let m = num(await p.ev(CS('c1', 'transform')));
      rec(L('浮く: 重ねると上へ 6px(transform の y = -6)'), await p.waitFor(`${CS('c1', 'transform')}==='matrix(1, 0, 0, 1, 0, -6)'`), m);
      await p.shot('A-1280-浮く.png'); await away(p);

      await hover(p, 'c2');
      rec(L('ズーム: 重ねると 1.05 倍(カード)'), await p.waitFor(`${CS('c2', 'transform')}==='matrix(1.05, 0, 0, 1.05, 0, 0)'`), await p.ev(CS('c2', 'transform')));
      await p.shot('A-1280-ズーム.png'); await away(p);

      const before = await p.ev(CS('c3f', 'transform'));
      await hover(p, 'c3');
      const flipped = await p.waitFor(`(function(){var m=${CS('c3f', 'transform')};return m!=='none' && /matrix3d/.test(m) && Math.abs(Number(m.replace(/^matrix3d\\(|\\)$/g,'').split(',')[0])+1)<0.01})()`);
      rec(L('裏返す: 重ねると、手前の面が裏返る(x 方向が -1)・重ねる前は none'), flipped && before === 'none', { before, after: await p.ev(CS('c3f', 'transform')) });
      rec(L('裏返す: 重ねると、裏の面がまっすぐ(180 度→360 度)になる'), await p.waitFor(`(function(){var m=${CS('c3b', 'transform')};if(m==='none')return true;var a=m.replace(/^matrix3d\\(|^matrix\\(|\\)$/g,'').split(',').map(Number);return Math.abs(a[0]-1)<0.01})()`), await p.ev(CS('c3b', 'transform')));
      await p.shot('A-1280-裏返す.png'); await away(p);

      await hover(p, 'c4');
      const ring = await p.ev(RUNNING);
      rec(L('枠が回る: 重ねると animation(k1-ring-…)が走る'), ring.some((n) => /^k1-ring-/.test(n)), ring);
      await p.shot('A-1280-枠が回る.png'); await away(p);
      rec(L('枠が回る: 離すと、animation が止まる'), await p.waitFor(`${RUNNING}.filter(function(n){return /^k1-ring-/.test(n)}).length===0`), await p.ev(RUNNING));

      let pos = await press(p, 'b1');
      rec(L('へこむ: 押している間は 0.94 倍'), await p.waitFor(`${CS('b1', 'transform')}==='matrix(0.94, 0, 0, 0.94, 0, 0)'`), await p.ev(CS('b1', 'transform')));
      await p.shot('A-1280-へこむ.png'); await release(p, pos); await away(p);

      await hover(p, 'b2');
      rec(L('光る: 重ねると、光の色(#33aa77)の影がつく'), await p.waitFor(`${CS('b2', 'boxShadow')}.indexOf('rgb(51, 170, 119)')>=0`), await p.ev(CS('b2', 'boxShadow')));
      await p.shot('A-1280-光る.png'); await away(p);

      pos = await press(p, 'b3');
      const rip = await p.ev(RUNNING);
      rec(L('波紋: 押すと animation(k1-ripple-…)が走り、背景の円が大きくなる'), rip.some((n) => /^k1-ripple-/.test(n)), rip);
      await p.shot('A-1280-波紋.png'); await release(p, pos); await away(p);

      await hover(p, 'i1');
      rec(L('絵のズーム(強い): 重ねると 1.15 倍'), await p.waitFor(`${CS('i1', 'transform')}==='matrix(1.15, 0, 0, 1.15, 0, 0)'`), await p.ev(CS('i1', 'transform')));
      await p.shot('A-1280-絵のズーム.png'); await away(p);
      await hover(p, 'i2');
      rec(L('絵の傾き(強い): 重ねると、傾く(matrix3d)'), await p.waitFor(`/matrix3d/.test(${CS('i2', 'transform')})`), await p.ev(CS('i2', 'transform')));
      await p.shot('A-1280-絵の傾き.png'); await away(p);

      // 編集の窓の印がある間は、さわっても変わらない
      await p.ev(`document.documentElement.setAttribute('data-still','1');1`);
      await hover(p, 'c1');
      rec(L('編集の窓の印(data-still)があると、浮かない'), (await p.ev(CS('c1', 'transform'))) === 'none', await p.ev(CS('c1', 'transform')));
      await away(p);
      await hover(p, 'c4');
      rec(L('編集の窓の印があると、枠は回らない'), !(await p.ev(RUNNING)).some((n) => /^k1-ring-/.test(n)), await p.ev(RUNNING));
      await away(p);
      await p.close();

      // ===== 見本 A: 動きを減らす設定 =====
      for (const [label, dir, expectZero] of [['', dA, true], ['〔対照〕「動きを減らす」の決まりを抜いた写し: ', dAbad, false]]) {
        p = await openPage(br.cdp, url(dir), { reduce: true });
        let worst = []; let n = 0;
        for (const id of ['c1', 'c2', 'c3', 'c4', 'b2', 'i1', 'i2']) {
          await hover(p, id);
          const r = await p.ev(RUNNING);
          if (r.length) worst.push(`${id}:${r.join('+')}`);
          n++;
        }
        for (const id of ['b1', 'b3']) {
          pos = await press(p, id);
          const r = await p.ev(RUNNING);
          if (r.length) worst.push(`${id}:${r.join('+')}`);
          await release(p, pos); await away(p); n++;
        }
        if (expectZero) {
          rec(L(`動きを減らす設定: ${n} 個さわっても、動いている animation と transition が 0`), p.cssReady && worst.length === 0, worst);
          await hover(p, 'c1'); await p.shot('A-1280-動きを減らす.png');
        } else {
          rec(L(`${label}動いている animation が出る(測りが本物を見つける)`), worst.length > 0, worst);
        }
        await p.close();
      }

      // ===== 見本 B: 出てくる =====
      for (const [reduce, dir] of [[false, dB], [true, dB], [true, dBbad]]) {
        p = await openPage(br.cdp, url(dir), { reduce, height: 800 });
        const tag = `${reduce ? '動きを減らす設定' : 'ふつうの設定'}${dir === dBbad ? '〔対照・決まりを抜いた写し〕' : ''}`;
        if (!reduce) {
          await p.waitFor(`document.documentElement.classList.contains('m-on')`);
          // m-on の印が付くと、見えない状態へ変わる途中の時間がある。変わり終わるのを状態で待つ
          rec(L(`${tag}: 画面の外では、ぼかして(blur)見えない(opacity 0)`), await p.waitFor(`${CS('r1', 'filter')}==='blur(8px)' && ${CS('r1', 'opacity')}==='0'`), await p.ev(CS('r1', 'filter')));
          rec(L(`${tag}: 回りながら: 回って(transform)見えない`), await p.waitFor(`/matrix/.test(${CS('r2', 'transform')}) && ${CS('r2', 'opacity')}==='0'`), await p.ev(CS('r2', 'transform')));
          rec(L(`${tag}: 順番: 箱は出さず、子が 3 つとも見えない`), (await p.ev(CS('r3', 'opacity'))) === '1' && await p.waitFor(`['r3a','r3b','r3c'].every(function(i){return getComputedStyle(document.querySelector('.e-'+i)).opacity==='0'})`), '');
          await p.ev(`document.querySelector('.e-r1').scrollIntoView({block:'center'});1`);
          rec(L(`${tag}: ぼかしから: 見えると、ぼかしが取れて見える`), await p.waitFor(`${CS('r1', 'opacity')}==='1' && ${CS('r1', 'filter')}==='none'`), await p.ev(CS('r1', 'filter')));
          rec(L(`${tag}: 回りながら: 見えると、まっすぐになる`), await p.waitFor(`${CS('r2', 'opacity')}==='1' && ${CS('r2', 'transform')}==='none'`), await p.ev(CS('r2', 'transform')));
          await p.ev(`document.querySelector('.e-r3').scrollIntoView({block:'center'});1`);
          await p.waitFor(`document.querySelector('.e-r3').classList.contains('m-seen')`);
          // 1 つめが見え始めた時、3 つめ(遅れ 600ms)は、まだ見えない
          const seq = await p.waitFor(`parseFloat(${CS('r3a', 'opacity')})>0.05`);
          const c3 = parseFloat(await p.ev(CS('r3c', 'opacity')));
          rec(L(`${tag}: 順番: 1 つめが見え始めた時、3 つめはまだ見えない`), seq && c3 < 0.05, { 三つめ: c3 });
          rec(L(`${tag}: 順番: 最後は 3 つとも見える`), await p.waitFor(`['r3a','r3b','r3c'].every(function(i){return getComputedStyle(document.querySelector('.e-'+i)).opacity==='1'})`, 8000), '');
          await p.shot('B-1280-出てきた.png');
        } else {
          const fullShow = (await p.ev(CS('r1', 'opacity'))) === '1' && (await p.ev(CS('r1', 'filter'))) === 'none' && (await p.ev(CS('r2', 'transform'))) === 'none' &&
            (await p.ev(`['r3a','r3b','r3c'].every(function(i){return getComputedStyle(document.querySelector('.e-'+i)).opacity==='1'})`));
          const mon = await p.ev(`document.documentElement.classList.contains('m-on')`);
          if (dir === dB) {
            rec(L(`${tag}: 最初から全部見える(ぼかし・回転・順番の遅れが無い)・動いている animation 0`), fullShow && !mon && (await p.ev(RUNNING)).length === 0, { fullShow, mon });
            await p.ev(`document.querySelector('.e-r3').scrollIntoView({block:'center'});1`);
            await p.ev(frames);
            await p.shot('B-1280-動きを減らす.png');
          } else {
            // 対照: m-on の印を強制して、「減らす」の決まりが無いと隠れたままになる事を見る(測りが本物を見つける)
            await p.ev(`document.documentElement.classList.add('m-on');1`);
            await p.ev(frames);
            const hidden = await p.waitFor(`parseFloat(${CS('r3a', 'opacity')})<0.5`, 3000);
            rec(L(`${tag}: 隠れる物が出る(測りが本物を見つける)`), hidden, '');
          }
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
  const pics = fs.existsSync(PICS) ? fs.readdirSync(PICS).filter((f) => f.endsWith('.png')).length : 0;
  console.log(nbad ? `落ちた項目: ${nbad}` : `全部 ○(${results.length} 項目)`, `/ 撮った絵 ${pics} 枚(${PICS})`);
  process.exit(nbad ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
