// public/v4/assets-panel.js : 左の欄「絵」(設計書 第 4 版 1-2・1-4。単位 W17)
// 絵を取りこむ(押す所・欄へのドラッグ&ドロップ)・小さい絵の並び・絵を押すと選んでいる絵の部品に使う・隠す(消えない。出し直せる)。
// サーバーの口は今のまま(public/assets-panel.js と同じ): POST /api/sites/<id>/assets(体=絵のバイト・X-File-Name)・POST /api/sites/<id>/assets/<絵の id>/hide。
// 絵の一覧は、サーバーの返事が正(studio.setAssets で入れかえる。履歴に積まない)。絵の道は口(kuchi.imageUrl)から取る。
// 守る事: この中の JS に日本語を直接書かない(コメントは可)。画面の字は words.mjs から。サイトの値の日本語の名前は、下の K の表に \uXXXX で持つ。
//   innerHTML は使わない(絵の名前は textContent)。style 属性・style タグを書かない。

import { NAMES, NOTICES, NOTICE_FNS, tip } from './words.mjs';
import { icon } from './icons.mjs';
import { kuchi } from '../shared/kuchi.mjs';

// サイトの値・サーバーの返事の日本語の名前(コメントが読み方)
const K = {
  pages: '\u30da\u30fc\u30b8',        // ページ
  body: '\u4e2d\u8eab',               // 中身
  kids: '\u5b50',                     // 子
  kind: '\u7a2e\u985e',               // 種類
  assets: '\u7d75',                   // 絵
  hidden: '\u96a0\u3059',             // 隠す
  file: '\u30d5\u30a1\u30a4\u30eb',   // ファイル
  orig: '\u5143\u306e\u540d\u524d',   // 元の名前
  list: '\u7d75\u306e\u4e00\u89a7',   // 絵の一覧
  stripped: '\u5916\u3057\u305f\u6570', // 外した数
  notice: '\u77e5\u3089\u305b',       // 知らせ
  warning: '\u6ce8\u610f',            // 注意
};

export const MAX_BYTES = 10 * 1024 * 1024; // サーバーの上限(絵 1 つ 10MB)と同じ。大きい絵は送らずに断る
export const ACCEPT = 'image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm'; // 動画は第 4 版 11 章(10MB まで)

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// ---------- 画面なしで試せる決まり ----------
function walk(el, fn) {
  if (!isObj(el)) return;
  fn(el);
  if (Array.isArray(el[K.kids])) for (const c of el[K.kids]) walk(c, fn);
}
export function findElement(site, id) {
  let found = null;
  if (!isObj(site) || !Array.isArray(site[K.pages]) || !id) return null;
  for (const p of site[K.pages]) if (isObj(p)) walk(p[K.body], (e) => { if (e.id === id && !found) found = e; });
  return found;
}
// 絵の id ごとの、使っている数(絵の部品の数。ページをまたいで数える)
export function usageOf(site) {
  const m = new Map();
  if (!isObj(site) || !Array.isArray(site[K.pages])) return m;
  for (const p of site[K.pages]) {
    if (!isObj(p)) continue;
    walk(p[K.body], (e) => {
      const c = e[K.body];
      if (e[K.kind] === 'image' && isObj(c) && typeof c[K.assets] === 'string') m.set(c[K.assets], (m.get(c[K.assets]) || 0) + 1);
    });
  }
  // the workspace outside the page (design v4 ch.9) also uses images: count them so they are not hidden by mistake
  const ws = site['\u4f5c\u696d\u30b9\u30da\u30fc\u30b9'];
  if (Array.isArray(ws)) for (const it of ws) if (isObj(it)) walk(it['\u8981\u7d20'], (e) => {
    const c = e[K.body];
    if (e[K.kind] === 'image' && isObj(c) && typeof c[K.assets] === 'string') m.set(c[K.assets], (m.get(c[K.assets]) || 0) + 1);
  });
  return m;
}
export function canUseOn(site, selectedId, asset) {
  if (!asset || asset[K.hidden]) return false;
  const e = findElement(site, selectedId);
  return !!e && e[K.kind] === 'image';
}
export function useCommand(elId, assetId) {
  return (d) => {
    const e = findElement(d, elId);
    if (!e || e[K.kind] !== 'image') return;
    if (!isObj(e[K.body])) e[K.body] = {};
    e[K.body][K.assets] = assetId;
  };
}
export const canHide = (asset, usage) => !!asset && !asset[K.hidden] && !(usage.get(asset.id) > 0);
export const imgSrc = (api, siteId, asset) => api.imageUrl(siteId, asset[K.file]); // 文字の道を返す Promise(口の物)

// サーバーへ(口 kuchi を通す。api は口と同じ形の物)。戻り {ok:true, reply} か {ok:false, message}(message は サーバーの文か words の文)
function readReply(r, okStatus) {
  if (r && r.status === 0) return { ok: false, message: NOTICES.assetNetFail };
  const j = r ? r.body : null;
  if (r && r.status === okStatus && isObj(j) && j.ok !== false && Array.isArray(j[K.list])) return { ok: true, reply: j };
  return { ok: false, message: isObj(j) && typeof j.message === 'string' && j.message ? j.message : NOTICES.assetFailed };
}
export async function sendAsset(api, siteId, file) {
  if (!file || typeof file.size !== 'number') return { ok: false, message: NOTICES.assetFailed };
  if (file.size > MAX_BYTES) return { ok: false, message: NOTICES.assetTooBig };
  let r;
  try { r = await api.addImage(siteId, file); } catch { return { ok: false, message: NOTICES.assetNetFail }; }
  return readReply(r, 201);
}
export async function sendHide(api, siteId, assetId, hide) {
  let r;
  try { r = await api.hideImage(siteId, assetId, hide); } catch { return { ok: false, message: NOTICES.assetNetFail }; }
  return readReply(r, 200);
}
// 取りこめた時の知らせの行(撮影情報の数・サーバーの知らせと注意。同じ文は 1 度だけ)
export function importNotes(reply) {
  const out = [];
  const n = Number(reply && reply[K.stripped]);
  if (Number.isInteger(n) && n > 0) out.push(NOTICE_FNS.assetStripped[0](n));
  for (const k of [K.notice, K.warning]) if (reply && typeof reply[k] === 'string' && reply[k] && !out.includes(reply[k])) out.push(reply[k]);
  return out;
}

// ---------- 画面 ----------
function h(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}
function btn(cls, key, text) {
  const b = h('button', cls, text);
  b.type = 'button';
  b.dataset.key = key;
  return b;
}

export function mount(studio) {
  studio.css('assets-panel.css');
  const siteId = new URLSearchParams(location.search).get('site');
  const root = h('div', 'v4-as');
  root.dataset.v4Assets = '1';

  const add = btn('v4-as-add', 'add');
  const addIc = h('span', 'v4-as-ic');
  addIc.append(icon('add'));
  const addText = h('span', 'v4-as-addtext', NAMES.assetAdd);
  add.append(addIc, addText);
  add.title = tip('assetAdd');
  const fileIn = h('input', 'v4-as-file');
  fileIn.type = 'file';
  fileIn.accept = ACCEPT;
  fileIn.multiple = true;
  fileIn.hidden = true;
  fileIn.tabIndex = -1;
  fileIn.setAttribute('aria-label', NAMES.assetAdd);
  const okBox = h('div', 'v4-as-notes');
  okBox.setAttribute('role', 'status');
  const badBox = h('div', 'v4-as-errors');
  badBox.setAttribute('role', 'alert');
  const empty = h('p', 'v4-as-empty', NOTICES.assetEmpty);
  const list = h('ul', 'v4-as-list');
  const toggle = btn('v4-as-toggle', 'toggle');
  toggle.setAttribute('aria-pressed', 'false');
  root.append(add, fileIn, okBox, badBox, empty, list, toggle);

  let busy = false;
  let showHidden = false;

  const site = () => studio.site.read();
  const assets = () => { const s = site(); return s && Array.isArray(s[K.assets]) ? s[K.assets].filter(isObj) : []; };
  const lines = (box, rows) => { box.textContent = ''; for (const t of rows) box.append(h('p', 'v4-as-line', t)); };
  const label = (a) => String(a[K.orig] || a[K.file] || a.id);

  function paint() {
    const key = document.activeElement && root.contains(document.activeElement) ? document.activeElement.dataset.key : null;
    const s = site();
    const usage = usageOf(s);
    const sel = studio.selected();
    const all = assets();
    const shown = all.filter((a) => !a[K.hidden]);
    const hid = all.filter((a) => a[K.hidden]);
    if (hid.length === 0) showHidden = false;
    add.disabled = busy || studio.readOnly || !siteId;
    add.title = studio.readOnly ? NOTICES.assetReadOnly : tip('assetAdd');
    addText.textContent = busy ? NOTICES.assetBusy : NAMES.assetAdd;
    toggle.hidden = hid.length === 0;
    toggle.setAttribute('aria-pressed', String(showHidden));
    toggle.textContent = `${NAMES.assetHidden} ${hid.length}`;
    const rows = showHidden ? [...shown, ...hid] : shown;
    empty.hidden = rows.length > 0;
    list.textContent = '';
    for (const a of rows) list.append(tile(a, usage, s, sel));
    if (key) { const t = root.querySelector(`[data-key="${CSS.escape(key)}"]`); if (t && !t.disabled) t.focus(); }
  }

  function tile(a, usage, s, sel) {
    const isHidden = !!a[K.hidden];
    const used = usage.get(a.id) || 0;
    const li = h('li', 'v4-as-item');
    li.dataset.asset = a.id;
    li.dataset.hidden = isHidden ? '1' : '0';
    const pick = btn('v4-as-pick', `${a.id}:use`);
    pick.dataset.act = 'use';
    const img = h('img', 'v4-as-thumb');
    if (siteId) imgSrc(kuchi, siteId, a).then((u) => { if (typeof u === 'string') img.src = u; }, () => {});
    img.alt = '';
    img.loading = 'lazy';
    const nm = h('span', 'v4-as-name', label(a));
    pick.append(img, nm);
    pick.title = label(a);
    pick.setAttribute('aria-label', `${NAMES.assetUse} ${label(a)}`);
    const usable = !isHidden && canUseOn(s, sel, a);
    pick.setAttribute('aria-disabled', String(!usable));
    pick.disabled = isHidden || busy || studio.readOnly;
    pick.addEventListener('click', () => useIt(a));
    li.append(pick);
    if (used > 0 && !isHidden) li.append(h('span', 'v4-as-badge', NAMES.assetInUse));
    const b = btn('v4-as-hide', `${a.id}:${isHidden ? 'unhide' : 'hide'}`, isHidden ? NAMES.assetUnhide : NAMES.assetHide);
    b.dataset.act = isHidden ? 'unhide' : 'hide';
    b.disabled = busy || studio.readOnly || (!isHidden && !canHide(a, usage));
    if (!isHidden && used > 0) b.title = NOTICES.assetUsedNoHide;
    b.addEventListener('click', () => toggleHide(a.id, !isHidden));
    li.append(b);
    return li;
  }

  function useIt(a) {
    if (studio.readOnly || busy) return;
    const sel = studio.selected();
    if (!canUseOn(site(), sel, a)) { studio.notify(NOTICES.assetNeedImage, { kind: 'info' }); return; }
    const r = studio.change(useCommand(sel, a.id));
    if (r && r.ok) studio.left.afterPlace();
  }

  async function toggleHide(id, hide) {
    if (busy || studio.readOnly || !siteId) return;
    busy = true; paint();
    const r = await sendHide(kuchi, siteId, id, hide);
    busy = false;
    if (r.ok) { lines(badBox, []); studio.setAssets(r.reply[K.list]); } else { lines(badBox, [r.message]); }
    paint();
  }

  // 絵を取りこむ(ファイルの並び)。1 つずつ送り、そのたびに一覧を入れかえる
  async function importFiles(files) {
    const arr = [...(files || [])];
    if (!arr.length || busy || studio.readOnly || !siteId) return;
    busy = true; lines(okBox, []); lines(badBox, []); paint();
    const oks = [], bads = [];
    for (const file of arr) {
      const nm = String(file.name || '').slice(0, 40);
      const r = await sendAsset(kuchi, siteId, file);
      if (r.ok) { oks.push(...importNotes(r.reply)); studio.setAssets(r.reply[K.list]); } else bads.push(`${nm} ${r.message}`);
    }
    busy = false;
    lines(okBox, oks); lines(badBox, bads);
    if (oks.length || !bads.length) studio.notify(NOTICES.assetImported, { kind: 'info' });
    paint();
  }

  add.addEventListener('click', () => { if (!add.disabled) fileIn.click(); });
  fileIn.addEventListener('change', () => { const fs = [...fileIn.files]; fileIn.value = ''; importFiles(fs); });
  toggle.addEventListener('click', () => { showHidden = !showHidden; paint(); });
  root.addEventListener('dragover', (e) => { if (studio.readOnly) return; e.preventDefault(); root.classList.add('v4-as-over'); });
  root.addEventListener('dragleave', (e) => { if (!root.contains(e.relatedTarget)) root.classList.remove('v4-as-over'); });
  root.addEventListener('drop', (e) => {
    e.preventDefault(); root.classList.remove('v4-as-over');
    if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length) importFiles(e.dataTransfer.files);
  });

  studio.on((e) => { if (e && (e.type === 'site' || e.type === 'select' || e.type === 'page')) paint(); });
  studio.left.add('assets', root);
  paint();
}
