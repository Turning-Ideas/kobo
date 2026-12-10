// 単位 22 の通しの確かめ(Node だけ・ブラウザなし)。サーバーの口だけで:
//   作る → 保存 → 絵を足す → 下見 → 書き出す → 控えから開く  を通す。
// 見ること: 下見と書き出しのファイルの中身の差 0・書き出しで書かれた物が「書き出しの置き場と控え」の外に 0・
//   書き出したページのリンクの行き先(ファイルと箱の id)が全部ある・絵の撮影情報が出ない。
// 動かし方: node --test tests/e2e.test.mjs   番号は空き番号(port 0)。8830 では待ち受けない。
// 書き先は 出力/_tmp/ の下だけ。終わったら一時のフォルダは safeCleanTmp で掃除する。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { start } from '../server.mjs';
import { isSiteId } from '../lib/store.mjs';
import { safeCleanTmp } from './_片づけ.mjs';
import { buildSample, call } from './e2e-sample.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `e2e-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
const OUT = path.join(TMP, 'out');
after(() => { safeCleanTmp(TMP, { workDir: ROOT }); });

// フォルダの中の全ファイルを { 相対の道: sha256 } にする(読むだけ)
function snapshot(dir) {
  const out = new Map();
  const go = (d, rel) => {
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) go(path.join(d, e.name), r);
      else out.set(r, crypto.createHash('sha256').update(fs.readFileSync(path.join(d, e.name))).digest('hex'));
    }
  };
  go(dir, '');
  return out;
}
const changed = (before, after2) => [...after2].filter(([k, v]) => before.get(k) !== v).map(([k]) => k);

let app, S; // S = { id, site, 絵の番号 }
const state = {};

test('1. 作る → 絵を足す → 保存(3 ページの見本)', async () => {
  app = await start({ port: 0, outDir: OUT, backupEveryMs: 0 });
  assert.notEqual(app.port, 8830, '8830 では待ち受けない');
  S = await buildSample(app.port);
  assert.ok(isSiteId(S.id));
  assert.equal(S.site.ページ.length, 3);
  assert.equal(S.site.絵.length, 3);
  assert.ok(S.site.保存の番号 >= 2, '保存で番号が進んだ');
  // 保存したものを開き直すと同じ
  const again = (await call(app.port, 'GET', `/api/sites/${S.id}`)).json.サイト;
  assert.deepEqual(again.ページ, S.site.ページ);
  // 絵の撮影情報(GPS の字)が、保存された絵に残っていない
  for (const rec of S.site.絵) {
    const buf = fs.readFileSync(path.join(OUT, 'サイト', S.id, '絵', rec.ファイル));
    assert.ok(!buf.includes('GPSLatitude'), '撮影情報が残っている ' + rec.ファイル);
  }
});

test('2. 下見 → 書き出す: 中身の差 0・書き出しの外に書かれた物 0', async () => {
  const siteJson = path.join(OUT, 'サイト', S.id, 'site.json');
  const pv = await call(app.port, 'POST', `/api/sites/${S.id}/preview`, { json: {} });
  assert.equal(pv.status, 200, pv.buf.toString('utf8'));
  assert.equal(pv.json.見る道, `/preview/${S.id}/`);
  const jsonBefore = fs.readFileSync(siteJson, 'utf8');
  const before = snapshot(OUT);

  const ex = await call(app.port, 'POST', `/api/sites/${S.id}/export`, { json: {} });
  assert.equal(ex.status, 200, ex.buf.toString('utf8'));
  assert.equal(ex.json.ページ数, 3);
  assert.equal(ex.json.絵の数, 3);
  assert.deepEqual(ex.json.知らせ, []);
  state.exp = ex.json;

  const after2 = snapshot(OUT);
  // 書いてよい所: 書き出し/<id>/ と、そのサイトの 控え/
  const ok = (p) => p.startsWith(`書き出し/${S.id}/`) || p.startsWith(`サイト/${S.id}/控え/`);
  const outside = changed(before, after2).filter((p) => !ok(p));
  assert.deepEqual(outside, [], '書き出しの外に書かれた物');
  assert.equal(fs.readFileSync(siteJson, 'utf8'), jsonBefore, 'site.json が書きかわった');
  assert.ok(changed(before, after2).some((p) => p.startsWith(`サイト/${S.id}/控え/`)), '書き出しの時の控えができた');

  // 下見と書き出しの中身の差 0(ファイルの数も 1 つずつ同じ)
  const a = snapshot(path.join(OUT, '下見', S.id));
  const b = snapshot(path.join(OUT, '書き出し', S.id));
  assert.deepEqual([...a.keys()].sort(), [...b.keys()].sort(), 'ファイルの一覧が違う');
  const diff = [...a].filter(([k, v]) => b.get(k) !== v).map(([k]) => k);
  assert.deepEqual(diff, [], '中身の差');
  assert.ok(a.size >= 8, 'html 3・css・js・絵 3 で 8 つ以上');

  // 下見は、道具の口から出る(札つき)
  const g = await call(app.port, 'GET', `/preview/${S.id}/index.html`);
  assert.equal(g.status, 200);
  assert.match(String(g.headers['content-security-policy']), /sandbox/);
  // 書き出しは POST だけ(GET では何も書かれない)
  const beforeGet = snapshot(OUT);
  const ge = await call(app.port, 'GET', `/api/sites/${S.id}/export`);
  assert.equal(ge.status, 404);
  assert.deepEqual(changed(beforeGet, snapshot(OUT)), []);
});

test('3. 書き出したページ: 外へのリンク 0・リンクの行き先(ファイルと箱の id)が全部ある・絵に撮影情報なし', () => {
  const dir = path.join(OUT, '書き出し', S.id);
  const pages = fs.readdirSync(dir).filter((f) => f.endsWith('.html'));
  assert.deepEqual(pages.sort(), ['access.html', 'index.html', 'menu.html']);
  const ids = new Map(pages.map((p) => [p, new Set([...fs.readFileSync(path.join(dir, p), 'utf8').matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]))]));
  let links = 0;
  for (const p of pages) {
    const html = fs.readFileSync(path.join(dir, p), 'utf8');
    assert.ok(!/https?:\/\//i.test(html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '')), `${p} に外の道がある`);
    for (const m of html.matchAll(/<a\s[^>]*href="([^"]*)"/g)) {
      links++;
      const [file, hash] = m[1].split('#');
      const target = file === '' ? p : file;
      assert.ok(pages.includes(target), `${p}: 行き先のファイルが無い ${m[1]}`);
      if (hash) assert.ok(ids.get(target).has(hash), `${p}: 箱の id が無い ${m[1]}`);
    }
    for (const m of html.matchAll(/(?:src|href)="(img\/[^"]+)"/g)) assert.ok(fs.existsSync(path.join(dir, m[1])), `${p}: 絵が無い ${m[1]}`);
  }
  assert.equal(links, 8, 'リンクの数(トップ 3・メニュー 2・アクセス 3)');
  for (const f of fs.readdirSync(path.join(dir, 'img'))) {
    const buf = fs.readFileSync(path.join(dir, 'img', f));
    assert.ok(!buf.includes('GPSLatitude') && !buf.includes('tEXt'), `${f} に撮影情報`);
  }
  assert.ok(fs.statSync(path.join(dir, 'motion.js')).size <= 4096);
});

test('4. 控えから開く: 書き出しの時の控えを新しいサイトとして開くと、形と絵が同じ・元は変わらない', async () => {
  const list = await call(app.port, 'GET', `/api/sites/${S.id}/backups`);
  assert.equal(list.status, 200);
  const rows = list.json.控え || list.json.一覧 || [];
  assert.ok(rows.length >= 1, JSON.stringify(list.json).slice(0, 200));
  const row = rows.find((r) => r.種類 === '書き出しの時') || rows[0];
  const name = row.名前;
  const origJson = fs.readFileSync(path.join(OUT, 'サイト', S.id, 'site.json'), 'utf8');
  const r = await call(app.port, 'POST', `/api/sites/${S.id}/backups/${encodeURIComponent(name)}/open-as-new`, { json: {} });
  assert.equal(r.status, 201, r.buf.toString('utf8'));
  const nu = r.json.サイト;
  assert.ok(isSiteId(nu.id) && nu.id !== S.id);
  assert.deepEqual(nu.ページ, S.site.ページ, '控えのページの形が元と違う');
  assert.deepEqual(nu.絵.map((x) => x.ファイル), S.site.絵.map((x) => x.ファイル));
  // 絵のファイルも新しいサイトに写っている(中身が同じ)
  for (const rec of S.site.絵) {
    const a = fs.readFileSync(path.join(OUT, 'サイト', S.id, '絵', rec.ファイル));
    const b = fs.readFileSync(path.join(OUT, 'サイト', nu.id, '絵', rec.ファイル));
    assert.ok(a.equals(b), '絵の中身が違う ' + rec.ファイル);
  }
  assert.equal(fs.readFileSync(path.join(OUT, 'サイト', S.id, 'site.json'), 'utf8'), origJson, '元のサイトが変わった');
  // 新しいサイトからも書き出せて、同じページ数になる
  const ex2 = await call(app.port, 'POST', `/api/sites/${nu.id}/export`, { json: {} });
  assert.equal(ex2.status, 200);
  assert.equal(ex2.json.ページ数, 3);
  assert.equal(ex2.json.絵の数, 3);
  // 書き出しの中身(index.html のページの並び)が元と同じ
  assert.equal(
    fs.readFileSync(path.join(OUT, '書き出し', nu.id, 'index.html'), 'utf8').replace(/<title>[^<]*<\/title>/, ''),
    fs.readFileSync(path.join(OUT, '書き出し', S.id, 'index.html'), 'utf8').replace(/<title>[^<]*<\/title>/, ''));
});

test('5. 片づけ(サーバーを止める)', async () => {
  await app.stop();
  assert.ok(true);
});
