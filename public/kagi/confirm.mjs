// confirm.mjs : 鍵の窓の「確かめの窓」(別のウインドウ。設計書_使いながら直すAI 20-2 の 2・20-7 の 2・5)。
// 工房から来るのは頼みの番号(#の後ろ)だけ。中身は橋(同じ鍵の窓の住所)から聞き、題や段は GitHub から読み直して見せる。
// 人が中身を読んで押した時だけ、端末の鍵で署名して GitHub に書く。窓が前に来て 1 秒たち、マウスかキーが動くまで押せない(ダブルクリックの手口よけ)。
import * as cfg from '../net/gh-config.mjs';
import * as gh from '../net/gh-call.mjs';
import { loadGhKey, checkGhKeyShape, saveGhKey, hideGh } from '../net/gh-key.mjs';
import { checkKeyShape, saveKey } from '../net/ai-key.mjs';
import { looksKobo, parseKoboKey, saveKoboKey, loadName, hideKobo } from '../net/kobo-key.mjs';
import { maskText, hasKeyLoose } from '../net/ai-page-data.mjs';
import { CHANNEL, ID, TRIAL_ACTIONS, ensureDevice, rosterEntry, signerOf, keyStatus } from './kagi-core.mjs';
import { W } from './kagi-words.mjs';

export const HAND_MS = 1000;
export const clean = (s) => maskText(hideGh(hideKobo(typeof s === 'string' ? s : ''))).text;

// 押せるかの見張り(試験できるように分けた)
// 数え始めるのは、中身と押す所を画面に出したあと(show)。GitHub の読み直しが遅い時に、出た瞬間から押せる形にしない(点検 2026-12-12 S-1)
export function makeHand(now = () => Date.now()) {
  let since = null; let ready = false; let shown = false;
  return {
    show() { shown = true; },
    front() { since = shown ? now() : null; ready = false; },
    back() { since = null; ready = false; },
    moved() { if (since !== null && now() - since >= HAND_MS) ready = true; return ready; },
    get ready() { return ready; },
  };
}

// 押す前の確かめ(GitHub から読み直す)。戻り { ok, lines:[[名前,字]], why? }
export async function review({ job, key, repo = cfg.REPO, bots = cfg.BOTS, fetchFn }) {
  const a = job.args;
  const lines = [[W.from, job.who.kind === 'trial' ? W.fromTrial(job.who.pr) : W.fromMain]];
  if (job.who.kind === 'trial' && !TRIAL_ACTIONS.includes(job.action)) return { ok: false, lines, why: W.trialOther };
  if (job.action === 'request') { lines.push([W.titleLabel, clean(a.title)]); return { ok: true, lines }; }
  if (job.action === 'revert') { lines.push([W.versionLabel, a.version]); return { ok: true, lines }; }
  const is = await gh.readIssue({ key, repo, issue: a.issue, fetchFn });
  if (!is.ok || is.isPull || is.state !== 'open') return { ok: false, lines, why: W.failed(is.kind || 'closed') };
  lines.push([W.issueLabel, `${a.issue} 番 ${is.title}`]);
  if (job.action === 'merge' || (job.action === 'close' && job.who.kind === 'trial')) {
    const c = await gh.readComments({ key, repo, issue: a.issue, fetchFn });
    const st = c.ok ? gh.readState(c.comments, bots) : null;
    if (job.who.kind === 'trial' && (!st || st.pr !== job.who.pr)) return { ok: false, lines, why: W.trialOther };
    if (job.action === 'merge') {
      if (!st || st.state !== 'passed' || st.sha !== a.seenSha) return { ok: false, lines, why: W.notPassed };
      lines.push([W.stateLabel, st.state], [W.shaLabel, a.seenSha.slice(0, 7)]);
      // どの申し出を入れるのかを、番号・試しの工房の住所・変えたファイルの数で見せる(見ていない頼みを入れさせない。安全点検 低-3)
      const p = await gh.readPull({ key, repo, pr: st.pr, fetchFn });
      if (!p.ok || p.state !== 'open' || p.sha !== a.seenSha) return { ok: false, lines, why: W.notPassed };
      lines.push([W.prLabel, `${st.pr} 番`], [W.trialLabel, `https://pr-${st.pr}.${cfg.TRIAL_HOST}`], [W.filesLabel, p.files === null ? '?' : `${p.files} 個`]);
    }
  }
  return { ok: true, lines };
}

// この端末が「押す人の名簿」にあるか。戻り true / false / null(読めなかった。分からない時は止めない)。
// 名簿に無い端末の署名では機械が動かないので、書く前に知らせる(書いても何も起きない頼みの欄を作らせない)
export async function deviceOnRoster({ device, key, repo = cfg.REPO, fetchFn }) {
  const r = await gh.readRoster({ key, repo, fetchFn });
  if (!r.ok) return null;
  return r.devices.some((d) => d.x === device.publicJwk.x && d.y === device.publicJwk.y);
}

// 押した時に行う(署名して書く)。戻り gh-call の結果
export async function perform({ job, body, key, device, repo = cfg.REPO, fetchFn, store }) {
  const sign = signerOf(device, repo);
  const a = job.args;
  const base = { key, repo, fetchFn, sign };
  if (job.action === 'request') return gh.createRequest({ ...base, title: clean(a.title), body: clean(body), by: loadName(store) });
  if (job.action === 'again') return gh.sayAgain({ ...base, issue: a.issue, body: clean(body) });
  if (job.action === 'merge') return gh.askMerge({ ...base, issue: a.issue, seenSha: a.seenSha });
  if (job.action === 'close') return gh.askClose({ ...base, issue: a.issue });
  if (job.action === 'revert') return gh.askRevert({ ...base, version: a.version });
  return { ok: false, kind: 'input', status: 0 };
}

// 戻せる版の一覧(閉じた頼みの欄の、機械の行が merged か reverted で版の名前がある物。新しい順)。戻り { ok, rows:[{title, ver}] }
export const VERSIONS_MAX = 20;
export async function listVersions({ key, repo = cfg.REPO, bots = cfg.BOTS, fetchFn, max = VERSIONS_MAX }) {
  const r = await gh.listRequests({ key, repo, state: 'closed', per: max, fetchFn });
  if (!r.ok) return { ok: false, kind: r.kind };
  const rows = [];
  for (const it of r.list) {
    const c = await gh.readComments({ key, repo, issue: it.issue, fetchFn });
    const st = c.ok ? gh.readState(c.comments, bots) : null;
    if (st && (st.state === 'merged' || st.state === 'reverted') && st.ver) rows.push({ title: st.state === 'reverted' ? W.revertedTitle : clean(it.title), ver: st.ver });
  }
  return { ok: true, rows };
}

// 鍵を入れる(工房の鍵・GitHub の鍵・AI の鍵)。戻り { ok, why? }
export async function putKey({ raw, store, repo = cfg.REPO, fetchFn }) {
  if (looksKobo(raw)) {
    const k = parseKoboKey(raw);
    if (!k.ok) return { ok: false, why: 'shape' };
    const r = await gh.checkAccess({ key: k.gh, repo, fetchFn });
    if (!r.ok) return { ok: false, why: r.kind };
    const s = saveKoboKey(raw, store);
    return s.ok ? { ok: true } : { ok: false, why: 'storage' };
  }
  const g = checkGhKeyShape(raw);
  if (g.ok) {
    const r = await gh.checkAccess({ key: g.key, repo, fetchFn });
    if (!r.ok) return { ok: false, why: r.kind };
    return saveGhKey(g.key, store).ok ? { ok: true } : { ok: false, why: 'storage' };
  }
  const c = checkKeyShape(raw);
  if (c.ok) return saveKey(raw, store).ok ? { ok: true } : { ok: false, why: 'storage' };
  return { ok: false, why: g.why === 'classic' ? 'classic' : 'shape' };
}

// ---- 窓 ----
function el(doc, tag, cls, text) { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; }

export async function startConfirm({ win = globalThis.window, doc = globalThis.document, store = globalThis.localStorage } = {}) {
  if (win.location.origin !== cfg.KAGI_ORIGIN) return; // 鍵の窓の住所の外では動かない
  const id = win.location.hash.slice(1);
  const root = doc.getElementById('kagi');
  root.append(el(doc, 'h1', 'k-title', W.title), el(doc, 'p', 'k-lead', W.lead));
  const say = el(doc, 'p', 'k-say', W.loading); say.setAttribute('aria-live', 'polite');
  root.append(say);
  const ch = new BroadcastChannel(CHANNEL);
  let finished = false;
  const finish = (out) => { if (finished) return; finished = true; ch.postMessage({ t: 'done', id, out }); };
  win.addEventListener('pagehide', () => finish({ ok: false, kind: 'cancel' }));
  // #versions: 工房を通さず、鍵の窓だけで版の一覧から戻す(20-7 の 10)
  if (id === 'versions') {
    const key0 = loadGhKey(store);
    if (!key0) { say.textContent = W.noGhKey; return; }
    root.append(el(doc, 'h2', 'k-act', W.versionsTitle));
    say.textContent = W.versionsLoading;
    const v = await listVersions({ key: key0 });
    if (!v.ok) { say.textContent = W.versionsBad; return; }
    if (!v.rows.length) { say.textContent = W.versionsEmpty; return; }
    say.textContent = '';
    const list = el(doc, 'div', 'k-list');
    root.append(list);
    const picked = await new Promise((ok) => {
      for (const row of v.rows) {
        const div = el(doc, 'div', 'k-row');
        const b = el(doc, 'button', 'k-btn', W.versionsPick); b.type = 'button';
        b.addEventListener('click', () => ok(row.ver));
        div.append(el(doc, 'p', 'k-line', `${row.title}(${W.verText(row.ver)})`), b);
        list.append(div);
      }
    });
    list.remove();
    return runJob({ who: { kind: 'main', pr: null }, action: 'revert', args: { version: picked } });
  }
  if (!ID.test(id)) { say.textContent = W.noJob; return; }
  const job = await new Promise((ok) => {
    let n = 0;
    const tick = setInterval(() => { if (++n > 15) { clearInterval(tick); ok(null); } else ch.postMessage({ t: 'ask', id }); }, 200);
    ch.addEventListener('message', (e) => { if (e.data && e.data.t === 'job' && e.data.id === id) { clearInterval(tick); ok(e.data); } });
    ch.postMessage({ t: 'ask', id });
  });
  if (!job) { say.textContent = W.noJob; return; }
  return runJob(job);

  async function runJob(job) {
  const device = await ensureDevice();
  const devBox = el(doc, 'details', 'k-device');
  devBox.append(el(doc, 'summary', '', W.deviceLead));
  const devText = el(doc, 'pre', 'k-pre', rosterEntry(device));
  const copy = el(doc, 'button', 'k-btn', W.deviceCopy);
  copy.type = 'button';
  copy.addEventListener('click', async () => { try { await win.navigator.clipboard.writeText(devText.textContent); copy.textContent = W.copied; } catch { /* 写せない時は字を選んで写す */ } });
  devBox.append(devText, copy);

  const head = el(doc, 'h2', 'k-act', W.act[job.action] || '');
  root.append(head);
  const acts = el(doc, 'div', 'k-acts');
  const okB = el(doc, 'button', 'k-btn k-main', job.action === 'keys' ? W.keysSave : W.ok); okB.type = 'button'; okB.disabled = true;
  const noB = el(doc, 'button', 'k-btn', W.cancel); noB.type = 'button';
  noB.addEventListener('click', () => { finish({ ok: false, kind: 'cancel' }); win.close(); });
  const hand = makeHand();
  const arm = () => { okB.disabled = !hand.ready; };
  const front = () => { if (doc.visibilityState === 'visible' && doc.hasFocus()) hand.front(); else hand.back(); arm(); };
  win.addEventListener('focus', front); win.addEventListener('blur', front); doc.addEventListener('visibilitychange', front);
  for (const t of ['pointermove', 'keydown']) doc.addEventListener(t, () => { hand.moved(); arm(); }, true);
  arm(); // 数え始めるのは、中身を出したあと(下で、出した直後に数え始める)

  if (job.action === 'keys') {
    root.append(el(doc, 'p', 'k-line', W.keysLead));
    const input = el(doc, 'input', 'k-input'); input.type = 'password'; input.autocomplete = 'off'; input.spellcheck = false; input.setAttribute('aria-label', W.keysHere);
    root.append(input, acts, devBox);
    acts.append(noB, okB);
    say.textContent = '';
    hand.show(); front();
    okB.addEventListener('click', async () => {
      if (!hand.ready) return;
      okB.disabled = true; say.textContent = W.keysChecking;
      const r = await putKey({ raw: input.value, store });
      input.value = '';
      if (!r.ok) { say.textContent = W.keysBadWhy(r.why); okB.disabled = false; return; }
      say.textContent = W.keysSaved;
      finish({ ok: true, ...keyStatus(store) });
      setTimeout(() => win.close(), 1200);
    });
    return;
  }

  const key = loadGhKey(store);
  if (!key) { say.textContent = W.noGhKey; root.append(devBox); return; }
  const rv = await review({ job, key });
  const dl = el(doc, 'dl', 'k-dl');
  for (const [k, v] of rv.lines) dl.append(el(doc, 'dt', '', k), el(doc, 'dd', '', v));
  root.append(dl);
  let area = null;
  if (job.action === 'request' || job.action === 'again') {
    const raw = job.args.body;
    const shown = clean(raw);
    area = el(doc, 'textarea', 'k-area'); area.value = shown; area.rows = 10; area.setAttribute('aria-label', W.bodyLabel);
    root.append(el(doc, 'p', 'k-line', W.bodyLabel), area);
    if (hasKeyLoose(raw)) root.append(el(doc, 'p', 'k-warn', W.keyInText));
  }
  root.append(acts, devBox);
  acts.append(noB, okB);
  if (!rv.ok) { say.textContent = rv.why; okB.hidden = true; return; }
  // 端末が名簿に無い時は、書かずに、持ち主に渡す字を開いて見せる(名簿が読めない時は止めない)
  if ((await deviceOnRoster({ device, key })) === false) { say.textContent = W.noDevice; okB.hidden = true; devBox.open = true; return; }
  say.textContent = W.waitHand;
  hand.show(); front(); // 中身を出した今から 1 秒と手の動きを数える
  okB.addEventListener('click', async () => {
    if (!hand.ready || okB.disabled) return;
    okB.disabled = true; noB.disabled = true; say.textContent = W.sending;
    let r;
    try { r = await perform({ job, body: area ? area.value : '', key, device, store }); } catch { r = { ok: false, kind: 'error' }; }
    if (!r.ok) { say.textContent = W.failed(r.kind || 'error'); noB.disabled = false; finish({ ok: false, kind: r.kind || 'error', status: r.status || 0, need: r.need || '' }); return; }
    say.textContent = W.done;
    finish({ ok: true, ...(r.issue ? { issue: r.issue } : {}) });
    setTimeout(() => win.close(), 1200);
  });
  }
}
