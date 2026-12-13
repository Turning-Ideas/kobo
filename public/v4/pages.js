// public/v4/pages.js : 左の欄の「ページ」(設計書 第 4 版 7-2 の W16。1-4 の字の決まり)
// 部品の約束(app.js の頭): export function mount(studio)。左の欄に 'pages' の面を足す。
// 守る事: ① JS に日本語を直接書かない(コメントは可)。画面の字は words.mjs から。サイトの値の名前は K の表に Unicode の書き方で持つ。
//   ② innerHTML は使わない(DOM で組む。サイトの字は textContent と value だけ)。③ style 属性と style タグを書かない。
// 決まりは、今の画面の pages.js の「計画」(planAddPage など)をそのまま使う=足す(30 まで)・名前(1〜60 字)・順番(最初のページは動かせない)・
//   複製・消す(最後の 1 枚は消せない・リンクは外れる)。1 回の操作 = studio.change 1 回 = 戻す 1 回。
// 行は名前だけ。操作は絵記号 + title/aria-label(words.mjs の名前)。字を直すのは、名前を変える押す所・F2・ダブルクリック。

import { NAMES, NOTICES, NOTICE_FNS } from './words.mjs';
import { icon } from './icons.mjs';
import { PMSG, planAddPage, planRenamePage, planMovePage, planDuplicatePage, planDeletePage } from '../pages.js';

const K = {
  pages: '\u30da\u30fc\u30b8',                 // ページ
  name: '\u540d\u524d',                        // 名前
  links: '\u5916\u308c\u308b\u30ea\u30f3\u30af', // 外れるリンク
  first: '\u6700\u521d\u306e\u30da\u30fc\u30b8', // 最初のページ
  near: '\u8fd1\u304f',                        // 近く
  same: '\u5909\u308f\u3089\u306a\u3044',      // 変わらない
};

// 今の画面の断りの文 → 新しい画面の字(words.mjs)
const NOTICE_OF = new Map([
  [PMSG.max, NOTICES.pageMax], [PMSG.lastOne, NOTICES.lastPage], [PMSG.firstFixed, NOTICES.firstFixed],
  [PMSG.aboveFirst, NOTICES.aboveFirst], [PMSG.edge, NOTICES.edge], [PMSG.noPage, NOTICES.noPage],
]);

function cssOnce(studio, href) {
  const have = [...document.head.querySelectorAll('link')].some((l) => l.href.endsWith('/v4/' + href));
  if (!have) studio.css(href);
}

function el(tag, cls, attrs) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}

export function mount(studio) {
  cssOnce(studio, 'pages.css');
  const nameMax = studio.limits.name;
  let editing = null;      // 名前を直している行の id
  let confirming = null;   // 消す前の確かめを出している行の id
  let pendingFocus = null;
  let queued = false;
  let rebuilding = false;  // 作り直している間に出る blur は、直し終わりとして数えない

  const root = el('div', 'v4-pages');
  const list = el('ul', 'v4-pages-list', { 'aria-label': NAMES.pages });
  const add = el('button', 'v4-btn primary v4-page-add', { type: 'button', title: NAMES.addPage, 'aria-label': NAMES.addPage });
  const addText = el('span', 'v4-page-add-text');
  addText.textContent = NAMES.addPage;
  add.append(icon('add'), addText);
  const bar = el('div', 'v4-page-bar', { role: 'group', 'aria-label': NAMES.pages });
  const act = {};
  const ACTS = [['up', 'up'], ['down', 'down'], ['duplicate', 'duplicate'], ['rename', 'text'], ['remove', 'remove']];
  for (const [key, ic] of ACTS) {
    const b = el('button', 'v4-ib v4-page-act', { type: 'button', title: NAMES[key], 'aria-label': NAMES[key], 'data-act': key });
    b.append(icon(ic));
    b.addEventListener('click', () => onAct(key));
    act[key] = b;
    bar.append(b);
  }
  const box = el('div', 'v4-page-confirm', { role: 'alert' });
  box.hidden = true;
  const boxText = el('div', 'v4-page-confirm-text');
  const boxRow = el('div', 'v4-page-confirm-row');
  const yes = el('button', 'v4-btn primary', { type: 'button', 'data-act': 'confirm-remove' });
  yes.textContent = NAMES.remove;
  const no = el('button', 'v4-btn', { type: 'button', 'data-act': 'confirm-cancel' });
  no.textContent = NAMES.cancel;
  boxRow.append(yes, no);
  box.append(boxText, boxRow);
  root.append(list, add, bar, box);
  studio.left.add('pages', root);

  const site = () => studio.site.read();
  const pagesOf = (s) => (s && Array.isArray(s[K.pages]) ? s[K.pages] : []);

  function textOf(message) {
    if (message === PMSG.nameBad) return NOTICE_FNS.nameRange[0](nameMax);
    return NOTICE_OF.get(message) || NOTICES.somethingWrong;
  }
  function fail(message) { studio.notify(textOf(message), { kind: 'error' }); return false; }

  // 計画(今の画面の plan*)を、1 回の変更として積む。成功したら after(plan)
  function apply(plan, after) {
    if (studio.readOnly) { studio.notify(NOTICES.readOnly, { kind: 'error' }); return false; }
    if (!plan.ok) return fail(plan.message);
    const r = studio.change(plan.run);
    if (!r.ok) { studio.notify(NOTICES.somethingWrong, { kind: 'error' }); return false; }
    if (after) after(plan);
    return true;
  }

  function hideConfirm() { confirming = null; box.hidden = true; }

  function startEdit(id) {
    if (studio.readOnly || !pagesOf(site()).some((p) => p.id === id)) return;
    if (studio.page() !== id) studio.selectPage(id);
    hideConfirm();
    editing = id;
    render();
    const input = list.querySelector('input.v4-page-input');
    if (input) { input.focus(); input.select(); }
  }
  function stopEdit(refocus) {
    const id = editing;
    editing = null;
    if (refocus) pendingFocus = id;
    render();
  }
  function commitEdit(input) {
    const id = editing;
    if (!id) return false;
    const plan = planRenamePage(site(), id, { [K.name]: input.value });
    if (plan.ok && plan[K.same]) { stopEdit(true); return true; }
    if (!plan.ok) { fail(plan.message); return false; }
    if (!apply(plan)) return false;
    stopEdit(true);
    return true;
  }

  function onAct(key) {
    const s = site();
    const id = studio.page();
    if (!s || !id) return;
    hideConfirm();
    if (key === 'up' || key === 'down') { pendingFocus = id; apply(planMovePage(s, id, key === 'up' ? -1 : 1)); return; }
    if (key === 'duplicate') { apply(planDuplicatePage(s, id), (p) => { pendingFocus = p.id; studio.selectPage(p.id); }); return; }
    if (key === 'rename') { startEdit(id); return; }
    if (key === 'remove') {
      const p = planDeletePage(s, id);
      if (!p.ok) { fail(p.message); return; }
      if (p[K.links] > 0 || p[K.first]) {
        confirming = id;
        boxText.textContent = '';
        const lines = [];
        if (p[K.links] > 0) lines.push(NOTICE_FNS.linkLoss[0](p[K.links]));
        if (p[K.first]) lines.push(NOTICES.firstBecomes);
        for (const t of lines) { const line = el('p', 'v4-page-confirm-line'); line.textContent = t; boxText.append(line); }
        box.hidden = false;
        yes.focus();
        return;
      }
      doRemove(p);
    }
  }
  function doRemove(plan) {
    pendingFocus = plan[K.near];
    apply(plan, (p) => studio.selectPage(p[K.near]));
  }
  yes.addEventListener('click', () => {
    const id = confirming;
    hideConfirm();
    if (!id || id !== studio.page()) return;
    const p = planDeletePage(site(), id);
    if (p.ok) doRemove(p); else fail(p.message);
  });
  no.addEventListener('click', () => { hideConfirm(); pendingFocus = studio.page(); render(); });
  add.addEventListener('click', () => addPage());
  // 新しいページは、今のページのすぐ次に入れて選ぶ(編集画面では、今のページのすぐ下に出る)。並びの「+ ページを足す」(page-stack.js)もこれを使う
  function addPage() { return apply(planAddPage(site(), { after: studio.page() }), (p) => { pendingFocus = p.id; studio.selectPage(p.id); }); }
  studio.pages = { add: addPage, rename: (id) => { studio.left.open('pages'); startEdit(id); } };

  const rowButton = (id) => (id ? list.querySelector('button[data-page-id="' + CSS.escape(id) + '"]') : null);

  function render() {
    const s = site();
    const pages = pagesOf(s);
    const cur = studio.page();
    const ro = studio.readOnly;
    const focused = document.activeElement && list.contains(document.activeElement) ? document.activeElement : null;
    const keepId = focused && focused.dataset ? focused.dataset.pageId || null : null;
    const oldInput = list.querySelector('input.v4-page-input');
    const oldState = oldInput ? { value: oldInput.value, focus: document.activeElement === oldInput, s: oldInput.selectionStart, e: oldInput.selectionEnd } : null;
    rebuilding = true;
    list.textContent = '';
    for (const p of pages) {
      const li = el('li', 'v4-page-item');
      if (p.id === editing) {
        const input = el('input', 'v4-page-input', { type: 'text', autocomplete: 'off', 'aria-label': NAMES.rename, maxlength: String(nameMax) });
        input.value = p[K.name];
        input.addEventListener('keydown', (e) => {
          if (e.isComposing || e.keyCode === 229) return; // 変換の途中の Enter・Esc では動かない
          if (e.key === 'Enter') { e.preventDefault(); input.dataset.done = '1'; if (!commitEdit(input)) delete input.dataset.done; }
          else if (e.key === 'Escape') { e.preventDefault(); input.dataset.done = '1'; stopEdit(true); }
        });
        input.addEventListener('blur', () => {
          if (rebuilding || input.dataset.done || editing !== p.id) return;
          input.dataset.done = '1';
          if (!commitEdit(input)) stopEdit(false);
        });
        if (oldState) input.value = oldState.value;
        li.append(input);
        if (oldState && oldState.focus) { input.dataset.restore = '1'; }
      } else {
        const b = el('button', 'v4-page-select', { type: 'button', 'data-page-id': p.id });
        const name = el('span', 'v4-page-name');
        name.textContent = p[K.name];
        b.title = p[K.name];
        b.append(name);
        if (p.id === cur) { b.setAttribute('aria-current', 'page'); li.classList.add('is-current'); }
        b.addEventListener('click', () => { hideConfirm(); studio.selectPage(p.id); });
        b.addEventListener('dblclick', () => startEdit(p.id));
        li.append(b);
      }
      list.append(li);
    }
    rebuilding = false;
    const at = pages.findIndex((p) => p.id === cur);
    add.disabled = ro;
    act.up.disabled = ro || at < 2;
    act.down.disabled = ro || at < 1 || at >= pages.length - 1;
    act.duplicate.disabled = ro || at < 0;
    act.rename.disabled = ro || at < 0;
    act.remove.disabled = ro || at < 0 || pages.length <= 1;
    if (confirming && confirming !== cur) hideConfirm();
    const wanted = pendingFocus || (keepId && rowButton(keepId) ? keepId : null);
    pendingFocus = null;
    const keep = list.querySelector('input[data-restore]');
    if (keep) { keep.removeAttribute('data-restore'); keep.focus(); if (oldState && oldState.s !== null) keep.setSelectionRange(oldState.s, oldState.e); }
    if (wanted && !editing) { const t = rowButton(wanted); if (t) t.focus(); }
  }
  function schedule() { if (queued) return; queued = true; queueMicrotask(() => { queued = false; render(); }); }

  root.addEventListener('keydown', (e) => {
    const t = e.target;
    if (!t || !t.dataset || !t.dataset.pageId) return;
    if (e.key === 'F2') { e.preventDefault(); startEdit(t.dataset.pageId); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const all = [...list.querySelectorAll('button.v4-page-select')];
      const next = all[all.indexOf(t) + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next) { e.preventDefault(); next.focus(); }
    }
  });

  studio.on((e) => { if (e.type === 'site' || e.type === 'page') schedule(); });
  render();
}
