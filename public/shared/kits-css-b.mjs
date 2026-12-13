// kits-css-b.mjs : 部品・動きのテンプレート K2(設計書 4-2 の表の 6〜8)。名簿 kits.mjs の KIT_ROWS に足す行。
// 6 文字の動き(流れる色・光沢・ずれ)/ 7 背景の動き(CSS 9 種)/ 8 流れる帯(マーキー。第 4 版 11 章で kits/marquee.js を足した: 長さを測る・止めるボタンを足した時だけ .is-loop でずっと流す)。元の HTML は見ていない。
// 注意: このファイルを先に読み込まない(kits.mjs と、たがいに読み合う作り。kits.mjs から読む)。
//
// 決まり(K1 と同じ):
//  - 3 つとも model の「見た目」(STYLE_NAMES)の名前。PC の見た目の値を読む(ほかの幅へも同じに出る)。値は名簿の物だけ。色は #RRGGBB だけ。字の値は無い。
//  - 動く決まり(animation)は `html:not([data-still])` の時だけ。編集の窓(data-still)では、止まった 1 枚の見た目になる。!important は使わない。
//  - 「動きを減らす」設定: animation を止める。止まった見た目が最初から見える(流れる帯は、写しを消して、手で横へ送れる)。
//  - @keyframes と、動きを変える変数は、その物の名前つき(k2-…-<クラス>)で、その種類の css() の中に出す(共通 css は使わない。使っていない種類の決まりを出さないため)。
//  - 背景の動きの玉・ボケ・波紋は、背景の絵(グラデーション)だけで描く。HTML に玉の要素は増えない(読み上げる物が無い)。
//  - 背景の動きは、使う人の「背景」の色の上に、色 2 を薄く重ねる(色 2 の濃さは、いちばん濃い所でも 0.8 まで。字の読みやすさは、色の組み合わせしだい)。
//  - 流れる帯だけ、描く部品が中身を 2 回並べる(row.包む)。写しは aria-hidden・inert・id 無し。編集の窓(canvas)では並べない。
import { defineKit } from './kits.mjs';

const has = (o, k) => o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
const pcBlock = (el) => (el && typeof el === 'object' && has(el.見た目, 'pc') && el.見た目.pc && typeof el.見た目.pc === 'object' ? el.見た目.pc : null);
const rgba = (hex, a) => `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`;
const STILL = 'html:not([data-still])'; // 編集の窓の印が無い時だけ
const SPEED = ['ゆっくり', 'ふつう', '速い'];
// 止まらない動きを止める(設計書_ネット版 4-5 の 3 =安全点検 S2)。文字の動き・背景の動きは、合計 STOP_SEC 秒以内で止まる(infinite は使わない)。
// 止まった時の見た目は、始めの 1 枚と同じ(1 周で元に戻る形か、往復を偶数回)。
const STOP_SEC = 5;
function limit(sec, alt) { // → { 秒, 回 }。秒 × 回 が STOP_SEC 以下
  const d = Math.min(sec, alt ? STOP_SEC / 2 : STOP_SEC);
  return { 秒: d, 回: alt ? 2 * Math.max(1, Math.floor(STOP_SEC / 2 / d)) : Math.max(1, Math.floor(STOP_SEC / d)) };
}

// ---------- 6 文字の動き ----------
const TEXT_SEC = { ゆっくり: 8, ふつう: 4, 速い: 2 };
const CLIP = '@supports ((-webkit-background-clip:text) or (background-clip:text))';
const textFx = defineKit({
  id: 'kitTextFx',
  クラス: 'k-text-fx',
  区分: '動き',
  型: '文字の動き',
  項目: [
    { 名前: '種類', 型: '選ぶ', 選べる物: ['流れる色', '光沢', 'ずれ'], 既定: '流れる色' },
    { 名前: '色2', 型: '色', 既定: '#e0457b' },
    { 名前: '速さ', 型: '選ぶ', 選べる物: SPEED, 既定: 'ふつう' },
  ],
  当てる(el) {
    const b = pcBlock(el);
    if (!b || el.種類 !== 'text' || !has(b, '文字の動き')) return null;
    return { 種類: b.文字の動き, 色2: b.文字の色2, 速さ: b.文字の速さ };
  },
  css(v, c) {
    const k = `k2-tx-${c.slice(1)}`;
    const t = TEXT_SEC[v.速さ];
    const L = limit(t, false);
    const run = `${STILL} ${c}{animation:${k} ${L.秒}s linear ${L.回}}`;
    // 字の色(currentColor)はそのまま。字の形で切った絵を、字の塗りに使う
    const clip = (img, size) => `${CLIP}{${c}{background-image:${img};background-size:${size};-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}}`;
    switch (v.種類) {
      case '流れる色':
        return [clip(`linear-gradient(90deg,currentColor,${v.色2},currentColor,${v.色2},currentColor)`, '200% 100%'),
          `@keyframes ${k}{from{background-position-x:0}to{background-position-x:200%}}`, `${CLIP}{${run}}`];
      case '光沢':
        return [clip(`linear-gradient(110deg,currentColor 0,currentColor 40%,${v.色2} 50%,currentColor 60%,currentColor 100%)`, '250% 100%'),
          `@keyframes ${k}{0%{background-position-x:100%}60%,100%{background-position-x:0}}`, `${CLIP}{${run.replace('linear', 'ease-in-out')}}`];
      default: { // ずれ
        const a = rgba(v.色2, 0.6);
        return [`${c}{text-shadow:2px 0 ${v.色2},-2px 0 ${a}}`,
          `@keyframes ${k}{0%,100%{text-shadow:2px 0 ${v.色2},-2px 0 ${a}}25%{text-shadow:-3px 1px ${v.色2},3px -1px ${a}}50%{text-shadow:1px -2px ${v.色2},-1px 2px ${a}}75%{text-shadow:-2px -1px ${v.色2},2px 1px ${a}}}`,
          run.replace('linear', 'ease-in-out')];
      }
    }
  },
  減らす(v, c) {
    return [`${STILL} ${c}{animation:none}`];
  },
  html: null,
  js: null,
});

// ---------- 7 背景の動き(箱) ----------
const KINDS = ['ストライプ', '市松', 'メッシュ', '浮かぶ図形', 'ボケ', '雲', '一日の空', '波紋', '溶岩'];
const TILE_SEC = { ゆっくり: 4, ふつう: 2, 速い: 1 }; // 40px 1 枚ぶん動く時間(タイルが 1 枚ずつ重なる種類)
const BG_SEC = { ゆっくり: 24, ふつう: 12, 速い: 6 };
const SIGN = { 右へ: [1, 0], 左へ: [-1, 0], 下へ: [0, 1], 上へ: [0, -1] };
const circle = (a) => `radial-gradient(circle closest-side,${a} 0,${a} 96%,transparent 100%)`; // はっきりした円
const soft = (a, b) => `radial-gradient(circle closest-side,${a} 0,${b} 55%,transparent 100%)`; // ふちがぼやけた円

// 種類ごと: { 絵, 大きさ, 繰り返し, 始め, 終わり, 秒, 動き方('linear' など), 往復(true なら alternate) }
function backdropPlan(v) {
  const [sx, sy] = SIGN[v.向き];
  const rev = v.向き === '左へ' || v.向き === '上へ'; // 向きを持たない種類は、逆回しにするだけ
  const c2 = v.色2;
  const A = (x) => rgba(c2, x);
  const sec = BG_SEC[v.速さ];
  switch (v.種類) {
    case 'ストライプ':
      return { 絵: `linear-gradient(135deg,${A(0.28)} 25%,transparent 25%,transparent 50%,${A(0.28)} 50%,${A(0.28)} 75%,transparent 75%)`, 大きさ: '40px 40px', 繰り返し: 'repeat', 始め: '0 0', 終わり: `${sx * 40}px ${sy * 40}px`, 秒: TILE_SEC[v.速さ], 動き方: 'linear' };
    case '市松':
      return { 絵: `conic-gradient(${A(0.25)} 0 25%,transparent 0 50%,${A(0.25)} 0 75%,transparent 0)`, 大きさ: '40px 40px', 繰り返し: 'repeat', 始め: '0 0', 終わり: `${sx * 40}px ${sy * 40}px`, 秒: TILE_SEC[v.速さ], 動き方: 'linear' };
    case 'メッシュ':
      return { 絵: [`radial-gradient(at 20% 25%,${A(0.45)} 0,transparent 50%)`, `radial-gradient(at 80% 20%,${A(0.3)} 0,transparent 50%)`, `radial-gradient(at 70% 80%,${A(0.4)} 0,transparent 50%)`, `radial-gradient(at 15% 85%,${A(0.25)} 0,transparent 50%)`].join(','), 大きさ: '200% 200%', 繰り返し: 'no-repeat', 始め: '0% 0%', 終わり: '100% 100%', 秒: sec, 動き方: 'ease-in-out', 往復: true, 逆: rev };
    case '浮かぶ図形': { // 円 4 つ。向きの方向へ、ゆっくり浮かぶ
      const horiz = sx !== 0;
      const toward = (sx > 0 || sy > 0) ? 1 : -1;
      const along = toward > 0 ? [['0%', '100%'], ['10%', '85%'], ['0%', '95%'], ['20%', '100%']] : [['100%', '0%'], ['90%', '15%'], ['100%', '5%'], ['80%', '0%']];
      const across = ['15%', '42%', '70%', '90%'];
      const pos = (i) => along.map((a, n) => (horiz ? `${a[i]} ${across[n]}` : `${across[n]} ${a[i]}`)).join(',');
      return { 絵: [circle(A(0.5)), circle(A(0.35)), circle(A(0.45)), circle(A(0.3))].join(','), 大きさ: '60px 60px,36px 36px,84px 84px,48px 48px', 繰り返し: 'no-repeat', 始め: pos(0), 終わり: pos(1), 秒: sec, 動き方: 'ease-in-out', 往復: true };
    }
    case 'ボケ':
      return { 絵: [soft(A(0.5), A(0.22)), soft(A(0.45), A(0.2)), soft(A(0.55), A(0.25)), soft(A(0.4), A(0.18)), soft(A(0.5), A(0.2))].join(','), 大きさ: '140px 140px,200px 200px,110px 110px,170px 170px,90px 90px', 繰り返し: 'no-repeat', 始め: '10% 20%,60% 10%,85% 60%,30% 85%,50% 50%', 終わり: '20% 60%,75% 40%,65% 20%,10% 50%,80% 80%', 秒: sec, 動き方: 'ease-in-out', 往復: true, 逆: rev };
    case '雲': { // 横にゆっくり流れる 3 層(層ごとに、タイルの幅だけ動くので、つなぎ目が出ない)
      const cloud = soft(A(0.45), A(0.25)).replace('circle', 'ellipse');
      const W = [320, 220, 440];
      const s = sx !== 0 || sy !== 0 ? (sx > 0 || sy > 0 ? 1 : -1) : 1;
      return { 絵: [cloud, cloud, cloud].join(','), 大きさ: '320px 90px,220px 60px,440px 120px', 繰り返し: 'repeat-x', 始め: '0 15%,0 50%,0 80%', 終わり: W.map((w, i) => `${s * w}px ${['15%', '50%', '80%'][i]}`).join(','), 秒: sec * 2, 動き方: 'linear' };
    }
    case '一日の空': {
      const S = (hex) => rgba(hex, 0.6);
      return { 絵: `linear-gradient(180deg,${S('#3b4f7a')} 0,${S('#ffb88a')} 25%,${A(0.6)} 50%,${S('#f58f7c')} 75%,${S('#3b4f7a')} 100%)`, 大きさ: '100% 400%', 繰り返し: 'no-repeat', 始め: '0 0%', 終わり: '0 100%', 秒: sec, 動き方: 'ease-in-out', 往復: true, 逆: rev };
    }
    case '波紋': // 真ん中から、輪が広がる(3 つ。広がる速さが違う)。輪の半径を、名前つきの変数(@property)で動かす
      return { 輪: true, A, 秒: sec, 動き方: 'ease-out', 逆: rev };
    default: // 溶岩
      return { 絵: [soft(A(0.75), A(0.6)), soft(A(0.7), A(0.55)), soft(A(0.75), A(0.6)), soft(A(0.65), A(0.5))].join(','), 大きさ: '38% 52%,30% 40%,44% 36%,26% 34%', 繰り返し: 'no-repeat', 始め: '20% 100%,55% 70%,80% 100%,40% 40%', 終わり: '30% 0%,60% 20%,70% 10%,45% 90%', 秒: sec, 動き方: 'ease-in-out', 往復: true, 逆: rev };
  }
}
const backdrop = defineKit({
  id: 'kitBackdrop',
  クラス: 'k-backdrop',
  区分: '動き',
  型: '背景の動き',
  項目: [
    { 名前: '種類', 型: '選ぶ', 選べる物: KINDS, 既定: 'ストライプ' },
    { 名前: '色2', 型: '色', 既定: '#6aa7ff' },
    { 名前: '速さ', 型: '選ぶ', 選べる物: SPEED, 既定: 'ふつう' },
    { 名前: '向き', 型: '選ぶ', 選べる物: ['右へ', '左へ', '上へ', '下へ'], 既定: '右へ' },
  ],
  当てる(el) {
    const b = pcBlock(el);
    if (!b || el.種類 !== 'box' || !has(b, '背景の動き')) return null;
    return { 種類: b.背景の動き, 色2: b.背景の色2, 速さ: b.背景の速さ, 向き: b.背景の向き };
  },
  css(v, c) {
    const p = backdropPlan(v);
    const k = `k2-bg-${c.slice(1)}`;
    const L = limit(p.秒, !!p.往復);
    const base = `${c}{background-image:${p.絵};background-repeat:${p.繰り返し};`;
    if (p.輪) { // 波紋: 輪の半径(--k2r-<クラス>。0%〜170%。100% で箱の角)が広がる。3 つの輪は、広がる速さが違う
      const r = `--k2r-${c.slice(1)}`;
      const ring = (f) => `radial-gradient(circle at 50% 50%,transparent 0,transparent calc(var(${r}) * ${f} - 6%),${p.A(0.5)} calc(var(${r}) * ${f}),transparent calc(var(${r}) * ${f} + 1%))`;
      return [`@property ${r}{syntax:'\\3c percentage\\3e ';inherits:false;initial-value:40%}`, // <percentage>(「<」は、書き出しの札で断るので \3c で書く)。使えない版では、輪が出ないだけ
        `${c}{background-image:${[1, 0.8, 0.6].map(ring).join(',')};background-repeat:no-repeat}`,
        `@keyframes ${k}{from{${r}:0%}to{${r}:170%}}`,
        `${STILL} ${c}{animation:${k} ${L.秒}s ${p.動き方} ${L.回}${p.逆 ? ' reverse' : ''}}`];
    }
    return [`${base}background-size:${p.大きさ};background-position:${p.始め}}`,
      `@keyframes ${k}{from{background-position:${p.始め}}to{background-position:${p.終わり}}}`,
      `${STILL} ${c}{animation:${k} ${L.秒}s ${p.動き方} ${L.回}${p.往復 ? (p.逆 ? ' alternate-reverse' : ' alternate') : p.逆 ? ' reverse' : ''}}`];
  },
  減らす(v, c) {
    return [`${STILL} ${c}{animation:none}`];
  },
  html: null,
  js: null,
});

// ---------- 8 流れる帯 = ループの箱(箱。中身を 2 回並べる。第 4 版 11 章で続きを足した) ----------
// 速さは 1 秒に動く px(0 で止まる)。向きは 左へ・右へ・上へ・下へ。スマホの幅だけ別の向きにできる(すき間は、箱の「すき間」を幅ごとに)。
// 動かす長さ(--mqd)と時間は kits/marquee.js が測って入れる(JS が無い時は、半分の長さを 20 秒)。写しは読み上げない・さわれない
const BAND_PX = { ゆっくり: 30, ふつう: 60, 速い: 120 }; // 古いサイトの「帯の速さ」を px に読みかえる
const MQ_LAPS = 3; // JS が無い時は 3 周で止まる(止める手が無いので。ミスの記録 N8)。JS が止めるボタンを足した時だけ、ずっと流す(.is-loop)
const MQ_PHONE = 767; // スマホの境目(model の 境目.phone の既定と同じ)
const MQ_DIR = { 左へ: ['X', ''], 右へ: ['X', ' reverse'], 上へ: ['Y', ''], 下へ: ['Y', ' reverse'] };
const marquee = defineKit({
  id: 'kitMarquee',
  クラス: 'k-marquee',
  区分: '動き',
  型: '流れる帯',
  項目: [
    { 名前: '速さ', 型: '整数', 範囲: [0, 1000], 既定: 60 },
    { 名前: '向き', 型: '選ぶ', 選べる物: ['左へ', '右へ', '上へ', '下へ'], 既定: '左へ' },
    { 名前: 'スマホの向き', 型: '選ぶ', 選べる物: ['同じ', '左へ', '右へ', '上へ', '下へ'], 既定: '同じ' },
    { 名前: '乗せると止まる', 型: '選ぶ', 選べる物: ['はい', 'いいえ'], 既定: 'はい' },
  ],
  当てる(el) {
    const b = pcBlock(el);
    if (!b || el.種類 !== 'box' || !has(b, '流れる帯')) return null;
    const px = Number.isInteger(b.帯の毎秒) ? b.帯の毎秒 : BAND_PX[b.帯の速さ];
    return { 速さ: px, 向き: b.流れる帯, スマホの向き: b.スマホの帯, 乗せると止まる: b.乗せると止まる };
  },
  // 中身(子の HTML)を 2 回並べる。写しは読み上げない・さわれない・id を付けない
  包む(inner, v) {
    const copy = String(inner).replace(/\sid="[^"]*"/g, '').replace(/\sdata-(?:in|scroll|power)="[^"]*"/g, '');
    return `<div class="k-marquee-run" data-px="${v.速さ}"><div class="k-marquee-track">${inner}</div><div class="k-marquee-track" aria-hidden="true" inert>${copy}</div></div>`;
  },
  css(v, c) {
    const k = `k2-mq-${c.slice(1)}`;
    const R = `${c}>.k-marquee-run`;
    const anim = (dir) => {
      const [ax, rev] = MQ_DIR[dir];
      return ax === 'X'
        ? [`${c}{flex-direction:row;flex-wrap:nowrap;justify-content:flex-start;align-items:center}`, `${R}{display:flex;flex-direction:row;width:max-content;height:auto}`, `${R}>.k-marquee-track{flex-direction:row;min-width:50vw;min-height:0}`, `${STILL} ${R}{animation:${k}x var(--mqt,20s) linear ${MQ_LAPS}${rev}}`]
        : [`${c}{flex-direction:column;flex-wrap:nowrap;justify-content:flex-start;align-items:stretch}`, `${R}{display:flex;flex-direction:column;width:auto;height:max-content}`, `${R}>.k-marquee-track{flex-direction:column;min-width:0}`, `${STILL} ${R}{animation:${k}y var(--mqt,20s) linear ${MQ_LAPS}${rev}}`];
    };
    const out = [
      `${c}{overflow:hidden;position:relative}`, // はみ出しは隠す
      `${STILL} ${R}.is-loop{animation-iteration-count:infinite}`, // 止めるボタンがある時だけ(kits/marquee.js が付ける)
      `${STILL} ${R}.is-off{animation-play-state:paused}`,
      `${c}>.k-mq-pause{position:absolute;right:4px;bottom:4px;z-index:1;min-width:32px;height:28px;padding:0 8px;border:0;border-radius:14px;background:rgba(0,0,0,0.6);color:#ffffff;font-size:13px;line-height:28px;cursor:pointer}`,
      `${c}>.k-mq-pause:focus-visible{outline:2px solid #ffffff;outline-offset:2px}`,
      `${c}>*{flex:none}`,
      `${R}{gap:inherit}`,
      `${R}>.k-marquee-track{display:flex;flex:none;align-items:center;gap:inherit}`,
      `@keyframes ${k}x{to{transform:translateX(calc(-1 * var(--mqd,50%)))}}`,
      `@keyframes ${k}y{to{transform:translateY(calc(-1 * var(--mqd,50%)))}}`,
      ...anim(v.向き),
      `${STILL} ${c}:focus-within>.k-marquee-run{animation-play-state:paused}`, // キーの的がある間は、いつも止まる
    ];
    if (v.乗せると止まる === 'はい') out.push(`${STILL} ${c}:hover>.k-marquee-run,${STILL} ${c}:active>.k-marquee-run{animation-play-state:paused}`);
    if (v.速さ === 0) out.push(`${STILL} ${R}{animation:none}`);
    if (v.スマホの向き !== '同じ' && v.スマホの向き !== v.向き) out.push(`@media (max-width:${MQ_PHONE}px){${anim(v.スマホの向き).join('')}${v.速さ === 0 ? `${STILL} ${R}{animation:none}` : ''}}`);
    return out;
  },
  減らす(v, c) { // 止める・写しを消す・手で横へ送れる
    return [`${STILL} ${c}>.k-marquee-run{animation:none}`, `${c}{overflow-x:auto;scrollbar-width:none}`, `${c}::-webkit-scrollbar{display:none}`, `${c}>.k-marquee-run>.k-marquee-track[aria-hidden]{display:none}`];
  },
  html: null,
  js: 'marquee',
});

export const KITS_B = Object.freeze([textFx, backdrop, marquee]);
