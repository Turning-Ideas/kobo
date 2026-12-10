// ai-chat.js : AI の欄(右下の小窓)の画面(AI チャット欄 設計書 2 章・第 2 稿の直し 1・4〜9。単位 A7)
// ネット版の口(kuchi.MODE === 'net')の作る画面だけで付く。app.js のネット版のつなぎが import して mountAiChat を呼ぶ。
// 守り: innerHTML を使わない(字は textContent)・style 属性を書かない・日本語をこの JS に直接書かない(字は words.mjs)・console に書かない。
// 鍵は ai-key.mjs の中に置き、送る時だけ loadKey で読む。画面・知らせ・誤りの字に鍵を出さない。
//
// バグ①を防ぐ作り: 鍵が無い時に送ろうとした言葉を「待っている言葉」として 1 つだけ持ち、鍵を保存したらそのまま送る。
//   「やめる」なら送らず、入力欄に字を戻す。待っている言葉は、送ったら・やめたら・閉じたら空にする。
// バグ②を防ぐ作り: カードは状態を持たない。サイトが変わった知らせのたびに ai-apply の stateOf で読み直す(「見送り」だけは人の選びなので持つ)。
//
// 使い方: const chat = mountAiChat({ kuchi, studio, doc: document, win: window });
//   試験用: store(localStorage のまね)・fetchFn(送り口)・endpoint(にせの API の住所)・css:false
//   戻り { active, open(), close(), send(text), tab(name), voice, destroy() }
// 工房への声(改善を集める AI。ai-voice-ui.js)は、同じ小窓の 2 つ目の面。鍵・月の上限・送り口をここから貸す

import { NAMES, NOTICES, NOTICE_FNS } from '../v4/words.mjs';
import { hasKey, loadKey, saveKey } from './ai-key.mjs';
import { looksKobo, saveKoboKey } from './kobo-key.mjs';
import { canSend, add, MAX_TOKENS, SYSTEM_TOKENS_GUESS } from './ai-budget.mjs';
import { buildPageData, maskText, hasKeyLoose } from './ai-page-data.mjs';
import { readAnswer } from './ai-schema.mjs';
import { askAI, ENDPOINT } from './ai-call.mjs';
import { applyFix, applyAll, stateOf, currentValue, fixFits, locate } from './ai-apply.mjs';
import { mountVoice } from './ai-voice-ui.js';

const UNIT = { fontSize: 'px', lineHeight: '%' };
const OP_LABEL = { fontSize: 'lkSize', fontWeight: 'lkWeight', lineHeight: 'lkLeading', textColor: 'lkTextColor', bgColor: 'lkBackground', headingLevel: 'lkHeading', replaceText: 'lkText', setAlt: 'lkAlt', move: 'aiMove' };
const KIND_LABEL = { box: 'box', text: 'text', image: 'image', button: 'button', qa: 'qa', kit: 'part' };
const ERR = { auth: 'aiAuth', forbidden: 'aiForbidden', busy: 'aiBusy', overloaded: 'aiOverloaded', rejected: 'aiRejected', offline: 'aiOffline', timeout: 'aiTimeout', shape: 'aiShape', refusal: 'aiRefusal', cut: 'aiCut', tooBig: 'aiTooBig', noPage: 'aiNoPage' };
const Q_OPEN = '\u300c';
const Q_CLOSE = '\u300d';

function cssHref() {
  try { return new URL('./ai-chat.css', import.meta.url).href; } catch { return './ai-chat.css'; }
}

function short(s, n) {
  const a = [...String(s)];
  return a.length > n ? `${a.slice(0, n).join('')}\u2026` : a.join('');
}

export function mountAiChat({ kuchi, studio, doc = globalThis.document, win = globalThis.window, store, fetchFn, endpoint = ENDPOINT, css = true, ghFetchFn, ghRepo, ghBots } = {}) {
  if (!kuchi || kuchi.MODE !== 'net' || !studio || !doc) return { active: false };
  const st = store === undefined ? (() => { try { return win.localStorage; } catch { return null; } })() : store;
  const send0 = typeof fetchFn === 'function' ? fetchFn : (...a) => win.fetch(...a);
  const cleanups = [];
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

  if (css !== false && doc.head) {
    const link = make('link');
    link.setAttribute('rel', 'stylesheet');
    link.setAttribute('href', cssHref());
    doc.head.appendChild(link);
    cleanups.push(() => link.remove());
  }

  // ---- 上の帯の「AI」 ----
  const topBtn = button('ai-top', NAMES.ai, () => (winEl.hidden ? open() : close()));
  topBtn.setAttribute('aria-pressed', 'false');
  topBtn.setAttribute('aria-label', NAMES.aiTitle);
  topBtn.setAttribute('data-ai', 'top');
  if (studio.top && typeof studio.top.add === 'function') studio.top.add('right', topBtn);
  else doc.body.appendChild(topBtn);
  cleanups.push(() => topBtn.remove());

  // ---- 右下の小窓 ----
  const winEl = make('section', 'ai-win');
  winEl.hidden = true;
  winEl.setAttribute('role', 'dialog');
  winEl.setAttribute('aria-label', NAMES.aiTitle);
  winEl.setAttribute('data-ai', 'win');
  const head = make('div', 'ai-head');
  head.appendChild(make('h2', 'ai-title', NAMES.aiTitle));
  const closeBtn = button('ai-btn ai-close', '\u00d7', () => close());
  closeBtn.setAttribute('aria-label', NAMES.close);
  closeBtn.setAttribute('data-ai', 'close');
  head.appendChild(closeBtn);
  const note = make('p', 'ai-note', NOTICES.aiNote);
  const log = make('div', 'ai-log');
  log.setAttribute('aria-live', 'polite');
  log.setAttribute('data-ai', 'log');
  log.appendChild(make('p', 'ai-msg ai-msg-ai', NOTICES.aiHello));
  const chips = make('div', 'ai-chips');
  for (const k of ['aiAsk1', 'aiAsk2', 'aiAsk3']) {
    const c = button('ai-chip', NOTICES[k], () => send(NOTICES[k]));
    c.setAttribute('data-ai', `chip-${k}`);
    chips.appendChild(c);
  }
  const form = make('div', 'ai-form');
  const input = make('textarea', 'ai-input');
  input.setAttribute('rows', '2');
  input.setAttribute('maxlength', '500');
  input.setAttribute('placeholder', NOTICES.aiPlaceholder);
  input.setAttribute('aria-label', NAMES.aiSend);
  input.setAttribute('data-ai', 'input');
  const sendBtn = button('ai-btn ai-btn-main', NAMES.aiSend, () => send(input.value));
  sendBtn.setAttribute('data-ai', 'send');
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(input.value); }
  });
  form.appendChild(input);
  form.appendChild(sendBtn);

  // 鍵の小窓(小窓の中に重ねる)
  const keyBox = make('div', 'ai-key');
  keyBox.hidden = true;
  keyBox.setAttribute('data-ai', 'key');
  keyBox.appendChild(make('p', 'ai-key-title', NOTICES.aiKeyTitle));
  keyBox.appendChild(make('p', 'ai-key-line', NOTICES.aiKeyLine));
  keyBox.appendChild(make('p', 'ai-key-line ai-key-warn', NOTICES.aiKeyWarn));
  const keyInput = make('input', 'ai-key-input');
  keyInput.setAttribute('type', 'password');
  keyInput.setAttribute('autocomplete', 'off');
  keyInput.setAttribute('spellcheck', 'false');
  keyInput.setAttribute('aria-label', NOTICES.aiKeyTitle);
  keyInput.setAttribute('data-ai', 'key-input');
  const keyErr = make('p', 'ai-key-err');
  keyErr.hidden = true;
  const keyActs = make('div', 'ai-key-acts');
  const keyCancel = button('ai-btn', NAMES.cancel, () => cancelKey());
  keyCancel.setAttribute('data-ai', 'key-cancel');
  const keyUse = button('ai-btn ai-btn-main', NAMES.aiUse, () => useKey());
  keyUse.setAttribute('data-ai', 'key-use');
  keyActs.appendChild(keyCancel);
  keyActs.appendChild(keyUse);
  keyInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); useKey(); }
    if (e.key === 'Escape') { e.preventDefault(); cancelKey(); }
  });
  keyBox.appendChild(keyInput);
  keyBox.appendChild(keyErr);
  keyBox.appendChild(keyActs);

  const tabs = make('div', 'ai-tabs');
  tabs.setAttribute('role', 'tablist');
  const tabFix = button('ai-tab', NAMES.aiTabFix, () => tab('fix'));
  tabFix.setAttribute('data-ai', 'tab-fix');
  const tabVoice = button('ai-tab', NAMES.aiTabVoice, () => tab('voice'));
  tabVoice.setAttribute('data-ai', 'tab-voice');
  for (const t of [tabFix, tabVoice]) t.setAttribute('role', 'tab');
  tabs.append(tabFix, tabVoice);
  const fixPane = make('div', 'ai-pane');
  fixPane.setAttribute('data-ai', 'fix');
  fixPane.append(note, log, chips, form);
  const voice = mountVoice({
    doc, make, button, studio, store: st, win,
    hasKeyFn: () => hasKey(st),
    needKey: (onSaved, onCancel) => { waitingFn = { onSaved, onCancel }; showKey(); },
    askVoice: callVoice,
    fetchSame: (rel) => win.fetch(`/${rel.slice(1)}`, { cache: 'no-store', redirect: 'error' }),
    ghFetch: typeof ghFetchFn === 'function' ? ghFetchFn : (...a) => win.fetch(...a),
    ghRepo, ghBots,
  });
  cleanups.push(() => voice.destroy());

  winEl.appendChild(head);
  winEl.appendChild(tabs);
  winEl.appendChild(fixPane);
  winEl.appendChild(voice.el);
  winEl.appendChild(keyBox);
  doc.body.appendChild(winEl);
  cleanups.push(() => winEl.remove());

  // ---- 状態 ----
  let busy = false;
  let waiting = null; // 待っている言葉(バグ①)
  let waitingFn = null; // 工房への声の待ち(鍵を保存したら onSaved・やめたら onCancel)
  let current = 'fix';
  function tab(name) {
    current = name === 'voice' ? 'voice' : 'fix';
    fixPane.hidden = current !== 'fix';
    voice.show(current === 'voice' && !winEl.hidden);
    voice.el.hidden = current !== 'voice';
    tabFix.setAttribute('aria-selected', String(current === 'fix'));
    tabVoice.setAttribute('aria-selected', String(current === 'voice'));
    if (current === 'fix' && !winEl.hidden) input.focus();
    return current;
  }
  // 工房への声の送り(鍵・月の上限・数え方はページの直しと同じ)。戻り { ok, body } か { ok:false, message, retryKey }
  async function callVoice(request, { chars, maxTokens }) {
    if (busy) return { ok: false, message: NOTICES.vWait };
    setBusy(true);
    try { return await callVoice0(request, { chars, maxTokens }); } finally { setBusy(false); }
  }
  async function callVoice0(request, { chars, maxTokens }) {
    if (!canSend({ now: Date.now(), chars, store: st })) return { ok: false, message: NOTICES.aiLimit };
    let r;
    try { r = await askAI({ key: loadKey(st), request, fetchFn: send0, endpoint }); } catch { r = { ok: false, kind: 'offline', status: 0, errorType: '' }; }
    if (!r.ok) {
      if (r.kind === 'timeout' || r.kind === 'shape' || r.kind === 'offline') add({ now: Date.now(), usage: { input_tokens: 0, cache_creation_input_tokens: chars * 2 + SYSTEM_TOKENS_GUESS, cache_read_input_tokens: 0, output_tokens: maxTokens }, store: st });
      const code = r.status || r.errorType ? ` ${NOTICE_FNS.aiCode[0](r.status, r.errorType)}` : '';
      return { ok: false, message: (NOTICES[ERR[r.kind]] || NOTICES.aiShape) + code, retryKey: r.kind === 'auth' };
    }
    add({ now: Date.now(), usage: r.usage, store: st });
    return { ok: true, body: r.body };
  }
  tab('fix');
  const cards = []; // { fix, pageId, before, el, skipped, parts }
  const groups = []; // 「全部入れる」の組 { list:[card], btn }

  function scrollDown() { log.scrollTop = log.scrollHeight; }
  function say(text, kind = 'ai') {
    const p = make('p', `ai-msg ai-msg-${kind}`, text);
    log.appendChild(p);
    scrollDown();
    return p;
  }
  function sayError(key, status, type) {
    const p = say(NOTICES[key] || NOTICES.aiShape, 'error');
    if (status !== undefined && (status || type)) p.appendChild(make('span', 'ai-code', ` ${NOTICE_FNS.aiCode[0](status, type)}`));
    return p;
  }
  function setBusy(on) {
    busy = on;
    sendBtn.disabled = on;
    for (const c of chips.children) c.disabled = on;
  }

  function open() {
    winEl.hidden = false;
    topBtn.setAttribute('aria-pressed', 'true');
    if (!hasKey(st) && current === 'fix') showKey(); else if (current === 'fix') input.focus(); else voice.show(true);
  }
  function close() {
    winEl.hidden = true;
    topBtn.setAttribute('aria-pressed', 'false');
    waiting = null;
    waitingFn = null;
    hideKey();
    clearGuide();
    voice.closed();
  }
  function showKey() {
    keyBox.hidden = false;
    keyErr.hidden = true;
    keyInput.value = '';
    keyInput.focus();
  }
  function hideKey() {
    keyBox.hidden = true;
    keyInput.value = '';
  }
  function useKey() {
    // 工房の鍵(kobo1:…)なら、GitHub の鍵・Claude の鍵・呼び名に分けて入れる(設計書 16-3)。Claude の鍵だけ貼る道も残す
    const kobo = looksKobo(keyInput.value);
    const r = kobo ? saveKoboKey(keyInput.value, st) : saveKey(keyInput.value, st);
    keyInput.value = '';
    if (!r.ok) {
      const why = { masked: NOTICES.aiKeyMasked, prefix: NOTICES.aiKeyPrefix, short: NOTICES.aiKeyShort, long: NOTICES.aiKeyLong, chars: NOTICES.aiKeyChars };
      keyErr.textContent = r.reason === 'storage' ? NOTICES.aiKeyStorage : kobo ? NOTICES.koboKeyShape : (why[r.why] || NOTICES.aiKeyShape);
      keyErr.hidden = false;
      keyInput.focus();
      return;
    }
    hideKey();
    const wf = waitingFn;
    waitingFn = null;
    if (wf) { wf.onSaved(); return; }
    const w = waiting;
    waiting = null;
    if (w) send(w); else if (current === 'fix') input.focus();
  }
  function cancelKey() {
    const wf = waitingFn;
    waitingFn = null;
    if (wf) { hideKey(); wf.onCancel(); return; }
    if (waiting && !input.value) input.value = waiting;
    waiting = null;
    hideKey();
    input.focus();
  }

  // ---- 送る ----
  async function send(textIn) {
    const text = typeof textIn === 'string' ? textIn.trim() : '';
    if (busy || !text) return false;
    // 鍵らしい字は送らず、待たせず、会話の欄にも出さない(安全点検 中-1・低-1)
    if (hasKeyLoose(text)) { input.value = ''; waiting = null; say(NOTICES.keyInText, 'error'); return false; }
    if (winEl.hidden) { winEl.hidden = false; topBtn.setAttribute('aria-pressed', 'true'); }
    if (current !== 'fix') tab('fix');
    if (!hasKey(st)) { waiting = text; input.value = ''; showKey(); return false; }
    const pageId = typeof studio.page === 'function' ? studio.page() : null;
    const pd = buildPageData(studio.site.read(), pageId, text);
    if (input.value.trim() === text) input.value = '';
    say(text, 'me');
    if (!pd.ok) { sayError(ERR[pd.reason] || 'aiShape'); return false; }
    if (!canSend({ now: Date.now(), chars: pd.chars, store: st })) { sayError('aiLimit'); return false; }
    setBusy(true);
    const thinking = say(NOTICES.aiThinking, 'ai');
    let r;
    try {
      r = await askAI({ key: loadKey(st), pageData: pd.data, fetchFn: send0, endpoint });
    } catch {
      r = { ok: false, kind: 'offline', status: 0, errorType: '' };
    }
    thinking.remove();
    setBusy(false);
    if (!r.ok) {
      // 払いが済んだか分からない終わり方は、見込みの最大を数える(安全点検の所見 1。少なく数えない)
      if (r.kind === 'timeout' || r.kind === 'shape' || r.kind === 'offline') add({ now: Date.now(), usage: { input_tokens: 0, cache_creation_input_tokens: pd.chars * 2 + SYSTEM_TOKENS_GUESS, cache_read_input_tokens: 0, output_tokens: MAX_TOKENS }, store: st });
      sayError(ERR[r.kind] || 'aiShape', r.status, r.errorType);
      if (r.kind === 'auth') { waiting = text; showKey(); }
      return false;
    }
    add({ now: Date.now(), usage: r.usage, store: st });
    const ans = readAnswer(r.body, pd.data, maskText);
    if (!ans.ok) { sayError(ERR[ans.reason] || 'aiShape'); return false; }
    if (ans.message) say(ans.message, 'ai');
    const site = studio.site.read();
    const fixes = ans.fixes.filter((f) => fixFits(site, pageId, f));
    const made = fixes.map((f) => addCard(f, pageId, site));
    if (made.length >= 2) addAllButton(made);
    refresh();
    return true;
  }

  // ---- カード ----
  function whereText(site, pageId, fix) {
    const at = locate(site, pageId, fix.target);
    if (!at) return '';
    const kind = at.el['\u7a2e\u985e'];
    const body = at.el['\u4e2d\u8eab'] || {};
    const label = NAMES[KIND_LABEL[kind]] || NAMES.part;
    const t = typeof body['\u5b57'] === 'string' ? body['\u5b57'] : '';
    return t ? `${label} ${Q_OPEN}${short(t, 12)}${Q_CLOSE}` : label;
  }
  function addCard(fix, pageId, site) {
    const el = make('div', 'ai-card');
    el.setAttribute('data-ai', 'card');
    el.setAttribute('tabindex', '0');
    el.appendChild(make('p', 'ai-card-what', fix.what));
    const where = make('p', 'ai-card-where', `${whereText(site, pageId, fix)} \u00b7 ${NAMES.aiPcOnly}`);
    el.appendChild(where);
    const before = currentValue(site, pageId, fix);
    const label = NAMES[OP_LABEL[fix.op]];
    const diff = fix.op === 'move' ? label
      : fix.op === 'replaceText' || fix.op === 'setAlt'
        ? `${label}: ${Q_OPEN}${short(before || '', 40)}${Q_CLOSE} \u2192 ${Q_OPEN}${short(fix.value, 80)}${Q_CLOSE}`
        : `${label}: ${before === '' ? NAMES.lkUnset : before + (UNIT[fix.op] || '')} \u2192 ${fix.value}${UNIT[fix.op] || ''}`;
    el.appendChild(make('p', 'ai-card-diff', diff));
    el.appendChild(make('p', 'ai-card-why', fix.why));
    const acts = make('div', 'ai-card-acts');
    const status = make('p', 'ai-card-status');
    const card = { fix, pageId, before, el, skipped: false };
    const applyBtn = button('ai-btn ai-btn-main', NAMES.aiApply, () => doApply(card));
    applyBtn.setAttribute('data-ai', 'apply');
    const skipBtn = button('ai-btn', NAMES.aiSkip, () => { card.skipped = true; refresh(); });
    skipBtn.setAttribute('data-ai', 'skip');
    const redoBtn = button('ai-btn', NAMES.aiRedo, () => { card.skipped = false; doApply(card); });
    redoBtn.setAttribute('data-ai', 'redo');
    acts.appendChild(applyBtn);
    acts.appendChild(skipBtn);
    acts.appendChild(redoBtn);
    el.appendChild(acts);
    el.appendChild(status);
    card.parts = { applyBtn, skipBtn, redoBtn, status };
    const show = () => showGuide(card);
    el.addEventListener('mouseenter', show);
    el.addEventListener('focusin', show);
    el.addEventListener('mouseleave', clearGuide);
    el.addEventListener('focusout', clearGuide);
    log.appendChild(el);
    cards.push(card);
    scrollDown();
    return card;
  }
  function addAllButton(list) {
    const wrap = make('div', 'ai-all');
    const btn = button('ai-btn ai-btn-main', NAMES.aiAll, () => {
      if (studio.readOnly) { sayError('aiReadOnly'); return; }
      const todo = list.filter((c) => !c.skipped);
      const r = applyAll(studio, todo[0] ? todo[0].pageId : null, todo.map((c) => c.fix));
      if (!r.ok && r.reason !== 'none') sayError(r.reason === 'readOnly' ? 'aiReadOnly' : 'aiApplyFailed');
      refresh();
    });
    btn.setAttribute('data-ai', 'all');
    wrap.appendChild(btn);
    if (list.some((c) => c.fix.op === 'replaceText')) wrap.appendChild(make('p', 'ai-all-note', NOTICES.aiTextOne));
    log.appendChild(wrap);
    groups.push({ list, btn });
    scrollDown();
  }
  function doApply(card) {
    if (studio.readOnly) { sayError('aiReadOnly'); return; }
    const r = applyFix(studio, card.pageId, card.fix);
    if (!r.ok) sayError(r.reason === 'readOnly' ? 'aiReadOnly' : 'aiApplyFailed');
    refresh();
  }
  function refresh() {
    let site;
    try { site = studio.site.read(); } catch { return; }
    const ro = !!studio.readOnly;
    for (const c of cards) {
      const s = stateOf(site, c.pageId, c.fix);
      const p = c.parts;
      p.applyBtn.hidden = !(s === 'pending' && !c.skipped);
      p.skipBtn.hidden = !(s === 'pending' && !c.skipped);
      p.redoBtn.hidden = !(s === 'pending' && c.skipped);
      p.applyBtn.disabled = ro;
      p.redoBtn.disabled = ro;
      p.status.textContent = s === 'in' ? NAMES.aiApplied : s === 'gone' ? NAMES.aiGone : c.skipped ? NAMES.aiSkipped : '';
      c.el.dataset.state = s === 'pending' && c.skipped ? 'skipped' : s;
    }
    for (const g of groups) {
      const left = g.list.filter((c) => !c.skipped && c.fix.op !== 'replaceText' && stateOf(site, c.pageId, c.fix) === 'pending');
      g.btn.disabled = ro || left.length === 0;
    }
  }
  const offSite = typeof studio.on === 'function' ? studio.on((e) => { if (e && (e.type === 'site' || e.type === 'page')) refresh(); }) : null;
  if (typeof offSite === 'function') cleanups.push(offSite);

  // ---- 乗せると当たる所に枠 ----
  function showGuide(card) {
    const ov = studio.overlay;
    if (!ov || typeof ov.stageRectOf !== 'function' || !ov.guide) return;
    if (typeof studio.page === 'function' && studio.page() !== card.pageId) return;
    try {
      const r = ov.stageRectOf(card.fix.target);
      if (r) ov.guide.box(r, { kind: 'drop' });
    } catch { /* \u6e2c\u308a\u304c\u307e\u3060\u7121\u3044 */ }
  }
  function clearGuide() {
    const ov = studio.overlay;
    try { if (ov && ov.guide) ov.guide.clear(); } catch { /* \u5c64\u304c\u307e\u3060\u7121\u3044 */ }
  }

  return {
    active: true,
    open,
    close,
    send,
    tab,
    voice,
    destroy() { for (const f of cleanups.splice(0)) { try { f(); } catch { /* \u5916\u3059\u6642\u306e\u30df\u30b9 */ } } },
  };
}
