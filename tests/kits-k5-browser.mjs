// 単位 K5-3・K5-4: 部品・動きのテンプレート(設計書 4-2 の 16〜19)が、本物の Chrome で動く(画面なし)
// 動かし方: node tests/kits-k5-browser.mjs
// 見本 2 ページ(index・menu)を、サーバーの口で作って「書き出し」「下見」し、書き出した物を file:// で開く。
//   index: 横に送る(自動で・速い)・横に送る(手で)・メニュー(横・縦)・ページの案内(下線・丸・背景)= 7 種類(各 1 つ)。menu: 案内とメニューだけ。
// 確かめる事:
//   K5-3 幅 1280 と 390 で: 7 種類を種類ごとに撮る(撮った数 = 種類の数 × 2 幅)・横のはみ出し 0・横に送るの矢印 2 と点 4 が出る・矢印と点で送れる(手で送る方)
//        自動で送る方は、人が何もしなくても送られ、乗せている間は止まる・動きを減らす設定では送られず、動いている animation が 0
//        メニュー: 1280 は開かなくても中が横(縦)に並んで見え三本線は無い・390 は三本線から開く
//        ページの案内: 今のページ(index / menu)に印が付き、印の形(下線・丸・背景)の見た目が当たる
//   K5-4 JS を切った写し(script の行を抜く)でも: 横に送る箱は手で送れて隠れる字 0・本物の車輪で送れる・メニューは <details> で開ける(390)
//   下見(サーバー)と file:// の両方で kits/carousel.js が配られ、矢印が出て送れる(下見は出どころ null の sandbox)
//   外すと落ちる: 動きを減らす設定を見ない写し(JS)では、減らす設定でも送られる・乗せる/キーの的の見張りを外した写しでは、乗せていても送られる
// 待ちは状態(読み込み・矢印が出る・点の番号・scrollLeft)。外へは通信しない(127.0.0.1 と file:// だけ)・番号は空き番号(port 0)。
// 書き先: 出力/_tmp/kits-k5/(撮った絵。残す)と 出力/_tmp/k5b-<pid>/(一時。終わりに掃除)だけ。
// Chrome が無ければ飛ばして終わりの番号 3。落ちがあれば 1。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { call } from './e2e-sample.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `k5b-${process.pid}`);
const PICS = path.join(ROOT, '出力', '_tmp', 'kits-k5');

const T = (id, 字, pc, 段 = 'p') => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 }, ...(pc ? { 見た目: { pc } } : {}) });
const BOX = (id, 子, pc) => ({ id, 種類: 'box', 中身: {}, 見た目: { pc }, 子 });
const KIT = (id, 型, 値) => ({ id, 種類: 'kit', 中身: { 型, 値 } });
const COLORS = ['#dbe8fb', '#fbe3d6', '#dcf3e4', '#f6efc9'];
const slide = (p, i) => BOX(`${p}s${i}`, [T(`${p}t${i}`, `${i + 1} まい目の字です`, { 字の大きさ: 28, 字の色: '#223355' })],
  { 並び: '縦', 幅: 560, 高さ: 140, 内余白: [20, 20, 20, 20], 背景: COLORS[i] });
const slides = (p) => [0, 1, 2, 3].map((i) => slide(p, i));
const cell = (id, label, el) => BOX(`c${id}`, [T(`l${id}`, label, { 字の大きさ: 16, 字の色: '#223355' }), el],
  { 並び: '縦', すき間: 8, 内余白: [12, 12, 12, 12], 背景: '#f4f7fb' });
const SHOTS = [['ca', '横に送る-自動で'], ['cm', '横に送る-手で'], ['mn', 'メニュー-横'], ['mv', 'メニュー-縦'], ['nu', 'ページの案内-下線'], ['nr', 'ページの案内-丸'], ['nb', 'ページの案内-背景']];
const indexBody = () => BOX('e1', [
  T('h1', 'K5 見本', undefined, 'h1'),
  cell('ca', '横に送る 自動で(速い)', BOX('ca', slides('a'), { 横に送る: '自動で', 送る間隔: '速い', 点の色: '#cc3366', すき間: 16 })),
  cell('cm', '横に送る 手で', BOX('cm', slides('m'), { 横に送る: '手で', 点の色: '#336699', すき間: 16 })),
  cell('mn', 'メニュー 横', KIT('mn', 'メニュー', { 色: '#223355', 並び: '横' })),
  cell('mv', 'メニュー 縦', KIT('mv', 'メニュー', { 色: '#223355', 並び: '縦' })),
  cell('nu', 'ページの案内 下線', KIT('nu', 'ページの案内', { 色: '#336699', 印の形: '下線' })),
  cell('nr', 'ページの案内 丸', KIT('nr', 'ページの案内', { 色: '#336699', 印の形: '丸' })),
  cell('nb', 'ページの案内 背景', KIT('nb', 'ページの案内', { 色: '#336699', 印の形: '背景' })),
], { すき間: 24, 内余白: [20, 20, 20, 20] });
const menuBody = () => BOX('e30', [
  T('h2', '2 ページ目', undefined, 'h1'),
  KIT('m2n', 'ページの案内', { 色: '#336699', 印の形: '下線' }),
  KIT('m2m', 'メニュー', { 色: '#223355', 並び: '横' }),
], { すき間: 24, 内余白: [20, 20, 20, 20] });
const mustJson = (r, what) => { if (!r.json || r.json.ok === false || r.status >= 300) throw new Error(`${what}に失敗(${r.status}) ${r.buf.toString('utf8').slice(0, 200)}`); return r.json; };
async function buildSite(port) {
  const made = mustJson(await call(port, 'POST', '/api/sites', { json: { 名前: 'K5 見本' } }), '作る');
  const id = made.サイト.id;
  const opened = mustJson(await call(port, 'GET', `/api/sites/${id}`), '開く').サイト;
  const site = { ...opened, ページ: [{ ...opened.ページ[0], 中身: indexBody() }, { id: 'p2', ファイル名: 'menu', 名前: 'メニューのページ', 中身: menuBody() }] };
  mustJson(await call(port, 'POST', `/api/sites/${id}/save`, { json: { 元の番号: opened.保存の番号, サイト: site } }), '保存');
  return id;
}

// 外すと落ちる用の写し(出力の下の別の場所。本物の public/kits/carousel.js は変えない)
function copyDir(src, dst, patch) {
  fs.mkdirSync(path.join(dst, 'kits'), { recursive: true });
  for (const f of fs.readdirSync(src)) { const s = path.join(src, f); if (fs.statSync(s).isFile()) fs.copyFileSync(s, path.join(dst, f)); }
  const js = fs.readFileSync(path.join(src, 'kits', 'carousel.js'), 'utf8');
  const out = patch ? patch(js) : js;
  if (patch && out === js) throw new Error('写しの直しが当たっていません');
  fs.writeFileSync(path.join(dst, 'kits', 'carousel.js'), out);
}
function noJsCopy(src, dst) { // script の行を抜いた写し(JS が無い形)
  fs.mkdirSync(dst, { recursive: true });
  for (const f of fs.readdirSync(src)) {
    const s = path.join(src, f);
    if (!fs.statSync(s).isFile()) continue;
    let t = fs.readFileSync(s);
    if (f.endsWith('.html')) { const a = t.toString('utf8'); const b = a.replace(/<script[^>]*><\/script>\n?/g, ''); if (f === 'index.html' && a === b) throw new Error('script の行がありません'); t = Buffer.from(b, 'utf8'); }
    fs.writeFileSync(path.join(dst, f), t);
  }
}

async function openPage(cdp, url, { width = 1280, height = 2600, reduce = false } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const statuses = [], failed = [], idUrl = new Map();
  let loadedResolve; const loaded = new Promise((r) => { loadedResolve = r; });
  const h = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Page.loadEventFired') loadedResolve();
    else if (m.method === 'Network.requestWillBeSent') idUrl.set(p.requestId, p.request.url);
    else if (m.method === 'Network.responseReceived') statuses.push(`${p.response.status} ${p.response.url.replace(/^http:\/\/127\.0\.0\.1:\d+/, '')}`);
    else if (m.method === 'Network.loadingFailed' && !(idUrl.get(p.requestId) || '').endsWith('/favicon.ico')) failed.push(`${idUrl.get(p.requestId) || '?'} ${p.errorText}`);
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
  const rect = (sel) => ev(`(function(){var r=document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect();return {x:r.left+scrollX,y:r.top+scrollY,w:r.width,h:r.height}})()`);
  const save = (name, data) => { fs.mkdirSync(PICS, { recursive: true }); fs.writeFileSync(path.join(PICS, name), Buffer.from(data, 'base64')); };
  const shot = async (sel, name) => {
    const r = await rect(sel);
    const pad = 8;
    const res = await S('Page.captureScreenshot', { format: 'png', clip: { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: Math.min(width, r.w + pad * 2), height: r.h + pad * 2, scale: 1 } });
    save(name, res.data);
  };
  const mouse = (type, x, y, extra = {}) => S('Input.dispatchMouseEvent', { type, x, y, button: 'none', buttons: 0, clickCount: 0, ...extra });
  const centerOf = (sel) => ev(`(function(){var e=document.querySelector(${JSON.stringify(sel)});e.scrollIntoView({block:'center',behavior:'instant'});var r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  const click = async (sel) => {
    const c = await centerOf(sel);
    await mouse('mouseMoved', c.x, c.y);
    await S('Input.dispatchMouseEvent', { type: 'mousePressed', x: c.x, y: c.y, button: 'left', buttons: 1, clickCount: 1 });
    await S('Input.dispatchMouseEvent', { type: 'mouseReleased', x: c.x, y: c.y, button: 'left', buttons: 0, clickCount: 1 });
  };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } };
  const cssReady = await waitFor(`getComputedStyle(document.body).marginTop==='0px'`);
  return { S, ev, waitFor, rect, shot, mouse, centerOf, click, close, cssReady, statuses, failed };
}
const TR = (id) => `document.querySelector('.e-${id} .k5-track')`;
const SL = (id) => `${TR(id)}.scrollLeft`;
const IDX = (id) => `(function(){var d=document.querySelectorAll('.e-${id} .k5-dot');for(var i=0;i<d.length;i++)if(d[i].getAttribute('aria-current')==='true')return i;return -1})()`;
const READY = (id) => `!!document.querySelector('.e-${id} .k5-car[data-k5]')&&document.querySelectorAll('.e-${id} .k5-dot').length===4`;
const RUNNING = `document.getAnimations().filter(function(a){return a.playState==='running'||a.playState==='pending'}).map(function(a){return a.animationName||('transition:'+a.transitionProperty)})`;
// その見た目(CSS)の答え
const CS = (sel, prop) => `getComputedStyle(document.querySelector(${JSON.stringify(sel)}))['${prop}']`;
// JS が無い時の「隠れる字」: 子ごとに、その子の左へ送って、全部が見える入れもの(track)の中に入るか
const HIDDEN = (id) => `(async function(){var t=${TR(id)};var bad=0,n=t.children.length;var fr=function(){return new Promise(function(r){requestAnimationFrame(function(){requestAnimationFrame(r)})})};for(var i=0;i<n;i++){var c=t.children[i];t.scrollLeft=c.offsetLeft;await fr();var a=c.getBoundingClientRect(),b=t.getBoundingClientRect();if(a.left<b.left-1||a.right>b.right+1)bad++;}t.scrollLeft=0;return {n:n,bad:bad,scrollW:t.scrollWidth,clientW:t.clientWidth}})()`;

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
    rec('書き出し: kits/carousel.js が写り、kits/ の下はそれ 1 本だけ(メニュー・案内は JS を持たない)', files.includes(path.join('kits', 'carousel.js')) && files.filter((f) => f.startsWith('kits')).length === 2 /* kits と kits/carousel.js */, files);
    const html0 = fs.readFileSync(path.join(dOut, 'index.html'), 'utf8') + fs.readFileSync(path.join(dOut, 'menu.html'), 'utf8');
    rec('書き出し: style= と <style と src の無い <script と on…= が 0', !/style\s*=|<style|<script(?![^>]*\ssrc=)|<[^>]*\son[a-z]+\s*=/i.test(html0), '');
    const dNoJs = path.join(TMP, 'nojs');
    noJsCopy(dOut, dNoJs);
    const dBadReduce = path.join(TMP, 'bad-reduce'); const dBadHold = path.join(TMP, 'bad-hold');
    copyDir(dOut, dBadReduce, (js) => js.replace('!(reduce && reduce.matches)', 'true'));
    copyDir(dOut, dBadHold, (js) => js.replace('if (held || d.hidden) return;', 'if (d.hidden) return;'));
    const fileUrl = (d, f = 'index.html') => pathToFileURL(path.join(d, f)).href;

    for (const b of avail) {
      const br = await launch(b, path.join(TMP, 'prof-' + b.name)); brs.push(br);
      for (const w of [1280, 390]) {
        const L = (s) => `${b.name} 幅 ${w}: ${s}`;
        // ===== K5-3: 見た目・矢印と点・メニュー・案内 =====
        let p = await openPage(br.cdp, fileUrl(dOut), { width: w });
        rec(L('見本が開き、CSS が当たっている'), p.cssReady, '');
        const ready = await p.waitFor(`${READY('ca')}&&${READY('cm')}`, 8000);
        const nb = await p.ev(`[document.querySelectorAll('.e-ca .k5-btn').length,document.querySelectorAll('.e-cm .k5-btn').length,document.querySelectorAll('.e-ca .k5-dot').length]`);
        rec(L('横に送る: kits/carousel.js が動き、矢印 2 と点 4 が出る(2 つとも)'), ready && nb[0] === 2 && nb[1] === 2 && nb[2] === 4, nb);
        const ov = await p.ev(`[document.documentElement.scrollWidth, document.documentElement.clientWidth]`);
        rec(L('横のはみ出しが 0(scrollWidth <= clientWidth)'), ov[0] <= ov[1], ov);
        const sn = await p.ev(`(function(){var t=${TR('cm')};var s=getComputedStyle(t);return {type:s.scrollSnapType,ox:s.overflowX,sw:t.scrollWidth,cw:t.clientWidth,tab:t.tabIndex}})()`);
        rec(L('横に送る: 入れものが scroll-snap(x)・横に送れる(scrollWidth > clientWidth)・キーで的が当たる(tabIndex 0)'), /x/.test(sn.type) && sn.ox === 'auto' && sn.sw > sn.cw && sn.tab === 0, sn);
        // 矢印と点(手で送る方。自動の方に触ると止まるので、別の物で)
        await p.click('.e-cm .k5-next');
        rec(L('手で送る: 「次へ」の矢印を押すと、点が 2 つ目になり、scrollLeft が増える'), await p.waitFor(`${IDX('cm')}===1&&${SL('cm')}>0`, 4000), await p.ev(`[${IDX('cm')},${SL('cm')}]`));
        await p.click('.e-cm .k5-prev');
        rec(L('手で送る: 「前へ」の矢印で、点が 1 つ目に戻り scrollLeft が 0 に戻る'), await p.waitFor(`${IDX('cm')}===0&&${SL('cm')}===0`, 4000), await p.ev(`[${IDX('cm')},${SL('cm')}]`));
        await p.click('.e-cm .k5-dot:nth-child(3)');
        rec(L('手で送る: 3 つ目の点を押すと、3 つ目に送られる'), await p.waitFor(`${IDX('cm')}===2`, 4000), await p.ev(`[${IDX('cm')},${SL('cm')}]`));
        const nm = await p.ev(`[document.querySelectorAll('.e-cm .k5-dot[aria-current=true]').length, document.querySelectorAll('.e-cm .k5-btn[aria-label]').length]`);
        rec(L('点は 1 つだけ印(aria-current)・矢印に名前(aria-label)がある'), nm[0] === 1 && nm[1] === 2, nm);
        // 見た目の測り: メニュー
        const mk = await p.ev(`(function(){var q=function(id){var d=document.querySelector('.e-'+id+' details');var s=d.querySelector('summary');var ul=d.querySelector('ul');var li=[].slice.call(ul.children).map(function(x){return x.getBoundingClientRect().top});return {tag:d.tagName,open:d.open,sum:getComputedStyle(s).display,vis:ul.checkVisibility(),tops:li}};return {mn:q('mn'),mv:q('mv')}})()`);
        if (w === 1280) {
          rec(L('メニュー(横): 開かなくても中が見え(2 つの行き先が同じ高さに並ぶ)・三本線は無い(summary が display:none)'), mk.mn.sum === 'none' && mk.mn.vis === true && mk.mn.tops.length === 2 && new Set(mk.mn.tops).size === 1, mk.mn);
          rec(L('メニュー(縦): 開かなくても中が見え(2 つの行き先が縦に並ぶ)・三本線は無い'), mk.mv.sum === 'none' && mk.mv.vis === true && mk.mv.tops.length === 2 && mk.mv.tops[0] < mk.mv.tops[1], mk.mv);
        } else {
          rec(L('メニュー: 三本線(summary)が出て、閉じて始まり、中は見えない'), mk.mn.sum !== 'none' && mk.mn.open === false && mk.mn.vis === false && mk.mv.vis === false, mk);
          await p.shot('.e-cmn', `${w}-メニュー-横-閉じた.png`);
          await p.click('.e-mn summary');
          rec(L('メニュー: 三本線を押すと開き(details.open)、中の 2 つの行き先が見える'), await p.waitFor(`document.querySelector('.e-mn details').open&&document.querySelector('.e-mn ul').checkVisibility()`, 3000), await p.ev(`document.querySelector('.e-mn details').open`));
          await p.shot('.e-cmn', `${w}-メニュー-開いた.png`);
          await p.ev(`document.querySelector('.e-mn details').open=false;1`);
        }
        if (w === 390) {
          const bars = await p.ev(`(function(){var s=document.querySelector('.e-mn summary');var b=s.querySelector('.k5-bars');return {a:b.getAttribute('aria-hidden'),w:b.getBoundingClientRect().width,h:getComputedStyle(b).boxShadow!=='none'}})()`);
          rec(L('三本線は CSS だけで描く(幅 22px・影 2 本・読み上げない)'), bars.a === 'true' && bars.w === 22 && bars.h, bars);
        }
        // ページの案内(index): 今のページに印
        const nv = await p.ev(`(function(){var o={};['nu','nr','nb'].forEach(function(id){var as=[].slice.call(document.querySelectorAll('.e-'+id+' a'));var cur=as.filter(function(a){return a.getAttribute('aria-current')==='page'});var other=as.filter(function(a){return a.getAttribute('aria-current')!=='page'})[0];var c=cur[0];var s=getComputedStyle(c),t=getComputedStyle(other);o[id]={n:as.length,cur:cur.length,href:c.getAttribute('href'),line:s.textDecorationLine,thick:s.textDecorationThickness,bc:s.borderTopColor,bg:s.backgroundColor,fg:s.color,oLine:t.textDecorationLine,oBc:t.borderTopColor,oBg:t.backgroundColor}});return o})()`);
        rec(L('ページの案内: 2 ページ分の行き先・今のページ(index.html)だけに aria-current が 1 つ(3 つとも)'), ['nu', 'nr', 'nb'].every((k) => nv[k].n === 2 && nv[k].cur === 1 && nv[k].href === 'index.html'), nv);
        rec(L('ページの案内(下線): 今のページだけ太い下線・ほかは下線なし'), /underline/.test(nv.nu.line) && nv.nu.thick === '3px' && nv.nu.oLine === 'none', nv.nu);
        rec(L('ページの案内(丸): 今のページだけ色つきの枠(#336699)・ほかは透明の枠'), nv.nr.bc === 'rgb(51, 102, 153)' && nv.nr.oBc === 'rgba(0, 0, 0, 0)', nv.nr);
        rec(L('ページの案内(背景): 今のページだけ色の背景(#336699)で字は白・ほかは背景なし'), nv.nb.bg === 'rgb(51, 102, 153)' && nv.nb.fg === 'rgb(255, 255, 255)' && nv.nb.oBg === 'rgba(0, 0, 0, 0)', nv.nb);
        for (const [cid, name] of SHOTS) { await p.shot(`.e-c${cid}`, `${w}-${name}.png`); shotCount++; }
        await p.close();

        // 2 ページ目: 印が今のページ(menu.html)へ移る
        p = await openPage(br.cdp, fileUrl(dOut, 'menu.html'), { width: w });
        const nv2 = await p.ev(`(function(){var as=[].slice.call(document.querySelectorAll('.e-m2n a'));var cur=as.filter(function(a){return a.getAttribute('aria-current')==='page'});var ms=[].slice.call(document.querySelectorAll('.e-m2m a')).filter(function(a){return a.getAttribute('aria-current')==='page'});return {n:as.length,cur:cur.map(function(a){return a.getAttribute('href')}),text:cur.map(function(a){return a.textContent}),menu:ms.map(function(a){return a.getAttribute('href')})}})()`);
        rec(L('ページの案内・メニュー(2 ページ目): 印は menu.html の行き先に移る(index.html には付かない)・名前はページの名前'), nv2.n === 2 && nv2.cur.length === 1 && nv2.cur[0] === 'menu.html' && nv2.text[0] === 'メニューのページ' && nv2.menu.length === 1 && nv2.menu[0] === 'menu.html', nv2);
        await p.close();
      }

      // ===== K5-3: 自動で送る・止まる(幅 1280) =====
      const L = (s) => `${b.name} 幅 1280: ${s}`;
      let p = await openPage(br.cdp, fileUrl(dOut), { height: 1400 });
      await p.waitFor(READY('ca'), 8000);
      const t0 = Date.now();
      const moved = await p.waitFor(`${IDX('ca')}>=1&&${SL('ca')}>0`, 9000);
      rec(L('自動で送る(速い=3 秒): 人が何もしなくても、点が進み scrollLeft が増える'), moved && Date.now() - t0 < 9000, { ms: Date.now() - t0, idx: await p.ev(IDX('ca')) });
      await p.close();
      // 乗せている間は止まる(対照: 見張りを外した写しでは、乗せていても送られる)
      for (const [dir, expectHold] of [[dOut, true], [dBadHold, false]]) {
        p = await openPage(br.cdp, fileUrl(dir), { height: 1400 });
        await p.waitFor(READY('ca'), 8000);
        const c = await p.centerOf('.e-ca .k5-track');
        await p.mouse('mouseMoved', c.x, c.y);
        await sleep(900); // 送りかけがあれば、終わるのを待つ
        const before = await p.ev(SL('ca'));
        await sleep(3800); // 間隔(3 秒)より長く乗せ続ける
        const after = await p.ev(SL('ca'));
        if (expectHold) rec(L('自動で送る: 乗せている間は止まる(間隔より長く乗せても scrollLeft が同じ)'), before === after, { before, after });
        else rec(L('〔対照〕乗せる見張りを外した写し: 乗せていても送られる(測りが本物を見つける)'), before !== after, { before, after });
        await p.close();
      }
      // キーの的がある間は止まる
      p = await openPage(br.cdp, fileUrl(dOut), { height: 1400 });
      await p.waitFor(READY('ca'), 8000);
      await p.ev(`${TR('ca')}.focus();1`);
      await sleep(900);
      const kb = await p.ev(SL('ca'));
      await sleep(3800);
      rec(L('自動で送る: キーの的(フォーカス)がある間は止まる'), (await p.ev(SL('ca'))) === kb && (await p.ev(`document.activeElement===${TR('ca')}`)), { kb });
      await p.close();
      // 動きを減らす設定(と対照)
      for (const [dir, expectStill] of [[dOut, true], [dBadReduce, false]]) {
        p = await openPage(br.cdp, fileUrl(dir), { height: 1400, reduce: true });
        await p.waitFor(READY('ca'), 8000);
        if (expectStill) {
          await sleep(4200);
          const n = await p.ev(RUNNING);
          rec(L('動きを減らす設定: 自動送りは止まり(間隔より長く待っても scrollLeft 0・点は 1 つ目)・動いている animation と transition が 0'), p.cssReady && n.length === 0 && (await p.ev(SL('ca'))) === 0 && (await p.ev(IDX('ca'))) === 0, { 動いている: n, sl: await p.ev(SL('ca')) });
          await p.click('.e-cm .k5-next');
          rec(L('動きを減らす設定でも、矢印で手送りはできる(すぐ送られる)'), await p.waitFor(`${IDX('cm')}===1&&${SL('cm')}>0`, 3000), await p.ev(`[${IDX('cm')},${SL('cm')}]`));
          await p.shot('.e-cm', '1280-動きを減らす-横に送る.png');
        } else {
          rec(L('〔対照〕動きを減らす設定を見ない写し: 減らす設定でも自動で送られる(測りが本物を見つける)'), await p.waitFor(`${SL('ca')}>0`, 6000), await p.ev(SL('ca')));
        }
        await p.close();
      }

      // ===== K5-4: JS を切っても(script の行を抜いた写し) =====
      for (const w of [1280, 390]) {
        const L4 = (s) => `${b.name} 幅 ${w} JS なし: ${s}`;
        p = await openPage(br.cdp, fileUrl(dNoJs), { width: w });
        const stat = await p.ev(`[document.querySelectorAll('.k5-btn,.k5-dot').length, document.querySelectorAll('script').length]`);
        rec(L4('JS が動いていない(矢印と点が 0・script が 0)'), p.cssReady && stat[0] === 0 && stat[1] === 0, stat);
        for (const cid of ['ca', 'cm']) {
          const hd = await p.ev(HIDDEN(cid));
          rec(L4(`横に送る(${cid === 'ca' ? '自動で' : '手で'}): 横に並んだまま手で送れる(scrollWidth > clientWidth)・子ごとに左へ送ると全部の字が見え、隠れる字 0`), hd.n === 4 && hd.bad === 0 && hd.scrollW > hd.clientW, hd);
        }
        const trc = await p.centerOf('.e-cm .k5-track');
        await p.mouse('mouseWheel', trc.x, trc.y, { deltaX: 400, deltaY: 0 });
        rec(L4('横に送る: 本物の車輪(横)で送れる'), await p.waitFor(`${SL('cm')}>0`, 3000), await p.ev(SL('cm')));
        await p.ev(`${TR('cm')}.scrollLeft=0;1`);
        await p.ev(`${TR('cm')}.focus();1`);
        await p.S('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
        await p.S('Input.dispatchKeyEvent', { type: 'keyUp', key: 'ArrowRight', code: 'ArrowRight', windowsVirtualKeyCode: 39 });
        rec(L4('横に送る: キー(→)で送れる(入れものに tabindex がある)'), await p.waitFor(`${SL('cm')}>0`, 3000), await p.ev(SL('cm')));
        const md = await p.ev(`(function(){var d=document.querySelector('.e-mn details');var s=d.querySelector('summary');return {tag:d.tagName,sum:s.tagName,open:d.open,sdisp:getComputedStyle(s).display}})()`);
        if (w === 390) {
          rec(L4('メニュー: <details> が閉じて始まり、三本線を押すと開く'), md.tag === 'DETAILS' && md.sum === 'SUMMARY' && md.open === false && md.sdisp !== 'none', md);
          await p.click('.e-mn summary');
          rec(L4('メニュー: 三本線を押すと開き、中の行き先が見える'), await p.waitFor(`document.querySelector('.e-mn details').open&&document.querySelector('.e-mn ul').checkVisibility()`, 3000), await p.ev(`document.querySelector('.e-mn details').open`));
          await p.shot('.e-cmn', '390-JSなし-メニュー-開いた.png');
        } else {
          rec(L4('メニュー: <details> のまま・広い幅では開かなくても中が見える'), md.tag === 'DETAILS' && md.sdisp === 'none' && (await p.ev(`document.querySelector('.e-mn ul').checkVisibility()`)) === true, md);
          await p.shot('.e-cm', '1280-JSなし-横に送る.png');
        }
        await p.close();
      }

      // ===== 下見(サーバー)と file:// の両方で kits/carousel.js が配られ、動く =====
      const base = `http://127.0.0.1:${app.port}/preview/${id}/`;
      for (const [label, url] of [['下見(サーバー)', base], ['file://', fileUrl(dOut)]]) {
        p = await openPage(br.cdp, url, { height: 1400 });
        const ok2 = await p.waitFor(`${READY('cm')}`, 8000);
        const js = p.statuses.filter((s) => /kits\/carousel\.js/.test(s));
        await p.click('.e-cm .k5-next');
        const sent = await p.waitFor(`${IDX('cm')}===1&&${SL('cm')}>0`, 4000);
        const bad = p.failed.filter((x) => !/favicon/.test(x));
        rec(`${b.name} ${label}: kits/carousel.js が読まれ(file:// は読めた事を、矢印が出る事で見る)・矢印が出て・押すと送られ・読めない物が 0`,
          p.cssReady && ok2 && sent && bad.length === 0 && (label === 'file://' || (js.length === 1 && js[0].startsWith('200 '))), { 読んだ: js, 失敗: bad, 矢印: ok2, 送られた: sent });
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
  const names = SHOTS.map(([, n]) => n);
  const pics = fs.existsSync(PICS) ? fs.readdirSync(PICS) : [];
  const per = (w) => pics.filter((f) => names.some((n) => f === `${w}-${n}.png`)).length;
  const last = { name: `撮った種類ごとの絵の数 = 種類の数 × 2 幅(${names.length} × 2 = ${names.length * 2})`, pass: per(1280) === names.length && per(390) === names.length && shotCount === names.length * 2 * avail.length, detail: { 撮った数: shotCount, 絵のファイル: [per(1280), per(390)] } };
  console.log(`${last.pass ? '○' : '×'} ${last.name}${last.pass ? '' : '  → ' + JSON.stringify(last.detail)}`);
  if (!last.pass) nbad++;
  console.log(nbad ? `落ちた項目: ${nbad}` : `全部 ○(${results.length + 1} 項目)`, `/ 絵の場所 ${PICS}`);
  process.exit(nbad ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
