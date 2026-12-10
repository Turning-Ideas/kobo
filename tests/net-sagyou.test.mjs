// 単位 N15: 作業中の倉庫(public/net/sagyou.mjs)の試験。入れ物はメモリ(IndexedDB の本物は N22)。
// 動かし方: node --test tests/net-sagyou.test.mjs
// 「外すと落ちる」の確かめ用に、環境変数 SAGYOU_MODULE で別の sagyou.mjs を読める(ふだんは使わない)。
// ファイルは書かない・通信しない。
import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const url = process.env.SAGYOU_MODULE ? pathToFileURL(path.resolve(process.env.SAGYOU_MODULE)).href : new URL('../public/net/sagyou.mjs', import.meta.url).href;
const { createSagyou, createMemoryStore, FORMAT_VERSION, DB_NAME, STORE_NAME, KEY } = await import(url);

// BroadcastChannel のまね: 同じ hub につないだ相手に、あとで(微小タスクで)届く。自分には届かない。
function makeHub() {
  const members = new Set();
  return {
    open() {
      const c = {
        onmessage: null,
        postMessage(data) {
          for (const o of members) if (o !== c) queueMicrotask(() => { if (o.onmessage) o.onmessage({ data: structuredClone(data) }); });
        },
        close() { members.delete(c); },
      };
      members.add(c);
      return c;
    },
    size: () => members.size,
  };
}

const site = (id = 'abc123def456', 名前 = 'テスト') => ({ 形の版: 2, id, 名前, ページ: [{ 名前: 'index' }], 絵: [] });
const blob = (n) => new Blob([new Uint8Array(n)]);
const mk = (opts = {}) => {
  const store = opts.store || createMemoryStore(opts.quota ? { quotaBytes: opts.quota } : {});
  const s = createSagyou({ store, channel: opts.channel === undefined ? null : opts.channel, now: opts.now, tabId: opts.tabId, claimWaitMs: 10 });
  return { s, store };
};

test('1 名前と形の版が設計書 3-3 のとおり', () => {
  assert.equal(DB_NAME, 'nocode-koubou-net');
  assert.equal(STORE_NAME, 'sagyou');
  assert.equal(KEY, 'current');
  assert.equal(FORMAT_VERSION, 1);
});

test('2 何も無い時は record:null。1 行の案内用の summary は あり:false', async () => {
  const { s } = mk();
  assert.deepEqual(await s.read(), { ok: true, record: null });
  assert.deepEqual(await s.summary(), { ok: true, あり: false });
});

test('3 書いて読むと、形の版 1・サイト・絵(Blob)・保存した・書いた日時が戻る', async () => {
  const { s } = mk({ now: () => '2026-12-08T10:00:00.000Z' });
  const w = await s.write({ サイト: site(), 絵: { 'a.png': blob(5) } });
  assert.deepEqual(w, { ok: true, 書いた日時: '2026-12-08T10:00:00.000Z' });
  const r = await s.read();
  assert.equal(r.ok, true);
  assert.equal(r.record.形の版, 1);
  assert.equal(r.record.サイト.id, 'abc123def456');
  assert.equal(r.record.保存した, false);
  assert.equal(r.record.書いた日時, '2026-12-08T10:00:00.000Z');
  assert.equal(r.record.絵['a.png'].size, 5);
  const sm = await s.summary();
  assert.deepEqual(sm, { ok: true, あり: true, id: 'abc123def456', 名前: 'テスト', 書いた日時: '2026-12-08T10:00:00.000Z', 保存した: false });
});

test('4 1 件だけ: 別のサイトを書くと上書きされ、前のサイトは残らない', async () => {
  const { s, store } = mk();
  await s.write({ サイト: site('aaaaaaaaaaaa', '一つ目'), 絵: { 'x.png': blob(3) } });
  await s.write({ サイト: site('bbbbbbbbbbbb', '二つ目') });
  const r = await s.read();
  assert.equal(r.record.サイト.id, 'bbbbbbbbbbbb');
  assert.deepEqual(Object.keys(r.record.絵), []);
  // 倉庫の鍵は 1 つだけ(入れ物は 1 件しか持たない形)
  assert.equal(typeof store.get, 'function');
});

test('5 いっぱいの時は { ok:false, 理由:"いっぱい" } で、前の中身は 1 バイトも変わらない', async () => {
  const { s } = mk({ quota: 1000 });
  await s.write({ サイト: site('aaaaaaaaaaaa', '前'), 絵: { 'a.png': blob(100) } });
  const before = await s.read();
  const w = await s.write({ サイト: site('bbbbbbbbbbbb', '大きい'), 絵: { 'big.png': blob(5000) } });
  assert.deepEqual(w, { ok: false, 理由: 'いっぱい' });
  const after = await s.read();
  assert.equal(after.record.サイト.id, 'aaaaaaaaaaaa');
  assert.equal(after.record.書いた日時, before.record.書いた日時);
  assert.equal(after.record.絵['a.png'].size, 100);
});

test('6 入れ物が壊れていても例外を出さない(読む・書く・消す・確かめ)', async () => {
  const { s, store } = mk();
  store.failOn = 'get';
  assert.deepEqual(await s.read(), { ok: false, 理由: 'つかえない' });
  assert.deepEqual(await s.summary(), { ok: false, 理由: 'つかえない' });
  assert.equal(await s.isAvailable(), false);
  assert.deepEqual(await s.clear(), { ok: false, 理由: 'つかえない' });
  store.failOn = null;
  assert.equal(await s.isAvailable(), true);
  store.failOn = 'put';
  assert.deepEqual(await s.write({ サイト: site() }), { ok: false, 理由: 'つかえない' });
  store.failOn = 'remove';
  assert.deepEqual(await s.clear(), { ok: false, 理由: 'つかえない' });
});

test('7 形の版が新しい物は、読んでも書いても消してもいけない(中身は変わらない)', async () => {
  const store = createMemoryStore();
  await store.put({ 形の版: FORMAT_VERSION + 1, サイト: site('nnnnnnnnnnnn', '新しい形'), 絵: {}, 保存した: false, 書いた日時: 'x' });
  const { s } = mk({ store });
  assert.deepEqual(await s.read(), { ok: false, 理由: '新しい版' });
  assert.deepEqual(await s.write({ サイト: site() }), { ok: false, 理由: '新しい版' });
  assert.deepEqual(await s.clear(), { ok: false, 理由: '新しい版' });
  assert.deepEqual(await s.markSaved(), { ok: false, 理由: '新しい版' });
  const raw = await store.get();
  assert.equal(raw.サイト.id, 'nnnnnnnnnnnn');
  assert.equal(raw.形の版, FORMAT_VERSION + 1);
});

test('8 こわれた中身(版が数でない)と、ふさわしくない入力は断る', async () => {
  const store = createMemoryStore();
  await store.put({ サイト: site() });
  const { s } = mk({ store });
  assert.deepEqual(await s.read(), { ok: false, 理由: 'ふさわしくない形' });
  for (const bad of [null, undefined, 'x', 3, [], {}, { サイト: null }, { サイト: [] }, { サイト: site(), 絵: [] }]) {
    assert.deepEqual(await s.write(bad), { ok: false, 理由: 'ふさわしくない形' });
  }
});

test('9 消すのは確かめつき: 読み直して無い時だけ ok。消えていなければ ok にしない', async () => {
  const { s, store } = mk();
  await s.write({ サイト: site() });
  assert.deepEqual(await s.clear(), { ok: true });
  assert.deepEqual(await s.read(), { ok: true, record: null });
  await s.write({ サイト: site() });
  store.failOn = 'remove-silent';
  assert.deepEqual(await s.clear(), { ok: false, 理由: '消えていない' });
  store.failOn = null;
  assert.equal((await s.read()).record.サイト.id, 'abc123def456');
  // 何も無い時に消しても ok
  const e = mk();
  assert.deepEqual(await e.s.clear(), { ok: true });
});

test('10 markSaved: 保存した印だけが変わり、サイトと絵は同じ。無い時は断る', async () => {
  const { s } = mk();
  assert.deepEqual(await s.markSaved(), { ok: false, 理由: 'ふさわしくない形' });
  await s.write({ サイト: site(), 絵: { 'a.png': blob(4) } });
  assert.equal((await s.markSaved()).ok, true);
  let r = await s.read();
  assert.equal(r.record.保存した, true);
  assert.equal(r.record.絵['a.png'].size, 4);
  assert.equal((await s.summary()).保存した, true);
  // そのあと書くと、また「保存していない」に戻る(書き手が保存した:true を渡さない限り)
  await s.write({ サイト: site() });
  assert.equal((await s.read()).record.保存した, false);
});

test('11 呼び出し側の物を、あとから変えても倉庫の中身は変わらない(写しを持つ)', async () => {
  const { s } = mk();
  const st = site();
  await s.write({ サイト: st });
  st.名前 = '書きかえた';
  assert.equal((await s.read()).record.サイト.名前, 'テスト');
});

test('12 タブ: 1 つ目は先、2 つ目は あと(書かない・消さない・倉庫は変わらない)', async () => {
  const hub = makeHub();
  const store = createMemoryStore();
  const a = createSagyou({ store, channel: hub.open(), tabId: 'a-first', claimWaitMs: 10 });
  const b = createSagyou({ store, channel: hub.open(), tabId: 'b-second', claimWaitMs: 10 });
  assert.deepEqual(await a.claim(), { ok: true, あと: false });
  assert.deepEqual(await b.claim(), { ok: true, あと: true });
  assert.equal(a.isSecondTab(), false);
  assert.equal(b.isSecondTab(), true);
  assert.equal((await a.write({ サイト: site('aaaaaaaaaaaa', 'Aが書いた') })).ok, true);
  const w = await b.write({ サイト: site('bbbbbbbbbbbb', 'Bが書こうとした') });
  assert.deepEqual(w, { ok: false, 書かない: true, 理由: 'あとのタブ' });
  assert.deepEqual(await b.clear(), { ok: false, 書かない: true, 理由: 'あとのタブ' });
  assert.deepEqual(await b.markSaved(), { ok: false, 書かない: true, 理由: 'あとのタブ' });
  assert.equal((await b.read()).record.サイト.id, 'aaaaaaaaaaaa'); // 読むのはできる
  a.close(); b.close();
});

test('13 先のタブが閉じると、あとのタブに知らせが届く(あとのまま。開き直しは画面が頼む)', async () => {
  const hub = makeHub();
  const store = createMemoryStore();
  const a = createSagyou({ store, channel: hub.open(), tabId: 'a', claimWaitMs: 10 });
  const b = createSagyou({ store, channel: hub.open(), tabId: 'b', claimWaitMs: 10 });
  await a.claim(); await b.claim();
  const got = [];
  b.onNotice((m) => got.push(m.type));
  a.close();
  await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual(got, ['bye']);
  // 知らせを受けただけでは、あとのまま(画面が「開き直す」と言う)
  assert.equal(b.isSecondTab(), true);
  b.close();
});

test('14 2 つのタブが同時に開いても、先は 1 つだけ(番号の小さい方)', async () => {
  const hub = makeHub();
  const store = createMemoryStore();
  const a = createSagyou({ store, channel: hub.open(), tabId: 'a', claimWaitMs: 10 });
  const b = createSagyou({ store, channel: hub.open(), tabId: 'b', claimWaitMs: 10 });
  const [ra, rb] = await Promise.all([a.claim(), b.claim()]);
  assert.deepEqual([ra.あと, rb.あと], [false, true]);
  a.close(); b.close();
});

test('15 3 つ目のタブも あと。知らせが使えない(channel なし)ときは先として動き、書ける', async () => {
  const hub = makeHub();
  const store = createMemoryStore();
  const a = createSagyou({ store, channel: hub.open(), tabId: 'a', claimWaitMs: 10 });
  const b = createSagyou({ store, channel: hub.open(), tabId: 'b', claimWaitMs: 10 });
  const c = createSagyou({ store, channel: hub.open(), tabId: 'c', claimWaitMs: 10 });
  await a.claim(); await b.claim();
  assert.equal((await c.claim()).あと, true);
  a.close(); b.close(); c.close();
  const { s } = mk({ channel: null });
  const r = await s.claim();
  assert.equal(r.あと, false);
  assert.equal((await s.write({ サイト: site() })).ok, true);
});

test('16 close すると知らせの口が閉じる(本物の BroadcastChannel を残さない)', async () => {
  const hub = makeHub();
  const a = createSagyou({ store: createMemoryStore(), channel: hub.open(), tabId: 'a', claimWaitMs: 10 });
  assert.equal(hub.size(), 1);
  await a.claim();
  a.close();
  assert.equal(hub.size(), 0);
});

test('17 先のタブの返事が待ち時間に間に合わなくても、あとから届けば あと に直る(2 つとも先にならない)・書かない', async () => {
  const hub = makeHub();
  const store = createMemoryStore();
  const chA = hub.open();
  const a = createSagyou({ store, channel: chA, tabId: 'a', claimWaitMs: 10 });
  await a.claim();
  const orig = chA.onmessage;
  chA.onmessage = (ev) => setTimeout(() => orig(ev), 60); // 先のタブが忙しくて、返事が遅れる
  const b = createSagyou({ store, channel: hub.open(), tabId: 'b', claimWaitMs: 10 });
  const rb = await b.claim();
  assert.equal(rb.あと, false, '待ち時間の中では、返事が間に合わない');
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(b.isSecondTab(), true, '遅れて返事が届いたら あと に直る');
  const w = await b.write({ サイト: site() });
  assert.equal(w.ok, false);
  assert.equal(w.書かない, true);
  assert.equal(a.isSecondTab(), false);
  a.close(); b.close();
});
