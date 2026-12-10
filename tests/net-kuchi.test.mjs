// N16: ネット版の口(public/net/kuchi-net.mjs)と起動の確かめ(public/net/fuda-check.mjs)の自動試験。
// 動かし方: node --test tests/net-kuchi.test.mjs
// 約束の試験: 同じ台本を PC の口(本物のサーバー)とネット版の口に当て、返事の形・断りの文が同じ事を見る(日時と番号は除く)。
//   書き出しは、PC のフォルダの中身と ZIP の中身が 1 バイトも違わない事を見る。入れ物は、倉庫はメモリ(IndexedDB の本物は N22)。
// KUCHI_NET_MODULE・FUDA_MODULE=<別の道> で、確かめる物の写しを差しかえられる(「外すと落ちる」を見る用)。書き先は 出力/_tmp/ の下だけ。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { resolveObjectURL } from 'node:buffer';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { createKuchi as createPc } from '../public/shared/kuchi.mjs';
import { createSagyou, createMemoryStore } from '../public/net/sagyou.mjs';
import { readZip } from '../public/core/zip.mjs';
import { NET_LIMITS } from '../public/core/net-limits.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUB = path.join(ROOT, 'public');
const TMP = path.join(ROOT, '出力', '_tmp', `net-kuchi-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { safeCleanTmp(TMP, { workDir: ROOT }); });

const asUrl = (env, rel) => (process.env[env] ? pathToFileURL(path.resolve(process.env[env])).href : new URL(rel, import.meta.url).href);
const net = await import(asUrl('KUCHI_NET_MODULE', '../public/net/kuchi-net.mjs'));
const fuda = await import(asUrl('FUDA_MODULE', '../public/net/fuda-check.mjs'));

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const pngFile = (name = 'ちいさい.png') => new File([PNG], name, { type: 'image/png' });
const NAMES = ['listSites', 'createSite', 'openSite', 'saveSite', 'opened', 'listBackups', 'openBackupAsNew', 'exportSite', 'addImage', 'hideImage', 'preview', 'saveAsNew', 'listTemplates', 'openTemplate', 'imageUrl', 'imageBlob', 'partExists', 'saveToFile', 'openFromFile'];
const ORIGIN = 'https://koubou.example';

// ---- ネット版の口を作る(同じ出どころの静的なファイルは public/ から読む作り物の fetch) ----
function staticFetch(seen = []) {
  return async (url, init = {}) => {
    seen.push([String(url), init && init.method]);
    const u = String(url).split('?')[0];
    const f = path.join(PUB, decodeURIComponent(u));
    const ok = u.startsWith('/') && !u.startsWith('//') && fs.existsSync(f) && fs.statSync(f).isFile();
    const buf = ok && init.method !== 'HEAD' ? fs.readFileSync(f) : Buffer.alloc(0);
    return { ok, status: ok ? 200 : 404, text: async () => buf.toString('utf8'), arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength), headers: { get: () => null } };
  };
}
function makeNet(over = {}) {
  const store = over.store ?? createMemoryStore();
  const sagyou = createSagyou({ store, channel: null });
  const seen = [];
  const k = net.createKuchi({ sagyou, fetchFn: staticFetch(seen), origin: ORIGIN, makeUrl: (b) => URL.createObjectURL(b), ...over.opts });
  return { k, store, sagyou, seen };
}

let seq = 0;
async function withPc(fn) {
  const out = path.join(TMP, `o${++seq}`);
  const app = await start({ port: 0, outDir: out, backupEveryMs: 0 });
  const base = `http://127.0.0.1:${app.port}`;
  try { await fn({ pc: createPc({ base, headers: { Origin: base, 'Sec-Fetch-Site': 'same-origin' } }), out }); } finally { await app.stop(); }
}

// 日時と番号を除いた形にそろえる(文字にして、番号を ID・日時を T に置きかえる)
function norm(r, ids = []) {
  let s = JSON.stringify({ ok: r.ok, status: r.status, body: r.body });
  for (const id of ids) if (id) s = s.split(id).join('ID');
  s = s.replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/g, 'T');
  return JSON.parse(s);
}
const idOf = (r) => r.body.サイト.id;
const same = (a, b, ida, idb, msg) => assert.deepEqual(norm(a, [ida]), norm(b, [idb]), msg);
const zipFiles = async (dl) => { const z = readZip(new Uint8Array(await dl.blob.arrayBuffer())); assert.equal(z.ok, true, z.message); return new Map(z.files.map((f) => [f.名前, Buffer.from(f.データ)])); };
const IMG = (id, 絵) => ({ id, 種類: 'image', 中身: { 絵, 説明: `絵 ${絵}` } });

test('1: 印と、付け A の関数が PC 版の口と同じ名前でそろっている', () => {
  assert.equal(net.MODE, 'net');
  assert.deepEqual({ ...net.出来る }, { 一覧: false, 控え: false, 下見: false, ファイル保存: true });
  const { k } = makeNet();
  for (const n of NAMES) {
    assert.equal(typeof k[n], 'function', n);
    assert.equal(typeof net[n], 'function', `名前つき ${n}`);
    assert.equal(typeof createPc({})[n], 'function', `PC 版にも ${n}`);
  }
  assert.equal(k.MODE, 'net');
  for (const n of ['MODE', '出来る', 'createKuchi', 'kuchi']) assert.ok(n in net, n); // `export *` で PC 版と差しかえられる
});

test('2: 約束の試験: 同じ台本の返事の形・断りの文が PC の口と同じ(違い 0)', async () => {
  await withPc(async ({ pc }) => {
    const { k } = makeNet();
    // 作る
    const pa = await pc.createSite('台本'); const na = await k.createSite('台本');
    assert.equal(na.status, 201); const pid = idOf(pa); const nid = idOf(na);
    same(pa, na, pid, nid, '作る');
    const ea = await pc.createSite('  '); const eb = await k.createSite('  ');
    same(ea, eb, idOf(ea), idOf(eb), '空の名前は「新しいサイト」');
    // 作り直すと 1 件がおきかわる(ネット版は 1 件だけ)ので、台本は新しく作る
    const pb = await pc.createSite('台本'); const nb = await k.createSite('台本');
    const P = idOf(pb); const N = idOf(nb);
    same(await pc.openSite(P), await k.openSite(N), P, N, '開く');
    same(await pc.openSite('abcdefghijkl'), await k.openSite('abcdefghijkl'), 'abcdefghijkl', 'abcdefghijkl', '無い番号');
    same(await pc.openSite('../x'), await k.openSite('../x'), '', '', '形の悪い番号');
    assert.deepEqual(norm(await pc.opened(P), [P]).status, norm(await k.opened(N), [N]).status);
    // 保存(番号 +1)と、古い番号で 409
    const sitePc = (await pc.openSite(P)).body.サイト; const siteNet = (await k.openSite(N)).body.サイト;
    sitePc.名前 = '直した'; siteNet.名前 = '直した';
    const no = sitePc.保存の番号;
    const sp = await pc.saveSite(P, no, sitePc); const sn = await k.saveSite(N, no, siteNet);
    assert.equal(sn.body.保存の番号, no + 1);
    same(sp, sn, P, N, '保存');
    same(await pc.saveSite(P, no, sitePc), await k.saveSite(N, no, siteNet), P, N, '古い番号で 409(今の番号も同じ)');
    assert.equal((await k.saveSite(N, no, siteNet)).status, 409);
    same(await pc.saveSite(P, -1, sitePc), await k.saveSite(N, -1, siteNet), P, N, '番号が正しくない');
    same(await pc.saveSite(P, no + 1, { ...sitePc, id: 'abcdefghijkl' }), await k.saveSite(N, no + 1, { ...siteNet, id: 'abcdefghijkl' }), P, N, 'サイトの番号が合わない');
    same(await pc.saveSite(P, no + 1, 'x'), await k.saveSite(N, no + 1, 'x'), P, N, '形でない');
    // 絵: 入れる・SVG・10MB・絵でない・空
    same(await pc.addImage(P, pngFile()), await k.addImage(N, pngFile()), P, N, '絵を入れる');
    const svg = () => new File([Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"></svg>')], 'a.svg', { type: 'image/svg+xml' });
    const svgNet = await k.addImage(N, svg());
    assert.equal(svgNet.status, 415);
    same(await pc.addImage(P, svg()), svgNet, P, N, 'SVG を断る');
    const big = () => new File([Buffer.concat([PNG, Buffer.alloc(10 * 1024 * 1024 + 1)])], 'big.png', { type: 'image/png' });
    const bigNet = await k.addImage(N, big());
    assert.equal(bigNet.status, 413);
    same(await pc.addImage(P, big()), bigNet, P, N, '10MB を超えると断る');
    const txt = () => new File([Buffer.from('hello')], 'a.txt', { type: 'text/plain' });
    same(await pc.addImage(P, txt()), await k.addImage(N, txt()), P, N, '絵でない');
    const empty = () => new File([], 'e.png', { type: 'image/png' });
    same(await pc.addImage(P, empty()), await k.addImage(N, empty()), P, N, '空');
    same(await pc.addImage(P, null), await k.addImage(N, null), P, N, 'ファイルでない物');
    // 隠す・戻す
    same(await pc.hideImage(P, 'a1', true), await k.hideImage(N, 'a1', true), P, N, '隠す');
    same(await pc.hideImage(P, 'a1', false), await k.hideImage(N, 'a1', false), P, N, '戻す');
    same(await pc.hideImage(P, 'zz', true), await k.hideImage(N, 'zz', true), P, N, '無い絵');
    same(await pc.hideImage(P, '../x', true), await k.hideImage(N, '../x', true), P, N, '形の悪い絵の番号');
    // 名前を付けて残す
    const cpPc = (await pc.openSite(P)).body.サイト; const cpNet = (await k.openSite(N)).body.サイト;
    const ap = await pc.saveAsNew(P, cpPc, '写し'); const an = await k.saveAsNew(N, cpNet, '写し');
    assert.equal(an.status, 201); assert.notEqual(idOf(an), N);
    same(ap, an, `${P}|${idOf(ap)}`.split('|')[1], idOf(an), '新しいサイトとして残す');
    same(await pc.saveAsNew('abcdefghijkl', cpPc, 'x'), await k.saveAsNew('abcdefghijkl', cpNet, 'x'), '', '', '元が無い');
  });
});

test('3: テンプレート 5 つとワイヤーフレーム 3 つ: 一覧・開く・断りが PC の口と同じ。書き出しの中身が 1 バイトも違わない', async () => {
  await withPc(async ({ pc, out }) => {
    const { k } = makeNet();
    same(await pc.listTemplates(), await k.listTemplates(), '', '', '一覧');
    const names = (await k.listTemplates()).body.テンプレート.map((t) => t.テンプレート名);
    assert.equal(names.length, 8);
    for (const t of names) {
      const a = await pc.openTemplate(t, `見本 ${t}`); const b = await k.openTemplate(t, `見本 ${t}`);
      assert.equal(b.status, 201, t);
      same(a, b, idOf(a), idOf(b), `開く ${t}`);
      const ea = await pc.exportSite(idOf(a)); const eb = await k.exportSite(idOf(b));
      assert.equal(eb.status, 200, t);
      assert.deepEqual(eb.body.ファイル, ea.body.ファイル, `${t}: 並び`);
      assert.equal(eb.body.ページ数, ea.body.ページ数); assert.equal(eb.body.絵の数, ea.body.絵の数);
      assert.deepEqual(eb.body.知らせ, ea.body.知らせ.filter((n) => n.コード !== '控えなし'), `${t}: 知らせ`);
      const files = await zipFiles(eb.body.ダウンロード);
      assert.deepEqual([...files.keys()].sort(), ea.body.ファイル, `${t}: ZIP の名前`);
      for (const [n, buf] of files) assert.ok(buf.equals(fs.readFileSync(path.join(out, '書き出し', idOf(a), ...n.split('/')))), `${t}/${n}: 1 バイトも違わない`);
    }
    same(await pc.openTemplate('nai'), await k.openTemplate('nai'), '', '', '無いテンプレート');
    same(await pc.openTemplate('../etc'), await k.openTemplate('../etc'), '', '', '道の字');
    assert.equal((await k.openTemplate('cafe')).body.サイト.名前.length > 0, true);
  });
});

test('4: 絵つきのサイトの書き出し(絵・動き・部品)が PC のフォルダと同じ中身。ZIP の名前は site-<番号>-<年月日>.zip', async () => {
  await withPc(async ({ pc, out }) => {
    const { k } = makeNet({ opts: { now: () => '2026-12-08T03:00:00.000Z' } });
    const a = idOf(await pc.createSite('絵つき')); const b = idOf(await k.createSite('絵つき'));
    await pc.addImage(a, pngFile()); await k.addImage(b, pngFile());
    const edit = async (kk, id) => { const s = (await kk.openSite(id)).body.サイト; s.ページ[0].中身.子.push(IMG('e90', 'a1')); return kk.saveSite(id, s.保存の番号, s); };
    assert.equal((await edit(pc, a)).ok, true); assert.equal((await edit(k, b)).ok, true);
    const ea = await pc.exportSite(a); const eb = await k.exportSite(b);
    assert.equal(eb.ok, true, JSON.stringify(eb.body));
    assert.equal(eb.body.絵の数, 1); assert.deepEqual(eb.body.ファイル, ea.body.ファイル);
    assert.match(eb.body.ダウンロード.名前, new RegExp(`^site-${b}-20261208\\.zip$`));
    assert.match(eb.body.ダウンロード.道, /^blob:/);
    const files = await zipFiles(eb.body.ダウンロード);
    assert.ok(files.has('img/a1.png'));
    for (const [n, buf] of files) assert.ok(buf.equals(fs.readFileSync(path.join(out, '書き出し', a, ...n.split('/')))), `${n}: 1 バイトも違わない`);
    // blob の道から、同じバイトが取れる
    const viaUrl = resolveObjectURL(eb.body.ダウンロード.道);
    assert.ok(viaUrl && viaUrl.size === eb.body.ダウンロード.バイト);
    k.放す(eb.body.ダウンロード.道);
    assert.equal(resolveObjectURL(eb.body.ダウンロード.道), undefined, '放したあとは取れない');
  });
});

test('5: 保存(HTML)→ 新しい入れ物で開く → 同じサイト・同じ絵。保存した印・全部か無し', async () => {
  const A = makeNet();
  const id = idOf(await A.k.openTemplate('cafe', '続きを作る'));
  await A.k.addImage(id, pngFile());
  const s = (await A.k.openSite(id)).body.サイト;
  s.ページ[0].中身.子.push(IMG('e9001', 'a1'));
  const sv = await A.k.saveSite(id, s.保存の番号, s);
  assert.equal(sv.ok, true, JSON.stringify(sv.body));
  assert.equal((await A.sagyou.summary()).保存した, false, '保存の HTML の前は「保存していない」');
  const r = await A.k.saveToFile(id);
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.ダウンロード.名前, '続きを作る_工房.html');
  assert.equal((await A.sagyou.summary()).保存した, true, '保存したら markSaved');
  const html = await r.body.ダウンロード.blob.text();
  assert.ok(html.startsWith('<!DOCTYPE html>') || html.includes('<html'));
  // 新しい入れ物(新しい人の形)で開く
  const B = makeNet();
  assert.equal((await B.k.openSite(id)).status, 404, '新しい入れ物には無い');
  const o = await B.k.openFromFile(new File([html], r.body.ダウンロード.名前, { type: 'text/html' }));
  assert.equal(o.status, 200, JSON.stringify(o.body));
  assert.deepEqual(o.body.サイト, (await A.k.openSite(id)).body.サイト, '同じサイト');
  assert.equal((await B.sagyou.summary()).保存した, true, '開いたばかりの物は「保存した」');
  const bl = await B.k.imageBlob(id, 'a1.png');
  assert.equal(bl.ok, true); assert.ok(bl.body.size > 0);
  // 開いたあと続きを作る → 書き出しまで通る
  const sB = (await B.k.openSite(id)).body.サイト; sB.名前 = '続き';
  assert.equal((await B.k.saveSite(id, sB.保存の番号, sB)).ok, true);
  assert.equal((await B.sagyou.summary()).保存した, false, '直したら「保存していない」に戻る');
  assert.equal((await B.k.exportSite(id)).ok, true);
  // 全部か無し・断りの文(設計書 2-4)
  const refuse = async (file, status, message) => {
    const C = makeNet(); const x = await C.k.openFromFile(file);
    assert.equal(x.ok, false); assert.equal(x.status, status); assert.equal(x.body.message, message);
    assert.equal((await C.sagyou.summary()).あり, false, '断ったら何も開かない');
  };
  await refuse(new File(['<html>ふつうのページ</html>'], 'a.html'), 422, 'このファイルは工房で保存した物ではありません');
  await refuse(new File([html.slice(0, html.length >> 1)], 'a.html'), 422, 'このファイルは工房で保存した物ではありません');
  await refuse(new File([html.replace('"形":"nocode-koubou-save"', '"形":"ほか"')], 'a.html'), 422, 'このファイルはこわれていて開けません');
  await refuse(null, 400, 'このファイルは工房で保存した物ではありません');
  const fake = { size: NET_LIMITS.saveHtmlBytes + 1, text: async () => { throw new Error('読んではいけない'); } };
  await refuse(fake, 413, `ファイルが大きすぎます(${Math.floor(NET_LIMITS.saveHtmlBytes / 1048576)}MB まで)`);
});

test('6: メモリが空でも、作業中の倉庫から開き直せる。止まる画面でも「保存(HTML)」を出せる(批判 2)', async () => {
  const A = makeNet();
  const id = idOf(await A.k.openTemplate('shop', '倉庫から'));
  await A.k.addImage(id, pngFile());
  // ページを読み直した形: 同じ倉庫・新しい口(メモリは空)
  const B = makeNet({ store: A.store });
  const o = await B.k.openSite(id);
  assert.equal(o.status, 200); assert.equal(o.body.サイト.名前, '倉庫から');
  assert.equal((await B.k.imageBlob(id, 'a1.png')).ok, true, '絵も戻る');
  assert.equal((await B.k.openSite('abcdefghijkl')).status, 404, '番号が違えば開かない');
  // 口を一度も使わずに、いきなり保存(止まる画面の形)
  const C = makeNet({ store: A.store });
  const r = await C.k.saveToFile();
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.ダウンロード.名前, '倉庫から_工房.html');
  assert.equal((await C.sagyou.summary()).保存した, true);
  // 倉庫が空なら、保存する物が無い
  const D = makeNet();
  const none = await D.k.saveToFile();
  assert.equal(none.ok, false); assert.equal(none.status, 404);
  assert.equal((await D.k.saveToFile('abcdefghijkl')).status, 404);
});

test('7: 倉庫がいっぱい・書けない時も、メモリで続く。様子は 倉庫の様子() に出る', async () => {
  const store = createMemoryStore({ quotaBytes: 50 });
  const seen = [];
  const { k } = makeNet({ store, opts: { onStore: (r) => seen.push(r) } });
  assert.equal(k.倉庫の様子(), null);
  const c = await k.createSite('いっぱい');
  assert.equal(c.status, 201, 'メモリでは作れる');
  assert.equal(k.倉庫の様子().ok, false); assert.equal(k.倉庫の様子().理由, 'いっぱい');
  assert.equal(seen.length, 1);
  const id = idOf(c);
  assert.equal((await k.openSite(id)).status, 200, 'メモリから開ける');
  assert.equal((await k.saveToFile(id)).status, 200, 'メモリから保存(HTML)も出せる');
  store.failOn = 'put';
  const s = (await k.openSite(id)).body.サイト;
  assert.equal((await k.saveSite(id, s.保存の番号, s)).status, 200);
  assert.equal(k.倉庫の様子().理由, 'つかえない');
});

test('8: ネット版に無い関数は 404。通信は同じ出どころの相対の道だけ(POST 0)。partExists は同じ出どころだけ', async () => {
  const { k, seen } = makeNet();
  for (const n of ['listSites', 'listBackups', 'openBackupAsNew', 'preview']) assert.deepEqual(await k[n]('abcdefghijkl', 'x'), { ok: false, status: 404, body: null }, n);
  const id = idOf(await k.openTemplate('event', '通信'));
  await k.exportSite(id);
  assert.equal((await k.partExists(`${ORIGIN}/shared/model.mjs`)).ok, true);
  assert.equal((await k.partExists('/kits/nai-kit.js')).status, 404);
  const n0 = seen.length;
  for (const bad of ['https://evil.example/x.js', '//evil.example/x.js', `${ORIGIN}//evil.example/x.js`, 'http://127.0.0.1:1/x', 'data:text/javascript,1']) {
    assert.deepEqual(await k.partExists(bad), { ok: false, status: 0, body: null }, bad);
  }
  assert.equal(seen.length, n0, '外・「//」で始まる道へは 1 回も送らない');
  assert.ok(seen.length >= 4);
  for (const [u, m] of seen) { assert.ok(/^\/(?!\/)/.test(u), `相対の道ではない: ${u}`); assert.ok(m === undefined || m === 'HEAD' || m === 'GET', m); }
  const ex = await k.exportSite('abcdefghijkl'); assert.equal(ex.status, 404);
  assert.deepEqual((await k.addImage(id, { name: 'x' })), { ok: false, status: 0, body: null });
  // つながらない時は、例外にしない(テンプレートが読めない → 断り)
  const dead = net.createKuchi({ sagyou: createSagyou({ store: createMemoryStore(), channel: null }), fetchFn: async () => { throw new Error('つながらない'); }, origin: ORIGIN });
  const t = await dead.openTemplate('cafe');
  assert.equal(t.ok, false); assert.equal(t.status, 404);
  assert.deepEqual(await dead.partExists(`${ORIGIN}/x.js`), { ok: false, status: 0, body: null });
});

test('9: 絵の合計はネット版の上限(隠した絵も数える)で断る。1 サイトの絵は 1 件だけを持つ', async () => {
  const { k } = makeNet();
  const id = idOf(await k.createSite('いっぱい絵'));
  // 合計を上限の手前まで増やした名簿を、倉庫を通さず直接おきかえる代わりに、保存の名簿の「バイト」で見る
  const r1 = await k.addImage(id, pngFile());
  assert.equal(r1.status, 201);
  // 1 枚 8MB 相当の本物の絵を作る代わりに、上限を超える値の名簿を持つ口を、倉庫から作る
  const store = createMemoryStore();
  const A = makeNet({ store });
  const id2 = idOf(await A.k.createSite('満杯'));
  await A.k.addImage(id2, pngFile());
  const rec = await store.get();
  rec.サイト.絵[0].バイト = NET_LIMITS.imagesTotalBytes; // 満杯の名簿(中身は小さいまま)
  await store.put(rec);
  const B = makeNet({ store });
  const full = await B.k.addImage(id2, pngFile());
  assert.equal(full.status, 413);
  assert.equal(full.body.message, `絵の置き場がいっぱいです(合計 ${Math.floor(NET_LIMITS.imagesTotalBytes / 1048576)}MB まで)`);
  // 新しく作ると 1 件がおきかわる
  const id3 = idOf(await B.k.createSite('次'));
  assert.equal((await B.k.openSite(id2)).status, 404);
  assert.equal((await B.k.openSite(id3)).status, 200);
  assert.equal((await B.sagyou.summary()).id, id3);
});

test('10: 代わりの保存(名前つきダウンロードが働かない時): ファイル保存の窓→無ければ新しいタブ', async () => {
  const { k } = makeNet();
  const id = idOf(await k.createSite('代わり'));
  const dl = (await k.saveToFile(id)).body.ダウンロード;
  const wrote = [];
  const picker = { showSaveFilePicker: async (o) => { assert.equal(o.suggestedName, '代わり_工房.html'); return { createWritable: async () => ({ write: async (b) => wrote.push(b), close: async () => {} }) }; } };
  assert.deepEqual(await k.代わりに保存(dl, { win: picker }), { ok: true, 方法: 'picker' });
  assert.equal(wrote[0], dl.blob);
  const abort = { showSaveFilePicker: async () => { const e = new Error('x'); e.name = 'AbortError'; throw e; } };
  assert.deepEqual(await k.代わりに保存(dl, { win: abort }), { ok: false, 方法: 'やめた' });
  const opened = [];
  assert.deepEqual(await k.代わりに保存(dl, { win: { open: (u, t, feat) => { opened.push([u, t, feat]); return {}; } } }), { ok: true, 方法: 'tab' });
  assert.deepEqual(opened, [[dl.道, '_blank', 'noopener']]);
  assert.deepEqual(await k.代わりに保存(dl, { win: { open: () => null } }), { ok: false, 方法: 'できない' });
  assert.deepEqual(await k.代わりに保存(null, { win: picker }), { ok: false, 方法: 'できない' });
});

// ---------------- 起動の確かめ ----------------
const KOBO_PLAIN = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; connect-src 'self'; font-src 'self'; frame-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'; worker-src 'none'";
// 編集画面(/v4/)の札は、AI の送り先 1 つを足した形(AI チャット欄 4-3)
// 編集画面の道: self と AI の送り先と GitHub(大きい直し。設計書_使いながら直すAI 14 章)の 3 つちょうど
const KOBO = KOBO_PLAIN.replace("connect-src 'self';", "connect-src 'self' https://api.anthropic.com/v1/messages https://api.github.com;");
const MADO = "default-src 'none'; script-src 'sha256-47DEQpj8HBSa+/TImW+5JCeuQeRkm5NMpJWZG3hSuFU='; style-src 'self'; img-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts";
function headFetch({ kobo = KOBO, mado = MADO, koboOk = true, madoOk = true, boom = false } = {}) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push([url, init && init.method]);
    if (boom) throw new Error('つながらない');
    const isWin = url === '/canvas.html';
    const csp = isWin ? mado : kobo;
    return { ok: isWin ? madoOk : koboOk, status: 200, headers: { get: (n) => (n.toLowerCase() === 'content-security-policy' ? csp : null) } };
  };
  fn.calls = calls;
  return fn;
}
const okSagyou = () => createSagyou({ store: createMemoryStore(), channel: null });
const base = () => ({ expectedOrigin: ORIGIN, origin: ORIGIN, isTop: true, path: '/v4/', fetchFn: headFetch(), sagyou: okSagyou() });

test('11: 起動の確かめ: 正しい置き場は通る。送るのは同じ出どころの HEAD 2 回だけ', async () => {
  const o = base();
  const r = await fuda.checkStartup(o);
  assert.deepEqual(r, { ok: true, 見た: ['埋め込み', '出どころ', '札', '倉庫'] });
  assert.deepEqual(o.fetchFn.calls, [['/v4/', 'HEAD'], ['/canvas.html', 'HEAD']]);
});

test('12: 起動の確かめ: わざと起こした 4 通りで、4/4 止まる理由を返す(保存(HTML)を出せるかも)', async () => {
  const cases = [
    ['出どころ', { origin: 'https://abc123.koubou.example' }, true],
    ['札', { fetchFn: headFetch({ kobo: "default-src 'self'" }) }, true],
    ['埋め込み', { isTop: false }, false],
    ['倉庫', { sagyou: createSagyou({ store: Object.assign(createMemoryStore(), { failOn: 'get' }), channel: null }) }, true],
  ];
  let n = 0;
  for (const [want, over, canSave] of cases) {
    const r = await fuda.checkStartup({ ...base(), ...over });
    assert.equal(r.ok, false, want); assert.equal(r.理由, want, JSON.stringify(r)); assert.equal(r.保存を出せる, canSave, `${want}: 保存(HTML)`);
    assert.ok(r.詳しく);
    n++;
  }
  assert.equal(n, 4);
  const o = await fuda.checkStartup({ ...base(), origin: 'https://x.pages.dev' });
  assert.equal(o.正しい住所, `${ORIGIN}/`, '正しい住所を返す');
});

test('13: 札の見方: 札なし・2 つ重なる・ゆるい・窓の札違い・HEAD 失敗・外へ向く道は、止める', async () => {
  const stops = async (over, why) => { const r = await fuda.checkStartup({ ...base(), ...over }); assert.equal(r.理由, '札', `${why}: ${JSON.stringify(r)}`); assert.equal(r.保存を出せる, true); };
  await stops({ fetchFn: headFetch({ kobo: '' }) }, '工房に札なし');
  await stops({ fetchFn: headFetch({ kobo: `${KOBO}, ${KOBO}` }) }, '工房の札が 2 つ重なる');
  await stops({ fetchFn: headFetch({ kobo: `${KOBO}, sandbox` }) }, '重なった札(別の項目だけの 2 つ目)');
  await stops({ fetchFn: headFetch({ kobo: KOBO.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'") }) }, 'unsafe-inline');
  await stops({ fetchFn: headFetch({ kobo: KOBO.replace("script-src 'self'", "script-src 'self' https://cdn.example") }) }, '解析の JS を許す(4-7 の 7)');
  await stops({ fetchFn: headFetch({ kobo: KOBO.replace("frame-ancestors 'none'", "frame-ancestors *") }) }, '埋め込みを許す');
  await stops({ fetchFn: headFetch({ kobo: `${KOBO}; script-src 'self'` }) }, '同じ項目が 2 回');
  await stops({ fetchFn: headFetch({ kobo: KOBO.replace("frame-src 'self'", 'frame-src *') }) }, 'N13c 工房の frame-src');
  await stops({ fetchFn: headFetch({ kobo: KOBO.replace("base-uri 'none'", "base-uri 'self'") }) }, 'N13c 工房の base-uri');
  await stops({ fetchFn: headFetch({ kobo: KOBO.replace("form-action 'none'", 'form-action *') }) }, 'N13c 工房の form-action');
  await stops({ fetchFn: headFetch({ mado: MADO.replace('img-src blob:', 'img-src blob: https:') }) }, 'N13c 窓の img-src');
  await stops({ fetchFn: headFetch({ mado: MADO.replace("style-src 'self'", "style-src 'self' 'unsafe-inline'") }) }, 'N13c 窓の style-src');
  await stops({ fetchFn: headFetch({ mado: MADO.replace(/ sandbox allow-scripts/, '') }) }, '窓に sandbox なし');
  await stops({ fetchFn: headFetch({ mado: MADO.replace('allow-scripts', 'allow-scripts allow-same-origin') }) }, '窓が出どころを持つ');
  await stops({ fetchFn: headFetch({ mado: MADO.replace(/'sha256-[^']+'/, "'self'") }) }, '窓の JS が指紋でない');
  await stops({ fetchFn: headFetch({ mado: MADO.replace(/'sha256-[^']+'/, "'sha256-aaa=' 'unsafe-inline'") }) }, '窓に指紋以外');
  await stops({ fetchFn: headFetch({ madoOk: false }) }, '窓の HEAD が 404');
  await stops({ fetchFn: headFetch({ koboOk: false }) }, '工房の HEAD が 404');
  await stops({ fetchFn: headFetch({ boom: true }) }, 'つながらない');
  const bad = headFetch();
  await stops({ path: '//evil.example/', fetchFn: bad }, '「//」で始まる道');
  assert.equal(bad.calls.length, 0, '外へ向く道へは送らない');
  // 順番: 埋め込みが先(札が悪くても「埋め込み」で、何も送らない)
  const f = headFetch({ kobo: '' });
  assert.equal((await fuda.checkStartup({ ...base(), isTop: false, fetchFn: f })).理由, '埋め込み');
  assert.equal(f.calls.length, 0);
  // 出どころが違う時は、札を見る前に止める(送らない)
  const g = headFetch();
  assert.equal((await fuda.checkStartup({ ...base(), expectedOrigin: undefined, fetchFn: g })).理由, '出どころ');
  assert.equal(g.calls.length, 0);
  assert.equal((await fuda.checkStartup({ ...base(), sagyou: undefined })).理由, '倉庫');
});

// ---------------- 守り(字を数える) ----------------
test('14: ソースの守り: 外の部品・eval・innerHTML・外の住所・削除の関数が無い。HEAD/GET の道は相対だけ', () => {
  for (const f of ['public/net/kuchi-net.mjs', 'public/net/fuda-check.mjs']) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').filter((l) => !/^\s*\/\//.test(l)).join('\n');
    assert.ok(!/\binnerHTML\b|\beval\s*\(|new Function\b|\bimport\s*\(|document\.write|XMLHttpRequest|sendBeacon|WebSocket|EventSource/.test(src), `${f}: 危ない書き方`);
    assert.ok(!/https?:\/\//.test(src), `${f}: 外の住所`);
    assert.ok(!/from\s+['"](?!\.\.?\/)/.test(src), `${f}: 外の部品`);
    assert.ok(!/localStorage|sessionStorage|document\.cookie/.test(src), `${f}: 保存先をほかに増やさない`);
    for (const m of src.matchAll(/\bfetchFn\(\s*([^)\n]{0,80})/g)) assert.match(m[1], /^[`'"]\/(?!\/)|^\.\.\.a\b/, `${f}: ${m[0]}`);
  }
});

test('13b: AI の送り先: 編集画面の道だけ self と Anthropic の 1 つちょうど。ほかの道・ゆるい形は止める', async () => {
  assert.equal(fuda.kindForPath('/v4/'), 'kobo-ai');
  assert.equal(fuda.kindForPath('/v4/index.html'), 'kobo-ai');
  assert.equal(fuda.kindForPath('/v4'), 'kobo-ai');
  assert.equal(fuda.kindForPath('/'), 'kobo');
  assert.equal(fuda.kindForPath('/net/about.html'), 'kobo');
  assert.equal(fuda.judgePolicy(KOBO, 'kobo-ai').ok, true);
  assert.equal(fuda.judgePolicy(KOBO_PLAIN, 'kobo').ok, true);
  assert.equal(fuda.judgePolicy(KOBO, 'kobo').ok, false, 'ほかの道に Anthropic が入っていたら止める');
  assert.equal(fuda.judgePolicy(KOBO_PLAIN, 'kobo-ai').ok, false);
  for (const loose of ['https://api.anthropic.com', 'https:', '*', 'https://evil.example/v1/messages', 'https://api.anthropic.com/v1/messages https://evil.example',
    'https://api.anthropic.com/v1/messages', 'https://api.anthropic.com/v1/messages https://api.github.com https://evil.example',
    'https://api.anthropic.com/v1/messages https://github.com', 'https://api.anthropic.com/v1/messages https://*.github.com', 'https://api.github.com https://api.anthropic.com/v1/messages']) {
    assert.equal(fuda.judgePolicy(KOBO_PLAIN.replace("connect-src 'self';", "connect-src 'self' " + loose + ";"), 'kobo-ai').ok, false, loose);
  }
  const r = await fuda.checkStartup({ ...base(), path: '/', fetchFn: headFetch({ kobo: KOBO }) });
  assert.equal(r.理由, '札', 'はじめの道(/)で AI の送り先が入っていたら止める');
});
