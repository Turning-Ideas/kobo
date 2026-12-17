// public/v4/font-list.js : 字の形の一覧(設計書 第 4 版 書き戻し 2 の 2-3・10-3・10-6 の Z5)
// 右の欄(props-look.js)が使う部品。mount は持たない(parts.mjs には入れない。props-look.js が import する)。
// 守る事: ① JS に日本語を直接書かない(コメントは可)。画面の字は words.mjs から。model の値の名前は、下の K に \uXXXX で持つ。
//   ② innerHTML は使わない・style 属性は書かない(JS からの el.style.x は可)。
//   ③ 外へ通信しない。見本の字は、同じ出どころの字のファイル(口 fontBytes)から、見本の字の入った枚だけを読む(font-samples.mjs の表)。
// 出す物:
//   FONT_CATS                         分類の並び(ゴシック・明朝・丸ゴシック・手書き・見出し・欧文。model の FONT_LIST から作る)
//   fontChoices({ cat, query, same }) 一覧の行(DOM に触れない)。戻り [{ kind:'same'|'font'|'pc', value, name, cat }]
//   faceName(value)                   値 -> 画面に出す名前(工房に入れた字は字の名前・今までの 4 つは値そのまま・知らない値は null)
//   loadSamples(doc, fontBytes)       見本の字を読んで、画面に足す(1 つの画面で 1 回だけ)。戻り Promise<{ bytes, files, failed }>
//   createFontList(opt)               一覧の DOM を作る。戻り { node, refresh() }

import { FONT_LIST, OLD_FONT_NAMES, FONT_VALUES, fontById } from '../shared/model.mjs';
import { FONT_FAMILY } from '../shared/render.mjs';
import { NAMES, NOTICES } from './words.mjs';
import { SAMPLE_EN, SAMPLE_TAIL, SAMPLE_FILES, SAMPLE_MAX_ONE, SAMPLE_MAX_ALL, sampleFamily } from './font-samples.mjs';

// model の字の一覧の、値の名前(Unicode の書き方。コメントが読み方)
const K = {
  name: '\u540d\u524d', // 名前
  cat: '\u5206\u985e', // 分類
  spare: '\u4e88\u5099', // 予備
};
const EN_CAT = '\u6b27\u6587'; // 欧文(見本の字を欧文にする分類)

// 分類の並び: 今までの字の名前のうち分類にもある物(ゴシック・明朝・丸ゴシック)を先に、残りは一覧に出てくる順
const USED_CATS = FONT_LIST.map((f) => f[K.cat]);
export const FONT_CATS = Object.freeze([...new Set([...OLD_FONT_NAMES.filter((n) => USED_CATS.includes(n)), ...USED_CATS])]);

export function faceName(value) {
  if (typeof value !== 'string' || !FONT_VALUES.includes(value)) return null;
  const f = fontById(value);
  return f ? f[K.name] : value;
}

// 一覧の行。cat = 分類('' はすべて)・query = 名前の一部・same = いちばん上に「同じ」の行を出すか。
// 「同じ」の行は、絞っていない時だけ出す(見本と同じ)。並び: 同じ → 工房に入れた字 → 今までの字(PC の字)
export function fontChoices({ cat = '', query = '', same = true } = {}) {
  const q = String(query || '').trim().toLowerCase();
  const c = FONT_CATS.includes(cat) ? cat : '';
  const hit = (...texts) => !q || texts.some((t) => String(t).toLowerCase().includes(q));
  const rows = [];
  if (same && !q && !c) rows.push({ kind: 'same', value: undefined, name: '', cat: '' });
  for (const f of FONT_LIST) {
    if (c && f[K.cat] !== c) continue;
    if (!hit(f[K.name], f.id, f[K.cat])) continue;
    rows.push({ kind: 'font', value: f.id, name: f[K.name], cat: f[K.cat] });
  }
  for (const n of OLD_FONT_NAMES) {
    const own = FONT_CATS.includes(n) ? n : ''; // 等幅は、分類に無い(「すべて」と、名前でさがした時だけ出る)
    if (c && own !== c) continue;
    if (!hit(n, NAMES.fnPc)) continue;
    rows.push({ kind: 'pc', value: n, name: n, cat: own });
  }
  return rows;
}

// 行に付ける font-family(見本の字 → 予備の PC の字)。今までの字は、書き出しと同じ PC の字の組
function familyFor(value) {
  const f = fontById(value);
  if (!f) return FONT_FAMILY.get(value) || '';
  return `"${sampleFamily(f.id)}",${FONT_FAMILY.get(f[K.spare]) || 'sans-serif'}`;
}
const sampleText = (row) => (row.cat === EN_CAT ? SAMPLE_EN : `${NAMES.fnSample}${SAMPLE_TAIL}`);

// ---- 見本の字を読む(1 つの画面で 1 回だけ。失敗した枚は飛ばす=その行は予備の字で出る) ----
const LOADS = new WeakMap();
export function loadSamples(doc, fontBytes) {
  const win = doc && doc.defaultView;
  const none = Promise.resolve({ bytes: 0, files: 0, failed: 0 });
  if (!win || typeof win.FontFace !== 'function' || !doc.fonts || typeof doc.fonts.add !== 'function' || typeof fontBytes !== 'function') return none;
  if (LOADS.has(doc)) return LOADS.get(doc);
  const stat = { bytes: 0, files: 0, failed: 0 };
  const jobs = [];
  for (const f of FONT_LIST) {
    for (const [file, range] of SAMPLE_FILES[f.id] || []) {
      jobs.push((async () => {
        try {
          const r = await fontBytes(`${f.id}/${file}`);
          const b = r && r.ok ? r.body : null;
          if (!(b instanceof Uint8Array) || b.length === 0 || b.length > SAMPLE_MAX_ONE || stat.bytes + b.length > SAMPLE_MAX_ALL) { stat.failed++; return; }
          stat.bytes += b.length;
          const face = new win.FontFace(sampleFamily(f.id), b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), { weight: '400', unicodeRange: range });
          await face.load();
          doc.fonts.add(face);
          stat.files++;
        } catch { stat.failed++; }
      })());
    }
  }
  const p = Promise.all(jobs).then(() => stat);
  LOADS.set(doc, p);
  return p;
}

// ---- 一覧の DOM ----
// opt = {
//   doc, h(doc, tag, attrs, ...kids), key(node, 名前) -> node(右の欄の「的を戻す」ための印),
//   scope   'el'(物の字の形)| 'site'(サイト全体の字の形),
//   id      押す所の id(名前の label の for),
//   state   { open, q, cat }(右の欄を作り直しても持ち越す入れもの。呼ぶ側が持つ),
//   current() -> 今の値(無ければ undefined),
//   pick(value) -> { ok, text }(選んだ。value が undefined なら「同じ」),
//   sameName / sameSub() 「同じ」の行の名前と、その横の小さい字,
//   fontBytes(道)  字のファイルを読む口,
// }
export function createFontList(opt) {
  const { doc, h, key, scope, id, state, current, pick, sameName, sameSub, fontBytes } = opt;
  const style = (node, value) => { if (node && node.style) node.style.fontFamily = familyFor(value); return node; };

  const curName = h(doc, 'span', { class: 'pp-face-cur' });
  const mark = h(doc, 'span', { class: 'pp-face-mark', 'aria-hidden': 'true' });
  const opener = key(h(doc, 'button', { type: 'button', id, class: 'pp-face-open', 'aria-expanded': 'false', data: { role: 'face-open' } }, curName, mark), `face-${scope}-open`);
  const input = key(h(doc, 'input', { type: 'search', class: 'pp-face-q', placeholder: NAMES.fnFind, 'aria-label': NAMES.fnFind, autocomplete: 'off', spellcheck: 'false', maxlength: 40, data: { role: 'face-q' } }), `face-${scope}-q`);
  const cats = h(doc, 'div', { class: 'pp-face-cats', role: 'group', 'aria-label': NAMES.fnCat });
  const catBtns = [['', NAMES.fnAll], ...FONT_CATS.map((c) => [c, c])].map(([v, text], i) => {
    const b = key(h(doc, 'button', { type: 'button', class: 'pp-face-cat', 'aria-pressed': 'false', data: { cat: v }, text }), `face-${scope}-cat-${i}`);
    b.addEventListener('click', () => { state.cat = v; draw(); });
    return b;
  });
  cats.append(...catBtns);
  const list = h(doc, 'div', { class: 'pp-face-list', role: 'group', 'aria-label': NAMES.lkFace, data: { role: 'face-list' } });
  const none = h(doc, 'p', { class: 'pp-face-none', role: 'status', hidden: true, text: NOTICES.fnNone, data: { role: 'face-none' } });
  const body = h(doc, 'div', { class: 'pp-face-body', hidden: true, data: { role: 'face-body' } }, input, cats, list, none);
  const node = h(doc, 'div', { class: 'pp-face', data: { face: scope } }, opener, body);
  body.hidden = true;
  none.hidden = true;
  let rowBtns = [];

  function mark1() {
    const cur = current();
    const name = faceName(cur);
    curName.textContent = name === null ? sameName : name;
    style(curName, name === null ? undefined : cur);
    if (name === null && curName.style) curName.style.fontFamily = '';
    for (const [b, r] of rowBtns) {
      b.setAttribute('aria-pressed', String(r.kind === 'same' ? name === null : r.value === cur));
      if (r.kind === 'same' && b.subNode) b.subNode.textContent = sameSub();
    }
  }

  function draw() {
    if (input.value !== state.q && doc.activeElement !== input) input.value = state.q;
    catBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.cat === state.cat)));
    const rows = fontChoices({ cat: state.cat, query: state.q, same: true });
    list.textContent = '';
    rowBtns = rows.map((r) => {
      const sample = h(doc, 'span', { class: 'pp-face-sample', text: r.kind === 'same' ? sameName : r.kind === 'pc' ? `${r.name}${SAMPLE_TAIL}` : sampleText(r) });
      if (r.kind !== 'same') style(sample, r.value);
      const sub = h(doc, 'span', { class: 'pp-face-name', text: r.kind === 'same' ? sameSub() : r.kind === 'pc' ? NAMES.fnPc : r.name });
      const label = r.kind === 'same' ? sameName : r.kind === 'pc' ? `${r.name} ${NAMES.fnPc}` : r.name;
      const b = key(h(doc, 'button', { type: 'button', class: 'pp-face-row', 'aria-pressed': 'false', 'aria-label': label, title: label, data: { role: 'face-row', kind: r.kind, value: r.kind === 'same' ? '' : r.value } }, sample, sub), `face-${scope}-row-${r.kind === 'same' ? '' : r.value}`);
      b.subNode = sub;
      b.addEventListener('click', () => {
        const res = pick(r.value);
        if (typeof opt.show === 'function') opt.show(res && !res.ok ? res.text : '');
        mark1(); // 一覧は開いたまま(続けて試せる)
      });
      return [b, r];
    });
    list.append(...rowBtns.map(([b]) => b));
    list.hidden = rows.length === 0;
    none.hidden = rows.length !== 0;
    node.dataset.rows = String(rows.length);
    mark1();
  }

  function setOpen(open) {
    state.open = !!open;
    body.hidden = !state.open;
    opener.setAttribute('aria-expanded', String(state.open));
    if (!state.open) return;
    draw();
    if (state.top > 0) list.scrollTop = state.top; // 作り直しても、一覧の場所を戻す
    node.dataset.samples = node.dataset.samples || 'loading';
    loadSamples(doc, fontBytes).then((s) => {
      node.dataset.samples = 'done';
      node.dataset.sampleBytes = String(s.bytes);
      node.dataset.sampleFiles = String(s.files);
      node.dataset.sampleFailed = String(s.failed);
    });
  }

  opener.addEventListener('click', () => setOpen(!state.open));
  input.addEventListener('input', () => { state.q = String(input.value || '').slice(0, 40); draw(); });
  list.addEventListener('scroll', () => { state.top = list.scrollTop || 0; });
  input.addEventListener('keydown', (e) => { if (e && e.key === 'Enter' && typeof e.preventDefault === 'function') e.preventDefault(); });

  input.value = state.q || '';
  mark1();
  if (state.open) setOpen(true);
  return { node, refresh: mark1, setOpen };
}
