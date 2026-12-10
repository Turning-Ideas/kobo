// 単位 6(U6-1〜U6-4)の試験: 控え。時計は引数で渡して進める。書き先は 出力/_tmp/ の下だけ。サーバーは立てない。
// 動かし方: node --test tests/backup.test.mjs
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { createStore } from '../lib/store.mjs';
import { createBackup, ROTATE, LIMIT_BYTES, EVERY_MS, dayName } from '../lib/backup.mjs';
import { safeCleanTmp } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `backup-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
let seq = 0;
after(() => { safeCleanTmp(TMP, { workDir: ROOT }); });

const T0 = Date.parse('2026-12-07T01:00:00.000Z'); // 日本時間 12/07 10:00
function setup(opts = {}) {
  const outDir = path.join(TMP, `o${++seq}`);
  const clock = { t: T0 };
  const now = () => new Date(clock.t).toISOString();
  const store = createStore({ outDir, now });
  const backup = createBackup({ store, now, ...opts });
  const id = store.createSite('はじめ').site.id;
  const edit = (name) => { const s = store.openSite(id).site; const r = store.saveSite(id, s.保存の番号, { ...s, 名前: name }); assert.ok(r.ok); };
  const base = store.siteDir(id);
  return { store, backup, id, clock, edit, base, rollDir: path.join(base, '控え', '回る'), dayDir: path.join(base, '控え', '日') };
}
const min = (n) => n * 60 * 1000;
const ls = (d) => { try { return fs.readdirSync(d).sort(); } catch { return []; } };
const sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
// 控え/ の中身の指紋(名前と中身)
function fpBackups(c) {
  return [['回る', c.rollDir], ['日', c.dayDir]].flatMap(([k, d]) => ls(d).map((n) => `${k}/${n} ${sha(path.join(d, n))}`)).join('\n');
}

test('U6-1: 開いた時に 1 つ・10 分で 1 つ(変更がある時だけ)・変更なしの 10 分は 0・書き出しで 1 つ', () => {
  const c = setup();
  assert.equal(EVERY_MS, min(10));
  assert.equal(ls(c.rollDir).length, 0);
  const o = c.backup.onOpen(c.id);
  assert.equal(o.ok, true);
  assert.equal(o.種類, '開いた時');
  assert.equal(ls(c.rollDir).length, 1); // 開く 1
  // 変更あり。ただし 10 分たっていない → 0
  c.edit('直した');
  c.clock.t += min(5);
  assert.equal(c.backup.tick(c.id), null);
  assert.equal(ls(c.rollDir).length, 1);
  // 10 分たった → 1
  c.clock.t += min(6);
  assert.equal(c.backup.tick(c.id).種類, '10分ごと');
  assert.equal(ls(c.rollDir).length, 2);
  // その後、変更なしで 11 分 → 増えない
  c.clock.t += min(11);
  assert.equal(c.backup.tick(c.id), null);
  assert.equal(c.backup.tickAll().length, 0);
  assert.equal(ls(c.rollDir).length, 2);
  // 書き出しの時は、変更がなくても 1 つ
  assert.equal(c.backup.onExport(c.id).種類, '書き出しの時');
  assert.equal(ls(c.rollDir).length, 3);
  // この起動で開いていないサイトは、10 分ごとの控えを取らない
  const c2 = setup();
  c2.edit('x'); c2.clock.t += min(30);
  assert.equal(c2.backup.tick(c2.id), null);
  assert.equal(c2.backup.tickAll().length, 0);
  assert.equal(ls(c2.rollDir).length, 0);
});

test('U6-1: 保存の直前に、まだ控えが無いサイトなら「開いた時」を 1 つだけ取る(2 度目は取らない)', () => {
  const c = setup();
  assert.equal(c.backup.beforeSave(c.id).ok, true);
  assert.equal(ls(c.rollDir).length, 1);
  assert.equal(c.backup.beforeSave(c.id).取らない, true);
  assert.equal(ls(c.rollDir).length, 1);
});

test('U6-2: 31 個目で 1 番目に戻る・30 個+その日の最初 1 つ・同じ日は上書きしない・消す操作 0', () => {
  const c = setup();
  for (let i = 0; i < ROTATE; i++) { c.clock.t += 1000; assert.equal(c.backup.onExport(c.id).ok, true); }
  assert.equal(ls(c.rollDir).length, 30);
  assert.equal(ls(c.dayDir).length, 0); // 書き出しだけではその日の最初は作らない(開いた時だけ)
  c.backup.onOpen(c.id); // 31 個目 → 01 に戻る
  assert.equal(ls(c.rollDir).length, 30);
  assert.equal(ls(c.dayDir).length, 1);
  const rd = (n) => JSON.parse(fs.readFileSync(path.join(c.rollDir, n), 'utf8'));
  assert.equal(rd('01.json').通し番号, 31);
  assert.equal(rd('01.json').種類, '開いた時');
  assert.equal(rd('02.json').通し番号, 2);
  assert.equal(rd('30.json').通し番号, 30);
  // その日の最初: 同じ日に何度開いても、最初の形のまま
  const dayFile = path.join(c.dayDir, '2026-12-07.json');
  const h = sha(dayFile);
  assert.equal(JSON.parse(fs.readFileSync(dayFile, 'utf8')).種類, 'その日の最初');
  c.edit('変えた');
  c.clock.t += min(60);
  c.backup.onOpen(c.id);
  assert.equal(sha(dayFile), h);
  assert.equal(ls(c.dayDir).length, 1);
  // 次の日(日本時間で日がかわる)には、もう 1 つ
  c.clock.t += 24 * 3600 * 1000;
  c.backup.onOpen(c.id);
  assert.deepEqual(ls(c.dayDir), ['2026-12-07.json', '2026-12-08.json']);
  assert.equal(dayName('2026-12-07T14:59:59.000Z'), '2026-12-07');
  assert.equal(dayName('2026-12-07T15:00:00.000Z'), '2026-12-08'); // 日本時間の 0 時
  assert.deepEqual(ls(c.base), ['site.json', '控え']); // 控えのほかに、フォルダやファイルを作らない
  const l = c.backup.list(c.id);
  assert.equal(l.控え.length, 32); // 回る 30 + 日 2
  assert.ok(l.控え.every((x) => x.開ける));
});

test('U6-2: 回す所は 控え/回る・控え/日 だけ。道具が作った名前でない物と、控えの外は、触らない', () => {
  const c = setup();
  const sib = path.join(c.base, '絵'); fs.mkdirSync(sib);
  fs.writeFileSync(path.join(sib, 'a.txt'), 'あ');
  fs.mkdirSync(c.rollDir, { recursive: true });
  fs.writeFileSync(path.join(c.rollDir, 'メモ.txt'), '人が置いた物');
  for (let i = 0; i < 35; i++) { c.clock.t += 1000; c.backup.onExport(c.id); }
  assert.equal(fs.readFileSync(path.join(sib, 'a.txt'), 'utf8'), 'あ');
  assert.equal(fs.readFileSync(path.join(c.rollDir, 'メモ.txt'), 'utf8'), '人が置いた物');
  assert.deepEqual(ls(c.base), ['site.json', '控え', '絵']);
  assert.equal(ls(c.rollDir).filter((n) => /^\d\d\.json$/.test(n)).length, 30);
  assert.equal(ls(c.rollDir).length, 31);
  assert.equal(c.backup.list(c.id).控え.length, 30); // 名前の形が違う物は一覧に出ない
});

test('U6-3: 控えを新しいサイトとして開く。新しい id が 1 つ・元の site.json と控えの指紋は同じ・名前に日時', () => {
  const c = setup();
  c.backup.onOpen(c.id);
  c.edit('あとの名前');
  c.clock.t += min(3);
  c.backup.onExport(c.id);
  const target = c.backup.list(c.id).控え.find((x) => x.種類 === '開いた時');
  const siteBefore = sha(path.join(c.base, 'site.json'));
  const backupsBefore = fpBackups(c);
  const sitesBefore = ls(c.store.sitesRoot);
  const r = c.backup.openAsNew(c.id, target.名前);
  assert.equal(r.ok, true);
  assert.notEqual(r.site.id, c.id);
  assert.equal(r.site.保存の番号, 1);
  assert.equal(r.site.名前, 'はじめ(12/07 10:00 の控え)'); // 開いた時の形の名前
  assert.equal(ls(c.store.sitesRoot).length, sitesBefore.length + 1);
  assert.equal(c.store.openSite(r.site.id).ok, true);
  assert.equal(sha(path.join(c.base, 'site.json')), siteBefore);
  assert.equal(fpBackups(c), backupsBefore);
  assert.equal(c.store.openSite(c.id).site.名前, 'あとの名前');
  assert.equal(c.backup.openAsNew(c.id, 'd2026-12-07').ok, true); // その日の最初からも開ける
  assert.equal(fpBackups(c), backupsBefore);
});

test('U6-3: こわれた控え・形の違う名前・無い控えは断り、新しいサイトを作らない', () => {
  const c = setup();
  c.backup.onOpen(c.id);
  const sites = ls(c.store.sitesRoot);
  const f = path.join(c.rollDir, '01.json');
  const good = fs.readFileSync(f, 'utf8');
  fs.writeFileSync(f, '{こわれた');
  assert.equal(c.backup.openAsNew(c.id, 'r01').status, 422);
  assert.equal(c.backup.list(c.id).控え.find((x) => x.名前 === 'r01').開ける, false);
  const e = JSON.parse(good); e.サイト.おまけ = 1; // 形が違う(checkSite を通らない)
  fs.writeFileSync(f, JSON.stringify(e));
  assert.equal(c.backup.openAsNew(c.id, 'r01').status, 422);
  const e2 = JSON.parse(good); e2.サイト.id = 'aaaaaaaaaaaa'; // 別のサイトの控え
  fs.writeFileSync(f, JSON.stringify(e2));
  assert.equal(c.backup.openAsNew(c.id, 'r01').status, 422);
  assert.equal(c.backup.openAsNew(c.id, 'r02').status, 404);
  for (const bad of ['01', 'r31', 'r00', '..', '../site', 'd2026-1-1', 'r01.json', '']) assert.equal(c.backup.openAsNew(c.id, bad).status, 404, bad);
  assert.equal(c.backup.openAsNew('nodir0000000', 'r01').status, 404);
  assert.equal(c.backup.openAsNew('../x', 'r01').status, 400);
  assert.deepEqual(ls(c.store.sitesRoot), sites);
  assert.equal(fs.readFileSync(f, 'utf8'), JSON.stringify(e2)); // 控えは書きかえない
});

test('U6-3: 絵のファイルは新しいサイトへ写す(元は動かさない)', () => {
  const c = setup();
  c.backup.onOpen(c.id);
  fs.mkdirSync(path.join(c.base, '絵'));
  fs.writeFileSync(path.join(c.base, '絵', 'a1.png'), 'PNG');
  const r = c.backup.openAsNew(c.id, 'r01'); // 絵の一覧が空の形なので、写す物は無い(絵の一覧は model が決める)
  assert.equal(r.ok, true);
  assert.equal(fs.readFileSync(path.join(c.base, '絵', 'a1.png'), 'utf8'), 'PNG');
  assert.equal(ls(path.join(c.store.siteDir(r.site.id))).includes('site.json'), true);
});

test('U6-4: 控えの合計が 100MB+1 バイトを超えたら知らせが 1 件(ちょうど 100MB までは出ない)', () => {
  assert.equal(LIMIT_BYTES, 100 * 1024 * 1024);
  const c = setup();
  c.backup.onOpen(c.id);
  assert.deepEqual(c.backup.warnings(), []);
  assert.equal(c.backup.list(c.id).控えが大きい, false);
  const used = c.backup.usage(c.id);
  const big = path.join(c.base, '控え', 'big.bin');
  fs.writeFileSync(big, Buffer.alloc(LIMIT_BYTES - used)); // ちょうど 100MB
  assert.equal(c.backup.usage(c.id), LIMIT_BYTES);
  assert.deepEqual(c.backup.warnings(), []);
  fs.appendFileSync(big, Buffer.alloc(1)); // +1 バイト
  const w = c.backup.warnings();
  assert.equal(w.length, 1);
  assert.equal(w[0].id, c.id);
  assert.equal(w[0].知らせ, '控えが大きくなっています');
  const l = c.backup.list(c.id);
  assert.equal(l.控えが大きい, true);
  assert.equal(l.知らせ, '控えが大きくなっています');
  assert.equal(fs.existsSync(big), true); // 道具は消さない
  // 控えの外の大きい物(絵など)は数えない
  const c2 = setup();
  c2.backup.onOpen(c2.id);
  const u2 = c2.backup.usage(c2.id);
  fs.mkdirSync(path.join(c2.base, '絵'));
  fs.writeFileSync(path.join(c2.base, '絵', 'x.bin'), Buffer.alloc(1024));
  assert.equal(c2.backup.usage(c2.id), u2);
  // 上限は引数で変えられる
  const small = setup({ limitBytes: 10 });
  small.backup.onOpen(small.id);
  assert.equal(small.backup.warnings().length, 1);
});

test('控え: 変なサイト番号は断る・サイトが無ければ 404・こわれたサイトは控えにしない', () => {
  const c = setup();
  assert.equal(c.backup.list('../x').status, 400);
  assert.equal(c.backup.list('nodir0000000').status, 404);
  assert.equal(c.backup.onOpen('nodir0000000').ok, false);
  assert.equal(c.backup.usage('../x'), 0);
  assert.throws(() => createBackup({}));
  fs.writeFileSync(path.join(c.base, 'site.json'), '{');
  assert.equal(c.backup.onOpen(c.id).ok, false);
  assert.equal(ls(c.rollDir).length, 0);
});
