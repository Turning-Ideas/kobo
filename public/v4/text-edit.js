// public/v4/text-edit.js : その場で字を直す(設計書 第 4 版 2-6・2-7 の 4・7-3 の W15。単位 W15)
// 字のある物(文字・ボタン)をダブルクリックすると、窓がその物だけ書きかえ可能になる。Esc・Shift なしの Enter・外を押すで終わり、字が手紙で戻る。
// 窓の中の動き(変換中のキーを見ない・終わったらキーの的を親へ戻す)は canvas-agent.js が持つ。ここは親の側。
//
// 守る事: ① この中の JS に日本語を直接書かない(サイトの値の名前は K に \uXXXX で持つ。画面の字は words.mjs から)。
//   ② 窓から来た字は、字としてだけ扱う(model の確かめ → change)。innerHTML は使わない。style 属性・style タグは書かない。
//
// 出す口: studio.textEditing (bool)  直している間 true。別の担当(keys.js)が見て、近道を止める。
//   直している間は overlay.setEnabled(false) で窓にマウスとキーが届く。枠(overlay の frame 要素)に data-editing="1" を付ける(見た目は CSS 側)。
// 安全に終わる(取り消す): ほかの物を選ぶ・ページや幅を変える・形が変わる(戻す・やり直す・別の担当の変更)・窓が止まる/入れ直される。
//   取り消す時は canvas.編集を取り消す() → renderNow() で、窓を最後に描いた形に戻す(字は入れない)。
// 字を直せる物: 種類が文字・ボタン。問い(qa)は窓の中で子を持つため、窓の側が書きかえ可能にしない(今は対象外)。

import { LIMITS } from '../shared/model.mjs';
import { NOTICES } from './words.mjs';

// サイトの値の名前(Unicode の書き方。コメントが読み方)
const K = {
  pages: '\u30da\u30fc\u30b8',        // ページ
  body: '\u4e2d\u8eab',               // 中身
  kids: '\u5b50',                     // 子
  kind: '\u7a2e\u985e',               // 種類
  text: '\u5b57',                     // 字
  textMax: '\u5b57\u6570',            // 字数
  tText: '\u6587\u5b57',              // 文字(種類)
  tButton: '\u30dc\u30bf\u30f3',      // ボタン(種類。窓の口の kindOf は ASCII だが、サイトの値はこれ)
};
// 制御文字(改行は通す)
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const WATCH_MS = 100;

// 窓から来た字を断るか(画面なしで試せる): 字でない・字数の上限(LIMITS の字数)を超える・制御文字がある。窓の側(canvas-agent.js・canvas.js)も同じ上限で先に切る・捨てる(二重の壁)
export function textProblem(text) {
  return typeof text !== 'string' || text.length > LIMITS[K.textMax] || CONTROL.test(text);
}

function findEl(site, id) {
  const walk = (el) => {
    if (!el || typeof el !== 'object') return null;
    if (el.id === id) return el;
    for (const c of Array.isArray(el[K.kids]) ? el[K.kids] : []) { const r = walk(c); if (r) return r; }
    return null;
  };
  for (const p of (site && Array.isArray(site[K.pages])) ? site[K.pages] : []) { const r = walk(p[K.body]); if (r) return r; }
  return null;
}
const hasText = (el) => !!el && (el[K.kind] === 'text' || el[K.kind] === 'button' || el[K.kind] === K.tText || el[K.kind] === K.tButton)
  && el[K.body] && typeof el[K.body][K.text] === 'string';

export function mount(studio) {
  const canvas = studio.canvas;
  const ov = studio.overlay;
  if (!canvas || !ov || typeof canvas['\u7de8\u96c6\u3092\u59cb\u3081\u308b'] !== 'function') return; // 編集を始める
  const startEdit = (id) => canvas['\u7de8\u96c6\u3092\u59cb\u3081\u308b'](id);       // 編集を始める
  const cancelEdit = () => canvas['\u7de8\u96c6\u3092\u53d6\u308a\u6d88\u3059'](); // 編集を取り消す
  const state = () => canvas['\u72b6\u614b']();                                       // 状態
  const ready = () => { try { return state()['\u6e96\u5099\u3067\u304d\u305f'] === true; } catch { return false; } }; // 準備できた

  studio.textEditing = false;
  let cur = null;        // {id, before}
  let mine = false;      // 自分の change の間(自分の変更では取り消さない)
  let timer = null;
  const drawn = () => { try { return state()['\u63cf\u3044\u305f\u6570']; } catch { return -1; } }; // 描いた数
  const frameEl = () => document.querySelector('[data-ov=frame]');

  function mark(on) {
    const f = frameEl();
    if (f) { if (on) f.dataset.editing = '1'; else delete f.dataset.editing; }
  }
  // 直している間の印を全部戻す
  function release() {
    if (timer !== null) { clearInterval(timer); timer = null; }
    cur = null;
    studio.textEditing = false;
    mark(false);
    // 窓へ渡した的を親へ戻す(窓の中の Ctrl+Z ではなく、工房の戻すが効くように)
    try { const fr = studio.el.host.querySelector('iframe'); if (fr && document.activeElement === fr) fr.blur(); } catch { /* 窓が無い */ }
    ov.setEnabled(true);
  }
  // 字を入れずに安全に終える(窓は最後に描いた形に戻す)
  function abort() {
    if (!cur) return;
    release();
    try { cancelEdit(); } catch { /* 窓が無い */ }
    try { canvas.renderNow(); } catch { /* 窓が止まっている */ }
  }
  // 窓が字の手紙を送らずに終わった・移った時の見張り
  function watch() {
    if (!cur) return;
    // 窓が移った(準備できていない)・描き直された(描いた数が増えた=窓は書きかえ中の物を捨てた)なら、印を戻す
    if (!ready() || drawn() !== cur.drawn) { release(); try { cancelEdit(); } catch { /* 窓が無い */ } }
  }

  function begin(id) {
    if (cur || studio.readOnly || typeof id !== 'string') return;
    const el = findEl(studio.site.read(), id);
    if (!hasText(el)) return;
    if (!ready()) return;
    if (studio.selected() !== id) studio.select(id);
    if (!startEdit(id)) return;
    cur = { id, before: el[K.body][K.text], drawn: drawn() };
    studio.textEditing = true;
    ov.setEnabled(false);
    mark(true);
    // 窓の中で el.focus() するだけでは、別の出どころの窓へキーの的が移らない。親の側(ダブルクリックの直後)で窓の要素へ的を渡す
    try { const fr = studio.el.host.querySelector('iframe'); if (fr) fr.focus(); } catch { /* 窓が無い */ }
    timer = setInterval(watch, WATCH_MS);
  }

  function onText(id, text) {
    if (!cur || cur.id !== id) return;
    const before = cur.before;
    release();
    if (textProblem(text)) {
      studio.notify(NOTICES.lkBadValue, { kind: 'error' });
      try { canvas.renderNow(); } catch { /* 窓が止まっている */ }
      return;
    }
    if (text === before) { try { canvas.renderNow(); } catch { /* 窓が止まっている */ } return; } // 変わっていない: 積まない
    mine = true;
    let r;
    try {
      r = studio.change((draft) => {
        const el = findEl(draft, id);
        if (!hasText(el)) return;
        el[K.body][K.text] = text;
      });
    } finally { mine = false; }
    if (!r || !r.ok) {
      studio.notify(NOTICES.lkBadValue, { kind: 'error' });
      try { canvas.renderNow(); } catch { /* 窓が止まっている */ }
    }
  }

  ov.onDouble(({ id }) => begin(id));
  studio.onText(onText);
  studio.on((e) => {
    if (!cur || !e) return;
    if (e.type === 'select' || e.type === 'page' || e.type === 'width') abort();
    else if (e.type === 'site' && !mine) abort();
  });
}
