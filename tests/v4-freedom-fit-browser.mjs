// 自由度の台本 F4 = はみ出したら箱を伸ばす見張り(public/v4/box-fit.js)。本物のブラウザ。正しい答えは窓の中の本物の位置。
// 動かし方: flock 出力/_tmp/browser.lock node tests/v4-freedom-fit-browser.mjs
// この PC の中(127.0.0.1)だけ・空き番号(0 番)・外へは通信しない。4800・4801・4910・8765・8820・8770・8807 には触れない。
// 書き先: 出力/_tmp/v4fit-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-freedom-fit-browser-result.json
// 自己確かめ: 環境変数 V4_TEST_PUBLIC で、見る public/ を 出力/_tmp/ の下の写しに変えられる(わざと壊した写しで落ちるかを見る)。
import fs from 'node:fs';
import path from 'node:path';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { ROOT, openPage, call, inPage, Q_SETTLED, Q_SITE } from '../試し/自由度_共通.mjs';

const TMP = path.join(ROOT, '出力', '_tmp', 'v4fit-' + process.pid);
const PUB_SRC = process.env.V4_TEST_PUBLIC && path.resolve(process.env.V4_TEST_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep) ? path.resolve(process.env.V4_TEST_PUBLIC) : path.join(ROOT, 'public');
fs.mkdirSync(TMP, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = Object.assign({ pass: !!pass }, detail); console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 700)); };
const J = (x) => JSON.stringify(x);

// 根 e1 の中に 並ぶ文字 e2・e3・e4(根は「中身に合わせる」・背景つき)。rootView・e3View で上書きできる
function makeSite(app, title, { rootView, e3View, n = 3 } = {}) {
  const made = app.store.createSite(title);
  const file = path.join(app.store.siteDir(made.site.id), 'site.json');
  const site = JSON.parse(fs.readFileSync(file, 'utf8'));
  const root = site['ページ'][0]['中身'];
  root['見た目'] = rootView || { pc: { '背景': '#dce6fb', '内余白': [20, 20, 20, 20] } };
  root['子'] = [];
  for (let i = 0; i < n; i++) {
    const t = { id: 'e' + (2 + i), '種類': 'text', '中身': { '字': 'line ' + i + ' ' + 'x'.repeat(20), '見出しの段': 'p' } };
    if (i === 1 && e3View) t['見た目'] = e3View;
    root['子'].push(t);
  }
  fs.writeFileSync(file, JSON.stringify(site));
  return made.site.id;
}

// ---- 窓の中で見る ----
const Q_GEOM = () => {
  const s = window.v4studio, o = s.overlay;
  const site = s.site.read();
  const page = site['ページ'].find((p) => p.id === s.page());
  const root = page['中身'];
  const rr = o.stageRectOf(root.id);
  const out = { live: o.live(), root: rr, kids: {}, maxBottom: -1 };
  for (const k of root['子'] || []) {
    const r = o.stageRectOf(k.id);
    out.kids[k.id] = r;
    if (r) out.maxBottom = Math.max(out.maxBottom, r.y + r.h);
  }
  return out;
};
const Q_STATE = () => {
  const s = window.v4studio;
  return { site: JSON.stringify(s.site.read()), drawn: s.canvas['状態']()['描いた数'], live: s.overlay.live(), canRedo: s.canRedo(), canUndo: s.canUndo() };
};
const Q_IDS = () => (JSON.stringify(window.v4studio.site.read()).match(/"id":"e\d+"/g) || []).map((s) => s.slice(6, -1));
const Q_DEPTH = () => { let n = 0; while (window.v4studio.canUndo()) { window.v4studio.undo(); n++; if (n > 80) break; } return n; };
const rootView = (site) => (site['ページ'][0]['中身']['見た目'] || {});
const rootPc = (site) => (rootView(site).pc || {});

// 形も測りも落ち着くまで待つ(同じ状態が 500ms 続く・測りが使える・全部の物が測られている)
async function quiet(pg, ms = 9000) {
  const t0 = Date.now();
  let last = null, since = Date.now();
  while (Date.now() - t0 < ms) {
    let st = null;
    try { st = await call(pg, Q_STATE); } catch (e) { st = null; }
    const settled = st && st.live && await pg.ev(inPage(Q_SETTLED));
    const key = st ? st.site + '|' + st.drawn : null;
    if (settled && key === last) { if (Date.now() - since >= 500) return true; } else { last = key; since = Date.now(); }
    await sleep(80);
  }
  return false;
}
async function openShell(cdp, base, id, w, extra = '') {
  const pg = await openPage(cdp, base + '/v4/?site=' + id + extra, w, 800);
  await pg.waitFor('!!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas["測り"]() && window.v4studio.overlay)', 12000);
  await pg.ev('document.querySelector("[data-rail=add]").click()');
  await pg.waitFor('!!document.querySelector("[data-add=text]")', 6000);
  await quiet(pg);
  return pg;
}
const change = (pg, body) => pg.ev('JSON.stringify(window.v4studio.change(function (d) {' + body + '}))');
// 的(focus)を当てて Enter(今までの足し方)
async function pressCard(pg, key) {
  await pg.ev('document.querySelector("[data-add=' + key + ']").focus()');
  const k = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' };
  await pg.S('Input.dispatchKeyEvent', { type: 'keyDown', ...k });
  await pg.S('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
}
async function addText(pg) {
  const before = await call(pg, Q_IDS);
  await pg.ev('window.v4studio.select(null)');
  await pressCard(pg, 'text');
  await pg.waitFor('(' + Q_IDS.toString() + ')().length >= ' + (before.length + 1), 4000);
  await quiet(pg);
}
// e3 を PC で自由にし、根の高さを今の高さ(px)に固める(toFree と同じ形)
async function freeUp(pg, g, left = 20, top = 20) {
  const h = Math.ceil(g.root.h);
  return change(pg, 'var r=d["ページ"][0]["中身"];r["見た目"]=r["見た目"]||{};r["見た目"].pc=r["見た目"].pc||{};r["見た目"].pc["高さ"]=' + h + ';r["見た目"].tablet={"高さ":"中身に合わせる"};'
    + 'var e=r["子"][1];e["見た目"]={pc:{"位置":"自由","置く所":{"左":' + left + ',"上":' + top + '}},tablet:{"位置":"並ぶ"}};');
}

async function main() {
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB_SRC, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;

    // ---- 見本: 自由にする → 根が px → 並びの物を 3 つ足す → はみ出し 0 → 戻す 1 回・やり直す 1 回 ----
    {
      const pg = await openShell(br.cdp, base, makeSite(app, 'fit-main'), 1280);
      let g = await call(pg, Q_GEOM);
      const h0 = Math.ceil(g.root.h);
      const r1 = await freeUp(pg, g);
      await quiet(pg);
      g = await call(pg, Q_GEOM);
      const s1 = await call(pg, Q_SITE);
      ok('1a 1 つを自由にすると、根が px の高さに固まる(はみ出さないので見張りは直さない)', JSON.parse(r1).ok === true && rootPc(s1)['高さ'] === h0 && g.root.h >= g.maxBottom - g.root.y - 1 + 0, { h0, root: g.root, 高さ: rootPc(s1)['高さ'] });
      const sBefore = [];
      const sAfter = [];
      const grown = [];
      for (let i = 0; i < 3; i++) {
        sBefore.push(J(await call(pg, Q_SITE)));
        await addText(pg);
        sAfter.push(J(await call(pg, Q_SITE)));
        g = await call(pg, Q_GEOM);
        grown.push({ 下端の差: Math.round((g.root.y + g.root.h) - g.maxBottom), 高さ: rootPc(JSON.parse(sAfter[i]))['高さ'] });
      }
      const sFinal = await call(pg, Q_SITE);
      ok('1b 並びの物を 3 つ足したあと、根の下端 >= 最後の子の下端(はみ出し 0)・根の高さが伸びている',
        g.root.y + g.root.h >= g.maxBottom - 1 && typeof rootPc(sFinal)['高さ'] === 'number' && rootPc(sFinal)['高さ'] > h0, { h0, 高さ: rootPc(sFinal)['高さ'], grown, root: g.root, maxBottom: g.maxBottom });
      ok('1b2 足すたびに、はみ出し 0(3 回とも)', grown.every((x) => x.下端の差 >= -1), { grown });
      const ids3 = (await call(pg, Q_IDS)).length;
      await pg.ev('window.v4studio.undo()');
      await quiet(pg);
      const sUndo = J(await call(pg, Q_SITE));
      const idsU = (await call(pg, Q_IDS)).length;
      ok('1c 戻す 1 回で、足す前の形(差 0。足した物も、伸びた高さも戻る)', sUndo === sBefore[2] && idsU === ids3 - 1, { 戻した高さ: rootPc(JSON.parse(sUndo))['高さ'], 期待: rootPc(JSON.parse(sBefore[2]))['高さ'], ids: [ids3, idsU] });
      const st = await call(pg, Q_STATE);
      ok('1c2 戻したあと、勝手な変更が積まれない(やり直せる・1.2 秒待っても同じ)', st.canRedo === true, st);
      await sleep(1200);
      const st2 = await call(pg, Q_STATE);
      ok('1c3 1.2 秒待っても、形は同じ・やり直せる', st2.site === st.site && st2.canRedo === true, { 同じ: st2.site === st.site, canRedo: st2.canRedo });
      await pg.ev('window.v4studio.redo()');
      await quiet(pg);
      const sRedo = J(await call(pg, Q_SITE));
      g = await call(pg, Q_GEOM);
      ok('1d やり直す 1 回で、足した後(伸びた形)。はみ出し 0', sRedo === sAfter[2] && g.root.y + g.root.h >= g.maxBottom - 1, { 高さ: rootPc(JSON.parse(sRedo))['高さ'] });
      await sleep(800);
      const depth = await call(pg, Q_DEPTH);
      ok('1e 戻せる数 = 人の操作の数だけ(自由にする 1 + 足す 3 = 4。見張りの直しは積まれない)', depth === 4, { depth });
      ok('1f 例外・エラーの記録 0', pg.errors.length === 0, { エラー: pg.errors.slice(0, 4) });
      await pg.close();
    }

    // ---- 自由の子の「上」を、箱の高さより 300 大きくする → 箱が伸びる ----
    {
      const pg = await openShell(br.cdp, base, makeSite(app, 'fit-top'), 1280);
      let g = await call(pg, Q_GEOM);
      await freeUp(pg, g);
      await quiet(pg);
      g = await call(pg, Q_GEOM);
      const hBox = Math.ceil(g.root.h);
      await change(pg, 'd["ページ"][0]["中身"]["子"][1]["見た目"].pc["置く所"]["上"]=' + (hBox + 300) + ';');
      await quiet(pg);
      g = await call(pg, Q_GEOM);
      const e3 = g.kids.e3;
      const s = await call(pg, Q_SITE);
      ok('2 自由の子の「上」を、箱の高さより 300 大きくすると、箱が伸びて、子の下端が箱の中',
        e3 && g.root.y + g.root.h >= e3.y + e3.h - 1 && rootPc(s)['高さ'] > hBox + 300, { hBox, 高さ: rootPc(s)['高さ'], root: g.root, e3 });
      await pg.ev('window.v4studio.undo()');
      await quiet(pg);
      const s2 = await call(pg, Q_SITE);
      ok('2b 戻す 1 回で、「上」も高さも元に戻る(1 回で戻る)', rootPc(s2)['高さ'] === hBox && s2['ページ'][0]['中身']['子'][1]['見た目'].pc['置く所']['上'] === 20, { 高さ: rootPc(s2)['高さ'] });
      await pg.close();
    }

    // ---- 2000 を超える中身 → 「中身に合わせる」に戻る ----
    {
      const pg = await openShell(br.cdp, base, makeSite(app, 'fit-big'), 1280);
      let g = await call(pg, Q_GEOM);
      await freeUp(pg, g);
      await quiet(pg);
      await change(pg, 'd["ページ"][0]["中身"]["子"][1]["見た目"].pc["置く所"]["上"]=2100;');
      await quiet(pg);
      const s = await call(pg, Q_SITE);
      const pcv = rootPc(s);
      ok('3 2000 を超える中身 → 箱の高さが「中身に合わせる」に戻る(PC の値だけ・タブレットの差分は変わらない)',
        pcv['高さ'] === '中身に合わせる' && JSON.stringify(rootView(s).tablet) === '{"高さ":"中身に合わせる"}', { pc: pcv, tablet: rootView(s).tablet });
      await sleep(600);
      const st = await call(pg, Q_STATE);
      ok('3b そのあと止まる(続けて直し続けない・形が変わらない)', st.site === J(s), {});
      await pg.close();
    }

    // ---- 「切る」の箱は変わらない ----
    {
      const pg = await openShell(br.cdp, base, makeSite(app, 'fit-clip', { rootView: { pc: { '背景': '#dce6fb', '高さ': 120, 'はみ出し': '切る', '内余白': [20, 20, 20, 20] } }, e3View: { pc: { '位置': '自由', '置く所': { '左': 20, '上': 500 } }, tablet: { '位置': '並ぶ' } } }), 1280);
      const s0 = J(await call(pg, Q_SITE));
      await change(pg, 'd["ページ"][0]["中身"]["子"][0]["中身"]["字"]="changed text";');
      await quiet(pg);
      await sleep(800);
      const s = await call(pg, Q_SITE);
      ok('4 「切る」の箱は、中身がはみ出していても高さが変わらない(人の変更のあとも)', rootPc(s)['高さ'] === 120 && s['ページ'][0]['中身']['子'][0]['中身']['字'] === 'changed text' && s0 !== J(s), { 高さ: rootPc(s)['高さ'] });
      await pg.close();
    }

    // ---- タブレットの幅では何も変えない ----
    {
      const pg = await openShell(br.cdp, base, makeSite(app, 'fit-tab'), 1280);
      let g = await call(pg, Q_GEOM);
      await freeUp(pg, g);
      await quiet(pg);
      g = await call(pg, Q_GEOM);
      const h = Math.ceil(g.root.h);
      await pg.ev('window.v4studio.setWidth("tablet")');
      await quiet(pg);
      await change(pg, 'd["ページ"][0]["中身"]["子"][1]["見た目"].pc["置く所"]["上"]=' + (h + 400) + ';');
      await quiet(pg);
      await sleep(800);
      const s = await call(pg, Q_SITE);
      ok('5 タブレットの幅の間は、箱の高さを変えない(PC の値もタブレットの差分も)', rootPc(s)['高さ'] === h && JSON.stringify(rootView(s).tablet) === '{"高さ":"中身に合わせる"}', { 高さ: rootPc(s)['高さ'], tablet: rootView(s).tablet });
      await pg.close();
    }

    // ---- 戻す・やり直すのあとは動かない(はみ出した形に戻っても、勝手に直さない) ----
    {
      const pg = await openShell(br.cdp, base, makeSite(app, 'fit-undo'), 1280);
      let g = await call(pg, Q_GEOM);
      await freeUp(pg, g); // 段 1
      await quiet(pg);
      g = await call(pg, Q_GEOM);
      const h = Math.ceil(g.root.h);
      // 段 2: タブレットの幅の間に、PC の高さを小さくする(はみ出すが、見張りは PC の幅でしか動かない)
      await pg.ev('window.v4studio.setWidth("tablet")');
      await quiet(pg);
      await change(pg, 'd["ページ"][0]["中身"]["見た目"].pc["高さ"]=60;');
      await quiet(pg);
      await pg.ev('window.v4studio.setWidth("pc")');
      await quiet(pg);
      const sSmall = J(await call(pg, Q_SITE));
      // 段 3: PC の幅で、ふつうの変更 → 見張りが、段 3 の中で高さを戻す
      await change(pg, 'd["ページ"][0]["中身"]["子"][0]["中身"]["字"]="again";');
      await quiet(pg);
      const sGrown = await call(pg, Q_SITE);
      ok('6a 人の変更のあと、見張りが高さを戻す(人が小さくしたあとも、はみ出していれば戻る)', typeof rootPc(sGrown)['高さ'] === 'number' && rootPc(sGrown)['高さ'] > 60, { 高さ: rootPc(sGrown)['高さ'] });
      await pg.ev('window.v4studio.undo()');
      await quiet(pg);
      await sleep(1200);
      const st = await call(pg, Q_STATE);
      const sU = JSON.parse(st.site);
      ok('6b 戻す(はみ出した形=高さ 60 に戻る)のあと、見張りは動かない: 高さ 60 のまま・やり直せる', rootPc(sU)['高さ'] === 60 && st.canRedo === true && st.site.indexOf('"again"') < 0, { 高さ: rootPc(sU)['高さ'], canRedo: st.canRedo });
      // N3: 戻した直後(はみ出したまま)に、絵の名簿だけの入れかえ(setAssets)が来ても、見張りは動かない(変更が積まれない・やり直しの列が残る)
      await pg.ev('window.v4studio.setAssets([])');
      await sleep(1500);
      const st3 = await call(pg, Q_STATE);
      const s3 = JSON.parse(st3.site);
      delete s3['絵'];
      const sU2 = JSON.parse(st.site);
      delete sU2['絵'];
      ok('6b2 戻した直後に setAssets を呼んでも、見張りは動かない: 高さ 60 のまま・変更が積まれない・やり直しの列が残る', rootPc(s3)['高さ'] === 60 && J(s3) === J(sU2) && st3.canRedo === true, { 高さ: rootPc(s3)['高さ'], canRedo: st3.canRedo });
      await pg.ev('window.v4studio.redo()');
      await quiet(pg);
      await sleep(900);
      const st2 = await call(pg, Q_STATE);
      ok('6c やり直す(伸びた形)のあとも、勝手な変更が積まれない(同じ形・もう戻せない先は無い)', st2.site === J(sGrown) && st2.canRedo === false, { canRedo: st2.canRedo });
      const depth = await call(pg, Q_DEPTH);
      ok('6d 戻せる数 = 人の操作の数だけ(自由 1 + 高さ 1 + 字 1 = 3)', depth === 3, { depth, h, sSmall: sSmall.length });
      await pg.close();
    }

    // ---- 読むだけでは動かない ----
    {
      const id = makeSite(app, 'fit-ro', { rootView: { pc: { '背景': '#dce6fb', '高さ': 60, '内余白': [20, 20, 20, 20] } }, e3View: { pc: { '位置': '自由', '置く所': { '左': 20, '上': 300 } }, tablet: { '位置': '並ぶ' } } });
      const viewOnly = '&' + encodeURIComponent('見るだけ') + '=1';
      const pg = await openShell(br.cdp, base, id, 1280, viewOnly);
      const s0 = await call(pg, Q_SITE);
      await pg.ev('window.v4studio.change(function(d){d["ページ"][0]["中身"]["子"][0]["中身"]["字"]="x";})');
      await sleep(1200);
      const s1 = await call(pg, Q_SITE);
      ok('7 読むだけでは、はみ出していても何も変えない(形が同じ・戻せない)', J(s0) === J(s1) && rootPc(s1)['高さ'] === 60 && (await call(pg, Q_STATE)).canUndo === false, { 高さ: rootPc(s1)['高さ'] });
      await pg.close();
      // ふつうに開いただけでも(変更なし)勝手に直さない
      const pgN = await openShell(br.cdp, base, id, 1280);
      await sleep(1200);
      const s2 = await call(pgN, Q_SITE);
      ok('7b 開いただけでは直さない(変更の知らせが来た時だけ見る)', rootPc(s2)['高さ'] === 60 && (await call(pgN, Q_STATE)).canUndo === false, { 高さ: rootPc(s2)['高さ'] });
      await pgN.close();
    }
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-freedom-fit-browser-result.json'), JSON.stringify(R, null, 2));
  const opt = { workDir: ROOT, maxEntries: 5000 };
  for (let i = 0; i < 4; i++) {
    try { safeCleanTmp(TMP, opt); break; } catch (e) { if (i === 3) console.log('掃除できませんでした(あとで片づけてください): ' + TMP); else await sleep(2500); }
  }
  const items = Object.values(R.項目);
  const bad = items.filter((x) => !x.pass).length;
  console.log('\n通った ' + (items.length - bad) + ' / 全部 ' + items.length);
  process.exit(code || (bad ? 1 : 0));
}
main().then(() => finish(0), (e) => { console.log('× 台本が止まった ' + String((e && e.message) || e).slice(0, 300)); finish(1); });
