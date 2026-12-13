// kits-parts-c.mjs : 部品のテンプレート「3D」(設計書 第 4 版 10 章)。名簿 kits.mjs の KIT_ROWS に足す行。
// 外の部品(three.js など)を使わず、CSS の立体(transform と preserve-3d)だけで描く。JS は要らない。通信もしない。
// 決まり(K4 と同じ):
//  - 値は 中身.値。名簿の物だけ(外の値は既定に戻る)。色は #RRGGBB だけ。
//  - 動く決まり(animation)は `html:not([data-still])` の時だけ。編集の窓(data-still)では止まった 1 枚。!important は使わない。
//  - 動きは合計 5 秒まで(2.5 秒 × 2 回。終わると元の向きに戻る)。infinite は使わない(S2 の決まり)。
//  - 「動きを減らす」設定: 動かさない(止まった形が見える)。
//  - @keyframes は k3d- で始まる名前。読み上げ: role="img" と名前(aria-label="3D 部屋" など)。
//  - 面の位置は、共通の CSS のクラス(k3d-…)で決める。style 属性は使わない(色は CSS 変数)。
import { defineKit } from './kits.mjs';

const STILL = 'html:not([data-still])'; // 編集の窓の印が無い時だけ
const SHAPES = ['部屋', '箱', '台'];
const TURNS = { 斜め: 'rotateX(-22deg) rotateY(-32deg)', 正面: 'rotateX(-8deg) rotateY(0deg)', 上から: 'rotateX(-58deg) rotateY(-24deg)' };

// 直方体(上・前・後ろ・左・右の 5 面)。o = 物のクラス(大きさと場所は共通 css の CSS 変数)
const cuboid = (o) => `<span class="k3d-o ${o}">${['t', 'f', 'b', 'l', 'r'].map((f) => `<span class="k3d-f k3d-q${f}"></span>`).join('')}</span>`;
// 台の横の面(12 枚)
const SIDES = 12;

const body = {
  部屋: () => '<span class="k3d-f k3d-floor"></span><span class="k3d-f k3d-wall"></span><span class="k3d-f k3d-wall2"></span>'
    + cuboid('k3d-o1') + cuboid('k3d-o2') + cuboid('k3d-o3'),
  箱: () => cuboid('k3d-o4'),
  台: () => Array.from({ length: SIDES }, (_, i) => `<span class="k3d-f k3d-cy k3d-cy${i}"></span>`).join('') + '<span class="k3d-f k3d-cytop"></span>' + cuboid('k3d-o5'),
};

// 共通の CSS(使った時だけ 1 回出る)。数は px
function common() {
  const out = [
    '@keyframes k3d-sway{0%{transform:rotateY(0deg)}25%{transform:rotateY(-24deg)}75%{transform:rotateY(24deg)}100%{transform:rotateY(0deg)}}',
    '.k3d-v{display:block;position:relative;width:100%;min-width:240px;height:300px;perspective:900px;overflow:hidden}',
    '.k3d-s,.k3d-w{display:block;position:absolute;left:50%;top:50%;width:0;height:0;transform-style:preserve-3d}',
    '.k3d-o{display:block;position:absolute;left:0;top:0;width:0;height:0;transform-style:preserve-3d}',
    '.k3d-f{position:absolute;display:block;background-color:var(--k3c);outline:1px solid rgba(0,0,0,.18)}',
    // 床・奥の壁・左の壁(部屋)
    '.k3d-floor{left:-170px;top:-130px;width:340px;height:260px;transform:translateY(90px) rotateX(90deg);box-shadow:inset 0 0 0 999px rgba(0,0,0,.22)}',
    '.k3d-wall{left:-170px;top:-90px;width:340px;height:180px;transform:translateZ(-130px);box-shadow:inset 0 0 0 999px rgba(255,255,255,.28)}',
    '.k3d-wall2{left:-130px;top:-90px;width:260px;height:180px;transform:translateX(-170px) rotateY(90deg);box-shadow:inset 0 0 0 999px rgba(255,255,255,.12)}',
    // 直方体の 5 面(--w 幅・--h 高さ・--d 奥行き・--x --y --z 真ん中)
    '.k3d-qt{left:calc(var(--x) - var(--w) / 2);top:calc(var(--y) - var(--h) / 2 - var(--d) / 2);width:var(--w);height:var(--d);transform:translateZ(var(--z)) rotateX(90deg);box-shadow:inset 0 0 0 999px rgba(255,255,255,.2)}',
    '.k3d-qf{left:calc(var(--x) - var(--w) / 2);top:calc(var(--y) - var(--h) / 2);width:var(--w);height:var(--h);transform:translateZ(calc(var(--z) + var(--d) / 2))}',
    '.k3d-qb{left:calc(var(--x) - var(--w) / 2);top:calc(var(--y) - var(--h) / 2);width:var(--w);height:var(--h);transform:translateZ(calc(var(--z) - var(--d) / 2)) rotateY(180deg)}',
    '.k3d-ql{left:calc(var(--x) - var(--d) / 2);top:calc(var(--y) - var(--h) / 2);width:var(--d);height:var(--h);transform:translate3d(calc(var(--w) / -2),0,var(--z)) rotateY(-90deg);box-shadow:inset 0 0 0 999px rgba(0,0,0,.12)}',
    '.k3d-qr{left:calc(var(--x) - var(--d) / 2);top:calc(var(--y) - var(--h) / 2);width:var(--d);height:var(--h);transform:translate3d(calc(var(--w) / 2),0,var(--z)) rotateY(90deg);box-shadow:inset 0 0 0 999px rgba(0,0,0,.24)}',
    // 部屋の中の物: カウンター・机 2 つ / 箱 / 台の上の品
    '.k3d-o1{--w:150px;--h:64px;--d:54px;--x:62px;--y:58px;--z:-78px}',
    '.k3d-o2{--w:70px;--h:44px;--d:70px;--x:-78px;--y:68px;--z:26px}',
    '.k3d-o3{--w:56px;--h:44px;--d:56px;--x:44px;--y:68px;--z:66px}',
    '.k3d-o4{--w:150px;--h:150px;--d:150px;--x:0px;--y:0px;--z:0px}',
    '.k3d-o5{--w:64px;--h:64px;--d:64px;--x:0px;--y:-32px;--z:0px}',
    // 台(円柱を 12 枚で近づける。半径 80・高さ 60)
    '.k3d-cy{left:-21px;top:0;width:42px;height:60px}',
    '.k3d-cytop{left:-80px;top:-80px;width:160px;height:160px;border-radius:50%;transform:rotateX(90deg);box-shadow:inset 0 0 0 999px rgba(255,255,255,.22)}',
  ];
  for (let i = 0; i < SIDES; i++) out.push(`.k3d-cy${i}{transform:rotateY(${i * 30}deg) translateZ(77px);box-shadow:inset 0 0 0 999px rgba(0,0,0,${(0.05 + 0.02 * Math.abs(i - 6)).toFixed(2)})}`);
  return out;
}

const threeD = defineKit({
  id: 'kit3d',
  クラス: 'k-3d',
  区分: '部品',
  型: '3D',
  項目: [
    { 名前: '形', 型: '選ぶ', 選べる物: SHAPES, 既定: '部屋' },
    { 名前: '色', 型: '色', 既定: '#c8a27a' },
    { 名前: '揺れ', 型: '選ぶ', 選べる物: ['ゆれる', '止める'], 既定: 'ゆれる' },
    { 名前: '向き', 型: '選ぶ', 選べる物: Object.keys(TURNS), 既定: '斜め' },
  ],
  css(v, c) {
    const out = [
      `${c}{--k3c:${v.色}}`,
      `${c} .k3d-s{transform:${TURNS[v.向き]}}`,
    ];
    if (v.揺れ === 'ゆれる') out.push(`${STILL} ${c} .k3d-w{animation:k3d-sway 2.5s ease-in-out 2}`); // 合計 5 秒
    return out;
  },
  共通css: common,
  減らす(v, c) { // 動きを減らす設定では動かさない(動かす決まりと同じ強さ)
    return [`${STILL} ${c} .k3d-w{animation:none}`];
  },
  html(v) {
    return `<span class="k3d-v" role="img" aria-label="3D ${v.形}"><span class="k3d-s"><span class="k3d-w">${body[v.形]()}</span></span></span>`;
  },
  js: null,
});

export const KITS_PARTS_C = Object.freeze([threeD]);
