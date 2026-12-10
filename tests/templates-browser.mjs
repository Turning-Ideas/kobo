// 単位 W21-2(W22 も同じ台本): サイトのテンプレート(public/templates/<名前>/)が、4 つの幅の Chrome ではみ出さない(画面なし)
// 動かし方: node tests/templates-browser.mjs [名前 …] [--見本]
//   名前を書かなければ public/templates/ の下の site.json があるテンプレートを全部回す(残りの 4 つが足されたら、そのまま当たる)。
//   --見本 : 書き出したトップページを幅 1280 で上から 800px 撮り、public/templates/<名前>/見本.png に置く(200KB まで)。
// やる事: テンプレートを写しにして(lib/templates.mjs の口)・書き出し(lib/export.mjs)・書き出した全ページを file:// で開く。
//   幅 360・390・768・1280 で 1 ページずつ: 横の広さ ≦ 画面の幅(横の棒が出ない)・隠れる字 0(画面の外・切られた入れもの)。
//   動きを減らす設定の形(出てくる前も全部見える形)と、ふつうの設定の形(下まで動かして動きを起こした後)の両方で測る。
//   撮る絵: 出力/_tmp/templates/<名前>/<幅>-<ページ>.png(動きを減らす設定の形。全体)。
//   外すと落ちる(対照): 横幅 1500px の箱を足した写しを 360 で測ると、横の広さが画面を超えると出る事。
// 書き先: 出力/_tmp/ の下と(--見本 の時だけ)public/templates/<名前>/見本.png。外へは通信しない(file:// だけ)。番号は使わない(0 番)。
// Chrome が無ければ飛ばして終わりの番号 3。落ちがあれば 1。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createStore } from '../lib/store.mjs';
import { createTemplates } from '../lib/templates.mjs';
import { exportSite } from '../lib/export.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TPL_DIR = path.join(ROOT, 'public', 'templates');
const TMP = path.join(ROOT, '出力', '_tmp', `tplb-${process.pid}`);
const PICS = path.join(ROOT, '出力', '_tmp', 'templates');
const WIDTHS = [360, 390, 768, 1280];
const args = process.argv.slice(2);
const wantSample = args.includes('--見本');
const only = args.filter((a) => !a.startsWith('--'));

export function templateNames() {
  return fs.readdirSync(TPL_DIR, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(TPL_DIR, e.name, 'site.json')))
    .map((e) => e.name).sort();
}

// ページの中で測る(文字列で渡す)。戻りは { 画面, 横の広さ, 隠れる字:[…] }
const MEASURE = `(function(){
  var vw=document.documentElement.clientWidth;
  var hidden=[];
  var inMarquee=function(el){return !!el.closest('.k-marquee-run,[aria-hidden="true"]');};
  var walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
  var node;
  while((node=walker.nextNode())){
    if(!node.nodeValue.trim())continue;
    var el=node.parentElement;
    if(!el||inMarquee(el))continue;
    var d=el.closest('details');
    if(d&&!d.open&&!el.closest('summary'))continue;
    var range=document.createRange();range.selectNodeContents(node);
    var r=range.getBoundingClientRect();
    if(r.width===0&&r.height===0)continue;
    var why=null;
    if(r.right>vw+1||r.left<-1)why='画面の外';
    for(var a=el;a&&a!==document.body&&!why;a=a.parentElement){
      var cs=getComputedStyle(a);
      if(cs.overflowX!=='visible'||cs.overflowY!=='visible'){
        if(a.closest('.k-marquee'))break;
        var ar=a.getBoundingClientRect();
        if(r.right>ar.right+1||r.left<ar.left-1||r.bottom>ar.bottom+1||r.top<ar.top-1)why='入れものに切られる';
      }
    }
    if(why)hidden.push(why+': '+node.nodeValue.trim().slice(0,20));
  }
  // 見出し(h1〜h3)で、最後の行が 1〜2 字だけ(「毎日の一/杯」「いい物/を。」)になる所(流れる帯・隠れた所は除く)
  var orphan=[];
  var texts=document.querySelectorAll('h1.txt,h2.txt,h3.txt,.btn');
  for(var ti=0;ti<texts.length;ti++){
    var te=texts[ti];
    if(inMarquee(te))continue;
    var str='';
    var tops=[];
    var rg=document.createRange();
    var tw=document.createTreeWalker(te,NodeFilter.SHOW_TEXT);
    var tn;
    while((tn=tw.nextNode())){
      var tv=tn.nodeValue;
      for(var ci=0;ci<tv.length;ci++){
        if(!tv.charAt(ci).trim())continue;
        rg.setStart(tn,ci);rg.setEnd(tn,ci+1);
        var rc=rg.getClientRects();
        if(!rc.length)continue;
        tops.push(Math.round(rc[0].top));
        str+=tv.charAt(ci);
      }
    }
    if(tops.length<2)continue;
    if(te.classList.contains('btn')&&tops[tops.length-1]!==tops[0]){orphan.push(str.slice(0,20)+'(ボタンが 2 行)');continue;}
    var lastTop=tops[tops.length-1];
    if(lastTop===tops[0])continue;
    var lastN=0;
    for(var ki=tops.length-1;ki>=0&&tops[ki]===lastTop;ki--)lastN++;
    if(lastN<=2)orphan.push(str.trim().slice(0,20)+'('+lastN+'字)');
  }
  return {画面:vw,横の広さ:Math.max(document.documentElement.scrollWidth,document.body.scrollWidth),高さ:document.documentElement.scrollHeight,隠れる字:hidden,落ちる字:orphan};
})()`;

async function openPage(cdp, url, { width, reduce }) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  let loadedResolve; const loaded = new Promise((r) => { loadedResolve = r; });
  const failed = [];
  const idUrl = new Map();
  const h = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Page.loadEventFired') loadedResolve();
    else if (m.method === 'Network.requestWillBeSent') idUrl.set(p.requestId, p.request.url);
    else if (m.method === 'Network.loadingFailed' && !(idUrl.get(p.requestId) || '').endsWith('/favicon.ico')) failed.push(`${idUrl.get(p.requestId) || '?'} ${p.errorText}`);
  };
  cdp.handlers.push(h);
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable');
  await S('Emulation.setDeviceMetricsOverride', { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: reduce ? 'reduce' : 'no-preference' }] });
  await S('Page.navigate', { url });
  await Promise.race([loaded, sleep(10000)]);
  const ev = async (expression) => {
    const r = await S('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('ページの中で失敗: ' + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description));
    return r.result.value;
  };
  for (let i = 0; i < 60; i++) { try { if (await ev(`getComputedStyle(document.body).marginTop==='0px'`)) break; } catch { /* まだ */ } await sleep(60); }
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } };
  return { S, ev, close, failed };
}

// 下まで少しずつ動かして、出てくる動き・数が増える動きを起こす
async function scrollThrough(p) {
  const h = await p.ev('document.documentElement.scrollHeight');
  for (let y = 0; y < h; y += 500) { await p.ev(`window.scrollTo(0,${y})`); await sleep(60); }
  await sleep(1200);
  await p.ev('window.scrollTo(0,0)');
}

async function main() {
  const avail = BROWSERS.filter((b) => fs.existsSync(b.exe));
  if (!avail.length) { console.log('Chrome が見つかりません。本物のブラウザの確かめは飛ばしました'); process.exit(3); }
  const names = (only.length ? only : templateNames());
  if (!names.length) { console.log('テンプレートがありません'); process.exit(1); }
  fs.mkdirSync(TMP, { recursive: true });
  const results = [];
  const rec = (name, pass, detail) => results.push({ name, pass, detail });
  const brs = [];
  let shots = 0;
  try {
    const store = createStore({ outDir: path.join(TMP, 'out') });
    const tpl = createTemplates({ store, templatesDir: TPL_DIR });
    const sites = [];
    for (const name of names) {
      let o = tpl.open(name);
      if (!o.ok && o.status === 500 && JSON.parse(fs.readFileSync(path.join(TPL_DIR, name, 'site.json'), 'utf8')).絵.length === 0) {
        // 既知の穴(報告済み): 絵が 0 枚のテンプレートは lib/templates.mjs が新しいサイトのフォルダを作らず 500 になる。写しは store の口で作って続ける
        const made = store.createSite(name).site;
        const base = JSON.parse(fs.readFileSync(path.join(TPL_DIR, name, 'site.json'), 'utf8'));
        const site = { ...base, id: made.id, 名前: made.名前, 作った日時: made.作った日時, 保存した日時: made.保存した日時, 保存の番号: 1, 元のテンプレート: name };
        fs.writeFileSync(store.siteFile(made.id), JSON.stringify(site, null, 2) + '\n');
        o = { ok: true, site };
        console.log(`(${name}: lib/templates.mjs の口は絵 0 枚で 500 になるため、store の口で写しを作りました)`);
      }
      if (!o.ok) { rec(`${name}: 写しを作れる`, false, o); continue; }
      const ex = exportSite({ store, id: o.site.id });
      if (!ex.ok) { rec(`${name}: 書き出せる`, false, ex); continue; }
      const dir = path.join(TMP, 'out', '書き出し', o.site.id);
      const pages = o.site.ページ.map((pg) => ({ file: `${pg.ファイル名}.html`, name: pg.名前, key: pg.ファイル名 }));
      sites.push({ name, dir, pages });
    }
    // 外すと落ちる用の写し(横幅 1500px の箱を足した書き出し)
    const first = sites[0];
    let wide = null;
    if (first) {
      wide = path.join(TMP, 'wide');
      fs.mkdirSync(wide, { recursive: true });
      for (const f of fs.readdirSync(first.dir)) {
        const s = path.join(first.dir, f);
        if (!fs.statSync(s).isFile()) continue;
        let t = fs.readFileSync(s);
        if (f === 'index.html') t = Buffer.from(t.toString('utf8').replace('<body>', '<body><table width="1500"><tr><td>はみ出す見本の字です</td></tr></table>'), 'utf8');
        fs.writeFileSync(path.join(wide, f), t);
      }
    }
    for (const b of avail) {
      const br = await launch(b, path.join(TMP, 'prof-' + b.name)); brs.push(br);
      for (const { name, dir, pages } of sites) {
        fs.mkdirSync(path.join(PICS, name), { recursive: true });
        for (const w of WIDTHS) {
          for (const pg of pages) {
            const url = pathToFileURL(path.join(dir, pg.file)).href;
            const L = (s) => `${name} ${pg.key} 幅 ${w}: ${s}`;
            // ふつうの設定: 下まで動かして動きを起こしたあとに測る
            let p = await openPage(br.cdp, url, { width: w, reduce: false });
            await scrollThrough(p);
            const m1 = await p.ev(MEASURE);
            rec(L('ふつうの設定で 横の広さ ≦ 画面・隠れる字 0・読めない物 0'), m1.横の広さ <= m1.画面 && m1.隠れる字.length === 0 && p.failed.length === 0, { 画面: m1.画面, 横の広さ: m1.横の広さ, 隠れる字: m1.隠れる字.slice(0, 5), 失敗: p.failed });
            await p.close();
            // 動きを減らす設定: 全部見える形で測って撮る
            p = await openPage(br.cdp, url, { width: w, reduce: true });
            await sleep(500);
            const m2 = await p.ev(MEASURE);
            rec(L('動きを減らす設定で 横の広さ ≦ 画面・隠れる字 0'), m2.横の広さ <= m2.画面 && m2.隠れる字.length === 0, { 画面: m2.画面, 横の広さ: m2.横の広さ, 隠れる字: m2.隠れる字.slice(0, 5) });
            rec(L('最後の行が 1〜2 字だけの見出し・2 行に折れたボタン 0'), m2.落ちる字.length === 0, { 落ちる字: m2.落ちる字.slice(0, 6) });
            await p.S('Emulation.setDeviceMetricsOverride', { width: w, height: Math.min(m2.高さ, 16000), deviceScaleFactor: 1, mobile: false });
            await sleep(300);
            const shot = await p.S('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: w, height: Math.min(m2.高さ, 16000), scale: 1 } });
            fs.writeFileSync(path.join(PICS, name, `${w}-${pg.key}.png`), Buffer.from(shot.data, 'base64'));
            shots++;
            // 390 だけ: メニューを開いた形・問いを開いた形も測って撮る(あれば)
            if (w === 390) {
              for (const [label, sel] of [['menu-open', 'details.k5-d'], ['qa-open', 'details.qa']]) {
                const has = await p.ev(`document.querySelectorAll(${JSON.stringify(sel)}).length`);
                if (!has) continue;
                await p.ev(`document.querySelectorAll(${JSON.stringify(sel)}).forEach(function(d){d.open=true})`);
                await sleep(300);
                const m3 = await p.ev(MEASURE);
                rec(L(`${label} の形で 横の広さ ≦ 画面・隠れる字 0`), m3.横の広さ <= m3.画面 && m3.隠れる字.length === 0, { 画面: m3.画面, 横の広さ: m3.横の広さ, 隠れる字: m3.隠れる字.slice(0, 5) });
                const hh = Math.min(label === 'menu-open' ? 700 : m3.高さ, 16000);
                await p.S('Emulation.setDeviceMetricsOverride', { width: w, height: hh, deviceScaleFactor: 1, mobile: false });
                await sleep(300);
                const s3 = await p.S('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: w, height: hh, scale: 1 } });
                fs.writeFileSync(path.join(PICS, name, `${w}-${pg.key}-${label}.png`), Buffer.from(s3.data, 'base64'));
                shots++;
              }
            }
            if (wantSample && w === 1280 && pg.key === 'index') {
              await p.S('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
              await sleep(300);
              // 見本の絵に、スクロールの棒を写さない(ヘッドレスの Chrome が描く棒を、撮る直前だけ隠す。書き出した物は変えない)
              await p.ev("(function(){ document.documentElement.style.setProperty('overflow', 'hidden', 'important'); if (document.body) document.body.style.setProperty('overflow', 'hidden', 'important'); return true; })()");
              await sleep(200);
              const s2 = await p.S('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1280, height: 800, scale: 1 } });
              const buf = Buffer.from(s2.data, 'base64');
              fs.writeFileSync(path.join(TPL_DIR, name, '見本.png'), buf);
              rec(`${name}: 見本.png が 200KB まで`, buf.length <= 200 * 1024, { バイト: buf.length });
            }
            await p.close();
          }
        }
      }
      // 外すと落ちる: 横幅 1500px の箱があれば、測りが「画面を超える」と出る
      if (wide) {
        const p = await openPage(br.cdp, pathToFileURL(path.join(wide, 'index.html')).href, { width: 360, reduce: true });
        await sleep(400);
        const m = await p.ev(MEASURE);
        rec('〔対照〕横幅 1500px の箱を足した写しは、360 で「横の広さ > 画面」と出る', m.横の広さ > m.画面, { 画面: m.画面, 横の広さ: m.横の広さ });
        await p.close();
      }
    }
  } finally {
    for (const br of brs) await closeBrowser(br);
    await sleep(1000);
    for (let i = 0; i < 4; i++) { try { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 5000 }); break; } catch (e) { if (i === 3) console.log('掃除できませんでした: ' + e.message); await sleep(500); } }
  }
  let nbad = 0;
  console.log(`ブラウザ:${avail.map((b) => b.name).join('・')} / テンプレート:${names.join('・')}`);
  for (const r of results) {
    if (!r.pass) { nbad++; console.log(`× ${r.name}  → ${JSON.stringify(r.detail)}`); }
  }
  console.log(nbad ? `落ちた項目: ${nbad} / ${results.length}` : `全部 ○(${results.length} 項目)`, `/ 撮った絵 ${shots} 枚 → ${PICS}`);
  process.exit(nbad ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(2); });
