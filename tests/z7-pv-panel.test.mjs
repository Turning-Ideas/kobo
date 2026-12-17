// 単位 Z7: プレビューの画面(public/v4/pv-panel.js)の、画面なしで見られる所(設計書 第 4 版 書き戻し 2 の 2-4・7 章)
// 実行: node --test tests/z7-pv-panel.test.mjs
// 本物の Chrome で見る所(切りかえ・枠の幅・更新・スクロール・Esc・ネット版)は tests/z7-pv-panel-browser.mjs。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { fitDevice, createRefresher, createFailOnce, clock, DEVICES, MODES, REFRESH_MS } from '../public/v4/pv-panel.js';
import { NAMES, NOTICES, NOTICE_FNS } from '../public/v4/words.mjs';
import { ICON_IDS } from '../public/v4/icons.mjs';
import { PARTS } from '../public/v4/parts.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

// 手で進める時計(作り物)
function fakeClock() {
  let now = 0;
  let seq = 0;
  const timers = new Map();
  return {
    setTimer: (fn, ms) => { const id = ++seq; timers.set(id, { at: now + ms, fn }); return id; },
    clearTimer: (id) => { timers.delete(id); },
    advance(ms) {
      now += ms;
      for (const [id, t] of [...timers].sort((a, b) => a[1].at - b[1].at)) if (t.at <= now) { timers.delete(id); t.fn(); }
    },
    size: () => timers.size,
  };
}
const tick = () => new Promise((r) => setImmediate(r));

test('Z7-1 機械の枠: 幅は 1280・768・390。スマホは高さ 844・タブレットは 1024・PC は出せる場所いっぱい', () => {
  assert.deepEqual([DEVICES.pc.w, DEVICES.tablet.w, DEVICES.phone.w], [1280, 768, 390]);
  assert.deepEqual([DEVICES.tablet.h, DEVICES.phone.h], [1024, 844]);
  assert.deepEqual([...MODES], ['side', 'full', 'off']);
  assert.equal(REFRESH_MS, 300);
  // 入る時は等倍
  assert.deepEqual(fitDevice('phone', 600, 900), { w: 390, h: 844, scale: 1, boxW: 390, boxH: 844, percent: 100 });
  assert.deepEqual(fitDevice('tablet', 800, 1100), { w: 768, h: 1024, scale: 1, boxW: 768, boxH: 1024, percent: 100 });
  assert.deepEqual(fitDevice('pc', 1400, 700), { w: 1280, h: 700, scale: 1, boxW: 1280, boxH: 700, percent: 100 });
});

test('Z7-2 機械の枠: 入らない時だけ縮める(幅でも高さでも)。縮めても、枠の中の幅は機械の幅のまま', () => {
  const a = fitDevice('phone', 600, 422); // 高さが入らない
  assert.equal(a.scale, 0.5);
  assert.deepEqual([a.w, a.h, a.boxW, a.boxH, a.percent], [390, 844, 195, 422, 50]);
  const b = fitDevice('tablet', 384, 2000); // 幅が入らない
  assert.equal(b.scale, 0.5);
  assert.deepEqual([b.w, b.h, b.boxW, b.boxH], [768, 1024, 384, 512]);
  const c = fitDevice('pc', 640, 400); // PC: 幅で縮めて、高さは出せる場所いっぱい(枠の中の高さは、その分だけ大きい)
  assert.equal(c.scale, 0.5);
  assert.deepEqual([c.w, c.h, c.boxW, c.boxH, c.percent], [1280, 800, 640, 400, 50]);
  // 箱は、出せる場所からはみ出さない
  for (const kind of ['pc', 'tablet', 'phone']) for (const [w, h] of [[300, 300], [584, 663], [1468, 911], [2000, 1200], [100, 100]]) {
    const f = fitDevice(kind, w, h);
    assert.ok(f.scale <= 1 && f.scale > 0, `${kind} ${w}x${h}`);
    assert.ok(f.boxW <= w + 1 && f.boxH <= h + 1, `${kind} ${w}x${h}: 箱 ${f.boxW}x${f.boxH}`);
    assert.equal(f.w, DEVICES[kind].w);
  }
  // 知らない名前・悪い数でも止まらない(PC として扱う・0 で割らない)
  assert.equal(fitDevice('nothing', 1400, 700).w, 1280);
  const z = fitDevice('phone', 0, NaN);
  assert.ok(Number.isFinite(z.scale) && z.scale > 0 && z.boxW >= 1);
  assert.equal(fitDevice('toString', 1400, 700).w, 1280);
});

test('Z7-3 作り直しの番人: 0.3 秒 何も無ければ作る。その間にまた来たら、待ち直す(まとめて 1 回)', async () => {
  const c = fakeClock();
  let built = 0;
  const r = createRefresher({ build: async () => { built++; }, setTimer: c.setTimer, clearTimer: c.clearTimer });
  r.start();
  r.ask();
  c.advance(299);
  assert.equal(built, 0, '0.3 秒たつ前は作らない');
  c.advance(1);
  await tick();
  assert.equal(built, 1);
  for (let i = 0; i < 5; i++) { r.ask(); c.advance(200); } // 0.2 秒おきに 5 回直す
  assert.equal(built, 1, '直し続けている間は作らない');
  c.advance(100);
  await tick();
  assert.equal(built, 2, '止まってから 0.3 秒で 1 回だけ');
  assert.equal(r.state().asked, 6);
  assert.equal(c.size(), 0);
});

test('Z7-4 作り直しの番人: 止まっている間(閉じている間)は、何も作らない・時計も動かさない', async () => {
  const c = fakeClock();
  let built = 0;
  const r = createRefresher({ build: async () => { built++; }, setTimer: c.setTimer, clearTimer: c.clearTimer });
  assert.equal(r.ask(), false, '始める前');
  assert.equal(r.now(), false);
  assert.equal(c.size(), 0);
  r.start();
  r.ask();
  r.stop(); // 待っている間に閉じた
  assert.equal(c.size(), 0, '待ちの時計を外す');
  c.advance(1000);
  await tick();
  assert.equal(built, 0);
  assert.equal(r.ask(), false);
  assert.equal(r.state().asked, 1);
  r.start();
  assert.equal(r.now(), true);
  await tick();
  assert.equal(built, 1);
});

test('Z7-5 作り直しの番人: 作っている途中に次が来たら、前の結果は捨てて(alive が false)、終わりしだい 1 回だけ作り直す。重ねて動かさない', async () => {
  const c = fakeClock();
  const runs = [];
  let together = 0;
  let maxTogether = 0;
  const r = createRefresher({
    build: (alive) => new Promise((resolve) => {
      together++; maxTogether = Math.max(maxTogether, together);
      runs.push({ alive, finish: () => { together--; resolve(); } });
    }),
    setTimer: c.setTimer, clearTimer: c.clearTimer,
  });
  r.start();
  r.now();
  assert.equal(runs.length, 1);
  assert.equal(runs[0].alive(), true);
  r.ask(); c.advance(300); // 1 つ目の途中に、次が来た
  r.ask(); c.advance(300); // もう 1 回
  assert.equal(runs.length, 1, '途中では、次を始めない');
  assert.equal(runs[0].alive(), false, '前の結果は捨てる');
  runs[0].finish();
  await tick();
  assert.equal(runs.length, 2, '終わりしだい、もう一度(1 回だけ)');
  assert.equal(runs[1].alive(), true);
  runs[1].finish();
  await tick();
  assert.equal(runs.length, 2);
  assert.equal(maxTogether, 1);
  assert.equal(r.state().stale, 1);
  // 作っている途中に閉じたら、結果は捨てる。終わっても作り直さない
  r.now();
  assert.equal(runs.length, 3);
  r.stop();
  assert.equal(runs[2].alive(), false);
  runs[2].finish();
  await tick();
  assert.equal(runs.length, 3);
});

test('Z7-6 作り直しの番人: 作る所が止まっても(例外)、次の作り直しは動く', async () => {
  const c = fakeClock();
  let n = 0;
  const r = createRefresher({ build: async () => { n++; if (n === 1) throw new Error('x'); }, setTimer: c.setTimer, clearTimer: c.clearTimer });
  r.start();
  r.now();
  await tick();
  r.now();
  await tick();
  assert.equal(n, 2);
  assert.equal(r.state().thrown, 1);
  assert.throws(() => createRefresher({}), /build/);
});

test('Z7-7 言葉と絵記号: 押す所の名前・出し方 3 つ・帯の字。絵記号は今ある物だけ(新しい絵記号を足していない)', () => {
  assert.equal(NAMES.pv, 'プレビュー');
  assert.deepEqual([NAMES.pvSide, NAMES.pvFull, NAMES.pvOff], ['横に並べる', '全画面', 'なし']);
  assert.equal(NAMES.preview, '下見', '今の「下見」は残す');
  assert.equal(NOTICE_FNS.pvSize[0](390, 100), '390・100%');
  assert.equal(NOTICE_FNS.pvAt[0]('09:05:07'), '更新 09:05:07');
  assert.equal(typeof NOTICES.pvFail, 'string');
  assert.equal(clock(new Date(2026, 0, 2, 9, 5, 7)), '09:05:07');
  const src = read('public/v4/pv-panel.js');
  const used = [...src.matchAll(/icon\('([a-zA-Z]+)'/g)].map((m) => m[1]);
  assert.deepEqual(used.sort(), ['close', 'play']);
  for (const id of [...used, 'pc', 'tablet', 'phone']) assert.ok(ICON_IDS.includes(id), id);
  assert.equal(ICON_IDS.length, 42, '絵記号の数は今のまま');
});

test('Z7-8 つなぎ: 部品の一覧と名簿に入っている。白い画面を DOM の中で動かさない。丸い飾り・色の足しが無い', () => {
  assert.ok(PARTS.includes('pv-panel.js'));
  const roster = JSON.parse(read('public/net/名簿.json'))['写す'];
  for (const f of ['v4/pv-panel.js', 'v4/pv-panel.css', 'v4/pv-frame.js', 'v4/pv-plan.mjs', 'pv.html', 'pv-agent.js']) assert.ok(roster.includes(f), f);
  const src = read('public/v4/pv-panel.js').replace(/\/\/[^\n]*/g, '');
  // 白い画面・窓の入れ物・真ん中の欄を、ほかの親へ入れ直していない(ミスの記録 B-43)
  assert.ok(!/v4-screen|v4-canvas-host|v4-stage|canvas-frame/.test(src), '白い画面に触れている');
  assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write/.test(src));
  assert.ok(!/fetch\(|XMLHttpRequest|WebSocket|localStorage|sessionStorage/.test(src), '通信・保存をしない');
  const css = read('public/v4/pv-panel.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/border-radius/.test(css), '丸い飾りを足さない');
  const colors = [...css.matchAll(/#[0-9a-fA-F]{3,8}\b/g)].map((m) => m[0].toLowerCase());
  const editor = read('public/v4/editor.css').toLowerCase();
  for (const col of colors) assert.ok(editor.includes(col), `色 ${col} は、今の工房(editor.css)に無い色`);
  assert.ok(!/\r/.test(read('public/v4/pv-panel.js') + read('public/v4/pv-panel.css')), 'LF だけ');
});

test('Z7-10 知らせの番人: 同じ断りが続く間は 1 回だけ。うまく行ったあと・違う断りは、また知らせる。画面は、この番人を通して知らせる', () => {
  const o = createFailOnce();
  assert.deepEqual([o.fail('plan|400|'), o.fail('plan|400|'), o.fail('plan|400|')], [true, false, false], '直し続けても 1 回だけ');
  assert.equal(o.fail('plan|500|x'), true, '違う断りは知らせる');
  assert.equal(o.fail('plan|500|x'), false);
  assert.equal(o.fail('frame'), true);
  o.ok();
  assert.equal(o.fail('frame'), true, 'うまく行ったあとは、また知らせる');
  const a = createFailOnce();
  const b = createFailOnce();
  a.fail('x');
  assert.equal(b.fail('x'), true, '番人どうしは別');
  // つなぎ: 「作れませんでした」を出す所は 2 つ(作る所・枠が出ない時)で、どちらも番人を通す。出た時に戻す
  const src = read('public/v4/pv-panel.js').replace(/\/\/[^\n]*/g, '');
  const says = src.split('\n').filter((l) => l.includes('NOTICES.pvFail'));
  assert.equal(says.length, 2);
  for (const l of says) assert.match(l, /if \(failOnce\.fail\([^;]+\)\) say\(NOTICES\.pvFail, 'error'\);/);
  assert.match(src, /if \(e\.type === 'shown'\) \{\s*failOnce\.ok\(\);/);
  // Esc: 枠からの esc は、全画面の時だけ戻す。機械の種類を枠へ渡す
  assert.match(src, /e\.type === 'esc'\) \{\s*if \(mode === 'full'\) setMode\(back\);/);
  assert.match(src, /createPvFrame\(\{ host, notify: \(t\) => say\(t\), memory, device \}\)/);
  assert.match(src, /if \(pv\) pv\.setDevice\(k\);/);
});

// 共有の置き場(kobo)には README を入れないので、無い時は飛ばす(ミスの記録 B-63)
test('Z7-9 README に、プレビューの使い方がある(1 文に「、」2 つまで)', { skip: !existsSync(join(ROOT, 'README.md')) && '置き場には README が無い' }, () => {
  const md = read('README.md');
  const a = md.indexOf('### プレビュー');
  assert.ok(a > 0, 'README に「### プレビュー」の節が無い');
  const b = md.indexOf('\n## ', a);
  const part = md.slice(a, b < 0 ? undefined : b);
  for (const w of ['横に並べる', '全画面', 'なし', 'Esc', '1280', '768', '390', '0.3 秒']) assert.ok(part.includes(w), `README のプレビューの節に「${w}」が無い`);
  for (const line of part.split('\n')) for (const s of line.split('。')) assert.ok((s.match(/、/g) || []).length <= 2, `「、」が多い: ${s}`);
});
