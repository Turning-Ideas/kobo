// 単位 Z2: 図形のカードと「形」の欄を、本物の Chrome で見る台本(設計書 書き戻し 2 の 2-1・2-2・10-5・6 章 Z2)。
// 動かし方: node tests/z2-shape-ui-browser.mjs
// 見る事: カード 7 枚(絵は形そのもの・字なし)/ 置く 3 通り(Enter・クリック=置くモード・ドラッグ)と、並びの時のドラッグ /
//   「形」の欄で 8 通りに変える・戻す 1 回で元 / 四角以外の間は「丸み」「影」が出ない / 絵は はめ方が「切る」になる(戻す 1 回で元)/
//   気をつける事に、形つきの箱に子がある時の 1 行 / タブレットの幅でも形は PC の値に入る。
// この PC の中(127.0.0.1)だけ・空き番号(0 番)・外へは通信しない。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 待ちは「状態」で待つ(決まった時間だけ待たない。マウスの間の短い間は別。ミスの記録 T1)。
// 書き先: 出力/_tmp/z2ui-<pid>/(一時・終わりに掃除)・出力/_tmp/z2-shape-ui/(画面撮り)
// 台本の自己確かめ: 環境変数 V4_TEST_PUBLIC で、見る public/ を 出力/_tmp/ の下の物に変えられる(わざと壊した写しで、台本が落ちるかを見るため)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { SHAPE_NAMES } from '../public/shared/model.mjs';
import { NAMES } from '../public/v4/words.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', 'z2ui-' + process.pid);
const SHOT = path.join(ROOT, '出力', '_tmp', 'z2-shape-ui');
const PUB_SRC = process.env.V4_TEST_PUBLIC && path.resolve(process.env.V4_TEST_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep) ? path.resolve(process.env.V4_TEST_PUBLIC) : path.join(ROOT, 'public');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = { pass: !!pass }; console.log(pass ? '○' : '×', name, JSON.stringify(detail === undefined ? null : detail).slice(0, 700)); };

const IDS = ['rect', 'ell', 'tri', 'dia', 'pen', 'hex', 'star', 'arrow']; // SHAPE_NAMES と同じ順
const KEY_OF = (id) => 'sh' + id.charAt(0).toUpperCase() + id.slice(1);
const CLIP_HEAD = { ell: 'ellipse', tri: 'polygon', dia: 'polygon', pen: 'polygon', hex: 'polygon', star: 'polygon', arrow: 'polygon' };

// ---------- ページを開く(v4-add-panel-browser.mjs と同じ作り) ----------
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
const Q_ROOT = () => JSON.parse(JSON.stringify(window.v4studio.site.read()['ページ'][0]['中身']));
const Q_SETTLED = () => {
  const s = window.v4studio, m = s.canvas['測り']();
  if (!m) return false;
  const have = new Set(m.items.map((i) => i[0]));
  let all = true;
  const walk = (el) => { const c = /^e[0-9]+$/.test(el.id) ? el.id : 'e-' + el.id; if (!have.has(c)) all = false; for (const k of el['子'] || []) walk(k); };
  for (const p of s.site.read()['ページ']) if (p.id === s.page()) walk(p['中身']);
  return all;
};
const Q_RECT = (id) => {
  const m = window.v4studio.canvas['測り']();
  const cls = /^e[0-9]+$/.test(id) ? id : 'e-' + id;
  const it = m && m.items.find((i) => i[0] === cls);
  return it ? it.slice(1) : null;
};
// 窓の中の点 → 画面の点
const Q_FROM_PAGE = (px, py) => {
  const f = document.querySelector('.canvas-frame'), fr = f.getBoundingClientRect(), s = fr.width / f.offsetWidth;
  return { x: fr.left + px * s, y: fr.top + py * s };
};
const Q_CARD = (key) => { const b = document.querySelector('[data-add="' + key + '"]'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
// 足す欄の見た目
const Q_CARDS = () => {
  const titles = [...document.querySelectorAll('.v4-add .v4-add-title')].map((t) => t.textContent);
  const cards = [...document.querySelectorAll('.v4-add-card.v4-add-shape')];
  return {
    組の順: titles.slice(0, 3),
    鍵: cards.map((c) => c.dataset.add),
    名前: cards.map((c) => c.getAttribute('aria-label')),
    切り抜き: cards.map((c) => { const i = c.querySelector('.v4-shape-ic'); return i ? getComputedStyle(i).clipPath : ''; }),
    絵の大きさ: cards.map((c) => { const i = c.querySelector('.v4-shape-ic'); const r = i ? i.getBoundingClientRect() : { width: 0, height: 0 }; return [Math.round(r.width), Math.round(r.height)]; }),
    小さい札: cards.filter((c) => { const r = c.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).length,
    字のある札: cards.filter((c) => c.querySelector('.v4-add-name')).length,
    乗せた時の名前: cards.map((c) => { const t = c.querySelector('.v4-add-tip'); return t ? t.textContent : ''; }),
    四角の札: document.querySelectorAll('[data-add="shRect"]').length,
    style属性: document.querySelectorAll('.v4-add [style]').length,
    欄の横はみ出し: (() => { const p = document.querySelector('.v4-add').closest('.v4-surface'); return p ? p.scrollWidth - p.clientWidth : 0; })(),
  };
};
// 右の欄の「形」と、丸み・影の出かた
const Q_PROPS = () => {
  const look = document.querySelector('.pp-look');
  const row = look && look.querySelector('[data-group="shape"] .pp-shapes');
  const btns = row ? [...row.querySelectorAll('.pp-shape')] : [];
  const gone = (name) => { const r = look && look.querySelector('[data-field="' + name + '"]'); return !r ? 'なし' : (r.closest('[hidden]') ? '隠れ' : '出る'); };
  const fit = look && look.querySelector('[data-field="はめ方"] select');
  return {
    組: !!(look && look.querySelector('[data-group="shape"]')),
    数: btns.length,
    並び: btns.map((b) => b.dataset.shape),
    名前: btns.map((b) => b.getAttribute('aria-label')),
    押した印: btns.filter((b) => b.getAttribute('aria-pressed') === 'true').map((b) => b.dataset.shape),
    切り抜き: btns.map((b) => getComputedStyle(b.querySelector('.v4-shape-ic')).clipPath),
    小さい押す所: btns.filter((b) => { const r = b.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).length,
    丸み: gone('丸み'),
    影: gone('影'),
    角と影の組: (() => { const g = look && look.querySelector('[data-group="corner"]'); return !g ? 'なし' : (g.hidden ? '隠れ' : '出る'); })(),
    はめ方の欄: fit ? fit.options[fit.selectedIndex].textContent : null,
    style属性: look ? look.querySelectorAll('[style]').length : -1,
  };
};
const Q_WARN = () => [...document.querySelectorAll('.v4-warn-row[data-kind="5"]')].map((b) => ({ 物: b.dataset.elId || null, 字: b.textContent, 文: b.title }));

// ---------- 見本のサイト ----------
//  e1(ページの箱)─ e2(箱・丸み 8・影 弱い・中に字 e3)/ e4(絵・はめ方 PC 全部入れる・タブレット 切る)/ e5(文字)/ e6(空の箱)
function makeSite(app) {
  const made = app.store.createSite('図形の試験');
  const file = path.join(app.store.siteDir(made.site.id), 'site.json');
  const site = JSON.parse(fs.readFileSync(file, 'utf8'));
  site.ページ[0].中身.見た目 = { pc: { 並び: '縦', すき間: 16, 内余白: [16, 16, 16, 16] } };
  site.ページ[0].中身.子 = [
    { id: 'e2', 種類: 'box', 中身: {}, 見た目: { pc: { 幅: 300, 高さ: 200, 背景: '#DCE6FB', 丸み: 8, 影: '弱い' } }, 子: [{ id: 'e3', 種類: 'text', 中身: { 字: '箱の中の字', 見出しの段: 'p' } }] },
    { id: 'e4', 種類: 'image', 中身: { 絵: 'a1', 説明: '絵' }, 見た目: { pc: { 幅: 200, 高さ: 140, はめ方: '全部入れる' }, tablet: { はめ方: '切る' } } },
    { id: 'e5', 種類: 'text', 中身: { 字: 'ページの字', 見出しの段: 'h1' } },
    { id: 'e6', 種類: 'box', 中身: {}, 見た目: { pc: { 幅: 400, 高さ: 240, 背景: '#EEF0F5' } }, 子: [] },
  ];
  fs.writeFileSync(file, JSON.stringify(site));
  return made.site.id;
}
const find = (el, id) => { if (el.id === id) return el; for (const k of el['子'] || []) { const r = find(k, id); if (r) return r; } return null; };
const parentOf = (el, id) => { for (const k of el['子'] || []) { if (k.id === id) return el; const r = parentOf(k, id); if (r) return r; } return null; };
const allIds = (el, out = []) => { out.push(el.id); for (const k of el['子'] || []) allIds(k, out); return out; };
const J = JSON.stringify;

// ---------- マウスとキー ----------
const mouse = (pg, type, x, y, extra = {}) => pg.S('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !extra.held ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: type === 'mouseMoved' ? 0 : 1 });
async function click(pg, x, y) {
  await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await mouse(pg, 'mousePressed', x, y);
  await mouse(pg, 'mouseReleased', x, y);
}
async function pressCard(pg, key) {
  await pg.ev('document.querySelector(\'[data-add="' + key + '"]\').focus()');
  const k = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' };
  await pg.S('Input.dispatchKeyEvent', { type: 'keyDown', ...k });
  await pg.S('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
}
async function drag(pg, key, to) {
  const from = await call(pg, Q_CARD, key);
  await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y });
  await mouse(pg, 'mousePressed', from.x, from.y);
  for (let i = 1; i <= 8; i++) { await mouse(pg, 'mouseMoved', from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8, { held: true }); await sleep(15); }
  await pg.waitFor('!!document.querySelector(".v4-add-ghost")', 3000);
  const ghost = await pg.ev('(() => { const g = document.querySelector(".v4-add-ghost"); return g ? JSON.stringify({ ok: g.dataset.ok, free: g.dataset.free, 絵: !!g.querySelector(".v4-shape-ic") }) : null; })()');
  await mouse(pg, 'mouseReleased', to.x, to.y);
  return ghost ? JSON.parse(ghost) : null;
}
const settle = (pg) => pg.waitFor(inPage(Q_SETTLED), 8000);
// 「形」の組が畳んであれば、見出しを本物のマウスで押して開く
async function openShapeGroup(pg) {
  const pt = await pg.ev('(() => { const g = document.querySelector(".pp-look [data-group=shape]"); if (!g || g.open) return null; const s = g.querySelector("summary"); s.scrollIntoView({ block: "center" }); const r = s.getBoundingClientRect(); return JSON.stringify({ x: r.left + 20, y: r.top + r.height / 2 }); })()');
  if (pt) { const p = JSON.parse(pt); await click(pg, p.x, p.y); }
  return pg.waitFor('(() => { const g = document.querySelector(".pp-look [data-group=shape]"); const b = g && g.querySelector(".pp-shape"); return !!g && g.open && !!b && b.getBoundingClientRect().width > 0; })()', 4000);
}
async function undoOnce(pg) { await pg.ev('document.getElementById("btn-undo").click()'); await settle(pg); }
const openAdd = async (pg) => { await pg.ev("window.v4studio.left.open('add')"); await pg.waitFor('(() => { const c = document.querySelector("[data-add=shEll]"); return !!c && c.getBoundingClientRect().width > 0; })()', 6000); };
const waitCount = (pg, n) => pg.waitFor('(() => { const c = JSON.stringify(window.v4studio.site.read()["ページ"][0]).match(/"id":"e\\d+"/g) || []; return c.length === ' + n + '; })()', 6000);
// 足した物(前に無かった id)を 1 つ返す
const added = (before, after) => { const old = new Set(allIds(before)); const ids = allIds(after).filter((i) => !old.has(i)); return ids.length === 1 ? find(after, ids[0]) : null; };
const isShapeBox = (el, name) => !!el && el['種類'] === 'box' && el['見た目'] && el['見た目'].pc && el['見た目'].pc['形'] === name && el['見た目'].pc['幅'] === 120 && el['見た目'].pc['高さ'] === 120 && /^#[0-9A-F]{6}$/.test(el['見た目'].pc['背景'] || '') && (el['子'] || []).length === 0;
const near = (a, b, d = 1.5) => Math.abs(a - b) <= d;

async function main() {
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB_SRC, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const id = makeSite(app);
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    const pg = await openPage(br.cdp, base + '/v4/?site=' + id, 1280, 900);
    await pg.waitFor('!!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas["測り"]())', 12000);
    await openAdd(pg);
    await settle(pg);
    await sleep(300); // 欄が開いて窓が縮む(見た目の動き)が止まる
    const root0 = await call(pg, Q_ROOT);
    const n0 = allIds(root0).length;

    // ---- 1. カード ----
    const c = await call(pg, Q_CARDS);
    ok('Z2-B1 「基本」の下に「図形」の組・カード 7 枚(四角なし)・絵は形そのもの(clip-path)・字なし・乗せると名前・押す所 44px 以上',
      c.組の順[0] === NAMES.basic && c.組の順[1] === NAMES.shapes && J(c.鍵) === J(IDS.slice(1).map(KEY_OF)) && J(c.名前) === J(SHAPE_NAMES.slice(1)) && J(c.乗せた時の名前) === J(SHAPE_NAMES.slice(1)) &&
      c.切り抜き.every((v, i) => v.startsWith(CLIP_HEAD[IDS[i + 1]])) && new Set(c.切り抜き).size === 7 && c.絵の大きさ.every(([w, h]) => w >= 16 && w === h) &&
      c.小さい札 === 0 && c.字のある札 === 0 && c.四角の札 === 0 && c.style属性 === 0 && c.欄の横はみ出し <= 0, c);
    await pg.shot(path.join(SHOT, '1-cards.png'));

    // ---- 2. Enter で置く(何も選ばない → ページの終わり) ----
    await pg.ev('window.v4studio.select(null)');
    await pressCard(pg, 'shStar');
    await waitCount(pg, n0 + 1);
    await settle(pg);
    let root = await call(pg, Q_ROOT);
    let el = added(root0, root);
    let rect = el ? await call(pg, Q_RECT, el.id) : null;
    const lastKid = root['子'][root['子'].length - 1];
    const selA = await pg.ev('window.v4studio.selected()');
    await pg.waitFor('!!document.querySelector(".pp-look [data-group=shape]")', 6000);
    const openA = await pg.ev('(() => { const g = document.querySelector(".pp-look [data-group=shape]"); return !!g && g.open === true; })()');
    await undoOnce(pg);
    const backA = J(await call(pg, Q_ROOT)) === J(root0);
    ok('Z2-B2 Enter で置く: ページの終わりに、形つきの箱(星・幅 120・高さ 120・塗り 1 色)。窓でも 120×120。選ばれて「形」の組が開く。戻す 1 回で元',
      isShapeBox(el, '星') && lastKid.id === el.id && rect && near(rect[2], 120) && near(rect[3], 120) && selA === el.id && openA && backA, { 物: el, 窓: rect, 選び: selA, 形の組が開いている: openA, 戻った: backA });

    // ---- 3. クリック(置くモード)で置く ----
    await openAdd(pg);
    const e6 = await call(pg, Q_RECT, 'e6');
    const cardPt = await call(pg, Q_CARD, 'shHex');
    await click(pg, cardPt.x, cardPt.y);
    const inMode = await pg.waitFor('!!document.querySelector(".v4-place-surface") && document.querySelector("[data-add=shHex]").getAttribute("aria-pressed") === "true"', 4000);
    const want = { px: e6[0] + 150, py: e6[1] + 60 };
    const at = await call(pg, Q_FROM_PAGE, want.px, want.py);
    await click(pg, at.x, at.y);
    await waitCount(pg, n0 + 1);
    await settle(pg);
    root = await call(pg, Q_ROOT);
    el = added(root0, root);
    rect = el ? await call(pg, Q_RECT, el.id) : null;
    const parB = el ? parentOf(root, el.id) : null;
    const pcB = el && el['見た目'] ? el['見た目'].pc : {};
    const modeGone = await pg.ev('!document.querySelector(".v4-place-surface")');
    await undoOnce(pg);
    const backB = J(await call(pg, Q_ROOT)) === J(root0);
    ok('Z2-B3 クリックで置くモード → 窓の中でクリックした所に置かれる(動かし方「自由」: クリックした箱の中・その点)。六角形・120×120。戻す 1 回で元',
      inMode && modeGone && isShapeBox(el, '六角形') && parB && parB.id === 'e6' && pcB['位置'] === '自由' && rect && near(rect[2], 120) && near(rect[3], 120) &&
      Math.abs(rect[0] - want.px) <= 121 && Math.abs(rect[1] - want.py) <= 121 && backB, { 置くモード: inMode, 親: parB && parB.id, 見た目: pcB, 窓: rect, 押した点: want, 戻った: backB });

    // ---- 4. ドラッグで置く(自由) ----
    await openAdd(pg);
    const atC = await call(pg, Q_FROM_PAGE, e6[0] + 200, e6[1] + 80);
    const ghostC = await drag(pg, 'shTri', atC);
    await waitCount(pg, n0 + 1);
    await settle(pg);
    root = await call(pg, Q_ROOT);
    el = added(root0, root);
    rect = el ? await call(pg, Q_RECT, el.id) : null;
    const parC = el ? parentOf(root, el.id) : null;
    await pg.shot(path.join(SHOT, '2-placed.png'));
    await undoOnce(pg);
    const backC = J(await call(pg, Q_ROOT)) === J(root0);
    ok('Z2-B4 ドラッグで置く(動かし方「自由」): 離した箱の中に、三角・120×120。引いている札にも形の絵。戻す 1 回で元',
      ghostC && ghostC.ok === 'true' && ghostC.絵 && isShapeBox(el, '三角') && parC && parC.id === 'e6' && el['見た目'].pc['位置'] === '自由' && rect && near(rect[2], 120) && near(rect[3], 120) && backC, { 札: ghostC, 親: parC && parC.id, 物: el, 窓: rect, 戻った: backC });

    // ---- 5. ドラッグで置く(並び) ----
    await pg.ev("window.v4studio.setMoveMode('flow')");
    await openAdd(pg);
    const ghostD = await drag(pg, 'shArrow', atC);
    await waitCount(pg, n0 + 1);
    await settle(pg);
    root = await call(pg, Q_ROOT);
    el = added(root0, root);
    rect = el ? await call(pg, Q_RECT, el.id) : null;
    const parD = el ? parentOf(root, el.id) : null;
    await undoOnce(pg);
    const backD = J(await call(pg, Q_ROOT)) === J(root0);
    await pg.ev("window.v4studio.setMoveMode('free')");
    ok('Z2-B5 ドラッグで置く(動かし方「並び」): 箱の中に並んで入る(位置は書かない)。矢印・120×120。戻す 1 回で元',
      ghostD && ghostD.ok === 'true' && isShapeBox(el, '矢印') && parD && parD.id === 'e6' && el['見た目'].pc['位置'] === undefined && rect && near(rect[2], 120) && near(rect[3], 120) && backD, { 札: ghostD, 親: parD && parD.id, 物: el, 窓: rect, 戻った: backD });

    // ---- 6. 右の欄「形」: 箱を 8 通りに変える ----
    await pg.ev("window.v4studio.select('e2')");
    await pg.waitFor('!!document.querySelector(".pp-look [data-group=shape] .pp-shape")', 6000);
    // ふつうの箱では「形」の組は畳んである(前の決め: 箱ではじめに開くのは 並び方 と 色 だけ)。見出しを押して開く(開けた事は、この画面の間おぼえる)
    const closed0 = await pg.ev('document.querySelector(".pp-look [data-group=shape]").open === false');
    await openShapeGroup(pg);
    const p0 = await call(pg, Q_PROPS);
    ok('Z2-B6 箱を選ぶと「形」の欄(はじめは畳んである。見出しを押すと開く): 8 つ(四角が先)が小さい絵で並ぶ・四角に印・丸みと影は出ている・押す所 44px 以上',
      closed0 && p0.組 && p0.数 === 8 && J(p0.並び) === J(IDS) && J(p0.名前) === J(SHAPE_NAMES) && J(p0.押した印) === J(['rect']) && p0.切り抜き[0] === 'none' && p0.切り抜き.slice(1).every((v, i) => v.startsWith(CLIP_HEAD[IDS[i + 1]])) &&
      p0.丸み === '出る' && p0.影 === '出る' && p0.小さい押す所 === 0 && p0.style属性 === 0, p0);
    const steps = [];
    const pressShape = async (sid) => { await pg.ev('document.querySelector(\'.pp-look .pp-shape[data-shape="' + sid + '"]\').click()'); };
    const shapeNow = async (eid) => { const r = await call(pg, Q_ROOT); const e = find(r, eid); return e['見た目'] && e['見た目'].pc ? e['見た目'].pc['形'] : undefined; };
    for (let i = 1; i < 8; i++) {
      await pressShape(IDS[i]);
      await pg.waitFor('document.querySelector(\'.pp-look .pp-shape[data-shape="' + IDS[i] + '"]\').getAttribute("aria-pressed") === "true"', 4000);
      const v = await shapeNow('e2');
      const p = await call(pg, Q_PROPS);
      await settle(pg);
      const r2 = await call(pg, Q_RECT, 'e2');
      await undoOnce(pg);
      const back = J(await call(pg, Q_ROOT)) === J(root0);
      const pBack = await call(pg, Q_PROPS);
      steps.push({ 形: SHAPE_NAMES[i], 値: v, 印: p.押した印, 丸み: p.丸み, 影: p.影, 組: p.角と影の組, 窓: r2 && [r2[2], r2[3]], 戻す1回で元: back, 戻した後: [pBack.押した印.join(), pBack.丸み, pBack.影] });
    }
    ok('Z2-B7 形を 7 つに変える: 値が入る・印が移る・「丸み」「影」が出ない(角と影の組ごと)・窓の大きさは同じ・どれも戻す 1 回で元(欄も元)',
      steps.length === 7 && steps.every((s, i) => s.値 === SHAPE_NAMES[i + 1] && J(s.印) === J([IDS[i + 1]]) && s.丸み === '隠れ' && s.影 === '隠れ' && s.組 === '隠れ' && s.窓 && near(s.窓[0], 300) && near(s.窓[1], 200) && s.戻す1回で元 && J(s.戻した後) === J(['rect', '出る', '出る'])), steps);

    // 四角へ(8 つ目): 星 → 四角 で、名前ごと消えて丸み・影が出る。戻す 1 回で星・もう 1 回で元
    await pressShape('star');
    await pg.waitFor('document.querySelector(\'.pp-look .pp-shape[data-shape="star"]\').getAttribute("aria-pressed") === "true"', 4000);
    await pressShape('rect');
    await pg.waitFor('document.querySelector(\'.pp-look .pp-shape[data-shape="rect"]\').getAttribute("aria-pressed") === "true"', 4000);
    const rootRect = await call(pg, Q_ROOT);
    const pRect = await call(pg, Q_PROPS);
    await undoOnce(pg);
    const vStar = await shapeNow('e2');
    // 気をつける事: 形つきの箱(e2)に子(e3)がある
    await pg.waitFor('document.querySelectorAll(\'.v4-warn-row[data-kind="5"]\').length === 1', 4000);
    const warn = await call(pg, Q_WARN);
    await pg.shot(path.join(SHOT, '3-props-star.png'));
    await undoOnce(pg);
    await pg.waitFor('document.querySelectorAll(\'.v4-warn-row[data-kind="5"]\').length === 0', 4000);
    const warnAfter = await call(pg, Q_WARN);
    const backE = J(await call(pg, Q_ROOT)) === J(root0);
    ok('Z2-B8 四角を選ぶと、形の名前ごと消えて「丸み」「影」が出る。戻す 1 回で星・もう 1 回で元',
      J(rootRect) === J(root0) && J(pRect.押した印) === J(['rect']) && pRect.丸み === '出る' && pRect.影 === '出る' && vStar === '星' && backE, { 四角の後: [pRect.押した印, pRect.丸み, pRect.影], 戻す1回: vStar, 戻す2回で元: backE });
    ok('Z2-B9 気をつける事: 形つきの箱に子がある間だけ 1 行(その箱へ行ける・文に「切れます」)。形を外すと 0',
      warn.length === 1 && warn[0].物 === 'e2' && warn[0].字.includes(NAMES.warnShape) && /切れます/.test(warn[0].文) && warnAfter.length === 0, { 形つき: warn, 外した後: warnAfter });

    // ---- 7. 絵: 形をつけると はめ方が「切る」 ----
    await pg.ev("window.v4studio.select('e4')");
    await pg.waitFor('!!document.querySelector(".pp-look [data-group=shape] .pp-shape") && !!document.querySelector(".pp-look [data-group=fit]")', 6000);
    await openShapeGroup(pg);
    const pi0 = await call(pg, Q_PROPS);
    await pressShape('dia');
    await pg.waitFor('document.querySelector(\'.pp-look .pp-shape[data-shape="dia"]\').getAttribute("aria-pressed") === "true"', 4000);
    const e4 = find(await call(pg, Q_ROOT), 'e4');
    const pi1 = await call(pg, Q_PROPS);
    await undoOnce(pg);
    const backF = J(await call(pg, Q_ROOT)) === J(root0);
    const pi2 = await call(pg, Q_PROPS);
    ok('Z2-B10 絵を選ぶと「形」の欄(8 つ)。ひし形にすると、はめ方が全部の幅で「切る」(欄も「切る」)・丸みと影は出ない。戻す 1 回で形も はめ方も元',
      pi0.数 === 8 && pi0.小さい押す所 === 0 && J(pi0.押した印) === J(['rect']) && pi0.はめ方の欄 === '全部入れる' && e4['見た目'].pc['形'] === 'ひし形' && e4['見た目'].pc['はめ方'] === '切る' && !e4['見た目'].tablet && !e4['見た目'].phone &&
      pi1.はめ方の欄 === '切る' && pi1.丸み === '隠れ' && pi1.影 === '隠れ' && backF && pi2.はめ方の欄 === '全部入れる' && J(pi2.押した印) === J(['rect']) && pi2.丸み === '出る',
      { 前: [pi0.数, pi0.押した印, pi0.はめ方の欄], 見た目: e4['見た目'], 後: [pi1.はめ方の欄, pi1.丸み, pi1.影], 戻った: backF, 戻した欄: [pi2.はめ方の欄, pi2.押した印, pi2.丸み] });

    // ---- 8. 文字には「形」の欄が出ない ----
    await pg.ev("window.v4studio.select('e5')");
    await pg.waitFor('!!document.querySelector(".pp-look [data-group=font]")', 6000);
    const pt = await call(pg, Q_PROPS);
    ok('Z2-B11 文字を選んだ時は「形」の欄が出ない', pt.組 === false && pt.数 === 0, { 組: pt.組, 数: pt.数 });

    // ---- 9. タブレットの幅で変えても、形は PC の値に入る ----
    await pg.ev("window.v4studio.select('e2'); window.v4studio.setWidth('tablet')");
    await pg.waitFor('window.v4studio.width().kind === "tablet" && !!document.querySelector(".pp-look [data-group=shape] .pp-shape")', 6000);
    await settle(pg);
    await pressShape('hex');
    await pg.waitFor('document.querySelector(\'.pp-look .pp-shape[data-shape="hex"]\').getAttribute("aria-pressed") === "true"', 4000);
    const e2t = find(await call(pg, Q_ROOT), 'e2');
    const ptab = await call(pg, Q_PROPS);
    await undoOnce(pg);
    const backG = J(await call(pg, Q_ROOT)) === J(root0);
    await pg.ev("window.v4studio.setWidth('pc')");
    await pg.waitFor('window.v4studio.width().kind === "pc"', 4000);
    ok('Z2-B12 タブレットの幅で形を変えても、PC の値に入る(タブレットには書かない)・丸みと影は出ない。戻す 1 回で元',
      e2t['見た目'].pc['形'] === '六角形' && !(e2t['見た目'].tablet && '形' in e2t['見た目'].tablet) && ptab.丸み === '隠れ' && ptab.影 === '隠れ' && backG, { 見た目: e2t['見た目'], 欄: [ptab.押した印, ptab.丸み, ptab.影], 戻った: backG });

    ok('Z2-B13 例外・エラーの記録 0', pg.errors.length === 0, { エラー: pg.errors.slice(0, 4) });
    await pg.close();
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  const opt = { workDir: ROOT, maxEntries: 5000 };
  for (let i = 0; i < 4; i++) {
    try { safeCleanTmp(TMP, opt); break; } catch (e) { if (i === 3) console.log('掃除できませんでした(あとで片づけてください): ' + TMP); else await sleep(2500); }
  }
  const items = Object.values(R.項目);
  const bad = items.filter((x) => !x.pass).length;
  console.log('\n通った ' + (items.length - bad) + ' / 全部 ' + items.length);
  process.exit(code || (bad ? 1 : 0));
}
main().then(() => finish(0), (e) => { console.log('× 台本が止まった ' + String((e && e.stack) || e).slice(0, 500)); finish(1); });
