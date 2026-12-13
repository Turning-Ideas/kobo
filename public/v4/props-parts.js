// props-parts.js : 動画・フォーム・フォームのパーツの「中身」の欄(設計書 第 4 版 11 章)。props-look.js が呼ぶ。
// 値の形は model.mjs の checkField・動画の決まりと同じ(ここでも先に確かめ、合わない値は書かない)。
import { FIELD_TYPES, FIT_NAMES, ANCHOR } from '../shared/model.mjs';
import { NAMES } from './words.mjs';

const K = {
  content: '\u4e2d\u8eab', kind: '\u7a2e\u985e', assets: '\u7d75', type: '\u578b', label: '\u9805\u76ee\u540d', req: '\u5fc5\u9808', ph: '\u3046\u3059\u3044\u5b57', itype: '\u5165\u529b\u306e\u7a2e\u985e',
  opts: '\u9078\u629e\u80a2', text: '\u5b57', addr: '\u30a2\u30c9\u30ec\u30b9', target: '\u5bfe\u8c61', thanks: '\u9001\u4fe1\u5f8c\u306e\u6587', video: '\u52d5\u753b', poster: '\u7d75', alt: '\u8aac\u660e', fit: '\u306f\u3081\u65b9',
  hidden: '\u96a0\u3059', orig: '\u5143\u306e\u540d\u524d', vtype: '\u7a2e\u985e', anchor: '\u98db\u3073\u5148', kids: '\u5b50', pages: '\u30da\u30fc\u30b8',
  tInput: '\u5165\u529b', tText: '\u6587\u7ae0', tSelect: '\u9078\u3076', tRadio: '\u3072\u3068\u3064', tCheck: '\u3044\u304f\u3064\u3067\u3082', tFile: '\u30d5\u30a1\u30a4\u30eb', tSubmit: '\u9001\u4fe1', tSearch: '\u691c\u7d22', tPass: '\u30d1\u30b9\u30ef\u30fc\u30c9', tMail: '\u30e1\u30fc\u30eb', tConfirm: '\u78ba\u8a8d',
  iText: '\u6587\u5b57', iMail: '\u30e1\u30fc\u30eb', iTel: '\u96fb\u8a71', item: '\u9805\u76ee',
};
const FLAGS = [['\u30d7\u30ec\u30fc\u30e4\u30fc', 'pfPlayer'], ['\u81ea\u52d5\u518d\u751f', 'pfAuto'], ['\u30df\u30e5\u30fc\u30c8', 'pfMute'], ['\u304f\u308a\u8fd4\u3057', 'pfLoop'], ['\u305d\u306e\u5834\u3067', 'pfInline'], ['\u5c0f\u7a93\u7981\u6b62', 'pfNoPip'], ['\u30dc\u30bf\u30f3', 'pfBtn']];
const MAIL = /^[^\s@<>\x22\x27\x60\\?&=%#]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;
const CONTROL = /[\u0000-\u001f\u007f]/;
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const okText = (v, max) => typeof v === 'string' && v.length <= max && !CONTROL.test(v);

// 中身の 1 つの値が書けるか(model の決まりと同じ)
export function partValueOk(kind, k, v) {
  if (kind === 'form') return k === K.thanks && okText(v, 2000);
  if (kind === 'video') {
    if (k === K.video || k === K.poster) return typeof v === 'string' && /^[A-Za-z0-9]{0,12}$/.test(v);
    if (k === K.alt) return okText(v, 200);
    if (k === K.fit) return FIT_NAMES.includes(v);
    return FLAGS.some(([f]) => f === k) && typeof v === 'boolean';
  }
  if (kind !== 'field') return false;
  if (k === K.type) return FIELD_TYPES.includes(v);
  if (k === K.label || k === K.ph || k === K.text) return okText(v, 200);
  if (k === K.req) return typeof v === 'boolean';
  if (k === K.itype) return [K.iText, K.iMail, K.iTel].includes(v);
  if (k === K.opts) return Array.isArray(v) && v.length <= 30 && v.every((o) => okText(o, 100) && o.length >= 1);
  if (k === K.target) return v === '' || (typeof v === 'string' && ANCHOR.test(v));
  if (k === K.addr) return v === '' || (typeof v === 'string' && MAIL.test(v));
  return false;
}

// 名前の付いた物(検索の相手に選べる)
function namedIn(site) {
  const out = [];
  const walk = (el) => { if (!isObj(el)) return; if (typeof el[K.anchor] === 'string' && el[K.anchor]) out.push(el[K.anchor]); (Array.isArray(el[K.kids]) ? el[K.kids] : []).forEach(walk); };
  for (const p of (site && site[K.pages]) || []) walk(p[K.content]);
  return out;
}

// api: { doc, h, contentFrame, change, curEl, siteNow, key, focused, closeGroup }
export function partFields(api, kind) {
  const { doc, h, contentFrame, change, curEl, siteNow, key, focused, closeGroup } = api;
  const cOf = (el) => (el && isObj(el[K.content]) ? el[K.content] : {});
  const put = (k, v, group) => {
    if (!partValueOk(kind, k, v)) return false;
    change((e) => { if (!isObj(e[K.content])) e[K.content] = {}; if (v === '' && (k === K.ph || k === K.addr || k === K.target)) delete e[K.content][k]; else e[K.content][k] = v; }, group);
    return true;
  };
  const textRow = (nameKey, k, multiline) => contentFrame(nameKey, (ui) => {
    const input = multiline ? h(doc, 'textarea', { id: ui.id, rows: 3, class: 'pp-num pp-textarea' }) : h(doc, 'input', { id: ui.id, type: 'text', autocomplete: 'off', class: 'pp-num' });
    key(input, `part-${nameKey}`);
    input.addEventListener('input', () => ui.show(put(k, input.value, `part-${nameKey}`) ? '' : NAMES.pfBad));
    input.addEventListener('blur', closeGroup);
    return { node: input, refresh(el) { if (!focused(input)) { const v = cOf(el)[k]; input.value = typeof v === 'string' ? v : ''; } } };
  });
  const checkRow = (nameKey, k, dflt) => contentFrame(nameKey, (ui) => {
    const box = key(h(doc, 'input', { id: ui.id, type: 'checkbox', class: 'pp-check' }), `part-${nameKey}`);
    box.addEventListener('change', () => put(k, box.checked));
    return { node: box, refresh(el) { const v = cOf(el)[k]; box.checked = typeof v === 'boolean' ? v : dflt; } };
  });
  const selectRow = (nameKey, k, list, dflt) => contentFrame(nameKey, (ui) => {
    const sel = key(h(doc, 'select', { id: ui.id, class: 'pp-select' }), `part-${nameKey}`);
    const fill = (rows) => { sel.textContent = ''; for (const [v, t] of rows) sel.append(h(doc, 'option', { value: v, text: t })); };
    sel.addEventListener('change', () => { const ok = put(k, sel.value); ui.show(ok ? '' : NAMES.pfBad); if (ok && k === K.type && api.rebuild) api.rebuild(); }); // 型を変えたら欄を作り直す
    return { node: sel, refresh(el) { if (focused(sel)) return; fill(typeof list === 'function' ? list(el) : list); const v = cOf(el)[k]; sel.value = typeof v === 'string' ? v : dflt; } };
  });
  // 選択肢: 名前を直す・上へ・下へ・消す・足す
  const optsRow = () => contentFrame('pfOpts', (ui) => {
    const wrap = h(doc, 'div', { class: 'pp-opts' });
    const listOf = (el) => (Array.isArray(cOf(el)[K.opts]) ? [...cOf(el)[K.opts]] : []);
    const save = (arr) => ui.show(put(K.opts, arr, 'part-opts') ? '' : NAMES.pfBad);
    const paint = (el) => {
      if (wrap.contains(doc.activeElement) && doc.activeElement.tagName === 'INPUT') return;
      wrap.textContent = '';
      const arr = listOf(el);
      arr.forEach((o, i) => {
        const row = h(doc, 'div', { class: 'pp-opt' });
        const inp = key(h(doc, 'input', { type: 'text', class: 'pp-num', value: o, 'aria-label': `${NAMES.pfOpts} ${i + 1}` }), `part-opt-${i}`);
        inp.value = o;
        inp.addEventListener('input', () => { const a = listOf(curEl()); a[i] = inp.value; if (inp.value !== '') save(a); else ui.show(NAMES.pfBad); }); // 空の選択肢は書かない(知らせる)
        inp.addEventListener('blur', closeGroup);
        const b = (nameKey, glyph, fn, off) => { const x = h(doc, 'button', { type: 'button', class: 'pp-optbtn', title: NAMES[nameKey], 'aria-label': NAMES[nameKey], text: glyph }); x.disabled = off; x.addEventListener('click', fn); return x; };
        row.append(inp,
          b('pfUp', '\u2191', () => { const a = listOf(curEl()); [a[i - 1], a[i]] = [a[i], a[i - 1]]; save(a); }, i === 0),
          b('pfDown', '\u2193', () => { const a = listOf(curEl()); [a[i + 1], a[i]] = [a[i], a[i + 1]]; save(a); }, i === arr.length - 1),
          b('pfDel', '\u00d7', () => { const a = listOf(curEl()); a.splice(i, 1); save(a); }, arr.length <= 1));
        wrap.append(row);
      });
      const add = h(doc, 'button', { type: 'button', class: 'pp-optadd', text: NAMES.pfAdd });
      add.disabled = arr.length >= 30;
      add.addEventListener('click', () => { const a = listOf(curEl()); a.push(`${K.item} ${a.length + 1}`); save(a); });
      wrap.append(add);
    };
    return { node: wrap, refresh: paint };
  });

  const rows = [];
  if (kind === 'form') rows.push(textRow('pfThanks', K.thanks, true));
  if (kind === 'video') {
    const assets = (pred) => (el) => {
      const cur = cOf(el);
      const list = ((siteNow() || {})[K.assets] || []).filter((a) => pred(a) && (!a[K.hidden] || a.id === cur[K.video] || a.id === cur[K.poster]));
      return list.map((a) => [a.id, a[K.orig] || a.id]);
    };
    const isVid = (a) => /^video\//.test(String(a[K.vtype] || ''));
    rows.push(selectRow('pfVideo', K.video, (el) => [['', NAMES.pfNone], ...assets(isVid)(el)], ''));
    rows.push(selectRow('pfPoster', K.poster, (el) => [['', NAMES.pfFirst], ...assets((a) => !isVid(a))(el)], ''));
    rows.push(textRow('lkAlt', K.alt, false));
    rows.push(selectRow('pfFit', K.fit, FIT_NAMES.map((f) => [f, f]), 'cover'));
    for (const [f, nameKey] of FLAGS) rows.push(checkRow(nameKey, f, f === '\u30dc\u30bf\u30f3' || f === '\u305d\u306e\u5834\u3067'));
  }
  if (kind === 'field') {
    const t = cOf(curEl())[K.type];
    rows.push(selectRow('pfType', K.type, FIELD_TYPES.map((x) => [x, x]), K.tInput));
    if (t !== K.tSubmit && t !== K.tMail) rows.push(textRow('pfLabel', K.label, false));
    if (t !== K.tSubmit && t !== K.tMail && t !== K.tSearch) rows.push(checkRow('pfReq', K.req, false));
    if ([K.tInput, K.tText, K.tSelect, K.tSearch, K.tPass].includes(t)) rows.push(textRow('pfPh', K.ph, false));
    if (t === K.tInput) rows.push(selectRow('pfInput', K.itype, [K.iText, K.iMail, K.iTel].map((x) => [x, x]), K.iText));
    if ([K.tSelect, K.tRadio, K.tCheck].includes(t)) rows.push(optsRow());
    if ([K.tSubmit, K.tFile, K.tMail].includes(t)) rows.push(textRow('pfText', K.text, false));
    if (t === K.tMail) rows.push(textRow('pfAddr', K.addr, false));
    if (t === K.tSearch) rows.push(selectRow('pfTarget', K.target, () => [['', NAMES.pfNone], ...namedIn(siteNow()).map((n) => [n, `#${n}`])], ''));
  }
  return rows;
}
