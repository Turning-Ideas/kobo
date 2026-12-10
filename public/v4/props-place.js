// public/v4/props-place.js : 右の欄「見た目」の面の頭と、最初の組「位置と大きさ」(設計書 第 4 版 1-2・2-2・2-3。単位 W12)
// 素の ES module。import しただけでは画面に触れない(toFree・toFlow・読み取りの関数は Node の試験でそのまま動く)。
//
// 守る事: ① この中の JS に日本語を直接書かない(コメントは可)。画面の字は words.mjs から。サイトの値の名前(日本語)は、下の K の表に Unicode の書き方(\uXXXX)で持つ。
//   ② innerHTML は使わない(textContent と DOM で組む)。③ style 属性と style タグを書かない。④ 全部の変更は studio.change を通す。数を打っている間は group で 1 回にまとめる。
//
// ■ 出す物
//   mount(studio, doc?)       部品の口(app.js の約束)。右の欄の「見た目」の面を作って studio.right.add('look', el) し、続きを足す入れものを studio.propsHost に出す。
//   studio.propsHost          要素(div.pp-host)。props-look.js(W13)は、ここへ「色・字・余白・角・影」などの組を足す。
//   toFree(draft, id, {kind, left, top, boxSize}) -> {ok, reason?}   「自由」にする計算(draft を直す。画面なしで呼べる)
//   toFlow(draft, id, {kind}) -> {ok, reason?}                         「並ぶ」に戻す計算
//   どちらも ok=false の時は draft に 1 文字も触れない(reason: 'kind'|'missing'|'root'|'range'|'box')。
// ■ 自由にする計算(設計書 2-2 の守り)
//   1. 入っている箱の高さが「中身に合わせる」(か指定なし)なら、いま見えている高さ boxSize(px)を、その幅の差分に入れる。
//   2. PC で自由にしたら、タブレットの差分に「並ぶ」を書く(タブレットがもう自分の「位置」を持つ時は、書きかえない)。
//      1 で箱の高さを入れた時は、箱のタブレットの差分に「中身に合わせる」も書く(箱がもうタブレットの高さを持つ時は、書きかえない)。スマホはタブレットを受け継ぐので、書くのはタブレットだけ。
//   3. タブレットかスマホを選んで自由にする時は、その幅の差分だけが変わる(PC の値は 1 つも変わらない)。1 の箱の高さも、その幅の差分に入る。
//   左・上は 0〜2000・0〜10000 の整数に丸めて収める。PC は「位置」「置く所」を省かず書く。タブレット・スマホは、上の幅と同じになる値は書かない(差分は違う所だけ)。

import { LIMITS, checkStyleBlock } from '../shared/model.mjs';
import { NAMES, NOTICES, NOTICE_FNS, tip } from './words.mjs';
import { icon } from './icons.mjs';

// サイトの値・窓の口の日本語の名前(Unicode の書き方。コメントが読み方)
const K = {
  pages: '\u30da\u30fc\u30b8',            // ページ
  body: '\u4e2d\u8eab',                   // 中身
  kids: '\u5b50',                         // 子
  kind: '\u7a2e\u985e',                   // 種類
  view: '\u898b\u305f\u76ee',             // 見た目
  pos: '\u4f4d\u7f6e',                    // 位置
  place: '\u7f6e\u304f\u6240',            // 置く所
  left: '\u5de6',                         // 左
  top: '\u4e0a',                          // 上
  width: '\u5e45',                        // 幅
  height: '\u9ad8\u3055',                 // 高さ
  auto: '\u4e2d\u8eab\u306b\u5408\u308f\u305b\u308b', // 中身に合わせる
  full: '\u3044\u3063\u3071\u3044',       // いっぱい
  flow: '\u4e26\u3076',                   // 並ぶ
  free: '\u81ea\u7531',                   // 自由
  limLeft: '\u7f6e\u304f\u5de6',          // 置く左
  limTop: '\u7f6e\u304f\u4e0a',           // 置く上
  limSize: '\u5e45\u9ad8\u3055',          // 幅高さ
  limPct: '\u5272\u5408',                 // 割合
  measure: '\u6e2c\u308a',                // 測り
};

const WIDTH_KEYS = Object.freeze(['pc', 'tablet', 'phone']);
const UPPER = Object.freeze({ pc: null, tablet: 'pc', phone: 'tablet' });
const PERCENT = /^(\d{2,3})%$/;
const MAX_DEPTH = 30;

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);

// ====================================================================
// 値の決まり(DOM に触れない)
// ====================================================================

// id の物と、その親(ページの一番外の箱は親が null)を探す
export function locate(site, id) {
  if (!site || !Array.isArray(site[K.pages]) || typeof id !== 'string') return null;
  let found = null;
  const walk = (node, parent, depth) => {
    if (found || !isObj(node) || depth > MAX_DEPTH) return;
    if (node.id === id) { found = { el: node, parent }; return; }
    const kids = node[K.kids];
    if (Array.isArray(kids)) for (const k of kids) walk(k, node, depth + 1);
  };
  for (const p of site[K.pages]) walk(p && p[K.body], null, 0);
  return found;
}

function block(el, w) {
  const v = el && el[K.view];
  return isObj(v) && isObj(v[w]) ? v[w] : null;
}
export function ownValue(el, w, name) {
  const b = block(el, w);
  return b && has(b, name) ? b[name] : undefined;
}
// その幅で見える値(PC から順に重ねる)。どこにも無ければ undefined
export function effectiveValue(el, w, name) {
  let v;
  for (const k of WIDTH_KEYS) {
    const o = ownValue(el, k, name);
    if (o !== undefined) v = o;
    if (k === w) break;
  }
  return v;
}
export function effectivePosition(el, w) {
  const v = effectiveValue(el, w, K.pos);
  return v === K.free ? 'free' : 'flow';
}
// 置く所は、左と上を別々に重ねる(render と同じ)。無ければ 0
export function effectivePlace(el, w) {
  const r = { [K.left]: 0, [K.top]: 0 };
  for (const k of WIDTH_KEYS) {
    const o = ownValue(el, k, K.place);
    if (isObj(o)) for (const n of [K.left, K.top]) if (has(o, n) && isInt(o[n])) r[n] = o[n];
    if (k === w) break;
  }
  return r;
}
// 幅・高さの見え方: {unit:'px'|'percent'|'auto'|'full', n?, unset}
export function readSize(el, w, name) {
  const v = effectiveValue(el, w, name);
  if (typeof v === 'number') return { unit: 'px', n: v, unset: false };
  if (typeof v === 'string') {
    const m = PERCENT.exec(v);
    if (m) return { unit: 'percent', n: Number(m[1]), unset: false };
    if (v === K.full) return { unit: 'full', unset: false };
    if (v === K.auto) return { unit: 'auto', unset: false };
  }
  return { unit: 'auto', unset: true };
}

function ensure(el, w) {
  if (!isObj(el[K.view])) el[K.view] = {};
  if (!isObj(el[K.view][w])) el[K.view][w] = {};
  return el[K.view][w];
}
function tidy(el) {
  const v = el[K.view];
  if (!isObj(v)) return;
  for (const w of WIDTH_KEYS) if (isObj(v[w]) && Object.keys(v[w]).length === 0) delete v[w];
  if (Object.keys(v).length === 0) delete el[K.view];
}
function dropOwn(el, w, name) {
  const b = block(el, w);
  if (b) delete b[name];
  tidy(el);
}
// その幅の値を入れる。上の幅と同じ値になる時は差分を残さず消す(差分は違う所だけ)。value=undefined は消す。
// dflt = どこにも無い時の既定(位置は「並ぶ」・幅と高さは無し)
function setOwn(el, w, name, value, dflt) {
  const up = UPPER[w];
  let upper = up ? effectiveValue(el, up, name) : undefined;
  if (upper === undefined) upper = dflt;
  if (value === undefined || same(value, upper)) dropOwn(el, w, name);
  else { ensure(el, w)[name] = value; tidy(el); }
}
// 置く所は左と上の 2 つ組で持つ(model の決まり)。PC は省かず書く
function setPlace(el, w, pair) {
  const up = UPPER[w];
  const upper = up ? effectivePlace(el, up) : null;
  const next = { [K.left]: pair[K.left], [K.top]: pair[K.top] };
  if (upper && same(next, { [K.left]: upper[K.left], [K.top]: upper[K.top] })) dropOwn(el, w, K.place);
  else { ensure(el, w)[K.place] = next; tidy(el); }
}
// 上の幅と同じになった「位置」の差分を消す(PC を並ぶに戻した後の、タブレット・スマホの「並ぶ」など)
function tidyPos(el) {
  for (const w of ['tablet', 'phone']) {
    const own = ownValue(el, w, K.pos);
    if (own !== undefined) {
      const upper = effectiveValue(el, UPPER[w], K.pos);
      if (same(own, upper === undefined ? K.flow : upper)) dropOwn(el, w, K.pos);
    }
  }
}

function clampInt(v, [min, max]) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return Math.min(max, Math.max(min, Math.round(v)));
}
const fail = (reason) => ({ ok: false, reason });
const isKind = (kind) => typeof kind === 'string' && has(UPPER, kind);

export function toFree(draft, id, { kind, left, top, boxSize } = {}) {
  if (!isKind(kind)) return fail('kind');
  const hit = locate(draft, id);
  if (!hit) return fail('missing');
  if (!hit.parent) return fail('root');
  const L = clampInt(left, LIMITS[K.limLeft]);
  const T = clampInt(top, LIMITS[K.limTop]);
  if (L === null || T === null) return fail('range');
  const { el, parent } = hit;
  const parentH = effectiveValue(parent, kind, K.height);
  const needBox = parentH === undefined || parentH === K.auto;
  let boxPx = null;
  if (needBox) {
    boxPx = clampInt(boxSize, LIMITS[K.limSize]);
    if (boxPx === null) return fail('box');
  }
  // ここから書く(上の確かめを全部通った後)
  setOwn(el, kind, K.pos, K.free, K.flow);
  setPlace(el, kind, { [K.left]: L, [K.top]: T });
  if (kind === 'pc' && ownValue(el, 'tablet', K.pos) === undefined) setOwn(el, 'tablet', K.pos, K.flow, K.flow);
  if (needBox) {
    setOwn(parent, kind, K.height, boxPx, undefined);
    if (kind === 'pc' && ownValue(parent, 'tablet', K.height) === undefined) setOwn(parent, 'tablet', K.height, K.auto, undefined);
  }
  return { ok: true };
}

export function toFlow(draft, id, { kind } = {}) {
  if (!isKind(kind)) return fail('kind');
  const hit = locate(draft, id);
  if (!hit) return fail('missing');
  if (!hit.parent) return fail('root');
  setOwn(hit.el, kind, K.pos, K.flow, K.flow);
  tidyPos(hit.el);
  return { ok: true };
}

// 打った字 -> 整数。全角の数字も受ける。空は {empty:true}
export function parseNumber(text) {
  const t = String(text === undefined || text === null ? '' : text).trim().replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0));
  if (t === '') return { ok: false, empty: true };
  if (!/^\d{1,9}$/.test(t)) return { ok: false };
  return { ok: true, n: Number(t) };
}
// 範囲の確かめ。外なら words.mjs の文を返す(tooBig=引き続き打っても直らない)
export function checkNumber(text, [min, max], percent = false) {
  const p = parseNumber(text);
  if (!p.ok) return { ok: false, text: NOTICES.needNumber, empty: !!p.empty };
  if (p.n < min || p.n > max) {
    const fn = (percent ? NOTICE_FNS.outOfPercent : NOTICE_FNS.outOfRange)[0];
    return { ok: false, text: fn(min, max), tooBig: p.n > max };
  }
  return { ok: true, n: p.n };
}
export function refuseText(reason) {
  return reason === 'root' ? NOTICES.rootNotFree : NOTICES.somethingWrong;
}

// ====================================================================
// 画面
// ====================================================================

const KIND_VIEW = Object.freeze({
  box: ['box', 'box'], text: ['text', 'text'], button: ['button', 'button'], image: ['assets', 'image'], qa: ['part', 'qa'], kit: ['part', 'part'],
});
const UNITS = Object.freeze(['px', 'percent', 'auto', 'full']);
const UNIT_NAME = Object.freeze({ px: 'px', percent: 'percent', auto: 'auto', full: 'full' });

const classOf = (id) => (/^e[0-9]+$/.test(id) ? id : `e-${id}`);

export function mount(studio, doc = globalThis.document) {
  const h = (tag, cls, attrs) => {
    const e = doc.createElement(tag);
    if (cls) e.setAttribute('class', cls);
    if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  };
  const iconBtn = (key, cls, onClick, withName) => {
    const b = h('button', cls, { type: 'button', title: tip(key), 'aria-label': tip(key) });
    b.append(icon(key, doc));
    if (withName) { const s = h('span', 'pp-btn-name'); s.textContent = NAMES[key]; b.append(s); }
    b.addEventListener('click', onClick);
    return b;
  };

  // ---- 面の組み立て ----
  const root = h('div', 'pp-root');
  const head = h('div', 'pp-head');
  const kindIcon = h('span', 'pp-kind');
  const nameEl = h('span', 'pp-name', { 'data-pp': 'name' });
  const closeBtn = iconBtn('close', 'pp-close', () => { studio.closeGroup(); studio.right.close(); });
  closeBtn.setAttribute('data-pp', 'close');
  head.append(kindIcon, nameEl, closeBtn);

  const group = h('section', 'pp-group', { 'aria-label': NAMES.placeSize, 'data-pp': 'group' });
  const title = h('h3', 'pp-title');
  title.textContent = NAMES.placeSize;
  group.append(title);

  const controls = []; // 読むだけの時に止める物

  function row(labelKey, dataKey) {
    const r = h('div', 'pp-row', { 'data-pp': `${dataKey}-row` });
    const l = h('span', 'pp-label');
    l.textContent = NAMES[labelKey];
    r.append(l);
    group.append(r);
    return r;
  }
  function numInput(dataKey) {
    const i = h('input', 'pp-num', { type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-label': NAMES[dataKey === 'left' || dataKey === 'top' ? dataKey : dataKey.split('-')[0]], 'data-pp': dataKey });
    controls.push(i);
    return i;
  }
  function resetBtn(dataKey, onClick) {
    const b = iconBtn('resetWidth', 'pp-reset', onClick);
    b.setAttribute('data-pp', dataKey);
    b.hidden = true;
    controls.push(b);
    return b;
  }

  // 位置(並ぶ/自由)
  const posRow = row('position', 'pos');
  const seg = h('div', 'pp-seg', { role: 'group', 'aria-label': NAMES.position });
  const flowBtn = iconBtn('flow', 'pp-seg-btn', () => setPosition('flow'), true);
  const freeBtn = iconBtn('free', 'pp-seg-btn', () => setPosition('free'), true);
  flowBtn.setAttribute('data-pp', 'pos-flow');
  freeBtn.setAttribute('data-pp', 'pos-free');
  controls.push(flowBtn, freeBtn);
  seg.append(flowBtn, freeBtn);
  const posReset = resetBtn('pos-reset', () => resetPosition());
  posRow.append(seg, posReset);

  // 左・上
  const leftRow = row('left', 'left');
  const leftIn = numInput('left');
  leftRow.append(leftIn);
  const topRow = row('top', 'top');
  const topIn = numInput('top');
  topRow.append(topIn);

  // 幅・高さ(数と単位)
  function sizeRow(nameKey, propName, dataKey) {
    const r = row(nameKey, dataKey);
    const num = numInput(`${dataKey}-num`);
    num.setAttribute('aria-label', NAMES[nameKey]);
    const unit = h('select', 'pp-unit', { 'aria-label': `${NAMES[nameKey]} ${NAMES.px}`, 'data-pp': `${dataKey}-unit` });
    for (const u of UNITS) {
      const o = h('option', '', { value: u });
      o.textContent = NAMES[UNIT_NAME[u]];
      unit.append(o);
    }
    controls.push(unit);
    const reset = resetBtn(`${dataKey}-reset`, () => resetSize(propName));
    r.append(num, unit, reset);
    return { row: r, num, unit, reset, propName, dataKey };
  }
  const widthRow = sizeRow('width', K.width, 'width');
  const heightRow = sizeRow('height', K.height, 'height');

  const host = h('div', 'pp-host', { 'data-pp': 'host' });
  root.append(head, group, host);

  // ---- いまの状態を読む ----
  let typing = null;     // 打っている欄(その欄の値は、描きなおしで上書きしない)
  let userClosed = false; // 手で閉じた(この欄の閉じる印・欄の頭の閉じる印。次に選んでも開かない)
  let selfClosing = false; // 選びで開いたのを、ここで閉じなおしている間
  let inSelect = false;

  function cur() {
    const id = studio.selected();
    const site = id ? studio.site.read() : null;
    const hit = site ? locate(site, id) : null;
    return hit ? { id, el: hit.el, parent: hit.parent, w: studio.width().kind } : null;
  }

  function measure(id, parentId) {
    const c = studio.canvas;
    const fn = c && c[K.measure];
    const r = typeof fn === 'function' ? fn.call(c) : null;
    if (!r || !Array.isArray(r.items)) return null;
    const find = (x) => r.items.find((it) => it[0] === classOf(x));
    const me = find(id);
    const par = parentId ? find(parentId) : null;
    if (!me) return null;
    const out = { w: me[3], h: me[4], left: 0, top: 0, boxH: null };
    if (par) { out.left = me[1] - par[1]; out.top = me[2] - par[2]; out.boxH = par[4]; }
    return out;
  }

  function setText(input, text) { if (input !== typing) input.value = text; }

  function paint() {
    const c = cur();
    group.hidden = !c;
    for (const x of controls) x.disabled = !!studio.readOnly;
    kindIcon.textContent = '';
    if (!c) {
      kindIcon.append(icon('look', doc));
      nameEl.textContent = NAMES.look;
      return;
    }
    const [iconKey, nameKey] = KIND_VIEW[c.el[K.kind]] || KIND_VIEW.box;
    kindIcon.append(icon(iconKey, doc));
    nameEl.textContent = NAMES[nameKey];
    const isRoot = !c.parent;
    const pos = effectivePosition(c.el, c.w);
    posRow.hidden = isRoot;
    flowBtn.setAttribute('aria-pressed', String(pos === 'flow'));
    freeBtn.setAttribute('aria-pressed', String(pos === 'free'));
    posReset.hidden = c.w === 'pc' || (ownValue(c.el, c.w, K.pos) === undefined && ownValue(c.el, c.w, K.place) === undefined);
    leftRow.hidden = topRow.hidden = isRoot || pos !== 'free';
    const pl = effectivePlace(c.el, c.w);
    setText(leftIn, String(pl[K.left]));
    setText(topIn, String(pl[K.top]));
    leftIn.setAttribute('aria-invalid', 'false');
    topIn.setAttribute('aria-invalid', 'false');
    for (const s of [widthRow, heightRow]) {
      const v = readSize(c.el, c.w, s.propName);
      s.unit.value = v.unit;
      s.num.hidden = v.unit === 'auto' || v.unit === 'full';
      setText(s.num, v.n === undefined ? '' : String(v.n));
      s.num.setAttribute('aria-invalid', 'false');
      s.reset.hidden = c.w === 'pc' || ownValue(c.el, c.w, s.propName) === undefined;
    }
  }

  // ---- 変える ----
  function refuse(text, input) {
    if (input) input.setAttribute('aria-invalid', 'true');
    studio.notify(text, { kind: 'error' });
  }

  function setPosition(mode) {
    const c = cur();
    if (!c || !c.parent) return;
    if (effectivePosition(c.el, c.w) === mode) return;
    studio.closeGroup();
    let failure = null;
    if (mode === 'free') {
      const m = measure(c.id, c.parent.id) || { left: 0, top: 0, boxH: null };
      studio.change((d) => { const r = toFree(d, c.id, { kind: c.w, left: m.left, top: m.top, boxSize: m.boxH }); if (!r.ok) failure = r; });
    } else {
      studio.change((d) => { const r = toFlow(d, c.id, { kind: c.w }); if (!r.ok) failure = r; });
    }
    if (failure) refuse(refuseText(failure.reason));
    paint();
  }

  function resetPosition() {
    const c = cur();
    if (!c || c.w === 'pc') return;
    studio.closeGroup();
    studio.change((d) => {
      const hit = locate(d, c.id);
      if (!hit) return;
      dropOwn(hit.el, c.w, K.pos);
      dropOwn(hit.el, c.w, K.place);
    });
    paint();
  }

  function resetSize(propName) {
    const c = cur();
    if (!c || c.w === 'pc') return;
    studio.closeGroup();
    studio.change((d) => { const hit = locate(d, c.id); if (hit) dropOwn(hit.el, c.w, propName); });
    paint();
  }

  // 数の欄: final=false は打っている間(範囲の中なら 1 回にまとめて入れる・大きすぎる時だけすぐ断る)、true は打ち終わり(断って、元の数に戻す)
  function applyPlaceNumber(input, key, dataKey, final) {
    const c = cur();
    if (!c || !c.parent) return;
    const range = LIMITS[key === K.left ? K.limLeft : K.limTop];
    const r = checkNumber(input.value, range);
    if (!r.ok) {
      if (final || r.tooBig) refuse(r.text, input); else input.setAttribute('aria-invalid', 'true');
      return;
    }
    input.setAttribute('aria-invalid', 'false');
    studio.change((d) => {
      const hit = locate(d, c.id);
      if (!hit) return;
      const pair = { ...effectivePlace(hit.el, c.w), [key]: r.n };
      setPlace(hit.el, c.w, pair);
    }, { group: `pp-${dataKey}-${c.id}-${c.w}` });
  }

  function applySizeNumber(s, final) {
    const c = cur();
    if (!c) return;
    const v = readSize(c.el, c.w, s.propName);
    if (v.unit !== 'px' && v.unit !== 'percent') return;
    const percent = v.unit === 'percent';
    const range = LIMITS[percent ? K.limPct : K.limSize];
    const r = checkNumber(s.num.value, range, percent);
    if (!r.ok) {
      if (final || r.tooBig) refuse(r.text, s.num); else s.num.setAttribute('aria-invalid', 'true');
      return;
    }
    const value = percent ? `${r.n}%` : r.n;
    if (!checkStyleBlock({ [s.propName]: value }, c.el[K.kind]).ok) { refuse(NOTICES.somethingWrong, s.num); return; }
    s.num.setAttribute('aria-invalid', 'false');
    studio.change((d) => {
      const hit = locate(d, c.id);
      if (hit) setOwn(hit.el, c.w, s.propName, value, undefined);
    }, { group: `pp-${s.dataKey}-${c.id}-${c.w}` });
  }

  function applyUnit(s, unit) {
    const c = cur();
    if (!c) return;
    let value;
    if (unit === 'auto') value = K.auto;
    else if (unit === 'full') value = K.full;
    else if (unit === 'percent') value = '100%';
    else {
      const m = measure(c.id, c.parent ? c.parent.id : null);
      const size = m ? (s.propName === K.width ? m.w : m.h) : (s.propName === K.width ? 320 : 200);
      value = clampInt(size, LIMITS[K.limSize]);
    }
    studio.closeGroup();
    studio.change((d) => {
      const hit = locate(d, c.id);
      if (hit) setOwn(hit.el, c.w, s.propName, value, undefined);
    });
    paint();
  }

  // 数の欄のつなぎ(打っている間は 1 回にまとめる。欄を出る・Enter で閉じる)
  function wire(input, apply) {
    input.addEventListener('input', () => { typing = input; apply(false); });
    const done = () => {
      apply(true);
      studio.closeGroup();
      typing = null;
      paint();
    };
    input.addEventListener('change', done);
    input.addEventListener('keydown', (e) => { if (e && e.key === 'Enter') done(); });
    input.addEventListener('blur', () => { studio.closeGroup(); typing = null; paint(); });
  }
  wire(leftIn, (final) => applyPlaceNumber(leftIn, K.left, 'left', final));
  wire(topIn, (final) => applyPlaceNumber(topIn, K.top, 'top', final));
  for (const s of [widthRow, heightRow]) {
    wire(s.num, (final) => applySizeNumber(s, final));
    s.unit.addEventListener('change', () => applyUnit(s, s.unit.value));
  }

  // ---- 右の欄とのつなぎ ----
  // 閉じたら(どの閉じる印でも)、次に物を選んでも開かない。開き直す(選びと関係なく開く)と、また選びで開く。
  // 骨組み(app.js)は選ぶと開く。選びの知らせの直後に開く知らせが来たら、ここで閉じなおす。
  studio.on((e) => {
    if (!e) return;
    if (e.type === 'select') {
      inSelect = true;
      queueMicrotask(() => { inSelect = false; });
      paint();
    } else if (e.type === 'pane' && e.side === 'right') {
      if (e.open) {
        if (inSelect && userClosed) { selfClosing = true; try { studio.right.close(); } finally { selfClosing = false; } } else userClosed = false;
      } else if (!selfClosing) userClosed = true;
    } else if (e.type === 'site' || e.type === 'width') {
      paint();
    }
  });

  studio.right.add('look', root);
  studio.propsHost = host;
  paint();
  return { root, host, paint };
}
