// net-panel.js : ネット版の押す所と止まる画面(設計書_ネット版 N17。2-1・2-2・2-4)。
// 外から渡された物だけで動く(静的に import するのは words.mjs だけ。口・窓・文書は引数。起動の確かめ fuda-check.mjs は checkNet の中で、ネット版の時だけ読む)。画面の字は全部 words.mjs から。
// 守り: innerHTML を使わない(字は textContent)・style 属性を書かない・外へ通信しない・日本語をこの JS に直接書かない。
//
// 使い方(N21a が index.html に読み込みの 1 行を足す。N22 が通しで動かす):
//   import { mountNetPanel } from '/net/net-panel.js';
//   const startup = await checkStartup({ expectedOrigin, … });          // fuda-check.mjs
//   const panel = mountNetPanel({ kuchi, studio, doc: document, win: window, startup, slot, go });
//
//   kuchi    … kuchi-net.mjs の kuchi。kuchi.MODE が 'net' でなければ何もしない(戻りは { active:false })
//   studio   … 作る画面の口(app.js の studio)。はじめの画面では null。使う物: top.add('right', el)・save()・saveState()・on(fn)・notify
//   doc, win … document と window(試験ではまねた物)
//   startup  … checkStartup の戻り。{ ok:false, … } なら止まる画面を出す(工房は開かない)。省く・ok なら ふつうの画面
//   slot     … はじめの画面で「途中の物の 1 行」と「保存したファイルを開く」を入れる要素(省くと body の後ろ)
//   go(id)   … サイトの番号で画面を移す関数(省くと win.location.assign('?site=' + id))
//   css      … false にすると、同じ所の net-panel.css を読まない(省くと読む)
//
//   戻り { active, stopped, refresh(), guard(run), openFileButton(), saveNow(), switchId(id), destroy() }
//     refresh()          … 倉庫の様子・2 つ目のタブ・保存の印を読み直して、帯と印を出しなおす(Promise)。2 秒ごとと、保存の知らせでも自動で呼ぶ
//     guard(run)         … 「今の 1 件をおきかえる」前に呼ぶ。保存していない物があれば、先に問う(保存して進む・保存せずに進む・やめる)。
//                          進んでよければ run() を動かして { ran:true, value } を、やめたなら { ran:false }。
//                          はじめの画面の「作る」「テンプレート」(N12)と、ファイルを開く時に使う
//     openFileButton()   … 「保存したファイルを開く」のボタン(中に隠したファイル選び)。押すと guard → openFromFile → go(新しい番号)
//     saveNow()          … 保存(HTML)。studio があれば先に studio.save()。ダウンロードを渡し、下に結果の行(「ファイルが出ない時」で代わりに保存)を出す
//     switchId(id)       … saveAsNew のあと(N16 の決め: 旧い番号で保存すると 404)に呼ぶ。画面の番号を新しい物に切りかえ、URL の ?site= も書きかえる。
//                          保存(HTML)は番号を使わず、いつも今の 1 件を保存するので、旧い番号で 404 にはならない
//     destroy()          … 付けた物を外す(試験用)
//
//   つなぎ(app.js・start.js が使う。N13b):
//     checkNet({ kuchi, doc, win, checkFn, expectedOrigin }) … kuchi.MODE が 'net' の時だけ、起動の確かめ(checkStartup)を動かして { net:true, startup } を返す。PC の口は { net:false } で、何も読まず何も動かさない。
//                          expectedOrigin を省くと、doc の <meta name="koubou-origin"> から読む。checkFn は試験用(省くと fuda-check.mjs の checkStartup)
//     wireNet({ …checkNet の物, studio, slot, go, css })       … checkNet のあと mountNetPanel まで。戻り { net, ok, startup, panel }(PC の口は { net:false, ok:true, panel:null })
//
// 止まる画面: 理由が '埋め込み' なら何も出さない。ほかは 1 行の文と「もう一度」。startup.保存を出せる が真で、作業中の倉庫に物がある時だけ「HTML保存」も出す。
// 帯: 2 つ目のタブ(kuchi.sagyou.isSecondTab())・倉庫に書けない(kuchi.倉庫の様子() が ok:false で、理由が 'あとのタブ' 以外)。

import { NAMES, NOTICES } from '../v4/words.mjs';

const REFRESH_MS = 2000;
const RELEASE_MS = 120000;
const DOWNLOAD_NOTE_KEY = 'np-note';

function cssHref() {
  try { return new URL('./net-panel.css', import.meta.url).href; } catch { return './net-panel.css'; }
}

const META_NAME = 'koubou-origin';
function metaOrigin(doc) {
  try {
    const m = doc && typeof doc.querySelector === 'function' ? doc.querySelector(`meta[name="${META_NAME}"]`) : null;
    const v = m && typeof m.getAttribute === 'function' ? m.getAttribute('content') : null;
    return typeof v === 'string' ? v : '';
  } catch { return ''; }
}

export async function checkNet({ kuchi, doc, win, checkFn = null, expectedOrigin } = {}) {
  if (!kuchi || kuchi.MODE !== 'net') return { net: false };
  let run = checkFn;
  if (typeof run !== 'function') {
    try { run = (await import('./fuda-check.mjs')).checkStartup; } catch { run = null; }
  }
  const expected = typeof expectedOrigin === 'string' ? expectedOrigin : metaOrigin(doc);
  let sagyou = null;
  try { sagyou = kuchi.sagyou; } catch { sagyou = null; }
  let startup;
  try {
    startup = typeof run === 'function' ? await run({ expectedOrigin: expected, sagyou }) : { ok: false, 理由: '札', 詳しく: 'no-check', 保存を出せる: true };
  } catch { startup = { ok: false, 理由: '札', 詳しく: 'check-threw', 保存を出せる: true }; }
  if (!startup || typeof startup !== 'object') startup = { ok: false, 理由: '札', 詳しく: 'bad-reply', 保存を出せる: true };
  return { net: true, startup };
}

export async function wireNet({ kuchi, doc, win, checkFn, expectedOrigin, studio = null, slot = null, go = null, css = true } = {}) {
  const c = await checkNet({ kuchi, doc, win, checkFn, expectedOrigin });
  if (!c.net) return { net: false, ok: true, startup: null, panel: null };
  const panel = mountNetPanel({ kuchi, studio, doc, win, startup: c.startup, slot, go, css });
  return { net: true, ok: c.startup.ok === true, startup: c.startup, panel };
}

export function mountNetPanel({ kuchi, studio = null, doc, win, startup = null, slot = null, go = null, css = true } = {}) {
  const inactive = { active: false, stopped: false, refresh: async () => {}, guard: async (run) => ({ ran: true, value: await run() }), openFileButton: () => null, saveNow: async () => ({ ok: false }), switchId: () => {}, destroy: () => {} };
  if (!kuchi || kuchi.MODE !== 'net' || !doc || !win) return inactive;

  const stopInfo = startup && startup.ok === false ? startup : null;
  if (stopInfo && stopInfo.理由 === '埋め込み') return { ...inactive, stopped: true };

  const cleanups = [];
  let destroyed = false;
  let unsaved = false;
  let savedFlag = false; // 保存(HTML)が成功した直後。次に書きかえた知らせ(dirty・saving)が来るまで「保存していません」を出さない
  let seq = 0;
  let busy = false;
  let lastDl = null;
  let relTimer = null;

  // ---- 小さな道具 ----
  const body = doc.body;
  const make = (tag, cls, text) => {
    const e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text !== undefined && text !== null) e.textContent = text;
    return e;
  };
  const button = (cls, text, onClick) => {
    const b = make('button', cls, text);
    b.setAttribute('type', 'button');
    b.addEventListener('click', onClick);
    return b;
  };
  const clearKids = (e) => { while (e.firstChild) e.removeChild(e.firstChild); };
  const sagyou = () => { try { return kuchi.sagyou; } catch { return null; } };
  const timer = (fn, ms) => (typeof win.setTimeout === 'function' ? win.setTimeout(fn, ms) : null);

  if (css !== false && doc.head) {
    const link = make('link');
    link.setAttribute('rel', 'stylesheet');
    link.setAttribute('href', cssHref());
    doc.head.appendChild(link);
    cleanups.push(() => link.remove && link.remove());
  }

  async function readSummary() {
    try {
      const s = sagyou();
      const r = s ? await s.summary() : null;
      return r && r.ok ? r : { ok: false, あり: false };
    } catch { return { ok: false, あり: false }; }
  }

  // ---- 入れもの(帯・知らせ・結果の行) ----
  const root = make('div', 'np-root');
  root.setAttribute('data-np', 'root');
  const banners = make('div', 'np-banners');
  const notice = make('p', 'np-notice');
  notice.setAttribute('role', 'status');
  notice.setAttribute('data-np', DOWNLOAD_NOTE_KEY);
  notice.hidden = true;
  const result = make('div', 'np-result');
  result.setAttribute('data-np', 'result');
  result.hidden = true;
  if (!stopInfo) { root.appendChild(banners); }
  root.appendChild(notice);
  root.appendChild(result);
  body.appendChild(root);
  cleanups.push(() => root.remove && root.remove());

  function say(text, isError) {
    notice.textContent = text;
    notice.hidden = !text;
    notice.className = isError ? 'np-notice np-error' : 'np-notice';
  }

  function dropResult() {
    if (relTimer !== null && typeof win.clearTimeout === 'function') win.clearTimeout(relTimer);
    relTimer = null;
    if (lastDl) { try { kuchi.放す(lastDl.道); } catch { /* 放せなくても止めない */ } lastDl = null; }
    clearKids(result);
    result.hidden = true;
  }

  // ---- 保存(HTML) ----
  function deliver(dl) {
    try {
      const a = make('a');
      a.setAttribute('href', dl.道);
      a.setAttribute('download', dl.名前);
      a.hidden = true;
      body.appendChild(a);
      a.click();
      a.remove();
    } catch { /* 出なければ「ファイルが出ない時」で代わりに保存する */ }
  }

  function showResult(dl) {
    dropResult();
    lastDl = dl;
    const line = make('p', 'np-result-line');
    line.appendChild(make('span', 'np-result-text', NOTICES.npSavedDone));
    line.appendChild(make('span', 'np-result-name', dl.名前));
    const now = new Date();
    const two = (n) => String(n).padStart(2, '0');
    const when = make('span', 'np-result-time', `${two(now.getHours())}:${two(now.getMinutes())} に保存しました`);
    when.setAttribute('data-np', 'saved-at');
    line.appendChild(when);
    result.appendChild(line);
    result.appendChild(button('np-btn np-btn-sub', NOTICES.npSaveTrouble, async () => {
      let r;
      try { r = await kuchi.代わりに保存(dl, { win }); } catch { r = { ok: false, 方法: 'できない' }; }
      if (r.ok) say(r.方法 === 'tab' ? NOTICES.npAltTab : NOTICES.npAltOk, false);
      else say(r.方法 === 'やめた' ? NOTICES.npAltCancel : NOTICES.npAltFail, r.方法 !== 'やめた');
    }));
    result.hidden = false;
    relTimer = timer(dropResult, RELEASE_MS);
  }

  async function saveNow() {
    if (busy) return { ok: false, busy: true };
    busy = true;
    try {
      if (studio && typeof studio.save === 'function') {
        let ok = true;
        try { ok = await studio.save(); } catch { ok = false; }
        const st = typeof studio.saveState === 'function' ? studio.saveState() : '';
        if (ok === false && st !== 'readonly' && st !== 'saved') { say(NOTICES.npSaveFail, true); return { ok: false }; }
      }
      let r;
      try { r = await kuchi.saveToFile(); } catch { r = { ok: false, status: 500, body: null }; }
      if (!r || !r.ok || !r.body || !r.body.ダウンロード) {
        say(r && r.status === 404 ? NOTICES.npNothing : (r && r.body && r.body.message) || NOTICES.npSaveFail, true);
        return { ok: false };
      }
      say('', false);
      savedFlag = true;
      deliver(r.body.ダウンロード);
      showResult(r.body.ダウンロード);
      await refresh();
      return { ok: true };
    } finally { busy = false; }
  }

  // ---- 問う窓 ----
  function ask(text, choices) {
    return new Promise((resolve) => {
      const back = make('div', 'np-dialog-back');
      const box = make('div', 'np-dialog');
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-modal', 'true');
      box.appendChild(make('p', 'np-dialog-text', text));
      const row = make('div', 'np-actions');
      const close = (key) => { back.remove && back.remove(); resolve(key); };
      for (const c of choices) row.appendChild(button(c.main ? 'np-btn np-btn-main' : 'np-btn', c.label, () => close(c.key)));
      box.appendChild(row);
      box.addEventListener('keydown', (e) => { if (e && e.key === 'Escape') close('cancel'); });
      back.appendChild(box);
      body.appendChild(back);
      const first = row.firstChild;
      if (first && typeof first.focus === 'function') first.focus();
    });
  }

  async function guard(run) {
    await refresh();
    if (unsaved) {
      const c = await ask(NOTICES.npAskLeave, [
        { key: 'save', label: NOTICES.npSaveGo, main: true },
        { key: 'skip', label: NOTICES.npSkipGo },
        { key: 'cancel', label: NAMES.cancel },
      ]);
      if (c === 'cancel') return { ran: false };
      if (c === 'save') { const s = await saveNow(); if (!s.ok) return { ran: false }; }
    }
    return { ran: true, value: await run() };
  }

  // ---- 移る ----
  let currentId = null;
  function goTo(id) {
    if (typeof go === 'function') return go(id);
    if (win.location && typeof win.location.assign === 'function') win.location.assign(`?site=${encodeURIComponent(id)}`);
    return undefined;
  }
  function switchId(id) {
    if (typeof id !== 'string' || !/^[a-z0-9]{12}$/.test(id)) return;
    currentId = id;
    try { if (win.history && typeof win.history.replaceState === 'function') win.history.replaceState(null, '', `?site=${id}`); } catch { /* URL が書きかえられなくても止めない */ }
  }

  // ---- ファイルを開く ----
  function openFileButton() {
    const wrap = make('span', 'np-open');
    const input = make('input', 'np-file');
    input.setAttribute('type', 'file');
    input.setAttribute('accept', '.html,text/html');
    input.hidden = true;
    input.addEventListener('change', async () => {
      const file = input.files && input.files[0];
      try { input.value = ''; } catch { /* 空にできなくても止めない */ }
      if (!file) return;
      const g = await guard(async () => kuchi.openFromFile(file));
      if (!g.ran) return;
      const r = g.value;
      if (!r || !r.ok || !r.body || !r.body.サイト) { say((r && r.body && r.body.message) || NOTICES.npOpenFail, true); return; }
      say('', false);
      currentId = r.body.サイト.id;
      goTo(currentId);
    });
    wrap.appendChild(input);
    wrap.appendChild(button('np-btn', NOTICES.npOpenFile, () => input.click()));
    return wrap;
  }

  // ---- 止まる画面 ----
  async function buildStop() {
    const t = stopInfo;
    const lines = t.理由 === '出どころ' ? [NOTICES.npStopOrigin, NOTICES.npStopOrigin2]
      : t.理由 === '倉庫' ? [NOTICES.npStopStore, NOTICES.npStopStore2]
        : [NOTICES.npStopFuda, NOTICES.npStopFuda2];
    const screen = make('div', 'np-stop');
    screen.setAttribute('role', 'alert');
    screen.setAttribute('data-np', 'stop');
    screen.setAttribute('data-reason', String(t.理由));
    const card = make('div', 'np-card');
    for (const l of lines) card.appendChild(make('p', 'np-line', l));
    if (t.理由 === '出どころ' && typeof t.正しい住所 === 'string') {
      let u = null;
      try { u = new URL(t.正しい住所); } catch { u = null; }
      if (u && u.protocol === 'https:') {
        const a = make('a', 'np-addr', u.href);
        a.setAttribute('href', u.href);
        a.setAttribute('rel', 'noopener');
        card.appendChild(a);
      }
    }
    const sm = t.保存を出せる === true ? await readSummary() : { あり: false };
    if (sm.あり) card.appendChild(make('p', 'np-line', NOTICES.npStopSaveHint));
    const row = make('div', 'np-actions');
    row.appendChild(button('np-btn np-btn-main', NAMES.retry, () => { if (win.location && typeof win.location.reload === 'function') win.location.reload(); }));
    if (sm.あり) {
      const sv = button('np-btn', NAMES.npSaveHtml, () => { saveNow(); });
      sv.setAttribute('data-np', 'stop-save');
      row.appendChild(sv);
    }
    card.appendChild(row);
    screen.appendChild(card);
    body.appendChild(screen);
    cleanups.push(() => screen.remove && screen.remove());
  }

  // ---- ふつうの画面 ----
  let mark = null;
  let resumeBox = null;
  function buildEditor() {
    const wrap = make('span', 'np-save-wrap');
    const save = button('np-btn np-btn-main', NAMES.npSave, () => { saveNow(); });
    save.setAttribute('data-np', 'save');
    mark = make('span', 'np-mark', NOTICES.npUnsavedMark);
    mark.setAttribute('data-np', 'mark');
    mark.hidden = true;
    const help = button('np-btn np-help', '?', () => { say(NOTICES.npPreviewHint, false); });
    help.setAttribute('aria-label', NAMES.npHelp);
    wrap.appendChild(save);
    wrap.appendChild(mark);
    wrap.appendChild(help);
    if (studio && studio.top && typeof studio.top.add === 'function') studio.top.add('right', wrap);
    else root.appendChild(wrap);
    cleanups.push(() => wrap.remove && wrap.remove());
    if (typeof studio.on === 'function') {
      const off = studio.on((ev) => { if (ev && ev.type === 'save') { if (ev.state === 'dirty' || ev.state === 'saving') savedFlag = false; refresh(); } });
      if (typeof off === 'function') cleanups.push(off);
    }
  }

  function buildStart() {
    resumeBox = make('div', 'np-start');
    resumeBox.setAttribute('data-np', 'start');
    (slot || body).appendChild(resumeBox);
    cleanups.push(() => resumeBox.remove && resumeBox.remove());
  }

  function paintStart(sm) {
    if (!resumeBox) return;
    clearKids(resumeBox);
    if (sm.ok && sm.あり && !sm.保存した) {
      const line = make('div', 'np-resume');
      line.setAttribute('data-np', 'resume');
      line.appendChild(make('p', 'np-line', NOTICES.npResume));
      line.appendChild(make('p', 'np-resume-name', [sm.名前, sm.書いた日時].filter((x) => typeof x === 'string' && x).join('  ')));
      const row = make('div', 'np-actions');
      row.appendChild(button('np-btn np-btn-main', NOTICES.npContinue, async () => {
        const r = await kuchi.openSite(sm.id);
        if (r && r.ok) { currentId = sm.id; goTo(sm.id); } else say(NOTICES.npOpenFail, true);
      }));
      row.appendChild(button('np-btn', NAMES.npSaveHtml, () => { saveNow(); }));
      row.appendChild(button('np-btn', NAMES.remove, async () => {
        const c = await ask(NOTICES.npDiscardAsk, [{ key: 'ok', label: NAMES.remove, main: true }, { key: 'cancel', label: NAMES.cancel }]);
        if (c !== 'ok') return;
        let r;
        try { r = await sagyou().clear(); } catch { r = { ok: false }; }
        if (!r || !r.ok) say(NOTICES.npSaveFail, true);
        await refresh();
      }));
      line.appendChild(row);
      resumeBox.appendChild(line);
    }
    resumeBox.appendChild(openFileButton());
  }

  // ---- 読み直し(帯・印・1 行) ----
  function bannerRow(text) {
    const p = make('p', 'np-banner', text);
    p.setAttribute('role', 'alert');
    return p;
  }
  async function refresh() {
    if (destroyed || stopInfo) return;
    const s = sagyou();
    let second = false;
    try { second = !!(s && typeof s.isSecondTab === 'function' && s.isSecondTab()); } catch { second = false; }
    const my = ++seq;
    const sm = await readSummary();
    if (my !== seq || destroyed) return; // もっと新しい読み直しが走っている時は、古い答えで印を戻さない
    const dirtyNow = !!(studio && typeof studio.saveState === 'function' && ['dirty', 'saving', 'failed', 'conflict'].includes(studio.saveState()));
    if (dirtyNow) savedFlag = false;
    unsaved = dirtyNow || (!second && !savedFlag && !!(sm.ok && sm.あり && !sm.保存した));
    if (mark) mark.hidden = !unsaved;
    clearKids(banners);
    if (second) banners.appendChild(bannerRow(NOTICES.npSecondTab));
    let last = null;
    try { last = typeof kuchi.倉庫の様子 === 'function' ? kuchi.倉庫の様子() : null; } catch { last = null; }
    if (!second && last && last.ok === false && last.理由 !== 'あとのタブ') banners.appendChild(bannerRow(NOTICES.npNoStore));
    banners.hidden = !banners.firstChild;
    if (!studio) paintStart(sm);
  }

  // ---- 起こす ----
  let iv = null;
  let beforeUnload = null;
  let pageHide = null;
  const ready = (async () => {
    if (stopInfo) { await buildStop(); return; }
    // 設計書 N15・N17: 作る画面を開く時に「先のタブか・あとのタブか」を決める(これが無いと 2 つ目のタブがいつも先扱いになる)。
    // あとのタブなら refresh() が帯を出し、書く口(sagyou.write)は書かない。名のりが失敗しても画面は止めない
    try { const s0 = sagyou(); if (s0 && typeof s0.claim === 'function') await s0.claim(); } catch { // 失敗しても画面は開く
    }
    if (studio) buildEditor(); else buildStart();
    beforeUnload = (e) => { if (unsaved) { e.preventDefault(); e.returnValue = ''; } };
    if (typeof win.addEventListener === 'function') win.addEventListener('beforeunload', beforeUnload);
    // ページを閉じる・開き直す時は、先のタブの名のりをやめる(bye を知らせ、もう答えない)。これが無いと、開き直した新しいページが、
    // 消えかけの前のページの返事で自分を後のタブと思い、書けなくなる。戻る進むの保存(persisted)の時は、ページが生き残るので、やめない
    pageHide = (e) => { if (e && e.persisted) return; try { const s1 = sagyou(); if (s1 && typeof s1.close === 'function') s1.close(); } catch { /* 閉じられなくても止めない */ } };
    if (typeof win.addEventListener === 'function') win.addEventListener('pagehide', pageHide);
    if (typeof win.setInterval === 'function') iv = win.setInterval(() => { refresh(); }, REFRESH_MS);
    await refresh();
  })();

  const handle = {
    active: true,
    stopped: !!stopInfo,
    ready,
    refresh,
    guard,
    openFileButton,
    saveNow,
    switchId,
    get currentId() { return currentId; },
    destroy() {
      destroyed = true;
      if (iv !== null && typeof win.clearInterval === 'function') win.clearInterval(iv);
      if (beforeUnload && typeof win.removeEventListener === 'function') win.removeEventListener('beforeunload', beforeUnload);
      if (pageHide && typeof win.removeEventListener === 'function') win.removeEventListener('pagehide', pageHide);
      dropResult();
      for (const c of cleanups.reverse()) { try { c(); } catch { /* 外れなくても止めない */ } }
    },
  };
  return handle;
}
