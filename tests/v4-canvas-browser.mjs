// 第 4 版 単位 W3 の本物のブラウザの確かめ(Chrome を頭なしで動かす。この PC の中・127.0.0.1 だけ)。
// W3-1(測る手紙)・W3-2(編集の窓は動かさない)・W3-5(窓が移ったら入れ直す・3 回で止める)・字の手紙の通し(edit → text)。
// 動かし方: node tests/v4-canvas-browser.mjs
// 外へは通信しない。サーバーは空き番号(port 0)。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 待ちは「状態」で待つ(決まった時間だけ待たない)。入れかえ(W25)で、古い画面の口(window.工房・工房窓)は、新しい画面の口(window.v4studio)につなぐ写しにした。
// 書き先: 出力/_tmp/(一時・終わりに掃除)・出力/_tmp/v4-canvas-browser-result.json(数)
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `v4canvasb-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = { pass: !!pass, ...detail }; console.log(pass ? '○' : '×', name, JSON.stringify(detail)); };

// ---------- 絵(本物の PNG) ----------
function png(w, h, pixel) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) { const [r, g, b] = pixel(x, y); const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; } }
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- サイトを作る ----------
const T = (id, 字, 段 = 'p', extra = {}) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 }, ...extra });
const BOX = (id, 子, extra = {}) => ({ id, 種類: 'box', 中身: {}, 子, ...extra });
function makeSite(app, name, build, files = {}) {
  const made = app.store.createSite(name);
  const dir = app.store.siteDir(made.site.id);
  const site = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8'));
  build(site);
  fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify(site));
  fs.mkdirSync(path.join(dir, '絵'), { recursive: true });
  for (const [f, buf] of Object.entries(files)) fs.writeFileSync(path.join(dir, '絵', f), buf);
  return site.id;
}
const A = { 見た目: { pc: { 並び: '縦', すき間: 16, 内余白: [24, 24, 24, 24], 背景: '#FFFFFF' } } };
function sample(app) {
  return makeSite(app, '測りの見本', (s) => {
    s.絵 = [{ id: 'a1', ファイル: 'a1.png', 種類: 'image/png', 横: 320, 縦: 200, バイト: 0, 元の名前: 'a1.png', 隠す: false, 向き: 1 }];
    s.ページ[0].中身 = BOX('e1', [
      T('e2', 'いらっしゃいませ', 'h1', { 見た目: { pc: { 字の大きさ: 32 } }, 動き: { 出てくる: 'ふわっと' } }),
      T('e3', '朝 8 時から開いています'),
      BOX('e4', [{ id: 'e5', 種類: 'button', 中身: { 字: 'メニュー', リンク: { 外: 'https://example.com/m' } } }]),
      { id: 'e6', 種類: 'image', 中身: { 絵: 'a1', 説明: '店の絵' }, 見た目: { pc: { 幅: 300 } } },
      T('e7', 'お問い合わせは下のボタンから'),
    ], A);
  }, { 'a1.png': png(320, 200, (x, y) => [(x * 255 / 320) % 256, (y * 255 / 200) % 256, 90]) });
}

// ---------- ブラウザの 1 画面(窓の中へ入る口つき) ----------
// init = 開く前に入れておく JS(親の手紙の記録と、絵の取得を遅らせる細工)
async function openPage(cdp, url, { width = 1280, height = 900, init = '' } = {}) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const contexts = [], logs = [], kids = [];
  const h = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Target.attachedToTarget') kids.push({ sessionId: p.sessionId, url: p.targetInfo.url, type: p.targetInfo.type });
    else if (m.method === 'Runtime.executionContextCreated') contexts.push({ id: p.context.id, frameId: p.context.auxData && p.context.auxData.frameId, origin: p.context.origin });
    else if (m.method === 'Log.entryAdded') logs.push(`${p.entry.source}/${p.entry.level}: ${(p.entry.text || '').slice(0, 200)}`);
  };
  cdp.handlers.push(h);
  await S('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  await S('Page.enable'); await S('Runtime.enable'); await S('Network.enable'); await S('Log.enable');
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  if (init) await S('Page.addScriptToEvaluateOnNewDocument', { source: init });
  await S('Page.navigate', { url });
  const ev = async (expr, ctxId) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true, ...(ctxId ? { contextId: ctxId } : {}) });
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
    return r.result.value;
  };
  const frameCtx = async () => {
    const t = (await S('Page.getFrameTree')).frameTree;
    const c = (t.childFrames || [])[0];
    if (!c) return null;
    const found = [...contexts].reverse().find((x) => x.frameId === c.frame.id);
    return found ? { id: found.id, url: c.frame.url, origin: c.frame.securityOrigin || found.origin } : null;
  };
  // 窓の中で評価する。いちばん新しい窓(iframe)の口を使う
  const fev = async (expr) => {
    const k = [...kids].reverse().find((x) => x.type === 'iframe');
    if (k) {
      const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, k.sessionId);
      if (r.exceptionDetails) throw new Error('窓の評価の失敗: ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text));
      return r.result.value;
    }
    const c = await frameCtx();
    if (!c) throw new Error('窓の中に入れません');
    return ev(expr, c.id);
  };
  // 状態を待つ(決まった時間だけ待たない)
  const waitFor = async (expr, ms = 20000, inFrame = false) => {
    const t = Date.now();
    for (;;) {
      let v = null;
      try { v = inFrame ? await fev(expr) : await ev(expr); } catch { /* まだ */ }
      if (v) return v;
      if (Date.now() - t > ms) throw new Error('待ちきれません: ' + expr.slice(0, 100));
      await sleep(30);
    }
  };
  // 窓の今の道。frame tree に出ない間は、ブラウザの目標の一覧(type=iframe)の最後の物を見る
  const frameUrl = async () => {
    for (let i = 0; i < 100; i++) {
      const c = ((await S('Page.getFrameTree')).frameTree.childFrames || [])[0];
      if (c) return c.frame.url;
      const t = (await cdp.send('Target.getTargets')).targetInfos.filter((x) => x.type === 'iframe');
      if (t.length) return t.at(-1).url;
      await sleep(30);
    }
    return null;
  };
  return { S, ev, fev, frameCtx, frameUrl, waitFor, logs, close: async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } } };
}

// 親の側に入れておく物: 窓からの測る手紙・字の手紙の記録。絵の取得を 800ms 遅らせる(絵を遅れて読む見本)
const INIT = `
window.__r = []; window.__t = [];
// N7: 窓→親の rects・text は、窓が作った管(ready についてくる)の中に来る。ready を受けた時に、その管に聞き口を足して記録する(親の聞き口とは別。親の動きは変えない)
const rec = (d) => {
  if (d && d.kind === 'rects') window.__r.push({ rev: d.rev, seq: d.seq, items: d.items, at: performance.now() });
  else if (d && d.kind === 'text') window.__t.push({ cls: d.cls, 字: d.字, at: performance.now() });
};
window.addEventListener('message', (e) => {
  const d = e.data;
  if (d && d.kind === 'ready' && e.ports && e.ports[0]) { const p = e.ports[0]; p.addEventListener('message', (pe) => { if (window.工房窓 && window.工房窓.今の管() === p) rec(pe.data); }); p.start(); }  // 記録するのは、今の窓の管の手紙だけ(入れかえ前の窓の手紙は記録しない)
  else if (d && d.kind === 'probe') { window.__p = (window.__p || 0) + 1; if (Array.isArray(d.got) && d.got.length) window.__pgot = d.got; } // 移った先のページが、自分に届いた手紙を知らせる
}, true);
// 入れかえ W25: 古い画面(window.工房・window.工房窓)は無くなったので、新しい画面の口(window.v4studio)につなぐ小さな写しを置く(台本の本体は変えない)
(() => {
  const S = () => window.v4studio;
  const EV = { site: '形', page: 'ページ', select: '選び', width: '幅' };
  Object.defineProperty(window, '工房', { configurable: true, get() {
    return {
      状態を読む: () => S().site.read(), 今のページ: () => S().page(), 選んでいる要素: () => S().selected(), 選ぶ: (id) => S().select(id),
      変わったら: (fn) => S().on((e) => { if (EV[e.type]) fn({ 種類: EV[e.type] }); }),
      今の幅: () => { const w = S().width(); return { 種類: w.kind, 幅: w.px, 縮め: w.zoom }; },
      命令を積む: (fn) => S().change(fn), 幅を変える: (k) => S().setWidth(k), 閉じる: () => S().closeGroup(),
    };
  } });
  Object.defineProperty(window, '工房窓', { configurable: true, get() { return window.__cv || (window.v4studio && window.v4studio.canvas); }, set(v) { window.__cv = v; } });
})();
const f0 = window.fetch.bind(window);
window.fetch = (u, o) => (String(u).includes('/site-img/') ? new Promise((r) => setTimeout(r, 800)).then(() => f0(u, o)) : f0(u, o));
`;
// 新しい画面の窓を、同じ作りでもう一度出し直す(窓の中の記録を数え直すため。入れ直す形は、いつもの形)
const REMOUNT = `(async () => { const m = await import('/canvas.js'); window.工房窓.dispose(); window.__r = []; window.__t = []; window.工房窓 = m.mountCanvas(window.工房, document.getElementById('v4-canvas-host'), document, window, { 空の知らせ: false }); return 1; })()`;
const SHOWN = `!!(window.工房窓 && window.工房窓.状態().最後の知らせ)`;
const ST = `JSON.stringify(window.工房窓.状態())`;
const IMG_LOADED = `!!(window.工房窓 && window.工房窓.状態().最後の知らせ && window.工房窓.状態().最後の知らせ.絵 === 1)`;
// 窓の中の実物の場所と大きさ(窓の左上から)
const REAL = `JSON.stringify((() => { const b = document.body.getBoundingClientRect(); const o = {}; for (const el of document.getElementById('root').querySelectorAll('*')) { const c = el.classList[0]; if (/^e(\\d{1,12}|-[A-Za-z0-9]{1,12})$/.test(c)) { const r = el.getBoundingClientRect(); o[c] = [r.left - b.left, r.top - b.top, r.width, r.height]; } } return o; })())`;
const LETTERS = `JSON.stringify(window.__r)`;
// 最後の手紙と実物の差(いちばん大きい 1 つ。px)
function maxDiff(letter, real) {
  let worst = 0; let missing = 0;
  const seen = new Set();
  for (const [cls, ...v] of letter.items) { seen.add(cls); if (!real[cls]) { missing++; continue; } for (let i = 0; i < 4; i++) worst = Math.max(worst, Math.abs(v[i] - real[cls][i])); }
  for (const cls of Object.keys(real)) if (!seen.has(cls)) missing++;
  return { 差: Math.round(worst * 100) / 100, 数の違い: missing };
}
const lettersOf = async (pg) => JSON.parse(await pg.ev(LETTERS));
// 手紙が「実物と合う」まで待ち、その差を返す(状態で待つ)
async function settleMatch(pg, afterCount, ms = 15000) {
  const t = Date.now();
  let last = null;
  for (;;) {
    const ls = await lettersOf(pg);
    const real = JSON.parse(await pg.fev(REAL));
    if (ls.length > afterCount) { const l = ls.at(-1); const d = maxDiff(l, real); last = { ...d, 手紙の数: ls.length, seq: l.seq, rev: l.rev }; if (d.差 <= 1 && d.数の違い === 0) return { ok: true, ...last, 最後の手紙の時刻: Math.round(l.at), 最後のseqが最大: ls.every((x) => x.seq <= l.seq) }; }
    if (Date.now() - t > ms) return { ok: false, ...(last || { 手紙の数: ls.length }) };
    await sleep(40);
  }
}

async function main() {
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), backupEveryMs: 0 });
  const base = `http://127.0.0.1:${app.port}`;
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    const cdp = br.cdp;
    const id = sample(app);

    // ===== W3-1 測る手紙(幅 1280) =====
    {
      const pg = await openPage(cdp, `${base}/v4/?site=${id}`, { init: INIT });
      await pg.waitFor(SHOWN);
      await pg.ev(REMOUNT);
      await pg.waitFor(SHOWN);
      // ① 描いた時(絵はまだ読めていない: 絵の取得を 800ms 遅らせている)
      const early = await lettersOf(pg);
      const r0 = await settleMatch(pg, 0);
      ok('W3-1 ① 描いた時: 測る手紙が 1 通以上・全部の物が実物と 1px 以内で合う', early.length >= 1 && r0.ok, { 描いた直後の手紙の数: early.length, ...r0 });
      // ④ 絵が遅れて読めた時: 絵を読む前と後で、絵の高さが変わり、最後の手紙は実物に合う
      await pg.waitFor(IMG_LOADED, 20000);
      const r4 = await settleMatch(pg, 0);
      const all4 = await lettersOf(pg);
      const hOf = (l) => { const it = l.items.find((x) => x[0] === 'e6'); return it ? it[4] : null; };
      const firstH = hOf(all4[0]); const lastH = hOf(all4.at(-1));
      ok('W3-1 ④ 絵が遅れて読めた時: 読む前と後の両方で手紙が出て、絵の高さが変わり、最後は実物と 1px 以内で合う', r4.ok && all4.length >= 2 && firstH !== null && lastH !== null && Math.abs(lastH - firstH) > 1 && Math.abs(lastH - 187.5) <= 1, { 絵の高さ_最初と最後: [firstH, lastH], 期待: 187.5, 手紙の数: all4.length, ...r4 });
      // ② 窓の大きさが変わった時
      let n = (await lettersOf(pg)).length;
      const wBefore = JSON.parse(await pg.fev(REAL)).e1[2];
      await pg.ev(`document.querySelector('iframe.canvas-frame').style.width='700px'`);
      const r2a = await settleMatch(pg, n);
      const wAfter = JSON.parse(await pg.fev(REAL)).e1[2];
      ok('W3-1 ② 窓の大きさが変わった時: 新しい手紙が出て、新しい幅で実物と 1px 以内で合う', r2a.ok && wAfter < wBefore, { 窓の幅_前後の箱の幅: [wBefore, wAfter], ...r2a });
      // ③ 物の大きさが変わった時(ResizeObserver): 窓の中で物の高さだけ変える(親は描き直していない。字の形は増やさない)
      n = (await lettersOf(pg)).length;
      const drew = JSON.parse(await pg.ev(ST)).描いた数;
      // 窓全体の高さが変わると、窓の大きさの変化(resize)でも測る手紙が出てしまうので、先に窓の高さを固定して、物の大きさの変化だけが起きる形にする
      await pg.fev(`const rt = document.getElementById('root'); rt.style.height = Math.ceil(rt.getBoundingClientRect().height) + 'px'; 1`);
      n = (await lettersOf(pg)).length;
      const tChange = Math.round(await pg.ev(`performance.now()`));
      await pg.fev(`document.querySelector('.e3').style.paddingTop = '80px'; 1`); // 字の形は増やさず、物の大きさだけを変える(字の形の読みこみと区別する)
      const r3 = await settleMatch(pg, n);
      const drew2 = JSON.parse(await pg.ev(ST)).描いた数;
      ok('W3-1 ③ 物の大きさが変わった時: 描き直しなしで新しい手紙が出て、実物と 1px 以内で合う', r3.ok && drew === drew2, { 描いた数_前後: [drew, drew2], 変えた時刻: tChange, ...r3 });
      // ⑤ 字の形(フォント)が読めた時: 本物の字の形を読ませる + 読めた知らせ
      n = (await lettersOf(pg)).length;
      await pg.fev(`(async () => { const sh = new CSSStyleSheet(); sh.replaceSync('@font-face{font-family:Zzz;src:local("DejaVu Serif")} .e7{font-family:Zzz,monospace}'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sh]; const f = new FontFace('Yyy', 'local("DejaVu Sans")'); document.fonts.add(f); await f.load().catch(() => 0); return 1; })()`);
      const r5a = await settleMatch(pg, n);
      n = (await lettersOf(pg)).length;
      await pg.fev(`document.fonts.dispatchEvent(new Event('loadingdone')); 1`);
      const r5b = await settleMatch(pg, n);
      ok('W3-1 ⑤ 字の形が読めた時: 新しい手紙が出て、実物と 1px 以内で合う(読んだ後・読めた知らせだけの時の両方)', r5a.ok && r5b.ok, { 読んだ後: r5a, 知らせだけ: r5b });
      // ⑥ 字を直し終えた時(通しの字の手紙もここで確かめる)
      await pg.waitFor(`window.工房窓.状態().準備できた === true`);
      n = (await lettersOf(pg)).length;
      const origText = await pg.fev(`document.querySelector('.e7').textContent`);
      const sent = await pg.ev(`window.工房窓.編集を始める('e7')`);
      await pg.waitFor(`document.querySelector('.e7') && document.querySelector('.e7').isContentEditable === true && document.querySelector('.e7').classList.contains('editing')`, 8000, true);
      const kinds = JSON.parse(await pg.fev(`JSON.stringify({ ce: document.querySelector('.e7').contentEditable, others: [...document.querySelectorAll('#root *')].filter((e) => e.isContentEditable && !e.classList.contains('e7')).length })`));
      await pg.fev(`document.querySelector('.e7').textContent = '直した字です'; 1`);
      // 変換の途中の Esc・Shift+Enter は、終わらない
      await pg.fev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, cancelable: true })); document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true })); 1`);
      const still = await pg.fev(`document.querySelector('.e7').isContentEditable`);
      const noText = (await pg.ev(`window.__t.length`)) === 0;
      await pg.fev(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); 1`);
      await pg.waitFor(`window.__t.length === 1 && window.工房窓.状態().字を受けた === 1`, 8000);
      const got = JSON.parse(await pg.ev(`JSON.stringify(window.__t)`));
      const r6 = await settleMatch(pg, n);
      const after = await pg.fev(`JSON.stringify({ ce: document.querySelector('.e7').isContentEditable, cls: document.querySelector('.e7').classList.contains('editing'), text: document.querySelector('.e7').textContent })`);
      const af = JSON.parse(after);
      const lastLetter = (await lettersOf(pg));
      ok('W3-1 ⑥・字の手紙 字を直し終えた時: 変換中の Esc・Shift+Enter では終わらず、Esc で text が 1 通だけ親に届き(字は直した字)、窓は元の形に戻り、そのあと新しい手紙が出る', sent === true && kinds.ce === 'plaintext-only' && kinds.others === 0 && still === true && noText && got.length === 1 && got[0].cls === 'e7' && got[0]['字'] === '直した字です' && af.ce === false && af.cls === false && af.text === origText && r6.ok && lastLetter.at(-1).seq === Math.max(...lastLetter.map((x) => x.seq)),
        { 送れた: sent, 書きかえ可能な物: kinds, 変換中は続く: still, 届いた字: got, 終わった後: af, ...r6 });
      // 最後の手紙の seq が最大・seq は 1 ずつ増える
      const all = await lettersOf(pg);
      const seqs = all.map((x) => x.seq);
      ok('W3-1 seq は手紙ごとに増え、最後の手紙の seq が最大', seqs.every((s, i) => i === 0 || s > seqs[i - 1]) && seqs.at(-1) === Math.max(...seqs), { 手紙の数: seqs.length, 先頭と末尾: [seqs[0], seqs.at(-1)] });
      await pg.close();
    }

    // ===== W3-2 編集の窓では動かさない =====
    {
      const pg = await openPage(cdp, `${base}/v4/?site=${id}`, { init: INIT });
      await pg.waitFor(SHOWN);
      await pg.ev(REMOUNT);
      await pg.waitFor(SHOWN);
      await pg.waitFor(IMG_LOADED, 20000);
      const base0 = JSON.parse(await pg.fev(`JSON.stringify({ anim: document.getAnimations().length, still: document.documentElement.hasAttribute('data-still'), scriptSrc: document.querySelectorAll('script[src]').length, scriptRes: performance.getEntriesByType('resource').filter((e) => e.initiatorType === 'script' || /\\.js(\\?|$)/.test(e.name)).length })`));
      ok('W3-2 編集の窓は、動いている animation 0・部品の JS の読み込み 0', base0.anim === 0 && base0.still === true && base0.scriptSrc === 0 && base0.scriptRes === 0, base0);
      // 窓の中へ「ずっと動く CSS」を足しても動かない(止める印を外すと動く=この確かめが空でない証)
      await pg.fev(`window.__keep = document.adoptedStyleSheets.slice(); const sh = new CSSStyleSheet(); sh.replaceSync('@keyframes zz{from{opacity:1}to{opacity:.5}} .e3{animation:zz 1s infinite alternate} .e7{transition:opacity 5s}'); document.adoptedStyleSheets = [...document.adoptedStyleSheets, sh]; 1`);
      await pg.waitFor(`document.querySelector('.e3') && getComputedStyle(document.querySelector('.e3')).animationName === 'none'`, 8000, true);
      const stopped = await pg.fev(`document.getAnimations().length`);
      await pg.fev(`document.documentElement.removeAttribute('data-still'); 1`);
      await pg.waitFor(`document.getAnimations().length >= 1`, 8000, true);
      const running = await pg.fev(`document.getAnimations().length`);
      await pg.fev(`document.documentElement.setAttribute('data-still', '1'); 1`);
      await pg.waitFor(`document.getAnimations().length === 0`, 8000, true);
      ok('W3-2 動く CSS を足しても止まる(animation 0)・止める印を外すと動く(1 以上=確かめが空でない)', stopped === 0 && running >= 1, { 印あり: stopped, 印を外した時: running });
      await pg.fev(`document.adoptedStyleSheets = window.__keep; 1`);
      // 「試しに動かす」の間だけ 1 以上・終わったら 0 と印が戻る
      const t0 = await pg.ev(`window.工房窓.試す('e2')`);
      const during = await pg.waitFor(`document.getAnimations().length`, 4000, true);
      const stillDuring = await pg.fev(`document.documentElement.hasAttribute('data-still')`);
      await pg.waitFor(`!document.documentElement.hasAttribute('data-still') === false && document.getAnimations().length === 0`, 8000, true);
      ok('W3-2 試しに動かす間だけ、動いている animation が 1 以上・終わると 0 に戻り、止める印も戻る', t0 === true && during >= 1 && stillDuring === false, { 試しを送れた: t0, 試しの間の数: during, 試しの間に止める印: stillDuring });
      await pg.close();
    }

    // ===== W3-5 窓が移ったら親が入れ直す・続けて 3 回で止める =====
    {
      const pg = await openPage(cdp, `${base}/v4/?site=${id}`, { init: INIT });
      await pg.waitFor(SHOWN);
      await pg.ev(REMOUNT);
      await pg.waitFor(SHOWN);
      const st0 = JSON.parse(await pg.ev(ST));
      ok('W3-5 親が入れた最初の読み込みは数えている(入れ直し 0・止めていない)', st0.入れ直し === 0 && st0.窓の移り === 0 && st0.窓を止めた === false && st0.準備できた === true, { 入れ直し: st0.入れ直し, 窓の移り: st0.窓の移り });
      const moveOut = async () => { try { await pg.fev(`location.href = 'about:blank'; 1`); } catch { /* 移る時に窓の口が切れる */ } };
      const readyAgain = (k) => pg.waitFor(`(() => { const s = window.工房窓.状態(); return s.入れ直し === ${k} && s.準備できた === true && !!s.最後の知らせ && s.最後の知らせ.rev === s.描いた数; })()`, 20000);
      const draws0 = st0.描いた数;
      await moveOut();
      await pg.waitFor(`window.工房窓.状態().窓の移り === 1`, 15000);
      await readyAgain(1);
      const url1 = await pg.frameUrl();
      const back1 = await pg.fev(`document.querySelector('.e3') && document.querySelector('.e3').textContent`);
      const s1 = JSON.parse(await pg.ev(ST));
      ok('W3-5 窓が自分で移ったら、入れ直し 1 回で元の窓(/canvas.html)に戻り、もう一度描ける', url1.split('#')[0].endsWith('/canvas.html') && /#[0-9a-f]{32}$/.test(url1) && back1 === '朝 8 時から開いています' && s1.入れ直し === 1 && s1.窓を止めた === false && s1.描いた数 > draws0, { 窓の道: url1, 戻った字: back1, 入れ直し: s1.入れ直し, 描いた数_前後: [draws0, s1.描いた数] });
      // 持っていた字の token は捨てられている
      await pg.ev(`window.工房窓.編集を始める('e3')`);
      await moveOut();
      await pg.waitFor(`window.工房窓.状態().窓の移り === 2`, 15000);
      await readyAgain(2);
      const s2 = JSON.parse(await pg.ev(ST));
      ok('W3-5 2 回目の移りも入れ直す(続けて 2 回目)・入れ直した窓に、前の edit の書きかえは残らない', s2.入れ直し === 2 && s2.窓を止めた === false && (await pg.fev(`document.querySelectorAll('[contenteditable]').length`)) === 0, { 入れ直し: s2.入れ直し });
      const draws2 = s2.描いた数;
      await moveOut();
      await pg.waitFor(`window.工房窓.状態().窓を止めた === true`, 15000);
      await pg.waitFor(`document.querySelector('.canvas-note') && document.querySelector('.canvas-note').textContent.includes('窓を止めました')`, 8000);
      const s3 = JSON.parse(await pg.ev(ST));
      const ui = JSON.parse(await pg.ev(`JSON.stringify({ note: document.querySelector('.canvas-note').textContent, hidden: document.querySelector('.canvas-note').hidden, bg: document.querySelector('.canvas-box').style.background, vis: document.querySelector('iframe.canvas-frame').style.visibility, noteSize: parseFloat(getComputedStyle(document.querySelector('.canvas-note')).fontSize) })`));
      let blankUrl = null;
      for (let i = 0; i < 200 && blankUrl !== 'about:blank'; i++) { blankUrl = await pg.frameUrl(); if (blankUrl !== 'about:blank') await sleep(30); }
      ok('W3-5 続けて 3 回目で入れ直さず、窓を止める(中身の無い窓・灰色・「窓を止めました」・字 14px 以上)', s3.窓を止めた === true && s3.入れ直し === 2 && blankUrl === 'about:blank' && ui.note.includes('窓を止めました') && !ui.hidden && /rgb\(107, 114, 128\)|#6b7280/i.test(ui.bg) && ui.vis === 'hidden' && ui.noteSize >= 14, { 入れ直し: s3.入れ直し, 窓の道: blankUrl, 出た文: ui.note, 真ん中の色: ui.bg, 窓の見え方: ui.vis, 文の字の大きさ: ui.noteSize });
      // 止めたあとは、形が変わっても何も送らない(窓の中に耳をつけて数える)・窓を手で元に戻しても聞かない
      const mv = await pg.frameCtx();
      const inBlank = (expr) => pg.ev(expr, mv.id);
      await inBlank(`window.got = []; window.addEventListener('message', (e) => { window.got.push(e.data && e.data.kind); }); 1`);
      await pg.ev(`window.工房.命令を積む((d) => { d.ページ[0].中身.子[1].中身.字 = '止めたあとの書きかえ'; })`);
      await pg.ev(`window.工房.選ぶ('e5')`);
      await pg.ev(`window.工房.幅を変える('phone')`);
      await pg.ev(`window.工房.幅を変える('pc')`);
      await sleep(400);
      const got = JSON.parse(await inBlank(`JSON.stringify(window.got)`));
      const s4 = JSON.parse(await pg.ev(ST));
      ok('W3-5 止めたあとは、窓に手紙を送らない(窓に届いた手紙 0・描いた数が増えない)・入れ直しも増えない', got.length === 0 && s4.描いた数 === s3.描いた数 && s4.入れ直し === 2 && s4.窓を止めた === true, { 窓に届いた手紙: got, 描いた数: [draws2, s3.描いた数, s4.描いた数], 入れ直し: s4.入れ直し });
      // 手で窓を元に戻しても(4 回目の読み込み)、入れ直さず、手紙も聞かない
      await pg.ev(`document.querySelector('iframe.canvas-frame').src = '/canvas.html'`);
      await pg.waitFor(`document.querySelector('iframe.canvas-frame') && true`, 2000);
      await sleep(1500); // 窓の JS が ready を送るのを待つ(送っても聞かない事を見る。固定の待ちは「何も起きない」を見る時だけ)
      const s5 = JSON.parse(await pg.ev(ST));
      ok('W3-5 4 回目の読み込みでも、入れ直さず、窓の ready も聞かない(準備できていない・描いた数が同じ)', s5.入れ直し === 2 && s5.準備できた === false && s5.描いた数 === s3.描いた数 && s5.窓を止めた === true, { 入れ直し: s5.入れ直し, 準備できた: s5.準備できた, 描いた数: s5.描いた数 });
      await pg.close();
    }

    // ===== W3 安全点検の直し: 移った先のページが自分から ready を送り続けても、そのページに手紙は 0 通・合う ready が来ないので 5 秒で移りとして数え、入れ直す =====
    {
      // 移った先 = 同じ出どころに置いた試しのページ(この台本が、サーバーの前に足した道 /moved-probe/ で返す。外には出ない)。
      // 読み込みを終えない(画像の返事を握ったまま)ので、親は load で気づけない形。窓の枠の守り(sandbox・frame-ancestors)は窓と同じにする
      const MP = '/moved-probe/';
      const MOVED_JS = `var got = []; addEventListener('message', function (e) { got.push(e.data && e.data.kind); });
function s() { var ch = new MessageChannel(); ch.port1.onmessage = function (e) { got.push('port:' + (e.data && e.data.kind)); }; parent.postMessage({ kind: 'ready' }, '*'); parent.postMessage({ kind: 'ready', code: '0'.repeat(32) }, '*', [ch.port2]); parent.postMessage({ kind: 'probe', got: got.slice() }, '*'); }
s(); setInterval(s, 50);`;
      const holds = [];
      const orig = app.server.listeners('request').slice();
      app.server.removeAllListeners('request');
      app.server.on('request', (req, res) => {
        const hdr = (type) => ({ 'Content-Type': type, 'Content-Security-Policy': "default-src 'none'; script-src 'self'; img-src 'self'; frame-ancestors 'self'; sandbox allow-scripts", 'X-Frame-Options': 'SAMEORIGIN', 'Cross-Origin-Resource-Policy': 'cross-origin', 'Cache-Control': 'no-store' });
        if (req.url === `${MP}moved.html`) { res.writeHead(200, hdr('text/html; charset=utf-8')); res.end('<!doctype html><meta charset="utf-8"><script src="moved.js"></script><img src="hold.png"><p>移った先</p>'); return; }
        if (req.url === `${MP}moved.js`) { res.writeHead(200, hdr('text/javascript; charset=utf-8')); res.end(MOVED_JS); return; }
        if (req.url === `${MP}hold.png`) { res.writeHead(200, hdr('image/png')); res.write(Buffer.alloc(1)); holds.push(res); return; } // 終わらない返事
        for (const f of orig) f.call(app.server, req, res);
      });
      const pg = await openPage(cdp, `${base}/v4/?site=${id}`, { init: INIT });
      await pg.waitFor(SHOWN);
      await pg.ev(REMOUNT);
      await pg.waitFor(SHOWN);
      await pg.waitFor(`window.工房窓.状態().準備できた === true`);
      const s0 = JSON.parse(await pg.ev(ST));
      try { await pg.fev(`location.href = '/moved-probe/moved.html'; 1`); } catch { /* 移る時に窓の口が切れる */ }
      await pg.waitFor(`(window.__p || 0) >= 3`, 15000); // 移った先が動いている(自分から ready と probe を送っている)
      await pg.waitFor(`window.工房窓.状態().捨てた理由.includes('合言葉が違う')`, 8000);
      const sMid = JSON.parse(await pg.ev(ST));
      // 移った先が動いている間に、親の側で形・選び・幅を変える(親が窓へ手紙を送りたくなる動き)
      await pg.ev(`window.工房.選ぶ('e5')`);
      await pg.ev(`window.工房.命令を積む((d) => { d.ページ[0].中身.子[1].中身.字 = '移った先の間の書きかえ'; })`);
      await pg.ev(`window.工房.幅を変える('phone')`);
      await pg.ev(`window.工房.幅を変える('pc')`);
      const p0 = await pg.ev(`window.__p`);
      await pg.waitFor(`window.__p >= ${p0 + 3}`, 8000); // そのあとも移った先が動いていて、probe が届き続ける(その中身が見える)
      const sAfter = JSON.parse(await pg.ev(ST));
      const gotBad = await pg.ev(`window.__pgot || null`);
      ok('W3 安全 移った先のページが ready を送り続けても、そのページに届く手紙は 0 通・親は準備できていないまま・描いた数が増えない', gotBad === null && sMid.準備できた === false && sAfter.準備できた === false && sAfter.描いた数 === sMid.描いた数 && sAfter.捨てた理由.includes('合言葉が違う') && sAfter.字を受けた === 0, { 届いた手紙: gotBad, 合図の数: p0, 描いた数: [s0.描いた数, sMid.描いた数, sAfter.描いた数] });
      // 合う ready が来ないまま 5 秒たつと、移りとして数え、入れ直す(合う ready で戻る)
      await pg.waitFor(`(() => { const s = window.工房窓.状態(); return s.窓の移り === 1 && s.入れ直し === 1 && s.準備できた === true && !!s.最後の知らせ && s.最後の知らせ.rev === s.描いた数; })()`, 25000);
      const sBack = JSON.parse(await pg.ev(ST));
      const urlB = await pg.frameUrl();
      const textB = await pg.fev(`document.querySelector('.e3') && document.querySelector('.e3').textContent`);
      ok('W3 安全 合う ready が来ない窓は、5 秒で移りとして数えて入れ直し、合言葉の合う ready で元の窓(/canvas.html)に戻る', sBack.窓の移り === 1 && sBack.入れ直し === 1 && sBack.窓を止めた === false && urlB.split('#')[0].endsWith('/canvas.html') && /#[0-9a-f]{32}$/.test(urlB) && textB === '移った先の間の書きかえ', { 窓の道: urlB, 戻った字: textB, 移り: sBack.窓の移り, 入れ直し: sBack.入れ直し });
      await pg.close();
      // ===== N6・N7: 窓の JS が ready を送った直後に移る形を 20 回 → 移った先に届いた手紙 0 通・移りの load の内に窓が見えなくなる =====
      {
        const rows = [];
        for (let i = 0; i < 20; i++) {
          const q = await openPage(cdp, `${base}/v4/?site=${id}`, { init: INIT });
          await q.waitFor(SHOWN);
          await q.waitFor(`window.工房窓.状態().準備できた === true`);
          await q.ev(`window.__vis = []; window.__sel0 = 0; new MutationObserver(() => { window.__sel0++; }).observe(document.querySelector('iframe.canvas-frame'), { attributes: true, attributeFilter: ['style'] }); 1`);
          try { await q.fev(`location.href = '/moved-probe/moved.html#i${i}'; 1`); } catch { /* 移る時に窓の口が切れる */ }
          await q.waitFor(`(window.__p || 0) >= 3`, 15000);
          const vis = await q.ev(`document.querySelector('iframe.canvas-frame').style.visibility`);
          const got = await q.ev(`window.__pgot || null`);
          const st = JSON.parse(await q.ev(ST));
          rows.push({ i, 届いた手紙: got, 見えない: vis, 準備できた: st.準備できた });
          await q.close();
        }
        ok('N6 窓の JS が ready を送った直後に移る形を 20 回 → 移った先に届いた手紙 0 通(window にも管にも)・移った先が動いている間、窓は見えないまま・親は準備できていないまま', rows.length === 20 && rows.every((r) => r.届いた手紙 === null && r.見えない === 'hidden' && r.準備できた === false), { 回数: rows.length, 悪かった回: rows.filter((r) => r.届いた手紙 !== null || r.見えない !== 'hidden' || r.準備できた !== false) });
      }
      for (const r of holds) { try { r.end(); } catch { /* もう閉じた */ } }
      app.server.removeAllListeners('request');
      for (const f of orig) app.server.on('request', f);
      await pg.close();
    }
  } finally {
    if (br) await closeBrowser(br);
    await sleep(1500);
    await app.stop();
    fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-canvas-browser-result.json'), JSON.stringify(R, null, 1));
    for (let i = 0; i < 4; i++) { try { safeCleanTmp(TMP, { workDir: ROOT }); break; } catch (e) { if (i === 3) console.log('掃除できませんでした(あとで消してください): ' + e.message); else await sleep(2000); } }
  }
  const bad = Object.entries(R.項目).filter(([, v]) => !v.pass).map(([k]) => k);
  console.log(bad.length ? `落ちた: ${bad.join(' / ')}` : '全部 ○');
  process.exit(bad.length ? 1 : 0);
}
main().catch((e) => { console.error(e); process.exit(2); });
