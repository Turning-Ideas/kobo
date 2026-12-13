// pages.js : 左の欄の「ページ」(設計書 2-3・6-2 の単位 19)
// 素の ES module。import しただけでは画面に触れない(計画の関数は、Node の試験でそのまま動く)。
//
// ■ 計画(plan*): 画面なしの関数。どれも 戻り {ok:true, run, …} か {ok:false, message}。
//   run は「命令」(history に積む関数)。全部の操作は 工房.命令を積む(plan.run) を通す=戻す・やり直すが効く。1 回の操作 = 履歴 1 回。
//   planAddPage(site, {after?})               : ページを足す(30 まで)。after(ページid)があれば、そのすぐ次に。無ければ最後に
//   planRenamePage(site, ページid, {名前, ファイル名}) : 名前とファイル名を変える(ファイル名は checkFileName が断る)
//   planMovePage(site, ページid, 差)           : 順番を変える(差 -1=上へ・+1=下へ)。最初のページ(index)は動かせず、その上にも置けない
//   planDuplicatePage(site, ページid)          : 複製(要素の id は全部新しくし、ページの中の箱へのリンクも新しい箱へ向ける)
//   planDeletePage(site, ページid)             : 消す(最後の 1 ページは消せない。そのページへのリンクは外す。数を 外れるリンク で返す)
// ■ 守る事: サイトの字(名前・ファイル名)は textContent / value だけで入れる(innerHTML を使わない)。style 属性を書かない。
//   【案】最初のページ(index)を消すと、次のページが index になる(ファイル名を index に変える)。サイトの形(最初は必ず index)を守るため。

import { LIMITS, newPage, checkFileName, walkElements } from './shared/model.mjs';

export const PMSG = Object.freeze({
  max: `1 サイトのページは ${LIMITS.ページ数} 枚までです`,
  lastOne: '最後の 1 ページは消せません',
  firstFixed: '最初のページ(index)は、順番を変えられません',
  aboveFirst: 'index のページより上には置けません',
  edge: 'これより先へは動かせません',
  nameBad: `ページの名前は 1〜${LIMITS.名前字数} 字で入れてください`,
  noPage: 'ページが見つかりません。ページを選び直してください',
  failed: 'うまく動かせませんでした。もう一度ためしてください',
  readonly: '見るだけの画面なので、ここからは直せません',
});

const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const copy = (x) => JSON.parse(JSON.stringify(x));
const fail = (message) => ({ ok: false, message });
const pagesOf = (site) => (site && Array.isArray(site.ページ) ? site.ページ : []);
const indexOfPage = (site, id) => pagesOf(site).findIndex((p) => p && p.id === id);

// 「ページ」のリンク(link.ページ)を持つ要素を、ほかのページの中から数える
export function countPageLinks(site, pageId) {
  let n = 0;
  for (const p of pagesOf(site)) {
    if (!p || p.id === pageId) continue;
    walkElements(p.中身, (el) => {
      const l = el.中身 && el.中身.リンク;
      if (l && typeof l === 'object' && l.ページ === pageId) n++;
    });
  }
  return n;
}

function usedElementIds(site) {
  const used = new Set();
  for (const p of pagesOf(site)) if (p) walkElements(p.中身, (el) => { if (typeof el.id === 'string') used.add(el.id); });
  return used;
}

function freeFileName(site, base) {
  const taken = new Set(pagesOf(site).map((p) => String(p.ファイル名).toLowerCase()));
  for (let n = 2; n < 1000; n++) {
    const tail = `-${n}`;
    const name = `${base.slice(0, LIMITS.ファイル名字数 - tail.length)}${tail}`;
    if (!taken.has(name)) return name;
  }
  return `${base.slice(0, 30)}-${Date.now() % 100000}`;
}

export function planAddPage(site, { after } = {}) {
  const pages = pagesOf(site);
  if (pages.length >= LIMITS.ページ数) return fail(PMSG.max);
  const taken = new Set(pages.map((p) => String(p.ファイル名).toLowerCase()));
  let k = pages.length + 1;
  while (taken.has(`page${k}`)) k++;
  const page = newPage(site, { ファイル名: `page${k}`, 名前: `ページ${pages.length + 1}` });
  const at = after === undefined || after === null ? -1 : indexOfPage(site, after);
  return {
    ok: true,
    id: page.id,
    // 入る場所(0 から数える)。after が今あるページなら、そのすぐ次。無ければ最後
    index: at >= 0 ? at + 1 : pages.length,
    run(d) {
      if (!Array.isArray(d.ページ) || d.ページ.length >= LIMITS.ページ数) throw new Error('足せませんでした');
      const i = at >= 0 ? d.ページ.findIndex((x) => x && x.id === after) : -1;
      if (i >= 0) d.ページ.splice(i + 1, 0, copy(page)); else d.ページ.push(copy(page));
    },
  };
}

export function planRenamePage(site, pageId, { 名前, ファイル名 } = {}) {
  const pages = pagesOf(site);
  const at = indexOfPage(site, pageId);
  if (at < 0) return fail(PMSG.noPage);
  const cur = pages[at];
  const name = typeof 名前 === 'string' ? 名前.trim() : cur.名前;
  if (name.length < 1 || name.length > LIMITS.名前字数 || CONTROL.test(name)) return fail(PMSG.nameBad);
  const file = typeof ファイル名 === 'string' ? ファイル名.trim() : cur.ファイル名;
  if (file !== cur.ファイル名) {
    const r = checkFileName(file, { first: at === 0, others: pages.filter((_, i) => i !== at).map((p) => p.ファイル名) });
    if (!r.ok) return fail(r.理由);
  }
  const same = name === cur.名前 && file === cur.ファイル名;
  return {
    ok: true,
    id: pageId,
    変わらない: same,
    run(d) {
      const p = (d.ページ || []).find((x) => x && x.id === pageId);
      if (!p) throw new Error('見つかりません');
      p.名前 = name;
      p.ファイル名 = file;
    },
  };
}

export function planMovePage(site, pageId, delta) {
  const pages = pagesOf(site);
  const at = indexOfPage(site, pageId);
  if (at < 0) return fail(PMSG.noPage);
  if (at === 0) return fail(PMSG.firstFixed);
  const to = at + (delta < 0 ? -1 : 1);
  if (to < 1) return fail(PMSG.aboveFirst);
  if (to >= pages.length) return fail(PMSG.edge);
  return {
    ok: true,
    id: pageId,
    run(d) {
      const i = (d.ページ || []).findIndex((x) => x && x.id === pageId);
      if (i < 1 || i + (to - at) < 1 || i + (to - at) >= d.ページ.length) throw new Error('動かせませんでした');
      const [p] = d.ページ.splice(i, 1);
      d.ページ.splice(i + (to - at), 0, p);
    },
  };
}

export function planDuplicatePage(site, pageId) {
  const pages = pagesOf(site);
  const at = indexOfPage(site, pageId);
  if (at < 0) return fail(PMSG.noPage);
  if (pages.length >= LIMITS.ページ数) return fail(PMSG.max);
  const src = pages[at];
  const used = usedElementIds(site);
  let n = 1;
  const nextId = () => { while (used.has(`e${n}`)) n++; used.add(`e${n}`); return `e${n}`; };
  const clone = copy(src);
  const map = new Map();
  const renumber = (el, depth) => {
    if (!el || typeof el !== 'object' || depth > 40) return;
    const nid = nextId();
    map.set(el.id, nid);
    el.id = nid;
    if (Array.isArray(el.子)) for (const k of el.子) renumber(k, depth + 1);
  };
  renumber(clone.中身, 0);
  // このページの中の箱へのリンクは、新しい箱へ向ける(ほかのページの箱へのリンクはそのまま)
  const relink = (el, depth) => {
    if (!el || typeof el !== 'object' || depth > 40) return;
    const l = el.中身 && el.中身.リンク;
    if (l && typeof l === 'object' && typeof l.箱 === 'string' && map.has(l.箱)) l.箱 = map.get(l.箱);
    if (Array.isArray(el.子)) for (const k of el.子) relink(k, depth + 1);
  };
  relink(clone.中身, 0);
  const fresh = newPage(site, {});
  clone.id = fresh.id;
  clone.ファイル名 = freeFileName(site, src.ファイル名);
  clone.名前 = Array.from(`${src.名前}のコピー`).slice(0, LIMITS.名前字数).join('');
  return {
    ok: true,
    id: clone.id,
    run(d) {
      const i = (d.ページ || []).findIndex((x) => x && x.id === pageId);
      if (i < 0 || d.ページ.length >= LIMITS.ページ数) throw new Error('複製できませんでした');
      d.ページ.splice(i + 1, 0, copy(clone));
    },
  };
}

export function planDeletePage(site, pageId) {
  const pages = pagesOf(site);
  const at = indexOfPage(site, pageId);
  if (at < 0) return fail(PMSG.noPage);
  if (pages.length <= 1) return fail(PMSG.lastOne);
  const near = (pages[at + 1] || pages[at - 1]).id;
  return {
    ok: true,
    id: pageId,
    外れるリンク: countPageLinks(site, pageId),
    最初のページ: at === 0,
    近く: near,
    run(d) {
      const i = (d.ページ || []).findIndex((x) => x && x.id === pageId);
      if (i < 0 || d.ページ.length <= 1) throw new Error('消せませんでした');
      d.ページ.splice(i, 1);
      if (i === 0) d.ページ[0].ファイル名 = 'index'; // 最初のページは、いつも index
      for (const p of d.ページ) {
        walkElements(p.中身, (el) => {
          const l = el.中身 && el.中身.リンク;
          if (l && typeof l === 'object' && l.ページ === pageId) delete el.中身.リンク;
        });
      }
    },
  };
}

// ---------- 画面(ブラウザだけ) ----------
export function mountPages(工房, slot, doc = document) {
  const ro = !!工房.見るだけ;
  let pendingDelete = null;
  let pendingFocus = null;
  let queued = false;
  let filled = '';

  const make = (tag, cls, text) => { const e = doc.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const button = (text, cls = '') => { const b = make('button', `btn ${cls}`.trim(), text); b.type = 'button'; return b; };
  const say = (el, text) => { el.textContent = text || ''; el.hidden = !text; };

  for (const e of [...slot.querySelectorAll('.slot-empty')]) e.remove();
  const hint = make('p', 'muted slot-note', '押すと、そのページに切りかわります。名前はタブの名前、ファイル名は書き出す時の名前です。');
  const list = make('ul', 'page-list');
  list.setAttribute('aria-label', 'ページの一覧');
  const addBtn = button('ページを足す', 'primary page-add');
  const bar = make('div', 'page-bar');
  bar.setAttribute('role', 'group');
  bar.setAttribute('aria-label', '選んでいるページの操作');
  const ACTS = [['up', '上へ'], ['down', '下へ'], ['dup', '複製'], ['del', '消す']];
  const actBtn = {};
  for (const [name, text] of ACTS) {
    const b = button(text, 'page-act');
    b.dataset.act = name;
    b.addEventListener('click', () => act(name));
    actBtn[name] = b;
    bar.append(b);
  }
  const confirmBox = make('div', 'tree-confirm page-confirm');
  confirmBox.setAttribute('role', 'alert');
  confirmBox.hidden = true;
  const confirmText = make('p', 'tree-confirm-text');
  const confirmRow = make('div', 'row');
  const confirmYes = button('消す', 'primary');
  const confirmNo = button('やめる');
  confirmRow.append(confirmYes, confirmNo);
  confirmBox.append(confirmText, confirmRow);

  const form = make('form', 'page-form');
  form.id = 'page-form';
  form.autocomplete = 'off';
  form.hidden = true; // 畳んだ形から始める(「名前を変える」を押すと開く)
  const editToggle = button('名前を変える', 'page-edit-toggle');
  editToggle.setAttribute('aria-expanded', 'false');
  editToggle.setAttribute('aria-controls', 'page-form');
  editToggle.addEventListener('click', () => {
    form.hidden = !form.hidden;
    editToggle.setAttribute('aria-expanded', String(!form.hidden));
    if (!form.hidden) nameInput.focus();
  });
  const nameLabel = make('label', 'field-label', 'ページの名前(1〜60 字)');
  nameLabel.htmlFor = 'page-name';
  const nameInput = make('input', 'text-input');
  nameInput.id = 'page-name';
  nameInput.type = 'text';
  nameInput.maxLength = LIMITS.名前字数;
  const fileLabel = make('label', 'field-label', 'ファイル名(英小文字・数字・「-」だけ。1〜40 字)');
  fileLabel.htmlFor = 'page-file';
  const fileRow = make('div', 'page-file-row');
  const fileInput = make('input', 'text-input');
  fileInput.id = 'page-file';
  fileInput.type = 'text';
  fileInput.maxLength = LIMITS.ファイル名字数;
  fileInput.setAttribute('autocapitalize', 'off');
  fileInput.spellcheck = false;
  const ext = make('span', 'page-ext', '.html');
  fileRow.append(fileInput, ext);
  const firstNote = make('p', 'muted slot-note page-first-note', '最初のページのファイル名は index から変えられません。');
  const saveBtn = button('この名前にする', 'page-rename');
  saveBtn.type = 'submit';
  form.append(nameLabel, nameInput, fileLabel, fileRow, firstNote, saveBtn);
  const msg = make('p', 'tree-msg page-msg');
  msg.setAttribute('role', 'status');
  msg.hidden = true;
  slot.append(hint, list, addBtn, bar, confirmBox, editToggle, form, msg);

  function commit(plan, onOk) {
    if (ro) { say(msg, PMSG.readonly); return false; }
    if (!plan.ok) { say(msg, plan.message); return false; }
    let ok = false;
    try { ok = 工房.命令を積む(plan.run); } catch { say(msg, PMSG.failed); return false; }
    say(msg, '');
    if (ok && onOk) onOk(plan);
    return ok;
  }

  const curId = () => 工房.今のページ();
  const rowButton = (id) => (id ? list.querySelector(`button[data-page-id="${CSS.escape(id)}"]`) : null);

  function doDelete(p) {
    pendingFocus = p.近く;
    if (!commit(p, (x) => { 工房.ページを選ぶ(x.近く); })) pendingFocus = null;
  }
  function hideConfirm() { pendingDelete = null; confirmBox.hidden = true; }

  function act(name) {
    const site = 工房.状態を読む();
    const id = curId();
    if (!site || !id) return;
    hideConfirm();
    if (name === 'up' || name === 'down') { commit(planMovePage(site, id, name === 'up' ? -1 : 1)); return; }
    if (name === 'dup') { commit(planDuplicatePage(site, id), (p) => { pendingFocus = p.id; 工房.ページを選ぶ(p.id); }); return; }
    if (name === 'del') {
      const p = planDeletePage(site, id);
      if (!p.ok) { say(msg, p.message); return; }
      if (p.外れるリンク > 0 || p.最初のページ) {
        pendingDelete = id;
        const parts = [];
        if (p.外れるリンク > 0) parts.push(`${p.外れるリンク} か所からリンクされています。消すとリンクは外れます`);
        if (p.最初のページ) parts.push('最初のページを消すと、次のページが最初のページ(index)になります');
        confirmText.textContent = parts.join('。');
        confirmBox.hidden = false;
        confirmYes.focus();
        return;
      }
      doDelete(p);
    }
  }
  confirmYes.addEventListener('click', () => {
    const site = 工房.状態を読む();
    const id = pendingDelete;
    hideConfirm();
    if (!site || !id || id !== curId()) return;
    const p = planDeletePage(site, id);
    if (p.ok) doDelete(p); else say(msg, p.message);
  });
  confirmNo.addEventListener('click', () => { hideConfirm(); const r = rowButton(curId()); if (r) r.focus(); });

  addBtn.addEventListener('click', () => {
    commit(planAddPage(工房.状態を読む()), (p) => { pendingFocus = p.id; 工房.ページを選ぶ(p.id); });
  });
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const site = 工房.状態を読む();
    const id = curId();
    if (!site || !id) return;
    const p = planRenamePage(site, id, { 名前: nameInput.value, ファイル名: fileInput.value });
    if (p.ok && p.変わらない) { say(msg, '変えるところがありません'); return; }
    if (commit(p)) { say(msg, ''); }
  });

  function fillForm(site, force) {
    const id = curId();
    const at = indexOfPage(site, id);
    const page = at >= 0 ? site.ページ[at] : null;
    const key = page ? `${page.id}\u0000${page.名前}\u0000${page.ファイル名}` : '';
    const typing = doc.activeElement === nameInput || doc.activeElement === fileInput;
    if (key !== filled && (force || !typing)) {
      filled = key;
      nameInput.value = page ? page.名前 : '';
      fileInput.value = page ? page.ファイル名 : '';
    }
    const isFirst = at === 0;
    fileInput.disabled = ro || !page || isFirst;
    nameInput.disabled = ro || !page;
    saveBtn.disabled = ro || !page;
    firstNote.hidden = !isFirst;
  }

  function render() {
    const site = 工房.状態を読む();
    const id = curId();
    const pages = pagesOf(site);
    const a = (doc.activeElement && slot.contains(doc.activeElement)) ? doc.activeElement : null;
    const focusId = a && a.dataset ? a.dataset.pageId || null : null;
    const hadFocus = !!a;

    list.textContent = '';
    for (const p of pages) {
      const li = make('li', 'page-item');
      const b = button('', 'page-select');
      b.dataset.pageId = p.id;
      b.append(make('span', 'page-name-text', p.名前), make('span', 'page-file-text', `${p.ファイル名}.html`));
      if (p.id === id) { b.setAttribute('aria-current', 'page'); li.classList.add('is-current'); }
      b.addEventListener('click', () => { hideConfirm(); 工房.ページを選ぶ(p.id); });
      li.append(b);
      list.append(li);
    }
    const at = indexOfPage(site, id);
    addBtn.disabled = ro || pages.length >= LIMITS.ページ数;
    actBtn.up.disabled = ro || at < 2;
    actBtn.down.disabled = ro || at < 1 || at >= pages.length - 1;
    actBtn.dup.disabled = ro || at < 0 || pages.length >= LIMITS.ページ数;
    actBtn.del.disabled = ro || at < 0 || pages.length <= 1;
    if (pages.length >= LIMITS.ページ数) addBtn.title = PMSG.max; else addBtn.removeAttribute('title');
    if (pendingDelete && pendingDelete !== id) hideConfirm();
    fillForm(site, false);

    const first = () => list.querySelector('button.page-select');
    if (pendingFocus) {
      const t = rowButton(pendingFocus) || rowButton(id) || first();
      pendingFocus = null;
      if (t) t.focus();
    } else if (hadFocus) {
      if (focusId) { const t = rowButton(focusId) || rowButton(id) || first(); if (t) t.focus(); }
      else if (a.disabled || !a.isConnected) { const t = rowButton(id) || first(); if (t) t.focus(); }
    }
  }
  function schedule() { if (queued) return; queued = true; queueMicrotask(() => { queued = false; render(); }); }

  // 行の上で: ↑ ↓ で前後の行へ(Tab と Enter はそのまま使える)
  slot.addEventListener('keydown', (e) => {
    const t = e.target;
    if (!t || !t.dataset || !t.dataset.pageId) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      const all = [...list.querySelectorAll('button.page-select')];
      const next = all[all.indexOf(t) + (e.key === 'ArrowDown' ? 1 : -1)];
      if (next) { e.preventDefault(); next.focus(); }
    }
  });

  const off = 工房.変わったら((ev) => { if (ev.種類 === '形' || ev.種類 === 'ページ') schedule(); });
  render();
  return { render, dispose() { off(); } };
}
