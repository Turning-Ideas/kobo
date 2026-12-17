// 入れかえ W25 で、古い画面の試験(app・start・panels・checks-ui)から「残るファイル(server.mjs・lib/・shared/)の確かめ」だけを分けた物。
// 古い画面の部品(public/app.js の realApi など)には頼らず、本物のサーバーへ HTTP で直に送る。
// 実行: node --test tests/server-flow.test.mjs   (ブラウザなし。番号は空き番号 port 0。書き先は 出力/_tmp/ の下だけ)
//   1 作る → 保存 → 開く(番号が進む・古い番号は 409)  2 新しいサイトとして残す(絵も持ち越す)  3 opened で控えができる
//   4 名前の上限は 60(40 の古い上限が残っていない)  5 版 1 のサイトは開ける・保存し直すと版 2  6 こわれたサイトの行・控えから開く
//   7 下見と書き出しの返事の形  8 絵の取りこみ・隠す/戻す(撮影情報の知らせ)  9 lib/checks.mjs は shared の物を出す(1 行)
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { newSite, FORMAT_VERSION, LIMITS } from '../public/shared/model.mjs';
import { stampVersion } from '../public/v4/saver.mjs';
import { 気をつける事 } from '../public/shared/checks.mjs';
import * as viaLib from '../lib/checks.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `flow-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
let seq = 0;
after(() => { safeCleanTmp(TMP, { workDir: ROOT }); });

function call(port, method, p, { json, buf, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const data = json !== undefined ? Buffer.from(JSON.stringify(json)) : buf;
    const h = { Host: `127.0.0.1:${port}`, Origin: `http://127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin', ...headers };
    if (json !== undefined) h['Content-Type'] = 'application/json';
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: h }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const text = Buffer.concat(chunks).toString('utf8');
        let body = null;
        try { body = JSON.parse(text); } catch { body = null; }
        resolve({ ok: res.statusCode < 300, status: res.statusCode, body, text });
      });
    });
    r.on('error', reject);
    if (data !== undefined) r.write(data);
    r.end();
  });
}
async function withApp(fn) {
  const app = await start({ port: 0, outDir: path.join(TMP, `o${++seq}`), backupEveryMs: 0 });
  try { await fn(app, (m, p, o) => call(app.port, m, p, o)); } finally { await app.stop(); }
}
const create = async (c, name) => (await c('POST', '/api/sites', { json: { 名前: name } }));

const CRC_T = (() => { const t = []; for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
const crc32 = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC_T[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function tinyPng(extra = []) {
  const ch = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const body = Buffer.concat([Buffer.from(type, 'latin1'), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(body)); return Buffer.concat([len, body, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(2, 0); ihdr.writeUInt32BE(2, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), ch('IHDR', ihdr), ...extra.map(([t, d]) => ch(t, Buffer.from(d, 'latin1'))), ch('IDAT', zlib.deflateSync(Buffer.alloc(7 * 2, 0x7F))), ch('IEND', Buffer.alloc(0))]);
}

test('W25 流れ-1: 作る → 保存 → 開く で保存の番号が 2・古い番号は 409(今の番号つき)・一覧に 1 件', async () => {
  await withApp(async (app, c) => {
    const made = await create(c, 'つなぎの試験');
    assert.equal(made.status, 201);
    const s = made.body.サイト;
    assert.equal(s.保存の番号, 1);
    assert.equal(s.形の版, FORMAT_VERSION, '新しいサイトは新しい画面の版で作る');
    const edit = structuredClone(s);
    edit.ページ[0].中身.子.push({ id: 'e9', 種類: 'text', 中身: { 字: '足した', 見出しの段: 'p' } });
    const saved = await c('POST', `/api/sites/${s.id}/save`, { json: { 元の番号: s.保存の番号, サイト: edit } });
    assert.equal(saved.ok, true, saved.text);
    assert.equal(saved.body.保存の番号, 2);
    const opened = await c('GET', `/api/sites/${s.id}`);
    assert.equal(opened.body.サイト.保存の番号, 2);
    assert.equal(opened.body.サイト.ページ[0].中身.子[0].id, 'e9');
    const stale = await c('POST', `/api/sites/${s.id}/save`, { json: { 元の番号: 1, サイト: edit } });
    assert.equal(stale.status, 409);
    assert.equal(stale.body.今の番号, 2);
    assert.equal((await c('GET', '/api/sites')).body.サイト.length, 1);
  });
});

test('W25 流れ-2: 新しいサイトとして残す(save-as-new)。形も絵も持ち越し・元は変わらない・名前は 60 字の中', async () => {
  await withApp(async (app, c) => {
    const s = (await create(c, '元')).body.サイト;
    const up = await c('POST', `/api/sites/${s.id}/assets`, { buf: tinyPng(), headers: { 'Content-Type': 'image/png', 'X-File-Name': 'a.png' } });
    assert.equal(up.status, 201);
    const cur = (await c('GET', `/api/sites/${s.id}`)).body.サイト;
    assert.equal(cur.絵.length, 1);
    const tab = structuredClone(cur);
    tab.ページ[0].中身.子.push({ id: 'e9', 種類: 'text', 中身: { 字: 'このタブだけ', 見出しの段: 'p' } });
    const k = await c('POST', `/api/sites/${s.id}/save-as-new`, { json: { サイト: tab, 名前: 'あ'.repeat(LIMITS.名前字数 - 1) + '*' } });
    assert.equal(k.status, 201, k.text);
    assert.equal(k.body.写せなかった絵, 0);
    const n = (await c('GET', `/api/sites/${k.body.サイト.id}`)).body.サイト;
    assert.notEqual(n.id, s.id);
    assert.equal(n.ページ[0].中身.子[0].中身.字, 'このタブだけ');
    assert.equal(n.絵.length, 1, '新しいサイトにも絵がある');
    assert.ok(fs.existsSync(path.join(app.store.siteDir(n.id), '絵', n.絵[0].ファイル)), '絵のファイルも写っている');
    assert.equal((await c('GET', `/api/sites/${s.id}`)).body.サイト.ページ[0].中身.子.length, cur.ページ[0].中身.子.length, '元は変わらない');
  });
});

test('W25 流れ-3: opened を送ると控え(開いた時)ができる・控えの一覧', async () => {
  await withApp(async (app, c) => {
    const s = (await create(c, '控えの試験')).body.サイト;
    assert.equal((await c('POST', `/api/sites/${s.id}/opened`, { json: {} })).ok, true);
    const kinds = (await c('GET', `/api/sites/${s.id}/backups`)).body.控え.map((x) => x.種類);
    assert.ok(kinds.includes('開いた時'), kinds.join(','));
  });
});

test('W25 名前-1: サイトの名前の上限は 60(model の LIMITS)。40 字も 60 字も作れ、61 字は断る', async () => {
  assert.equal(LIMITS.名前字数, 60);
  await withApp(async (app, c) => {
    for (const n of [40, 60]) {
      const r = await create(c, 'あ'.repeat(n));
      assert.equal(r.status, 201, `${n} 字`);
      assert.equal(r.body.サイト.名前.length, n);
    }
    const bad = await create(c, 'あ'.repeat(61));
    assert.ok(bad.status >= 400 && bad.status < 500, `61 字は断る(${bad.status})`);
  });
});

test('W25 名前-2: 名前の上限 40 が、残ったファイル(public/・lib/・server.mjs。絵の名前の表示の 40 字切りは別の物なので見ない)に直書きで残っていない', () => {
  const files = [];
  const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (!['templates', 'kits', 'fixtures'].includes(e.name)) walk(p); } else if (/\.(js|mjs)$/.test(e.name)) files.push(p); } };
  walk(path.join(ROOT, 'public')); walk(path.join(ROOT, 'lib')); files.push(path.join(ROOT, 'server.mjs'));
  assert.ok(files.length > 20);
  for (const f of files) {
    const code = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
    assert.ok(!/SITE_NAME_MAX|nameMax\s*=\s*40|名前字数\s*[:=]\s*40|maxlength="40"/.test(code), `${path.relative(ROOT, f)} に名前の 40 が残っている`);
  }
});

test('W25 版-2: 版 1 のサイトは今までどおり開ける・保存し直すと版 2・版 1 のまま保存しても通る(古い道具の控え)', async () => {
  await withApp(async (app, c) => {
    const s = (await create(c, '古い版')).body.サイト;
    const file = app.store.siteFile(s.id);
    const text = fs.readFileSync(file, 'utf8');
    assert.ok(text.includes('"形の版": 2'), '新しいサイトは版 2 で書かれる');
    fs.writeFileSync(file, text.replace('"形の版": 2', '"形の版": 1')); // 第 3 版の道具が書いたサイトの形
    const o = await c('GET', `/api/sites/${s.id}`);
    assert.equal(o.status, 200, '版 1 は開ける');
    assert.equal(o.body.サイト.形の版, 1);
    const edit = stampVersion(o.body.サイト); // 新しい画面が保存で送る形(public/v4/saver.mjs)
    assert.equal(edit.形の版, 2);
    const sv = await c('POST', `/api/sites/${s.id}/save`, { json: { 元の番号: o.body.サイト.保存の番号, サイト: edit } });
    assert.equal(sv.status, 200, sv.text);
    assert.match(fs.readFileSync(file, 'utf8'), /"形の版": 2/);
    // 版 1 のまま送っても通る(サーバーは版を書きかえない)
    const again = (await c('GET', `/api/sites/${s.id}`)).body.サイト;
    const v1 = { ...again, 形の版: 1 };
    assert.equal((await c('POST', `/api/sites/${s.id}/save`, { json: { 元の番号: again.保存の番号, サイト: v1 } })).status, 200);
    // 新しい版(4)は断る(3 は開ける版になった。書き戻し 2 の 10-4)
    const cur = (await c('GET', `/api/sites/${s.id}`)).body.サイト;
    assert.equal((await c('POST', `/api/sites/${s.id}/save`, { json: { 元の番号: cur.保存の番号, サイト: { ...cur, 形の版: 4 } } })).status, 422);
  });
});

test('W25 版-3: newSite は FORMAT_VERSION(2)で作る', () => {
  assert.equal(newSite('x', { id: 'abcdefghij12', now: '2026-12-08T10:00:00+09:00' }).形の版, FORMAT_VERSION);
  assert.equal(FORMAT_VERSION, 2);
});

test('W25 流れ-4: こわれたサイトの行(開けません)と 422・控えから新しいサイトとして開く(元は変わらない)', async () => {
  await withApp(async (app, c) => {
    const a = (await create(c, '一つめ')).body.サイト;
    const b = (await create(c, '二つめ')).body.サイト;
    fs.writeFileSync(app.store.siteFile(b.id), '{こわれた');
    const l = (await c('GET', '/api/sites')).body;
    assert.equal(l.サイト.find((x) => x.id === a.id).開ける, true);
    const ng = l.サイト.find((x) => x.id === b.id);
    assert.equal(ng.開ける, false);
    assert.ok(ng.理由);
    assert.ok(Array.isArray(l.控えの知らせ));
    const o = await c('GET', `/api/sites/${b.id}`);
    assert.equal(o.status, 422);
    assert.equal(o.body.控えから開く, true);

    const edit = structuredClone(a);
    edit.ページ[0].中身.子.push({ id: 'e9', 種類: 'text', 中身: { 字: '控えに入る字', 見出しの段: 'p' } });
    assert.equal((await c('POST', `/api/sites/${a.id}/save`, { json: { 元の番号: a.保存の番号, サイト: edit } })).ok, true);
    await c('POST', `/api/sites/${a.id}/opened`, { json: {} });
    const before = fs.readFileSync(app.store.siteFile(a.id), 'utf8');
    const list = (await c('GET', `/api/sites/${a.id}/backups`)).body;
    const first = list.控え.find((x) => x.開ける);
    const made = await c('POST', `/api/sites/${a.id}/backups/${encodeURIComponent(first.名前)}/open-as-new`, { json: {} });
    assert.equal(made.status, 201, made.text);
    assert.match(made.body.サイト.名前, /一つめ.*の控え/);
    assert.equal(fs.readFileSync(app.store.siteFile(a.id), 'utf8'), before, '元の site.json は 1 バイトも変わらない');
    assert.equal((await c('POST', `/api/sites/${a.id}/backups/zzz/open-as-new`, { json: {} })).ok, false);
    assert.equal((await c('POST', `/api/sites/${a.id}/backups/${encodeURIComponent('../../x')}/open-as-new`, { json: {} })).ok, false);
  });
});

test('W25 流れ-5: 下見と書き出しの返事の形(新しい画面が読む名前)。書き出しは控えも取る', async () => {
  await withApp(async (app, c) => {
    const s = (await create(c, '出す')).body.サイト;
    const p = await c('POST', `/api/sites/${s.id}/preview`, { json: {} });
    assert.equal(p.ok, true, p.text);
    assert.match(p.body.見る道, new RegExp(`^/preview/${s.id}/`));
    assert.equal(typeof p.body.ページ数, 'number');
    assert.ok(Array.isArray(p.body.知らせ));
    const e = await c('POST', `/api/sites/${s.id}/export`, { json: {} });
    assert.equal(e.ok, true, e.text);
    assert.equal(e.body.出力先, `出力/書き出し/${s.id}`);
    assert.equal(e.body.ページ数, 1);
    assert.ok(e.body.ファイル.includes('index.html'));
    assert.ok(Array.isArray(e.body.残っているファイル));
    assert.ok(fs.existsSync(path.join(app.store.outDir, '書き出し', s.id, 'index.html')));
    assert.equal((await c('POST', '/api/sites/zzzzzzzzzzzz/export', { json: {} })).ok, false);
  });
});

test('W25 流れ-6: 絵の取りこみ(撮影情報を外した数)・断り(SVG・大きすぎる)・隠す/戻す・小さい絵が出る', async () => {
  await withApp(async (app, c) => {
    const s = (await create(c, '絵の試験')).body.サイト;
    const up = (buf, name, type = 'image/png') => c('POST', `/api/sites/${s.id}/assets`, { buf, headers: { 'Content-Type': type, 'X-File-Name': encodeURIComponent(name) } });
    const ok = await up(tinyPng([['tEXt', 'Comment\0にせの撮影情報'], ['tEXt', 'Software\0x']]), 'みせ.png');
    assert.equal(ok.status, 201, ok.text);
    assert.ok(ok.body.外した数 >= 1);
    assert.equal(ok.body.絵の一覧.length, 1);
    assert.equal((await up(tinyPng(), 'ふつう.png')).body.絵の一覧.length, 2);
    const svg = await up(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), 'a.svg', 'image/svg+xml');
    assert.equal(svg.ok, false);
    const big = await c('POST', `/api/sites/${s.id}/assets`, { buf: Buffer.alloc(LIMITS.絵1つ + 1), headers: { 'Content-Type': 'image/png' } });
    assert.equal(big.status, 413);
    const aid = ok.body.絵.id;
    const hid = await c('POST', `/api/sites/${s.id}/assets/${aid}/hide`, { json: { 隠す: true } });
    assert.equal(hid.ok, true);
    assert.equal(hid.body.絵の一覧.find((a) => a.id === aid).隠す, true);
    assert.equal((await c('POST', `/api/sites/${s.id}/assets/${aid}/hide`, { json: { 隠す: false } })).body.絵の一覧.find((a) => a.id === aid).隠す, false);
    assert.equal((await c('POST', `/api/sites/${s.id}/assets/zzzz/hide`, { json: { 隠す: true } })).status, 404);
    assert.equal((await c('GET', ok.body.見る道)).status, 200, '小さい絵が本当に出る');
  });
});

test('W25 部品: lib/checks.mjs は public/shared/checks.mjs の物を出す(1 行)', () => {
  assert.equal(viaLib.気をつける事, 気をつける事);
  const src = fs.readFileSync(path.join(ROOT, 'lib', 'checks.mjs'), 'utf8');
  assert.equal(src.split('\n').filter((l) => l.trim() && !l.trim().startsWith('//')).length, 1);
});
