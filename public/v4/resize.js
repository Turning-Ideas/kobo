// public/v4/resize.js : 大きさ(つまみを引いて幅・高さを変える。設計書 第 4 版 2-3・2-5。単位 W9)
// 素の ES module。import しただけでは画面に触れない(computeResize・applyResize・applyAuto は Node の試験でそのまま動く)。
//
// 守る事: ① この中の JS に日本語を直接書かない(サイトの値の名前は K に \uXXXX で持つ。画面の字は words.mjs から)。
//   ② innerHTML は使わない。③ style 属性と style タグを書かない。④ 全部の変更は studio.change を通す(引く間は group で 1 回の戻す)。
//
// ■ 出す物
//   computeResize({part, dx, dy, w, h, left, top, free, keepRatio, onlyWidth, minH}) -> {width, height, left, top, setW, setH, setPos}
//     つまみ part を (dx, dy) 引いた時の新しい幅・高さ・左・上(全部 stage の px の整数)。画面なしで試せる。
//     限り: 幅・高さは 10〜2000(minH で高さの下を上げられる=ボタンは 32)。自由の物は左 0〜2000・上 0〜10000 の中(左や上のつまみで外へは出ない)。
//     keepRatio=true なら、角のつまみで縦横の比を保つ。onlyWidth=true なら高さは触らない(setH=false)。
//   applyResize(draft, id, widthKind, result) -> bool   computeResize の答えを、その幅の差分だけに書く(上の幅と同じ値なら差分を消す)
//   applyAuto(draft, id, widthKind, {w, h}) -> bool      幅か高さ(か両方)を「中身に合わせる」にする
//   ratioKept(handleCount, kind, shift) -> bool          比を保つか(絵と回る印・天気=角の 4 つ。絵は Shift の間だけ外す)
//   mount(studio)                                        部品の口。overlay の onGrab を受けて引く動きを作る

import { LIMITS } from '../shared/model.mjs';
import { NAMES } from './words.mjs';
import { locate, effectiveValue, effectivePlace } from './props-place.js';

const K = {
  width: '\u5e45',                        // 幅
  height: '\u9ad8\u3055',                 // 高さ
  place: '\u7f6e\u304f\u6240',            // 置く所
  left: '\u5de6',                         // 左
  top: '\u4e0a',                          // 上
  auto: '\u4e2d\u8eab\u306b\u5408\u308f\u305b\u308b', // 中身に合わせる
  limSize: '\u5e45\u9ad8\u3055',          // 幅高さ
  limLeft: '\u7f6e\u304f\u5de6',          // 置く左
  limTop: '\u7f6e\u304f\u4e0a',           // 置く上
  view: '\u898b\u305f\u76ee',             // 見た目
};
const WIDTH_KEYS = ['pc', 'tablet', 'phone'];
const UPPER = { pc: null, tablet: 'pc', phone: 'tablet' };
const BUTTON_MIN_H = 32;
const [SIZE_MIN, SIZE_MAX] = LIMITS[K.limSize];
const [LEFT_MIN, LEFT_MAX] = LIMITS[K.limLeft];
const [TOP_MIN, TOP_MAX] = LIMITS[K.limTop];

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// ---------- 計算(画面なし) ----------
export function ratioKept(handleCount, kind, shift) {
  if (handleCount !== 4) return false;
  return !(kind === 'image' && shift);
}

export function computeResize(o) {
  const part = String(o.part || '');
  const east = part.includes('e'), west = part.includes('w');
  const south = part.includes('s'), north = part.includes('n');
  const w0 = Math.max(1, Math.round(o.w)), h0 = Math.max(1, Math.round(o.h));
  const left0 = Number.isFinite(o.left) ? Math.round(o.left) : 0;
  const top0 = Number.isFinite(o.top) ? Math.round(o.top) : 0;
  const minH = Math.max(SIZE_MIN, o.minH || SIZE_MIN);
  const dx = Number.isFinite(o.dx) ? o.dx : 0, dy = Number.isFinite(o.dy) ? o.dy : 0;
  const onlyWidth = !!o.onlyWidth;
  const setW = east || west;
  const setH = !onlyWidth && (north || south);
  const dW = east ? dx : west ? -dx : 0;
  const dH = south ? dy : north ? -dy : 0;
  const maxW = west && o.free ? Math.min(SIZE_MAX, w0 + left0 - LEFT_MIN) : SIZE_MAX;
  const maxH = north && o.free ? Math.min(SIZE_MAX, h0 + top0 - TOP_MIN) : SIZE_MAX;
  let W = w0, H = h0;
  if (o.keepRatio && setW && setH) {
    const byWidth = Math.abs(dW / w0) >= Math.abs(dH / h0);
    let s = byWidth ? (w0 + dW) / w0 : (h0 + dH) / h0;
    const lo = Math.max(SIZE_MIN / w0, minH / h0), hi = Math.min(maxW / w0, maxH / h0);
    s = clamp(s, lo, Math.max(lo, hi));
    if (byWidth) { W = Math.round(w0 * s); H = Math.round(h0 * W / w0); }
    else { H = Math.round(h0 * s); W = Math.round(w0 * H / h0); }
    W = clamp(W, SIZE_MIN, maxW); H = clamp(H, minH, maxH);
  } else {
    if (setW) W = clamp(Math.round(w0 + dW), SIZE_MIN, maxW);
    if (setH) H = clamp(Math.round(h0 + dH), minH, maxH);
  }
  let left = left0, top = top0;
  if (o.free) {
    if (west) left = clamp(left0 + (w0 - W), LEFT_MIN, LEFT_MAX);
    if (north) top = clamp(top0 + (h0 - H), TOP_MIN, TOP_MAX);
  }
  const setPos = !!o.free && (west || north);
  return { width: W, height: H, left, top, setW, setH, setPos };
}

// ---------- 書く(上の幅と同じ値なら、差分を残さない) ----------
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
function setOwn(el, w, name, value) {
  const up = UPPER[w];
  const upper = up ? effectiveValue(el, up, name) : undefined;
  if (value === undefined || same(value, upper)) {
    const b = isObj(el[K.view]) && isObj(el[K.view][w]) ? el[K.view][w] : null;
    if (b) delete b[name];
    tidy(el);
  } else { ensure(el, w)[name] = value; }
}
function setPlace(el, w, left, top) {
  const up = UPPER[w];
  const next = { [K.left]: left, [K.top]: top };
  const upper = up ? effectivePlace(el, up) : null;
  if (upper && same(next, { [K.left]: upper[K.left], [K.top]: upper[K.top] })) setOwn(el, w, K.place, undefined);
  else ensure(el, w)[K.place] = next;
}

export function applyResize(draft, id, widthKind, r) {
  if (!WIDTH_KEYS.includes(widthKind) || !r) return false;
  const hit = locate(draft, id);
  if (!hit || !hit.parent) return false;
  if (r.setW) setOwn(hit.el, widthKind, K.width, r.width);
  if (r.setH) setOwn(hit.el, widthKind, K.height, r.height);
  if (r.setPos) setPlace(hit.el, widthKind, r.left, r.top);
  return true;
}

export function applyAuto(draft, id, widthKind, { w, h } = {}) {
  if (!WIDTH_KEYS.includes(widthKind)) return false;
  const hit = locate(draft, id);
  if (!hit || !hit.parent) return false;
  if (w) setOwn(hit.el, widthKind, K.width, K.auto);
  if (h) setOwn(hit.el, widthKind, K.height, K.auto);
  return true;
}

// 数の札の字(値は右の欄と同じ=site.json に入る数。単位が % なら 80%)
function sizeText(el, widthKind, name) {
  const v = effectiveValue(el, widthKind, name);
  if (typeof v === 'number') return String(v);
  if (typeof v === 'string' && /^\d{2,3}%$/.test(v)) return v;
  return v === undefined || v === K.auto ? NAMES.auto : NAMES.full;
}

// ---------- 画面(ブラウザだけ) ----------
const H_CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' };

export function mount(studio) {
  const ov = studio.overlay;
  if (!ov || typeof ov.onGrab !== 'function') return;
  const win = window;
  const root = document.documentElement;
  let drag = null;

  const finish = () => {
    if (!drag) return;
    const d = drag; drag = null;
    win.removeEventListener('pointermove', d.move, { capture: true });
    win.removeEventListener('pointerup', d.up, { capture: true });
    win.removeEventListener('pointercancel', d.up, { capture: true });
    win.removeEventListener('keydown', d.key, { capture: true });
    root.style.cursor = d.cursor;
    ov.badge(null);
    studio.closeGroup();
    studio.dragging = false;
  };

  ov.onGrab(({ id, part, event }) => {
    if (part === 'body' || drag || !H_CURSOR[part]) return;
    const info = ov.kindOf(id);
    const rect = ov.stageRectOf(id);
    const p0 = ov.toStage(event.clientX, event.clientY);
    const handles = ov.handlesOf(id);
    if (!info || !rect || !p0 || !handles.includes(part)) return;
    const wk = studio.width().kind;
    const hit = locate(studio.site.read(), id);
    if (!hit) return;
    const place = effectivePlace(hit.el, wk);
    const base = {
      part, w: rect.w, h: rect.h, left: place[K.left], top: place[K.top], free: !!info.free,
      onlyWidth: handles.length === 2, minH: info.kind === 'button' ? BUTTON_MIN_H : SIZE_MIN,
    };
    const d = { cursor: root.style.cursor, changed: false, view: hit.el[K.view] === undefined ? undefined : JSON.parse(JSON.stringify(hit.el[K.view])) };
    d.move = (e) => {
      const p = ov.toStage(e.clientX, e.clientY);
      if (!p) return;
      const r = computeResize({ ...base, dx: p.x - p0.x, dy: p.y - p0.y, keepRatio: ratioKept(handles.length, info.kind, e.shiftKey) });
      const res = studio.change((draft) => { applyResize(draft, id, wk, r); }, { group: 'resize' });
      if (res && res.changed) d.changed = true;
      const now = locate(studio.site.read(), id);
      if (now) ov.badge(`${sizeText(now.el, wk, K.width)} \u00d7 ${sizeText(now.el, wk, K.height)}`, id);
    };
    d.up = () => finish();
    d.key = (e) => {
      if (e.key !== 'Escape') return;
      e.preventDefault(); e.stopImmediatePropagation();
      // move-free.js と同じ方式: 同じまとめの中で元の値に書き戻してから閉じる(積みは取り消され、やり直しにも残らない)
      if (d.changed) {
        studio.change((draft) => {
          const h = locate(draft, id);
          if (!h) return;
          if (d.view === undefined) delete h.el[K.view]; else h.el[K.view] = JSON.parse(JSON.stringify(d.view));
        }, { group: 'resize' });
      }
      finish();
    };
    drag = d;
    studio.dragging = true; // 引いている間は、キーの近道を止める(keys.js)
    root.style.cursor = H_CURSOR[part];
    win.addEventListener('pointermove', d.move, { capture: true });
    win.addEventListener('pointerup', d.up, { capture: true });
    win.addEventListener('pointercancel', d.up, { capture: true });
    win.addEventListener('keydown', d.key, { capture: true });
    ov.badge(`${sizeText(hit.el, wk, K.width)} \u00d7 ${sizeText(hit.el, wk, K.height)}`, id);
  });

  // つまみのダブルクリック = 中身に合わせる(overlay の onDouble は体だけなので、つまみの要素で受ける)
  studio.el.screen.addEventListener('dblclick', (e) => {
    const t = e.target;
    const h = t && typeof t.closest === 'function' ? t.closest('[data-ov="handle"]') : null;
    const id = studio.selected();
    if (!h || !id || studio.readOnly) return;
    const part = h.dataset.part || '';
    const only = ov.handlesOf(id).length === 2;
    const axes = { w: part.includes('e') || part.includes('w'), h: !only && (part.includes('n') || part.includes('s')) };
    if (!axes.w && !axes.h) return;
    if (drag) finish();
    studio.change((draft) => { applyAuto(draft, id, studio.width().kind, axes); }, { group: 'resize-auto' });
    studio.closeGroup();
  });
}
