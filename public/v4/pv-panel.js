// public/v4/pv-panel.js : プレビューの画面(設計書 第 4 版 書き戻し 2 の 2-4・10-2。単位 Z7)
// 上の帯の「プレビュー」の押す所と、真ん中の窓の右に足す入れ物。枠そのものは pv-frame.js、中身(plan)は pv-plan.mjs が作る。
// コードに日本語を書かない(字は words.mjs。値の名前は \u の書き方)。innerHTML は使わない。
//
// 出し方(mode): 'side' = 真ん中の窓の右に並べる / 'full' = 編集の画面の上にかぶせて、プレビューだけ / 'off' = 閉じる
//   白い画面(編集の窓の iframe)は、DOM の中で動かさない(ミスの記録 B-43)。入れ物は .v4-body の中に、別に 1 つ足すだけ。
//   side と full の切りかえは、同じ入れ物の見た目(CSS)を変えるだけ。プレビューの枠も動かさない(読み込み直しにならない)。
// 機械(dev): 'pc' 1280 × 出せる高さいっぱい / 'tablet' 768 × 1024 / 'phone' 390 × 844。編集の幅の切りかえ(studio.width)とは別に持つ。
//   入る時は等倍。入らない時だけ縮める(枠の中の幅は、縮めても 1280・768・390 のまま)。
// 更新: studio.on の 'site' を受けて、0.3 秒 何も無ければ作り直す。作り直しの途中に次が来たら、前の結果は捨てて、もう一度作る。
//   閉じている間は、何も作らない(見張りは残るが、時計も plan も動かさない)。
//   スクロールの場所と見ているページは、枠(pv-frame.js)が覚えている。閉じて開き直しても、同じ所へ戻る。
// 口(Node の試験でも動く物):
//   fitDevice(kind, availW, availH) -> { w, h, scale, boxW, boxH, percent }
//   createRefresher({ build, delay, setTimer, clearTimer }) -> { start, stop, ask, now, state }   build(alive) は Promise。alive() が false なら結果を捨てる
//   createFailOnce() -> { fail(key), ok }   「プレビューを作れませんでした」を、同じ断りが続く間は 1 回だけにする番人
//   clock(date) -> 'HH:MM:SS'
//   mount(studio, doc) -> { mode, setMode, device, setDevice, state }   (window.v4pv にも置く=台本が見る)
import { NAMES, NOTICES, NOTICE_FNS, tip } from './words.mjs';
import { icon } from './icons.mjs';
import { createPvFrame } from './pv-frame.js';
import { planFromSite } from './pv-plan.mjs';

const K = {
  pages: '\u30da\u30fc\u30b8',                // ページ
  fileName: '\u30d5\u30a1\u30a4\u30eb\u540d', // ファイル名
};

export const DEVICES = Object.freeze({
  pc: Object.freeze({ w: 1280, h: 0 }), // h 0 = 出せる場所いっぱい
  tablet: Object.freeze({ w: 768, h: 1024 }),
  phone: Object.freeze({ w: 390, h: 844 }),
});
export const MODES = Object.freeze(['side', 'full', 'off']);
export const REFRESH_MS = 300;
const PAD = 16;        // 入れ物の中の余白(片側)
const MIN_SCALE = 0.05;
const NOTE_MS = 4500;

// 機械の枠の大きさを決める。availW・availH = 出せる場所(px)。入る時は等倍・入らない時だけ縮める
export function fitDevice(kind, availW, availH) {
  const d = Object.hasOwn(DEVICES, kind) ? DEVICES[kind] : DEVICES.pc;
  const aw = Math.max(1, Math.floor(Number(availW) || 0));
  const ah = Math.max(1, Math.floor(Number(availH) || 0));
  let scale = Math.min(1, aw / d.w);
  if (d.h) scale = Math.min(scale, ah / d.h);
  scale = Math.max(MIN_SCALE, scale);
  const h = d.h || Math.max(1, Math.floor(ah / scale));
  return { w: d.w, h, scale, boxW: Math.round(d.w * scale), boxH: Math.round(h * scale), percent: Math.round(scale * 100) };
}

export function clock(date = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `${two(date.getHours())}:${two(date.getMinutes())}:${two(date.getSeconds())}`;
}

// 作り直しの番人。ask() = delay だけ待ってから作る(その間にまた来たら、待ち直す)。now() = すぐ作る。
// 作っている途中に次が来たら、前の結果は捨てて(alive() が false になる)、終わりしだい、もう一度だけ作る。止まっている間(stop)は何もしない。
export function createRefresher({ build, delay = REFRESH_MS, setTimer = (fn, ms) => setTimeout(fn, ms), clearTimer = (t) => clearTimeout(t) } = {}) {
  if (typeof build !== 'function') throw new Error('build');
  let on = false;
  let timer = null;
  let running = false;
  let again = false;
  let gen = 0;
  const st = { asked: 0, started: 0, finished: 0, thrown: 0, stale: 0 };
  const unwait = () => { if (timer !== null) { clearTimer(timer); timer = null; } };
  async function run() {
    timer = null;
    if (!on) return;
    if (running) { again = true; return; }
    running = true;
    again = false;
    const my = ++gen;
    st.started++;
    const alive = () => on && my === gen && !again;
    try { await build(alive); } catch { st.thrown++; }
    running = false;
    st.finished++;
    if (!alive()) st.stale++;
    if (on && again) { again = false; run(); }
  }
  return {
    start() { on = true; },
    stop() { on = false; unwait(); again = false; gen++; },
    ask() {
      if (!on) return false;
      st.asked++;
      unwait();
      timer = setTimer(run, delay);
      return true;
    },
    now() {
      if (!on) return false;
      unwait();
      run();
      return true;
    },
    state: () => ({ ...st, on, waiting: timer !== null, running, again }),
  };
}

// 知らせの番人: 同じ断りが続く間は、1 回だけ知らせる。fail(key) = 知らせる時だけ true。ok() = うまく行った(次の断りは、また知らせる)
export function createFailOnce() {
  let last = null;
  return {
    fail(key) {
      const k = String(key);
      if (k === last) return false;
      last = k;
      return true;
    },
    ok() { last = null; },
  };
}

export function mount(studio, doc = globalThis.document) {
  const body = doc && doc.getElementById('v4-body');
  if (!studio || !doc || !body) return null;
  const win = doc.defaultView;
  const el = (tag, cls, attrs) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  if (typeof studio.css === 'function') studio.css('pv-panel.css');

  let mode = 'off';
  let back = 'off';      // 全画面から戻る先('side' か 'off')
  let device = 'pc';
  let pv = null;
  let memory = null;     // 閉じる時に枠から受けた { page, scrolls }
  let wantPage = null;   // 次に渡す時に出すページ(はじめと、編集の側でページを変えた時)
  let shown = 0;
  let noteTimer = null;
  const failOnce = createFailOnce();

  // ---------- 上の帯の押す所と、出し方の品書き ----------
  const pick = el('div', 'v4-pv-pick');
  const btn = el('button', 'v4-ib v4-pv-btn', { type: 'button', id: 'btn-pv', title: NAMES.pv, 'aria-label': NAMES.pv, 'aria-haspopup': 'true', 'aria-expanded': 'false' });
  const btnLbl = el('span', 'v4-seg-lbl');
  btnLbl.textContent = NAMES.pv;
  btn.append(icon('play', doc), btnLbl);
  const menu = el('div', 'v4-menu v4-pv-menu', { id: 'v4-pv-menu', role: 'menu', 'aria-label': NAMES.pv });
  menu.hidden = true;
  const MODE_NAME = { side: NAMES.pvSide, full: NAMES.pvFull, off: NAMES.pvOff };
  for (const m of MODES) {
    const item = el('button', 'v4-menu-item', { type: 'button', role: 'menuitemradio', 'aria-checked': 'false', 'data-pv-mode': m });
    item.textContent = MODE_NAME[m];
    item.addEventListener('click', () => { closeMenu(); setMode(m); });
    menu.append(item);
  }
  pick.append(btn, menu);
  const zone = studio.top && typeof studio.top.el === 'function' ? studio.top.el('right') : null;
  if (zone) zone.insertBefore(pick, doc.getElementById('btn-preview') || doc.getElementById('btn-export') || null);
  function closeMenu() { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); }
  btn.addEventListener('click', () => {
    const open = menu.hidden;
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) { const cur = menu.querySelector('[aria-checked="true"]'); if (cur) cur.focus(); }
  });
  doc.addEventListener('click', (e) => { if (!menu.hidden && !pick.contains(e.target)) closeMenu(); });

  // ---------- プレビューの入れ物(真ん中の窓の右。白い画面は動かさない) ----------
  const root = el('aside', 'v4-pv', { id: 'v4-pv', 'data-v4': 'pv', 'aria-label': NAMES.pv, 'data-mode': 'off', 'data-dev': device, 'data-shown': '0' });
  root.hidden = true;
  const bar = el('div', 'v4-pv-bar');
  const title = el('span', 'v4-pv-title');
  title.textContent = NAMES.pv;
  const seg = el('div', 'v4-seg v4-pv-seg', { role: 'group', 'aria-label': NAMES.pv });
  for (const k of Object.keys(DEVICES)) {
    const b = el('button', 'v4-ib v4-seg-btn', { type: 'button', title: tip(k), 'aria-label': tip(k), 'aria-pressed': String(k === device), 'data-pv-dev': k });
    b.append(icon(k, doc));
    b.addEventListener('click', () => setDevice(k));
    seg.append(b);
  }
  const sizeEl = el('span', 'v4-pv-size', { id: 'v4-pv-size' });
  const timeEl = el('span', 'v4-pv-time', { id: 'v4-pv-time' });
  const noteEl = el('span', 'v4-pv-note', { id: 'v4-pv-note', role: 'status', 'aria-live': 'polite' });
  const closeBtn = el('button', 'v4-ib v4-pv-close', { type: 'button', id: 'btn-pv-close', title: NAMES.close, 'aria-label': NAMES.close });
  closeBtn.append(icon('close', doc));
  closeBtn.addEventListener('click', () => setMode(mode === 'full' ? back : 'off'));
  bar.append(title, seg, sizeEl, timeEl, noteEl, closeBtn);
  const area = el('div', 'v4-pv-area');
  const box = el('div', 'v4-pv-box');
  const host = el('div', 'v4-pv-host');
  box.append(host);
  area.append(box);
  root.append(bar, area);
  body.insertBefore(root, doc.getElementById('v4-right'));

  // 知らせ: 全画面の間は下の帯が見えないので、プレビューの帯に出す
  function say(text, kind) {
    if (mode !== 'full') { studio.notify(text, kind ? { kind } : undefined); return; }
    win.clearTimeout(noteTimer);
    noteEl.textContent = String(text || '');
    noteEl.dataset.kind = kind === 'error' ? 'error' : 'info';
    noteTimer = win.setTimeout(() => { noteEl.textContent = ''; }, NOTE_MS);
  }

  function layout() {
    if (mode === 'off') return;
    const f = fitDevice(device, area.clientWidth - PAD * 2, area.clientHeight - PAD * 2);
    box.style.width = `${f.boxW}px`;
    box.style.height = `${f.boxH}px`;
    host.style.width = `${f.w}px`;
    host.style.height = `${f.h}px`;
    host.style.transform = f.scale === 1 ? '' : `scale(${f.scale})`;
    sizeEl.textContent = NOTICE_FNS.pvSize[0](f.w, f.percent);
    root.dataset.scale = String(f.scale);
  }

  function fileOf(pageId) {
    const site = studio.site.read();
    const p = site && Array.isArray(site[K.pages]) ? site[K.pages].find((x) => x && x.id === pageId) : null;
    return p && typeof p[K.fileName] === 'string' ? `${p[K.fileName]}.html` : null;
  }

  const refresher = createRefresher({
    delay: REFRESH_MS,
    setTimer: (fn, ms) => win.setTimeout(fn, ms),
    clearTimer: (t) => win.clearTimeout(t),
    async build(alive) {
      const site = studio.site.read();
      if (!site) return;
      const r = await planFromSite(site);
      if (!alive() || !pv) return; // 途中で次が来た・閉じた → 捨てる
      if (!r || !r.ok) { // 直すたびに作り直すので、同じ断りが続く間は 1 回だけ知らせる
        if (failOnce.fail(`plan|${r ? r.status : ''}|${r ? r.message : ''}`)) say(NOTICES.pvFail, 'error');
        return;
      }
      const want = wantPage;
      wantPage = null;
      pv.show(r.plan, want || undefined);
    },
  });

  function open() {
    if (pv) return;
    failOnce.ok(); // 開き直したら、また知らせる
    pv = createPvFrame({ host, notify: (t) => say(t), memory, device });
    pv.on((e) => {
      if (e.type === 'shown') {
        failOnce.ok(); // 出た: 次に作れなかった時は、また知らせる
        shown++;
        root.dataset.shown = String(shown);
        root.dataset.page = String(e.page);
        timeEl.textContent = NOTICE_FNS.pvAt[0](clock());
      } else if (e.type === 'fail') {
        if (failOnce.fail('frame')) say(NOTICES.pvFail, 'error');
      } else if (e.type === 'esc') {
        if (mode === 'full') setMode(back); // 枠の中をクリックしたあとの Esc(キーは枠の中へ行くので、枠の係が知らせる)
      }
    });
    if (!memory) wantPage = fileOf(studio.page());
    refresher.start();
    refresher.now();
  }
  function shut() {
    refresher.stop();
    if (!pv) return;
    memory = pv.memory();
    pv.destroy();
    pv = null;
    timeEl.textContent = '';
    noteEl.textContent = '';
  }

  // 全画面の間は、下に隠れた編集の画面を「さわれない」にする(Tab で隠れた押す所へ行かない)
  function others() { return [...body.children].filter((c) => c !== root).concat([doc.getElementById('v4-top'), doc.getElementById('output-result')].filter(Boolean)); }
  function setInert(on) { for (const o of others()) { if (on) o.setAttribute('inert', ''); else o.removeAttribute('inert'); } }

  function paint() {
    root.dataset.mode = mode;
    root.hidden = mode === 'off';
    root.classList.toggle('v4-pv-full', mode === 'full');
    btn.dataset.on = mode === 'off' ? '0' : '1';
    for (const it of menu.querySelectorAll('[data-pv-mode]')) it.setAttribute('aria-checked', String(it.dataset.pvMode === mode));
    const closeName = mode === 'full' ? `${NAMES.close} Esc` : NAMES.close;
    closeBtn.title = closeName;
    closeBtn.setAttribute('aria-label', closeName);
  }

  function setMode(m) {
    if (!MODES.includes(m) || m === mode) return false;
    const was = mode;
    if (m === 'full') back = was;
    mode = m;
    setInert(m === 'full');
    paint();
    if (m === 'off') shut();
    else { open(); layout(); }
    if (m === 'full') closeBtn.focus();
    else if (was === 'full') btn.focus();
    return true;
  }
  function setDevice(k) {
    if (!Object.hasOwn(DEVICES, k) || k === device) return false;
    device = k;
    root.dataset.dev = k;
    for (const b of seg.querySelectorAll('[data-pv-dev]')) b.setAttribute('aria-pressed', String(b.dataset.pvDev === k));
    if (pv) pv.setDevice(k); // スマホ・タブレットの間は、枠の中のスクロールバーが幅を取らない(本物と同じ幅で折り返す)
    layout();
    return true;
  }

  // 直すたびに更新(閉じている間は、番人が止まっているので何もしない)。編集の側でページを変えたら、プレビューもそのページへ
  studio.on((e) => {
    if (mode === 'off' || !pv) return;
    if (e.type === 'site') refresher.ask();
    else if (e.type === 'page') {
      const f = fileOf(e.id);
      if (!f || f === pv.page()) return;
      if (pv.pages().includes(f)) pv.show(null, f); else { wantPage = f; refresher.ask(); }
    }
  });

  // Esc: 品書きを閉じる / 全画面から戻る。全画面の間は、隠れた編集の画面の近道(消す・戻す など)を動かさない
  win.addEventListener('keydown', (e) => {
    if (!menu.hidden && e.key === 'Escape') { closeMenu(); btn.focus(); e.stopImmediatePropagation(); return; }
    if (mode !== 'full') return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); setMode(back); }
  }, true);

  if (typeof win.ResizeObserver === 'function') new win.ResizeObserver(layout).observe(area);
  win.addEventListener('resize', layout);
  paint();

  const api = {
    mode: () => mode,
    setMode,
    device: () => device,
    setDevice,
    state: () => ({ mode, device, shown, refresher: refresher.state(), frame: pv ? pv.state() : null, page: pv ? pv.page() : null, scroll: pv ? pv.scroll() : null }),
  };
  win.v4pv = api;
  return api;
}
