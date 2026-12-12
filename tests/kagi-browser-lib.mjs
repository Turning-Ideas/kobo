// 鍵の窓(設計書_使いながら直すAI 20 章)の形で、本物の Chrome の通しを動かすための道具。
// 工房と鍵の窓を、この PC の 127.0.0.1 の 2 つの番号(同じサイト・別の出どころ)で配る。本番の no-ko-do.pages.dev と kagi.no-ko-do.pages.dev と同じ関係。
// 置き場の設定(net/gh-config.mjs)は、作った物の写し(出力/_tmp の中)だけを試験の値に書きかえる(元のファイルは書きかえない)。
// GitHub と AI の頼みは、どの窓(工房・小窓の橋・確かめの窓)でも DevTools の Fetch の口で止めて、台本のにせの返事を返す。
import fs from 'node:fs';
import path from 'node:path';
import { build, buildKagi } from '../ネット用に作る.mjs';
import { startOkiba } from './net-okiba.mjs';
import { sleep } from '../試し/cdp-lib.mjs';

export const TRIAL_HOST = 'no-ko-do.pages.dev';
const cfgJs = ({ repo, bots, origin, kagi }) => [
  `export const REPO = ${JSON.stringify(repo)};`,
  `export const BOTS = Object.freeze(${JSON.stringify(bots)});`,
  `export const TRIAL_HOST = ${JSON.stringify(TRIAL_HOST)};`,
  "export const STAGE = 'all';",
  `export const MAIN_ORIGIN = ${JSON.stringify(origin)};`,
  `export const KAGI_ORIGIN = ${JSON.stringify(kagi)};`, ''].join('\n');

// 2 つの置き場を作って配る。repo が '' なら「準備中」の形(本物の今の template と同じ)
export async function startTwo({ tmp, freePort, repo = '', bots = [] }) {
  const P = await freePort();
  let K = await freePort();
  while (K === P) K = await freePort();
  const ORIGIN = `http://127.0.0.1:${P}`;
  const KORIGIN = `http://127.0.0.1:${K}`;
  const main = build({ origin: ORIGIN, outBase: path.join(tmp, 'build'), 鍵の窓: KORIGIN });
  const kagi = buildKagi({ origin: ORIGIN, outBase: path.join(tmp, 'kagi') });
  const setConfig = (r, b) => {
    for (const root of [main.中身, kagi.中身]) fs.writeFileSync(path.join(root, 'net', 'gh-config.mjs'), cfgJs({ repo: r, bots: b, origin: ORIGIN, kagi: KORIGIN }));
  };
  setConfig(repo, bots);
  const s1 = await startOkiba(main.中身, { port: P });
  const s2 = await startOkiba(kagi.中身, { port: K });
  // servers: 片方だけ止めて立て直す試験(札を空にした置き場など)のため。close は今までどおり両方を止める
  return { ORIGIN, KORIGIN, main, kagi, setConfig, servers: { main: s1, kagi: s2 }, close: async () => { await s1.close?.(); await s2.close?.(); } };
}

// 鍵の窓の保存に、にせの鍵を入れる(鍵の窓の住所の、何もしないページを開いて入れる。工房の窓には入れない)
export async function seedVault(cdp, KORIGIN, { gh, ai } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: KORIGIN + '/kagi/kagi.css' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  await S('Runtime.enable');
  for (let i = 0; i < 50; i++) {
    const r = await S('Runtime.evaluate', { expression: 'location.origin', returnByValue: true });
    if (r.result && r.result.value === KORIGIN) break;
    await sleep(100);
  }
  const put = [];
  if (gh) put.push(`localStorage.setItem('nocode-koubou-gh-key', ${JSON.stringify(gh)});`);
  if (ai) put.push(`localStorage.setItem('nocode-koubou-ai-key', ${JSON.stringify(ai)});`);
  const r = await S('Runtime.evaluate', { expression: put.join('') + ' Object.keys(localStorage).length', returnByValue: true });
  await cdp.send('Target.closeTarget', { targetId });
  return r.result.value;
}

// 鍵の窓の保存を読む(試験で、鍵が鍵の窓にだけある事を見る)
export async function readVault(cdp, KORIGIN, expr) {
  const { targetId } = await cdp.send('Target.createTarget', { url: KORIGIN + '/kagi/kagi.css' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  await S('Runtime.enable');
  for (let i = 0; i < 50; i++) {
    const r = await S('Runtime.evaluate', { expression: 'location.origin', returnByValue: true });
    if (r.result && r.result.value === KORIGIN) break;
    await sleep(100);
  }
  const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  await cdp.send('Target.closeTarget', { targetId });
  return r.result.value;
}

// 新しく開いた窓(確かめの窓)を、読みこむ前に止めて捕まえる。onPaused(sessionId, targetInfo) で Fetch などを入れてから動かす
export async function catchPopups(cdp, prefix, onAttach) {
  const popups = [];
  popups.errors = [];
  cdp.handlers.push(async (m) => {
    if (m.method !== 'Target.attachedToTarget' || m.sessionId) return;
    const { sessionId, targetInfo, waitingForDebugger } = m.params;
    const S = (mm, p) => cdp.send(mm, p, sessionId);
    // 止めた時はまだ住所が空のことがある。開いた窓(opener あり)か、住所が鍵の窓の確かめの窓なら捕まえる
    const url = String(targetInfo.url || '');
    const mine = url.startsWith(prefix) || (!!targetInfo.openerId && (url === '' || url === 'about:blank'));
    if (targetInfo.type !== 'page' || !mine) {
      if (waitingForDebugger) S('Runtime.runIfWaitingForDebugger').catch(() => {});
      return;
    }
    // 先に名簿に載せ、見張りの準備は後ろで進める(準備の終わりは ready で待てる)
    const t0 = Date.now();
    const entry = { sessionId, targetId: targetInfo.targetId, url: targetInfo.url };
    entry.ready = Promise.resolve(onAttach(sessionId, targetInfo))
      .catch((e) => { popups.errors.push(String(e.message)); })
      .then(() => { entry.readyMs = Date.now() - t0; if (waitingForDebugger) return S('Runtime.runIfWaitingForDebugger').catch(() => {}); });
    popups.push(entry);
  });
  await cdp.send('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true, filter: [{ type: 'page', exclude: false }] });
  return popups;
}

// 確かめの窓で、人と同じように「前に来て・手を動かし・1 秒待って」押す
// 確かめの窓の絵を撮る(手引きの絵に使う)
export async function shotOf(cdp, sessionId, file) {
  const r = await cdp.send('Page.captureScreenshot', { format: 'png' }, sessionId);
  fs.writeFileSync(file, Buffer.from(r.data, 'base64'));
}

export async function pressConfirm(cdp, sessionId, { cancel = false, wait = 15000, handMs = 1100, shots = null } = {}) {
  const S = (m, p) => cdp.send(m, p, sessionId);
  const ev = async (expr) => { const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }); return r.result ? r.result.value : null; };
  const t = Date.now();
  const sel = cancel ? '.k-acts .k-btn:not(.k-main)' : '.k-main';
  for (;;) {
    const ready = await ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); return !!b && !b.hidden; })()`).catch(() => false);
    if (ready) break;
    if (Date.now() - t > wait) return { ok: false, why: '押す所が出ない', say: await ev("(document.querySelector('.k-say') || {}).textContent || ''").catch(() => '') };
    await sleep(80);
  }
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  await S('Page.bringToFront').catch(() => {});
  await ev(`document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center' }); true`);
  await ev("window.__pm = 0; document.addEventListener('pointermove', () => { window.__pm++; }, true); window.dispatchEvent(new Event('focus')); true");
  if (shots && shots.before) await shotOf(cdp, sessionId, shots.before); // 押せない時(中身を読む 1 秒の間)
  if (shots && shots.device) { // 端末の字の欄を開いた所
    await ev("(() => { const d = document.querySelector('.k-device'); if (d) { d.open = true; d.scrollIntoView({ block: 'center' }); } return true; })()");
    await shotOf(cdp, sessionId, shots.device);
    await ev(`(() => { const d = document.querySelector('.k-device'); if (d) d.open = false; document.querySelector(${JSON.stringify(sel)}).scrollIntoView({ block: 'center' }); return true; })()`);
  }
  await sleep(handMs);
  const r = await ev(`(() => { const b = document.querySelector(${JSON.stringify(sel)}); const x = b.getBoundingClientRect(); return { x: x.left + x.width / 2, y: x.top + x.height / 2, off: b.disabled }; })()`);
  await S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x - 5, y: r.y - 5 });
  await S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: r.x, y: r.y });
  await sleep(50);
  const before = await ev(`document.querySelector(${JSON.stringify(sel)}).disabled`);
  if (shots && shots.ready) await shotOf(cdp, sessionId, shots.ready); // 押せる時
  await S('Input.dispatchMouseEvent', { type: 'mousePressed', x: r.x, y: r.y, button: 'left', buttons: 1, clickCount: 1 });
  await S('Input.dispatchMouseEvent', { type: 'mouseReleased', x: r.x, y: r.y, button: 'left', buttons: 0, clickCount: 1 });
  const seen = await ev("({ focus: document.hasFocus(), vis: document.visibilityState, pm: window.__pm, w: innerWidth, h: innerHeight })");
  return { ok: true, disabledBeforeHand: r.off, disabledAfterHand: before, at: { x: Math.round(r.x), y: Math.round(r.y) }, seen };
}
