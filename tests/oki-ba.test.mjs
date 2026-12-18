// 置き場へ移す・工房を取り込む の試験(設計書_使いながら直すAI 3-1・15-2・15-5。単位 U3)
// 本物の工房は書きかえない: 写す先と、にせの工房は 出力/_tmp/okiba-<pid>-<時刻>/ に毎回つくる。
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';
import { mapPath, plan, copyOut, scanText, MARKER, isSkipped } from '../置き場へ移す.mjs';
import { W } from '../外に出さない言葉.mjs';
import { backPath, compare, bringBack } from '../工房を取り込む.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `okiba-${process.pid}-${Date.now()}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { try { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 5000 }); } catch (e) { console.log('掃除できませんでした(あとで片づけてください): ' + e.message); } });

test('OK-1 道の写し方: 入れない物は null・置き場の型は上へ・試験の使う試しは入れる', () => {
  assert.equal(mapPath('設計書.md'), null);
  assert.equal(mapPath('設計書_ネット版.md'), null);
  assert.equal(mapPath('調べ/a.md'), null);
  assert.equal(mapPath('試し/結果.md'), null);
  assert.equal(mapPath('試し/テンプレートを作る/build-lib.mjs'), null);
  assert.equal(mapPath('試し/a.html'), '試し/a.html');
  assert.equal(mapPath('試し/cdp-lib.mjs'), '試し/cdp-lib.mjs');
  assert.equal(mapPath('lib/safe_clean_tmp.mjs'), null);
  assert.equal(mapPath('出力/x'), null);
  assert.equal(mapPath('置き場の型/CLAUDE.md'), 'CLAUDE.md');
  assert.equal(mapPath('置き場の型/.github/workflows/a.yml'), '.github/workflows/a.yml');
  assert.equal(mapPath('public/v4/a.css'), 'public/v4/a.css');
  for (const bad of ['', '../x', 'a/../b', 'a\\b', MARKER, null]) assert.equal(mapPath(bad), null, String(bad));
  assert.equal(backPath('CLAUDE.md'), '置き場の型/CLAUDE.md');
  assert.equal(backPath('.github/workflows/a.yml'), '置き場の型/.github/workflows/a.yml');
  assert.equal(backPath('.gitattributes'), '置き場の型/.gitattributes');
  for (const bad of [MARKER, '.git/config', '設計書.md', '../x']) assert.equal(backPath(bad), null, bad);
});

test('OK-2 当てる言葉: 名前・会社の言葉・PC の道・鍵の形を見つける。鍵の形は許す所でも許さない', () => {
  const name = String.fromCharCode(0x552f); // 名前の 1 字(この試験のファイルに字そのものを書かない)
  assert.ok(scanText('a.mjs', `// ${name}さん`).length > 0);
  assert.ok(scanText('a.mjs', '// com' + 'pany2').length > 0);
  assert.ok(scanText('a.mjs', 'C:\\' + 'Users\\x').length > 0);
  assert.ok(scanText('a.mjs', 'const k = "sk-ant-' + 'api03-' + 'x'.repeat(30) + '"').length > 0);
  assert.ok(scanText('ネット用を確かめる.mjs', '// com' + 'pany').length > 0, '見張りのファイルでも、言葉そのものは許さない(コード点検 高 1)');
  assert.ok(scanText('ネット用を確かめる.mjs', 'github_pat_' + 'A'.repeat(60)).length > 0);
  assert.deepEqual(scanText('a.mjs', 'ふつうの字'), []);
});

test('OK-3 今の工房: 写す物に入れない物が無く、当たり 0 件', () => {
  const p = plan();
  assert.deepEqual(p.problems, []);
  const tos = p.files.map((f) => f.to);
  assert.ok(tos.length > 200, `写す物 ${tos.length}`);
  assert.ok(!tos.some((t) => /^(設計書|調べ\/|プレビュー\/|古い画面_第3版\/|途中の作業_N13b\/|出力\/)/.test(t)));
  assert.ok(!tos.includes('lib/safe_clean_tmp.mjs'));
  assert.ok(tos.includes('.gitattributes') && tos.includes('tests/_片づけ.mjs') && tos.includes('見張り.mjs'));
  assert.ok(!tos.some((t) => t.startsWith('置き場の型/')));
});

function fakeKobo(dir) {
  fs.mkdirSync(path.join(dir, 'public', 'v4'), { recursive: true });
  fs.mkdirSync(path.join(dir, '置き場の型', '.github', 'workflows'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'public', 'v4', 'a.css'), 'a { color: red; }\n');
  fs.writeFileSync(path.join(dir, 'public', 'v4', 'b.css'), 'b { color: blue; }\n');
  fs.writeFileSync(path.join(dir, '置き場の型', 'CLAUDE.md'), '# 決まり\n');
  fs.writeFileSync(path.join(dir, '置き場の型', '.github', 'workflows', 'k.yml'), 'name: k\n');
  fs.writeFileSync(path.join(dir, '設計書.md'), '# 設計\n');
  execFileSync('git', ['init', '-q'], { cwd: dir });
}

test('OK-4 写して取り込むと 1 バイトも違わない。違う・新しい・消えた を分けて出し、消えた物は消さない', () => {
  const kobo = path.join(TMP, 'kobo');
  fakeKobo(kobo);
  const out = path.join(TMP, 'out');
  const p = copyOut(kobo, out);
  assert.equal(p.files.length, 4);
  assert.ok(fs.existsSync(path.join(out, MARKER)));
  assert.ok(fs.existsSync(path.join(out, 'CLAUDE.md')) && fs.existsSync(path.join(out, '.github', 'workflows', 'k.yml')));
  assert.ok(!fs.existsSync(path.join(out, '設計書.md')));
  assert.throws(() => copyOut(kobo, out), /もうあります/);
  let r = compare(out, kobo);
  assert.equal(r.changed.length + r.added.length + r.gone.length, 0);
  // 置き場で直した・足した・消した(名前を変えて外に出す)
  fs.writeFileSync(path.join(out, 'CLAUDE.md'), '# 決まり(直した)\n');
  fs.mkdirSync(path.join(out, 'public', 'templates', 'x'), { recursive: true });
  fs.writeFileSync(path.join(out, 'public', 'templates', 'x', 'site.json'), '{}\n');
  fs.renameSync(path.join(out, 'public', 'v4', 'b.css'), path.join(TMP, 'b-moved.css'));
  fs.writeFileSync(path.join(out, 'README-only-repo.txt'), 'x\n');
  r = bringBack(out, kobo);
  assert.deepEqual(r.changed.map((x) => x.to), ['置き場の型/CLAUDE.md']);
  assert.deepEqual(r.added.map((x) => x.to).sort(), ['README-only-repo.txt', 'public/templates/x/site.json']);
  assert.deepEqual(r.gone, ['public/v4/b.css']);
  assert.equal(fs.readFileSync(path.join(kobo, '置き場の型', 'CLAUDE.md'), 'utf8'), '# 決まり(直した)\n');
  assert.ok(fs.existsSync(path.join(kobo, 'public', 'v4', 'b.css')), '消えた物は工房では消さない');
  assert.ok(!fs.existsSync(path.join(kobo, MARKER)), '置き場.json は写さない');
  assert.equal(fs.readFileSync(path.join(kobo, '設計書.md'), 'utf8'), '# 設計\n');
});

test('OK-5 置き場の写しでないフォルダ・工房そのものからは取り込まない', () => {
  const plainDir = path.join(TMP, 'plain');
  fs.mkdirSync(plainDir, { recursive: true });
  assert.throws(() => compare(plainDir, ROOT), /置き場の写しではありません/);
});

test('OK-6 当たりがあると写しても印を置かない: 字の当たり(CSS・拡張子の無い物)・鍵のファイル・道の名前(コード点検 2026-12-10 高 2・高 4・中)', () => {
  const kobo = path.join(TMP, 'kobo6');
  fakeKobo(kobo);
  const name = String.fromCharCode(0x552f);
  fs.writeFileSync(path.join(kobo, 'public', 'v4', 'bad.css'), `/* ${name} */\n`);
  fs.writeFileSync(path.join(kobo, 'tool.py'), 'k = "AIza' + 'B'.repeat(35) + '"\n');
  fs.writeFileSync(path.join(kobo, 'NOTES'), '// com' + 'pany\n');
  fs.writeFileSync(path.join(kobo, '.env'), 'X=1\n');
  fs.writeFileSync(path.join(kobo, `${name}.txt`), 'x\n');
  const p = plan(kobo);
  const all = p.problems.join('\n');
  for (const f of ['public/v4/bad.css', 'tool.py', 'NOTES', '.env', `${name}.txt`]) assert.ok(all.includes(f + ':'), f + ' が当たりに出ない:\n' + all);
  const out = path.join(TMP, 'out6');
  copyOut(kobo, out);
  assert.ok(!fs.existsSync(path.join(out, MARKER)), '当たりがある写しには印を置かない');
  assert.throws(() => compare(out, kobo), /置き場の写しではありません/);
});

test('OK-7 鍵の形: よく使う鍵の形を見つける', () => {
  for (const k of ['AIza' + 'C'.repeat(35), 'sk-' + 'proj-' + 'D'.repeat(40), 'gh' + 's_' + 'E'.repeat(36), 'xo' + 'xb-' + '1234567890-abc', 'Bearer ' + 'F'.repeat(40), 'CLOUDFLARE_API_TOKEN=' + 'G'.repeat(40)]) {
    assert.ok(scanText('a.mjs', k).length > 0, k.slice(0, 8));
  }
});

test('OK-8 取り込み: 大文字小文字や変な道で、除く物・守りの物・印を上書きしない(コード点検 中)', () => {
  for (const bad of ['Lib/safe_clean_tmp.mjs', 'README.MD', 'a:b', 'x/a.txt:s', '.GIT/config', 'x/.git/config', 'Claude.md', '.GITHUB/workflows/a.yml', '置き場.JSON', 'a./b', 'a /b', '置き場の型/x', '設計書.MD']) {
    assert.equal(backPath(bad), null, bad);
  }
});

test('OK-9 取り込み: 書く先の道がファイル・フォルダの食い違いなら、1 つも書かずに止まる', () => {
  const kobo = path.join(TMP, 'kobo9');
  fakeKobo(kobo);
  const out = path.join(TMP, 'out9');
  copyOut(kobo, out);
  fs.writeFileSync(path.join(out, 'aaa.txt'), 'new\n');
  fs.mkdirSync(path.join(out, 'public', 'v4', 'a.css.d'), { recursive: true });
  fs.writeFileSync(path.join(out, 'public', 'v4', 'a.css.d', 'x.css'), 'x\n');
  fs.writeFileSync(path.join(kobo, 'public', 'v4', 'a.css.d'), 'ファイル\n'); // 工房ではファイル・置き場ではフォルダ
  assert.throws(() => bringBack(out, kobo), /途中がファイル/);
  assert.ok(!fs.existsSync(path.join(kobo, 'aaa.txt')), '止まる前に書いていない');
});

// ミスの記録 A-23: 置き場に写さない物を読む試験が写ると、置き場の確かめ tests がずっと落ちて、どの申し出も入らない
test('OK-12 写す試験が、写さない物(持ち主の道具など)を読むなら、置き場の中では飛ばす印(置き場.json)を見ている', () => {
  const heads = ['持ち主の道具/'];
  for (const f of plan().files.map((x) => x.to).filter((t) => /^tests\/.*\.mjs$/.test(t))) {
    const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const h of heads) {
      const name = h.replace(/\/$/, '');
      if (!text.includes("'" + name + "'") && !text.includes(h)) continue;
      if (f === 'tests/oki-ba.test.mjs') continue;
      assert.ok(isSkipped(h + 'x'), h + ' は写さない物のはず');
      assert.match(text, /置き場\.json/, f + ' は ' + h + ' を読むのに、置き場の中で飛ばす印を見ていない');
      // 全部を飛ばすと、置き場の確かめ(確かめる.mjs)が「1 つも通っていない」で落とす。名前に「置き場の中でも動く」の試験を 1 つ残す(ミスの記録 A-札3)
      assert.match(text, /置き場の中でも動く\)'/, f + ' は置き場の中で全部飛ぶ。「(置き場の中でも動く)」の試験を 1 つ残す');
    }
  }
});

test('OK-13 アカウント名は、機械/作り手.json の「持ち主」のちょうどの値だけ許す(ほかの欄・ほかのファイルは止める)', () => {
  const who = W.account;
  const ok = JSON.stringify({ 説明: 'x', 持ち主: who, 作り手: [] });
  assert.ok(!scanText('機械/作り手.json', ok).includes('アカウント名'));
  assert.ok(scanText('機械/作り手.json', JSON.stringify({ 説明: who, 持ち主: '', 作り手: [] })).includes('アカウント名'), '説明の欄は止める');
  // 作り手の欄: 持ち主とちょうど同じ名前だけ許す(決定事項 2026-12-11 / 3)。ほかの名前・持ち主が空の時は止める
  assert.ok(!scanText('機械/作り手.json', JSON.stringify({ 説明: 'x', 持ち主: who, 作り手: [who] })).includes('アカウント名'), '持ち主と同じ作り手は許す');
  assert.ok(scanText('機械/作り手.json', JSON.stringify({ 説明: 'x', 持ち主: who, 作り手: [who, who + '-2'] })).includes('アカウント名'), 'ほかの名前の作り手は止める');
  assert.ok(scanText('機械/作り手.json', JSON.stringify({ 説明: 'x', 持ち主: '', 作り手: [who] })).includes('アカウント名'), '持ち主が空なら作り手の名前は止める');  assert.ok(scanText('機械/設定.json', ok).includes('アカウント名'), 'ほかのファイルは止める');
  assert.ok(scanText('機械/作り手.json', '{ 持ち主: ' + who).includes('アカウント名'), '形の違う JSON は止める');
});
