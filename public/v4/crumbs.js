// パンくず(第 4 版 11-1 の 4): 白い画面の上の細い帯。「ページ > カード > ボタン」のように、選んでいる物までの道を出す。
// 押すと、その段の物を選ぶ。まとめの中に入っている時は「まとめの中(Esc で外へ)」も出す。作業スペースの物を選んでいる時は、その物の木の道。
// コードに日本語を書かない(字は words.mjs。値の名前は \u の書き方)。
import { NAMES, NOTICES } from './words.mjs';
import { pageRoot } from './tree.js';

const K = {
  kids: '\u5b50',          // 子
  kind: '\u7a2e\u985e',    // 種類
  group: '\u307e\u3068\u3081', // まとめ
  anchor: '\u98db\u3073\u5148', // 飛び先
  el: '\u8981\u7d20',      // 要素
};
const KIND_LBL = { video: NOTICES.lblVideo, form: NOTICES.lblForm, field: NOTICES.lblField };
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

// chainOf(root, id) -> 根から id までの要素の列(見つからなければ [])
export function chainOf(root, id) {
  const out = [];
  const walk = (el) => {
    if (!isObj(el)) return false;
    out.push(el);
    if (el.id === id) return true;
    for (const k of Array.isArray(el[K.kids]) ? el[K.kids] : []) if (walk(k)) return true;
    out.pop();
    return false;
  };
  return id && walk(root) ? out : [];
}
// labelOf(el, isRoot) -> 段の名前。飛び先の名前があれば、それ
export function labelOf(el, isRoot = false) {
  if (isRoot) return NAMES.pages;
  if (typeof el[K.anchor] === 'string' && el[K.anchor]) return el[K.anchor];
  if (el[K.group] === true) return NOTICES.lblGroup;
  return KIND_LBL[el[K.kind]] || NAMES[el[K.kind]] || NAMES.part;
}

export function mount(studio, doc = globalThis.document) {
  const stage = studio.el && studio.el.stage;
  if (!stage || !doc) return () => {};
  if (typeof studio.css === 'function') studio.css('crumbs.css');
  const bar = doc.createElement('nav');
  bar.className = 'v4-crumbs';
  bar.id = 'v4-crumbs';
  bar.setAttribute('aria-label', NOTICES.lblCrumbs);
  stage.parentElement.insertBefore(bar, stage);
  const ov = () => studio.overlay;

  function wsChain() {
    const ws = studio.workspace && typeof studio.workspace.selectedEl === 'function' ? studio.workspace.selectedEl() : null;
    if (!ws) return null;
    const site = studio.site.read();
    const list = Array.isArray(site['\u4f5c\u696d\u30b9\u30da\u30fc\u30b9']) ? site['\u4f5c\u696d\u30b9\u30da\u30fc\u30b9'] : [];
    const item = list.find((it) => isObj(it) && isObj(it[K.el]) && it[K.el].id === ws.item);
    return item ? { item: ws.item, chain: chainOf(item[K.el], ws.el) } : null;
  }
  function crumb(text, current, onClick) {
    const b = doc.createElement('button');
    b.type = 'button';
    b.className = 'v4-crumb';
    b.textContent = text;
    if (current) b.setAttribute('aria-current', 'true');
    b.addEventListener('click', onClick);
    return b;
  }
  function sep() {
    const s = doc.createElement('span');
    s.className = 'v4-crumb-sep';
    s.setAttribute('aria-hidden', 'true');
    s.textContent = '>';
    return s;
  }
  // 中の物を選んだ時は、その物のいちばん近いまとめ(の上)を「入っている所」にする(押した段が、ふつうのクリックの決まりと食い違わないように)
  function scopeFor(chain, idx) {
    for (let i = idx - 1; i >= 1; i--) if (chain[i][K.group] === true) return chain[i].id;
    return null;
  }
  function render() {
    bar.textContent = '';
    const ws = wsChain();
    if (ws) {
      const lead = doc.createElement('span');
      lead.className = 'v4-crumb-lead';
      lead.textContent = NOTICES.lblWs;
      bar.append(lead);
      ws.chain.forEach((el, i) => {
        bar.append(sep());
        bar.append(crumb(labelOf(el, false), i === ws.chain.length - 1, () => studio.workspace.select(ws.item, el.id)));
      });
      bar.hidden = false;
      return;
    }
    const root = pageRoot(studio.site.read(), studio.page());
    const id = studio.selected();
    const chain = root ? (id ? chainOf(root, id) : [root]) : [];
    if (!chain.length) { bar.hidden = true; return; }
    chain.forEach((el, i) => {
      if (i) bar.append(sep());
      bar.append(crumb(labelOf(el, i === 0), i === chain.length - 1, () => {
        const o = ov();
        if (o && typeof o.setScope === 'function') o.setScope(i === 0 ? null : scopeFor(chain, i));
        studio.select(i === 0 ? null : el.id);
      }));
    });
    const o = ov();
    const n = o && typeof o.selection === 'function' ? o.selection().length : 0;
    if (n > 1) {
      const m = doc.createElement('span');
      m.className = 'v4-crumb-note';
      m.textContent = NOTICES.multiCount.replace('{n}', String(n));
      bar.append(m);
    }
    if (o && typeof o.scope === 'function' && o.scope()) {
      const m = doc.createElement('span');
      m.className = 'v4-crumb-note';
      m.textContent = NOTICES.inGroup;
      bar.append(m);
    }
    bar.hidden = false;
  }
  const off = studio.on((e) => { if (e && (e.type === 'site' || e.type === 'select' || e.type === 'page' || e.type === 'wsSelect')) render(); });
  const o = ov();
  const off2 = o && typeof o.onScope === 'function' ? o.onScope(render) : null;
  render();
  return () => { if (typeof off === 'function') off(); if (off2) off2(); bar.remove(); };
}
