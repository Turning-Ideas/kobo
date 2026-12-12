// ai-voice-ui.js : AI の小窓の「工房への声」の面(設計書 改善を集めるAI 2 章・単位 V3)
// ai-chat.js が作って小窓に入れる。鍵・月の上限・送り口は ai-chat.js から借りる(call・needKey)。
// 画面の字は words.mjs だけ(このファイルに日本語の字は書かない)。innerHTML・style の属性は使わない。
// data-ai: voice・v-log・v-chip-*・v-input・v-send・v-self・v-count・v-sheet-open・v-memo(data-state)・v-add・v-skip・v-undo・
//   v-sheet・v-summary・v-copy・v-save・v-clear・v-back・v-self-box・v-self-title・v-self-trouble・v-self-add・v-self-cancel・v-new
import { NAMES, NOTICES } from '../v4/words.mjs';
import { buildVoiceData, readVoiceAnswer, MAX_TURNS, MAX_ASKS } from './ai-voice-schema.mjs';
import { readMemos, addMemo, removeMemo, clearMemos, restoreMemos, toMarkdown } from './ai-voice-memos.mjs';
import { maskText, hasKeyLoose } from './ai-page-data.mjs';
import { mountBig } from './ai-big-ui.js';

const ROSTER_URL = '/%E5%90%8D%E7%B0%BF.json';
// 会話がこれより長いと「新しく始める」を出す。メモのあとに残す 4 つ + 聞き返し 3 回 + 4 回目でも届く長さ(コード点検 2026-12-13 の 2)
const LONG_TURNS = 16;
// 1 つの頼み(メモが出るか、新しく始めるまで)で AI を呼ぶ上限(聞き返し 3 + メモ 1 + 決まり破りの頼み直し 1。設計書_使いながら直すAI 21-10 の 4)
export const MAX_CALLS = 5;
const KEEP_AFTER_MEMO = 4; // メモのあとに残す話(言い直しをつなぐ。21-10 の 1)

export function mountVoice({ doc, make, button, studio, store, askVoice, needKey, hasKeyFn, win, fetchSame, kagi, ghRepo, ghBots }) {
  const el = make('div', 'ai-pane ai-voice');
  el.setAttribute('data-ai', 'voice');
  el.hidden = true;
  const line = make('p', 'ai-note', `${NOTICES.vLine}。${NOTICES.vPrivacy}`);
  const log = make('div', 'ai-log');
  log.setAttribute('aria-live', 'polite');
  log.setAttribute('data-ai', 'v-log');
  const chips = make('div', 'ai-chips');
  const form = make('div', 'ai-form');
  const input = make('textarea', 'ai-input');
  input.setAttribute('rows', '2');
  input.setAttribute('maxlength', '500');
  input.setAttribute('placeholder', NOTICES.vPlaceholder);
  input.setAttribute('aria-label', NAMES.aiTabVoice);
  input.setAttribute('data-ai', 'v-input');
  const sendBtn = button('ai-btn ai-btn-main', NAMES.aiSend, () => send(input.value));
  sendBtn.setAttribute('data-ai', 'v-send');
  form.append(input, sendBtn);
  for (const k of ['vAsk1', 'vAsk2', 'vAsk3']) {
    const c = button('ai-chip', NOTICES[k], () => { input.value = `${NOTICES[k]}: `; input.focus(); });
    c.setAttribute('data-ai', `v-chip-${k}`);
    chips.appendChild(c);
  }
  const bar = make('div', 'ai-vbar');
  const count = make('span', 'ai-vcount');
  count.setAttribute('data-ai', 'v-count');
  const selfBtn = button('ai-btn', NAMES.vSelf, () => openSelf());
  selfBtn.setAttribute('data-ai', 'v-self');
  const sheetBtn = button('ai-btn', NAMES.vSheet, () => openSheet());
  sheetBtn.setAttribute('data-ai', 'v-sheet-open');
  // 大きい直し(紫のカード・頼みの段・歴史。ai-big-ui.js)。置き場の設定が空なら頼まない
  const big = mountBig({ doc, make, button, store, win, log, kagi, ...(ghRepo !== undefined ? { repo: ghRepo } : {}), ...(ghBots !== undefined ? { bots: ghBots } : {}) });
  bar.append(count, selfBtn, sheetBtn, big.histOpen);

  // まとめの面(小窓の中に重ねる)
  const sheet = make('div', 'ai-sheet');
  sheet.hidden = true;
  sheet.setAttribute('data-ai', 'v-sheet');
  sheet.appendChild(make('p', 'ai-key-title', NAMES.aiTabVoice));
  sheet.appendChild(make('p', 'ai-key-line', NOTICES.vSheetNote));
  const summary = make('pre', 'ai-summary');
  summary.setAttribute('data-ai', 'v-summary');
  summary.setAttribute('tabindex', '0');
  const sheetMsg = make('p', 'ai-key-line');
  sheetMsg.setAttribute('aria-live', 'polite');
  const sheetActs = make('div', 'ai-key-acts');
  const copyBtn = button('ai-btn ai-btn-main', NAMES.vCopy, () => copy());
  copyBtn.setAttribute('data-ai', 'v-copy');
  const saveBtn = button('ai-btn', NAMES.vSave, () => saveFile());
  saveBtn.setAttribute('data-ai', 'v-save');
  const clearBtn = button('ai-btn', NAMES.vClear, () => clearAll());
  clearBtn.setAttribute('data-ai', 'v-clear');
  const backBtn = button('ai-btn', NAMES.vBack, () => { sheet.hidden = true; });
  backBtn.setAttribute('data-ai', 'v-back');
  sheetActs.append(copyBtn, saveBtn, clearBtn, backBtn);
  sheet.append(summary, sheetMsg, sheetActs);

  // 自分で書くメモ(鍵が無い時・AI が失敗した時。AI は呼ばない)
  const selfBox = make('div', 'ai-sheet');
  selfBox.hidden = true;
  selfBox.setAttribute('data-ai', 'v-self-box');
  selfBox.appendChild(make('p', 'ai-key-title', NAMES.vSelf));
  const selfTitle = make('input', 'ai-key-input');
  selfTitle.setAttribute('maxlength', '40');
  selfTitle.setAttribute('aria-label', NOTICES.vSelfTitle);
  selfTitle.setAttribute('placeholder', NOTICES.vSelfTitle);
  selfTitle.setAttribute('data-ai', 'v-self-title');
  const selfTrouble = make('textarea', 'ai-input');
  selfTrouble.setAttribute('rows', '4');
  selfTrouble.setAttribute('maxlength', '200');
  selfTrouble.setAttribute('aria-label', NOTICES.vSelfTrouble);
  selfTrouble.setAttribute('placeholder', NOTICES.vSelfTrouble);
  selfTrouble.setAttribute('data-ai', 'v-self-trouble');
  const selfErr = make('p', 'ai-key-err');
  selfErr.hidden = true;
  const selfActs = make('div', 'ai-key-acts');
  const selfCancel = button('ai-btn', NAMES.cancel, () => { selfBox.hidden = true; input.focus(); });
  selfCancel.setAttribute('data-ai', 'v-self-cancel');
  const selfAdd = button('ai-btn ai-btn-main', NAMES.vAdd, () => addSelf());
  selfAdd.setAttribute('data-ai', 'v-self-add');
  selfActs.append(selfCancel, selfAdd);
  selfBox.append(selfTitle, selfTrouble, selfErr, selfActs);

  el.append(line, log, chips, form, bar, sheet, selfBox, ...big.sheets);
  log.appendChild(make('p', 'ai-msg ai-msg-ai', NOTICES.vHello));

  // ---- 状態 ----
  let turns = []; // { who:'me'|'ai', text }
  let asked = 0;        // この頼みで聞き返した数(0〜MAX_ASKS)
  let calls = 0;        // この頼みで AI を呼んだ数(MAX_CALLS まで)
  let lastMemo = null;  // 直前のメモ(言い直しの時に AI に渡す)
  let busy = false;
  let ban = '';
  let clearedBackup = null;

  // 工房の版(名簿.json の 工房の版)。読めなければ空
  (async () => {
    try {
      const r = await fetchSame(ROSTER_URL);
      const j = r && r.ok ? await r.json() : null;
      if (j && typeof j['\u5de5\u623f\u306e\u7248'] === 'string') ban = j['\u5de5\u623f\u306e\u7248'];
    } catch { ban = ''; }
  })();

  const say = (text, kind) => { const p = make('p', `ai-msg ai-msg-${kind}`, text); log.appendChild(p); log.scrollTop = log.scrollHeight; return p; };
  function render() {
    const r = readMemos(store);
    count.textContent = `${NAMES.vMemo} ${r.memos.length}`;
    return r;
  }
  function ctx() {
    const c = {};
    try { const k = studio.left && studio.left.current && studio.left.current(); if (k) c.panel = String(k); } catch { /* \u7121\u3044 */ }
    try { if (typeof studio.moveMode === 'function') c.mode = String(studio.moveMode()); } catch { /* \u7121\u3044 */ }
    try { if (typeof studio.width === 'function') { const wd = studio.width(); c.width = String(wd && typeof wd === 'object' ? wd.kind : wd); } } catch { /* none */ }
    if (ban) c.ban = ban;
    if (big && typeof big.stage === 'string') c.stage = big.stage;
    return c;
  }
  // 自分で書くメモの場面: 開いている欄・動かし方・幅を画面の名前で(足す / 自由 / PC)
  const scene = () => { const c = ctx(); return [c.panel, c.mode, c.width].filter(Boolean).map((k) => (Object.prototype.hasOwnProperty.call(NAMES, k) ? NAMES[k] : k)).join(' / '); };

  function addMemoReason(r) {
    if (r.reason === 'full') return NOTICES.vFull;
    if (r.reason === 'broken') return NOTICES.vBroken;
    return NOTICES.vStoreFail;
  }

  function memoCard(m) {
    const box = make('div', 'ai-card ai-vmemo');
    box.setAttribute('data-ai', 'v-memo');
    box.dataset.state = 'new';
    box.appendChild(make('p', 'ai-card-what', m.title));
    const rows = [[NAMES.vIntent, m.intent], [NAMES.vScene, m.scene], [NAMES.vTrouble, m.trouble], [NAMES.vIdea, m.idea], [NAMES.vWeight, `${NAMES[`v_${m.weight}`] || m.weight}${m.weightNote ? ` (${m.weightNote})` : ''}`]];
    for (const [k, v] of rows) if (v) box.appendChild(make('p', 'ai-card-why', `${k}: ${v}`));
    if (m.unsure) { const u = make('p', 'ai-card-why', NOTICES.vUnsure); u.setAttribute('data-ai', 'v-unsure'); box.appendChild(u); }
    const acts = make('div', 'ai-card-acts');
    const status = make('span', 'ai-card-state');
    const addB = button('ai-btn ai-btn-main', NAMES.vAdd, () => {
      const r = addMemo(m, { store, ban });
      if (!r.ok) { status.textContent = addMemoReason(r); acts.replaceChildren(addB, skipB, status); return; }
      savedId = r.memo.id;
      box.dataset.state = 'in';
      status.textContent = NOTICES.vAdded;
      acts.replaceChildren(status, undoB);
      render();
    });
    addB.setAttribute('data-ai', 'v-add');
    const skipB = button('ai-btn', NAMES.vSkip, () => { box.dataset.state = 'out'; status.textContent = NOTICES.vSkipped; acts.replaceChildren(status, undoB); });
    skipB.setAttribute('data-ai', 'v-skip');
    let savedId = null;
    const undoB = button('ai-btn', NAMES.vUndo, () => {
      if (savedId) { removeMemo(savedId, { store }); savedId = null; render(); }
      box.dataset.state = 'new';
      acts.replaceChildren(addB, skipB);
    });
    undoB.setAttribute('data-ai', 'v-undo');
    acts.append(addB, skipB);
    box.appendChild(acts);
    log.appendChild(box);
    log.scrollTop = log.scrollHeight;
    return box;
  }

  async function send(textIn) {
    const text = typeof textIn === 'string' ? textIn.trim() : '';
    if (busy || !text) return false;
    if (hasKeyLoose(text)) { input.value = ''; say(NOTICES.keyInText, 'error'); return false; } // 安全点検 中-1
    if (!(await hasKeyFn())) { needKey(() => send(text), () => { say(NOTICES.vNoKeyHint, 'ai'); input.value = text; }); input.value = ''; return false; }
    if (turns.length >= LONG_TURNS) { say(NOTICES.vLong, 'error'); showNew(); return false; }
    if (calls >= MAX_CALLS) { say(NOTICES.vLimit, 'error'); showNew(); return false; }
    if (input.value.trim() === text) input.value = '';
    say(text, 'me');
    turns.push({ who: 'me', text });
    busy = true;
    sendBtn.disabled = true;
    const thinking = say(NOTICES.aiThinking, 'ai');
    let ans = null;
    let fail = null;
    // 聞き返しを使いきったのに、AI がまだ聞き返した時は、出さずにもう一度だけ「メモを書いて」と頼む(21-10 の 4)
    for (let again = 0; again < 2 && calls < MAX_CALLS; again++) {
      const data = buildVoiceData({ turns, ctx: ctx(), asked, mustMemo: asked >= MAX_ASKS || again > 0, lastMemo, maskFn: maskText });
      calls++;
      const r = await askVoice(data);
      // 届かなかった呼び出し(通信の失敗)は、この頼みの回数に数えない(コード点検 2026-12-13 の 9)
      if (!r.ok) { calls--; fail = r; break; }
      const a = readVoiceAnswer(r.body, maskText);
      if (!a.ok) { fail = { answer: a }; break; }
      if (a.asking && !a.memo && asked >= MAX_ASKS) continue;
      ans = a;
      break;
    }
    thinking.remove();
    busy = false;
    sendBtn.disabled = false;
    if (fail && !fail.answer) {
      say(fail.message, 'error');
      say(NOTICES.vNoKeyHint, 'ai');
      if (fail.retryKey) needKey(() => send(text), () => {});
      turns.pop();
      return false;
    }
    if (fail) { const reason = fail.answer.reason; say(NOTICES[reason === 'refusal' ? 'aiRefusal' : reason === 'cut' ? 'aiCut' : 'aiShape'], 'error'); say(NOTICES.vNoKeyHint, 'ai'); return false; }
    if (!ans) { say(calls >= MAX_CALLS ? NOTICES.vLimit : NOTICES.vMustFail, 'error'); showNew(); return false; }
    if (ans.message) { say(ans.message, 'ai'); turns.push({ who: 'ai', text: ans.message }); }
    // 下書きが確かめで落ちた時・字が出せない答えの時は、何も出ない画面にしない(コード点検 2026-12-13 の 6・7)
    if (ans.dropped) say(NOTICES.vDropped, 'error');
    else if (!ans.memo && !ans.message) say(NOTICES.aiShape, 'error');
    if (ans.memo) {
      memoCard(ans.memo);
      big.card(ans.memo, ans.bigArea);
      lastMemo = ans.memo;
      asked = 0;
      calls = 0;
      turns = turns.slice(-KEEP_AFTER_MEMO);
    } else if (ans.asking && !ans.dropped && ans.message) asked = Math.min(asked + 1, MAX_ASKS); // 話がそれた時・落ちたメモ・人に見えない聞き返しは数えない(21-10 の 3)
    if (turns.length > LONG_TURNS) turns = turns.slice(-MAX_TURNS); // LONG_TURNS の検査の後に足した分だけ、念のため切る
    return true;
  }

  let newBtn = null;
  function showNew() {
    if (newBtn) return;
    newBtn = button('ai-btn', NAMES.vNew, () => { turns = []; asked = 0; calls = 0; lastMemo = null; newBtn.remove(); newBtn = null; say(NOTICES.vHello, 'ai'); input.focus(); });
    newBtn.setAttribute('data-ai', 'v-new');
    log.appendChild(newBtn);
  }

  function openSelf() {
    selfTitle.value = '';
    selfTrouble.value = '';
    selfErr.hidden = true;
    selfBox.hidden = false;
    selfTitle.focus();
  }
  function addSelf() {
    const t = selfTitle.value.trim();
    const tr = selfTrouble.value.trim();
    if (!t || !tr) { selfErr.textContent = NOTICES.vSelfNeed; selfErr.hidden = false; return; }
    const memo = { title: maskText(t).text, trouble: maskText(tr).text, scene: scene(), idea: '', weight: 'mid', weightNote: '' };
    const r = addMemo(memo, { store, ban, self: true });
    if (!r.ok) { selfErr.textContent = addMemoReason(r); selfErr.hidden = false; return; }
    selfBox.hidden = true;
    say(NOTICES.vAdded, 'ai');
    asked = 0; calls = 0; // 自分で書いたら、この頼みは終わり(21-10 の 4)
    render();
  }

  const labels = () => ({ head: NAMES.aiTabVoice, ban: NAMES.vBan, noBan: NAMES.vNoBan, scene: NAMES.vScene, trouble: NAMES.vTrouble, idea: NAMES.vIdea, weight: NAMES.vWeight, weights: { high: NAMES.v_high, mid: NAMES.v_mid, low: NAMES.v_low }, self: NAMES.vSelfMark });
  const today = () => { const d = new Date(Date.now() + 9 * 3600 * 1000); return d.toISOString().slice(0, 10); };
  function summaryText() {
    const r = readMemos(store);
    return r.memos.length ? toMarkdown(r.memos, { L: labels(), ban, day: today() }) : '';
  }
  function openSheet() {
    const r = render();
    const t = summaryText();
    summary.textContent = t || (r.broken ? NOTICES.vBroken : NOTICES.vEmpty);
    copyBtn.disabled = !t;
    saveBtn.disabled = !t;
    clearBtn.disabled = !t && !r.broken;
    sheetMsg.textContent = '';
    sheet.hidden = false;
    backBtn.focus();
  }
  async function copy() {
    const t = summaryText();
    try { await win.navigator.clipboard.writeText(t); sheetMsg.textContent = NOTICES.vCopied; } catch { sheetMsg.textContent = NOTICES.vCopyFail; }
  }
  function saveFile() {
    const t = summaryText();
    try {
      const url = win.URL.createObjectURL(new win.Blob([t], { type: 'text/markdown;charset=utf-8' }));
      const a = make('a');
      a.href = url;
      a.download = `${NAMES.aiTabVoice}_${today()}.md`;
      doc.body.appendChild(a);
      a.click();
      a.remove();
      win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
      sheetMsg.textContent = NOTICES.vSaved;
    } catch { sheetMsg.textContent = NOTICES.vStoreFail; }
  }
  function clearAll() {
    const c = clearMemos({ store });
    clearedBackup = c.ok ? c.backup : null;
    render();
    summary.textContent = NOTICES.vEmpty;
    copyBtn.disabled = true;
    saveBtn.disabled = true;
    clearBtn.disabled = true;
    sheetMsg.textContent = NOTICES.vCleared;
    if (clearedBackup !== null) {
      const undo = button('ai-btn', NAMES.vUndo, () => { restoreMemos(clearedBackup, { store }); clearedBackup = null; undo.remove(); openSheet(); });
      undo.setAttribute('data-ai', 'v-clear-undo');
      sheetMsg.appendChild(undo);
    }
  }

  input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(input.value); } });
  render();
  if (readMemos(store).broken) say(NOTICES.vBroken, 'error');

  return {
    el,
    show(on) { el.hidden = !on; big.show(!!on); if (on) { render(); input.focus(); } },
    // 小窓を閉じた時: 空にするの取り消しは消える(設計書 2-4)。重ねた面も閉じる。頼みの段を読むのも止める
    closed() { clearedBackup = null; sheetMsg.textContent = ''; sheet.hidden = true; selfBox.hidden = true; big.closed(); },
    destroy() { big.destroy(); },
    big,
    send,
  };
}
