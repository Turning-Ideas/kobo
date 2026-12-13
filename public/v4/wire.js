// public/v4/wire.js : 上の帯の切りかえ [ワイヤー表示]/[仕上げ](設計書 第 4 版 10 章)
// ワイヤーフレームの間は、真ん中の窓と作業スペースの小さな窓を、灰色の箱と線で描く(app.js の studio.setWire → 窓の CSS に WIRE_CSS を足す)。
// サイトの値は変えない(戻すの段に積まない・保存の「変更あり」にしない)。切りかえはサイトごとにブラウザが覚える(app.js)。
// 守る事: この中の JS に日本語を直接書かない(画面の字は words.mjs から)。innerHTML・style 属性は使わない。
import { NAMES, NOTICES } from './words.mjs';

export function mount(studio) {
  if (!studio || !studio.top || typeof studio.setWire !== 'function' || typeof studio.wire !== 'function') return;
  const seg = document.createElement('div');
  seg.className = 'v4-seg v4-seg-move v4-seg-wire';
  seg.setAttribute('role', 'group');
  seg.setAttribute('aria-label', NAMES.viewMode);
  const mk = (key, tipKey, on) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'v4-ib v4-seg-btn';
    b.dataset.wire = key;
    b.title = NOTICES[tipKey];
    b.setAttribute('aria-label', NOTICES[tipKey]);
    const l = document.createElement('span');
    l.className = 'v4-seg-lbl';
    l.textContent = NAMES[key];
    b.append(l);
    b.addEventListener('click', () => {
      if (studio.wire() === on) return;
      studio.setWire(on);
      studio.notify(on ? NOTICES.wireOn : NOTICES.wireOff);
    });
    seg.append(b);
    return b;
  };
  const bWire = mk('wire', 'tipWire', true);
  const bFinish = mk('finish', 'tipFinish', false);
  const paint = () => {
    const on = studio.wire();
    bWire.setAttribute('aria-pressed', String(on));
    bFinish.setAttribute('aria-pressed', String(!on));
    document.documentElement.toggleAttribute('data-wire', on);
  };
  studio.top.add('center', seg);
  studio.on((e) => { if (e && e.type === 'wire') paint(); });
  paint();
}
