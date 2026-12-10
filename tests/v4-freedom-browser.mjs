// 自由度の台本(設計書 書き戻し1 自由度)。F1 = 上の帯の「動かし方 自由/並び」。F2・F3 は後の担当がこの下に足す。
// 動かし方: node tests/v4-freedom-browser.mjs
// この PC の中(127.0.0.1)だけ・空き番号(0 番)・外へは通信しない。4800・4801・4910・8765・8820・8770・8807 には触れない。
// 書き先: 出力/_tmp/v4free-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-freedom/(画面撮り)・出力/_tmp/v4-freedom-browser-result.json
// 自己確かめ: 環境変数 V4_TEST_PUBLIC で、見る public/ を 出力/_tmp/ の下の写しに変えられる(わざと壊した写しで落ちるかを見る)。
//
// 台本の中で動かし方を切りかえる書き方(後の担当向け):
//   await pg.ev('window.v4studio.setMoveMode("flow")');   // 'free' | 'flow'。PC の幅の時だけ効く
//   await pg.ev('window.v4studio.moveMode()');             // 効いている方('free'|'flow')。タブレット・スマホの幅では必ず 'flow'
//   await pg.ev('document.querySelector("[data-move=flow]").click()');   // 押す所からでも同じ
import fs from 'node:fs';
import path from 'node:path';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { ROOT, openPage, call, inPage, Q_SETTLED, makeLongSite } from '../試し/自由度_共通.mjs';
import { NOTICES, NAMES } from '../public/v4/words.mjs';

const TMP = path.join(ROOT, '出力', '_tmp', 'v4free-' + process.pid);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-freedom');
const PUB_SRC = process.env.V4_TEST_PUBLIC && path.resolve(process.env.V4_TEST_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep) ? path.resolve(process.env.V4_TEST_PUBLIC) : path.join(ROOT, 'public');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = Object.assign({ pass: !!pass }, detail); console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 700)); };

async function openShell(cdp, base, id, w, extra = '') {
  const pg = await openPage(cdp, base + '/v4/?site=' + id + extra, w, 800);
  await pg.waitFor('!!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas["測り"]())', 12000);
  await pg.waitFor(inPage(Q_SETTLED), 8000);
  await pg.waitFor('!!document.querySelector("[data-move=free]")', 4000);
  await pg.ev('window.__mv = []; window.v4studio.on((e) => { if (e.type === "moveMode") window.__mv.push(e.value); })');
  return pg;
}

// 押す所の今の様子
const Q_MOVE = () => {
  const st = window.v4studio;
  // 短い字(絵記号の横)と、選ばれている印(太い下線)
  const lab = (b) => {
    const l = b.querySelector('.v4-seg-lbl');
    if (!l) return { text: null };
    const c = getComputedStyle(l), r = l.getBoundingClientRect();
    return { text: l.textContent, lfs: parseFloat(c.fontSize), under: c.textDecorationLine.includes('underline'), thick: c.textDecorationThickness, lw: Math.round(r.width) };
  };
  const one = (k) => {
    const b = document.querySelector('[data-move="' + k + '"]');
    if (!b) return null;
    const r = b.getBoundingClientRect(), cs = getComputedStyle(b);
    return { pressed: b.getAttribute('aria-pressed'), disabled: b.getAttribute('aria-disabled'), title: b.title, label: b.getAttribute('aria-label'), w: Math.round(r.width), h: Math.round(r.height), fs: parseFloat(cs.fontSize), hasIcon: !!b.querySelector('.ic'), color: cs.color, bg: cs.backgroundColor, ...lab(b) };
  };
  return { mode: st.moveMode(), free: one('free'), flow: one('flow'), events: window.__mv.slice() };
};
// 上の帯が崩れていないか(はみ出し・重なり・押す所の大きさ)
const Q_BAR = () => {
  const top = document.querySelector('.v4-top');
  const btns = [...document.querySelectorAll('.v4-top-center .v4-ib')];
  const rects = btns.map((b) => b.getBoundingClientRect());
  let overlap = 0;
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    if (a.left < b.right - 0.5 && b.left < a.right - 0.5 && a.top < b.bottom - 0.5 && b.top < a.bottom - 0.5) overlap++;
  }
  const right = document.querySelector('.v4-top-right').getBoundingClientRect(), left = document.querySelector('.v4-top-left').getBoundingClientRect();
  const center = document.querySelector('.v4-top-center').getBoundingClientRect();
  return {
    はみ出し: top.scrollWidth - top.clientWidth, 数: btns.length, 重なり: overlap,
    字が出ている: [...document.querySelectorAll('.v4-seg-lbl')].filter((l) => l.getBoundingClientRect().width > 8 && getComputedStyle(l).display !== 'none').length,
    小さい押す所: rects.filter((r) => r.width < 44 || r.height < 40).length,
    中が右に重なる: Math.round(center.right - right.left), 中が左に重なる: Math.round(left.right - center.left),
    帯の外: rects.filter((r) => r.right > window.innerWidth || r.left < 0).length,
  };
};
const press = (pg, k) => pg.ev('document.querySelector("[data-move=' + k + ']").click()');

async function main() {
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB_SRC, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const id = makeLongSite(app, 3, 'freedom');
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;

    // ---- F1 ----
    const pg = await openShell(br.cdp, base, id, 1280);
    let q = await call(pg, Q_MOVE);
    ok('F1-1 はじめは「自由」(free が pressed・moveMode()=free・flow は pressed でない)',
      q.mode === 'free' && q.free && q.flow && q.free.pressed === 'true' && q.flow.pressed === 'false' && !q.free.disabled && !q.flow.disabled, q);
    ok('F1-2 押す所に名前(title と aria-label が同じ・空でない)・絵記号あり・字 14px 以上・押せる大きさ',
      !!q.free.title && q.free.title === q.free.label && !!q.flow.title && q.flow.title === q.flow.label && q.free.title !== q.flow.title
      && q.free.hasIcon && q.flow.hasIcon && q.free.fs >= 14 && q.flow.fs >= 14 && q.free.w >= 44 && q.free.h >= 40 && q.flow.w >= 44 && q.flow.h >= 40
      && q.free.title === NOTICES.moveFree && q.flow.title === NOTICES.moveFlow, { free: q.free, flow: q.flow });
    ok('F1-2b 絵記号の横に短い字「自由」「並び」(14px 以上)',
      q.free.text === NAMES.free && q.flow.text === NAMES.flowShort && q.free.text === '\u81ea\u7531' && q.flow.text === '\u4e26\u3073' && q.free.lfs >= 14 && q.flow.lfs >= 14 && q.free.lw > 8 && q.flow.lw > 8, { free: q.free, flow: q.flow });
    ok('F1-2c 選ばれている方だけ、色に頼らない印(字の太い下線 3px)・選ばれていない方には無い',
      q.free.under && q.free.thick === '3px' && !q.flow.under, { free: q.free, flow: q.flow });

    await press(pg, 'flow');
    q = await call(pg, Q_MOVE);
    const toFlow = q.mode === 'flow' && q.flow.pressed === 'true' && q.free.pressed === 'false' && JSON.stringify(q.events) === '["flow"]';
    await press(pg, 'free');
    q = await call(pg, Q_MOVE);
    ok('F1-3 クリックで切りかわる(並び→自由)・moveMode() も変わる・変わった時だけ知らせ(moveMode)が出る',
      toFlow && q.mode === 'free' && q.free.pressed === 'true' && JSON.stringify(q.events) === '["flow","free"]', { toFlow, q });
    await press(pg, 'free'); // 同じ方を押しても知らせは増えない
    q = await call(pg, Q_MOVE);
    ok('F1-3b 同じ方を押しても知らせは増えない', JSON.stringify(q.events) === '["flow","free"]', { events: q.events });
    await sleep(500);
    await pg.shot(path.join(SHOT, 'bar-1280-free.png'));
    ok('F1-7a 幅 1280 で上の帯が崩れない(はみ出し 0・重なり 0・押す所 5 つ・44x40 以上)', await call(pg, Q_BAR).then((b) => { R.bar1280 = b; return b.はみ出し <= 0 && b.重なり === 0 && b.数 === 5 && b.小さい押す所 === 0 && b.中が右に重なる <= 0 && b.中が左に重なる <= 0 && b.帯の外 === 0 && b.字が出ている === 2; }), R.bar1280);
    await press(pg, 'flow');
    await sleep(500);
    await pg.shot(path.join(SHOT, 'bar-1280-flow.png'));
    q = await call(pg, Q_MOVE);
    ok('F1-2d 「並び」を選ぶと、印(太い下線)が「並び」に移り、「自由」から外れる', q.flow.under && q.flow.thick === '3px' && !q.free.under, { free: q.free, flow: q.flow });

    // 選んでおいて(並び)→ タブレット → 固定 → PC に戻すと並び
    await press(pg, 'flow');
    await pg.ev('window.v4studio.setWidth("tablet")');
    q = await call(pg, Q_MOVE);
    const tabletFlow = q.mode === 'flow' && q.free.disabled === 'true' && q.flow.disabled === 'true' && q.flow.pressed === 'true' && q.free.pressed === 'false';
    await press(pg, 'free');
    const q2 = await call(pg, Q_MOVE);
    ok('F1-4 タブレットの幅: 効いているのは並び・どちらも aria-disabled・free を押しても変わらない・title は固定の説明',
      tabletFlow && q2.mode === 'flow' && q2.free.pressed === 'false' && q2.flow.pressed === 'true' && q2.free.title === NOTICES.moveLocked && q2.flow.title === NOTICES.moveLocked && q2.free.title === q2.free.label,
      { q, q2 });
    await sleep(500);
    await pg.shot(path.join(SHOT, 'bar-tablet-locked.png'));
    ok('F1-4b 固定(aria-disabled)の時も、効いている「並び」に太い下線の印が付く・「自由」には付かない', q.flow.under && q.flow.thick === '3px' && !q.free.under && q.flow.disabled === 'true', { free: q.free, flow: q.flow });
    await pg.ev('window.v4studio.setMoveMode("free")'); // 固定の間に選んでも、効いている方は変わらない(選びは覚える)
    q = await call(pg, Q_MOVE);
    const lockedKeep = q.mode === 'flow';
    await pg.ev('window.v4studio.setWidth("pc")');
    q = await call(pg, Q_MOVE);
    ok('F1-5 PC の幅に戻すと、選んでいた方(自由)に戻る・戻る時に知らせが出る・固定が外れる', lockedKeep && q.mode === 'free' && q.free.pressed === 'true' && !q.free.disabled && q.events[q.events.length - 1] === 'free', q);

    // もう 1 つ: 並びを選んだまま タブレット → スマホ → PC は並び
    await press(pg, 'flow');
    await pg.ev('window.v4studio.setWidth("phone")');
    const qp = await call(pg, Q_MOVE);
    await pg.ev('window.v4studio.setWidth("pc")');
    q = await call(pg, Q_MOVE);
    ok('F1-5b スマホの幅も固定・PC に戻すと選んでいた方(並び)', qp.mode === 'flow' && qp.free.disabled === 'true' && q.mode === 'flow' && q.flow.pressed === 'true' && !q.flow.disabled, { qp, q });
    ok('F1-9 例外・エラーの記録 0(1280)', pg.errors.length === 0, { エラー: pg.errors.slice(0, 4) });
    await pg.close();

    // 開き直すと自由(ブラウザに覚えさせない)
    const pgB = await openShell(br.cdp, base, id, 1280);
    q = await call(pgB, Q_MOVE);
    ok('F1-6 ブラウザに覚えさせない(開き直すと自由)', q.mode === 'free' && !(await pgB.ev('JSON.stringify([Object.keys(localStorage), Object.keys(sessionStorage)]).toLowerCase().includes("move")')), { mode: q.mode });
    await pgB.close();

    // 読むだけ
    const viewOnly = '&' + encodeURIComponent('見るだけ') + '=1';
    const pgR = await openShell(br.cdp, base, id, 1280, viewOnly);
    await press(pgR, 'flow');
    q = await call(pgR, Q_MOVE);
    await pgR.ev('window.v4studio.setMoveMode("flow")');
    const q3 = await call(pgR, Q_MOVE);
    ok('F1-8 読むだけの時は押せない(aria-disabled・押しても setMoveMode でも変わらない)', q.free.disabled === 'true' && q.flow.disabled === 'true' && q.mode === 'free' && q3.mode === 'free', { q, q3 });
    await pgR.close();

    // 狭い幅 1100(左の欄が重なって開く幅)
    const pgN = await openShell(br.cdp, base, id, 1100);
    await pgN.ev('document.querySelector("[data-rail=add]").click()');
    await sleep(500);
    await pgN.ev('window.v4studio.setMoveMode("free")');
    await sleep(500);
    const b11 = await call(pgN, Q_BAR);
    await pgN.shot(path.join(SHOT, 'bar-1100-free.png'));
    ok('F1-7b 幅 1100 で上の帯が崩れない(はみ出し 0・重なり 0・押す所 5 つ・44x40 以上)', b11.はみ出し <= 0 && b11.重なり === 0 && b11.数 === 5 && b11.小さい押す所 === 0 && b11.中が右に重なる <= 0 && b11.中が左に重なる <= 0 && b11.帯の外 === 0 && b11.字が出ている === 2, b11);
    await pgN.ev('window.v4studio.setWidth("tablet")');
    await sleep(300);
    await pgN.shot(path.join(SHOT, 'bar-1100-tablet.png'));
    const b11t = await call(pgN, Q_BAR);
    ok('F1-7c 幅 1100 でタブレットを選んでも上の帯が崩れない', b11t.はみ出し <= 0 && b11t.重なり === 0 && b11t.帯の外 === 0, b11t);
    ok('F1-9b 例外・エラーの記録 0(1100)', pgN.errors.length === 0, { エラー: pgN.errors.slice(0, 4) });
    await pgN.close();
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-freedom-browser-result.json'), JSON.stringify(R, null, 2));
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
