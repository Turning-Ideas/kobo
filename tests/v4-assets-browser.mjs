// W17 が通す「絵の欄」の台本(設計書 第 4 版 7-3 の W17-1)。今の画面(tests/panels-browser.mjs の絵の所)と同じ 3 つの手: 取りこむ・使う・隠す。
// 動かし方: node tests/v4-assets-browser.mjs
// この PC の中(127.0.0.1)だけ・空き番号(0 番)・外へは通信しない。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 待ちは「状態」で待つ(決まった時間だけ待たない)。試しの絵は、台本の中で作る小さな PNG。
// 書き先: 出力/_tmp/v4assets-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-assets/(画面撮り)・出力/_tmp/v4-assets-browser-result.json
// 台本の自己確かめ: 環境変数 V4_TEST_PUBLIC で、見る public/ を 出力/_tmp/ の下の物に変えられる(わざと壊した写しで、台本が落ちるかを見るため)。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', 'v4assets-' + process.pid);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-assets');
const PUB_SRC = process.env.V4_TEST_PUBLIC && path.resolve(process.env.V4_TEST_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep) ? path.resolve(process.env.V4_TEST_PUBLIC) : path.join(ROOT, 'public');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {} };
const ok = (name, pass, detail) => { R.項目[name] = Object.assign({ pass: !!pass }, detail); console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 700)); };

// ---------- 試しの絵(台本の中で作る小さな PNG。にせの撮影情報つきも作る) ----------
function png(w, h, pixel, extra = []) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const [r, g, b] = pixel(x, y); const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; } }
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), ...extra.map(([t, d]) => chunk(t, Buffer.from(d))), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}
const colorPng = (i, extra) => png(160, 100, (x, y) => [(x * 255 / 160 + i * 40) % 256, (y * 255 / 100) % 256, (i * 70) % 256], extra);
const GPS = [['tEXt', 'GPSLatitude\0fake 35.0'], ['tEXt', 'DateTime\0fake']];
const b64 = (buf) => buf.toString('base64');

// ---------- 見本のサイト: 絵 2 枚(a1=絵の部品 e4 が使っている・a2=使っていない)・文字 e3 ----------
function makeSite(app) {
  const made = app.store.createSite('絵の欄の見本');
  const dir = app.store.siteDir(made.site.id);
  const site = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8'));
  site.絵 = [
    { id: 'a1', ファイル: 'a1.png', 種類: 'image/png', 横: 160, 縦: 100, バイト: 0, 元の名前: 'みせ.png', 隠す: false, 向き: 1 },
    { id: 'a2', ファイル: 'a2.png', 種類: 'image/png', 横: 160, 縦: 100, バイト: 0, 元の名前: 'ケーキ.png', 隠す: false, 向き: 1 },
  ];
  site.ページ[0].中身.子 = [
    { id: 'e3', 種類: 'text', 中身: { 字: 'こんにちは', 見出しの段: 'p' } },
    { id: 'e4', 種類: 'image', 中身: { 絵: 'a1', 説明: '' } },
  ];
  fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify(site));
  fs.mkdirSync(path.join(dir, '絵'), { recursive: true });
  fs.writeFileSync(path.join(dir, '絵', 'a1.png'), colorPng(0));
  fs.writeFileSync(path.join(dir, '絵', 'a2.png'), colorPng(3));
  return { id: made.site.id, dir };
}

// ---------- ページ ----------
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
  return { ev, waitFor, shot, close, errors };
}
const J = (x) => JSON.stringify(x);
async function openShell(cdp, base, id) {
  const pg = await openPage(cdp, base + '/v4/?site=' + id, 1280, 900);
  await pg.waitFor('!!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas["測り"]())', 12000);
  await pg.waitFor('!!document.querySelector("[data-rail=assets]")', 6000);
  await pg.ev('document.querySelector("[data-rail=assets]").click()');
  await pg.waitFor('!!document.querySelector("[data-v4-assets] .v4-as-item")', 6000);
  await sleep(300); // 欄が開いて窓が縮む動きが止まる
  return pg;
}

// 画面の中を読む小さな関数
const items = (pg) => pg.ev(`JSON.stringify([...document.querySelectorAll('.v4-as-item')].map((li) => ({
  id: li.dataset.asset, hidden: li.dataset.hidden, name: li.querySelector('.v4-as-name').textContent,
  src: li.querySelector('img').getAttribute('src'), loaded: li.querySelector('img').naturalWidth > 0, badge: !!li.querySelector('.v4-as-badge'),
  hide: (() => { const b = li.querySelector('.v4-as-hide'); return { act: b.dataset.act, dis: b.disabled, text: b.textContent }; })() })))`).then(JSON.parse);
const lines = (pg, cls) => pg.ev(`JSON.stringify([...document.querySelectorAll('.${cls} .v4-as-line')].map((p) => p.textContent))`).then(JSON.parse);
const elOf = (pg, eid) => pg.ev(`(() => { let f = null; const w = (x) => { if (x.id === ${J(eid)}) f = x; (x['子'] || []).forEach(w); }; window.v4studio.site.read()['ページ'].forEach((p) => w(p['中身'])); return JSON.stringify(f); })()`).then(JSON.parse);
const idle = (pg) => pg.waitFor(`!document.querySelector('.v4-as-add').disabled`, 30000);
// 選んで取りこむ形(change)・引いて落とす形(drop)にする
async function giveFiles(pg, files, how) {
  await pg.ev(`(() => {
    const dt = new DataTransfer();
    for (const f of ${J(files)}) { const bin = f.bytes ? Uint8Array.from(atob(f.bytes), (c) => c.charCodeAt(0)) : new Uint8Array(f.size || 0); dt.items.add(new File([bin], f.name, { type: f.type || 'application/octet-stream' })); }
    if (${J(how)} === 'drop') document.querySelector('.v4-as').dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
    else { const i = document.querySelector('.v4-as-file'); i.files = dt.files; i.dispatchEvent(new Event('change', { bubbles: true })); }
  })()`);
  await sleep(50);
  await idle(pg);
}
const serverAssets = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8')).絵;

// ---------- W17-1 ----------
async function w17(pg, dir, id) {
  // 取りこむ(選ぶ): 1 枚増え、小さい絵が /site-img/ から出る・名前は字のまま・履歴に積まない・サーバーの一覧と同じ
  const i0 = await items(pg);
  await giveFiles(pg, [{ name: 'みせ<b>x.png', bytes: b64(colorPng(1, GPS)), type: 'image/png' }], 'change');
  await pg.waitFor(`document.querySelectorAll('.v4-as-item').length === ${i0.length + 1}`, 6000);
  // 小さい絵が読み込まれる印を待つ(Windows で全部の台本を続けて動かすと、数が増えた直後はまだ読み込み中の事がある。ミスの記録 T2・T-win2)
  await pg.waitFor(`[...document.querySelectorAll('.v4-as-item img')].every((im) => im.naturalWidth > 0)`, 6000).catch(() => {});
  const i1 = await items(pg);
  const added = i1.find((x) => !i0.some((y) => y.id === x.id));
  const nameIsText = await pg.ev(`!document.querySelector('.v4-as-item[data-asset="${added ? added.id : 'zz'}"] .v4-as-name b')`);
  const st = await pg.ev(`JSON.stringify({ undo: window.v4studio.canUndo(), save: window.v4studio.saveState(), n: window.v4studio.site.read()['絵'].length })`).then(JSON.parse);
  const notes = await lines(pg, 'v4-as-notes');
  const srv1 = serverAssets(dir);
  const a = i0.length === 2 && i1.length === 3 && !!added && added.src.startsWith('/site-img/' + id + '/') && added.loaded && nameIsText && i1.every((x) => x.loaded) &&
    st.undo === false && st.save !== 'dirty' && st.n === 3 && srv1.length === 3 && notes.some((t) => /^撮影情報を外しました\([0-9]+ か所\)$/.test(t));
  ok('W17-1a 取りこむ(選ぶ): 1 枚増え・小さい絵が出て・名前は字のまま・履歴に積まず・撮影情報を外した知らせが出る', a, { 前: i0.length, 後: i1.length, 新: added, 名前は字: nameIsText, 状態: st, 知らせ: notes, サーバー: srv1.length });

  // 取りこむ(引いて落とす)と、断られる 3 つ(11MB・にせの絵・名前の無い字のファイル)
  await giveFiles(pg, [{ name: '落とした.png', bytes: b64(colorPng(2)), type: 'image/png' }], 'drop');
  await pg.waitFor(`document.querySelectorAll('.v4-as-item').length === 4`, 6000);
  const i2 = await items(pg);
  await giveFiles(pg, [{ name: 'おおきい.png', size: 11 * 1024 * 1024, type: 'image/png' }], 'change');
  const bigMsg = await lines(pg, 'v4-as-errors');
  await giveFiles(pg, [{ name: 'にせ.png', bytes: b64(Buffer.from('<html><body>fake</body></html>')), type: 'image/png' }], 'change');
  const fakeMsg = await lines(pg, 'v4-as-errors');
  const i3 = await items(pg);
  ok('W17-1b 引いて落としても取りこめる・大きすぎる絵とにせの絵は、やさしい文で断られ何も増えない', i2.length === 4 && /10MB/.test(bigMsg.join()) && fakeMsg.length === 1 && fakeMsg[0].length > 8 && i3.length === 4 && serverAssets(dir).length === 4, { 落とした後: i2.length, 大きい: bigMsg, にせ: fakeMsg, 断られた後: i3.length });

  // 使う: 文字を選ぶと入らない・絵の部品を選ぶと入り、戻す・やり直すが効く
  await pg.ev(`window.v4studio.select('e3')`);
  await pg.ev(`document.querySelector('[data-key="a2:use"]').click()`);
  await sleep(150);
  const e4a = await elOf(pg, 'e4');
  await pg.ev(`window.v4studio.select('e4')`);
  await pg.ev(`document.querySelector('[data-key="a2:use"]').click()`);
  await pg.waitFor(`window.v4studio.canUndo()`, 4000);
  const e4b = await elOf(pg, 'e4');
  const dis = await pg.ev(`document.querySelector('[data-key="a2:use"]').getAttribute('aria-disabled')`);
  await pg.ev(`window.v4studio.undo()`);
  const e4c = await elOf(pg, 'e4');
  await pg.ev(`window.v4studio.redo()`);
  const e4d = await elOf(pg, 'e4');
  await pg.ev(`window.v4studio.undo()`);
  const badge = (await items(pg)).find((x) => x.id === 'a1');
  ok('W17-1c 使う: 文字を選んでいる時は入らず・絵の部品を選ぶと入り・戻す/やり直すが効く・使っている絵に印が付く',
    e4a['中身']['絵'] === 'a1' && e4b['中身']['絵'] === 'a2' && dis === 'false' && e4c['中身']['絵'] === 'a1' && e4d['中身']['絵'] === 'a2' && badge.badge === true,
    { 文字の時: e4a['中身']['絵'], 入れた: e4b['中身']['絵'], 戻す: e4c['中身']['絵'], やり直す: e4d['中身']['絵'], 使用中の印: badge.badge });

  // 隠す: 使っている絵は隠せない・使っていない絵は隠れて(ファイルは消えない)・隠した絵を見て・出し直せる
  const before = await items(pg);
  const used = before.find((x) => x.id === 'a1');
  const free = before.find((x) => x.id !== 'a1' && x.hide.act === 'hide' && !x.hide.dis);
  await pg.ev(`document.querySelector('[data-key="${free.id}:hide"]').click()`);
  await pg.waitFor(`!document.querySelector('.v4-as-item[data-asset="${free.id}"]')`, 5000);
  const afterHide = await items(pg);
  const toggleText = await pg.ev(`document.querySelector('.v4-as-toggle').textContent`);
  const toggleShown = await pg.ev(`!document.querySelector('.v4-as-toggle').hidden`);
  await pg.ev(`document.querySelector('.v4-as-toggle').click()`);
  await pg.waitFor(`!!document.querySelector('.v4-as-item[data-asset="${free.id}"]')`, 3000);
  const withHidden = await items(pg);
  const hiddenRow = withHidden.find((x) => x.id === free.id);
  await pg.ev(`window.v4studio.select(null)`);
  await pg.shot(path.join(SHOT, 'assets-hidden-shown.png'));
  const rec = serverAssets(dir).find((x) => x.id === free.id);
  const fileStill = fs.existsSync(path.join(dir, '絵', rec.ファイル));
  await pg.ev(`document.querySelector('[data-key="${free.id}:unhide"]').click()`);
  await pg.waitFor(`document.querySelector('.v4-as-item[data-asset="${free.id}"]') && document.querySelector('.v4-as-item[data-asset="${free.id}"]').dataset.hidden === '0'`, 5000);
  const afterUnhide = await items(pg);
  const toggleGone = await pg.ev(`document.querySelector('.v4-as-toggle').hidden`);
  ok('W17-1d 隠す: 使っている絵は隠せず・使っていない絵は一覧から消えるがファイルは残り・隠した絵を見て・出し直せる',
    used.hide.dis === true && afterHide.length === before.length - 1 && /\s1$/.test(toggleText) && toggleShown && rec.隠す === true && fileStill &&
    withHidden.length === before.length && hiddenRow.hidden === '1' && hiddenRow.hide.act === 'unhide' &&
    afterUnhide.find((x) => x.id === free.id).hidden === '0' && toggleGone === true && serverAssets(dir).every((x) => x.隠す === false),
    { 使っている絵の隠すは押せない: used.hide.dis, 隠す前: before.length, 隠した後: afterHide.length, 見る: toggleText, 見る時: withHidden.length, ファイル残る: fileStill, 出し直した後: afterUnhide.length });

  // 見た目(字 14px 以上・押す所 44px 以上・欄からはみ出さない・style 属性なし)
  const look = await pg.ev(`(() => {
    const root = document.querySelector('.v4-as'); const pane = root.closest('[data-v4="left"]') || root.parentElement; const pr = pane.getBoundingClientRect();
    const small = [], tiny = []; let styled = 0, out = 0;
    for (const e of root.querySelectorAll('*')) {
      if (e.hasAttribute('style')) styled++;
      const r = e.getBoundingClientRect(); if (r.width < 1) continue;
      if (r.right > pr.right + 1) out++;
      if ([...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()) && parseFloat(getComputedStyle(e).fontSize) < 14) small.push(e.className);
      if (e.matches('button') && (r.height < 43.5 || r.width < 43.5) && getComputedStyle(e).display !== 'none') tiny.push(e.className);
    }
    return JSON.stringify({ 小さい字: small.length, 小さい押す所: tiny, はみ出す: out, style属性: styled, 押す所の数: root.querySelectorAll('button').length });
  })()`).then(JSON.parse);
  ok('W17-1e 見た目(字 14px 以上・押す所 44px 以上・欄からはみ出さない・style 属性なし)', look.小さい字 === 0 && look.小さい押す所.length === 0 && look.はみ出す === 0 && look.style属性 === 0 && look.押す所の数 >= 5, look);
  await pg.shot(path.join(SHOT, 'assets-1280.png'));
}

async function main() {
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB_SRC, pub, { recursive: true });
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const { id, dir } = makeSite(app);
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    const pg = await openShell(br.cdp, base, id);
    await w17(pg, dir, id);
    // ほかの担当の部品(まだ作りかけの CSS など)の記録は数えない。この欄の記録と、例外だけを見る
    const mine = pg.errors.filter((e) => e.startsWith('例外') || /assets-panel|v4-as/.test(e));
    ok('W17-1 この欄の例外・エラーの記録 0', mine.length === 0, { エラー: mine.slice(0, 4), ほかの部品の記録の数: pg.errors.length - mine.length });
    await pg.close();
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-assets-browser-result.json'), JSON.stringify(R, null, 2));
  const opt = { workDir: ROOT, maxEntries: 5000 };
  for (let i = 0; i < 4; i++) {
    try { safeCleanTmp(TMP, opt); break; } catch (e) { if (i === 3) console.log('掃除できませんでした(あとで片づけてください): ' + TMP); else await sleep(2500); }
  }
  const items2 = Object.values(R.項目);
  const bad = items2.filter((x) => !x.pass).length;
  console.log('\n通った ' + (items2.length - bad) + ' / 全部 ' + items2.length);
  process.exit(code || (bad ? 1 : 0));
}
main().then(() => finish(0), (e) => { console.log('× 台本が止まった ' + String((e && e.message) || e).slice(0, 300)); finish(1); });
