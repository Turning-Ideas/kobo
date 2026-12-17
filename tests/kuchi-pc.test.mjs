// N11: 口(PC 版)の自動試験。動かし方: node --test tests/kuchi-pc.test.mjs
// 本物のサーバーを 0 番で立て、口の関数と「fetch で直接頼んだ時」の返事が同じ事を確かめる。書き先は 出力/_tmp/ の下だけ。
// KUCHI_MODULE=<別の道> で、確かめる口の写しを差しかえられる(「外すと落ちる」を見る用)。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `kuchi-pc-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { safeCleanTmp(TMP, { workDir: ROOT }); });

const mod = await import(process.env.KUCHI_MODULE ? pathToFileURL(path.resolve(process.env.KUCHI_MODULE)).href : '../public/shared/kuchi.mjs');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

let seq = 0;
async function withApp(fn) {
  const out = path.join(TMP, `o${++seq}`);
  const app = await start({ port: 0, outDir: out, backupEveryMs: 0 });
  const base = `http://127.0.0.1:${app.port}`;
  const headers = { Origin: base, 'Sec-Fetch-Site': 'same-origin' };
  try { await fn({ app, base, k: mod.createKuchi({ base, headers }), headers }); } finally { await app.stop(); }
}
// 今の画面の call() と同じ(直接頼む手本)
async function raw(base, headers, method, url, body) {
  const r = await fetch(base + url, { method, headers: { ...headers, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, body: body !== undefined ? JSON.stringify(body) : undefined });
  let j = null; try { j = await r.json(); } catch { j = null; }
  return { ok: r.ok && !!j && j.ok !== false, status: r.status, body: j };
}
const shape = (r) => ({ ok: r.ok, status: r.status, keys: r.body ? Object.keys(r.body).sort() : null });

test('1: 印(MODE と 出来る)と、付け A の関数がそろっている', () => {
  assert.equal(mod.MODE, 'pc');
  assert.deepEqual({ ...mod.出来る }, { 一覧: true, 控え: true, 下見: true, ファイル保存: false });
  const k = mod.createKuchi({});
  for (const n of ['listSites', 'createSite', 'openSite', 'saveSite', 'opened', 'listBackups', 'openBackupAsNew', 'exportSite', 'addImage', 'hideImage', 'preview', 'saveAsNew', 'listTemplates', 'openTemplate', 'imageUrl', 'imageBlob', 'partExists', 'saveToFile', 'openFromFile', 'motionBytes', 'kitBytes']) {
    assert.equal(typeof k[n], 'function', n);
    assert.equal(typeof mod[n], 'function', `名前つき ${n}`);
  }
  assert.equal(k.MODE, 'pc');
});

test('2: 作る・一覧・開く が、直接頼んだ時と同じ返事', async () => {
  await withApp(async ({ base, k, headers }) => {
    const a = await k.createSite('口の試し');
    const b = await raw(base, headers, 'POST', '/api/sites', { 名前: '口の試し' });
    assert.equal(a.status, 201); assert.deepEqual(shape(a), shape(b));
    const id = a.body.サイト.id;
    assert.match(id, /^[a-z0-9]{12}$/);
    assert.deepEqual(shape(await k.listSites()), shape(await raw(base, headers, 'GET', '/api/sites')));
    assert.equal((await k.listSites()).body.サイト.length, 2);
    const o = await k.openSite(id);
    assert.deepEqual(shape(o), shape(await raw(base, headers, 'GET', `/api/sites/${id}`)));
    assert.equal(o.body.サイト.id, id);
  });
});

test('3: 保存 → 開く(保存した中身が戻る)・opened', async () => {
  await withApp(async ({ base, k, headers }) => {
    const id = (await k.createSite('保存')).body.サイト.id;
    const site = (await k.openSite(id)).body.サイト;
    const no = site.保存の番号;
    site.名前 = '直した名前';
    const s = await k.saveSite(id, no, site);
    assert.equal(s.status, 200); assert.equal(s.ok, true);
    assert.equal(s.body.保存の番号, no + 1);
    assert.equal((await k.openSite(id)).body.サイト.名前, '直した名前');
    assert.deepEqual(shape(await k.opened(id)), shape(await raw(base, headers, 'POST', `/api/sites/${id}/opened`, {})));
  });
});

test('4: 古い番号で保存すると 409(同じ返事。ok は偽)', async () => {
  await withApp(async ({ base, k, headers }) => {
    const id = (await k.createSite('番号')).body.サイト.id;
    const site = (await k.openSite(id)).body.サイト;
    const no = site.保存の番号;
    assert.equal((await k.saveSite(id, no, site)).status, 200);
    const old = await k.saveSite(id, no, site);
    const oldRaw = await raw(base, headers, 'POST', `/api/sites/${id}/save`, { 元の番号: no, サイト: site });
    assert.equal(old.status, 409); assert.equal(old.ok, false);
    assert.deepEqual(shape(old), shape(oldRaw));
  });
});

test('5: テンプレートの一覧と、開く(名前つき)', async () => {
  await withApp(async ({ base, k, headers }) => {
    const l = await k.listTemplates();
    assert.deepEqual(shape(l), shape(await raw(base, headers, 'GET', '/api/templates')));
    assert.ok(l.body.テンプレート.length >= 1);
    const t = l.body.テンプレート[0].テンプレート名 ?? l.body.テンプレート[0].名前;
    const o = await k.openTemplate(t, '見本から');
    assert.equal(o.status, 201); assert.equal(o.ok, true);
    assert.deepEqual(shape(o), shape(await raw(base, headers, 'POST', '/api/templates/open', { テンプレート: t, 名前: '見本から' })));
    assert.equal(o.body.サイト.名前, '見本から');
    const bad = await k.openTemplate('../etc');
    assert.equal(bad.ok, false);
  });
});

test('6: 控えの一覧と、控えから新しく開く', async () => {
  await withApp(async ({ base, k, headers }) => {
    const id = (await k.createSite('控え')).body.サイト.id;
    await k.opened(id);
    const site = (await k.openSite(id)).body.サイト;
    await k.saveSite(id, site.保存の番号, site);
    const l = await k.listBackups(id);
    assert.deepEqual(shape(l), shape(await raw(base, headers, 'GET', `/api/sites/${id}/backups`)));
    assert.equal(l.ok, true);
    const none = await k.openBackupAsNew(id, 'ない控え');
    assert.equal(none.ok, false);
    assert.deepEqual(shape(none), shape(await raw(base, headers, 'POST', `/api/sites/${id}/backups/${encodeURIComponent('ない控え')}/open-as-new`, {})));
  });
});

test('7: 絵を入れる → imageUrl・imageBlob で取れる → 隠す・戻す', async () => {
  await withApp(async ({ k }) => {
    const id = (await k.createSite('絵')).body.サイト.id;
    const file = new File([PNG], 'ちいさい.png', { type: 'image/png' });
    const a = await k.addImage(id, file);
    assert.equal(a.status, 201); assert.equal(a.ok, true);
    const rec = a.body.絵;
    assert.ok(rec && rec.id && rec.ファイル);
    const url = await k.imageUrl(id, rec.ファイル);
    assert.equal(typeof url, 'string');
    assert.ok(url.endsWith(`/site-img/${id}/${rec.ファイル}`));
    assert.equal((await fetch(url)).status, 200);
    const bl = await k.imageBlob(id, rec.ファイル);
    assert.equal(bl.ok, true); assert.ok(bl.body.size > 0);
    const h = await k.hideImage(id, rec.id, true);
    assert.equal(h.ok, true); assert.equal(h.body.絵.隠す, true);
    const h2 = await k.hideImage(id, rec.id, false);
    assert.equal(h2.body.絵.隠す, false);
    assert.equal((await k.hideImage(id, 'zz', true)).status, 404);
    assert.equal((await k.imageBlob(id, 'nai.png')).ok, false);
    const bad = await k.addImage(id, new File([Buffer.from('hello')], 'a.txt', { type: 'text/plain' }));
    assert.equal(bad.ok, false);
    assert.equal((await k.addImage(id, null)).ok, false);
  });
});

test('8: 書き出し・下見・「新しいサイトとして残す」が、直接頼んだ時と同じ返事', async () => {
  await withApp(async ({ base, k, headers }) => {
    const id = (await k.createSite('出す')).body.サイト.id;
    const site = (await k.openSite(id)).body.サイト;
    const e = await k.exportSite(id);
    assert.deepEqual(shape(e), shape(await raw(base, headers, 'POST', `/api/sites/${id}/export`, {})));
    assert.equal(e.body.ダウンロード, undefined); // PC 版の返事には、ダウンロードが付かない
    const p = await k.preview(id);
    assert.deepEqual(shape(p), shape(await raw(base, headers, 'POST', `/api/sites/${id}/preview`, {})));
    const n = await k.saveAsNew(id, site, '写し');
    assert.equal(n.status, 201);
    assert.deepEqual(shape(n), shape(await raw(base, headers, 'POST', `/api/sites/${id}/save-as-new`, { サイト: site, 名前: '写し' })));
    assert.notEqual(n.body.サイト.id, id);
  });
});

test('9: 部品の HEAD(partExists)と、ネット版だけの関数は 404', async () => {
  await withApp(async ({ k, base }) => {
    const yes = await k.partExists(`${base}/shared/model.mjs`);
    assert.equal(yes.ok, true); assert.equal(yes.status, 200);
    const no = await k.partExists(`${base}/shared/nai.mjs`);
    assert.equal(no.ok, false); assert.equal(no.status, 404);
    assert.deepEqual(await k.saveToFile('x'), { ok: false, status: 404, body: null });
    assert.deepEqual(await k.openFromFile(null), { ok: false, status: 404, body: null });
  });
});

test('10: つながらない時は、例外ではなく { ok:false, status:0, body:null }', async () => {
  const k = mod.createKuchi({ fetchFn: async () => { throw new Error('つながらない'); } });
  const dead = { ok: false, status: 0, body: null };
  assert.deepEqual(await k.listSites(), dead);
  assert.deepEqual(await k.createSite('x'), dead);
  assert.deepEqual(await k.saveSite('abcdefghijkl', 1, {}), dead);
  assert.deepEqual(await k.partExists('/x.js'), dead);
  assert.deepEqual(await k.imageBlob('abcdefghijkl', 'a1.png'), dead);
  assert.deepEqual(await k.addImage('abcdefghijkl', new File([PNG], 'a.png')), dead);
});

test('11: JSON でない返事・ok:false の返事は ok を偽にする。名前や番号の字は符号化して道に入れる', async () => {
  const seen = [];
  const k = mod.createKuchi({ fetchFn: async (u, init) => { seen.push([u, init]); return { ok: true, status: 200, json: async () => { throw new Error('json でない'); } }; } });
  assert.deepEqual(await k.listSites(), { ok: false, status: 200, body: null });
  const k2 = mod.createKuchi({ fetchFn: async () => ({ ok: true, status: 200, json: async () => ({ ok: false, message: 'だめ' }) }) });
  assert.equal((await k2.listSites()).ok, false);
  await k.hideImage('abcdefghijkl', 'a/../1', true);
  assert.ok(seen.at(-1)[0].includes('a%2F..%2F1'));
  assert.equal(JSON.parse(seen.at(-1)[1].body).隠す, true);
});
