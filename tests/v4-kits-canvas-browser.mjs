// 第 4 版 V4-W5 の台本: 「編集の窓の中で、24 個の部品・動きが見えて選べる」を、本物のブラウザ(Chrome を頭なしで)で確かめる。
// 部品 7 つを置く(+ 問い)・動き 17 個を 1 つずつ当てる → 窓の測りで高さ・幅が 0 より大きい・親の層のクリックで選べる。
// 悪い見本(15 種以上)を、親と同じ出どころの手紙で窓へ送り、窓の中に危ない物が 1 つも残らないことも見る。
// 動かし方: node tests/v4-kits-canvas-browser.mjs
// この PC の中(127.0.0.1)だけ・空き番号(0 番)・外へは通信しない。8830・4800・4801・4910・8765・8820・8770・8807 には触れない。
// 書き先: 出力/_tmp/v4kitscv-<pid>/(一時・終わりに掃除)・出力/_tmp/v4-kits-canvas/(画面撮り 3 枚)・出力/_tmp/v4-kits-canvas-result.json
// 台本の自己確かめ(外すと落ちる): V4_KC_BREAK=tags|attrs で、見る public/ の写しの窓の表をわざと壊す。
//   tags  = 窓の表から天気・メニューの要素(svg・details・nav)を抜く(高さ 0 に戻る)
//   attrs = 属性の値の確かめを外す(悪い見本の url( が残る)
//   gap   = 流れる帯の箱の column-gap を外す(V4-D2 が落ちる)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { BROWSERS, sleep, launch, closeBrowser } from '../試し/cdp-lib.mjs';
import { KIT_IDS } from '../public/v4/words.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', 'v4kitscv-' + process.pid);
const SHOT = path.join(ROOT, '出力', '_tmp', 'v4-kits-canvas');
fs.mkdirSync(TMP, { recursive: true });
fs.mkdirSync(SHOT, { recursive: true });
const R = { when: new Date().toISOString(), 項目: {}, 部品: {}, 動き: {} };
const ok = (name, pass, detail) => { R.項目[name] = Object.assign({ pass: !!pass }, detail); console.log(pass ? '○' : '×', name, JSON.stringify(detail).slice(0, 700)); };
const J = (x) => JSON.stringify(x);

function makeSite(app) {
  const made = app.store.createSite('窓の中の部品の試験');
  const dir = app.store.siteDir(made.site.id);
  const site = JSON.parse(fs.readFileSync(path.join(dir, 'site.json'), 'utf8'));
  site.ページ[0].中身.子 = [
    { id: 'e5', 種類: 'box', 中身: {}, 見た目: { pc: { 内余白: [16, 16, 16, 16], 高さ: 120 } }, 子: [{ id: 'e51', 種類: 'text', 中身: { 字: '箱の中の字', 見出しの段: 'p' } }] },
    { id: 'e8', 種類: 'box', 中身: {}, 見た目: { pc: { 内余白: [16, 16, 16, 16] } }, 子: [{ id: 'e81', 種類: 'text', 中身: { 字: '表の面', 見出しの段: 'p' } }, { id: 'e82', 種類: 'text', 中身: { 字: '裏の面', 見出しの段: 'p' } }] },
    { id: 'e2', 種類: 'text', 中身: { 字: '1000', 見出しの段: 'h2' } },
    { id: 'e3', 種類: 'text', 中身: { 字: 'ようこそ、窓の中の部品の試験へ', 見出しの段: 'p' } },
    { id: 'e6', 種類: 'button', 中身: { 字: 'ボタン' } },
    { id: 'e7', 種類: 'qa', 中身: { 問い: 'ひとつ目の問い', 答え: 'ひとつ目の答え' } },
  ];
  fs.writeFileSync(path.join(dir, 'site.json'), JSON.stringify(site));
  return made.site.id;
}

async function openPage(cdp, url, w, h) {
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const S = (m, p) => cdp.send(m, p, sessionId);
  const errors = [], kids = [];
  const hnd = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Runtime.exceptionThrown') errors.push('例外 ' + ((p.exceptionDetails.exception || {}).description || p.exceptionDetails.text || '').slice(0, 160));
    else if (m.method === 'Log.entryAdded' && p.entry.level === 'error' && !(p.entry.text || '').startsWith('Failed to load resource')) errors.push('ログ ' + (p.entry.text || '').slice(0, 160));
    else if (m.method === 'Target.attachedToTarget') kids.push({ sessionId: p.sessionId, type: p.targetInfo.type });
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
  const fev = async (expr) => {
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
  const click = async (x, y) => {
    await S('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
    await S('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
    await S('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
  };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(hnd), 1); try { await cdp.send('Target.closeTarget', { targetId }); } catch (e) { /* 閉じた */ } };
  return { S, ev, fev, waitFor, shot, click, close, errors };
}

const rootKids = (pg) => pg.ev(`JSON.stringify(window.v4studio.site.read()['ページ'][0]['中身']['子'].map((k) => k.id))`).then(JSON.parse);
const clickCard = (pg, id) => pg.ev(`document.querySelector('.kp-card[data-kit=${id}]').click()`);
const sec = (id) => `.mp-sec[data-kit=${id}]`;
const cls = (eid) => (/^e[0-9]+$/.test(eid) ? eid : 'e-' + eid);

// 窓の測り(親が持つ rects)から、1 つの物の大きさ
const measured = (pg, eid) => pg.ev(`(() => { const m = window.v4studio.canvas['測り'](); const it = m && m.items.find((x) => x[0] === ${J(cls(eid))}); return it ? JSON.stringify({ w: it[3], h: it[4], y: it[2] }) : null; })()`).then((t) => (t ? JSON.parse(t) : null));
// 窓の中を直接測る(測りと食い違わないか)
const inFrame = (pg, eid) => pg.fev(`(function () { var e = document.querySelector('.${cls(eid)}'); if (!e) return null; var r = e.getBoundingClientRect(); var cs = getComputedStyle(e); return JSON.stringify({ w: Math.round(r.width), h: Math.round(r.height), kids: e.children.length, display: cs.display, tag: e.localName, nodes: e.querySelectorAll('*').length, svg: e.querySelectorAll('svg').length, svgH: e.querySelector('svg') ? Math.round(e.querySelector('svg').getBoundingClientRect().height) : 0 }); })()`).then((t) => (t ? JSON.parse(t) : null));

// 親の層で、その物の真ん中を押して選べるか。窓の外のスクロールも合わせる
async function pickByClick(pg, eid) {
  await pg.ev(`window.v4studio.select(null)`);
  for (let tries = 0; tries < 3; tries++) {
    const pos = await pg.ev(`(() => {
      const m = window.v4studio.canvas['測り'](); const it = m && m.items.find((x) => x[0] === ${J(cls(eid))}); if (!it) return null;
      const f = document.querySelector('iframe'); const fr = f.getBoundingClientRect(); const s = fr.width / (f.offsetWidth || 1);
      const x = fr.left + (it[1] + Math.min(it[3], 60) / 2) * s; const y = fr.top + (it[2] + Math.min(it[4], 24) / 2) * s;
      if (y < 60 || y > innerHeight - 40) { let a = f.parentElement; while (a && a !== document.body) { const o = getComputedStyle(a).overflowY; if ((o === 'auto' || o === 'scroll') && a.scrollHeight > a.clientHeight) { a.scrollTop += y - innerHeight / 2; return 'scrolled'; } a = a.parentElement; } }
      return JSON.stringify({ x, y }); })()`);
    if (pos === null) return { 押せた: false, 理由: '測りに無い' };
    if (pos === 'scrolled') { await sleep(150); continue; }
    const { x, y } = JSON.parse(pos);
    await pg.click(x, y);
    const got = await pg.waitFor(`window.v4studio.selected() === ${J(eid)}`, 1500);
    return { 押せた: got, 位置: [Math.round(x), Math.round(y)], 選ばれた: await pg.ev(`window.v4studio.selected()`) };
  }
  return { 押せた: false, 理由: '画面に出せない' };
}

// 窓の中の、ある要素(selector)の真ん中を、画面の座標で押す(画面の外なら、窓を載せた欄をスクロールして)。戻り: 押した位置 か null
async function clickInFrame(pg, selector) {
  for (let tries = 0; tries < 4; tries++) {
    const r = await pg.fev(`(function () { var e = document.querySelector(${J(selector)}); if (!e) return null; var b = e.getBoundingClientRect(); return JSON.stringify({ x: b.left + b.width / 2, y: b.top + b.height / 2, hasHref: e.hasAttribute('href') }); })()`);
    if (!r) return null;
    const q = JSON.parse(r);
    const pos = await pg.ev(`(() => {
      const f = document.querySelector('iframe'); const fr = f.getBoundingClientRect(); const s = fr.width / (f.offsetWidth || 1);
      const x = fr.left + ${q.x} * s; const y = fr.top + ${q.y} * s;
      if (y < 60 || y > innerHeight - 40) { let a = f.parentElement; while (a && a !== document.body) { const o = getComputedStyle(a).overflowY; if ((o === 'auto' || o === 'scroll') && a.scrollHeight > a.clientHeight) { a.scrollTop += y - innerHeight / 2; return 'scrolled'; } a = a.parentElement; } }
      return JSON.stringify({ x, y }); })()`);
    if (pos === 'scrolled') { await sleep(200); continue; }
    const { x, y } = JSON.parse(pos);
    await pg.click(x, y);
    return { x, y, hasHref: q.hasHref };
  }
  return null;
}

async function settle(pg) {
  await pg.waitFor(`!!window.v4studio.canvas['測り']()`, 8000);
  let last = '', same = 0;
  for (let i = 0; i < 60 && same < 4; i++) {
    const m = await pg.ev(`(() => { const m = window.v4studio.canvas['測り'](); return m ? [m.rev, m.seq].join(':') : ''; })()`);
    if (m === last && m !== '') same++; else { same = 0; last = m; }
    await sleep(60);
  }
}

async function openShell(cdp, base, id, w = 1280, h = 900) {
  const pg = await openPage(cdp, base + '/v4/?site=' + id, w, h);
  await pg.waitFor('!!(window.v4studio && window.v4studio.canvas && window.v4studio.canvas["測り"]())', 12000);
  await pg.waitFor('!!document.querySelector("[data-rail=templates]")', 6000);
  await pg.ev(`(async () => { window.__M = await import('/v4/motion-panel.js'); return true; })()`);
  await pg.ev('document.querySelector("[data-rail=templates]").click()');
  await pg.waitFor('!!document.querySelector(".kp-card")', 6000);
  await sleep(300);
  return pg;
}

// ---------- 悪い見本(窓へ、親と同じ送り手・出どころで直接送る) ----------
const BAD = [
  ['svg の script', '<svg viewBox="0 0 96 96"><script>window.__pwn=1</script><circle cx="1" cy="1" r="2"></circle></svg>'],
  ['svg の foreignObject(中に iframe・div)', '<svg><foreignObject><iframe src="about:blank"></iframe><div>x</div></foreignObject></svg>'],
  ['svg の use href', '<svg><use href="#a"></use></svg>'],
  ['svg の use xlink:href', '<svg><use xlink:href="#a"></use></svg>'],
  ['svg の a href javascript:', '<svg><a href="javascript:window.__pwn=1"><circle cx="1" cy="1" r="2"></circle></a></svg>'],
  ['svg の onload', '<svg onload="window.__pwn=1"><circle cx="1" cy="1" r="2"></circle></svg>'],
  ['svg の style 属性', '<svg><circle cx="1" cy="1" r="2" style="fill:red"></circle></svg>'],
  ['svg の style 要素', '<svg><style>circle{fill:red}</style></svg>'],
  ['svg の animate', '<svg><circle cx="1" cy="1" r="2"><animate attributeName="r" from="1" to="9" dur="1s"></animate></circle></svg>'],
  ['svg の set', '<svg><circle cx="1" cy="1" r="2"><set attributeName="fill" to="red"></set></circle></svg>'],
  ['svg の image href', '<svg><image href="https://example.com/a.png"></image></svg>'],
  ['circle の href', '<svg><circle cx="1" cy="1" r="2" href="https://example.com/"></circle></svg>'],
  ['circle の xlink:href', '<svg><circle cx="1" cy="1" r="2" xlink:href="#a"></circle></svg>'],
  ['fill に url(', '<svg><circle cx="1" cy="1" r="2" fill="url(#a)"></circle></svg>'],
  ['stroke に url(', '<svg><line x1="1" y1="1" x2="2" y2="2" stroke="url(#a)"></line></svg>'],
  ['transform に url(', '<svg><line x1="1" y1="1" x2="2" y2="2" transform="url(#a)"></line></svg>'],
  ['data- の知らない名前', '<span data-evil="1">a</span>'],
  ['details の ontoggle', '<details ontoggle="window.__pwn=1" open><summary>a</summary></details>'],
  ['summary の onclick', '<details><summary onclick="window.__pwn=1">a</summary></details>'],
  ['nav の a の href javascript:', '<nav><ul><li><a href="javascript:window.__pwn=1">a</a></li></ul></nav>'],
  ['img の onerror', '<img src="x" onerror="window.__pwn=1">'],
  ['iframe', '<iframe src="about:blank"></iframe>'],
  ['object', '<object data="about:blank"></object>'],
  ['embed', '<embed src="about:blank">'],
  ['form・input', '<form action="https://example.com/"><input name="a"><button>a</button></form>'],
  ['meta refresh', '<meta http-equiv="refresh" content="0;url=https://example.com/">'],
  ['link', '<link rel="stylesheet" href="https://example.com/a.css">'],
  ['base', '<base href="https://example.com/">'],
  ['script', '<script>window.__pwn=1</script>'],
  ['style 要素', '<style>a{background:red}</style>'],
  // 入れかえ W25 で足した見本(安全点検の見直し「試験の穴」)
  ['svg の title', '<svg><title>x</title><circle cx="1" cy="1" r="2"></circle></svg>'],
  ['svg の desc', '<svg><desc>x</desc><circle cx="1" cy="1" r="2"></circle></svg>'],
  ['math', '<math><mi>x</mi><mtext>y</mtext></math>'],
  ['svg の nav', '<svg><nav><a href="https://example.com/">a</a></nav></svg>'],
  ['svg の details', '<svg><details open><summary>a</summary></details></svg>'],
  ['svg の p の onclick', '<svg><p onclick="window.__pwn=1">a</p></svg>'],
  ['details の name・open', '<details name="g" open><summary>a</summary>b</details>'],
];
const GONE = `(function () { var r = document.getElementById('root'); var bad = r.querySelectorAll('script,iframe,object,embed,form,input,meta,link,base,style,foreignObject,use,image,animate,set,canvas,text,path,math,svg title,svg desc,svg nav,svg details'); var attrs = []; r.querySelectorAll('*').forEach(function (e) { for (var i = 0; i < e.attributes.length; i++) { var n = e.attributes[i].name; var v = e.attributes[i].value; if (/^on/i.test(n) || (e.localName === 'details' && (n === 'name' || n === 'open')) || n === 'href' || n === 'style' || n === 'src' && !/^blob:/.test(v) || /xlink/i.test(n) || /url\\(|javascript:/i.test(v)) attrs.push(e.localName + ' ' + n); } }); return JSON.stringify({ bad: bad.length, attrs: attrs, pwn: typeof window.__pwn !== 'undefined', metas: document.querySelectorAll('meta[http-equiv]').length, html: r.innerHTML.slice(0, 160) }); })()`;

async function badSamples(pg) {
  const fails = [];
  let rev = 900000;
  for (const [name, html] of BAD) {
    rev++;
    await pg.ev(`(() => { window.v4studio.canvas.今の管().postMessage({ kind: 'page', rev: ${rev}, html: ${J(html)}, css: 'body{margin:0}', assets: {} }); return true; })()`);
    // 窓が描いて、測りを返すまで待つ(窓の rev が進む)
    await pg.waitFor(`(function () { var r = document.getElementById('root'); return r !== null && r.dataset !== undefined; })()`, 1500, true);
    await sleep(120);
    const r = JSON.parse(await pg.fev(GONE));
    if (r.bad !== 0 || r.attrs.length || r.pwn || r.metas) fails.push([name, r]);
  }
  ok(`V4-W5 悪い見本 ${BAD.length} 種を、本物の窓(Chrome)へ送る: 危ない要素・属性が窓の中に 1 つも残らない・窓の中の JS は動かない`, BAD.length >= 15 && fails.length === 0, { 種類: BAD.length, 残った: fails.slice(0, 3) });
  // 良い見本が、そのまま通る(同じ道で): 天気の SVG が、SVG の名前空間のまま残る
  const goodHtml = '<div class="e-aa"><svg class="k4-wx" viewBox="0 0 96 96" role="img" aria-label="晴れ" focusable="false"><circle cx="48" cy="48" r="18" fill="currentColor"></circle><line x1="48" y1="10" x2="48" y2="20" stroke="currentColor" stroke-width="5" stroke-linecap="round" transform="rotate(45 48 48)"></line></svg></div>';
  await pg.ev(`window.v4studio.canvas.今の管().postMessage({ kind: 'page', rev: 999000, html: ${J(goodHtml)}, css: 'body{margin:0}', assets: {} })`);
  await sleep(200);
  const g = JSON.parse(await pg.fev(`(function () { var s = document.querySelector('#root svg'); var c = document.querySelector('#root circle'); var l = document.querySelector('#root line'); return JSON.stringify({ ns: s && s.namespaceURI, circleNs: c && c.namespaceURI, lines: document.querySelectorAll('#root line').length, tr: l && l.getAttribute('transform'), r: c && c.getAttribute('r'), h: s ? Math.round(s.getBoundingClientRect().height) : 0 }); })()`));
  ok('V4-W5 良い見本(天気の SVG)は、SVG の名前空間のまま残り、形の数・transform・role・aria-label も残る', g.ns === 'http://www.w3.org/2000/svg' && g.circleNs === 'http://www.w3.org/2000/svg' && g.lines === 1 && g.tr === 'rotate(45 48 48)' && g.r === '18', g);
}

async function main() {
  const pub = path.join(TMP, 'pub');
  fs.cpSync(path.join(ROOT, 'public'), pub, { recursive: true });
  const brk = process.env.V4_KC_BREAK || '';
  const editAgent = (from, to) => { const p = path.join(pub, 'canvas-agent.js'); const t = fs.readFileSync(p, 'utf8'); if (!t.includes(from)) throw new Error('壊す所が見つからない: ' + from); fs.writeFileSync(p, t.replace(from, to)); };
  if (brk === 'tags') editAgent('var TAGS = { div: 1,', 'var TAGS = { div: 1,x:0,'), editAgent('nav: 1, ul: 1, li: 1, details: 1, summary: 1 };', 'x2: 0 };'), editAgent('var SVG_TAGS = { svg: 1,', 'var SVG_TAGS = { svgx: 1,');
  if (brk === 'attrs') editAgent('if (ok && VAL_RE[nm] && !VAL_RE[nm].test(v)) ok = false;', '');
  if (brk === 'gap') { const p = path.join(pub, 'shared', 'kits-css-b.mjs'); const t = fs.readFileSync(p, 'utf8'); if (!t.includes(';column-gap:32px}`')) throw new Error('壊す所が見つからない'); fs.writeFileSync(p, t.replace(';column-gap:32px}`', '}`')); }
  if (brk) R.壊した = brk;
  const app = await start({ port: 0, outDir: path.join(TMP, 'out'), publicDir: pub, backupEveryMs: 0 });
  const base = 'http://127.0.0.1:' + app.port;
  const id = makeSite(app);
  let br = null;
  try {
    br = await launch(BROWSERS[0], path.join(TMP, 'profile'));
    R.ブラウザ = br.version;
    const pg = await openShell(br.cdp, base, id);
    await pg.ev(`window.__find = (id) => { let f = null; const w = (x) => { if (x.id === id) f = x; (x['子'] || []).forEach(w); }; window.v4studio.site.read()['ページ'].forEach((p) => w(p['中身'])); return f; }`);
    const cards = await pg.ev(`JSON.stringify([...document.querySelectorAll('.kp-card')].map((c) => ({ id: c.dataset.kit, sect: c.dataset.sect })))`).then(JSON.parse);
    const partIds = cards.filter((c) => c.sect === 'part').map((c) => c.id);
    const motionIds = cards.filter((c) => c.sect === 'motion').map((c) => c.id);
    // 数は決め打ちしない(部品が足されるたびに古くなったため)。カードの数が名簿(KIT_IDS)と同じ事を見る
    ok('カードの数は名簿と同じ(部品 7 以上・動き 17 以上)', partIds.length >= 7 && motionIds.length >= 17 && partIds.length + motionIds.length === KIT_IDS.length, { 部品: partIds.length, 動き: motionIds.length, 名簿: KIT_IDS.length });

    // ---------- ① 部品 7 つを置く(+ 初めからある問い・文字・箱) ----------
    const placed = {};
    for (const pid of partIds) {
      await pg.ev(`window.v4studio.select(null)`);
      const k0 = await rootKids(pg);
      await clickCard(pg, pid);
      await pg.waitFor(`window.v4studio.site.read()['ページ'][0]['中身']['子'].length === ${k0.length + 1}`, 3000);
      const k1 = await rootKids(pg);
      placed[pid] = k1.find((x) => !k0.includes(x));
    }
    await settle(pg);
    await sleep(500);
    const targets = { ...placed, 問い: 'e7', 箱: 'e5', 文字: 'e3', ボタン: 'e6' };
    const rows = {};
    for (const [name, eid] of Object.entries(targets)) {
      if (!eid) { rows[name] = { 無い: true }; continue; }
      const m = await measured(pg, eid);
      const f = await inFrame(pg, eid);
      rows[name] = { eid, 測り: m, 窓の中: f };
    }
    R.部品 = rows;
    const zero = Object.entries(rows).filter(([, v]) => v.無い || !v.測り || !(v.測り.h > 0 && v.測り.w > 0) || !v.窓の中 || !(v.窓の中.h > 0));
    ok('V4-W5 部品 7 つ(+ 問い・箱・文字・ボタン)は、窓の測りで高さ・幅が 0 より大きく、窓の中で直に測っても 0 でない', zero.length === 0, { 高さ0の物: zero.map(([k, v]) => [k, v.測り, v.窓の中 && v.窓の中.h]), 全部: Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.測り ? [Math.round(v.測り.w), Math.round(v.測り.h)] : null])) });
    // 中身が窓に出ている(天気は SVG・メニューは nav と summary)
    const wx = rows.kitWeather && rows.kitWeather.窓の中;
    const mn = rows.kitMenu && rows.kitMenu.窓の中;
    const nv = rows.kitNav && rows.kitNav.窓の中;
    const qa = await pg.fev(`JSON.stringify({ d: document.querySelectorAll('#root details').length, s: document.querySelectorAll('#root summary').length, nav: document.querySelectorAll('#root nav').length, svgs: document.querySelectorAll('#root svg').length, shapes: document.querySelectorAll('#root svg circle, #root svg line, #root svg rect').length })`).then(JSON.parse);
    ok('V4-W5 窓の中に、天気の SVG(形)・メニューと案内の nav・問いと見出し(details・summary)が、消えずに出ている', wx && wx.svg === 1 && wx.svgH > 0 && mn && mn.nodes > 3 && nv && nv.nodes > 3 && qa.d >= 2 && qa.s >= 2 && qa.nav === 2 && qa.shapes > 0, { 天気: wx, メニュー: mn && mn.nodes, 案内: nv && nv.nodes, 数: qa });

    // 選べる: 窓の測りの場所を親の層で押す
    const picks = {};
    for (const [name, eid] of Object.entries(targets)) { if (eid) picks[name] = await pickByClick(pg, eid); }
    R.選べる = picks;
    const notPicked = Object.entries(picks).filter(([, v]) => !v.押せた);
    ok('V4-W5 部品 7 つ(+ 問い・箱・文字・ボタン)は、親の層のクリックで選べる(選ばれた物が押した物と同じ)', notPicked.length === 0, { 選べなかった: notPicked, 数: Object.keys(picks).length });

    // メニューの中のリンクを押すと、親の層がメニューを選ぶ(窓の中は開かず・移らず・選ぶ動きとぶつからない)
    await pg.ev(`window.v4studio.select(null)`);
    const menuId = placed.kitMenu;
    const before = await inFrame(pg, menuId);
    const sPos = await clickInFrame(pg, '.' + cls(menuId) + ' a[data-href]');
    await sleep(300);
    const dbg = await pg.ev(`(() => { const m = window.v4studio.canvas['測り'](); const f = document.querySelector('iframe').getBoundingClientRect(); return JSON.stringify({ f: [f.left, f.top, f.width], menu: m.items.find((x) => x[0] === ${J(cls(menuId))}), e5: m.items.find((x) => x[0] === 'e5') }); })()`);
    const after = await inFrame(pg, menuId);
    const selNow = await pg.ev(`window.v4studio.selected()`);
    ok('V4-W5 メニューの中のリンク(a)を押すと、そのメニューが選ばれ(親の層)、窓の形はそのまま・窓から移らない', selNow === menuId && after.h === before.h && after.h > 0, { 前の高さ: before.h, 後の高さ: after.h, 選ばれた: selNow, 押した位置: sPos, 測り: dbg });
    await pg.shot(path.join(SHOT, 'shot1-parts-1280.png'));
    await pg.ev(`window.v4studio.select(${J(placed.kitWeather)})`);
    await sleep(300);
    await pg.shot(path.join(SHOT, 'shot2-menu-open-weather-selected-1280.png'));
    // 窓の中のリンクは、押しても移らない
    const urlBefore = await pg.ev(`location.href`);
    let moved = null;
    const aPos = await clickInFrame(pg, '.' + cls(placed.kitNav) + ' a[data-href]');
    if (aPos) { await sleep(300); moved = (await pg.ev(`location.href`)) !== urlBefore || !(await pg.fev(`!!document.getElementById('root')`)); }
    ok('V4-W5 ページの案内の中のリンク(a)は、窓の中で href を持たず、押しても親も窓も移らない', !!aPos && aPos.hasHref === false && moved === false, { リンク: aPos, 移った: moved });

    // ---------- ② 動き 17 個を 1 つずつ当てる(当てた物が、窓の中で見えて・選べる) ----------
    const TARGET = { box: 'e5', text: 'e3', image: 'e4', button: 'e6', qa: 'e7' };
    for (const mid of motionIds) {
      const kind = await pg.ev(`window.__M.kindOf(${J(mid)})`);
      const eid = TARGET[kind || 'box'];
      if (eid === 'e4') { R.動き[mid] = { 飛ばした: '絵の物は、この試験のサイトに絵が無い(v4-kits-browser.mjs が見る)' }; continue; }
      await pg.ev(`window.v4studio.select(${J(eid)})`);
      await clickCard(pg, mid);
      const on = await pg.waitFor(`window.__M.isOn(window.__find(${J(eid)}), ${J(mid)})`, 3000);
      await settle(pg);
      await sleep(250);
      const m = await measured(pg, eid);
      const f = await inFrame(pg, eid);
      const p = await pickByClick(pg, eid);
      R.動き[mid] = { 当て先: eid, 当たった: on, 測り: m && [Math.round(m.w), Math.round(m.h)], 窓の中の高さ: f && f.h, 選べた: p.押せた };
      if (mid === 'kitMarquee') R.帯の空き = await pg.fev(`getComputedStyle(document.querySelector('.${cls(eid)}')).columnGap`); // 窓では中身を包まないので、項目の間の空きは窓の側が持つ(V4-D2)
      await pg.ev(`document.querySelector('${sec(mid)} .mp-remove') && document.querySelector('${sec(mid)} .mp-remove').click()`);
      await pg.waitFor(`!window.__M.isOn(window.__find(${J(eid)}), ${J(mid)})`, 3000);
    }
    const mrows = Object.entries(R.動き).filter(([, v]) => !v.飛ばした);
    const mbad = mrows.filter(([, v]) => !(v.当たった && v.測り && v.測り[0] > 0 && v.測り[1] > 0 && v.窓の中の高さ > 0 && v.選べた));
    ok(`V4-W5 動き ${mrows.length} 個(絵の物は別の台本)は、当てても窓の中で高さ・幅が 0 でなく、親の層のクリックで選べる`, mrows.length >= 15 && mbad.length === 0, { 落ちた: mbad, 数: mrows.length });
    ok('V4-D2 流れる帯: 編集の窓でも、項目の間の空きが 0 でない(書き出しでは 32px。窓は中身を包まないので窓の側で足す)', parseFloat(R.帯の空き) > 0, { 空き: R.帯の空き });
    await pg.ev(`window.v4studio.select(null)`);
    await settle(pg);

    // ---------- ③ ▶ で CSS の動きが窓の中で動く(部品: 回る印・待つ印・天気・はじめの幕。動き: 背景の動き・文字の動き) ----------
    const tryRes = {};
    const tryOne = async (name, eid) => {
      await pg.ev(`window.v4studio.select(${J(eid)})`);
      await pg.waitFor(`!!document.querySelector('.mp-try')`, 3000);
      const still = await pg.fev(`document.getAnimations().filter(function (a) { return a.playState === 'running'; }).length`);
      const wired = await pg.ev(`window.v4studio.tryMotion(${J(eid)})`); // 取り違えを直した口: studio.tryMotion が本当に送れる
      let peak = 0;
      const t0 = Date.now();
      while (Date.now() - t0 < 1500) { const n = await pg.fev(`document.getElementById('root').getAnimations({ subtree: true }).filter(function (a) { return a.playState === 'running'; }).length`); if (n > peak) peak = n; if (peak >= 1 && Date.now() - t0 > 300) break; await sleep(40); }
      const ended = await pg.waitFor(`document.documentElement.hasAttribute('data-still')`, 6000, true);
      tryRes[name] = { 試す前: still, studioの口: wired, 試す間の最大: peak, 終わると止まる: ended };
    };
    for (const pid of ['kitSpinner', 'kitLoader', 'kitWeather']) await tryOne(pid, placed[pid]);
    // 背景の動き・文字の動きは、当ててから
    for (const [mid, eid] of [['kitBackdrop', 'e5'], ['kitTextFx', 'e3']]) {
      await pg.ev(`window.v4studio.select(${J(eid)})`);
      await clickCard(pg, mid);
      await pg.waitFor(`window.__M.isOn(window.__find(${J(eid)}), ${J(mid)})`, 3000);
      await settle(pg);
      await tryOne(mid, eid);
      await pg.ev(`document.querySelector('${sec(mid)} .mp-remove').click()`);
    }
    R.試す = tryRes;
    const moving = Object.entries(tryRes).filter(([, v]) => v.試す間の最大 >= 1).map(([k]) => k);
    const stuck = Object.entries(tryRes).filter(([, v]) => v.試す前 !== 0 || v.終わると止まる !== true || v.studioの口 !== true).map(([k]) => k);
    ok('V4-W5 ▶: 回る印・待つ印・天気・背景の動き・文字の動きが、試している間だけ窓の中で動き、終わると止まる・studio.tryMotion が本当に送れる', moving.length === Object.keys(tryRes).length && stuck.length === 0, { 動いた: moving, 動かない・止まらない: stuck, 全部: tryRes });

    await pg.ev(`window.v4studio.select(null)`);
    await pg.ev(`window.scrollTo(0, 0)`);
    // 3 枚目: スマホの幅(390)の見え方(窓の幅を「スマホ」にして撮る。メニューは細い幅で見出しの形)
    await pg.ev(`window.v4studio.setWidth('phone')`);
    await settle(pg);
    await sleep(600);
    const phone = await inFrame(pg, placed.kitMenu);
    const phoneSum = await pg.fev(`(function () { var s = document.querySelector('.${cls(placed.kitMenu)} summary'); if (!s) return 0; var r = s.getBoundingClientRect(); return Math.round(r.height); })()`);
    R.スマホ幅 = { メニュー: phone, 見出しの高さ: phoneSum };
    await pg.shot(path.join(SHOT, 'shot3-parts-phone-390.png'));
    await pg.ev(`window.v4studio.setWidth('pc')`);
    await settle(pg);
    await badSamples(pg);
    const mine = pg.errors.filter((e) => e.startsWith('例外'));
    ok('V4-W5 親の画面の例外 0', mine.length === 0, { エラー: mine.slice(0, 4), 記録の数: pg.errors.length });
    await pg.close();
  } finally {
    if (br) await closeBrowser(br);
    await app.stop();
  }
}
async function finish(code) {
  fs.writeFileSync(path.join(ROOT, '出力', '_tmp', 'v4-kits-canvas-result.json'), JSON.stringify(R, null, 2));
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
