// 区切り 3 の安全点検の指摘 6・7 とコード点検の役への 1 行:
//   指摘 7: 下見・書き出しの知らせに「前に写した絵が、フォルダに残っています」(残っている時だけ)
//   指摘 6: 隠した絵も含めた合計の上限(1GB【案】)。小さくして試す
//   1 行: 「新しいサイトとして残す」が途中で止まった時の、site.json の無いフォルダは、一覧に「開けません」と出ない(控えのあるフォルダは、これまでどおり出る)
// 動かし方: node --test tests/server-leftover.test.mjs   ブラウザは使わない。番号は空き番号。書き先は 出力/_tmp/ の下だけ。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { createStore } from '../lib/store.mjs';
import { receiveImage, LIMITS, allBytes } from '../lib/assets.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { newElement } from '../public/shared/model.mjs';
import { makePng, call } from './e2e-sample.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `leftover-${process.pid}`);
const FIX = path.join(ROOT, 'tests', 'fixtures', 'public');
fs.mkdirSync(TMP, { recursive: true });
let seq = 0;
const newOut = () => path.join(TMP, `o${++seq}`);
after(() => { safeCleanTmp(TMP, { workDir: ROOT }); });

async function withApp(fn) {
  const outDir = newOut();
  const app = await start({ port: 0, outDir, publicDir: FIX, backupEveryMs: 0 });
  try { await fn(app, outDir); } finally { await app.stop(); }
}
async function makeSiteWithImage(app) {
  const id = (await call(app.port, 'POST', '/api/sites', { json: { 名前: '残りの試験' } })).json.サイト.id;
  const up = await call(app.port, 'POST', `/api/sites/${id}/assets`, { body: makePng(8, 8, 1), headers: { 'Content-Type': 'image/png', 'X-File-Name': 'a.png' } });
  assert.equal(up.status, 201);
  const site = (await call(app.port, 'GET', `/api/sites/${id}`)).json.サイト;
  const edit = structuredClone(site);
  edit.ページ[0].中身.子.push(newElement(edit, 'image')); // 絵 a1
  assert.equal((await call(app.port, 'POST', `/api/sites/${id}/save`, { json: { 元の番号: site.保存の番号, サイト: edit } })).status, 200);
  return id;
}

for (const [口, 口の名前] of [['preview', '下見'], ['export', '書き出し']]) {
  test(`指摘 7: ${口の名前}の知らせに、前に写した絵が残っている時だけ「前に写した絵が、${口の名前}のフォルダに残っています」が出る`, async () => {
    await withApp(async (app, out) => {
      const id = await makeSiteWithImage(app);
      const first = (await call(app.port, 'POST', `/api/sites/${id}/${口}`, { json: {} })).json;
      assert.equal(first.ok, true);
      assert.equal(first.知らせ.some((n) => n.コード === '絵の残り'), false, '初めては、残りの知らせは出ない');
      assert.ok(fs.existsSync(path.join(out, 口の名前, id, 'img', 'a1.png')));
      // 絵を隠す → 同じ絵は使われているので写されない。前に写した絵はフォルダに残る
      assert.equal((await call(app.port, 'POST', `/api/sites/${id}/assets/a1/hide`, { json: { 隠す: true } })).status, 200);
      const second = (await call(app.port, 'POST', `/api/sites/${id}/${口}`, { json: {} })).json;
      assert.equal(second.ok, true);
      const note = second.知らせ.find((n) => n.コード === '絵の残り');
      assert.ok(note, JSON.stringify(second.知らせ));
      assert.match(note.理由, new RegExp(`前に写した絵が、${口の名前}のフォルダに残っています`));
      assert.match(note.理由, /1 枚/);
      assert.deepEqual(second.残っているファイル, ['img/a1.png']);
      assert.ok(fs.existsSync(path.join(out, 口の名前, id, 'img', 'a1.png')), 'ファイルは消さない');
    });
  });
}

test('指摘 6: 隠した絵も含めた合計の上限。上限を小さくすると、隠した絵があっても超えれば断る(やさしい文)・隠した絵を数えない 200MB の決まりはそのまま', () => {
  const dir = path.join(TMP, 'lim', '絵');
  const png = makePng(8, 8, 2);
  const one = receiveImage({ dir, buf: png, records: [] });
  assert.equal(one.ok, true);
  const hidden = { ...one.record, 隠す: true };
  assert.equal(allBytes([hidden]), hidden.バイト, '隠した絵も数える');
  // 隠した絵 1 つ分(バイト数)だけの上限: 隠した絵 + 新しい絵で超える
  const small = { ...LIMITS, allBytes: hidden.バイト + 10 };
  const r = receiveImage({ dir, buf: png, records: [hidden], limits: small });
  assert.equal(r.ok, false);
  assert.equal(r.status, 413);
  assert.match(r.message, /隠した絵も入れて、合計 1GB まで/);
  const files = fs.readdirSync(dir);
  assert.deepEqual(files, [`${one.record.ファイル}`], '断った時は 1 バイトも書かない');
  // 上限に余裕があれば通る・隠した絵を数えない 200MB の上限(visibleBytes)は別に残っている
  assert.equal(receiveImage({ dir, buf: png, records: [hidden], limits: { ...LIMITS, allBytes: hidden.バイト * 5 } }).ok, true);
  assert.equal(LIMITS.allBytes, 1024 * 1024 * 1024);
  assert.equal(LIMITS.totalBytes, 200 * 1024 * 1024);
});

test('指摘 6(口): 本物のサーバーの絵の口でも、既定の上限は 1GB【案】で、ふつうの絵は通る', async () => {
  await withApp(async (app) => {
    const id = (await call(app.port, 'POST', '/api/sites', { json: { 名前: '口' } })).json.サイト.id;
    const up = await call(app.port, 'POST', `/api/sites/${id}/assets`, { body: makePng(8, 8, 3), headers: { 'Content-Type': 'image/png' } });
    assert.equal(up.status, 201);
  });
});

test('1 行(コード点検の役): 「新しいサイトとして残す」が途中で止まっても、site.json の無いフォルダは一覧に出ない。site.json は最後に書く。元のサイトは変わらない', async () => {
  const outDir = newOut();
  // 本物の上限の store で元のサイトを作り、上限の小さい store で残す(書く時に TOOBIG で止まる = 絵を写したあと・site.json を書く前)
  const big = createStore({ outDir });
  const src = big.createSite('元').site;
  fs.mkdirSync(path.join(big.siteDir(src.id), '絵'), { recursive: true });
  const rec = receiveImage({ dir: path.join(big.siteDir(src.id), '絵'), buf: makePng(8, 8, 4), records: [] });
  assert.equal(rec.ok, true);
  big.updateAssets(src.id, (records) => ({ ok: true, records: [...records, rec.record] }));
  const cur = big.openSite(src.id).site;
  const size = fs.statSync(big.siteFile(src.id)).size;
  const tight = createStore({ outDir, maxSiteFile: size + 40 });
  const incoming = structuredClone(cur);
  for (let i = 0; i < 6; i++) { const t = newElement(incoming, 'text'); t.中身.字 = 'あ'.repeat(30); incoming.ページ[0].中身.子.push(t); }
  const before = fs.readFileSync(big.siteFile(src.id), 'utf8');
  const r = tight.createFrom(src.id, incoming, '途中で止まる');
  assert.equal(r.ok, false);
  assert.equal(r.status, 413);
  // 残りのフォルダ: site.json は無い(最後に書くので、途中で止まれば書かれない)
  const dirs = fs.readdirSync(path.join(outDir, 'サイト')).filter((d) => d !== src.id);
  assert.equal(dirs.length, 1, '途中で止まった残りのフォルダが 1 つある');
  assert.equal(fs.existsSync(path.join(outDir, 'サイト', dirs[0], 'site.json')), false);
  // 一覧に出ない(「開けません」の行も)・元のサイトは出る・元のサイトは 1 バイトも変わらない
  const list = big.listSites();
  assert.deepEqual(list.map((x) => x.id), [src.id]);
  assert.equal(list.some((x) => x.開ける === false), false);
  assert.equal(fs.readFileSync(big.siteFile(src.id), 'utf8'), before);
  // 控えのあるフォルダは、site.json が無くても、これまでどおり「開けません」で出る(控えから開けるように)
  const lost = big.createSite('控えあり').site;
  fs.mkdirSync(path.join(big.siteDir(lost.id), '控え'), { recursive: true });
  fs.renameSync(big.siteFile(lost.id), path.join(big.siteDir(lost.id), '控え', 'site-moved.json'));
  const l2 = big.listSites().find((x) => x.id === lost.id);
  assert.ok(l2 && l2.開ける === false, '控えのあるフォルダは出る');
});
