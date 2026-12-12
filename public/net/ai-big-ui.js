// ai-big-ui.js : 工房への声の面に足す「大きい直し」(設計書_使いながら直すAI 11 章・12 章・14 章。単位 U6')
// ai-voice-ui.js が作って使う。鍵はこの窓に置かない(設計書_使いながら直すAI 20 章)。GitHub とのやりとりは kagi-client.mjs(鍵の窓)だけ・置き場の設定は gh-config.mjs だけ。
// 読むだけ(段・一覧)は鍵の窓の橋、頼む・言い直す・全員に入れる・やめる・戻す・鍵を入れるは、鍵の窓の確かめの窓(人が押す)。
// 画面の字は words.mjs だけ(このファイルの字の並びに日本語を書かない)。innerHTML・style の属性は使わない。GitHub から来た字は textContent で出す。
// できる事はデザイナーの鍵(Issues だけ)で「頼みの欄を作る・書き足す・印を付ける・読む」だけ。Merge・閉じる・戻すは GitHub の機械がする。
// data-ai: big-card・big-ask・big-state・big-body・big-body-text・big-body-send・
//   big-body-cancel・big-run・big-step(data-step・data-mark)・big-status・big-note・big-trial・big-merge・big-again・big-again-input・
//   big-again-send・big-stop・big-confirm・big-confirm-text・big-confirm-yes・big-confirm-no・big-hist-open・big-hist・big-hist-list・
//   big-hist-row・big-revert・big-hist-back
import { NAMES, NOTICES } from '../v4/words.mjs';
import { hideGh } from './gh-key.mjs';
import { maskText, hasKeyLoose } from './ai-page-data.mjs';
import { ghVia } from './kagi-client.mjs';
import * as cfg from './gh-config.mjs';

export const REQ_STORE_NAME = 'nocode-koubou-gh-req';
export const LOGIN_STORE_NAME = 'nocode-koubou-gh-login';
export const POLL_MS = 20000;
const DONE = ['merged', 'closed', 'limit', 'timeout', 'stopped', 'reverted'];
const HIST_MAX = 10;

const WORD_OF = {
  masked: 'ghMasked', classic: 'ghClassic', prefix: 'ghPrefix', short: 'ghShort', long: 'ghLong', chars: 'ghChars', storage: 'ghStore',
  notVisible: 'ghNotVisible', expired: 'ghExpired', pending: 'ghPending', noPermission: 'ghNoPerm', busy: 'ghBusy', bad: 'ghBad',
  network: 'ghNetwork', timeout: 'ghTimeout', server: 'ghServer', input: 'ghInput',
};
// 断りの理由(鍵の形の why・通信の kind)→ 画面の字。知らない理由は「止まっています」
export const ghWord = (k) => NOTICES[WORD_OF[k]] || NOTICES.ghServer;
const KEY_TROUBLE = ['expired', 'pending', 'noPermission', 'notVisible'];

// 頼みの本文(設計書 2-1 の型)。メモの字だけを使う(作っているページの中身は入れない。メモの字は前から伏せてある)
// 頼みの欄は公開の置き場に載る。書く字は、どれも鍵(GitHub・Anthropic)・メール・電話・住所を伏せてから(安全点検 中-1)
// 版の名前(kobo-ban-YYYYMMDD-HHMM・日本時間)を、人の読む形「2026年12月10日 15:00」にする。形が違う時は、そのまま返す(ミスの記録 A-17)
export function verLabel(ver) {
  const m = /^kobo-ban-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(typeof ver === 'string' ? ver : '');
  if (!m) return typeof ver === 'string' ? ver : '';
  return `${m[1]}年${Number(m[2])}月${Number(m[3])}日 ${m[4]}:${m[5]}`;
}

export const cleanPublic = (v) => maskText(hideGh(typeof v === 'string' ? v : '')).text;

// 変える所の字(look / template / それ以外=工房の動き)
export const whereName = (area) => (area === 'template' ? NAMES.bigTemplate : area === 'look' ? NAMES.bigLook : area === 'maker' ? NAMES.bigMaker : NAMES.bigWork);
// カードを出すか: 段 1 は見た目・テンプレートだけ。全部の時は、メモがある全部の要望(設計書 19 章)。大きさで分けない(21-12)
// maker(機械の AI が守りのために断る所)も、段「全部」ならカードを出し、[それでも頼む] にする(21-11 の Q21-4。maker は守りではない)
export const showCard = (area, stage = cfg.STAGE) => area === 'look' || area === 'template' || stage === 'all';

export function requestText(memo, area) {
  const m = memo && typeof memo === 'object' ? memo : {};
  const s = (v) => { const t = cleanPublic(v).trim(); return t || '-'; };
  const where = whereName(area);
  return {
    title: [...s(m.title)].slice(0, 40).join(''),
    // 「つまり」は画面の AI のまとめ。人の言葉の 3 行と食い違えば、機械の AI は人の言葉を取る(21-11 の Q21-5。置き場の型/CLAUDE.md の 4)
    body: [
      ...(typeof m.intent === 'string' && cleanPublic(m.intent).trim() ? [`${NOTICES.bigQIntent}: ${s(m.intent)}`] : []),
      `${NAMES.bigQWhere}: ${s(m.scene)}`, `${NAMES.bigQTrouble}: ${s(m.trouble)}`, `${NAMES.bigQWant}: ${s(m.idea)}`, `${NAMES.bigWhere}: ${where}`,
      ...(m.unsure === true ? [NOTICES.bigUnsureLine] : []),
    ].join('\n'),
  };
}

// 試しの工房の URL は、申し出の番号だけから組む(機械の書いた URL の字は使わない)
export function trialUrl(pr, host = cfg.TRIAL_HOST) {
  if (!Number.isInteger(pr) || pr < 1 || pr > 999999999) return '';
  if (typeof host !== 'string' || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(host)) return '';
  return `https://pr-${pr}.${host}`;
}

// 段の表示: 4 つの段のどこか・印(ok / now / ng)と、出す知らせ
export function viewOf(st) {
  const s = st ? st.state : null;
  if (!s) return { at: 1, mark: 'now', msg: NOTICES.bigWorking };
  if (s === 'working') return { at: 1, mark: 'now', msg: NOTICES.bigWorking };
  if (s === 'rebasing') return { at: 1, mark: 'now', msg: NOTICES.bigRebasing };
  if (s === 'checking') return { at: 2, mark: 'now', msg: NOTICES.bigWorking };
  if (s === 'failed') return { at: 2, mark: 'ng', msg: NOTICES.bigFailed };
  if (s === 'passed') return { at: 3, mark: 'ok', msg: NOTICES.bigPassed };
  if (s === 'merged' || s === 'reverted') return { at: 3, mark: 'ok', msg: NOTICES.bigMerged, done: true };
  if (s === 'closed') return { at: 0, mark: 'ng', msg: NOTICES.bigClosed, done: true };
  if (s === 'limit') return { at: 1, mark: 'ng', msg: NOTICES.bigLimit, done: true };
  if (s === 'timeout') return { at: 1, mark: 'ng', msg: NOTICES.bigTimeout };
  if (s === 'busy') return { at: 1, mark: 'ng', msg: NOTICES.bigBusy };
  return { at: 1, mark: 'ng', msg: NOTICES.bigStopped, done: true };
}

const readReq = (store) => {
  try {
    const v = store ? JSON.parse(store.getItem(REQ_STORE_NAME) || 'null') : null;
    return v && Number.isInteger(v.issue) && v.issue > 0 ? { issue: v.issue, title: typeof v.title === 'string' ? v.title.slice(0, 40) : '' } : null;
  } catch { return null; }
};
const writeReq = (store, v) => { try { if (store) store.setItem(REQ_STORE_NAME, v ? JSON.stringify(v) : 'null'); } catch { /* none */ } };
const readLogin = (store) => { try { const v = store ? store.getItem(LOGIN_STORE_NAME) : null; return typeof v === 'string' && /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(v) ? v : ''; } catch { return ''; } };

// kagi: 鍵の窓の口(kagi-client.mjs の makeKagi)。hasGh() と open('keys') を使う
export function mountBig({ doc, make, button, store, win, log, kagi, repo = cfg.REPO, bots = cfg.BOTS, pollMs = POLL_MS, gh = ghVia(kagi), stage = cfg.STAGE }) {
  const ready = !!gh.parseRepo(repo);
  const call = (fn, args) => fn({ repo, ...args });
  const hasGh = () => !!(kagi && kagi.hasGh()) && !keyAgain;
  let keyAgain = false; // 鍵が切れた・断られた時、次に押した時に鍵の窓を開く
  const scrollDown = () => { log.scrollTop = log.scrollHeight; };

  // ---- 重ねる面(本文・確かめ・歴史) ----
  const sheet = (name) => { const s = make('div', 'ai-sheet ai-big-sheet'); s.hidden = true; s.setAttribute('data-ai', name); return s; };

  const bodySheet = sheet('big-body');
  const bodyText = make('pre', 'ai-summary');
  bodyText.setAttribute('data-ai', 'big-body-text');
  bodyText.setAttribute('tabindex', '0');
  const bodyMsg = make('p', 'ai-key-err');
  bodyMsg.hidden = true;
  bodyMsg.setAttribute('aria-live', 'polite');
  const bodyActs = make('div', 'ai-key-acts');
  const bodyCancel = button('ai-btn', NAMES.cancel, () => { bodySheet.hidden = true; });
  bodyCancel.setAttribute('data-ai', 'big-body-cancel');
  const bodySend = button('ai-btn ai-btn-main', NAMES.bigAskThis, () => sendRequest());
  bodySend.setAttribute('data-ai', 'big-body-send');
  bodyActs.append(bodyCancel, bodySend);
  bodySheet.append(make('p', 'ai-key-title', NOTICES.bigBodyTitle), bodyText, bodyMsg, bodyActs);

  const confirmSheet = sheet('big-confirm');
  const confirmText = make('p', 'ai-key-title');
  confirmText.setAttribute('data-ai', 'big-confirm-text');
  const confirmActs = make('div', 'ai-key-acts');
  const confirmNo = button('ai-btn', NAMES.cancel, () => { confirmSheet.hidden = true; onYes = null; });
  confirmNo.setAttribute('data-ai', 'big-confirm-no');
  const confirmYes = button('ai-btn ai-btn-main', NAMES.aiApply, () => { const f = onYes; onYes = null; confirmSheet.hidden = true; if (f) return f(); });
  confirmYes.setAttribute('data-ai', 'big-confirm-yes');
  confirmActs.append(confirmNo, confirmYes);
  const confirmSub = make('p', 'ai-key-line', NOTICES.bigWho);
  confirmSub.setAttribute('data-ai', 'big-confirm-sub');
  confirmSheet.append(confirmText, confirmSub, confirmActs);
  let onYes = null;
  // sub: 確かめの下の行(入れる・戻す=全員に効く事。やめる=何も入らない事)
  function ask(text, yesName, f, sub = NOTICES.bigWho) {
    confirmText.textContent = text;
    confirmSub.textContent = sub;
    confirmYes.textContent = yesName;
    onYes = f;
    confirmSheet.hidden = false;
    confirmNo.focus();
  }

  const histSheet = sheet('big-hist');
  const histList = make('div', 'ai-big-hist');
  histList.setAttribute('data-ai', 'big-hist-list');
  histList.setAttribute('aria-live', 'polite');
  const histActs = make('div', 'ai-key-acts');
  const histBack = button('ai-btn', NOTICES.bigHistClose, () => { histSheet.hidden = true; stopRevertPolls(); }); // 「前の版に戻す」と紛れないよう「閉じる」(画面点検 2026-12-10)
  histBack.setAttribute('data-ai', 'big-hist-back');
  // 鍵の窓の版の一覧(工房の歴史が読めない時も、鍵の窓だけで戻せる。設計書_使いながら直すAI 20-7 の 10)
  const histKagi = button('ai-btn', NAMES.bigHistKagi, () => { if (kagi && kagi.openVersions) kagi.openVersions(); });
  histKagi.setAttribute('data-ai', 'big-hist-kagi');
  histActs.append(histKagi, histBack);
  histSheet.append(make('p', 'ai-key-title', NAMES.bigHist), histList, histActs);

  // 確かめの面は、歴史の面の上から出す(同じ重なりの高さなので、後ろに足した物が上。ミスの記録 A-12)
  const sheets = [bodySheet, histSheet, confirmSheet];

  // ---- 状態 ----
  let pending = null;        // 本文の面で送る { title, body }
  let lastCard = null;       // いちばん新しい紫のカード { box, askB, state }
  let run = null;            // 動いている頼みの画面 { issue, box, ... }
  let visible = false;
  let timer = null;
  let histGen = 0;           // 歴史の面を開き直した・閉じた回数(古い非同期を捨てる)
  const revertWatches = new Set(); // 戻す頼みの見張り { issue, msg, timer, done, busy }

  // ---- 鍵(鍵の窓の確かめの窓で入れる。押した手の中で開く) ----
  function needKey(then) {
    kagi.open('keys').then(async (r) => {
      if (!r || !r.ok || !kagi.hasGh()) return;
      keyAgain = false;
      const a = await gh.checkAccess();
      if (a && a.ok && a.login) { try { store.setItem(LOGIN_STORE_NAME, a.login); } catch { /* none */ } }
      if (then) then();
    });
  }
  function keyTrouble(kind) { if (KEY_TROUBLE.includes(kind)) keyAgain = true; }

  // ---- 紫のカード ----
  function card(memo, area) {
    // 新しい下書きが来たら、カードを出さない時も、まだ送っていない前のカードは押せなくする(コード点検 2026-12-13 の 11)
    if (memo) retireLast();
    if (!memo || !showCard(area, stage)) return null;
    const req = requestText(memo, area);
    const box = make('div', 'ai-card ai-big');
    box.setAttribute('data-ai', 'big-card');
    box.dataset.state = 'new';
    box.appendChild(make('p', 'ai-big-kind', NAMES.bigKind));
    box.appendChild(make('p', 'ai-card-what', req.title));
    const intent = typeof memo.intent === 'string' ? cleanPublic(memo.intent).trim() : '';
    const rows = [...(intent ? [[NAMES.vIntent, intent]] : []), [NAMES.bigWhat, typeof memo.idea === 'string' && memo.idea ? memo.idea : req.title], [NAMES.bigWhere, whereName(area)], [NAMES.bigWho, NOTICES.bigWho], [NAMES.bigCost, NOTICES.bigCostLine]];
    for (const [k, v] of rows) box.appendChild(make('p', 'ai-card-why', `${k}: ${v}`));
    if (area === 'maker') { const n = make('p', 'ai-card-why', NOTICES.bigMakerNote); n.setAttribute('data-ai', 'big-maker'); box.appendChild(n); }
    if (memo.unsure === true) { const n = make('p', 'ai-card-why', NOTICES.vUnsure); n.setAttribute('data-ai', 'big-unsure'); box.appendChild(n); }
    const acts = make('div', 'ai-card-acts');
    const state = make('span', 'ai-card-state');
    state.setAttribute('data-ai', 'big-state');
    state.setAttribute('aria-live', 'polite');
    const askB = button('ai-btn ai-btn-big', area === 'maker' ? NAMES.bigAskAnyway : NAMES.bigAsk, () => {
      if (box.dataset.state === 'old') return;
      if (!ready) { state.textContent = NOTICES.bigNotReady; return; }
      if (run && !run.done && !run.stopAsked) { state.textContent = NOTICES.bigResume; run.box.scrollIntoView({ block: 'nearest' }); return; }
      const go = () => { pending = { ...req, card: box, state }; bodyText.textContent = `${req.title}\n\n${req.body}`; bodyMsg.hidden = true; bodySheet.hidden = false; bodySend.focus(); };
      if (!hasGh()) needKey(go); else go();
    });
    askB.setAttribute('data-ai', 'big-ask');
    acts.append(askB, state);
    box.appendChild(acts);
    lastCard = { box, askB, state };
    log.appendChild(box);
    scrollDown();
    return box;
  }

  // 新しい下書きが出たら、まだ送っていない前のカードは押せなくする(言い直しの取り違えを防ぐ。21-10 の 1)
  function retireLast() {
    if (!lastCard || lastCard.box.dataset.state !== 'new') return;
    lastCard.box.dataset.state = 'old';
    lastCard.askB.disabled = true;
    lastCard.state.textContent = NOTICES.bigNewer;
    if (pending && pending.card === lastCard.box) { pending = null; bodySheet.hidden = true; }
  }

  async function sendRequest() {
    if (!pending) return;
    bodySend.disabled = true;
    bodyMsg.textContent = NOTICES.bigSending;
    bodyMsg.hidden = false;
    const p = pending;
    if (hasKeyLoose(p.title) || hasKeyLoose(p.body)) { bodySend.disabled = false; bodyMsg.textContent = NOTICES.keyInText; return; } // 安全点検 中-1
    const r = await call(gh.createRequest, { title: p.title, body: p.body });
    bodySend.disabled = false;
    if (!r.ok) { bodyMsg.textContent = ghWord(r.kind); keyTrouble(r.kind); return; }
    pending = null;
    bodySheet.hidden = true;
    p.card.dataset.state = 'in';
    p.state.textContent = NOTICES.bigSent;
    writeReq(store, { issue: r.issue, title: p.title });
    startRun(r.issue, p.title);
  }

  // ---- 動いている頼み ----
  function startRun(issue, title) {
    if (run) { run.box.remove(); stopPoll(); }
    const box = make('div', 'ai-card ai-big ai-big-run');
    box.setAttribute('data-ai', 'big-run');
    box.appendChild(make('p', 'ai-big-kind', NAMES.bigKind));
    box.appendChild(make('p', 'ai-card-what', title || ''));
    const ol = make('ol', 'ai-steps');
    const steps = [NAMES.bigS1, NAMES.bigS2, NAMES.bigS3, NAMES.bigS4].map((n, i) => { const li = make('li', null, n); li.setAttribute('data-ai', 'big-step'); li.dataset.step = String(i); ol.appendChild(li); return li; });
    const status = make('p', 'ai-card-why');
    status.setAttribute('data-ai', 'big-status');
    status.setAttribute('aria-live', 'polite');
    const note = make('pre', 'ai-big-note');
    note.setAttribute('data-ai', 'big-note');
    note.hidden = true;
    const acts = make('div', 'ai-card-acts');
    const trialB = button('ai-btn', NAMES.bigTrial, () => openTrial());
    trialB.setAttribute('data-ai', 'big-trial');
    const mergeB = button('ai-btn ai-btn-big', NAMES.bigMerge, () => merge());
    mergeB.setAttribute('data-ai', 'big-merge');
    const againB = button('ai-btn', NAMES.bigSayAgain, () => { againBox.hidden = !againBox.hidden; if (!againBox.hidden) againIn.focus(); });
    againB.setAttribute('data-ai', 'big-again');
    const stopB = button('ai-btn', NAMES.bigStop, () => ask(NOTICES.bigStopQ, NAMES.bigStop, () => stop(), NOTICES.bigStopWho));
    stopB.setAttribute('data-ai', 'big-stop');
    acts.append(trialB, mergeB, againB, stopB);
    const againBox = make('div', 'ai-form ai-big-again');
    againBox.hidden = true;
    const againIn = make('textarea', 'ai-input');
    againIn.setAttribute('rows', '2');
    againIn.setAttribute('maxlength', '500');
    againIn.setAttribute('placeholder', NOTICES.bigSayAgainHint);
    againIn.setAttribute('aria-label', NAMES.bigSayAgain);
    againIn.setAttribute('data-ai', 'big-again-input');
    const againSend = button('ai-btn ai-btn-main', NAMES.aiSend, () => sayAgain());
    againSend.setAttribute('data-ai', 'big-again-send');
    againBox.append(againIn, againSend);
    box.append(ol, status, note, acts, againBox);
    log.appendChild(box);
    scrollDown();
    run = { issue, box, steps, status, note, trialB, mergeB, againB, stopB, againBox, againIn, againSend, st: null, seenSha: null, done: false };
    render();
    poll();
    if (visible) startPoll();
  }

  function render() {
    if (!run) return;
    const v = viewOf(run.st);
    run.steps.forEach((li, i) => { li.dataset.mark = i < v.at ? 'ok' : i === v.at ? v.mark : ''; });
    run.status.textContent = run.msg || v.msg;
    const note = run.st && run.st.state === 'failed' && run.st.note ? run.st.note : '';
    run.note.textContent = note;
    run.note.hidden = !note;
    const st = run.st ? run.st.state : null;
    run.trialB.hidden = st !== 'passed';
    run.mergeB.hidden = st !== 'passed';
    run.mergeB.disabled = !run.seenSha || !!run.mergeAsked;
    run.againB.hidden = !(st === 'failed' || st === 'passed' || st === 'timeout' || st === 'busy');
    run.stopB.hidden = !!v.done;
    // やめる頼みを出したら、試し・入れる・言い直す・やめるは出さない(閉じるのを待つだけ)
    if (run.stopAsked) { run.trialB.hidden = true; run.mergeB.hidden = true; run.againB.hidden = true; run.stopB.hidden = true; }
    if (run.againB.hidden) run.againBox.hidden = true;
    run.done = !!v.done;
    // 段が変わった時だけ、カードの下端(押す所)が窓の中に見えるまで送る。読んでいる途中では動かさない(画面点検 2026-12-10)
    if (st !== run.shownSt) {
      run.shownSt = st;
      const d = run.box.getBoundingClientRect().bottom - log.getBoundingClientRect().bottom;
      if (d > 0) log.scrollTop += d;
    }
  }

  async function poll() {
    if (!run || run.done) return;
    const mine = run;
    const r = await call(gh.readComments, { issue: run.issue });
    if (run !== mine) return; // 待つ間に頼みが替わったら、前の頼みの返事は捨てる(コード点検 2026-12-11 低)
    if (!r.ok) { run.msg = ghWord(r.kind); render(); if (KEY_TROUBLE.includes(r.kind)) { stopPoll(); keyTrouble(r.kind); } return; }
    const st = gh.readState(r.comments, bots);
    const changed = !run.st || !st || run.st.state !== st.state || run.st.sha !== st.sha;
    run.st = st;
    if (changed) run.msg = '';
    if (st && run.seenSha && st.sha !== run.seenSha && st.state === 'passed') { run.seenSha = null; run.mergeAsked = false; run.msg = NOTICES.bigReopen; }
    if (changed && st && st.state !== 'passed') run.mergeAsked = false;
    render();
    if (run.done) { stopPoll(); writeReq(store, null); }
  }
  function startPoll() { if (!timer && run && !run.done) timer = win.setInterval(() => { poll(); }, pollMs); }
  function stopPoll() { if (timer) { win.clearInterval(timer); timer = null; } }

  function openTrial() {
    if (!run || !run.st || run.st.state !== 'passed') return;
    const url = trialUrl(run.st.pr);
    if (!url) return;
    try { win.open(url, '_blank', 'noopener,noreferrer'); } catch { /* none */ }
    run.seenSha = run.st.sha;
    run.msg = '';
    render();
  }
  function merge() {
    if (!run || !run.st || run.st.state !== 'passed') return;
    if (!run.seenSha) { run.msg = NOTICES.bigOpenFirst; render(); return; }
    if (run.seenSha !== run.st.sha) { run.seenSha = null; run.msg = NOTICES.bigReopen; render(); return; }
    ask(NOTICES.bigMergeQ, NAMES.aiApply, async () => {
      const sha = run.seenSha;
      const r = await call(gh.askMerge, { issue: run.issue, seenSha: sha });
      run.msg = r.ok ? NOTICES.bigMergeAsked : ghWord(r.kind);
      run.mergeAsked = !!r.ok;
      render();
    });
  }
  async function stop() {
    if (!run) return;
    const r = await call(gh.askClose, { issue: run.issue });
    run.msg = r.ok ? NOTICES.bigStopAsked : ghWord(r.kind);
    if (r.ok) { run.stopAsked = true; writeReq(store, null); } // 開き直しで、やめた頼みを戻さない
    render();
  }
  async function sayAgain() {
    if (!run) return;
    if (hasKeyLoose(run.againIn.value)) { run.againIn.value = ''; run.msg = NOTICES.keyInText; render(); return; } // 安全点検 中-1
    const t = cleanPublic(run.againIn.value).trim();
    if (!t) { run.againIn.focus(); return; }
    run.againSend.disabled = true;
    const r = await call(gh.sayAgain, { issue: run.issue, body: t });
    run.againSend.disabled = false;
    if (!r.ok) { run.msg = ghWord(r.kind); render(); return; }
    run.againIn.value = '';
    run.againBox.hidden = true;
    run.seenSha = null;
    run.mergeAsked = false; // 言い直したら、新しい版を開いて入れられる(コード点検 2026-12-11 中)
    run.st = { state: 'working', pr: null, sha: null, ver: null, note: '' };
    run.msg = NOTICES.bigSaidAgain;
    render();
  }

  // ---- 歴史と戻す ----
  function finishRevert(w) {
    w.done = true;
    if (w.timer) { win.clearInterval(w.timer); w.timer = null; }
    revertWatches.delete(w);
  }
  function pauseRevertPolls() {
    for (const w of revertWatches) {
      if (w.timer) { win.clearInterval(w.timer); w.timer = null; }
    }
  }
  function stopRevertPolls() {
    histGen++;
    for (const w of [...revertWatches]) finishRevert(w);
  }
  function startRevertTimer(w) {
    if (!w.done && !w.timer) w.timer = win.setInterval(() => pollRevert(w), pollMs);
  }
  function resumeRevertPolls() {
    if (histSheet.hidden) return;
    for (const w of revertWatches) startRevertTimer(w);
  }
  async function pollRevert(w) {
    if (w.done || w.busy) return;
    w.busy = true;
    try {
      const r = await call(gh.readComments, { issue: w.issue });
      if (w.done || !revertWatches.has(w)) return;
      if (!r || !r.ok) {
        w.msg.textContent = ghWord(r ? r.kind : 'server');
        if (r && KEY_TROUBLE.includes(r.kind)) finishRevert(w);
        return;
      }
      const st = gh.readState(r.comments, bots);
      if (!st) { w.msg.textContent = NOTICES.bigRevertSent; return; }
      if (st.state === 'reverted') {
        w.msg.textContent = NOTICES.bigReverted;
        finishRevert(w);
      } else if (st.state === 'failed') {
        const note = typeof st.note === 'string' ? st.note.trim() : '';
        w.msg.textContent = note || NOTICES.bigRevertFailed;
        finishRevert(w);
      } else if (st.state === 'closed' || st.state === 'stopped' || st.state === 'limit' || st.state === 'timeout') {
        w.msg.textContent = viewOf(st).msg;
        finishRevert(w);
      } else {
        w.msg.textContent = NOTICES.bigRevertSent;
      }
    } finally {
      w.busy = false;
    }
  }
  function watchRevert(issue, msg) {
    const w = { issue, msg, timer: null, done: false, busy: false };
    revertWatches.add(w);
    startRevertTimer(w);
  }

  async function openHistory() {
    stopRevertPolls();
    const myGen = histGen;
    histList.replaceChildren(make('p', 'ai-key-line', ready ? NOTICES.bigHistLoading : NOTICES.bigNotReady));
    histSheet.hidden = false;
    histBack.focus();
    if (!ready) return;
    if (!hasGh()) { histSheet.hidden = true; needKey(() => openHistory()); return; }
    const r = await call(gh.listRequests, { state: 'closed', per: HIST_MAX });
    if (myGen !== histGen || histSheet.hidden) return;
    if (!r.ok) { histList.replaceChildren(make('p', 'ai-key-err', ghWord(r.kind))); return; }
    const rows = [];
    for (const it of r.list) {
      const c = await call(gh.readComments, { issue: it.issue });
      if (myGen !== histGen || histSheet.hidden) return;
      const st = c.ok ? gh.readState(c.comments, bots) : null;
      if (st && (st.state === 'merged' || st.state === 'reverted') && st.ver) rows.push({ title: st.state === 'reverted' ? NOTICES.bigRevertedTitle : it.title, ver: st.ver });
    }
    if (!rows.length) { histList.replaceChildren(make('p', 'ai-key-line', NOTICES.bigHistEmpty)); return; }
    histList.replaceChildren();
    for (const row of rows) {
      const div = make('div', 'ai-big-hist-row');
      div.setAttribute('data-ai', 'big-hist-row');
      const verEl = make('p', 'ai-card-why', `${NAMES.vBan}: ${verLabel(row.ver)}`);
      verEl.title = row.ver; // 機械の名前は、指を置いた時だけ
      div.append(make('p', 'ai-card-what', row.title), verEl);
      const msg = make('span', 'ai-card-state');
      msg.setAttribute('aria-live', 'polite');
      const b = button('ai-btn', NAMES.bigRevert, () => ask(NOTICES.bigRevertQ, NAMES.bigDoRevert, async () => {
        b.disabled = true;
        const x = await call(gh.askRevert, { version: row.ver });
        if (myGen !== histGen || histSheet.hidden) return;
        msg.textContent = x.ok ? NOTICES.bigRevertSent : ghWord(x.kind);
        if (!x.ok) { b.disabled = false; return; }
        if (Number.isInteger(x.issue) && x.issue > 0) watchRevert(x.issue, msg);
      }));
      b.setAttribute('data-ai', 'big-revert');
      const acts = make('div', 'ai-card-acts');
      acts.append(b, msg);
      div.appendChild(acts);
      histList.appendChild(div);
    }
  }

  // ---- 作りかけを戻す(このブラウザの番号 → 無ければ自分の開いている頼み) ----
  let resumed = false;
  async function resume() {
    if (resumed || !ready || !hasGh()) return;
    resumed = true;
    const saved = readReq(store);
    if (saved) { startRun(saved.issue, saved.title); return; }
    const login = readLogin(store);
    if (!login) return;
    const r = await call(gh.listRequests, { state: 'open', creator: login, per: 1 });
    if (r.ok && r.list.length && !run) { writeReq(store, { issue: r.list[0].issue, title: r.list[0].title }); startRun(r.list[0].issue, r.list[0].title); }
  }

  const histOpen = button('ai-btn', NAMES.bigHist, () => openHistory());
  histOpen.setAttribute('data-ai', 'big-hist-open');

  return {
    sheets,
    histOpen,
    card,
    stage,
    show(on) {
      visible = !!on;
      if (visible) { resume(); if (run && !run.done) { poll(); startPoll(); } resumeRevertPolls(); }
      else { stopPoll(); pauseRevertPolls(); }
    },
    closed() { visible = false; stopPoll(); stopRevertPolls(); for (const s of sheets) s.hidden = true; onYes = null; },
    destroy() { stopPoll(); stopRevertPolls(); },
  };
}
