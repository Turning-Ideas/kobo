// public/v4/pv-frame.js : プレビューの枠(親の側。設計書 第 4 版 書き戻し 2 の 10-2。単位 Z6)
// 素の ES module。import しただけでは画面に触れない(手紙の確かめは Node の試験で動かせる)。押す所・幅の切りかえは、ここには無い(次の単位)。
//
// 口:
//   createPvFrame({ host, notify, memory, device }) -> pv   枠を作る(host = 入れ物の要素。枠は入れ物いっぱいに広がる。device = 'pc' | 'tablet' | 'phone'。省くと 'pc')
//   pv.show(plan, page?) -> bool                       中身を渡す(plan = planExport の結果の Map。page = 出すページのファイル名。省くと今のページのまま)
//   pv.setDevice(kind) -> bool / pv.device()           機械の種類を枠へ知らせる(枠は作り直さない。スマホ・タブレットの間は、枠の中のスクロールバーが幅を取らない)
//   pv.page() / pv.pages() / pv.scroll()               今のページ・ページの一覧・今のページのスクロール {x, y}
//   pv.memory()                                        覚えている物 { page, scrolls }(作り直した枠へ createPvFrame の memory で渡すと、同じ所へ戻る)
//   pv.on(fn) -> off                                   fn({type:'shown', page} | {type:'page', page} | {type:'out'} | {type:'form'} | {type:'fail'} | {type:'esc'})
//   pv.state()                                         数えた物(試験用)
//   pv.destroy()                                       片づける(枠を外し、見張りを外す)
//
// 作り(10-2): 渡すたびに、新しい枠(sandbox="allow-scripts" の /pv.html#合言葉)を前の枠の上に見えない形で作り、
//   出た(shown)と知らせが来たら、前の枠と入れかえる。だから、直しても画面が白くならない。スクロールは親が覚えて、新しい枠に渡す。
//   出る前に次の中身が来たら、作りかけの枠は捨てる(作り直しを重ねない)。
// 守り(今の窓 canvas.js と同じ考え方):
//   - 合言葉は読み込みごとに作る。window に来る手紙は、作りかけの枠から来た・出どころが null・合言葉が合う・管が 1 つ付いた ready だけ受ける。
//   - あとの手紙(shown・link・scroll・esc)は、その管でだけ受ける。形の合わない物は捨てる。枠→親の手紙は、ready と合わせて、この 5 種類だけ。
//   - 親→枠は files の 1 通(サイトの中身と絵と機械の種類だけ。秘密は入れない)と、機械の種類だけの dev。'*' 宛ての送り口は無い。
//   - 枠から来た値は「ページを切りかえる・スクロールを覚える・Esc を押したと知らせる」にしか使わない(サイトの形へは入れない)。
// Esc: 枠の中をクリックしたあとは、キーが枠の中へ行く。枠の係が Escape だけを esc で知らせ、聞く側(pv-panel.js)が全画面から戻す。
// リンク: サイトの中のページは、親がそのページに切りかえる。外へのリンクとフォームの送信は動かさず、知らせを出す。
import { makeToken } from '../canvas.js';
import { NOTICES } from './words.mjs';

export const PV_URL = '/pv.html';
export const SHOWN_WAIT_MS = 8000; // 作りかけの枠が、この間に出なければ捨てる
export const MAX_HREF = 2000;
export const MAX_SCROLL = 10000000;
const TOKEN_RE = /^[0-9a-f]{32}$/;
const PAGE_RE = /^[a-z0-9-]{1,60}\.html$/;
const HASH_RE = /^[A-Za-z0-9_-]{1,80}$/;
const MAX_LOG = 20;
const TEXT_EXT = /\.(html|css)$/;

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype;
const isInt = (v, a, b) => typeof v === 'number' && Number.isInteger(v) && v >= a && v <= b;
const FROM_PV = {
  ready: { keys: ['code'], ok: (m) => typeof m.code === 'string' && TOKEN_RE.test(m.code) },
  shown: { keys: ['page'], ok: (m) => typeof m.page === 'string' && PAGE_RE.test(m.page) },
  link: { keys: ['href', 'form'], ok: (m) => typeof m.href === 'string' && m.href.length <= MAX_HREF && typeof m.form === 'boolean' },
  scroll: { keys: ['x', 'y'], ok: (m) => isInt(m.x, 0, MAX_SCROLL) && isInt(m.y, 0, MAX_SCROLL) },
  esc: { keys: [], ok: () => true },
};
export const FROM_PV_KINDS = Object.freeze(Object.keys(FROM_PV));
export const PV_DEVICES = Object.freeze(['pc', 'tablet', 'phone']);

// 手紙の形の確かめ。戻り {ok:true, msg} か {ok:false, why}
function checkShape(m) {
  if (!isPlain(m) || typeof m.kind !== 'string') return { ok: false, why: 'shape' };
  if (!Object.prototype.hasOwnProperty.call(FROM_PV, m.kind)) return { ok: false, why: 'kind' };
  const spec = FROM_PV[m.kind];
  const keys = Object.keys(m);
  if (keys.length !== spec.keys.length + 1 || !spec.keys.every((k) => Object.prototype.hasOwnProperty.call(m, k))) return { ok: false, why: 'keys' };
  if (!spec.ok(m)) return { ok: false, why: 'value' };
  return { ok: true, msg: m };
}
const hasPort = (e) => !!(e && e.ports && e.ports.length === 1 && e.ports[0] && typeof e.ports[0].postMessage === 'function');

// window に来る手紙(ready だけ)。frameWin = 作りかけの枠の contentWindow、token = その枠の合言葉
export function checkFromPv(e, frameWin, token) {
  if (!e || !frameWin || e.source !== frameWin) return { ok: false, why: 'source' };
  if (e.origin !== 'null') return { ok: false, why: 'origin' };
  const r = checkShape(e.data);
  if (!r.ok) return r;
  if (r.msg.kind !== 'ready') return { ok: false, why: 'not-ready' };
  if (!hasPort(e)) return { ok: false, why: 'port' };
  if (typeof token !== 'string' || !TOKEN_RE.test(token) || r.msg.code !== token) return { ok: false, why: 'token' };
  return r;
}
// 管から来る手紙(ready 以外)
export function checkFromPvPort(data) {
  const r = checkShape(data);
  if (!r.ok) return r;
  if (r.msg.kind === 'ready') return { ok: false, why: 'ready-in-port' };
  return r;
}

// リンクの行き先を見る。サイトの中のページなら { page, hash }、ほかは null(外へのリンク)
export function resolveLink(href, pages) {
  if (typeof href !== 'string' || href.length > MAX_HREF) return null;
  let h = href;
  let hash = '';
  const i = h.indexOf('#');
  if (i >= 0) { hash = h.slice(i + 1); h = h.slice(0, i); }
  if (h.startsWith('./')) h = h.slice(2);
  if (!PAGE_RE.test(h) || !Array.isArray(pages) || !pages.includes(h)) return null;
  return { page: h, hash: HASH_RE.test(hash) ? hash : '' };
}

// plan(Map<道, Uint8Array>)を、枠へ渡す形にする。HTML と CSS は字、ほかは Blob(渡す時に写しを作らない)
export function payloadOf(plan, { BlobCtor = globalThis.Blob } = {}) {
  const files = {};
  const pages = [];
  if (!plan || typeof plan.entries !== 'function') return { files, pages };
  const dec = new TextDecoder();
  for (const [name, data] of plan.entries()) {
    if (typeof name !== 'string') continue;
    if (TEXT_EXT.test(name)) files[name] = typeof data === 'string' ? data : dec.decode(data);
    else files[name] = typeof BlobCtor === 'function' ? new BlobCtor([data]) : data;
    if (PAGE_RE.test(name)) pages.push(name);
  }
  return { files, pages };
}

export function createPvFrame({ host, win, notify = () => {}, memory = null, device = 'pc', random, setTimer, clearTimer, waitMs = SHOWN_WAIT_MS } = {}) {
  if (!host) throw new Error('host');
  const doc = host.ownerDocument;
  const w = win || doc.defaultView;
  const later = setTimer || ((fn, ms) => w.setTimeout(fn, ms));
  const unlater = clearTimer || ((t) => w.clearTimeout(t));
  const st = { got: 0, dropped: 0, why: [], made: 0, shown: 0, failed: 0, discarded: 0 };
  const subs = new Set();
  const scrolls = new Map();
  let files = {};
  let pages = [];
  let page = memory && typeof memory.page === 'string' && PAGE_RE.test(memory.page) ? memory.page : null;
  if (memory && isPlain(memory.scrolls)) {
    for (const [k, v] of Object.entries(memory.scrolls)) if (PAGE_RE.test(k) && v && isInt(v.x, 0, MAX_SCROLL) && isInt(v.y, 0, MAX_SCROLL)) scrolls.set(k, { x: v.x, y: v.y });
  }
  let cur = null;  // 見えている枠 { frame, port, page }
  let next = null; // 作りかけの枠 { frame, port, page, token, timer, hash }
  let dead = false;
  let dev = PV_DEVICES.includes(device) ? device : 'pc';

  const emit = (ev) => { for (const fn of [...subs]) { try { fn(ev); } catch { /* 聞く側が止まっても続ける */ } } };
  const drop = (why) => { st.dropped++; if (st.why.length < MAX_LOG) st.why.push(why); };
  function closePort(p) {
    if (!p) return;
    try { p.onmessage = null; } catch { /* 何もしない */ }
    try { if (typeof p.close === 'function') p.close(); } catch { /* 何もしない */ }
  }
  function discard(entry) {
    if (!entry) return;
    if (entry.timer !== undefined && entry.timer !== null) unlater(entry.timer);
    closePort(entry.port);
    if (entry.frame.parentNode) entry.frame.parentNode.removeChild(entry.frame);
  }

  function start(target, hash = '') {
    if (next) { discard(next); next = null; st.discarded++; }
    const frame = doc.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.setAttribute('title', NOTICES.lblPv);
    frame.className = 'v4-pv-frame';
    frame.style.border = '0';
    frame.style.display = 'block';
    frame.style.width = '100%';
    frame.style.height = '100%';
    if (cur) { // 前の枠の上に、見えない形で重ねる(大きさは同じ。出たら入れかえる)
      if (w.getComputedStyle && w.getComputedStyle(host).position === 'static') host.style.position = 'relative';
      frame.style.position = 'absolute';
      frame.style.left = '0';
      frame.style.top = '0';
      frame.style.visibility = 'hidden';
    }
    const entry = { frame, port: null, page: target, token: makeToken(random), timer: null, hash };
    entry.timer = later(() => {
      if (next !== entry) return;
      next = null; st.failed++;
      discard(entry);
      emit({ type: 'fail' });
    }, waitMs);
    next = entry;
    st.made++;
    frame.src = `${PV_URL}#${entry.token}`;
    host.appendChild(frame);
  }

  function promote(entry) {
    unlater(entry.timer); entry.timer = null;
    const old = cur;
    cur = entry; next = null;
    entry.frame.style.position = '';
    entry.frame.style.left = '';
    entry.frame.style.top = '';
    entry.frame.style.visibility = '';
    if (old) discard(old);
    page = entry.page;
    st.shown++;
    emit({ type: 'shown', page });
  }

  function receive(entry, data) {
    if (dead || (entry !== cur && entry !== next)) { drop('old-port'); return; }
    st.got++;
    const r = checkFromPvPort(data);
    if (!r.ok) { drop(r.why); return; }
    const m = r.msg;
    if (m.kind === 'shown') {
      if (entry !== next || m.page !== entry.page) { drop('shown'); return; }
      promote(entry);
    } else if (m.kind === 'scroll') {
      if (entry !== cur) { drop('scroll'); return; }
      scrolls.set(entry.page, { x: m.x, y: m.y });
    } else if (m.kind === 'link') {
      if (entry !== cur) { drop('link'); return; }
      if (m.form) { notify(NOTICES.pvForm); emit({ type: 'form' }); return; }
      const to = resolveLink(m.href, pages);
      if (!to) { notify(NOTICES.pvOut); emit({ type: 'out' }); return; }
      scrolls.set(to.page, { x: 0, y: 0 }); // リンクで移った先は、上から見せる
      page = to.page;
      emit({ type: 'page', page });
      start(to.page, to.hash);
    } else if (m.kind === 'esc') {
      if (entry !== cur) { drop('esc'); return; }
      emit({ type: 'esc' });
    }
  }

  function handle(e) {
    if (dead) return;
    st.got++;
    if (!next) { drop('no-frame'); return; }
    const r = checkFromPv(e, next.frame.contentWindow, next.token);
    if (!r.ok) {
      drop(r.why);
      if (e && e.ports && e.source === next.frame.contentWindow) for (const p of Array.from(e.ports)) closePort(p);
      return;
    }
    if (next.port) { drop('second-ready'); closePort(e.ports[0]); return; }
    const entry = next;
    entry.port = e.ports[0];
    entry.port.onmessage = (pe) => receive(entry, pe && pe.data);
    const at = entry.hash ? { x: 0, y: 0 } : (scrolls.get(entry.page) || { x: 0, y: 0 });
    try { entry.port.postMessage({ kind: 'files', files, page: entry.page, x: at.x, y: at.y, hash: entry.hash, dev }); }
    catch { next = null; st.failed++; discard(entry); emit({ type: 'fail' }); }
  }
  w.addEventListener('message', handle);

  function show(plan, wantPage) {
    if (dead) return false;
    if (plan) { const p = payloadOf(plan); files = p.files; pages = p.pages; }
    if (!pages.length) return false;
    let target = typeof wantPage === 'string' && pages.includes(wantPage) ? wantPage : null;
    if (!target) target = page && pages.includes(page) ? page : pages[0];
    if (target !== page) emit({ type: 'page', page: target });
    page = target;
    start(target);
    return true;
  }

  // 機械の種類を変える。見えている枠と作りかけの枠(中身を渡したあと)へ、その場で知らせる。作りかけで、まだ渡していない枠は、files に入って行く
  function setDevice(kind) {
    if (dead || !PV_DEVICES.includes(kind)) return false;
    if (kind === dev) return true;
    dev = kind;
    for (const entry of [cur, next]) {
      if (!entry || !entry.port) continue;
      try { entry.port.postMessage({ kind: 'dev', dev }); } catch { /* 管が閉じた枠は、次の作り直しで直る */ }
    }
    return true;
  }

  return {
    show,
    setDevice,
    device: () => dev,
    page: () => page,
    pages: () => [...pages],
    scroll: () => ({ ...(scrolls.get(page) || { x: 0, y: 0 }) }),
    memory: () => ({ page, scrolls: Object.fromEntries([...scrolls].map(([k, v]) => [k, { ...v }])) }),
    on(fn) { subs.add(fn); return () => subs.delete(fn); },
    state: () => ({ ...st, why: [...st.why], ready: !!cur, waiting: !!next }),
    frame: () => (cur ? cur.frame : null),
    destroy() {
      if (dead) return;
      dead = true;
      w.removeEventListener('message', handle);
      discard(next); next = null;
      discard(cur); cur = null;
      subs.clear();
    },
  };
}
