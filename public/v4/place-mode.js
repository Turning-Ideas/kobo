// public/v4/place-mode.js : 「置くモード」(設計書 第 4 版 書き戻し 1 の F3)
// 左の欄のカード(足す・部品)をクリックすると入る。真ん中の白い画面の上に、透明な受け面を 1 枚重ね、次のクリックの所に置く。
// 受け面は、親の層(overlay.js)より上・左の欄(z-index 12)より下。クリックを先に取るので、選ぶ・つかむは止まる。ホイールは止めない(地がスクロールする)。
// 取り消し(何も足さない): Esc・同じカードをもう一度・人が左の欄を閉じる/別の欄に切りかえる・幅の種類が変わる・ページの切りかえ・戻す/やり直す・読むだけ・受け面の上の右クリック。
// 置いている間は「置きたい所をクリック」の知らせを出し続ける(studio.notify の sticky)。置けない所では点線が赤めになり、カーソルが禁止になる。
// 動かし方(自由/並び)が変わった時は、取り消さずに、置く形だけ描き直す。
// 守る事: この中の JS に日本語を直接書かない(コメントは可)。innerHTML・style 属性・style タグを書かない(JS からの el.style.x は可)。
//
// placeMode(studio) -> {start(opts) -> bool, cancel(), active() -> bool}   studio ごとに 1 つ(足す欄と部品の欄が同じ物を使う)
//   opts.card      押したカード(選んだ印 aria-pressed を付ける)
//   opts.paneKey   このカードがある左の欄の名前('add'|'templates')。別の欄に切りかわったら取り消す
//   opts.target(pt, rects, mode, widthKind) -> 先({ok, ...} か {ok:false, reason})   pt=窓の中の点・mode='free'|'flow'
//   opts.check(先) -> {ok, reason?}    置けるか(深さ・個数)。だめなら知らせを出して、置くモードは続ける
//   opts.commit(先)                    置く(1 回だけ。呼ぶ前に受け面と印は外してある)

import { NOTICES } from './words.mjs';

const MEASURE = '\u6e2c\u308a'; // 測り(窓の口)
const MODES = new WeakMap();

export function placeMode(studio) {
  if (!MODES.has(studio)) MODES.set(studio, create(studio));
  return MODES.get(studio);
}

function create(studio) {
  let cur = null; // {opts, surface, shape, offs, kind, last, closing, onKey}
  let cssLoaded = false;

  const mode = () => (typeof studio.moveMode === 'function' && studio.moveMode() === 'free' ? 'free' : 'flow');
  const guideApi = () => { const g = studio.overlay && studio.overlay.guide; return g && typeof g.line === 'function' && typeof g.box === 'function' && typeof g.clear === 'function' ? g : null; };
  const guide = (r) => {
    const g = guideApi();
    if (!g) return;
    try {
      g.clear();
      if (!r || !r.ok) return;
      if (r.box) g.box(r.box, { kind: 'drop' });
      if (!r.free && r.line && r.axis) {
        const l = r.line;
        if (r.axis === 'row') g.line({ x: l.x, y: l.y }, { x: l.x, y: l.y + l.h }, { kind: 'drop' });
        else g.line({ x: l.x, y: l.y }, { x: l.x + l.w, y: l.y }, { kind: 'drop' });
      }
    } catch { /* the line is only a hint; placing still works */ }
  };
  const fail = (reason) => studio.notify(reason === 'tooDeep' ? NOTICES.tooDeep : reason === 'tooMany' ? NOTICES.tooMany : NOTICES.cannotDropHere, { kind: 'error' });

  // 指の位置 → 窓の中の点。窓の下の空いた所も、その点を返す(根の外 → 根の中・終わりに置く)
  function framePoint(e) {
    const frame = studio.el.host.querySelector('iframe');
    if (!frame) return null;
    const fr = frame.getBoundingClientRect();
    const s = fr.width / (frame.offsetWidth || 1);
    return { x: (e.clientX - fr.left) / s, y: (e.clientY - fr.top) / s };
  }
  function compute(e) {
    const canvas = studio.canvas;
    const m = canvas && typeof canvas[MEASURE] === 'function' ? canvas[MEASURE]() : null;
    const pt = m ? framePoint(e) : null;
    if (!pt) return { ok: false, reason: 'outside' };
    return cur.opts.target(pt, m, mode(), studio.width().kind);
  }

  function paint(e) {
    if (!cur || !e) return;
    const res = compute(e);
    guide(res);
    const sr = cur.surface.getBoundingClientRect();
    const shape = cur.shape;
    shape.hidden = mode() !== 'free';
    shape.dataset.ok = String(!!res.ok);
    cur.surface.style.cursor = res.ok ? 'crosshair' : 'not-allowed'; // 置けない所では、禁止のカーソル
    shape.style.left = `${Math.round(e.clientX - sr.left)}px`;
    shape.style.top = `${Math.round(e.clientY - sr.top)}px`;
    if (res.ok) { shape.dataset.parent = res.parentId; delete shape.dataset.reason; } else { delete shape.dataset.parent; shape.dataset.reason = String(res.reason || ''); }
    // 置けない所(深すぎる)の上では、知らせを「ここには置けません」に差しかえる(色だけに頼らない)。置ける所へ戻ると元の知らせ
    const hint = !res.ok && res.reason === 'tooDeep' ? 'deep' : 'hint';
    if (cur.hint !== hint) { cur.hint = hint; studio.notify(hint === 'deep' ? NOTICES.placeTooDeep : NOTICES.placeHint, { kind: 'info', sticky: true }); }
  }

  function end() {
    if (!cur) return null;
    const c = cur;
    cur = null;
    c.surface.remove();
    window.removeEventListener('keydown', c.onKey, true);
    for (const off of c.offs) { try { off(); } catch { /* already off */ } }
    guide(null);
    c.opts.card.removeAttribute('aria-pressed');
    if (typeof studio.notify === 'function') studio.notify(''); // 出し続けていた知らせを消す
    return c;
  }

  function onEvent(e) {
    if (!cur || !e) return;
    if (studio.readOnly) { end(); return; }
    if (e.type === 'pane') {
      if (e.side !== 'left' || cur.closing) return;
      if (e.open === false || e.key !== cur.opts.paneKey) end();
    } else if (e.type === 'width') {
      if (e.value && e.value.kind !== cur.kind) end();
    } else if (e.type === 'page') {
      end();
    } else if (e.type === 'site') {
      if (e.change === 'undo' || e.change === 'redo') end();
    } else if (e.type === 'moveMode') {
      paint(cur.last);
    }
  }

  function start(opts) {
    if (studio.readOnly || !opts || !opts.card) return false;
    if (cur) {
      const same = cur.opts.card === opts.card;
      end();
      if (same) return false; // 同じカードをもう一度 = 取り消し
    }
    const screen = studio.el.screen;
    if (!screen) return false;
    if (!cssLoaded) { studio.css('place-mode.css'); cssLoaded = true; }
    const surface = document.createElement('div');
    surface.className = 'v4-place-surface';
    surface.dataset.place = 'surface';
    // 置く場所と重なりは JS で(CSS の読み込みが済む前でも、最初のクリックを受け面が取る)
    Object.assign(surface.style, { position: 'absolute', left: '0px', top: '0px', right: '0px', bottom: '0px', zIndex: '5', cursor: 'crosshair' });
    const shape = document.createElement('div');
    shape.className = 'v4-place-shape';
    shape.dataset.place = 'shape';
    Object.assign(shape.style, { position: 'absolute', pointerEvents: 'none' });
    shape.hidden = true;
    surface.append(shape);
    const onKey = (e) => {
      if (e.key !== 'Escape' || !cur) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      end();
    };
    cur = { opts, surface, shape, offs: [], kind: studio.width().kind, last: null, closing: false, onKey };
    window.addEventListener('keydown', onKey, true); // ほかの Esc の受け手より先
    cur.offs.push(studio.on(onEvent));
    surface.addEventListener('pointermove', (e) => { if (cur && cur.surface === surface) { cur.last = { clientX: e.clientX, clientY: e.clientY }; paint(cur.last); } });
    surface.addEventListener('pointerleave', () => { if (cur && cur.surface === surface) { shape.hidden = true; guide(null); } });
    surface.addEventListener('contextmenu', (e) => { e.preventDefault(); end(); });
    surface.addEventListener('click', (e) => {
      if (!cur || cur.surface !== surface || e.button !== 0) return;
      e.preventDefault();
      if (studio.readOnly) { end(); return; }
      const res = compute(e);
      if (!res.ok) { fail(res.reason); return; }
      const chk = cur.opts.check ? cur.opts.check(res) : { ok: true };
      if (!chk || !chk.ok) { fail(chk && chk.reason); return; }
      const c = end(); // 1 回目で受け面を外す(素早く 2 回押しても足すのは 1 個)
      c.opts.commit(res);
    });
    screen.append(surface);
    opts.card.setAttribute('aria-pressed', 'true');
    cur.closing = true; // 狭い幅で、置けるように欄を閉じる(人が閉じた時だけ取り消す)
    try { if (studio.left && typeof studio.left.afterPlace === 'function') studio.left.afterPlace(); } finally { if (cur) cur.closing = false; }
    studio.notify(NOTICES.placeHint, { kind: 'info', sticky: true }); // 置くモードの間は出し続ける(end() で消す)
    return true;
  }

  return { start, cancel() { end(); }, active: () => !!cur };
}
