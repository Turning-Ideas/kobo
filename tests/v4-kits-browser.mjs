// W19 が通す「テンプレートの欄と、右の欄の動き」の台本(設計書 第 4 版 7-3 の W19-1)。24 個ぜんぶを回す。
// 動かし方: node tests/v4-kits-browser.mjs
// この PC の中(127.0.0.1)だけ・空き番号(0 番)・外へは通信しない。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 待ちは「状態」で待つ(決まった時間だけ待たない)。
// 書き先: 出力/_tmp/v4kits-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-kits/(画面撮り)・出力/_tmp/v4-kits-browser-result.json
// 台本の自己確かめ(外すと落ちる): 環境変数 V4_KITS_BREAK=fix|place|count で、見る public/ の写しをわざと壊す。
//   fix   = 背景の絵・紙吹雪の「決まった値を書く」所を抜く(当てても入らない)
//   place = 部品を置く時に、決まった形(kit)に直す所を抜く
//   count = 右の欄の項目の出し方を 1 つ減らす
//   ほか V4_TEST_PUBLIC で、見る public/ を 出力/_tmp/ の下の物に変えられる。
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { KIT_ROWS } from '../public/shared/kits.mjs';
import { KIT_IDS, NAMES, NOTICES } from '../public/v4/words.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', 'v4kits-' + process.pid);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-kits');
const PUB_SRC = process.env.V4_TEST_PUBLIC && path.resolve(process.env.V4_TEST_PUBLIC).startsWith(path.join(ROOT, '出力', '_tmp') + path.sep) ? path.resolve(process.env.V4_TEST_PUBLIC) : path.join(ROOT, 'public');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {}, 窓の中の動き: {}, 窓の中の見え方: {} };
const ok = (name, pass, detail) => { R.項目[name] = Object.assign({ pass: !!pass }, detail); console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 600)); };
const J = (x) => JSON.stringify(x);

// ---------- 試しの絵 ----------
function png(w, h, pixel) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) { raw[y * (w * 3 + 1)] = 0; for (let x = 0; x < w; x++) { const [r, g, b] = pixel(x, y); const o = y * (w * 3 + 1) + 1 + x * 3; raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; } }
  const chunk = (t, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 1 })), chunk('IEND', Buffer.alloc(0))]);
}

// ---------- 見本のサイト ----------
// ページの箱 e1 ─ e5(箱。子 e51)・e8(箱。子 2 つ)・e2(文字)・e3(文字)・e4(絵)・e6(ボタン)・e7(問い)
function makeSite(app) {
  const made = app.store.createSite('テンプレートの試験');
  const dir = app.store.siteDir(made.site.id);
  const site = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8'));
  site.絵 = [{ id: 'a1', ファイル: 'a1.png', 種類: 'image/png', 横: 160, 縦: 100, バイト: 0, 元の名前: 'みせ.png', 隠す: false, 向き: 1 }];
  site.ページ[0].中身.子 = [
    { id: 'e5', 種類: 'box', 中身: {}, 見た目: { pc: { 内余白: [16, 16, 16, 16], 高さ: 120 } }, 子: [{ id: 'e51', 種類: 'text', 中身: { 字: '箱の中の字', 見出しの段: 'p' } }] },
    { id: 'e8', 種類: 'box', 中身: {}, 見た目: { pc: { 内余白: [16, 16, 16, 16] } }, 子: [{ id: 'e81', 種類: 'text', 中身: { 字: '表の面', 見出しの段: 'p' } }, { id: 'e82', 種類: 'text', 中身: { 字: '裏の面', 見出しの段: 'p' } }] },
    { id: 'e2', 種類: 'text', 中身: { 字: '1000', 見出しの段: 'h2' } },
    { id: 'e3', 種類: 'text', 中身: { 字: 'ようこそ、テンプレートの試験へ', 見出しの段: 'p' } },
    { id: 'e4', 種類: 'image', 中身: { 絵: 'a1', 説明: '' }, 見た目: { pc: { 幅: 160 } } },
    { id: 'e6', 種類: 'button', 中身: { 字: 'ボタン' } },
    { id: 'e7', 種類: 'qa', 中身: { 問い: 'ひとつ目の問い', 答え: 'ひとつ目の答え' } },
  ];
  fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify(site));
  fs.mkdirSync(path.join(dir, '絵'), { recursive: true });
  fs.writeFileSync(path.join(dir, '絵', 'a1.png'), png(160, 100, (x, y) => [(x * 255 / 160) % 256, (y * 255 / 100) % 256, 120]));
  return { id: made.site.id, dir };
}

// ---------- ブラウザの 1 画面(窓の中へ入る口つき) ----------
async function openPage(cdp, url, w, h) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const errors = [], contexts = [], kids = [];
  const hnd = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Runtime.exceptionThrown') errors.push('例外 ' + ((p.exceptionDetails.exception || {}).description || p.exceptionDetails.text || '').slice(0, 160));
    else if (m.method === 'Log.entryAdded' && p.entry.level === 'error' && !(p.entry.text || '').startsWith('Failed to load resource')) errors.push('ログ ' + (p.entry.text || '').slice(0, 160));
    else if (m.method === 'Target.attachedToTarget') kids.push({ sessionId: p.sessionId, type: p.targetInfo.type });
    else if (m.method === 'Runtime.executionContextCreated') contexts.push({ id: p.context.id, frameId: p.context.auxData && p.context.auxData.frameId });
  };
  cdp.handlers.push(hnd);
  await S('Target.setAutoAttach', { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
  for (const d of ['Page', 'Runtime', 'Log']) await S(d + '.enable');
  await S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  await S('Page.navigate', { url });
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error('評価の失敗 ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text || '').slice(0, 200));
    return r.result.value;
  };
  const fev = async (expr) => { // 窓(iframe)の中で評価する
    const k = [...kids].reverse().find((x) => x.type === 'iframe');
    if (!k) throw new Error('窓の中に入れません');
    const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true }, k.sessionId);
    if (r.exceptionDetails) throw new Error('窓の評価の失敗 ' + ((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text || '').slice(0, 200));
    return r.result.value;
  };
  const waitFor = async (expr, ms = 8000, inFrame = false) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try { if (inFrame ? await fev(expr) : await ev(expr)) return true; } catch (e) { /* まだ */ }
      await sleep(40);
    }
    return false;
  };
  const shot = async (file) => { const r = await S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(hnd), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch (e) { /* 閉じた */ } };
  return { S, ev, fev, waitFor, shot, close, errors };
}

// ---------- 画面の中を読む・動かす小さな関数 ----------
const S_ = (eid) => `window.v4studio.select(${J(eid)})`;
const siteEl = (pg, eid) => pg.ev(`(() => { let f = null; const w = (x) => { if (x.id === ${J(eid)}) f = x; (x['子'] || []).forEach(w); }; window.v4studio.site.read()['ページ'].forEach((p) => w(p['中身'])); return JSON.stringify(f); })()`).then((t) => JSON.parse(t));
const rootKids = (pg) => pg.ev(`JSON.stringify(window.v4studio.site.read()['ページ'][0]['中身']['子'].map((k) => k.id))`).then(JSON.parse);
const toast = (pg) => pg.ev(`(() => { const t = document.getElementById('v4-toast'); return t && !t.hidden ? t.textContent : ''; })()`);
// F3: マウスのクリックは置くモード(部品)。的を当てて Enter は今までの足し方(選んだ物の後ろ・無ければ終わり)。動きのカードはどちらも同じ
async function clickCard(pg, id) {
  await pg.ev(`document.querySelector('.kp-card[data-kit=${id}]').focus()`);
  const k = { key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r' };
  await pg.S('Input.dispatchKeyEvent', { type: 'keyDown', ...k });
  await pg.S('Input.dispatchKeyEvent', { type: 'keyUp', ...k });
}
const sec = (id) => `.mp-sec[data-kit=${id}]`;
async function frameAnim(pg) { return pg.fev(`document.getAnimations().filter(function (a) { return a.playState === 'running' || a.playState === 'pending'; }).length`); }

// ページから名簿・欄の決まりを使う(部品と同じ物を読む)
const LOAD = `(async () => { window.__M = await import('/v4/motion-panel.js'); return true; })()`;

// 1 つの項目を、欄で直す(DOM を触る)。戻り: 入れた値(欄の値の読み)
async function editField(pg, kitId, f) {
  const spec = f.spec;
  const base = `document.querySelector('${sec(kitId)} .mp-field[data-field=${J(f.name).replace(/"/g, "\\\"")}]')`;
  const wait = (expr) => pg.waitFor(expr, 3000);
  if (spec.型 === '選ぶ') {
    const v = spec.選べる物[spec.選べる物.length - 1];
    await pg.ev(`(() => { const s = ${base}.querySelector('select'); s.value = ${J(String(v))}; s.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    return v;
  }
  if (spec.型 === '整数') {
    const v = spec.範囲[1];
    await pg.ev(`(() => { const i = ${base}.querySelector('input'); i.focus(); i.value = ${J(String(v))}; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    return v;
  }
  if (spec.型 === '色') {
    await pg.ev(`(() => { const i = ${base}.querySelector('input.mp-hex'); i.focus(); i.value = '#a1b2c3'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
    return '#a1b2c3';
  }
  await pg.ev(`(() => { const i = ${base}.querySelector('input'); i.focus(); i.value = 'あい'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await wait('true');
  return 'あい';
}

// ---------- 準備 ----------
async function openShell(cdp, base, id) {
  const pg = await openPage(cdp, base + '/v4/?site=' + id, 1280, 900);
  await pg.waitFor('!!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas["測り"]())', 12000);
  await pg.waitFor('!!document.querySelector("[data-rail=templates]")', 6000);
  await pg.ev(LOAD);
  await pg.ev('document.querySelector("[data-rail=templates]").click()');
  await pg.waitFor('!!document.querySelector(".kp-card")', 6000);
  await sleep(300);
  return pg;
}

// ---------- W19-1 ----------
async function w19(pg) {
  const M_FIELDS = (id, eid) => pg.ev(`JSON.stringify(window.__M.fieldsFor(window.__find(${J(eid)}), ${J(id)}).map((f) => ({ name: f.name, spec: f.spec })))`).then(JSON.parse);
  const TARGET = { box: 'e5', text: 'e3', image: 'e4', button: 'e6', qa: 'e7' };
  const rowOf = (id) => KIT_ROWS.find((r) => r.id === id);

  // ① カード 24 枚・名前・大きさ
  const cards = await pg.ev(`JSON.stringify([...document.querySelectorAll('.kp-card')].map((c) => { const r = c.getBoundingClientRect(); return { id: c.dataset.kit, sect: c.dataset.sect, name: c.querySelector('.kp-name').textContent, w: Math.round(r.width), h: Math.round(r.height), fs: parseFloat(getComputedStyle(c.querySelector('.kp-name')).fontSize), svg: !!c.querySelector('svg') }; }))`).then(JSON.parse);
  const titles = await pg.ev(`JSON.stringify([...document.querySelectorAll('.kp-title')].map((t) => t.textContent))`).then(JSON.parse);
  const small = cards.filter((c) => c.w < 44 || c.h < 44 || c.fs < 14);
  // 枚数は決め打ちしない(部品が足されるたびに古くなったため)。名簿(KIT_IDS)と、画面の組の名簿(MOTION_IDS・PART_IDS)と同じ事を見る
  const idsN = await pg.ev(`JSON.stringify({ m: window.__M.MOTION_IDS.length, p: window.__M.PART_IDS.length })`).then(JSON.parse);
  ok('W19-1a 左の欄のカードは名簿と同じ数(動き・部品の組ごとにも同じ)・名前は words のとおり・組の名前が 2 つ・押す所 44px 以上・字 14px 以上', cards.length === KIT_IDS.length && idsN.m + idsN.p === KIT_IDS.length && idsN.m >= 17 && idsN.p >= 8 && KIT_IDS.every((id, i) => cards.some((c) => c.id === id && c.name === NAMES[id])) && cards.filter((c) => c.sect === 'motion').length === idsN.m && cards.filter((c) => c.sect === 'part').length === idsN.p && titles.length === 2 && titles[0] === NAMES.motion && titles[1] === NAMES.part && small.length === 0 && cards.every((c) => c.svg),
    { 枚数: cards.length, 名簿: KIT_IDS.length, 組の名簿: idsN, 組: titles, 小さい: small.slice(0, 3) });
  await pg.shot(path.join(SHOT, 'shot1-templates-pane-1280.png'));

  // ② 動きのカード 17 枚 ―― 選ぶ → 当てる → 右の欄の項目 → 戻す 1 回 → 項目を直す → ▶ → 外す
  const motionIds = KIT_IDS.filter((id) => cards.find((c) => c.id === id).sect === 'motion');
  const keyOf = async (id) => (await pg.ev(`JSON.stringify(window.__M.keysOf(${J(id)}))`).then(JSON.parse));
  for (const id of motionIds) {
    const kind = await pg.ev(`window.__M.kindOf(${J(id)})`);
    const eid = TARGET[kind || 'box'];
    const orig = await siteEl(pg, eid);
    await pg.ev(S_(eid));
    await pg.waitFor(`window.v4studio.selected() === ${J(eid)}`, 2000);
    await clickCard(pg, id);
    const on = await pg.waitFor(`window.__M.isOn(window.__find(${J(eid)}), ${J(id)})`, 3000);
    const paneOpen = await pg.ev(`(() => { const s = document.querySelector('.v4-surface[data-surface=motion]'); const r = document.querySelector('.v4-right'); return !!s && !s.hidden && !r.hidden && !!document.querySelector('${sec(id)}'); })()`);
    const fields = await M_FIELDS(id, eid);
    const domFields = await pg.ev(`document.querySelectorAll('${sec(id)} .mp-field').length`);
    const expect = rowOf(id).項目.length + (id === 'kitScroll' ? 1 : 0);
    const nameOk = await pg.ev(`JSON.stringify([...document.querySelectorAll('${sec(id)} .mp-label')].map((l) => l.textContent))`).then(JSON.parse);
    const itemNames = fields.map((f) => f.name);
    // 名簿の言葉がそのまま見えている(項目の名前・選べる物)
    const optionsOk = await pg.ev(`(() => { const out = []; for (const s of document.querySelectorAll('${sec(id)} select')) out.push([...s.options].map((o) => o.textContent)); return JSON.stringify(out); })()`).then(JSON.parse);
    const specOpts = fields.filter((f) => f.spec.型 === '選ぶ').map((f) => f.spec.選べる物.map(String));
    // 戻す 1 回で元
    await pg.ev(`window.v4studio.undo()`);
    const undone = await pg.ev(`JSON.stringify(window.__find(${J(eid)}))`).then(JSON.parse);
    const goUndo = J(undone) === J(orig);
    await pg.ev(`window.v4studio.redo()`);
    await pg.ev(S_(eid));
    await pg.waitFor(`!!document.querySelector('${sec(id)}')`, 3000);
    ok(`W19-1b 動き ${id}: 選んだ物に当たり(1 回の変更)・右の欄の「動き」が開いて項目が名簿の数だけ出る・名前と選べる物が名簿のとおり・戻す 1 回で元`,
      on && paneOpen && domFields === expect && J(nameOk) === J(itemNames) && J(optionsOk) === J(specOpts) && goUndo,
      { 当て先: eid, 項目の数: domFields, 名簿の数: expect, 名前: nameOk, 選べる物の数: optionsOk.map((o) => o.length), 戻す1回で元: goUndo, 欄が開いた: paneOpen });

    // 項目を 1 つずつ欄で直す
    let editedAll = true; const bad = [];
    for (const f of fields) {
      const v = await editField(pg, id, f);
      if (id === 'kitHoverCard' && f.name === '種類') continue;
      const now = await pg.ev(`(() => { const e = window.__find(${J(eid)}); const f = window.__M.fieldsFor(e, ${J(id)}).find((x) => x.name === ${J(f.name)}); return JSON.stringify(window.__M.valueOf(e, ${J(id)}, f)); })()`).then(JSON.parse);
      if (J(now) !== J(v)) { editedAll = false; bad.push([f.name, v, now]); }
      await pg.waitFor(`!!document.querySelector('${sec(id)}')`, 2000);
    }
    const valid = await pg.ev(`(async () => { const m = await import('/shared/model.mjs'); return m.checkSite(window.v4studio.site.read()).ok; })()`);
    ok(`W19-1c 動き ${id}: 右の欄の項目を 1 つずつ直すと、サイトの値が変わる(サイトの形の確かめを通る)`, editedAll && valid, { 項目: itemNames, ずれ: bad.slice(0, 3), 確かめ: valid });

    // 外す(今の画面の「出てくる」「スクロール」と同じに、消すと待ちと時間も消える)
    await pg.ev(`document.querySelector('${sec(id)} .mp-remove').click()`);
    const gone = await pg.waitFor(`!window.__M.isOn(window.__find(${J(eid)}), ${J(id)}) && !document.querySelector('${sec(id)}')`, 3000);
    const after = await siteEl(pg, eid);
    const keys = await keyOf(id);
    const left = keys.filter((k) => (after.動き && k in after.動き) || (after.見た目 && after.見た目.pc && k in after.見た目.pc));
    ok(`W19-1d 動き ${id}: 「消す」で外れて、この動きの値が残らない(元の形に戻る)`, gone && left.length === 0 && J(after) === J(orig), { 残った名前: left });
  }

  // ③ ▶ 試しに動かす: 当てた物ごとに、その間だけ窓の中の animation を数える(窓の側の描き方が止めている物は、数が 0 のまま報告する)
  for (const id of motionIds) {
    const kind = await pg.ev(`window.__M.kindOf(${J(id)})`);
    const eid = TARGET[kind || 'box'];
    await pg.ev(S_(eid));
    await clickCard(pg, id);
    await pg.waitFor(`!!document.querySelector('${sec(id)}')`, 3000);
    await pg.waitFor(`window.v4studio.canvas['状態']().準備できた === true`, 3000).catch(() => {});
    await sleep(500); // 窓が入れ直しを終えて、動く CSS が静まる
    const still = await frameAnim(pg);
    await pg.ev(`(() => { const s = window.v4studio; if (!s.__wrapped) { const o = s.tryMotion; s.tryMotion = (x) => { const r = o(x); window.__lastTry = [x, 'studio', r]; return r; }; const c = s.canvas; const o2 = c['試す']; c['試す'] = (x) => { const r = o2(x); window.__lastTry = [x, 'canvas', r]; return r; }; s.__wrapped = true; } window.__lastTry = null; return true; })()`);
    await pg.ev(`document.querySelector('.mp-try').click()`);
    const sent = await pg.ev(`JSON.stringify(window.__lastTry)`);
    let peak = 0, moved = false;
    const t0 = Date.now();
    while (Date.now() - t0 < 1800) {
      const n = await frameAnim(pg); if (n > peak) peak = n;
      if (!moved) moved = await pg.fev(`(function () { var e = document.querySelector('.${eid}'); return !!e && (e.style.transform !== '' || e.style.opacity !== ''); })()`);
      if ((peak >= 1 || moved) && Date.now() - t0 > 400) break;
      await sleep(40);
    }
    // 終わったら、動いている animation が 0 に戻る(その間だけ動く)
    const settled = await pg.waitFor(`document.getAnimations().length === 0`, 4000, true);
    R.窓の中の動き[id] = { 試す前: still, 試す間の最大: peak, 印が動いた: moved, 終わると止まる: settled, 送れた: sent };
    // 後始末: 外す(次の物に影響させない)
    await pg.ev(`document.querySelector('${sec(id)} .mp-remove').click()`);
    await pg.waitFor(`!document.querySelector('${sec(id)}')`, 3000);
    void sent;
  }
  const tried = Object.entries(R.窓の中の動き);
  const during = tried.filter(([, v]) => v.試す間の最大 >= 1 || v.印が動いた).map(([k]) => k);
  const stillOnes = tried.filter(([, v]) => v.試す前 >= 1).map(([k]) => k);
  const rv = R.窓の中の動き.kitReveal || {};
  const sc = R.窓の中の動き.kitScroll || {};
  ok('W19-1e ▶(試しに動かす): 「出てくる」は押している間だけ窓の中の animation が 1 以上・終わると 0・「スクロール」は窓の中の物が動く(窓の側が JS で動かす)。ほかの物は窓では止まって見える(数を報告)',
    rv.試す前 === 0 && rv.試す間の最大 >= 1 && rv.終わると止まる === true && sc.試す前 === 0 && sc.印が動いた === true && sc.終わると止まる === true, { 試す間に動いた物: during, 試す前から動いていた物: stillOnes, 全部: R.窓の中の動き });

  // W19-1e(V4-W5 の足し): CSS の動きも、試している間だけ窓の中で動く(窓の側の stillOffFor)。流れる帯・横に送る・背景の絵・紙吹雪は、窓では包みも JS も無いので動かない物として名前を報告する
  const cssMoving = ['kitBackdrop', 'kitTextFx'];
  const cssOk = cssMoving.every((k) => { const v = R.窓の中の動き[k] || {}; return v.試す前 === 0 && v.試す間の最大 >= 1 && v.終わると止まる === true; });
  const noMove = tried.filter(([, v]) => !(v.試す間の最大 >= 1 || v.印が動いた)).map(([k]) => k);
  ok('W19-1e(足し) ▶: 背景の動き・文字の動きも、押している間だけ窓の中で動き(animation 1 以上)・前は 0・終わると止まる。動かない物の名前を報告', cssOk, { 動いた: during, 動かない: noMove });

  // ④ 部品 7 つ ―― 何も選ばずにカードを押す → 画面の最後に足される → 項目 → 戻す 1 回
  const partIds = KIT_IDS.filter((id) => cards.find((c) => c.id === id).sect === 'part');
  for (const id of partIds) {
    await pg.ev(`window.v4studio.select(null)`);
    const k0 = await rootKids(pg);
    const html0 = await pg.ev(`JSON.stringify(window.v4studio.site.read())`);
    await clickCard(pg, id);
    const added = await pg.waitFor(`window.v4studio.site.read()['ページ'][0]['中身']['子'].length === ${k0.length + 1}`, 3000);
    const k1 = await rootKids(pg);
    const newId = k1.find((x) => !k0.includes(x));
    const e = newId ? await siteEl(pg, newId) : null;
    const selected = await pg.ev(`window.v4studio.selected() === ${J(newId)}`);
    const isCard = id === 'kitProductCard';
    const row = rowOf(id);
    const shapeOk = e && (isCard ? e.種類 === 'box' && e.子.length === 4 && e.見た目.pc.さわると === '浮く' : e.種類 === 'kit' && e.中身.型 === row.型);
    const wantSecs = isCard ? ['kitHoverCard'] : [id];
    await pg.waitFor(`!!document.querySelector('${sec(wantSecs[0])}')`, 3000);
    const domFields = await pg.ev(`document.querySelectorAll('${sec(wantSecs[0])} .mp-field').length`);
    const expect = isCard ? 3 : row.項目.length;
    const paneOpen = await pg.ev(`!document.querySelector('.v4-right').hidden && !document.querySelector('.v4-surface[data-surface=motion]').hidden`);
    const rendered = await pg.waitFor(`!!document.querySelector('iframe') && true`, 1000);
    await sleep(250);
    R.窓の中の見え方[id] = await pg.fev(`JSON.stringify((function () { var e = document.querySelector('.e-${newId}') || document.querySelector('.${newId}'); if (!e) return { 無い: true }; var r = e.getBoundingClientRect(); return { 幅: Math.round(r.width), 高さ: Math.round(r.height), 子の数: e.children.length, html: e.outerHTML.slice(0, 260), 表示: getComputedStyle(e).display, 動く: document.getAnimations().filter(function (a) { return a.effect && a.effect.target && e.contains(a.effect.target) && a.playState === 'running'; }).length }; })())`).then(JSON.parse).catch((x) => ({ 失敗: String(x.message).slice(0, 80) }));
    ok(`W19-1f 部品 ${id}: クリックで足され・選ばれ・右の欄の「動き」が開いて項目が名簿の数だけ出る`, added && !!newId && selected && shapeOk && domFields === expect && paneOpen && rendered, { 形: e && { 種類: e.種類, 型: e.中身 && e.中身.型 }, 項目の数: domFields, 名簿の数: expect, 窓の中: R.窓の中の見え方[id] });
    // 項目を直す
    if (!isCard) {
      const fields = await M_FIELDS(id, newId);
      let edited = true; const bad = [];
      for (const f of fields) {
        const v = await editField(pg, id, f);
        const now = await pg.ev(`(() => { const e = window.__find(${J(newId)}); const f = window.__M.fieldsFor(e, ${J(id)}).find((x) => x.name === ${J(f.name)}); return JSON.stringify(window.__M.valueOf(e, ${J(id)}, f)); })()`).then(JSON.parse);
        if (J(now) !== J(v)) { edited = false; bad.push([f.name, v, now]); }
        await sleep(30);
      }
      ok(`W19-1g 部品 ${id}: 右の欄で項目を直すと、部品の値に入る`, edited && fields.length === row.項目.length, { ずれ: bad.slice(0, 3), 項目: fields.map((f) => f.name) });
    }
    // 画面を撮る(この部品が窓の中でそれらしく見えるか)
    if (id === 'kitSplash' || id === 'kitProductCard') await sleep(100);
    // 戻す: 自分の足した分だけ、手前の形に(項目を直した分も 1 つずつ戻る)
    let guard = 0;
    while (guard++ < 30 && (await pg.ev(`window.v4studio.site.read()['ページ'][0]['中身']['子'].length`)) !== k0.length) await pg.ev('window.v4studio.undo()');
    const back = await pg.ev(`JSON.stringify(window.v4studio.site.read())`);
    ok(`W19-1h 部品 ${id}: 戻すと元のサイトの形に戻る`, back === html0, {});
  }
  // 戻す「1 回」の確かめ: 足した直後に 1 回戻すだけで消える
  await pg.ev(`window.v4studio.select(null)`);
  const k00 = await rootKids(pg);
  await clickCard(pg, 'kitSpinner');
  await pg.waitFor(`window.v4studio.site.read()['ページ'][0]['中身']['子'].length === ${k00.length + 1}`, 3000);
  await pg.ev('window.v4studio.undo()');
  const k01 = await rootKids(pg);
  ok('W19-1i 部品を足したあと、戻す 1 回で元に戻る', J(k00) === J(k01), { 前: k00.length, 後: k01.length });

  // ⑤ 当てられない物・何も選んでいない時は知らせ・サイトは変わらない
  await pg.ev(S_('e3'));
  const snap = await pg.ev(`JSON.stringify(window.v4studio.site.read())`);
  await clickCard(pg, 'kitHoverCard');
  await pg.waitFor(`document.getElementById('v4-toast') && !document.getElementById('v4-toast').hidden`, 2000);
  const t1 = await toast(pg);
  const same1 = (await pg.ev(`JSON.stringify(window.v4studio.site.read())`)) === snap;
  await pg.ev(`window.v4studio.select(null)`);
  await clickCard(pg, 'kitReveal');
  await sleep(150);
  const t2 = await toast(pg);
  const same2 = (await pg.ev(`JSON.stringify(window.v4studio.site.read())`)) === snap;
  ok('W19-1j 当てられない物(文字に「さわると」)・何も選んでいない時は、やさしい知らせが出てサイトは変わらない', same1 && same2 && t1 === `箱${'だけに使えます'}` && t2 === NOTICES.lkNoSelect, { 文字に箱の動き: t1, 選んでいない: t2 });

  // ⑥ 右の欄の断り: 範囲の外・形の違い・名簿の外は入らない(出てくる「遅らせる」)
  await pg.ev(S_('e3'));
  await clickCard(pg, 'kitReveal');
  await pg.waitFor(`!!document.querySelector('${sec('kitReveal')}')`, 3000);
  const snap2 = await pg.ev(`JSON.stringify(window.__find('e3'))`);
  const inputWait = `document.querySelector('${sec('kitReveal')} .mp-field[data-field="遅らせる"] input')`;
  const outs = [];
  for (const t of ['1001', '-1', '1.5', 'abc', '９']) {
    await pg.ev(`(() => { const i = ${inputWait}; i.focus(); i.value = ${J(t)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
    const msg = await pg.ev(`(() => { const m = document.querySelector('${sec('kitReveal')} .mp-field[data-field="遅らせる"] .mp-msg'); return m && !m.hidden ? m.textContent : ''; })()`);
    const same = (await pg.ev(`JSON.stringify(window.__find('e3'))`)) === snap2;
    outs.push([t, msg, same]);
  }
  ok('W19-1k 右の欄: 範囲の外・小数・字・全角の数は断る文が出て、サイトは変わらない', outs.every(([, m, s]) => m.length > 0 && s), { 結果: outs });
  // 続けて打っても戻す 1 回
  await pg.ev(`(() => { const i = ${inputWait}; i.focus(); for (const t of ['1', '12', '120']) { i.value = t; i.dispatchEvent(new Event('input', { bubbles: true })); } i.dispatchEvent(new Event('change', { bubbles: true })); i.blur(); })()`);
  const typed = await pg.ev(`window.__find('e3').動き.遅らせる`);
  await pg.ev('window.v4studio.undo()');
  const afterUndo = await pg.ev(`JSON.stringify(window.__find('e3').動き)`).then(JSON.parse);
  ok('W19-1l 数を続けて打っても、戻す 1 回で打つ前に戻る(打っている間は 1 つにまとまる)', typed === 120 && !('遅らせる' in afterUndo), { 打った後: typed, 戻した後: afterUndo });
  await pg.ev(`window.v4studio.undo()`);
}

// ---------- ドラッグ(カードを真ん中の物へ) ----------
const mouse = (pg, type, x, y, mods = 0, held = false) => pg.S('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !held ? 'none' : 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: type === 'mouseMoved' ? 0 : 1, modifiers: mods });
async function centerOf(pg, eid, bottom = false) {
  await pg.waitFor(`!!window.v4studio.canvas['測り']()`, 6000);
  return pg.ev(`(() => { const m = window.v4studio.canvas['測り'](); const cls = /^e[0-9]+$/.test(${J(eid)}) ? ${J(eid)} : 'e-' + ${J(eid)}; const it = m.items.find((x) => x[0] === cls); const f = document.querySelector('iframe'); const fr = f.getBoundingClientRect(); const s = fr.width / (f.offsetWidth || 1); return it ? { x: fr.left + (it[1] + it[3] / 2) * s, y: fr.top + (it[2] + (${bottom} ? it[4] - 12 : Math.min(it[4], 40) / 2)) * s } : null; })()`);
}
async function dragCard(pg, id, to) {
  const from = await pg.ev(`(() => { const r = document.querySelector('.kp-card[data-kit=${id}]').getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x: from.x, y: from.y });
  await mouse(pg, 'mousePressed', from.x, from.y);
  for (let i = 1; i <= 8; i++) { await mouse(pg, 'mouseMoved', from.x + ((to.x - from.x) * i) / 8, from.y + ((to.y - from.y) * i) / 8, 0, true); await sleep(15); }
  await pg.waitFor('!!document.querySelector(".kp-ghost")', 3000);
  const ghost = await pg.ev(`(() => { const g = document.querySelector('.kp-ghost'); return g ? JSON.stringify(g.dataset) : null; })()`);
  await mouse(pg, 'mouseReleased', to.x, to.y);
  await sleep(150);
  return ghost && JSON.parse(ghost);
}
async function drags(pg) {
  await pg.ev(`window.v4studio.setMoveMode('flow')`); // F3: 並びの確かめ(「自由」だと離した点に自由で入る)
  await pg.ev(`window.v4studio.select(null)`);
  const c5 = await centerOf(pg, 'e5');
  const before = await siteEl(pg, 'e5');
  const g1 = await dragCard(pg, 'kitHoverCard', c5);
  const a1 = await siteEl(pg, 'e5');
  const sel1 = await pg.ev(`window.v4studio.selected()`);
  const ghostGone = await pg.ev(`!document.querySelector('.kp-ghost')`);
  ok('W19-1m 動きのカードを、真ん中の箱へドラッグして離すと、その箱に当たる(札は消え、その箱が選ばれ、右の欄が開く)', before.見た目.pc.さわると === undefined && a1.見た目.pc.さわると === '浮く' && sel1 === 'e5' && ghostGone && g1 && g1.ok === 'true', { 札: g1, 選び: sel1 });
  await pg.ev('window.v4studio.undo()');
  // 文字に箱の動きを落とす → 当たらない(札は「だめ」の色・離しても何も起きない)
  const c3 = await centerOf(pg, 'e5', true);
  const snap = await pg.ev(`JSON.stringify(window.v4studio.site.read())`);
  const g2 = await dragCard(pg, 'kitTextFx', c3);
  const same = (await pg.ev(`JSON.stringify(window.v4studio.site.read())`)) === snap;
  ok('W19-1n 当てられない場所(文字の無い所に「文字の動き」)で離しても、何も当たらない(札は「だめ」の印)', same && !!g2 && g2.ok === 'false', { 札: g2, 変わらない: same });
  // 部品をドラッグ → 箱の中へ
  const kids0 = (await siteEl(pg, 'e5')).子.length;
  const g3 = await dragCard(pg, 'kitSpinner', c5);
  const a5 = await siteEl(pg, 'e5');
  ok('W19-1o 部品のカードを、真ん中の箱へドラッグして離すと、その箱の中に置かれる', a5.子.length === kids0 + 1 && a5.子.some((k) => k.種類 === 'kit' && k.中身.型 === '回る印') && g3 && g3.ok === 'true', { 子の数: [kids0, a5.子.length], 札: g3 });
  await pg.ev('window.v4studio.undo()');
}

// ---------- 画面を撮る ----------
async function shots(pg) {
  // 動きを当てた物の右の欄(前の知らせの帯が消えてから撮る)
  await pg.waitFor(`document.getElementById('v4-toast').hidden`, 9000);
  await pg.ev(S_('e5'));
  await clickCard(pg, 'kitBackdrop');
  await pg.waitFor(`!!document.querySelector('${sec('kitBackdrop')}')`, 3000);
  await clickCard(pg, 'kitHoverCard');
  await sleep(500);
  await pg.shot(path.join(SHOT, 'shot2-motion-pane-1280.png'));
  // 部品をぜんぶ置いた所
  await pg.ev(`window.v4studio.select(null)`);
  for (const id of ['kitSpinner', 'kitLoader', 'kitWeather', 'kitSplash', 'kitMenu', 'kitNav', 'kitProductCard']) { await pg.ev(`window.v4studio.select(null)`); await clickCard(pg, id); await sleep(80); }
  await sleep(900);
  await pg.shot(path.join(SHOT, 'shot3-parts-placed-1280.png'));
}

async function main() {
  const pub = path.join(TMP, 'pub');
  fs.cpSync(PUB_SRC, pub, { recursive: true });
  const brk = process.env.V4_KITS_BREAK || '';
  const edit = (f, from, to) => { const p = path.join(pub, 'v4', f); const t = fs.readFileSync(p, 'utf8'); if (!t.includes(from)) throw new Error('壊す所が見つからない: ' + from); fs.writeFileSync(p, t.replace(from, to)); };
  if (brk === 'fix') edit('motion-panel.js', 'if (r.fix) Object.assign(b, r.fix);', 'if (r.fix) { /* 抜いた */ }');
  if (brk === 'place') edit('kits-panel.js', 'el[K.kind] = \'kit\';', '/* 抜いた */');
  if (brk === 'count') edit('motion-panel.js', 'for (const f of fieldsFor(el, id)) sec.append(fieldNode(id, f, el));', 'for (const f of fieldsFor(el, id).slice(1)) sec.append(fieldNode(id, f, el));');
  if (brk) R.壊した = brk;
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const { id } = makeSite(app);
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    const pg = await openShell(br.cdp, base, id);
    await pg.ev(`window.__find = (id) => { let f = null; const w = (x) => { if (x.id === id) f = x; (x['子'] || []).forEach(w); }; window.v4studio.site.read()['ページ'].forEach((p) => w(p['中身'])); return f; }; true`);
    await w19(pg);
    if (!brk) { await drags(pg); await shots(pg); }
    const mine = pg.errors.filter((e) => e.startsWith('例外') || /kits-panel|motion-panel|kp-|mp-/.test(e));
    ok('W19-1 この欄の例外・エラーの記録 0', mine.length === 0, { エラー: mine.slice(0, 4), ほかの部品の記録の数: pg.errors.length - mine.length });
    await pg.close();
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-kits-browser-result.json'), JSON.stringify(R, null, 2));
  const opt = { workDir: ROOT, maxEntries: 5000 };
  for (let i = 0; i < 4; i++) {
    try { safeCleanTmp(TMP, opt); break; } catch (e) { if (i === 3) console.log('掃除できませんでした(あとで片づけてください): ' + TMP); else await sleep(2500); }
  }
  const items2 = Object.values(R.項目);
  const bad = items2.filter((x) => !x.pass).length;
  console.log('\n通った ' + (items2.length - bad) + ' / 全部 ' + items2.length);
  process.exit(code || (bad ? 1 : 0));
}
main().then(() => finish(0), (e) => { console.log('× 台本が止まった ' + String((e && e.message) || e).slice(0, 400)); finish(1); });
