// 単位 5: サーバーと保存の自動試験(U5-1〜U5-8 と、前のミスに戻したら落ちる物)。
// 動かし方: node --test tests/server.test.mjs   ブラウザは使わない(Node から送る)。
// 番号は空いている物を自動で取る(8830 そのものは使わない)。書き先は 出力/_tmp/ の下だけ。終わったら一時のフォルダは safeCleanTmp で掃除する。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { start, startOrExplain, DEFAULT_PORT, CANVAS_CSP, SAVE_LIMIT, PREVIEW_CSP } from '../server.mjs';
import { isSiteId, createStore, MAX_SITE_FILE } from '../lib/store.mjs';
import { DEFAULT_CSP } from '../lib/mamori.mjs';
import { safeCleanTmp, IN_REPO } from './_片づけ.mjs';
import { newElement } from '../public/shared/model.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `server-${process.pid}`);
const FIX = path.join(ROOT, 'tests', 'fixtures', 'public');
fs.mkdirSync(TMP, { recursive: true });
let seq = 0;
const newOut = () => path.join(TMP, `o${++seq}`);
after(() => { safeCleanTmp(TMP, { workDir: ROOT }); });

function req(port, { method = 'GET', path: p = '/', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    p = p.replace(/[^\x21-\x7e]/g, (c) => encodeURIComponent(c)); // 日本語の字だけ %XX にする(%2e などはそのまま)
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: { Host: `127.0.0.1:${port}`, ...headers } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => { const buf = Buffer.concat(chunks); resolve({ status: res.statusCode, headers: res.headers, buf, body: buf.toString('utf8') }); });
    });
    r.on('error', reject);
    if (body !== undefined) r.write(body);
    r.end();
  });
}
const post = (port, p, obj, extra = {}) => req(port, {
  method: 'POST', path: p, body: typeof obj === 'string' ? obj : JSON.stringify(obj),
  headers: { 'Content-Type': 'application/json', Origin: `http://127.0.0.1:${port}`, 'Sec-Fetch-Site': 'same-origin', ...extra },
});
const get = (port, p, headers = {}) => req(port, { path: p, headers });
const json = (r) => JSON.parse(r.body);

// フォルダの指紋(道と中身)。無ければ ''
function fingerprint(dir) {
  const rows = [];
  const walk = (d, rel) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) { rows.push(`D ${r}`); walk(path.join(d, e.name), r); }
      else rows.push(`F ${r} ${crypto.createHash('sha256').update(fs.readFileSync(path.join(d, e.name))).digest('hex')}`);
    }
  };
  if (fs.existsSync(dir)) walk(dir, '');
  return rows.join('\n');
}

async function withApp(fn, opts = {}) {
  const outDir = opts.outDir ?? newOut();
  const app = await start({ port: 0, outDir, publicDir: FIX, ...opts });
  try { await fn(app, outDir); } finally { await app.stop(); }
}
const siteFile = (outDir, id) => path.join(outDir, 'サイト', id, 'site.json');

test('U5-1: 待ち受けは 127.0.0.1 だけ・既定の番号は 8830・ふさがっていたら別の番号にせず止まる', async () => {
  assert.equal(DEFAULT_PORT, 8830);
  await withApp(async (app) => {
    assert.equal(app.address.address, '127.0.0.1');
    assert.equal(app.address.family, 'IPv4');
  });
  // ふさがった番号で始めると、別の番号にならず止まって、文を返す
  const busy = http.createServer();
  await new Promise((r) => busy.listen(0, '127.0.0.1', r));
  const used = busy.address().port;
  try {
    const r = await startOrExplain({ port: used, outDir: newOut(), publicDir: FIX });
    assert.equal(r.ok, false);
    assert.equal(r.message, `${used} が使われています。止まります(ほかの物は止めません)。`);
    assert.equal(busy.address().port, used);
  } finally { await new Promise((r) => busy.close(r)); }
});

test('U5-2: 新しく作る・一覧・開く・保存 → 開き直すと中身が同じ', async () => {
  await withApp(async (app, out) => {
    const c = await post(app.port, '/api/sites', { 名前: '喫茶店のサイト' });
    assert.equal(c.status, 201);
    const created = json(c).サイト;
    assert.ok(isSiteId(created.id));
    assert.equal(created.名前, '喫茶店のサイト');
    assert.equal(created.保存の番号, 1);

    const list = json(await get(app.port, '/api/sites')).サイト;
    assert.deepEqual(list.map((x) => [x.id, x.開ける, x.名前]), [[created.id, true, '喫茶店のサイト']]);

    const opened = json(await get(app.port, `/api/sites/${created.id}`)).サイト;
    assert.deepEqual(opened, created);

    const edit = structuredClone(opened);
    edit.名前 = '直した名前';
    edit.ページ[0].中身.子.push(newElement(edit, 'text'));
    const s = await post(app.port, `/api/sites/${created.id}/save`, { 元の番号: opened.保存の番号, サイト: edit });
    assert.equal(s.status, 200);
    assert.equal(json(s).保存の番号, 2);

    const again = json(await get(app.port, `/api/sites/${created.id}`)).サイト;
    assert.equal(again.保存の番号, 2);
    assert.equal(again.作った日時, created.作った日時);
    const { 保存した日時: _a, 保存の番号: _b, ...a } = again;
    const { 保存した日時: _c, 保存の番号: _d, ...e } = edit;
    assert.deepEqual(a, e); // 保存して開き直すと、サーバーが決める 2 欄のほかは同じ(差 0)
    // 書いたのは 出力/サイト/<id>/site.json だけ
    assert.deepEqual(fs.readdirSync(out), ['サイト']);
    // 書いたのは site.json と、保存の前に取る控え(単位 6)だけ
    assert.deepEqual(fs.readdirSync(path.join(out, 'サイト', created.id)).sort(), ['site.json', '控え']);
  });
});

test('U5-3: GET を 20 回送っても 出力/ の指紋が同じ(あちこちの道を読む)', async () => {
  await withApp(async (app, out) => {
    const id = json(await post(app.port, '/api/sites', { 名前: 'a' })).サイト.id;
    fs.mkdirSync(path.join(out, 'サイト', id, '絵'), { recursive: true });
    fs.writeFileSync(path.join(out, 'サイト', id, '絵', 'a1.png'), Buffer.from([1, 2, 3]));
    fs.mkdirSync(path.join(out, '下見', id), { recursive: true });
    fs.writeFileSync(path.join(out, '下見', id, 'index.html'), '<p>下見</p>');
    const before = fingerprint(out);
    const paths = ['/api/sites', `/api/sites/${id}`, `/api/sites/${id}/backups`, '/api/sites/zzzzzzzzzzzz', '/api/sites/nodir0000000', '/', '/app.js', '/canvas.html',
      `/site-img/${id}/a1.png`, `/preview/${id}/`, '/missing', '/shared/model.mjs'];
    for (let i = 0; i < 20; i++) await get(app.port, paths[i % paths.length]);
    for (const p of paths) await get(app.port, p);
    assert.equal(fingerprint(out), before);
    // まだ無い id を GET しても、フォルダは作られない
    assert.equal(fs.existsSync(path.join(out, 'サイト', 'nodir0000000')), false);
  });
});

test('U5-4: Origin が null・よそのサイト・なしの POST は 3 つとも 403 で、書かれたファイルは 0', async () => {
  await withApp(async (app, out) => {
    const id = json(await post(app.port, '/api/sites', { 名前: 'a' })).サイト.id;
    const site = json(await get(app.port, `/api/sites/${id}`)).サイト;
    const before = fingerprint(out);
    for (const origin of ['null', 'http://evil.example', undefined]) {
      for (const [p, body] of [['/api/sites', { 名前: 'x' }], [`/api/sites/${id}/save`, { 元の番号: 1, サイト: { ...site, 名前: 'のっとり' } }]]) {
        const h = { 'Content-Type': 'application/json', 'Sec-Fetch-Site': 'cross-site' };
        if (origin !== undefined) h.Origin = origin;
        const r = await req(app.port, { method: 'POST', path: p, headers: h, body: JSON.stringify(body) });
        assert.equal(r.status, 403, `${origin} ${p}`);
      }
    }
    assert.equal(fingerprint(out), before);
  });
});

test('U5-5: こわれた site.json は開かず・上書きもしない。一覧には「開けません」と理由が出る', async () => {
  await withApp(async (app, out) => {
    const id = json(await post(app.port, '/api/sites', { 名前: 'a' })).サイト.id;
    const good = json(await get(app.port, `/api/sites/${id}`)).サイト;
    const file = siteFile(out, id);
    const original = fs.readFileSync(file, 'utf8');
    for (const broken of [original.slice(0, -5), original.replace('"形の版": 2', '"形の版": 2,\n  "知らない名前": 1'), original.replace('"形の版": 2', '"形の版": 99')]) {
      fs.writeFileSync(file, broken);
      const o = await get(app.port, `/api/sites/${id}`);
      assert.equal(o.status, 422);
      assert.equal(json(o).控えから開く, true);
      const l = json(await get(app.port, '/api/sites')).サイト[0];
      assert.equal(l.開ける, false);
      assert.match(l.理由, /./);
      const s = await post(app.port, `/api/sites/${id}/save`, { 元の番号: 1, サイト: { ...good, 名前: '上書き' } });
      assert.equal(s.status, 422);
      assert.equal(fs.readFileSync(file, 'utf8'), broken); // 1 字も変わらない
      assert.deepEqual(fs.readdirSync(path.dirname(file)), ['site.json']); // 一時のファイルも残らない
    }
    assert.equal(json(await get(app.port, '/api/sites/nodir0000000')).ok, false);
  });
});

test('U5-6: 古い保存の番号の保存は 409 で断り、site.json は同じ(2 つのタブ)', async () => {
  await withApp(async (app, out) => {
    const id = json(await post(app.port, '/api/sites', { 名前: 'a' })).サイト.id;
    const tab1 = json(await get(app.port, `/api/sites/${id}`)).サイト;
    const tab2 = structuredClone(tab1);
    tab1.名前 = '先のタブ';
    assert.equal((await post(app.port, `/api/sites/${id}/save`, { 元の番号: 1, サイト: tab1 })).status, 200);
    const file = siteFile(out, id);
    const after1 = fs.readFileSync(file, 'utf8');
    tab2.名前 = '後のタブ';
    const r = await post(app.port, `/api/sites/${id}/save`, { 元の番号: 1, サイト: tab2 });
    assert.equal(r.status, 409);
    assert.equal(json(r).今の番号, 2);
    assert.equal(fs.readFileSync(file, 'utf8'), after1);
    // 先の番号(未来)も断る
    assert.equal((await post(app.port, `/api/sites/${id}/save`, { 元の番号: 5, サイト: tab2 })).status, 409);
    assert.equal(fs.readFileSync(file, 'utf8'), after1);
  });
});

// 入れかえ W25: 「/」は新しい画面(/v4/)へ送る。古い道 /?site=<id> も同じサイトを新しい画面で開く。札は既定のまま
test('W25-1: / と /index.html は /v4/ へ(302)・古い道 /?site=<id> は同じサイトの /v4/?site=<id> へ・変な query は作り直す・札は既定のまま', async () => {
  await withApp(async (app) => {
    for (const [from, to] of [
      ['/', '/v4/'], ['/index.html', '/v4/'], ['/?site=abc123def456', '/v4/?site=abc123def456'],
      ['/index.html?site=abc123def456&view=1', '/v4/?site=abc123def456&view=1'],
      ['/?site=%0d%0aX-A:1', '/v4/?site=%0D%0AX-A%3A1'], ['/?x=//evil.example/', '/v4/?x=%2F%2Fevil.example%2F'],
    ]) {
      const r = await get(app.port, from);
      assert.equal(r.status, 302, from);
      assert.equal(r.headers.location, to, from);
      assert.ok(r.headers.location.startsWith('/v4/'), '行き先は /v4/ だけ(外の相手へ送らない)');
      assert.equal(r.headers['content-security-policy'], DEFAULT_CSP, from);
      assert.equal(r.headers['cache-control'], 'no-store', from);
    }
    // POST は今までどおり 405(送り先に変えない)
    assert.equal((await post(app.port, '/', {})).status, 405);
  });
});

test('W25-2: 本物の public/ で、送り先 /v4/ が出る・古い画面のファイルはもう配らない(古い画面_第3版/ へ移した)', async () => {
  await withApp(async (app) => {
    const v = await get(app.port, '/v4/?site=abc123def456');
    assert.equal(v.status, 200);
    assert.match(v.body, /id="v4-root"/);
    assert.equal((await get(app.port, '/v4/app.js')).status, 200);
    assert.equal((await get(app.port, '/history.js')).status, 200, '新しい画面が読む物は残っている');
    assert.equal((await get(app.port, '/canvas.html')).status, 200);
    for (const gone of ['/app.js', '/tree.js', '/props.js', '/start.js', '/editor.css', '/panels.css', '/props.css', '/checks.css', '/checks.js', '/motion-panel.js', '/assets-panel.js']) {
      assert.equal((await get(app.port, gone)).status, 404, gone);
    }
    assert.ok(!fs.existsSync(path.join(ROOT, 'public', 'index.html')), 'public/index.html は古い画面の物だったので移した');
    // 古い画面_第3版/ は 2026-12-17 に、工房のフォルダの外へ移した(持ち主の指示)。工房のフォルダには、もう無い
    assert.ok(!fs.existsSync(path.join(ROOT, '古い画面_第3版')), '古い画面_第3版/ は いらないファイル/ へ移した');
    assert.equal((await get(app.port, '/古い画面_第3版/public/app.js')).status, 404, '古い画面_第3版/ は配らない');
  }, { publicDir: path.join(ROOT, 'public') });
});

const DEFAULT_PATHS = ['/', '/index.html', '/app.js', '/canvas.html?x', '/canvas.html/x'];
test('U5-7: canvas.html の完全一致のほかの道は、札と X-Frame-Options が守りの部品の既定のまま(frame-src なし)', async () => {
  await withApp(async (app) => {
    for (const p of DEFAULT_PATHS) {
      const r = await get(app.port, p);
      assert.equal(r.headers['content-security-policy'], DEFAULT_CSP, p);
      assert.equal(r.headers['x-frame-options'], 'DENY', p);
      assert.doesNotMatch(r.headers['content-security-policy'], /frame-src/, p);
      assert.match(r.headers['content-security-policy'], /frame-ancestors 'none'/, p);
      assert.equal(r.headers['cache-control'], 'no-store', p);
    }
    // 道具の画面(/)と、窓の JS を単独で読む道・窓の型の別名は、窓の札にならない
    assert.equal((await get(app.port, '/canvas-agent.js')).status, 404);
    assert.equal((await get(app.port, '/canvas.html?x')).status, 404);
  });
});

test('U5-8: canvas.html の札・SAMEORIGIN・no-store が 4-6 のとおり・nonce は返事ごとに違う・窓の JS は nonce つきで中に入る', async () => {
  await withApp(async (app) => {
    const a = await get(app.port, '/canvas.html');
    const b = await get(app.port, '/canvas.html');
    assert.equal(a.status, 200);
    const nonceOf = (r) => /script-src 'nonce-([A-Za-z0-9+/=]+)'/.exec(r.headers['content-security-policy'])[1];
    const na = nonceOf(a), nb = nonceOf(b);
    assert.notEqual(na, nb);
    assert.equal(Buffer.from(na, 'base64').length, 16);
    assert.equal(a.headers['content-security-policy'], CANVAS_CSP.replace('@N', na));
    assert.equal(a.headers['content-security-policy'],
      `default-src 'none'; script-src 'nonce-${na}'; style-src 'self'; img-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts`);
    assert.equal(a.headers['x-frame-options'], 'SAMEORIGIN');
    assert.equal(a.headers['cache-control'], 'no-store');
    assert.doesNotMatch(a.body, /<script[^>]*\ssrc=/i);
    assert.equal((a.body.match(/<script/gi) || []).length, 1);
    assert.ok(a.body.includes(`<script nonce="${na}">`));
    assert.ok(a.body.includes('// fixture agent'));
    assert.ok(a.body.includes(`"http://127.0.0.1:${app.port}"`)); // 親の出どころが差しこまれる
    assert.ok(!a.body.includes('__PARENT_ORIGIN__'));
    assert.ok(!b.body.includes(na));
  });
});

test('U5-8: 元の窓の JS に </script か <!-- があると、返事 0(中身も出ない)', async () => {
  for (const bad of ['var s = "</script><img src=x onerror=alert(1)>";', 'var s = "</SCRIPT >";', 'var s = "<!--";']) {
    const pub = path.join(newOut(), 'public');
    fs.cpSync(FIX, pub, { recursive: true });
    fs.writeFileSync(path.join(pub, 'canvas-agent.js'), bad);
    const logs = [];
    const app = await start({ port: 0, outDir: newOut(), publicDir: pub, log: (m) => logs.push(m) }).catch((e) => { throw e; });
    try {
      const r = await get(app.port, '/canvas.html');
      assert.equal(r.status, 500, bad);
      assert.equal(r.body, 'server error');
      assert.ok(!r.body.includes('onerror'));
      assert.equal(r.headers['content-security-policy'], DEFAULT_CSP); // 窓の札は付かない
    } finally { await app.stop(); }
  }
});

test('保存: 形の確かめを通らない物・id 違い・大きすぎる・JSON でない物は断り、ファイルは同じ', async () => {
  await withApp(async (app, out) => {
    const id = json(await post(app.port, '/api/sites', { 名前: 'a' })).サイト.id;
    const site = json(await get(app.port, `/api/sites/${id}`)).サイト;
    const file = siteFile(out, id);
    const original = fs.readFileSync(file, 'utf8');
    const save = (body, extra) => post(app.port, `/api/sites/${id}/save`, body, extra);

    const evil = structuredClone(site);
    evil.ページ[0].中身.見た目 = { pc: { 背景: 'url(http://evil.example/x)' } };
    const evilRes = await save({ 元の番号: 1, サイト: evil });
    assert.equal(evilRes.status, 400);
    assert.ok(json(evilRes).errors.some((e) => /背景/.test(e.場所)));
    const unknown = structuredClone(site); unknown.おまけ = 1;
    assert.equal((await save({ 元の番号: 1, サイト: unknown })).status, 400);
    assert.equal((await save({ 元の番号: 1, サイト: { ...site, id: 'aaaaaaaaaaaa' } })).status, 400);
    assert.equal((await save({ 元の番号: '1', サイト: site })).status, 400);
    assert.equal((await save({ 元の番号: 1 })).status, 400);
    assert.equal((await save({ 元の番号: 1, サイト: { ...site, 形の版: 4 } })).status, 422); // 書き戻し 2 の 10-4: 版 3 は開ける版になった。知らない版は 4 から
    assert.equal((await save('{こわれた')).status, 400);
    assert.equal((await save({ 元の番号: 1, サイト: site }, { 'Content-Type': 'text/plain' })).status, 415);
    const huge = await save({ 元の番号: 1, サイト: { ...site, 名前: 'x'.repeat(SAVE_LIMIT + 10) } });
    assert.equal(huge.status, 413);
    assert.equal(fs.readFileSync(file, 'utf8'), original);
    assert.deepEqual(fs.readdirSync(path.dirname(file)).sort(), ['site.json', '控え']); // 保存の前の控えだけが増える(一時のファイルは残らない)
  });
});

test('保存: サーバーが決める欄(作った日時・保存の番号・絵)は、画面が送っても変えられない', async () => {
  await withApp(async (app, out) => {
    const id = json(await post(app.port, '/api/sites', { 名前: 'a' })).サイト.id;
    const site = json(await get(app.port, `/api/sites/${id}`)).サイト;
    const tricky = { ...site, 作った日時: '2000-01-01T00:00:00Z', 保存の番号: 999, 絵: [{ id: 'a1', ファイル: 'a1.png', 種類: 'image/png', 横: 1, 縦: 1, バイト: 3, 元の名前: 'x.png', 隠す: false, 向き: 1 }] };
    const r = json(await post(app.port, `/api/sites/${id}/save`, { 元の番号: 1, サイト: tricky }));
    assert.equal(r.ok, true);
    assert.equal(r.サイト.保存の番号, 2);
    assert.equal(r.サイト.作った日時, site.作った日時);
    assert.deepEqual(r.サイト.絵, []);
  });
});

test('書き先: 出力/サイト/<id>/ の中だけ。人が入れた名前は道に使わない・形の違う id は断る', async () => {
  await withApp(async (app, out) => {
    const r = await post(app.port, '/api/sites', { 名前: '../../わるい名前/..\\x' });
    const id = json(r).サイト.id;
    assert.deepEqual(fs.readdirSync(out), ['サイト']);
    assert.deepEqual(fs.readdirSync(path.join(out, 'サイト')), [id]);
    const before = fingerprint(out);
    for (const bad of ['..', '%2e%2e', 'AAAAAAAAAAAA', 'a'.repeat(13), 'abc', '..%2f..%2f出力']) {
      assert.equal((await get(app.port, `/api/sites/${bad}`)).status, 404, bad);
      assert.equal((await post(app.port, `/api/sites/${bad}/save`, { 元の番号: 1, サイト: {} })).status, 404, bad);
    }
    assert.equal(fingerprint(out), before);
    assert.equal(fs.existsSync(path.join(ROOT, '出力', 'サイト', 'わるい名前')), false);
  });
});

test('口の名前のほかは 404 で、何も書かない(絵・下見の口は tests/assets-api.test.mjs と tests/preview.test.mjs で確かめる)', async () => {
  await withApp(async (app, out) => {
    const id = json(await post(app.port, '/api/sites', { 名前: 'a' })).サイト.id;
    const before = fingerprint(out);
    for (const p of ['ほかの口', 'assets/a1/show', 'assets/a1', 'previews', 'preview/x', 'assets/a1/hide/x']) {
      assert.equal((await post(app.port, `/api/sites/${id}/${p}`, {})).status, 404, p);
    }
    assert.equal(fingerprint(out), before);
  });
});

test('ファイルを出す口: 絵は 出力/サイト/<id>/絵/ だけ・下見は 出力/下見/<id>/ だけ・public/ のほかは出さない', async () => {
  await withApp(async (app, out) => {
    const id = json(await post(app.port, '/api/sites', { 名前: 'a' })).サイト.id;
    fs.mkdirSync(path.join(out, 'サイト', id, '絵'), { recursive: true });
    fs.writeFileSync(path.join(out, 'サイト', id, '絵', 'a1.png'), Buffer.from([137, 80, 78, 71]));
    fs.writeFileSync(path.join(out, 'サイト', id, '絵', 'note.txt'), 'x');
    fs.mkdirSync(path.join(out, '下見', id), { recursive: true });
    fs.writeFileSync(path.join(out, '下見', id, 'index.html'), '<p>下見</p>');
    fs.writeFileSync(path.join(out, '下見', 'secret.html'), 'ひみつ');

    const img = await get(app.port, `/site-img/${id}/a1.png`);
    assert.equal(img.status, 200);
    assert.equal(img.headers['content-type'], 'image/png');
    assert.deepEqual([...img.buf], [137, 80, 78, 71]);
    assert.equal((await get(app.port, `/site-img/${id}/note.txt`)).status, 404); // 絵でない物
    assert.equal((await get(app.port, `/site-img/${id}/..%2Fsite.json`)).status, 404); // 1 つ上の site.json
    assert.equal((await get(app.port, `/site-img/${id}/%2e%2e/site.json`)).status, 404);
    assert.equal((await get(app.port, `/site-img/zzzzzzzzzzzz/a1.png`)).status, 404);

    const pv = await get(app.port, `/preview/${id}/`);
    assert.equal(pv.status, 200);
    assert.equal(pv.body, '<p>下見</p>');
    assert.equal((await get(app.port, `/preview/${id}/../secret.html`)).status, 404);
    assert.equal((await get(app.port, `/preview/${id}/%2e%2e/secret.html`)).status, 404);
    assert.equal((await get(app.port, `/preview/${id}/..%2f..%2fサイト/${id}/site.json`)).status, 404);

    // public/ のほか(出力・設計書・サーバー本体・隠しファイル)は出ない
    for (const p of ['/%2e%2e/server.mjs', '/..%2fserver.mjs', '/出力/サイト/' + id + '/site.json', '/%2e%2e/%2e%2e/設計書.md', '/.env']) {
      assert.equal((await get(app.port, p)).status, 404, p);
    }
    assert.equal((await get(app.port, '/shared/model.mjs')).status, 200);
  });
});

test('守りの部品のまま: エラーの中身は見せない・GET 以外の頼みを道具の画面の道に送ると 405', async () => {
  await withApp(async (app, out) => {
    const id = json(await post(app.port, '/api/sites', { 名前: 'a' })).サイト.id;
    fs.writeFileSync(siteFile(out, id), '{');
    const r = await get(app.port, `/api/sites/${id}`);
    assert.doesNotMatch(r.body, /site\.json|出力|Users|stack|at /);
    assert.equal((await post(app.port, '/app.js', {})).status, 405);
  });
});

test('控えの口(単位 6): 一覧は読むだけで書かない・開いた知らせと保存で控えができ・控えから新しいサイトを開ける・形の違う名前は断る', async () => {
  await withApp(async (app, out) => {
    const id = json(await post(app.port, '/api/sites', { 名前: 'a' })).サイト.id;
    const before = fingerprint(out);
    const l0 = await get(app.port, `/api/sites/${id}/backups`);
    assert.equal(l0.status, 200);
    assert.deepEqual(json(l0).控え, []);
    assert.equal(fingerprint(out), before); // GET は書かない
    assert.equal((await post(app.port, `/api/sites/${id}/opened`, {})).status, 200);
    const l1 = json(await get(app.port, `/api/sites/${id}/backups`));
    assert.deepEqual(l1.控え.map((x) => x.種類).sort(), ['その日の最初', '開いた時']);
    const site = json(await get(app.port, `/api/sites/${id}`)).サイト;
    const file = siteFile(out, id);
    const orig = fs.readFileSync(file, 'utf8');
    const roll = l1.控え.find((x) => x.種類 === '開いた時').名前;
    const r = await post(app.port, `/api/sites/${id}/backups/${roll}/open-as-new`, {});
    assert.equal(r.status, 201);
    const nid = json(r).サイト.id;
    assert.notEqual(nid, id);
    assert.equal(fs.readFileSync(file, 'utf8'), orig);
    assert.ok(site && fs.existsSync(siteFile(out, nid)));
    for (const bad of ['01', 'r31', 'r00', '..', 'd2026-1-1', 'zzz']) {
      assert.equal((await post(app.port, `/api/sites/${id}/backups/${bad}/open-as-new`, {})).status, 404, bad);
    }
    assert.equal((await post(app.port, '/api/sites/zzzzzzzzzzzz/opened', {})).status, 404);
    // 保存の前に、まだ控えが無いサイトなら、保存前の形の控えを 1 つ取る
    const id2 = json(await post(app.port, '/api/sites', { 名前: 'b' })).サイト.id;
    const s2 = json(await get(app.port, `/api/sites/${id2}`)).サイト;
    await post(app.port, `/api/sites/${id2}/save`, { 元の番号: 1, サイト: { ...s2, 名前: 'b2' } });
    const l2 = json(await get(app.port, `/api/sites/${id2}/backups`)).控え;
    assert.ok(l2.some((x) => x.種類 === '開いた時'));
  }, { backupEveryMs: 0 });
});

// ---- 安全点検の直し(S1・S2・S4)とコード点検 C8 ----
test('S1: 道を 2 回デコードする抜け道(%252D・/./・%252E)でも、窓の JS は単独で返らず、窓の型に札なしで返らない。ふつうの /canvas.html は今までどおり', async () => {
  await withApp(async (app) => {
    for (const p of ['/canvas%252Dagent.js', '/./canvas-agent.js', '/canvas%252Eagent.js', '/CANVAS%252Dagent.js', '/canvas%252Ehtml', '/./canvas.html', '/x/../canvas.html', '/%2e/canvas-agent.js']) {
      const r = await get(app.port, p);
      assert.equal(r.status, 404, p);
      assert.ok(!r.body.includes('// fixture agent'), `${p}: 窓の JS の中身が出ない`);
      assert.ok(!r.body.includes('<div id="root">'), `${p}: 窓の型が札なしで出ない`);
    }
    const ok = await get(app.port, '/canvas.html');
    assert.equal(ok.status, 200);
    assert.match(ok.headers['content-security-policy'], /^default-src 'none'; script-src 'nonce-/);
    assert.equal(ok.headers['x-frame-options'], 'SAMEORIGIN');
    assert.equal(ok.headers['cache-control'], 'no-store');
    assert.match(ok.body, /<script nonce="[^"]+">/);
    assert.equal((await get(app.port, '/app.js')).status, 200); // ほかの画面のファイルは出る
  });
});

test('S2: 下見(/preview/)の札に sandbox allow-scripts が付く・.json は出さない・html と css は出る', async () => {
  const outDir = newOut();
  const id = 'abcdefghijkl';
  const dir = path.join(outDir, '下見', id);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'index.html'), '<p>下見</p>');
  fs.writeFileSync(path.join(dir, 'style.css'), 'p{color:red}');
  fs.writeFileSync(path.join(dir, 'data.json'), '{"a":1}');
  await withApp(async (app) => {
    for (const p of [`/preview/${id}/`, `/preview/${id}/index.html`, `/preview/${id}/style.css`]) {
      const r = await get(app.port, p);
      assert.equal(r.status, 200, p);
      assert.equal(r.headers['content-security-policy'], PREVIEW_CSP, p);
      assert.match(r.headers['content-security-policy'], /(^|; )sandbox allow-scripts$/, p);
      assert.equal(r.headers['content-security-policy'].startsWith(DEFAULT_CSP), true, '既定の札はそのまま');
    }
    assert.equal((await get(app.port, `/preview/${id}/data.json`)).status, 404);
    // 道具の画面のほうは、これまでどおり sandbox なし
    assert.doesNotMatch((await get(app.port, '/app.js')).headers['content-security-policy'], /sandbox/);
  }, { outDir });
});

test('S4: 書く site.json が開く時の上限を超える時は、字下げなしで書く。それでも超えるなら断って、元のファイルはそのまま', () => {
  const outDir = newOut();
  // 上限を小さくした store で見る(本物の上限は 20MB。同じ道を通る)
  const probe = createStore({ outDir: newOut() });
  const s0 = probe.createSite('あ').site;
  const indented = Buffer.byteLength(JSON.stringify(s0, null, 2)) + 1;
  const compact = Buffer.byteLength(JSON.stringify(s0)) + 1;
  assert.ok(compact < indented);
  const limit = Math.floor((indented + compact) / 2); // 字下げつきは超え、字下げなしなら収まる
  const store = createStore({ outDir, maxSiteFile: limit });
  const made = store.createSite('あ');
  assert.equal(made.ok, true);
  const id = made.site.id;
  const file = store.siteFile(id);
  assert.ok(!fs.readFileSync(file, 'utf8').includes('\n  "'), '字下げなしで書かれた');
  assert.ok(fs.statSync(file).size <= limit);
  assert.equal(store.openSite(id).ok, true, '書いたあと、開ける');
  // 字下げなしでも超える(名前を長くして上限を超えさせる)→ 断る
  const tight = createStore({ outDir, maxSiteFile: fs.statSync(file).size + 5 });
  const cur = tight.openSite(id).site;
  const before = fs.readFileSync(file, 'utf8');
  const r = tight.saveSite(id, cur.保存の番号, { ...cur, 名前: 'あ'.repeat(40) });
  assert.equal(r.ok, false);
  assert.equal(r.status, 413);
  assert.equal(fs.readFileSync(file, 'utf8'), before, '元のファイルは同じ');
  assert.equal(tight.openSite(id).ok, true);
  assert.equal(MAX_SITE_FILE, 20 * 1024 * 1024);
});

test('C8: start() の既定の番号は 8830(ソースで確かめる。8830 では待ち受けない)', () => {
  const src = fs.readFileSync(path.join(ROOT, 'server.mjs'), 'utf8');
  assert.equal(DEFAULT_PORT, 8830);
  assert.match(src, /export async function start\(\{ port = DEFAULT_PORT[,\s]/);
  assert.match(src, /startOrExplain\(opts = \{\}\)[\s\S]{0,80}opts\.port \?\? DEFAULT_PORT/);
  assert.match(src, /await startOrExplain\(\)/); // 直に動かす時は、引数なし=既定の番号
});

// N14: PC のサーバーは、ネット版の部品(public/net/)を出さない。道の字ではなく「出ることになったファイル」で見る(ミスの記録 S1 の形)
test('N14: /net/ の部品は、道を変えた 8 通りでも 404。となりの名前(nets/)は出る', async () => {
  const pub = path.join(TMP, `pub-n14-${++seq}`);
  fs.cpSync(FIX, pub, { recursive: true });
  fs.mkdirSync(path.join(pub, 'net'), { recursive: true });
  fs.mkdirSync(path.join(pub, 'nets'), { recursive: true });
  fs.writeFileSync(path.join(pub, 'net', 'kuchi-net.mjs'), '// net fixture');
  fs.writeFileSync(path.join(pub, 'nets', 'ok.mjs'), '// nets fixture');
  await withApp(async (app) => {
    for (const p of ['/net/kuchi-net.mjs', '/NET/kuchi-net.mjs', '/net%2Fkuchi-net.mjs', '/%6eet/kuchi-net.mjs', '/%256eet/kuchi-net.mjs', '/x/../net/kuchi-net.mjs', '/./net/kuchi-net.mjs', '/net/']) {
      const r = await get(app.port, p);
      assert.equal(r.status, 404, p);
      assert.ok(!r.body.includes('net fixture'), `${p}: 中身が出ない`);
    }
    const ok = await get(app.port, '/nets/ok.mjs');
    assert.equal(ok.status, 200);
    assert.ok(ok.body.includes('nets fixture'));
  }, { publicDir: pub });
});
