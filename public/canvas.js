// canvas.js : 真ん中の窓(親の側。設計書 4-6・6-2 の単位 10)
// 素の ES module。import しただけでは画面に触れない(手紙の確かめと送り方は Node の試験で動かせる)。
//
// 窓 = iframe(sandbox="allow-scripts" だけ)。窓の中身は、親が render.mjs で作って手紙で渡す。
//   親→窓: page {rev, html, css, assets} / img {id, key, blob|null} / select {cls|null} / try {id}(その物の動きを 1 回だけ見せる)
//          font {key, family, weight, range, buf}(字の形の 1 枚。設計書 第 4 版 書き戻し 2 の 10-3・単位 Z4)
//   字の形: 窓の札は変えない(font-src は無いまま)。親が、同じ出どころから字のファイルを読み、中身(ArrayBuffer)を手紙で渡す。
//     窓は、その中身から字を作って足す(窓からは読みに行かない。道も url( も使わない)。送るのは、今のページに出てくる字が入った枚だけ。
//   【第 4 版・ネット版 N6(設計書 4-5 の 1)】親→窓・窓→親の手紙は、窓の JS が作った専用の管(MessageChannel)だけで送る。
//     窓は、合言葉つきの ready に管の片方を付けて親へ送る(これだけが window の message)。親は、合う ready についてきた管だけを持ち、
//     中身・絵・edit は、その管だけで送る('*' 宛ての送り口は無い)。窓の文書が入れかわると古い管は使えず、移った先は管を持たないので、手紙は届かない。
//   窓→親: ready / pick {cls|null} / size {h} / shown {rev, loaded, failed, removed}
//   第 4 版(設計書 2-7): 親→窓 edit {cls, token} / 窓→親 rects {rev, seq, items}・text {cls, token, 字}。窓が数えていない読み込みで移ったら、親が入れ直す(3 回目で止める)
// 守り(4-6 の 6): 親は、送り主が窓・出どころが 'null'・種類が一覧の中・値の形が合う手紙だけ受ける。
//   窓から来た値は「選ぶ」にしか使わない(site.json へは入れない)。親→窓の手紙に秘密を入れない(サイトの中身と絵だけ)。
// 絵: 親が口(kuchi.imageBlob)で Blob を取って手紙で渡し、窓の中で blob: にする(窓からは読みに行かない。fetch は直に書かない)。

import { renderPage, renderCss } from './shared/render.mjs';
import { usedFonts } from './shared/render.mjs'; // 字の形(Z4)。上の 1 行は、試験 R17-3 が字のまま見るので変えない
import { prefetchFonts, fontSheetsFrom } from './core/export-core.mjs';
import { walkElements } from './shared/model.mjs';
import { imageBlob as kuchiImageBlob, fontBytes as kuchiFontBytes } from './shared/kuchi.mjs';
import { WIRE_CSS } from './shared/wire-css.mjs';

export const FRAME_URL = '/canvas.html';
export const MIN_FRAME_H = 240;
export const MAX_FRAME_H = 100000;
export const MAX_BLOB = 10 * 1024 * 1024 + 4096;
const MAX_HTML = 3000000;
const IMG_TYPE = /^image\/(png|jpeg|webp|gif)$/;
const CLS_RE = /^e(\d{1,12}|-[A-Za-z0-9]{1,12})$/;
const MAX_LOG = 20; // 捨てた理由・出るまで の記録の上限
const MAX_ERR = 200; // エラーの文の上限(字)
export const MAX_RECTS = 310; // 測る手紙の物の数の上限
export const MAX_COORD = 100000; // 測る手紙の数の範囲(±)
export const MAX_TEXT = 2000; // 字の手紙の字数の上限
export const MAX_MOVES = 3; // 数えていない読み込みが「続けて」これだけ起きたら、入れ直さず止める
const CALM_MS = 10000; // 合う ready を受けた窓が、この間、移らなければ「続けて」を数え直す
export const READY_WAIT_MS = 5000; // 窓の道を入れてから、合言葉の合う ready がこの間に来なければ、窓が移ったと数える
const TOKEN_RE = /^[0-9a-f]{32}$/;

export const NOTES = Object.freeze({
  starting: '見たままの画面を準備しています',
  noFrame: '見たままの画面を出せませんでした。ページを開き直してください',
  cannotRender: 'このページを、まだ表示できません。ページの形に問題があります。開き直してください',
  empty: 'このページには、まだ何もありません。',
  tooBig: 'このページは大きすぎて、見たままの画面に出せません',
  stopped: '見たままの画面の窓が、思わぬ所へ移ったので、窓を止めました。ページを開き直してください',
  reduce: '「動きを減らす」設定なので、試しに動かしません(書き出したサイトでも、この設定の人には動かず、最初から見えます)',
});
const TRY_ID = /^[A-Za-z0-9]{1,12}$/;
const TRY_HOLD_MS = 2500; // 「試しに動かす」を送ってから、この間は、ドラッグを始めない

// 要素の id <-> 窓の中の印(render.mjs の toClass と同じ決まり)
export const classOf = (id) => (/^e[0-9]+$/.test(id) ? id : `e-${id}`);
export function idFromClass(cls) {
  if (typeof cls !== 'string' || !CLS_RE.test(cls)) return null;
  return /^e[0-9]+$/.test(cls) ? cls : cls.slice(2);
}

// ---------- 窓からの手紙の確かめ(Node でも動く) ----------
const isInt = (v, a, b) => typeof v === 'number' && Number.isInteger(v) && v >= a && v <= b;
const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v) && v >= -MAX_COORD && v <= MAX_COORD;
const rectsOk = (m) => isInt(m.rev, 0, 1e9) && isInt(m.seq, 0, 1e9) && Array.isArray(m.items) && m.items.length <= MAX_RECTS
  && m.items.every((it) => Array.isArray(it) && it.length === 5 && typeof it[0] === 'string' && CLS_RE.test(it[0]) && it.slice(1).every(isNum));
const FROM_FRAME = {
  ready: { keys: ['code'], ok: (m) => typeof m.code === 'string' && TOKEN_RE.test(m.code) }, // code = 親が窓の道(#合言葉)に付けた合言葉(窓が写して返す)。合言葉の無い ready は必ず捨てる(W25。古い形は無くした)
  pick: { keys: ['cls'], ok: (m) => m.cls === null || (typeof m.cls === 'string' && CLS_RE.test(m.cls)) },
  size: { keys: ['h'], ok: (m) => isInt(m.h, 0, MAX_FRAME_H) },
  shown: {
    keys: ['rev', 'loaded', 'failed', 'removed'],
    ok: (m) => isInt(m.rev, 0, 1e9) && isInt(m.loaded, 0, 500) && isInt(m.failed, 0, 500) && isInt(m.removed, 0, 1e6),
  },
  rects: { keys: ['rev', 'seq', 'items'], ok: rectsOk },
  text: {
    keys: ['cls', 'token', '字'],
    ok: (m) => typeof m.cls === 'string' && CLS_RE.test(m.cls) && typeof m.token === 'string' && TOKEN_RE.test(m.token) && typeof m['字'] === 'string' && m['字'].length <= MAX_TEXT,
  },
};

// token は毎回、暗号用の乱数(crypto.getRandomValues)で作る。random(n) は n 個の 0〜255 を返す(試験では差しかえる)
export function makeToken(random = (n) => globalThis.crypto.getRandomValues(new Uint8Array(n))) {
  return Array.from(random(16), (b) => (b & 255).toString(16).padStart(2, '0')).join('');
}
export const FROM_FRAME_KINDS = Object.freeze(Object.keys(FROM_FRAME));

// 手紙の形の確かめ(window から来た ready も、管から来た物も同じ表)。戻り {ok:true, msg} か {ok:false, 理由}
function checkShape(m) {
  if (!isPlain(m) || typeof m.kind !== 'string') return { ok: false, 理由: '形が違う' };
  if (!Object.prototype.hasOwnProperty.call(FROM_FRAME, m.kind)) return { ok: false, 理由: '知らない種類' };
  const spec = FROM_FRAME[m.kind];
  if (!Object.keys(m).every((k) => k === 'kind' || spec.keys.includes(k) || (spec.optional || []).includes(k))) return { ok: false, 理由: '余計な項目' };
  if (!spec.keys.every((k) => Object.prototype.hasOwnProperty.call(m, k))) return { ok: false, 理由: '足りない項目' };
  if (!spec.ok(m)) return { ok: false, 理由: '値が範囲の外' };
  return { ok: true, msg: m };
}
const hasPort = (e) => e && e.ports && e.ports.length === 1 && e.ports[0] !== null && typeof e.ports[0] === 'object' && typeof e.ports[0].postMessage === 'function';

// window の message に来る手紙は ready だけ(管を付けた物)。e = {source, origin, data, ports}。frameWin = 窓の contentWindow
export function checkFromFrame(e, frameWin) {
  if (!e || !frameWin || e.source !== frameWin) return { ok: false, 理由: '送り主が窓ではない' };
  if (e.origin !== 'null') return { ok: false, 理由: '出どころが null ではない' };
  const r = checkShape(e.data);
  if (!r.ok) return r;
  if (r.msg.kind !== 'ready') return { ok: false, 理由: '管の外の手紙' }; // ready 以外は、管でしか受けない(移った先の窓は管を持たない)
  if (!hasPort(e)) return { ok: false, 理由: '管が無い' };
  return r;
}
// 管から来る手紙(ready 以外)の形の確かめ。送り主の確かめは、持っている管そのもの(createCanvas の receive)
export function checkFromPort(data) {
  const r = checkShape(data);
  if (!r.ok) return r;
  if (r.msg.kind === 'ready') return { ok: false, 理由: '管の中の ready' };
  return r;
}

// ---------- 窓の動き ----------
// ui = { size(h), layout(), note(text|null) }(画面の部分。試験では差しかえる)
// onText(id, 字) = 字の手紙を受けた時(親で model の確かめを通してから入れる)。窓が移ったら、いつも入れ直す(合言葉つき。入れ直さない形は無くした=W25・安全点検 中-1)
export const MAX_FONT_SHEET = 2 * 1024 * 1024; // 字の形の 1 枚の上限(日本語は 16 の束にした。いちばん大きい束で 約 0.35MB。設計書_字の束.md)
export function createCanvas({ 工房, frame, win, ui, fontBytes = async () => ({ ok: false, status: 0, body: null }), imageBlob = async () => ({ ok: false, status: 0, body: null }), now = () => Date.now(), setTimer = setTimeout, startWait = 6000, onText = () => {}, random, 空の知らせ = true }) {
  const st = { 窓の出どころ: null, 受けた手紙: 0, 捨てた手紙: 0, 捨てた理由: [], 選んだ数: 0, 描いた数: 0, 準備できた: false, 描けなかった: null, 最後の知らせ: null, 出るまで: [], 絵の失敗: 0, 測りの数: 0, 最後の測り: null, 字を受けた: 0, 窓の移り: 0, 入れ直し: 0, 窓を止めた: false };
  let rev = 0;
  let pending = null; // 直前に送った edit {cls, token}
  const usedTokens = new Set();
  let lastSeq = -1;
  let expectedLoads = 0; // 親が窓の道を入れた読み込みの数(まだ load が来ていない分)
  let nonce = null; // 今の読み込みの合言葉(使い捨て。窓の道を入れるたびに作り直す)
  let nonceOn = false;
  let readyGen = 0;
  let moves = 0; // 数えていない読み込みが続けて起きた数
  let calmGen = 0;
  let stopped = false;
  let tryUntil = 0;
  let queued = false;
  let ready = false;
  let port = null; // 今の窓の管(合う ready についてきた物)。窓が入れかわると捨てる
  let hStatic = MIN_FRAME_H;
  const sentAt = new Map(); // rev -> 送った時刻
  const windowHas = new Map(); // 絵の id -> 窓が持っている key
  const blobCache = new Map(); // 'id|key' -> Blob
  let wanted = {}; // いまのページの 絵の id -> key
  const fontSent = new Set(); // この窓に送った字の枚(道)。窓が入れかわると空にする
  const fontCache = new Map(); // 字の道 -> Uint8Array(中身は変わらないので、持ったままにする)
  let fontGen = 0;

  // 親→窓の送り口は、ここだけ。合う ready についてきた専用の管にだけ送る(window へは送らない。星印宛ても無い)。管の無い間・窓が入れかわったあとは、何も送らない
  function toFrame(msg) {
    if (!ready || !port) return false;
    try { port.postMessage(msg); } catch { return false; }
    return true;
  }
  function closePort(p) {
    if (!p) return;
    try { p.onmessage = null; } catch { /* 何もしない */ }
    try { if (typeof p.close === 'function') p.close(); } catch { /* 何もしない */ }
  }

  function currentSelectionMsg() {
    const s = 工房.選んでいる要素();
    return { kind: 'select', cls: s ? classOf(s) : null };
  }

  function existsInPage(id) {
    const site = 工房.状態を読む();
    const pid = 工房.今のページ();
    const page = site && Array.isArray(site.ページ) ? site.ページ.find((p) => p && p.id === pid) : null;
    if (!page) return false;
    let found = false;
    walkElements(page.中身, (el) => { if (el.id === id) found = true; });
    return found;
  }

  async function loadImage(site, a) {
    const key = a.ファイル;
    const ck = `${a.id}|${key}`;
    let blob = blobCache.get(ck) || null;
    if (!blob) {
      try {
        const r = await imageBlob(site.id, key);
        const b = r && r.ok ? r.body : null;
        if (b && IMG_TYPE.test(b.type) && b.size <= MAX_BLOB) blob = b;
      } catch { blob = null; }
      if (blob) blobCache.set(ck, blob);
    }
    if (wanted[a.id] !== key) return; // もう要らない絵(ページが変わった)
    if (windowHas.get(a.id) === key) return;
    if (!blob) st.絵の失敗++;
    windowHas.set(a.id, key);
    toFrame({ kind: 'img', id: a.id, key, blob });
  }

  // 字の形: 今のページに出てくる字が入った枚だけを読み、まだ送っていない枚を窓へ渡す(字を使わないサイトは、何もしない)
  async function loadFonts(site, html, css) {
    let used = [];
    try { used = usedFonts(site); } catch { used = []; }
    if (!used.length) return;
    const my = ++fontGen;
    const rendered = { files: { 'page.html': html, 'style.css': css }, 使う字: used };
    try {
      const read = await prefetchFonts({
        rendered,
        cache: fontCache,
        fetchFont: async (rel) => { const r = await fontBytes(rel); return r && r.ok && r.body instanceof Uint8Array && r.body.length <= MAX_FONT_SHEET ? r.body : null; },
      });
      if (my !== fontGen) return; // あとから描き直した方に任せる
      for (const s of fontSheetsFrom(rendered, read)) {
        if (fontSent.has(s.元)) continue;
        const b = read(s.元);
        if (!b) continue;
        const weight = s.太さ.length > 1 ? `${Math.min(...s.太さ)} ${Math.max(...s.太さ)}` : String(s.太さ[0]);
        const buf = b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
        if (toFrame({ kind: 'font', key: s.元, family: s.名前, weight, range: s.範囲, buf })) { fontSent.add(s.元); st.字の枚 = fontSent.size; }
      }
    } catch { /* 字が出せなくても、窓は止めない(予備の字で出る) */ }
  }

  function renderNow() {
    const site = 工房.状態を読む();
    if (!site) return;
    let r;
    let css;
    try {
      r = renderPage(site, 工房.今のページ(), { mode: 'canvas' });
      css = renderCss(site);
      if (typeof 工房.下がき === 'function' && 工房.下がき()) css += '\n' + WIRE_CSS; // ワイヤーフレームの表示(第 4 版 10 章。窓の中だけ。サイトの値は変えない)
    } catch (err) {
      ui.note(NOTES.cannotRender); st.描けなかった = String((err && err.message) || '').slice(0, MAX_ERR);
      return;
    }
    if (r.html.length > MAX_HTML) { ui.note(NOTES.tooBig); return; }
    const page = site.ページ.find((p) => p.id === 工房.今のページ());
    ui.note(空の知らせ && page && Array.isArray(page.中身.子) && page.中身.子.length === 0 ? NOTES.empty : null);
    rev += 1;
    pending = null; // 描き直すと、窓は書きかえ中の物を捨てる。親の edit の待ちも捨てる
    wanted = {};
    for (const a of r.使う絵) wanted[a.id] = a.ファイル;
    // 古い絵の入れものを片づける(窓が持っていない物は、あとで送り直す)
    for (const id of [...windowHas.keys()]) if (wanted[id] === undefined) windowHas.delete(id);
    for (const k of [...blobCache.keys()]) { const [id, ...f] = k.split('|'); if (wanted[id] !== f.join('|')) blobCache.delete(k); }
    sentAt.set(rev, now());
    if (sentAt.size > 20) sentAt.delete(sentAt.keys().next().value);
    toFrame({ kind: 'page', rev, html: r.html, css, assets: wanted });
    toFrame(currentSelectionMsg());
    st.描いた数++;
    for (const a of r.使う絵) loadImage(site, a);
    loadFonts(site, r.html, css);
  }

  function schedule() {
    if (!ready || queued) return;
    queued = true;
    queueMicrotask(() => { queued = false; renderNow(); });
  }

  // 「試しに動かす」: 窓へ {kind:'try', id} を 1 通だけ送る。動かすのは窓の中(canvas-agent.js)。戻り true=送った
  let noteTimer = null;
  function tryMotion(id) {
    if (typeof id !== 'string' || !TRY_ID.test(id) || !ready || !existsInPage(id)) return false;
    let reduce = false;
    try { reduce = !!(win.matchMedia && win.matchMedia('(prefers-reduced-motion: reduce)').matches); } catch { reduce = false; }
    if (reduce) {
      ui.note(NOTES.reduce);
      if (noteTimer !== null) clearTimeout(noteTimer);
      noteTimer = setTimer(() => { noteTimer = null; ui.note(null); }, 5000);
      return false;
    }
    const sent = toFrame({ kind: 'try', id });
    if (sent) tryUntil = now() + TRY_HOLD_MS;
    return sent;
  }

  // 窓の道を入れる口は、ここだけ。入れるたびに「自分が入れた読み込み」を 1 つ数える(来た load がこの数に入らなければ、窓が自分で移った)
  // 窓の道には、読み込みごとに使い捨ての合言葉を作り、/canvas.html#合言葉 で開く。窓の JS が ready に写して返す(合わない ready は捨てる)。
  // 合う ready が READY_WAIT_MS の間に来なければ、窓が移ったと数える(移った先が load を終えない形でも、3 回で止まる)
  function loadFrame(url = FRAME_URL) {
    expectedLoads = 1; // 前の読み込みが終わる前に入れかえると、前の分の load は来ない。だから足さず 1 にする
    if (url === FRAME_URL) {
      nonce = makeToken(random); nonceOn = true;
      hide(true); // 合う ready が来るまで、窓は見せない(移った先の中身を見せない)
      armReadyWait();
      frame.src = `${FRAME_URL}#${nonce}`;
    } else {
      nonce = null; nonceOn = false; readyGen++;
      frame.src = url;
    }
  }
  function hide(on) { if (typeof ui.hide === 'function') ui.hide(on); }
  function armReadyWait() {
    const g = ++readyGen;
    const t = setTimer(() => {
      if (g !== readyGen || stopped || ready) return;
      if (expectedLoads > 0) { armReadyWait(); return; } // 自分が入れた読み込みが、まだ終わっていない
      readyGen++;
      countMove();
    }, READY_WAIT_MS);
    if (t && typeof t.unref === 'function') t.unref();
  }
  // 窓が(自分が入れていない所へ)移った。続けて MAX_MOVES 回目は入れ直さず、窓を止める
  function countMove() {
    st.窓の移り++;
    calmGen++;
    moves++;
    if (moves >= MAX_MOVES) {
      stopped = true; st.窓を止めた = true;
      ui.note(NOTES.stopped);
      if (typeof ui.stop === 'function') ui.stop(true);
      loadFrame('about:blank'); // 中身の無い窓に置く(手紙は受けない・送らない)
      return;
    }
    st.入れ直し++;
    loadFrame();
  }
  function resetWindowState() {
    ready = false; st.準備できた = false;
    closePort(port); port = null; // 古い管は使えない
    if (!stopped) hide(true);
    windowHas.clear(); sentAt.clear(); fontSent.clear();
    pending = null; usedTokens.clear(); // 使っていない token を全部捨てる
    lastSeq = -1; st.最後の測り = null;
  }

  // 親だけが知っている状態を見る確かめ(形の確かめは checkFromFrame)。捨てる理由を返す。通れば null
  function lateCheck(m) {
    if (m.kind === 'ready') {
      if (expectedLoads > 0) return '入れ直しの読み込み中';
      if (!nonceOn || typeof m.code !== 'string' || m.code !== nonce) return '合言葉が違う'; // 合言葉の無い ready・合言葉を作る前の ready は、いつも捨てる
    } else if (m.kind === 'rects') {
      if (!ready) return '準備できていない';
      if (m.rev !== rev) return '古いページの測り';
      if (m.seq <= lastSeq) return '古い測り(seq)';
    } else if (m.kind === 'text') {
      if (usedTokens.has(m.token)) return 'token は使い済み';
      if (!pending) return '直前の edit が無い';
      if (m.token !== pending.token) return 'token が違う';
      if (m.cls !== pending.cls) return 'cls が違う';
      if (!ready) return '準備できていない';
      const id = idFromClass(m.cls);
      if (id === null || !existsInPage(id)) return 'ページにない物';
    }
    return null;
  }

  function drop(理由) { st.捨てた手紙++; if (st.捨てた理由.length < MAX_LOG) st.捨てた理由.push(理由); }
  // window の message: 受けるのは、管を付けた合言葉つきの ready だけ
  function handle(e) {
    if (stopped) { drop('窓を止めた'); if (e && e.ports) for (const p of Array.from(e.ports)) closePort(p); return; }
    const r = checkFromFrame(e, frame.contentWindow);
    if (!r.ok) { drop(r.理由); if (e && e.ports && e.source === frame.contentWindow) for (const p of Array.from(e.ports)) closePort(p); return; }
    const late = lateCheck(r.msg);
    if (late !== null) {
      drop(late);
      closePort(e.ports[0]);
      // 準備できた窓のあとに、合言葉の違う ready が来た=今の窓は、自分が入れた窓ではない。手紙を止め、合う ready を待つ(待ちを延ばさない)
      if (late === '合言葉が違う' && ready) { resetWindowState(); ui.note(NOTES.starting); armReadyWait(); }
      return;
    }
    closePort(port);
    port = e.ports[0];
    const mine = port;
    port.onmessage = (pe) => receive(mine, pe && pe.data);
    st.窓の出どころ = e.origin;
    accept(r.msg);
  }
  // 管の手紙: 今の管からだけ受ける(入れかわる前の窓の管・知らない管は、捨てる)
  function receive(from, data) {
    if (stopped) { drop('窓を止めた'); return; }
    if (from !== port || !ready) { drop('古い管'); return; }
    const r = checkFromPort(data);
    if (!r.ok) { drop(r.理由); return; }
    const late = lateCheck(r.msg);
    if (late !== null) { drop(late); return; }
    st.受けた手紙++;
    accept(r.msg);
  }
  function accept(m) {
    if (m.kind === 'ready') st.受けた手紙++;
    if (m.kind === 'ready') {
      ready = true; st.準備できた = true;
      hide(false); // 合う ready が来た: 窓を見せる
      readyGen++; // 合う ready が来た: 待ちの見張りは止める
      windowHas.clear(); // 窓が作り直された時は、絵も送り直す
      fontSent.clear(); // 字の形も送り直す
      ui.note(null);
      if (moves > 0) { // 合う ready を受けた窓が、しばらく移らなければ、「続けて」を数え直す
        const g = ++calmGen;
        const t = setTimer(() => { if (g === calmGen) moves = 0; }, CALM_MS);
        if (t && typeof t.unref === 'function') t.unref();
      }
      renderNow();
    } else if (m.kind === 'rects') {
      lastSeq = m.seq;
      st.測りの数++;
      st.最後の測り = { rev: m.rev, seq: m.seq, items: m.items };
    } else if (m.kind === 'text') {
      const id = idFromClass(m.cls);
      usedTokens.add(m.token);
      if (usedTokens.size > 50) usedTokens.delete(usedTokens.values().next().value);
      pending = null; // 1 回だけ
      st.字を受けた++;
      onText(id, m['字']);
    } else if (m.kind === 'pick') {
      if (m.cls === null) { 工房.選ぶ(null); st.選んだ数++; return; }
      const id = idFromClass(m.cls);
      if (id !== null && existsInPage(id)) { 工房.選ぶ(id); st.選んだ数++; } else { st.捨てた手紙++; if (st.捨てた理由.length < MAX_LOG) st.捨てた理由.push('ページにない物'); }
    } else if (m.kind === 'size') {
      hStatic = Math.max(MIN_FRAME_H, m.h);
      ui.size(hStatic);
    } else if (m.kind === 'shown') {
      st.最後の知らせ = { rev: m.rev, 絵: m.loaded, 絵の失敗: m.failed, 消した数: m.removed };
      if (sentAt.has(m.rev) && st.出るまで.length < MAX_LOG) st.出るまで.push({ rev: m.rev, ms: Math.round((now() - sentAt.get(m.rev)) * 10) / 10, 絵: m.loaded });
    }
  }

  // 字を直す: 窓へ {kind:'edit', cls, token} を送る。token は毎回作る乱数。直前の 1 通だけが有効(前の token は捨てる)。戻り true=送った
  function startEdit(id) {
    if (typeof id !== 'string' || !TRY_ID.test(id) || !ready || stopped || !existsInPage(id)) return false;
    const next = { cls: classOf(id), token: makeToken(random) };
    pending = next;
    if (!toFrame({ kind: 'edit', cls: next.cls, token: next.token })) { pending = null; return false; }
    return true;
  }
  function cancelEdit() { pending = null; }

  // 古い数を使わない: 送ったページ(rev)と同じ rev の、いちばん新しい測りだけ。rev が違う間は null
  function latestRects() {
    const r = st.最後の測り;
    return ready && r && r.rev === rev ? r : null;
  }

  // 窓が別のページに入れかわった時(iframe の load のたび)は、準備できていない所に戻す。
  // 窓の JS は、ページが読み終わってから ready を送る(canvas-agent.js)ので、新しい ready は、この load のあとに来る。
  // 数えていない読み込み(窓が自分で別の所へ移った)は、すぐ「準備できていない」に戻し、窓の道を入れ直す。続けて MAX_MOVES 回起きたら入れ直さず、窓を止める。
  function onFrameLoad() {
    const mine = expectedLoads > 0;
    if (mine) expectedLoads = 0;
    resetWindowState();
    if (stopped) return; // 止めたあとは、「窓を止めました」を出したままにする
    ui.note(NOTES.starting);
    if (mine) return;
    countMove();
  }
  if (typeof frame.addEventListener === 'function') frame.addEventListener('load', onFrameLoad);
  win.addEventListener('message', handle);
  const off = 工房.変わったら((ev) => {
    if (ev.種類 === '形' || ev.種類 === 'ページ') schedule();
    else if (ev.種類 === '選び') { if (ready) toFrame(currentSelectionMsg()); } else if (ev.種類 === '幅') ui.layout();
  });
  const wait = setTimer(() => { if (!ready) ui.note(NOTES.noFrame); }, startWait);

  return {
    handle, 管から受ける: receive, 今の管: () => port, renderNow, schedule, 試す: tryMotion, 状態: () => st,
    窓を入れる: () => loadFrame(), 編集を始める: startEdit, 編集を取り消す: cancelEdit, 測り: latestRects,
    試し中: () => tryUntil > now(), ドラッグできる: () => ready && !stopped && latestRects() !== null && tryUntil <= now(),
    高さ: () => hStatic,
    dispose() { off(); win.removeEventListener('message', handle); if (typeof frame.removeEventListener === 'function') frame.removeEventListener('load', onFrameLoad); if (wait && typeof wait.unref === 'function') wait.unref(); },
  };
}

// ---------- 画面に出す(ブラウザだけ) ----------
// opts.空の知らせ=false で、空のページの黄色い帯を出さない(第 4 版の親は、空のページに大きな「+」を出すので渡す)。何も渡さない今の画面は今までどおり出す。
// 窓が自分で移った時は、いつも親が入れ直す(合言葉つき)。入れ直さない古い形は、入れかえ(W25)で無くした
export function mountCanvas(工房, stage, doc = document, win = window, opts = {}) {
  stage.textContent = '';
  stage.classList.add('has-canvas');
  const note = doc.createElement('p');
  note.className = 'canvas-note';
  note.setAttribute('role', 'status');
  const box = doc.createElement('div');
  box.className = 'canvas-box';
  const frame = doc.createElement('iframe');
  frame.className = 'canvas-frame';
  frame.setAttribute('sandbox', 'allow-scripts'); // これだけ(4-6 の 1)
  frame.setAttribute('title', '作っているページを、見たままに出す窓');
  let h = MIN_FRAME_H;
  const ui = {
    size(next) { h = next; ui.layout(); },
    layout() {
      const w = 工房.今の幅();
      frame.style.width = `${w.幅}px`;
      frame.style.height = `${h}px`;
      frame.style.transform = w.縮め !== 1 ? `scale(${w.縮め})` : ''; // 1 より大きい縮め(作業スペースのズームイン。第 4 版 9-3)も効く
      box.style.width = `${Math.round(w.幅 * w.縮め)}px`;
      box.style.height = `${Math.round(h * w.縮め)}px`;
    },
    note(text) { note.textContent = text || ''; note.hidden = !text; },
    hide(on) { frame.style.visibility = on ? 'hidden' : ''; },
    stop(on) { frame.style.visibility = on ? 'hidden' : ''; box.style.background = on ? '#6b7280' : ''; }, // 窓を止めた時は、真ん中を灰色にする
  };
  ui.note(NOTES.starting);
  ui.layout();
  const canvas = createCanvas({ 工房, frame, win, ui, fontBytes: opts.fontBytes || kuchiFontBytes, imageBlob: opts.imageBlob || kuchiImageBlob, now: () => win.performance.now(), setTimer: (...a) => win.setTimeout(...a), onText: opts.onText, random: opts.random, 空の知らせ: opts.空の知らせ !== false });
  canvas.窓を入れる(); // 手紙の受け口を作ってから開く(入れた読み込みを数える。窓を置く前に入れる)
  box.append(frame);
  stage.append(note, box);
  return canvas;
}
