// W16 が通す「ページの欄・気をつける事」の台本(設計書 第 4 版 7-3 の W16-1)。
// 動かし方: node tests/v4-pages-checks-browser.mjs
// この PC の中(127.0.0.1)だけ・空き番号(0 番)・外へは通信しない。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 待ちは「状態」で待つ(決まった時間だけ待たない)。
// 書き先: 出力/_tmp/v4pages-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-pages/(画面撮り)・出力/_tmp/v4-pages-browser-result.json
// 台本の自己確かめ: 環境変数 V4_TEST_PUBLIC で、見る public/ を 出力/_tmp/ の下の物に変えられる(わざと壊した写しで、台本が落ちるかを見るため)。
//
// 今の画面の tests/pages.test.mjs(Node)のうち、断る名前・上限・リンクの外れ・複製の id の決まりは、同じ計画(public/pages.js の plan*)を
// v4 の画面が使っているので、この台本では画面から押して見る(足す 30 まで・名前の断り・最初のページ・消す前の確かめ・戻す 1 回)。
// 写さなかった物: ファイル名の断り(v4 の行は名前だけで、ファイル名は欄に出さない=設計書 1-4。tests/pages.test.mjs が計画で見る)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { 気をつける事 } from '../public/shared/checks.mjs';
import { LIMITS } from '../public/shared/model.mjs';
import { NOTICES } from '../public/v4/words.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', 'v4pages-' + process.pid);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-pages');
const PUB_SRC = process.env.V4_TEST_PUBLIC && path.resolve(process.env.V4_TEST_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep) ? path.resolve(process.env.V4_TEST_PUBLIC) : path.join(ROOT, 'public');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = Object.assign({ pass: !!pass }, detail); console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 700)); };

// ---------- ページを開く ----------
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
const inPage = (fn, ...args) => '(' + fn.toString() + ').apply(null,' + JSON.stringify(args) + ')';
const call = async (pg, fn, ...args) => JSON.parse(await pg.ev('JSON.stringify(' + inPage(fn, ...args) + ')'));

// ---------- 画面の中で動かす小さな関数 ----------
const Q_SITE = () => JSON.parse(JSON.stringify(window.v4studio.site.read()));
const Q_NAMES = () => window.v4studio.site.read()['ページ'].map((p) => p['名前']);
const Q_IDS = () => window.v4studio.site.read()['ページ'].map((p) => p.id);
const Q_ROWS = () => [...document.querySelectorAll('.v4-page-select')].map((b) => ({ id: b.dataset.pageId, name: b.textContent, cur: b.getAttribute('aria-current') === 'page' }));
const Q_BADGE = () => { const b = document.querySelector('.v4-warn-badge'); if (!b) return null; const r = b.getBoundingClientRect(); return { 出る: !b.hidden && r.width > 0, 字: b.textContent, 名: b.getAttribute('aria-label'), w: r.width, h: r.height }; };
const Q_TOAST = () => { const t = document.getElementById('v4-toast'); return t.hidden ? '' : t.textContent; };
const Q_CENTER = (sel) => { const e = document.querySelector(sel); if (!e) return null; e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; };
// 窓の測りに、その物がもう入っている(ページが切りかわって描き直された)
const Q_HAS = (id) => { const m = window.v4studio.canvas['測り'](); const c = /^e[0-9]+$/.test(id) ? id : 'e-' + id; return !!m && m.items.some((i) => i[0] === c); };

// 本物のマウス(その点に実際に当たる物が押される)
async function clickAt(pg, x, y) {
  const m = (type) => pg.S('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: type === 'mouseMoved' ? 0 : 1 });
  await m('mouseMoved'); await m('mousePressed'); await m('mouseReleased');
}
async function clickSel(pg, sel) {
  const c = await call(pg, Q_CENTER, sel);
  if (!c) throw new Error('押す所が無い ' + sel);
  await clickAt(pg, c.x, c.y);
  return c;
}
async function key(pg, k, code, vk, text) {
  await pg.S('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: vk, ...(text ? { text } : {}) });
  await pg.S('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: vk });
}
const pagesOf = async (pg) => (await call(pg, Q_SITE))['ページ'];
const waitPages = (pg, n) => pg.waitFor('window.v4studio.site.read()["ページ"].length === ' + n, 5000);
const undo = async (pg) => { await pg.ev('document.getElementById("btn-undo").click()'); };
const sigPages = (pages) => pages.map((p) => p.id + ':' + p['名前']).join('|');

// ---------- 見本のサイト ----------
//  p1(index・トップ): e2 大見出し / e3 「、」が多い字 / e4 読みにくい色の字 / e5 メニュー(p2)へのリンク
//  p2(menu・メニュー): e11 字(大見出しなし)   p3(about・メニュー=同じ名前): e21 字(大見出しなし)
function makeSite(app) {
  const made = app.store.createSite('ページと気をつける事の試験');
  const file = path.join(app.store.siteDir(made.site.id), 'site.json');
  const site = JSON.parse(fs.readFileSync(file, 'utf8'));
  const T = (id, 字, extra = {}, look) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p', ...extra }, ...(look ? { 見た目: look } : {}) });
  site.ページ[0].名前 = 'トップ';
  site.ページ[0].中身 = { id: 'e1', 種類: 'box', 中身: {}, 見た目: { pc: { 背景: '#ffffff' } }, 子: [
    T('e2', 'ようこそ', { 見出しの段: 'h1' }),
    T('e3', '朝は早く、昼は静かで、夜は賑やかで、とても楽しい店です'),
    T('e4', '読みにくい字', {}, { pc: { 字の色: '#cccccc' } }),
    T('e5', 'メニューへ', { リンク: { ページ: 'p2' } }),
  ] };
  site.ページ.push({ id: 'p2', ファイル名: 'menu', 名前: 'メニュー', 中身: { id: 'e10', 種類: 'box', 中身: {}, 子: [T('e11', 'コーヒー')] } });
  site.ページ.push({ id: 'p3', ファイル名: 'about', 名前: 'メニュー', 中身: { id: 'e20', 種類: 'box', 中身: {}, 子: [T('e21', 'お店について')] } });
  fs.writeFileSync(file, JSON.stringify(site));
  return { id: made.site.id, site };
}

async function openShell(cdp, base, id) {
  const pg = await openPage(cdp, base + '/v4/?site=' + id, 1280, 900);
  await pg.waitFor('!!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas["測り"]())', 12000);
  await pg.waitFor('!!document.querySelector(".v4-page-select") && !!document.querySelector(".v4-warn-badge")', 8000); // 部品が付いた
  await pg.ev('document.querySelector("[data-rail=pages]").click()');
  await pg.waitFor('!!document.querySelector("#v4-left:not([hidden]) .v4-page-select")', 6000);
  await pg.waitFor(inPage(Q_HAS, 'e1'), 8000);
  await sleep(300); // 欄が開いて窓が縮む(見た目の動き)が止まる
  return pg;
}

// W16-1a: 並びと見た目
async function listCase(pg, base) {
  const rows = await call(pg, Q_ROWS);
  const look = await pg.ev(`(() => {
    const bs = [...document.querySelectorAll('.v4-page-select, .v4-page-act, .v4-page-add')];
    const small = bs.filter((b) => { const r = b.getBoundingClientRect(); return r.height < 44 || r.width < 44; }).length;
    const px = [...document.querySelectorAll('.v4-pages *')].filter((e) => e.children.length === 0 && e.textContent.trim()).map((e) => parseFloat(getComputedStyle(e).fontSize));
    const surf = document.querySelector('.v4-pages').closest('.v4-surface');
    return JSON.stringify({ 押す所の数: bs.length, 小さい: small, 字の最小: Math.min(...px), 欄の横はみ出し: surf.scrollWidth - surf.clientWidth, style属性: document.querySelectorAll('.v4-pages [style]').length,
      説明の文: [...document.querySelectorAll('.v4-pages p')].length, 行の字: [...document.querySelectorAll('.v4-page-select')].map((b) => b.textContent) });
  })()`);
  const L = JSON.parse(look);
  const names = await call(pg, Q_NAMES);
  return { rows, L, names, 合う: rows.length === 3 && rows.map((r) => r.name).join('|') === 'トップ|メニュー|メニュー' && rows[0].cur && !rows[1].cur
    && L.小さい === 0 && L.字の最小 >= 14 && L.欄の横はみ出し <= 0 && L.style属性 === 0 && L.説明の文 === 0 && L.押す所の数 === 3 + 5 + 1 };
}

// W16-1b: ページを選ぶと真ん中が切りかわる
async function selectCase(pg) {
  await clickSel(pg, '.v4-page-select[data-page-id="p2"]');
  const moved = await pg.waitFor(inPage(Q_HAS, 'e10') + ' && window.v4studio.page() === "p2"', 8000);
  const cur = (await call(pg, Q_ROWS)).find((r) => r.cur);
  await clickSel(pg, '.v4-page-select[data-page-id="' + (await pagesOf(pg))[0].id + '"]');
  const back = await pg.waitFor(inPage(Q_HAS, 'e1') + ' && window.v4studio.page() !== "p2"', 8000);
  return { moved, 行の印: cur && cur.id, back, 合う: moved && cur && cur.id === 'p2' && back };
}

// W16-1c: 足す・名前・順番・複製・消す(それぞれ 戻す 1 回で元)
async function editCases(pg) {
  const out = [];
  const base = sigPages(await pagesOf(pg));
  const same = async () => sigPages(await pagesOf(pg)) === base;
  const push = (name, 合う, extra = {}) => out.push({ name, 合う: !!合う, ...extra });

  // 足す(2026-12-13 から: 最後ではなく、今のページのすぐ次に入る。設計書_ズームとページの並び.md の 3)
  const curAt = await pg.ev(`window.v4studio.site.read()['ページ'].findIndex((p) => p.id === window.v4studio.page())`);
  await clickSel(pg, '.v4-page-add');
  await waitPages(pg, 4);
  let ps = await pagesOf(pg);
  const nw = ps[curAt + 1];
  push('足す: 今のページのすぐ次に 1 枚・名前「ページ4」・選ばれて真ん中が切りかわる', curAt >= 0 && ps.length === 4 && !!nw && nw['名前'] === 'ページ4' && nw['ファイル名'] === 'page4' && (await pg.ev('window.v4studio.page()')) === nw.id,
    { 今のページの番目: curAt, 名前: nw && nw['名前'] });
  await undo(pg); await waitPages(pg, 3);
  push('足す: 戻す 1 回で元', await same());

  // 名前を変える(押す所 → 打つ → Enter)
  await pg.ev('window.v4studio.selectPage("p2")');
  await clickSel(pg, '[data-act=rename]');
  await pg.waitFor('document.activeElement && document.activeElement.classList.contains("v4-page-input")', 3000);
  await pg.S('Input.insertText', { text: '品書き' });
  await key(pg, 'Enter', 'Enter', 13, '\r');
  await pg.waitFor('window.v4studio.site.read()["ページ"][1]["名前"] === "品書き"', 4000);
  push('名前: 「品書き」に変わり、入力欄が閉じる', (await call(pg, Q_NAMES))[1] === '品書き' && (await pg.ev('!document.querySelector(".v4-page-input")')));
  await undo(pg);
  await pg.waitFor('window.v4studio.site.read()["ページ"][1]["名前"] === "メニュー"', 4000);
  push('名前: 戻す 1 回で元', await same());

  // 名前の断り(空・61 字)。入力欄は開いたまま・名前は変わらず・断りの文が出る
  const bad = [];
  for (const [label, value, notice] of [['空', '   ', 'nameRange'], ['61 字', 'あ'.repeat(LIMITS.名前字数 + 1), 'nameRange']]) {
    await pg.ev('window.v4studio.notify("")');
    await clickSel(pg, '[data-act=rename]');
    await pg.waitFor('document.activeElement && document.activeElement.classList.contains("v4-page-input")', 3000);
    await pg.ev('(() => { const i = document.activeElement; i.value = ' + JSON.stringify(value) + '; })()');
    await key(pg, 'Enter', 'Enter', 13, '\r');
    const toast = await pg.waitFor('document.getElementById("v4-toast") && !document.getElementById("v4-toast").hidden', 3000) ? await call(pg, Q_TOAST) : '';
    const open = await pg.ev('!!document.querySelector(".v4-page-input")');
    bad.push({ label, toast, open, 名前そのまま: await same() });
    await key(pg, 'Escape', 'Escape', 27);
    await pg.waitFor('!document.querySelector(".v4-page-input")', 3000);
  }
  push('名前の断り(空・61 字): 文が出る・入力欄は開いたまま・名前は変わらない・Esc で閉じる', bad.every((b) => /^名前は 1〜60 字/.test(b.toast) && b.open && b.名前そのまま), { bad });

  // 順番: p3 を上へ → 下へ。最初のページは動かせない・p2 は上へも動かせない
  await pg.ev('window.v4studio.selectPage("p3")');
  await pg.waitFor('document.querySelector("[data-act=up]") && !document.querySelector("[data-act=up]").disabled', 3000);
  await clickSel(pg, '[data-act=up]');
  await pg.waitFor('window.v4studio.site.read()["ページ"][1].id === "p3"', 4000);
  let ids = await call(pg, Q_IDS);
  push('順番: 上へ → p1,p3,p2', ids.join(',') === (await pagesOf(pg))[0].id + ',p3,p2', { ids });
  await clickSel(pg, '[data-act=down]');
  await pg.waitFor('window.v4studio.site.read()["ページ"][2].id === "p3"', 4000);
  push('順番: 下へ → p1,p2,p3', (await call(pg, Q_IDS)).join(',') === (await pagesOf(pg))[0].id + ',p2,p3');
  await undo(pg); await pg.waitFor('window.v4studio.site.read()["ページ"][1].id === "p3"', 4000);
  push('順番: 戻す 1 回で 1 つ前', (await call(pg, Q_IDS)).join(',') === (await pagesOf(pg))[0].id + ',p3,p2');
  await undo(pg); await pg.waitFor('window.v4studio.site.read()["ページ"][1].id === "p2"', 4000);
  push('順番: 元に戻る', await same());
  const dis = {};
  for (const [pid, label] of [[(await pagesOf(pg))[0].id, '最初'], ['p2', '2 番目'], ['p3', '最後']]) {
    await pg.ev('window.v4studio.selectPage(' + JSON.stringify(pid) + ')');
    await pg.waitFor('document.querySelector(".v4-page-select[aria-current=page]").dataset.pageId === ' + JSON.stringify(pid), 3000);
    dis[label] = await pg.ev('JSON.stringify({ 上: document.querySelector("[data-act=up]").disabled, 下: document.querySelector("[data-act=down]").disabled })').then(JSON.parse);
  }
  push('順番: 最初のページは上下とも動かせない・2 番目は上へ動かせない・最後は下へ動かせない', dis['最初'].上 && dis['最初'].下 && dis['2 番目'].上 && !dis['2 番目'].下 && !dis['最後'].上 && dis['最後'].下, { dis });

  // 複製
  await pg.ev('window.v4studio.selectPage("p2")');
  await pg.waitFor('document.querySelector(".v4-page-select[aria-current=page]").dataset.pageId === "p2"', 3000);
  await clickSel(pg, '[data-act=duplicate]');
  await waitPages(pg, 4);
  ps = await pagesOf(pg);
  const ids2 = new Set(); const walk = (e) => { ids2.add(e.id); (e['子'] || []).forEach(walk); };
  ps.forEach((p) => walk(p['中身']));
  const cnt = (e) => 1 + (e['子'] || []).reduce((n, k) => n + cnt(k), 0);
  push('複製: 元の次に「メニューのコピー」・ファイル名が重ならない・物の id が全部新しい・複製が選ばれる',
    ps.length === 4 && ps[2]['名前'] === 'メニューのコピー' && new Set(ps.map((p) => p['ファイル名'])).size === 4 && ids2.size === ps.reduce((n, p) => n + cnt(p['中身']), 0)
      && (await pg.ev('window.v4studio.page()')) === ps[2].id, { 名前: ps.map((p) => p['名前']) });
  await undo(pg); await waitPages(pg, 3);
  push('複製: 戻す 1 回で元', await same());

  // 消す: リンクが外れる(p2 へのリンク e5)ので確かめが出る → やめる → もう一度 → 消す
  await pg.ev('window.v4studio.selectPage("p2")');
  await pg.waitFor('document.querySelector(".v4-page-select[aria-current=page]").dataset.pageId === "p2"', 3000);
  await clickSel(pg, '[data-act=remove]');
  await pg.waitFor('!document.querySelector(".v4-page-confirm").hidden', 3000);
  const ask = await pg.ev('document.querySelector(".v4-page-confirm").textContent');
  const stay = (await pagesOf(pg)).length === 3;
  await clickSel(pg, '[data-act=confirm-cancel]');
  const hid = await pg.waitFor('document.querySelector(".v4-page-confirm").hidden', 3000);
  const stay2 = (await pagesOf(pg)).length === 3;
  await clickSel(pg, '[data-act=remove]');
  await pg.waitFor('!document.querySelector(".v4-page-confirm").hidden', 3000);
  await clickSel(pg, '[data-act=confirm-remove]');
  await waitPages(pg, 2);
  ps = await pagesOf(pg);
  const link = JSON.stringify(ps[0]['中身']).includes('"リンク"');
  push('消す(リンクあり): 確かめの文が出て 3 枚のまま・やめるで閉じる・消すで 2 枚・リンクは外れる・次のページが選ばれる',
    /リンクが 1 か所外れます/.test(ask) && stay && hid && stay2 && ps.length === 2 && !link && (await pg.ev('window.v4studio.page()')) === ps[1].id, { ask, 残り: ps.map((p) => p['名前']) });
  await undo(pg); await waitPages(pg, 3);
  push('消す: 戻す 1 回で元(リンクも戻る)', (await same()) && JSON.stringify((await pagesOf(pg))[0]['中身']).includes('"リンク"'));

  // 最後の 1 枚は消せない(消す押す所が効かない)
  await pg.ev('window.v4studio.change((d) => { d["ページ"] = [d["ページ"][0]]; })');
  await waitPages(pg, 1);
  await pg.waitFor('document.querySelectorAll(".v4-page-select").length === 1', 3000);
  const lastOne = await pg.ev('document.querySelector("[data-act=remove]").disabled');
  push('消す: 最後の 1 枚は消せない(押す所が効かない)', lastOne === true);
  await undo(pg); await waitPages(pg, 3);

  // 30 枚まで: 31 枚目は断る・複製も断る
  await pg.ev('window.v4studio.change((d) => { while (d["ページ"].length < ' + LIMITS.ページ数 + ') { const n = d["ページ"].length + 1; d["ページ"].push({ id: "q" + n, "ファイル名": "q" + n, "名前": "ページ" + n, "中身": { id: "ez" + n, "種類": "box", "中身": {}, "子": [] } }); } })');
  await waitPages(pg, LIMITS.ページ数);
  await pg.ev('window.v4studio.notify("")');
  await clickSel(pg, '.v4-page-add');
  const t1 = await pg.waitFor('document.getElementById("v4-toast") && !document.getElementById("v4-toast").hidden', 3000) ? await call(pg, Q_TOAST) : '';
  const n1 = (await pagesOf(pg)).length;
  await pg.ev('window.v4studio.notify("")');
  await pg.ev('window.v4studio.selectPage("p2")');
  await pg.waitFor('document.querySelector(".v4-page-select[aria-current=page]") && document.querySelector(".v4-page-select[aria-current=page]").dataset.pageId === "p2"', 3000);
  await clickSel(pg, '[data-act=duplicate]');
  const t2 = await pg.waitFor('document.getElementById("v4-toast") && !document.getElementById("v4-toast").hidden', 3000) ? await call(pg, Q_TOAST) : '';
  const n2 = (await pagesOf(pg)).length;
  push('上限: 30 枚のとき、足す・複製は断りの文が出て、枚数は 30 のまま', t1 === NOTICES.pageMax && t2 === NOTICES.pageMax && n1 === LIMITS.ページ数 && n2 === LIMITS.ページ数, { t1, t2, n1, n2 });
  await undo(pg); await waitPages(pg, 3);
  push('上限: 戻す 1 回で 3 枚', await same());
  return out;
}

// W16-1d: 気をつける事 — 丸い数・一覧・行で移る
async function checksCases(pg) {
  const out = [];
  const push = (name, 合う, extra = {}) => out.push({ name, 合う: !!合う, ...extra });
  const site = await call(pg, Q_SITE);
  const expected = 気をつける事(site);
  const N = expected.length;
  await pg.waitFor('document.querySelector(".v4-warn-badge") && !document.querySelector(".v4-warn-badge").hidden', 3000);
  const b = await call(pg, Q_BADGE);
  const inExport = await pg.ev('document.getElementById("btn-export").contains(document.querySelector(".v4-warn-badge"))');
  push('丸い数: 出ていて、数が shared/checks.mjs の件数と同じ(4 件)・字は数だけ・書き出すの中に入っていない', b && b.出る && b.字 === String(N) && N === 4 && inExport === false, { 件数: N, 丸: b });
  push('丸い数: 14px 以上・24px 以上・書き出すの真ん中を覆わない', await pg.ev('(() => { const x = document.getElementById("btn-export").getBoundingClientRect(); if (document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2) !== document.getElementById("btn-export") && !document.getElementById("btn-export").contains(document.elementFromPoint(x.left + x.width / 2, x.top + x.height / 2))) return false; const e = document.querySelector(".v4-warn-badge"); const r = e.getBoundingClientRect(); return parseFloat(getComputedStyle(e).fontSize) >= 14 && r.width >= 24 && r.height >= 24; })()'));

  // 開く(本物のマウスで丸を押す。書き出すが動かない)
  await clickSel(pg, '.v4-warn-badge');
  await pg.waitFor('!document.querySelector(".v4-warn-pop").hidden', 3000);
  const rows = await pg.ev(`JSON.stringify([...document.querySelectorAll('.v4-warn-row')].map((r) => ({ t: r.title, s: r.querySelector('.v4-warn-text').textContent, p: r.dataset.pageId || '', e: r.dataset.elId || '', h: r.getBoundingClientRect().height })))`).then(JSON.parse);
  const exportBox = await pg.ev('document.getElementById("output-result").hidden');
  const exp文 = expected.map((x) => x['文']).sort();
  push('一覧: 行が件数と同じ(4)・文は shared/checks.mjs の文と同じ・行は 44px 以上・書き出しは始まらない',
    rows.length === N && rows.map((r) => r.t).sort().join('\n') === exp文.join('\n') && rows.every((r) => r.h >= 44) && exportBox === true, { 行: rows.length, 文の長さ: rows.map((r) => [...r.t].length) });
  R.文の長さ = rows.map((r) => ({ 文: r.t, 字数: [...r.t].length }));
  await pg.shot(path.join(SHOT, 'checks.png'));

  // 行を押す: 期待のページと物(区切り B の直し: 行の字は「ページの名前+種類の短い名前」になり、全文は title。ここの t は全文=title を読む。短い行は tests/v4-polish-browser.mjs が見る)
  const pick = async (pred) => {
    const row = rows.find(pred);
    if (!row) return null;
    const sel = '.v4-warn-row[data-page-id="' + row.p + '"]' + (row.e ? '[data-el-id="' + row.e + '"]' : ':not([data-el-id])');
    if (await pg.ev('document.querySelector(".v4-warn-pop").hidden')) { await clickSel(pg, '.v4-warn-badge'); await pg.waitFor('!document.querySelector(".v4-warn-pop").hidden', 3000); }
    await clickSel(pg, sel);
    await pg.waitFor('window.v4studio.page() === ' + JSON.stringify(row.p), 4000);
    await pg.waitFor('window.v4studio.selected() === ' + JSON.stringify(row.e || null), 3000);
    return { row, page: await pg.ev('window.v4studio.page()'), sel: await pg.ev('window.v4studio.selected()'), 閉じた: await pg.ev('document.querySelector(".v4-warn-pop").hidden') };
  };
  const p1 = site['ページ'][0].id;
  const a = await pick((r) => r.t.includes('、') && r.e === 'e3');
  push('行を押す(「、」が多い文): トップのページへ移り、e3 が選ばれ、一覧は閉じる', a && a.page === p1 && a.sel === 'e3' && a.閉じた === true, { a: a && { page: a.page, sel: a.sel } });
  const c = await pick((r) => r.e === 'e4');
  push('行を押す(読みにくい色): e4 が選ばれる', c && c.page === p1 && c.sel === 'e4', { c: c && { page: c.page, sel: c.sel } });
  const h2 = await pick((r) => r.p === 'p2');
  const h3 = await pick((r) => r.p === 'p3');
  push('行を押す(大見出しなし・同じ名前の 2 ページ): それぞれ p2・p3 へ移る(物は選ばない)', h2 && h3 && h2.page === 'p2' && h2.sel === null && h3.page === 'p3' && h3.sel === null, { h2: h2 && h2.page, h3: h3 && h3.page });
  await pg.waitFor(inPage(Q_HAS, 'e20'), 8000);

  // Esc で閉じる
  await clickSel(pg, '.v4-warn-badge');
  await pg.waitFor('!document.querySelector(".v4-warn-pop").hidden', 3000);
  await key(pg, 'Escape', 'Escape', 27);
  push('一覧: Esc で閉じる', await pg.waitFor('document.querySelector(".v4-warn-pop").hidden', 3000));

  // 0 件のとき丸は出ない・戻すと数が戻る
  await pg.ev('window.v4studio.change((d) => { d["ページ"] = [d["ページ"][0]]; d["ページ"][0]["中身"]["子"] = [d["ページ"][0]["中身"]["子"][0]]; })');
  const gone = await pg.waitFor('document.querySelector(".v4-warn-badge").hidden', 4000);
  push('丸い数: 0 件のときは出ない', gone && JSON.stringify(await call(pg, Q_BADGE)).includes('"出る":false'));
  await undo(pg);
  const back = await pg.waitFor('!document.querySelector(".v4-warn-badge").hidden && document.querySelector(".v4-warn-badge").textContent === "' + N + '"', 4000);
  push('丸い数: 戻すと数も元に戻る', back);
  return out;
}

async function main() {
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB_SRC, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const { id } = makeSite(app);
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    const pg = await openShell(br.cdp, base, id);
    const l = await listCase(pg, base);
    ok('W16-1a ページの欄: 行は名前だけ(3 枚・今のページに印)・字 14px 以上・押す所 44px 以上・説明の文 0・はみ出さない', l.合う, l);
    await pg.shot(path.join(SHOT, 'pages.png'));
    const s = await selectCase(pg);
    ok('W16-1b ページを選ぶと、真ん中がそのページに切りかわる', s.合う, s);
    const e = await editCases(pg);
    ok('W16-1c 足す・名前・順番・複製・消す・30 枚まで(今の画面と同じ決まり。どれも戻す 1 回で元)', e.every((x) => x.合う), { 失敗: e.filter((x) => !x.合う), 数: e.length });
    for (const x of e) console.log(x.合う ? '   ○' : '   ×', x.name);
    const c = await checksCases(pg);
    ok('W16-1d 気をつける事: 丸い数=件数・0 件で消える・一覧の文は shared と同じ・行で期待のページと id', c.every((x) => x.合う), { 失敗: c.filter((x) => !x.合う), 数: c.length });
    for (const x of c) console.log(x.合う ? '   ○' : '   ×', x.name);
    ok('W16-1 例外・エラーの記録 0', pg.errors.length === 0, { エラー: pg.errors.slice(0, 4) });
    await pg.close();
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-pages-browser-result.json'), JSON.stringify(R, null, 2));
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
