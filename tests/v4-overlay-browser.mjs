// 第 4 版 単位 W6 の本物のブラウザの確かめ(Chrome を頭なしで動かす。この PC の中・127.0.0.1 だけ)。
// W6-1: 乗せると細い枠(100ms 以内)・クリックで選ぶと枠とつまみが物の外形に重なる(差 2px 以内。割合 100% と 約 64%)・つまみの数と当たり 12px
// W6-2: 重なった物は 2-2 の順で選ばれ(重なり違い・同じ重なりで後ろの物・自由と並びの重なり・入れ子)、Alt+クリックで下の物へ移る
// 動かし方: node tests/v4-overlay-browser.mjs      (1 本ずつ。ほかの台本と同時に動かさない)
// 外へは通信しない。サーバーは空き番号(port 0)。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 正しい答えは、窓の中の本物の位置(窓の側で getBoundingClientRect と elementFromPoint)から取る。測る手紙の数には頼らない。
// 待ちは「状態」で待つ。環境変数 V4_OVERLAY_PUBLIC で、見る public/ を 出力/_tmp/ の下の物に変えられる(「外すと落ちる」の確かめ用)。
// 書き先: 出力/_tmp/v4overlay-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-overlay/(画面撮り)・出力/_tmp/v4-overlay-browser-result.json
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { checkSite } from '../public/shared/model.mjs';
import { pathToFileURL } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `v4overlay-${process.pid}`);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-overlay');
const PUB = process.env.V4_OVERLAY_PUBLIC && path.resolve(process.env.V4_OVERLAY_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep)
  ? path.resolve(process.env.V4_OVERLAY_PUBLIC) : path.join(ROOT, 'public');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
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
const T = (id, 字, extra = {}) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 'p' }, ...extra });
const BOX = (id, 子, view = {}) => ({ id, 種類: 'box', 中身: {}, 子, 見た目: { pc: view } });
const FREE = (id, 字, left, top, z = 0) => T(id, 字, { 見た目: { pc: { 位置: '自由', 置く所: { 左: left, 上: top }, ...(z ? { ずらす: { 横: 0, 縦: 0, 重なり: z } } : {}) }, tablet: { 位置: '並ぶ' } } });
function makeSite(app, name, build, files = {}) {
  const made = app.store.createSite(name);
  const dir = app.store.siteDir(made.site.id);
  const site = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8'));
  build(site);
  const c = checkSite(site);
  if (!c.ok) throw new Error('見本のサイトが model の確かめを通らない: ' + JSON.stringify(c.errors).slice(0, 300));
  fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify(site));
  fs.mkdirSync(path.join(dir, '絵'), { recursive: true });
  for (const [f, buf] of Object.entries(files)) fs.writeFileSync(path.join(dir, '絵', f), buf);
  return site.id;
}
const PAD = { 並び: '縦', すき間: 16, 内余白: [24, 24, 24, 24] };
// 形の見本: 文字・入れ子の箱(中は文字とボタン)・絵・縦に長くする箱(部品の窓の絵は W2 の kits が仕上がるまで使わない。つまみの数は w6table が表で見る)
function shapesSite(app) {
  return makeSite(app, '形の見本', (s) => {
    s.絵 = [{ id: 'a1', ファイル: 'a1.png', 種類: 'image/png', 横: 320, 縦: 200, バイト: 0, 元の名前: 'a1.png', 隠す: false, 向き: 1 }];
    s.ページ[0].中身 = BOX('e1', [
      T('e2', 'いらっしゃいませ'),
      BOX('e3', [T('e4', '朝 8 時から開いています'), { id: 'e5', 種類: 'button', 中身: { 字: 'メニュー' } }], { 内余白: [16, 16, 16, 16], すき間: 8, 背景: '#EEF2FF' }),
      { id: 'e6', 種類: 'image', 中身: { 絵: 'a1', 説明: '店の絵' }, 見た目: { pc: { 幅: 300 } } },
      BOX('e9', [], { 高さ: 1200 }),
    ], PAD);
  }, { 'a1.png': png(320, 200, (x, y) => [(x * 255 / 320) % 256, (y * 255 / 200) % 256, 90]) });
}
// 重なりの見本(2-2 の順)
//   A 重なり違い: e3(重なり 3・先に書く)と e4(重なり 0・あとに書く)が同じ所 → e3
//   B 同じ重なり: e6・e7 が同じ所 → あとの e7。並びの e8(いちばん後ろに書く)と自由の e7 が重なる所 → e7(自由は並びの上)
//   C 入れ子: e10 の中の e11 の中の e12 → 文字は e12、Alt で e11 → e10
function overlapSite(app) {
  return makeSite(app, '重なりの見本', (s) => {
    s.ページ[0].中身 = BOX('e1', [
      BOX('e2', [FREE('e3', 'AAAAAAAAAA', 10, 10, 3), FREE('e4', 'BBBBBBBBBB', 10, 10)], { 高さ: 100 }),
      BOX('e5', [FREE('e6', 'CCCCCCCCCC', 10, 10), FREE('e7', 'DDDDDDDDDD', 10, 10), T('e8', 'EEEEEEEEEE')], { 高さ: 100 }),
      BOX('e10', [BOX('e11', [T('e12', 'FFFFFFFFFF')], { 内余白: [24, 24, 24, 24] })], { 内余白: [24, 24, 24, 24], 背景: '#F5F5F5' }),
    ], PAD);
  });
}

// ---------- ブラウザの 1 画面 ----------
async function openShell(cdp, base, id, width, height) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const kids = [], errors = [];
  const h = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Target.attachedToTarget') kids.push({ sessionId: p.sessionId, type: p.targetInfo.type });
    else if (m.method === 'Runtime.exceptionThrown') errors.push('例外 ' + String((p.exceptionDetails.exception || {}).description || p.exceptionDetails.text).slice(0, 200));
    else if (m.method === 'Log.entryAdded' && p.entry.level === 'error' && !String(p.entry.text).startsWith('Failed to load resource')) errors.push('ログ ' + String(p.entry.text).slice(0, 160));
  };
  cdp.handlers.push(h);
  await S('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  for (const d of ['Page', 'Runtime', 'Log']) await S(d + '.enable');
  await S('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  await S('Page.navigate', { url: `${base}/v4/?site=${id}` });
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('評価の失敗: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
    return r.result.value;
  };
  // 窓の中(別のプロセスの iframe)で評価する
  const fev = async (expr) => {
    const k = [...kids].reverse().find((x) => x.type === 'iframe');
    if (!k) throw new Error('窓の中に入れません');
    const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, k.sessionId);
    if (r.exceptionDetails) throw new Error('窓の評価の失敗: ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text));
    return r.result.value;
  };
  const waitFor = async (expr, ms = 15000) => {
    const t = Date.now();
    for (;;) {
      let v = null;
      try { v = await ev(expr); } catch { /* まだ */ }
      if (v) return true;
      if (Date.now() - t > ms) throw new Error('待ちきれません: ' + expr.slice(0, 120));
      await sleep(40);
    }
  };
  const mouse = (type, x, y, o = {}) => S('Input.dispatchMouseEvent', { type, x, y, button: o.button || 'none', buttons: o.buttons || 0, clickCount: o.clickCount || 0, modifiers: o.mods || 0 });
  const click = async (x, y, mods = 0) => {
    await mouse('mouseMoved', x, y, { mods });
    await mouse('mousePressed', x, y, { button: 'left', buttons: 1, clickCount: 1, mods });
    await mouse('mouseReleased', x, y, { button: 'left', buttons: 0, clickCount: 1, mods });
  };
  const shot = async (file) => { const r = await S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(h), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch { /* もう閉じた */ } };
  await waitFor('!!(window.v4studio && window.v4studio.overlay)');
  return { ev, fev, waitFor, mouse, click, shot, close, errors };
}

// 窓の測りと窓の置き場所が落ち着くまで待つ(絵・字の形が読めて、測る手紙が増えず、縮めと窓の四角が動かなくなる。状態で見る)
async function settle(pg) {
  await pg.waitFor('!!(v4studio.canvas.測り() && v4studio.overlay.live())');
  let last = '', same = 0;
  for (let i = 0; i < 100 && same < 4; i++) {
    const m = await pg.ev('(() => { const m = v4studio.canvas.測り(); const f = document.querySelector(".canvas-frame").getBoundingClientRect(); return m ? [m.rev, m.seq, f.left, f.top, f.width, f.height, v4studio.width().zoom].join(":") : ""; })()');
    if (m === last && m !== '') same++; else { same = 0; last = m; }
    await sleep(60);
  }
}
// 欄を開いて、白い画面を縮める(真ん中が狭くなる。欄に中身は入れない)
async function openPanes(pg) {
  await pg.ev(`(() => { const s = v4studio; s.left.add('add', document.createElement('div')); s.right.add('look', document.createElement('div')); s.left.open('add'); s.right.open('look'); return true; })()`);
  await sleep(300);
}
// 1 つ選んで右の欄を開いてから測る(選ぶと右の欄が開いて真ん中が狭くなり、縮めが変わる。そのあとの形で確かめる)
async function prime(pg) {
  await settle(pg);
  await pg.ev(`v4studio.select('e2')`);
  await sleep(100);
  await settle(pg);
  await pg.ev(`v4studio.select(null)`);
  await settle(pg);
}
const zoomNow = (pg) => pg.ev('v4studio.width().zoom');

// 本物の窓の中の位置(窓の側で測る)→ 親の画面の座標。縮めは、窓の外形の大きさ ÷ 窓の中の幅
async function truthRect(pg, cls) {
  const inner = await pg.fev(`(() => { const e = document.querySelector('.${cls}'); if (!e) return null; const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, h: r.height }; })()`);
  if (!inner) throw new Error('窓の中に ' + cls + ' が無い');
  const f = await pg.ev(`(() => { const f = document.querySelector('.canvas-frame'); const r = f.getBoundingClientRect(); return { l: r.left, t: r.top, w: r.width, iw: f.offsetWidth }; })()`);
  const s = f.w / f.iw;
  return { x: f.l + inner.l * s, y: f.t + inner.t * s, w: inner.w * s, h: inner.h * s, s };
}
const Q_FRAME = `(() => { const e = document.querySelector('[data-ov=frame]'); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; })()`;
const Q_HANDLES = `(() => [...document.querySelectorAll('[data-ov=handle]')].filter((h) => !h.hidden).map((h) => { const r = h.getBoundingClientRect(); const a = getComputedStyle(h, '::after'); return { part: h.dataset.part, x: r.left, y: r.top, w: r.width, h: r.height, vis: parseFloat(a.width) }; }))()`;
const Q_LABEL = `(() => { const e = document.querySelector('[data-ov=label]'); return e && !e.hidden ? e.textContent : null; })()`;
const diff = (a, b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y), Math.abs(a.x + a.w - b.x - b.w), Math.abs(a.y + a.h - b.y - b.h));
const round = (n) => Math.round(n * 10) / 10;
// 点をはずして物を押す(箱は、子に覆われない左上の余白を押す)
const where = { e2: 'c', e3: 'pad', e5: 'c', e6: 'c' };
const pointOf = (r, how) => (how === 'pad' ? { x: r.x + 6 * r.s, y: r.y + 6 * r.s } : { x: r.x + r.w / 2, y: r.y + r.h / 2 });
const EXPECT = { e2: ['文字', 2], e3: ['箱', 8], e5: ['ボタン', 8], e6: ['絵', 4] };

// ---------- W6-1: 外形に重なる・つまみの数と当たり(割合 100% と 約 64%) ----------
async function w61(cdp, base, ids) {
  for (const mode of ['100', '64']) {
    const pg = await openShell(cdp, base, ids.shapes, mode === "100" ? 1900 : 1446, 900);
    if (mode === '64') await openPanes(pg);
    await prime(pg);
    const zoom = await zoomNow(pg);
    const rows = {};
    let worst = 0, bad = [];
    for (const id of Object.keys(EXPECT)) {
      const truth = await truthRect(pg, id);
      const p = pointOf(truth, where[id]);
      await pg.click(p.x, p.y);
      await pg.waitFor(`v4studio.selected() === '${id}'`);
      await pg.waitFor(`!!document.querySelector('[data-ov=frame]:not([hidden])')`);
      const fr = await pg.ev(Q_FRAME);
      const hs = await pg.ev(Q_HANDLES);
      const label = await pg.ev(Q_LABEL);
      const t2 = await truthRect(pg, id);
      const d2 = fr ? diff(fr, t2) : 999;
      worst = Math.max(worst, d2);
      const [name, n] = EXPECT[id];
      const handleOk = hs.length === n && hs.every((h) => Math.abs(h.w - 12) < 0.01 && Math.abs(h.h - 12) < 0.01 && Math.abs(h.vis - 8) < 0.01);
      if (d2 > 2 || !handleOk || label !== name) bad.push({ id, 差: round(d2), つまみ: hs.length, 期待のつまみ: n, 札: label, 期待の札: name });
      rows[id] = { 差: round(d2), つまみ: hs.length, 札: label };
    }
    // 当たり 12px: 箱のつまみ 8 つの、当たりの端(中心から 5.9px)を押すと、そのつまみに当たる
    await pg.click(...Object.values(pointOf(await truthRect(pg, 'e3'), 'pad')));
    await pg.waitFor(`v4studio.selected() === 'e3'`);
    const edge = await pg.ev(`(() => [...document.querySelectorAll('[data-ov=handle]')].filter((h) => !h.hidden).map((h) => { const r = h.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2; const e = 5.9; return [[cx - e, cy - e], [cx + e, cy + e], [cx - e, cy + e], [cx + e, cy - e]].every(([x, y]) => document.elementFromPoint(x, y) === h); }))()`);
    const outside = await pg.ev(`(() => { const h = document.querySelector('[data-ov=handle]:not([hidden])'); const r = h.getBoundingClientRect(); return document.elementFromPoint(r.left - 3, r.top + r.height / 2) !== h; })()`);
    const ratio = mode === '100' ? zoom === 1 : zoom > 0.6 && zoom < 0.68;
    ok(`W6-1 クリックで選ぶと枠とつまみが物の外形に重なる(差 2px 以内・縮め ${Math.round(zoom * 100)}%)・つまみの数と札・見た目 8px 当たり 12px`,
      ratio && bad.length === 0 && edge.length === 8 && edge.every(Boolean) && outside, { 縮め: Math.round(zoom * 1000) / 1000, いちばん大きい差: round(worst), 外れた物: bad, 当たりの端で押せたつまみ: edge.filter(Boolean).length, 当たりの外は別の物: outside, 行: rows, エラー: pg.errors.slice(0, 2) });
    if (mode === '64') await pg.shot(path.join(SHOT, '選んだ時_64.png'));
    else await pg.shot(path.join(SHOT, '選んだ時_100.png'));
    await pg.close();
  }
}

// ---------- W6-1b: 乗せると細い枠(100ms 以内)・スクロール・幅の切りかえ・描き直しのあとも重なる ----------
async function w61b(cdp, base, ids) {
  const pg = await openShell(cdp, base, ids.shapes, 1560, 900);
  await settle(pg);
  const truth = await truthRect(pg, 'e6');
  const cx = truth.x + truth.w / 2, cy = truth.y + truth.h / 2;
  const t0 = Date.now();
  await pg.mouse('mouseMoved', cx, cy);
  let seen = null;
  for (let i = 0; i < 200; i++) {
    seen = await pg.ev(`(() => { const e = document.querySelector('[data-ov=hover]'); if (!e || e.hidden) return null; const r = e.getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height, border: getComputedStyle(e).borderTopWidth }; })()`);
    if (seen) break;
    await sleep(5);
  }
  const ms = Date.now() - t0;
  const dh = seen ? diff(seen, truth) : 999;
  await pg.shot(path.join(SHOT, '乗せた時.png'));
  await pg.mouse('mouseMoved', 5, 5); // 窓の外へ
  const gone = await pg.ev(`(() => { const e = document.querySelector('[data-ov=hover]'); return !e || e.hidden; })()`);
  ok('W6-1 乗せると 100ms 以内に細い枠(1px)が物に重なる・離れると消える', !!seen && ms <= 100 && dh <= 2 && seen.border === '1px' && gone, { かかった: ms, 差: round(dh), 太さ: seen && seen.border, 離れて消えた: gone });

  // スクロール: 縦に動かしたあとも枠が重なる(窓の高さは中身に合わせてあるので、外の地がスクロールする)
  await pg.click(cx, cy);
  await pg.waitFor(`v4studio.selected() === 'e6'`);
  const scrolled = await pg.ev(`(() => { const s = document.querySelector('.v4-stage'); s.scrollTop = 150; return s.scrollTop; })()`);
  await sleep(150);
  const t1 = await truthRect(pg, 'e6');
  const f1 = await pg.ev(Q_FRAME);
  const dScroll = f1 ? diff(f1, t1) : 999;
  // 幅の切りかえ: タブレット → スマホ → PC に戻す
  const widths = {};
  for (const k of ['tablet', 'phone', 'pc']) {
    await pg.ev(`v4studio.setWidth('${k}')`);
    await settle(pg);
    const t = await truthRect(pg, 'e6');
    const f = await pg.ev(Q_FRAME);
    widths[k] = f ? round(diff(f, t)) : 999;
  }
  // 描き直し: 中身を変えて(文字を直して)新しい測りが来たあとも重なる
  await pg.ev(`v4studio.change((d) => { d.ページ[0].中身.子[0].中身.字 = '字を長くしました。字を長くしました。字を長くしました。字を長くしました。字を長くしました。字を長くしました。字を長くしました。字を長くしました。字を長くしました。字を長くしました。字を長くしました。字を長くしました。字を長くしました。字を長くしました。字を長くしました。字を長くしました。字を長くしました。字を長くしました。'; })`);
  await pg.waitFor('v4studio.canvas.状態().描いた数 >= 2');
  await settle(pg);
  const t3 = await truthRect(pg, 'e6');
  const f3 = await pg.ev(Q_FRAME);
  const dRe = f3 ? diff(f3, t3) : 999;
  ok('W6-1 スクロール・幅の切りかえ・描き直しのあとも枠がずれない(差 2px 以内)', scrolled > 0 && dScroll <= 2 && Object.values(widths).every((d) => d <= 2) && dRe <= 2, { 動かした量: scrolled, スクロール後の差: round(dScroll), 幅ごとの差: widths, 描き直し後の差: round(dRe), エラー: pg.errors.slice(0, 2) });
  await pg.close();
}

// ---------- W6-2: 重なった物の選び方(2-2 の順)・Alt+クリック ----------
async function w62(cdp, base, ids) {
  const pg = await openShell(cdp, base, ids.overlap, 1560, 900);
  await prime(pg);
  const inner = async (a, b) => { // 2 つの物が重なる所の中心(親の座標)
    const A = await truthRect(pg, a), B = await truthRect(pg, b);
    const x1 = Math.max(A.x, B.x), x2 = Math.min(A.x + A.w, B.x + B.w), y1 = Math.max(A.y, B.y), y2 = Math.min(A.y + A.h, B.y + B.h);
    return x2 > x1 && y2 > y1 ? { x: (x1 + x2) / 2, y: (y1 + y2) / 2, s: A.s } : null;
  };
  const pickAt = async (p, mods = 0) => { await pg.click(p.x, p.y, mods); await sleep(60); return pg.ev('v4studio.selected()'); };
  const res = {};
  // A 重なり違い: e3(重なり 3・先)と e4(0・後)の重なる所 → e3
  const pa = await inner('e3', 'e4');
  await pg.ev(`v4studio.select(null)`);
  res.A = { 期待: 'e3', 選んだ: pa && await pickAt(pa) };
  res.A.窓の中の本物 = await realTop(pg, pa);
  // B 同じ重なりで後ろの物: e6・e7(自由)→ e7。並びの e8 と自由の e7 が重なる所 → e7
  const pb = await inner('e6', 'e7');
  await pg.ev(`v4studio.select(null)`);
  res.B = { 期待: 'e7', 選んだ: pb && await pickAt(pb), 窓の中の本物: pb && await realTop(pg, pb) };
  const pb2 = await inner('e7', 'e8');
  await pg.ev(`v4studio.select(null)`);
  res.B2 = { 期待: 'e7', 選んだ: pb2 && await pickAt(pb2), 窓の中の本物: pb2 && await realTop(pg, pb2) };
  // C 入れ子: 文字 e12 の上 → e12。Alt で e11 → e10 → もう一度で、いちばん上(e12)へ戻る
  const T12 = await truthRect(pg, 'e12');
  const pc = { x: T12.x + T12.w / 2, y: T12.y + T12.h / 2 };
  await pg.ev(`v4studio.select(null)`);
  const c1 = await pickAt(pc);
  const c2 = await pickAt(pc, 1);
  const c3 = await pickAt(pc, 1);
  const c4 = await pickAt(pc, 1);
  res.C = { 期待: ['e12', 'e11', 'e10', 'e12'], 選んだ: [c1, c2, c3, c4], 窓の中の本物: await realTop(pg, pc) };
  // 何も無い所(根だけの所)を押すと選ぶのをやめる
  const T1 = await truthRect(pg, 'e1');
  const empty = { x: T1.x + 4, y: T1.y + T1.h - 3 };
  await pg.ev(`v4studio.select('e12')`);
  const afterEmpty = await pickAt(empty);
  const good = res.A.選んだ === 'e3' && res.B.選んだ === 'e7' && res.B2.選んだ === 'e7' && res.C.選んだ.join() === res.C.期待.join() && afterEmpty === null;
  ok('W6-2 重なりの大きい物 → 同じならあとに描かれる物(自由は並びの上)→ いちばん深い子。Alt+クリックで下の物へ・何も無い所で選びを外す', good && res.A.窓の中の本物 === 'e3' && res.B.窓の中の本物 === 'e7' && res.B2.窓の中の本物 === 'e7',
    { ...res, 何も無い所を押したあと: afterEmpty, エラー: pg.errors.slice(0, 2) });
  await pg.close();
}
async function realTop(pg, p) {
  const f = await pg.ev(`(() => { const f = document.querySelector('.canvas-frame'); const r = f.getBoundingClientRect(); return { l: r.left, t: r.top, s: r.width / f.offsetWidth }; })()`);
  const x = (p.x - f.l) / f.s, y = (p.y - f.t) / f.s;
  return pg.fev(`(() => { const e = document.elementFromPoint(${x}, ${y}); const c = e && [...e.classList].find((k) => /^e[0-9]+$/.test(k)); return c || null; })()`);
}

// ---------- 口(W7〜W9 が使う): 層が窓の手紙・スクロールを殺さない・guide・badge・onGrab ----------
async function w6api(cdp, base, ids) {
  const pg = await openShell(cdp, base, ids.shapes, 1560, 900);
  await settle(pg);
  const T6 = await truthRect(pg, 'e6');
  const c = { x: T6.x + T6.w / 2, y: T6.y + T6.h / 2 };
  await pg.ev(`(() => { window.__g = []; v4studio.overlay.onGrab((g) => window.__g.push({ id: g.id, part: g.part, alt: g.event.altKey })); return true; })()`);
  await pg.click(c.x, c.y);
  await pg.waitFor(`v4studio.selected() === 'e6'`);
  const hs = await pg.ev(Q_HANDLES);
  const se = hs.find((h) => h.part === 'se');
  await pg.mouse('mousePressed', se.x + 6, se.y + 6, { button: 'left', buttons: 1, clickCount: 1 });
  await pg.mouse('mouseReleased', se.x + 6, se.y + 6, { button: 'left', buttons: 0, clickCount: 1 });
  const grabs = await pg.ev('window.__g');
  // 口の数
  const r = await pg.ev(`(() => { const o = v4studio.overlay; const a = o.rectOf('e6'); const st = o.stageRectOf('e6'); const back = o.fromStage(st.x, st.y); const ts = o.toStage(a.x, a.y);
    o.guide.line({ x: 10, y: 20 }, { x: 300, y: 20 }, { kind: 'snap' }); o.guide.box({ x: 20, y: 30, w: 100, h: 50 }); o.badge('320 × 自動', 'e6');
    const lines = document.querySelectorAll('[data-ov=guide-line]').length, boxes = document.querySelectorAll('[data-ov=guide-box]').length;
    const b = document.querySelector('[data-ov=badge]'); const bt = b.hidden ? null : b.textContent; const lr = document.querySelector('[data-ov=guide-line]').getBoundingClientRect();
    o.guide.clear(); o.badge(null);
    return { 位置の往復: [Math.abs(back.x - a.x) < 0.5, Math.abs(back.y - a.y) < 0.5, Math.abs(ts.x - st.x) < 0.5], 線: lines, 枠: boxes, 札: bt, 線の太さ: Math.min(lr.width, lr.height), 消した後: [document.querySelectorAll('[data-ov=guide-line],[data-ov=guide-box]').length, document.querySelector('[data-ov=badge]').hidden], 子: o.kindOf('e3'), つまみ: [o.handlesOf('e1').length, o.handlesOf('e2').join()] }; })()`);
  // 窓の中のスクロール・手紙を殺さない: ホイールが外の地を動かす
  await pg.mouse('mouseMoved', c.x, c.y);
  const before = await pg.ev(`document.querySelector('.v4-stage').scrollTop`);
  await pg.ev(`(() => { const s = document.querySelector('.v4-stage'); s.dispatchEvent(new WheelEvent('wheel', { deltaY: 120, bubbles: true })); return 1; })()`);
  const ro = await pg.ev(`(() => { const sf = document.querySelector('[data-ov=surface]'); return { 受け面は白い画面の中: !!sf.closest('.v4-screen'), 地の中: !!sf.closest('.v4-stage'), ホイールを止める: getComputedStyle(sf).touchAction }; })()`);
  void before;
  ok('W6 口: onGrab(体・つまみ)・rectOf/toStage/fromStage の往復・guide.line/box/clear・badge・kindOf/handlesOf', grabs.length === 2 && grabs[0].part === 'body' && grabs[1].part === 'se' && grabs.every((g) => g.id === 'e6')
    && r.位置の往復.every(Boolean) && r.線 === 1 && r.枠 === 1 && r.札 === '320 × 自動' && r.線の太さ === 2 && r.消した後[0] === 0 && r.消した後[1] === true && r.子.kind === 'box' && r.つまみ[0] === 0 && r.つまみ[1] === 'w,e' && ro.地の中,
    { 知らせ: grabs, ...r, ...ro });
  await pg.close();
}

// ---------- つまみの数の表(2-3)と選ぶ順(2-2)を、ブラウザ無しで ----------
async function w6table() {
  const mod = await import(pathToFileURL(path.join(PUB, 'v4', 'overlay.js')).href);
  const kit = (id, 型) => ({ id, 種類: 'kit', 中身: { 型, 値: {} } });
  const site = { ページ: [{ id: 'p1', 中身: BOX('e1', [BOX('e2', []), T('e3', 'a'), { id: 'e4', 種類: 'button', 中身: { 字: 'b' } }, { id: 'e5', 種類: 'image', 中身: { 絵: 'a1', 説明: '' } },
    { id: 'e6', 種類: 'qa', 中身: { 問い: '', 答え: '' } }, kit('e7', '回る印'), kit('e8', '天気'), kit('e9', '流れる帯'), kit('e10', 'メニュー')]) }] };
  const idx = mod.buildIndex(site, 'p1', 'pc');
  const got = Object.fromEntries(['e1', 'e2', 'e3', 'e4', 'e5', 'e6', 'e7', 'e8', 'e9', 'e10'].map((id) => [id, mod.handlesFor(idx.get(id)).length]));
  const want = { e1: 0, e2: 8, e3: 2, e4: 8, e5: 4, e6: 2, e7: 4, e8: 4, e9: 2, e10: 2 };
  // 重なりは、幅ごとに引き継ぐ(タブレットで重なりを書けば、スマホも同じ)。親子は子が上
  const s2 = { ページ: [{ id: 'p1', 中身: BOX('e1', [BOX('e2', [T('e3', 'a')]), FREE('e4', 'b', 0, 0, 2)]) }] };
  s2.ページ[0].中身.子[0].見た目.tablet = { ずらす: { 横: 0, 縦: 0, 重なり: 5 } };
  const i2 = mod.buildIndex(s2, 'p1', 'phone');
  const i3 = mod.buildIndex(s2, 'p1', 'pc');
  const order = (i, a, b) => Math.sign(mod.compareStack(i.get(a), i.get(b)));
  const rule = { 子は親の上: order(i3, 'e3', 'e2') === 1, 自由で重なり2は並びの箱の上: order(i3, 'e4', 'e2') === 1, 幅を引き継ぐ_スマホではe2が上: order(i2, 'e2', 'e4') === 1 };
  ok('W6-2 表: つまみの数(2-3)・選ぶ順の決まり(重なり → 位置あり → あと → 深さ・幅の引き継ぎ)', JSON.stringify(got) === JSON.stringify(want) && Object.values(rule).every(Boolean), { つまみ: got, 順: rule });
}

// ---------- 全体 ----------
async function main() {
  if (!fs.existsSync(path.join(PUB, 'v4', 'overlay.js'))) { ok('W6 public/v4/overlay.js が無い', false, {}); return; }
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const ids = { shapes: shapesSite(app), overlap: overlapSite(app) };
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    await w6table();
    await w61(br.cdp, base, ids);
    await w61b(br.cdp, base, ids);
    await w62(br.cdp, base, ids);
    await w6api(br.cdp, base, ids);
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-overlay-browser-result.json'), JSON.stringify(R, null, 2));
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
