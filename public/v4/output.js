// public/v4/output.js : 上の帯の「下見」「書き出す」と、下の結果の帯(設計書 第 4 版 1-5。区切り B の直し)
// 古い画面の public/start.js の mountOutput に頼らない、第 4 版だけの物。結果の帯は 1 行: 短い知らせ + 絵記号の押す所(下見を開く・場所をコピー・閉じる)。
// サーバーの口は今のまま(下見=POST /api/sites/<id>/preview・書き出す=POST /api/sites/<id>/export)。
// 守る事: ① JS に日本語を直接書かない(コメントは可)。サーバーの返事の日本語の名前は、K の表に文字の番号で持つ(書く道具が \u を日本語に戻すため)。
//   ② innerHTML は使わない(DOM で組む。サーバーの字は textContent と value だけ)。③ style 属性と style タグを書かない。

import { NAMES, NOTICES } from './words.mjs';
import { icon } from './icons.mjs';

// 下見の道の形: /preview/<12 字>/ のあとは、英数字と . _ - だけ(外の相手・別の道へ向けない)
const PREVIEW_URL = /^\/preview\/[a-z0-9]{12}\/[A-Za-z0-9._-]*$/;
const BLOB_URL = /^blob:[A-Za-z0-9:/._-]+$/; // 保存の道は blob: だけ(外の道へ向けない)
const J = (...codes) => String.fromCodePoint(...codes);
const K = {
  viewPath: J(0x898b, 0x308b, 0x9053), // 見る道(下見の道)
  outPath: J(0x51fa, 0x529b, 0x5148),  // 出力先(書き出した場所)
  dl: J(0x30c0, 0x30a6, 0x30f3, 0x30ed, 0x30fc, 0x30c9), // ダウンロード(ネット版の返事。ZIP を保存する物)
  dlPath: J(0x9053),                   // 道(blob の道)
  dlName: J(0x540d, 0x524d),           // 名前(保存するファイル名)
};

function make(doc, tag, cls, attrs) {
  const e = doc.createElement(tag);
  if (cls) e.className = cls;
  if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}
// 絵記号の押す所。label=title と aria-label・iconKey=絵記号の名前
function pressable(doc, tagName, label, iconKey, cls, extra) {
  const b = make(doc, tagName, cls, { title: label, 'aria-label': label, ...(extra || {}) });
  b.append(icon(iconKey, doc));
  return b;
}

// 結果の帯を作る。api = {preview(id), exportSite(id)}。戻り {doPreview, doExport}
export function mountOutput({ api, doc = document, id, isReadOnly = () => false, closeGroup = () => {}, save = async () => true, onExport = () => {}, open = (url) => { const w = window.open(url, '_blank'); if (w) w.opener = null; return w; } }) {
  const prev = doc.getElementById('btn-preview');
  const exp = doc.getElementById('btn-export');
  const box = doc.getElementById('output-result');
  let busy = false;
  const setBusy = (b) => { busy = b; prev.disabled = b; exp.disabled = b; };

  // 帯を 1 行にして出す。text=知らせの字(words.mjs の物)・bad=つまずいた時
  function bar(text, { bad = false, busyNow = false } = {}) {
    box.textContent = '';
    box.hidden = false;
    const row = make(doc, 'div', 'v4-out-row');
    const msg = make(doc, 'span', `out-title${bad ? ' is-bad' : ''}`, { role: 'status', tabindex: '-1' });
    msg.textContent = text;
    row.append(msg);
    if (!busyNow) {
      const x = pressable(doc, 'button', NAMES.close, 'close', 'v4-ib out-close', { type: 'button' });
      x.addEventListener('click', () => { box.textContent = ''; box.hidden = true; prev.focus(); });
      row.append(x);
    }
    box.append(row);
    return { row, msg };
  }

  async function saveFirst() {
    if (isReadOnly()) return true; // 見るだけの画面は、保存するものが無い
    closeGroup();
    try { return await save(); } catch { return false; }
  }

  async function doPreview() {
    if (busy) return null;
    setBusy(true);
    bar(NOTICES.previewing, { busyNow: true });
    try {
      if (!(await saveFirst())) { bar(NOTICES.saveFailed, { bad: true }).msg.focus(); return null; }
      const r = await api.preview(id);
      if (!r.ok || !r.body || typeof r.body[K.viewPath] !== 'string') { bar(NOTICES.somethingWrong, { bad: true }).msg.focus(); return null; }
      const url = r.body[K.viewPath];
      if (!PREVIEW_URL.test(url) || url.includes('..')) { bar(NOTICES.somethingWrong, { bad: true }).msg.focus(); return null; } // 下見の道の形を確かめる(安全点検 軽-3)
      const { row, msg } = bar(NOTICES.previewed);
      let w = null;
      try { w = open(url); } catch { w = null; }
      const a = pressable(doc, 'a', NAMES.openPreview, 'preview', 'v4-ib out-link', { href: url, target: '_blank', rel: 'noopener' });
      row.insertBefore(a, row.lastChild);
      msg.focus();
      return w;
    } finally { setBusy(false); }
  }

  async function doExport() {
    if (busy) return;
    setBusy(true);
    bar(NOTICES.exporting, { busyNow: true });
    try {
      if (!(await saveFirst())) { bar(NOTICES.saveFailed, { bad: true }).msg.focus(); return; }
      const r = await api.exportSite(id);
      const dl = r && r.body && r.body[K.dl];
      const dlOk = !!dl && typeof dl === 'object' && typeof dl[K.dlPath] === 'string' && BLOB_URL.test(dl[K.dlPath]) && typeof dl[K.dlName] === 'string' && dl[K.dlName] !== '';
      if (!r.ok || !r.body || (!dlOk && typeof r.body[K.outPath] !== 'string')) { bar(NOTICES.somethingWrong, { bad: true }).msg.focus(); return; }
      try { onExport(r.body); } catch { /* 知らせの失敗で書き出しの表示は止めない */ }
      const { row, msg } = bar(NOTICES.exported);
      if (dlOk) {
        // ネット版: 「ZIP を保存」(blob の道の <a download>)。場所は無いので「場所をコピー」は出さない
        const a = pressable(doc, 'a', NAMES.saveZip, 'export', 'v4-ib out-link out-zip', { href: dl[K.dlPath], download: dl[K.dlName] });
        row.insertBefore(a, row.lastChild);
        msg.focus();
        return;
      }
      const where = r.body[K.outPath];
      const copy = pressable(doc, 'button', NAMES.copyPlace, 'copy', 'v4-ib out-copy', { type: 'button' });
      copy.addEventListener('click', async () => {
        let done = false;
        try {
          const nav = doc.defaultView && doc.defaultView.navigator;
          if (nav && nav.clipboard && typeof nav.clipboard.writeText === 'function') { await nav.clipboard.writeText(where); done = true; }
        } catch { done = false; }
        if (done) { msg.textContent = NOTICES.copied; return; }
        // 使えない時: 場所の字を選んだ形にして、Ctrl+C で写せると知らせる
        let field = row.querySelector('.out-path');
        if (!field) {
          field = make(doc, 'input', 'out-path', { type: 'text', readonly: '', 'aria-label': NAMES.copyPlace });
          row.insertBefore(field, copy);
        }
        field.value = where;
        field.focus();
        field.select();
        msg.textContent = NOTICES.copyFallback;
      });
      row.insertBefore(copy, row.lastChild);
      msg.focus();
    } finally { setBusy(false); }
  }

  prev.disabled = false;
  exp.disabled = false;
  prev.addEventListener('click', doPreview);
  exp.addEventListener('click', doExport);
  return { doPreview, doExport };
}
