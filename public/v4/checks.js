// public/v4/checks.js : 気をつける事(設計書 第 4 版 1-5・7-2 の W16)
// 部品の約束(app.js の頭): export function mount(studio)。書き出すボタンの肩に、丸い数だけ(0 件なら出さない)。押すと小さな一覧。
// 見る所は shared/checks.mjs の「気をつける事(site)」と同じ(数も文も同じ)。知らせるだけ: サイトを直さない・保存も書き出しも止めない。
//   行を押すと、そのページへ移って、その物を選ぶ(studio.selectPage → studio.select)。
// 守る事: ① JS に日本語を直接書かない(コメントは可)。shared/checks.mjs の日本語の名前は、K の表に Unicode の書き方で持つ。
//   ② innerHTML は使わない(DOM で組む)。③ style 属性と style タグを書かない。

import * as C from '../shared/checks.mjs';
import { NAMES, NOTICE_FNS } from './words.mjs';
import { icon } from './icons.mjs';

const K = {
  pages: '\u30da\u30fc\u30b8',                 // ページ
  name: '\u540d\u524d',                        // 名前
  body: '\u4e2d\u8eab',                        // 中身
  kids: '\u5b50',                              // 子
  place: '\u5834\u6240',                       // 場所
  kind: '\u7a2e\u985e',                        // 種類
  text: '\u6587',                              // 文
  check: '\u6c17\u3092\u3064\u3051\u308b\u4e8b', // 気をつける事
  sum: '\u307e\u3068\u3081\u308b',             // まとめる
  kindNames: '\u7a2e\u985e\u540d',             // 種類名
};
// 場所の言い方: ページ「名前」/e5 と ページ「名前」(shared/checks.mjs の形)
// 種類の短い名前(words.mjs の NAMES のキー。shared/checks.mjs の 種類名 と同じ順)
const SHORT_KEYS = ['warnAlt', 'warnLink', 'warnH1', 'warnComma', 'warnColor', 'warnShape'];
const PLACE_EL = /^\u30da\u30fc\u30b8\u300c([\s\S]*)\u300d\/([^/]+)$/;
const PLACE_PAGE = /^\u30da\u30fc\u30b8\u300c([\s\S]*)\u300d$/;
const NAME_HEAD = 20; // shared/checks.mjs が場所に入れるページの名前の長さ(これを超えると「…」)
const MAX_ROWS = 60;
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const head = (s, n) => { const a = Array.from(String(s)); return a.slice(0, n).join('') + (a.length > n ? '\u2026' : ''); };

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

// 画面なしの決まり: 一覧([{場所, 種類, 文}])の各行に、行き先(ページ id・物の id)をつける。Node の試験でも動く。
export function resolveItems(site, list) {
  const pages = isObj(site) && Array.isArray(site[K.pages]) ? site[K.pages].filter(isObj) : [];
  const owner = new Map(); // 物の id -> ページ id
  for (const pg of pages) {
    const stack = [pg[K.body]];
    let n = 0;
    while (stack.length && n < 20000) {
      const node = stack.pop();
      if (!isObj(node)) continue;
      n++;
      if (typeof node.id === 'string' && !owner.has(node.id)) owner.set(node.id, pg.id);
      if (Array.isArray(node[K.kids])) for (const k of node[K.kids]) stack.push(k);
    }
  }
  const used = new Map(); // ページの名前 -> 何枚目まで使ったか(同じ名前のページが続いても、順に当てる)
  return list.map((item) => {
    const place = String(item[K.place]);
    const m = PLACE_EL.exec(place);
    if (m && owner.has(m[2])) return { ...item, pageId: owner.get(m[2]), elId: m[2] };
    const p = PLACE_PAGE.exec(place);
    if (p) {
      const same = pages.filter((x) => typeof x[K.name] === 'string' && head(x[K.name], NAME_HEAD) === p[1]);
      const k = used.get(p[1]) || 0;
      used.set(p[1], k + 1);
      const pg = same[k] || same[0];
      if (pg) return { ...item, pageId: pg.id, elId: null };
    }
    return { ...item, pageId: null, elId: null };
  });
}

// 画面なしの計算(Node の試験でも動く): 気をつける事 -> 行き先つきの一覧。壊れたサイトでも投げない(空の一覧)
export function computeItems(site) {
  let found = [];
  try { found = site ? C[K.check](site) : []; } catch { found = []; }
  return resolveItems(site, Array.isArray(found) ? found : []);
}
// 種類ごとの件数のまとめ(壊れた一覧でも投げない)
export function summarizeItems(items) {
  try { return C[K.sum](items); } catch { return []; }
}
// 続けて何度呼ばれても、同じ tick の終わりに 1 回だけ run する(変わるたびの計算を 1 回にまとめる)
export function coalesce(run) {
  let queued = false;
  return () => { if (queued) return; queued = true; queueMicrotask(() => { queued = false; run(); }); };
}
// 一覧の行を押した時: そのページへ移って、その物を選ぶだけ(サイトは直さない)
export function goToItem(studio, item) {
  if (item.pageId && studio.page() !== item.pageId) studio.selectPage(item.pageId);
  if (item.elId) studio.select(item.elId);
}

export function mount(studio) {
  cssOnce(studio, 'pages.css');
  const exp = studio.el.exportButton;
  if (!exp || !exp.parentNode) return;
  const zone = exp.parentNode;
  const kinds = Object.values(C[K.kindNames]);

  const badge = el('button', 'v4-warn-badge', { type: 'button', 'aria-haspopup': 'true', 'aria-expanded': 'false', 'aria-controls': 'v4-warn-pop', 'data-v4': 'warn-badge' });
  badge.hidden = true;
  const pop = el('section', 'v4-warn-pop', { id: 'v4-warn-pop', 'aria-label': NAMES.warn, 'data-v4': 'warn-pop' });
  pop.hidden = true;
  const popHead = el('div', 'v4-warn-head');
  const popTitle = el('span', 'v4-warn-title');
  popTitle.textContent = NAMES.warn;
  const close = el('button', 'v4-ib', { type: 'button', title: NAMES.close, 'aria-label': NAMES.close });
  close.append(icon('close'));
  popHead.append(popTitle, close);
  const groups = el('div', 'v4-warn-groups');
  pop.append(popHead, groups);
  exp.insertAdjacentElement('afterend', badge);
  badge.insertAdjacentElement('afterend', pop);

  let items = [];

  function setOpen(open) {
    const want = open && items.length > 0;
    pop.hidden = !want;
    badge.setAttribute('aria-expanded', String(want));
  }

  function go(item) {
    goToItem(studio, item);
    setOpen(false);
  }

  function paint() {
    const site = studio.site.read();
    items = computeItems(site);
    const n = items.length;
    badge.hidden = n === 0;
    badge.textContent = n > 99 ? '99+' : String(n);
    const label = n > 0 ? NOTICE_FNS.warnCount[0](n) : '';
    badge.title = label;
    badge.setAttribute('aria-label', label);
    groups.textContent = '';
    const pageNames = new Map(((site && site[K.pages]) || []).filter(isObj).map((pg) => [pg.id, String(pg[K.name])]));
    let shown = 0;
    for (const g of summarizeItems(items)) {
      const sec = el('div', 'v4-warn-group');
      const h = el('div', 'v4-warn-group-title');
      const gi = Math.max(0, kinds.indexOf(g[K.kind]));
      h.textContent = `${NAMES[SHORT_KEYS[gi]]} ${g['\u4ef6\u6570']}`;
      const ul = el('ul', 'v4-warn-list');
      for (const item of items) {
        if (item[K.kind] !== g[K.kind] || shown >= MAX_ROWS) continue;
        shown++;
        const li = el('li');
        const b = el('button', 'v4-warn-row', { type: 'button', 'data-kind': String(Math.max(0, kinds.indexOf(item[K.kind]))) });
        if (item.pageId) b.dataset.pageId = item.pageId;
        if (item.elId) b.dataset.elId = item.elId;
        const dot = el('span', 'v4-warn-dot', { 'aria-hidden': 'true' });
        const t = el('span', 'v4-warn-text');
        // 1 行は「ページの名前 + 種類の短い名前」。全文は title に(説明の文は画面に出さない)
        const kindShort = NAMES[SHORT_KEYS[Math.max(0, kinds.indexOf(item[K.kind]))]];
        const pn = item.pageId ? head(pageNames.get(item.pageId) || '', 14) : '';
        t.textContent = pn ? `${pn}  ${kindShort}` : kindShort;
        b.title = item[K.text];
        b.append(dot, t);
        b.addEventListener('click', () => go(item));
        li.append(b);
        ul.append(li);
      }
      sec.append(h, ul);
      groups.append(sec);
    }
    if (n === 0) setOpen(false);
  }
  const schedule = coalesce(() => paint());

  badge.addEventListener('click', () => setOpen(pop.hidden));
  close.addEventListener('click', () => { setOpen(false); badge.focus(); });
  document.addEventListener('click', (e) => { if (!pop.hidden && !pop.contains(e.target) && !badge.contains(e.target)) setOpen(false); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !pop.hidden) { setOpen(false); badge.focus(); } });
  studio.on((e) => { if (e.type === 'site' || e.type === 'page') schedule(); });
  paint();
}
