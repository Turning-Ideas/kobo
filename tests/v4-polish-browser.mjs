// 区切り B の画面点検の直し(所見 1〜4 と小さな直し)の台本。
// 動かし方: node tests/v4-polish-browser.mjs
// 見る事: ① 空のページに黄色い説明の帯が出ない(「+」だけ) ② 書き出しの帯は 1 行で、場所・ページ数などの説明の字が 0 ③ 気をつける事の行は短い(ページの名前+種類の短い名前・全文は title)
//         ④ 右の欄の組は畳める(種類ごとに、はじめに開く組が違う・値のある組に点・開け閉めをおぼえる) ⑤ 幅 1100 で右の欄が開くと左の欄が閉じる(1280 では閉じない)
//         ⑥ 名前の札が、選んだ物の字に重ならない ⑦ レイヤーの行は名前 1 つ(2 重にならない) ⑧ 右の欄の頭は名前 1 つ・位置の切りかえが欄の右端で切れない
// この PC の中(127.0.0.1)だけ・空き番号(0 番)・外へは通信しない。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 書き先: 出力/_tmp/v4polish-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-final/(画面撮り)・出力/_tmp/v4-polish-browser-result.json
// 台本の自己確かめ: 環境変数 V4_TEST_PUBLIC で、見る public/ を 出力/_tmp/ の下の物に変えられる(わざと壊した写しで、台本が落ちるかを見る)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { 気をつける事 } from '../public/shared/checks.mjs';
import { checkSite } from '../public/shared/model.mjs';
import { NAMES, NOTICES } from '../public/v4/words.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', 'v4polish-' + process.pid);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-final');
const PUB_SRC = process.env.V4_TEST_PUBLIC && path.resolve(process.env.V4_TEST_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep) ? path.resolve(process.env.V4_TEST_PUBLIC) : path.join(ROOT, 'public');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = Object.assign({ pass: !!pass }, detail); console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 600)); };
const len = (s) => [...String(s)].length;

async function openPage(cdp, url, w, h) {
  const t = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const a = await cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: true });
  const sessionId = a.sessionId;
  const S = (m, p) => cdp.send(m, p, sessionId);
  const errors = [];
  const hnd = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Runtime.exceptionThrown') errors.push('例外 ' + ((p.exceptionDetails.exception || {}).description || p.exceptionDetails.text || '').slice(0, 140));
    else if (m.method === 'Log.entryAdded' && p.entry.level === 'error' && !(p.entry.text || '').startsWith('Failed to load resource')) errors.push('ログ ' + (p.entry.text || '').slice(0, 140));
  };
  cdp.handlers.push(hnd);
  for (const d of ['Page', 'Runtime', 'Log']) await S(d + '.enable');
  await S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  await S('Page.navigate', { url });
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + ((r.exceptionDetails.exception || {}).description || '').slice(0, 120));
    return r.result.value;
  };
  const waitFor = async (expr, ms = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try { if (await ev(expr)) return true; } catch (e) { /* まだ */ }
      await sleep(100);
    }
    return false;
  };
  const shot = async (file) => { const r = await S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(hnd), 1); try { await cdp.send('Target.closeTarget', { targetId: t.targetId }); } catch (e) { /* 閉じた */ } };
  return { ev, waitFor, shot, close, errors, S };
}
const j = async (pg, expr) => JSON.parse(await pg.ev('JSON.stringify(' + expr + ')'));

// 見本: p1 = e2 大見出し / e3 「、」が多い字 / e4 読みにくい色の字 / e5 リンクの字 / e6 箱(e7 字・e8 ボタン)   p2 = 空のページ
function makeSite(app) {
  const made = app.store.createSite('区切りBの直しの試験');
  const file = path.join(app.store.siteDir(made.site.id), 'site.json');
  const site = JSON.parse(fs.readFileSync(file, 'utf8'));
  const T = (id, 字, extra = {}, look) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p', ...extra }, ...(look ? { 見た目: look } : {}) });
  site.ページ[0].名前 = 'トップ';
  site.ページ[0].中身 = { id: 'e1', 種類: 'box', 中身: {}, 見た目: { pc: { 背景: '#ffffff', 内余白: [40, 40, 40, 40] } }, 子: [
    T('e2', 'ようこそ', { 見出しの段: 'h1' }),
    T('e3', '朝は早く、昼は静かで、夜は賑やかで、とても楽しい店です'),
    T('e4', '読みにくい字', {}, { pc: { 字の色: '#cccccc' } }),
    T('e5', 'メニューへ', { リンク: { ページ: 'p2' } }),
    { id: 'e6', 種類: 'box', 中身: {}, 見た目: { pc: { 背景: '#eef2fb', 内余白: [16, 16, 16, 16] } }, 子: [
      T('e7', '箱の中の字'),
      { id: 'e8', 種類: 'button', 中身: { 字: '押す' } },
    ] },
  ] };
  site.ページ.push({ id: 'p2', ファイル名: 'empty', 名前: 'から', 中身: { id: 'e10', 種類: 'box', 中身: {}, 子: [] } });
  const c = checkSite(site);
  if (!c.ok) throw new Error('見本のサイトが model の確かめを通らない ' + JSON.stringify(c.errors.slice(0, 3)));
  fs.writeFileSync(file, JSON.stringify(site));
  return { id: made.site.id, site };
}

async function openShell(cdp, base, id, w, h) {
  const pg = await openPage(cdp, base + '/v4/?site=' + id, w, h);
  await pg.waitFor('!!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas["測り"]())', 12000);
  await pg.waitFor('!!document.querySelector(".v4-warn-badge") && !!document.querySelector("[data-surface=look]") && !!document.querySelector(".v4t-root")', 8000);
  await sleep(300);
  return pg;
}
const selectAndWait = async (pg, id) => {
  await pg.ev(`window.v4studio.select(${JSON.stringify(id)})`);
  await pg.waitFor(`(() => { const f = document.querySelector('[data-ov=frame]'); return !!f && !f.hidden && f.getBoundingClientRect().width > 0 && document.querySelector('.pp-look [data-group], .pp-root') !== null; })()`, 5000);
  await sleep(250);
};

async function main() {
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB_SRC, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const { id, site } = makeSite(app);
  const expected = 気をつける事(site);
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;

    // ===== 幅 1280 =====
    const pg = await openShell(br.cdp, base, id, 1280, 900);
    await pg.shot(path.join(SHOT, '01_開いた直後.png'));

    // ---- 箱を選んだ時・文字を選んだ時(組の畳み)・右の欄の頭 ----
    await selectAndWait(pg, 'e6');
    await pg.shot(path.join(SHOT, '02_箱を選んだ時.png'));
    const boxGroups = await j(pg, `[...document.querySelectorAll('.pp-look [data-group]')].map((d) => ({ id: d.dataset.group, open: d.open }))`);
    const boxOpen = boxGroups.filter((g) => g.open).map((g) => g.id).sort().join(',');
    const head = await j(pg, `(() => { const h = document.querySelector('.pp-head'); const seg = document.querySelector('.pp-seg'); const row = seg && seg.closest('.pp-row'); const sb = seg && seg.getBoundingClientRect(); const rb = row && row.getBoundingClientRect(); const pane = document.querySelector('.v4-right').getBoundingClientRect();
      return { 頭の字: h ? h.textContent.trim() : null, 名前の数: document.querySelectorAll('.pp-head .pp-name').length, 札の数: [...document.querySelectorAll('.pp-head *')].filter((e) => e.children.length === 0 && e.textContent.trim()).length, segRight: sb ? sb.right : null, rowRight: rb ? rb.right : null, paneRight: pane.right, segBtnScroll: seg ? [...seg.querySelectorAll('button')].map((b) => b.scrollWidth - b.clientWidth) : null }; })()`);
    ok('直し 4 右の欄の頭: 「箱 箱」でなく名前 1 つ(絵記号+名前)・位置の切りかえが欄の右端で切れない', head.名前の数 === 1 && head.頭の字 === NAMES.box && head.segRight !== null && head.segRight <= head.rowRight + 0.5 && head.rowRight <= head.paneRight && head.segBtnScroll.every((x) => x <= 0), head);
    ok('直し 2 右の欄: 箱を選ぶと、はじめに開く組は「並び方」「色」だけ(あとは畳んである)', boxOpen === 'color,layout' && boxGroups.length >= 5, { 開いた組: boxOpen, 組: boxGroups.map((g) => g.id + (g.open ? '+' : '-')).join(' ') });

    await selectAndWait(pg, 'e4');
    await pg.shot(path.join(SHOT, '03_文字を選んだ時.png'));
    const txt = await j(pg, `[...document.querySelectorAll('.pp-look [data-group]')].map((d) => ({ id: d.dataset.group, open: d.open, mark: !!d.querySelector('.pp-group-mark') && !d.querySelector('.pp-group-mark').hidden }))`);
    const txtOpen = txt.filter((g) => g.open).map((g) => g.id).sort().join(',');
    const colorMark = txt.find((g) => g.id === 'color');
    const marks = txt.filter((g) => g.mark).map((g) => g.id).sort().join(',');
    ok('直し 2 文字を選ぶと、はじめに開く組は「中身」「字」だけ・値のある組(字の色=色)にだけ点の印', txtOpen === 'content,font' && colorMark && colorMark.mark && marks === 'color', { 開いた組: txtOpen, 点の組: marks });

    // 開け閉めをおぼえる: 色の組を手で開く → 別の物を選んで戻っても開いている
    const clickSummary = async (gid) => { await pg.ev(`document.querySelector('.pp-look [data-group="${gid}"] summary').click()`); await sleep(120); };
    await clickSummary('color');
    await selectAndWait(pg, 'e7');
    await selectAndWait(pg, 'e4');
    const remembered = await j(pg, `[...document.querySelectorAll('.pp-look [data-group]')].filter((d) => d.open).map((d) => d.dataset.group).sort().join(',')`);
    ok('直し 2 組の開け閉めは、このページを開いている間おぼえる(色を開いた → 選び直しても開いたまま)', remembered === 'color,content,font', { 開いた組: remembered });
    await clickSummary('color'); // 閉じておく
    const sizes = await j(pg, `(() => { const b = document.querySelector('.v4-right .v4-pane-body'); return { 高さ: b.scrollHeight, 窓: b.clientHeight }; })()`);
    ok('直し 2 右の欄は、文字を選んだ時、縦に 2 画面以内に収まる(畳む前は長かった)', sizes.高さ <= sizes.窓 * 2, sizes);

    // 右の欄を下まで送った形(全部の組を開いて、いちばん下へ)
    await pg.ev(`document.querySelectorAll('.pp-look [data-group]').forEach((d) => { d.open = true; }); const b = document.querySelector('.v4-right .v4-pane-body'); b.scrollTop = b.scrollHeight;`);
    await sleep(250);
    await pg.shot(path.join(SHOT, '04_右の欄を下まで.png'));
    await pg.ev(`document.querySelectorAll('.pp-look [data-group]').forEach((d) => { if (d.dataset.group !== 'content' && d.dataset.group !== 'font') d.open = false; }); document.querySelector('.v4-right .v4-pane-body').scrollTop = 0;`);

    // ---- 名前の札 ----
    const labelCase = async (sel) => {
      await selectAndWait(pg, sel);
      return j(pg, `(() => { const l = document.querySelector('[data-ov=label]').getBoundingClientRect(); const f = document.querySelector('[data-ov=frame]').getBoundingClientRect(); const st = document.querySelector('.v4-stage').getBoundingClientRect();
        return { 札の下: Math.round(l.bottom), 枠の上: Math.round(f.top), 札の上: Math.round(l.top), 見える上端: Math.round(st.top), 札の字: document.querySelector('[data-ov=label]').textContent, 札の高さ: Math.round(l.height) }; })()`);
    };
    const l1 = await labelCase('e3');
    const l2 = await labelCase('e7');
    ok('小さな直し: 名前の札は枠の外の上に出て、選んだ物の字に重ならない(上に余白がある時)', l1.札の下 <= l1.枠の上 + 1 && l1.札の上 >= l1.見える上端 && l2.札の下 <= l2.枠の上 + 1 && l2.札の上 >= l2.見える上端, { 字3: l1, 字7: l2 });

    // ---- レイヤー ----
    await pg.ev('document.querySelector("[data-rail=layers]").click()');
    await pg.waitFor('!!document.querySelector("#v4-left:not([hidden]) .v4t-row")', 5000);
    await sleep(300);
    const rows = await j(pg, `[...document.querySelectorAll('.v4t-row')].map((b) => { const c = b.querySelector('[data-caret]'); return { id: b.dataset.id, 字: [...b.childNodes].filter((n) => n !== c).map((n) => n.textContent).join('').trim(), 開け閉めの印: c ? c.getAttribute('aria-hidden') : null, 名前の数: b.querySelectorAll('.v4t-name, .v4t-head').length, 絵記号: b.querySelectorAll('svg').length }; })`); // 開け閉めの印(読み上げない三角)は名前に数えない(印が出来てから、この見比べが古くなっていた)
    const text2 = rows.find((r) => r.id === 'e2');
    const boxRow = rows.find((r) => r.id === 'e6');
    ok('直し 4 レイヤーの行は名前 1 つ(字なら字の頭だけ・箱なら種類の名前だけ)・絵記号つき', rows.length === 8 && rows.every((r) => r.名前の数 === 1 && r.絵記号 >= 1) && text2.字 === 'ようこそ' && boxRow.字 === NAMES.box && rows.every((r) => r.開け閉めの印 === null || r.開け閉めの印 === 'true'), { 行: rows.map((r) => r.字).join(' | ') });
    await selectAndWait(pg, 'e3');
    await pg.shot(path.join(SHOT, '08_レイヤー.png'));
    await pg.ev('document.querySelector("[data-rail=layers]").click()');

    // ---- 気をつける事の一覧 ----
    await pg.ev('document.querySelector(".v4-warn-badge").click()');
    await pg.waitFor('!document.querySelector(".v4-warn-pop").hidden', 3000);
    const warn = await j(pg, `[...document.querySelectorAll('.v4-warn-row')].map((r) => ({ 字: r.querySelector('.v4-warn-text').textContent, 全文: r.title, h: Math.round(r.getBoundingClientRect().height), w: Math.round(r.getBoundingClientRect().width) }))`);
    const shorts = [NAMES.warnAlt, NAMES.warnLink, NAMES.warnH1, NAMES.warnComma, NAMES.warnColor];
    ok('直し 1d 気をつける事の行は「ページの名前+種類の短い名前」(24 字以内・数は件数と同じ・全文は title・行は 44px 以上)',
      warn.length === expected.length && warn.every((r) => len(r.字) <= 24 && shorts.some((s) => r.字.endsWith(s)) && r.h >= 44) && warn.map((r) => r.全文).sort().join('\n') === expected.map((x) => x['文']).sort().join('\n'), { 件数: warn.length, 行: warn.map((r) => r.字) });
    const titles = await j(pg, `[...document.querySelectorAll('.v4-warn-group-title')].map((e) => e.textContent)`);
    ok('直し 1d 一覧の組の見出しも短い名前+件数だけ', titles.length > 0 && titles.every((t) => len(t) <= 12 && /\d$/.test(t)), { 見出し: titles });
    await pg.shot(path.join(SHOT, '07_気をつける事の一覧.png'));
    await pg.ev('document.querySelector(".v4-warn-pop .v4-ib").click()');

    // ---- 書き出しの帯 ----
    await pg.ev('window.open = () => null');
    await pg.ev('document.getElementById("btn-preview").click()');
    await pg.waitFor('!!document.querySelector("#output-result .out-link")', 8000);
    const prevBar = await j(pg, `(() => { const b = document.getElementById('output-result'); const a = b.querySelector('.out-link'); return { 字: b.textContent.trim(), 行: b.querySelectorAll('.v4-out-row').length, 高さ: Math.round(b.getBoundingClientRect().height), 下見を開く: a ? { title: a.title, href: a.getAttribute('href'), w: a.getBoundingClientRect().width, h: a.getBoundingClientRect().height } : null }; })()`);
    ok('直し 1b 下見の帯: 1 行・短い知らせ「下見を作りました」・「下見を開く」の絵記号(44px)・場所や枚数の字なし',
      prevBar.行 === 1 && prevBar.字 === NOTICES.previewed && prevBar.下見を開く && prevBar.下見を開く.title === NAMES.openPreview && prevBar.下見を開く.w >= 44 && prevBar.下見を開く.h >= 44 && prevBar.高さ <= 90, prevBar);
    await pg.ev('document.getElementById("btn-export").click()');
    await pg.waitFor('!!document.querySelector("#output-result .out-copy")', 8000);
    await sleep(200);
    const expBar = await j(pg, `(() => { const b = document.getElementById('output-result'); const c = b.querySelector('.out-copy'); const x = b.querySelector('.out-close');
      return { 字: b.textContent.trim(), 行: b.querySelectorAll('.v4-out-row').length, 高さ: Math.round(b.getBoundingClientRect().height), 説明の字: ['場所', 'ページ', 'ファイル', '枚', '個', 'フォルダ'].filter((w) => b.textContent.includes(w)), 事実の表: b.querySelectorAll('dl, .out-facts, .out-fact').length, コピー: c ? { title: c.title, w: c.getBoundingClientRect().width, h: c.getBoundingClientRect().height } : null, 閉じる: x ? { w: x.getBoundingClientRect().width, h: x.getBoundingClientRect().height } : null, 字の大きさ: parseFloat(getComputedStyle(b.querySelector('.out-title')).fontSize) }; })()`);
    ok('直し 1b 書き出しの帯: 1 行・「書き出しました」だけ・場所/ページ数/ファイル数の字 0・「場所をコピー」と「閉じる」の絵記号(44px)',
      expBar.行 === 1 && expBar.字 === NOTICES.exported && expBar.説明の字.length === 0 && expBar.事実の表 === 0 && expBar.コピー && expBar.コピー.title === NAMES.copyPlace && expBar.コピー.w >= 44 && expBar.コピー.h >= 44 && expBar.閉じる.w >= 44 && expBar.字の大きさ >= 14 && expBar.高さ <= 90, expBar);
    await pg.shot(path.join(SHOT, '06_書き出した直後.png'));
    await pg.ev('document.querySelector("#output-result .out-close").click()');

    // ---- 区切り B のコード点検(高 2 のつづき): 絵の名簿の入れかえは履歴に積まない・写しを書きかえても響かない ----
    const asset = await j(pg, `(() => { const s = window.v4studio; const before = { u: s.canUndo(), st: s.saveState(), ver: JSON.stringify(s.site.read().名前) };
      const r = s.setAssets([{ id: 'a1', ファイル名: 'x.png' }]); const list = s.site.read().絵;
      const bad = s.setAssets('だめ'); const bad2 = s.setAssets([null]);
      return { before, r, bad, bad2, u: s.canUndo(), st: s.saveState(), n: list.length, id: list[0] && list[0].id, still: s.site.read().絵.length }; })()`);
    ok('点検 高 2: 絵の名簿の入れかえ(setAssets)は、履歴に積まない・「変更あり」にしない・名簿が site.read() に出る・形の違う物は断る',
      asset.r === true && asset.bad === false && asset.bad2 === false && asset.before.u === false && asset.u === false && asset.before.st === 'saved' && asset.st === 'saved' && asset.n === 1 && asset.id === 'a1' && asset.still === 1, asset);
    const copyCase = await j(pg, `(() => { const s = window.v4studio; const a = s.site.read(); const name = a.名前; a.名前 = '書きかえた'; a.ページ.length = 0; const b = s.site.read(); return { name, 後: b.名前, ページ: b.ページ.length, u: s.canUndo(), st: s.saveState() }; })()`);
    ok('点検 高 2: site.read() の写しを書きかえても、本物のサイトは変わらない(戻す履歴も保存の印も動かない)', copyCase.後 === copyCase.name && copyCase.ページ >= 2 && copyCase.u === false && copyCase.st === 'saved', copyCase);
    await pg.ev('window.v4studio.setAssets([])');

    // ---- 空のページ ----
    await pg.ev('window.v4studio.selectPage("p2")');
    await pg.waitFor('!document.getElementById("v4-plus").hidden', 5000);
    await pg.waitFor('(() => { const m = window.v4studio.canvas["測り"](); return !!m; })()', 5000);
    await sleep(900);
    const empty = await j(pg, `(() => { const n = document.querySelector('.canvas-note'); const p = document.getElementById('v4-plus').getBoundingClientRect(); return { 帯の字: n ? n.textContent : null, 帯が見える: !!n && !n.hidden && n.getBoundingClientRect().height > 0, 画面の字: document.getElementById('v4-stage').innerText, 丸い印: p.width, 説明の語: ['まだ何も', 'ありません'].filter((w) => document.getElementById('v4-stage').innerText.includes(w)) }; })()`);
    ok('直し 1a 空のページ: 黄色い説明の帯が出ない・大きな「+」だけ(窓の「準備しています」は準備中だけ)', empty.帯が見える === false && empty.説明の語.length === 0 && empty.丸い印 >= 44, empty);
    await pg.shot(path.join(SHOT, '05_空のページ.png'));
    await pg.ev('window.v4studio.selectPage("p1")');
    ok('例外・エラーの記録 0(1280)', pg.errors.length === 0, { エラー: pg.errors.slice(0, 4) });

    await pg.close();

    // ---- 幅 1280: 右の欄が開いても、左の欄は閉じない(広い画面) ----
    const pw = await openShell(br.cdp, base, id, 1280, 900);
    await pw.ev('document.querySelector("[data-rail=add]").click()');
    await pw.waitFor('!document.getElementById("v4-left").hidden', 3000);
    await pw.ev('window.v4studio.select("e3")');
    await pw.waitFor('!document.getElementById("v4-right").hidden', 3000);
    await sleep(200);
    const wide = await j(pw, `({ 左: !document.getElementById('v4-left').hidden, 右: !document.getElementById('v4-right').hidden })`);
    ok('直し 3 幅 1280 では、右の欄が開いても左の欄は開いたまま', wide.左 && wide.右, wide);
    await pw.close();

    // ===== 幅 1100(1200 未満): 右を開くと左が閉じる =====
    const pn = await openShell(br.cdp, base, id, 1100, 800);
    await pn.ev('document.querySelector("[data-rail=add]").click()');
    await pn.waitFor('!document.getElementById("v4-left").hidden', 3000);
    await pn.ev('window.v4studio.select("e3")');
    await pn.waitFor('!document.getElementById("v4-right").hidden', 3000);
    await sleep(250);
    const narrow = await j(pn, `({ 左: !document.getElementById('v4-left').hidden, 右: !document.getElementById('v4-right').hidden, 真ん中: Math.round(document.querySelector('.v4-center').getBoundingClientRect().width), 白い画面: Math.round(document.getElementById('v4-screen').getBoundingClientRect().width) })`);
    ok('直し 3 幅 1100: 右の欄が開く時に左の欄が閉じる(真ん中が 500px 以上残る)', narrow.左 === false && narrow.右 === true && narrow.真ん中 >= 500, narrow);
    // そのあと、左を開き直せる(右は開いたまま・左は上に重なる)
    await pn.ev('document.querySelector("[data-rail=layers]").click()');
    await pn.waitFor('!document.getElementById("v4-left").hidden', 3000);
    ok('直し 3 幅 1100: 左を開き直せる', true, {});
    await pn.close();

    // ===== 幅 1024 の撮り直し =====
    const p1024 = await openShell(br.cdp, base, id, 1024, 800);
    await p1024.ev('window.v4studio.select("e6")');
    await p1024.waitFor('!document.getElementById("v4-right").hidden', 3000);
    await sleep(350);
    await p1024.shot(path.join(SHOT, '09_幅1024_箱を選んで右が開いた時.png'));
    await p1024.ev('window.v4studio.select(null); window.v4studio.right.close(); document.querySelector("[data-rail=add]").click()');
    await p1024.waitFor('!document.getElementById("v4-left").hidden', 3000);
    await sleep(350);
    await p1024.shot(path.join(SHOT, '10_幅1024_左の足すを開いた時.png'));
    ok('例外・エラーの記録 0(1024・1100)', p1024.errors.length === 0 && pn.errors.length === 0, { エラー: p1024.errors.concat(pn.errors).slice(0, 4) });
    await p1024.close();
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-polish-browser-result.json'), JSON.stringify(R, null, 2));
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
