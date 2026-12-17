// 単位 22・23 の道具の試験: bat 2 つの書き方(会社の決まり)・open.mjs(8830 がふさがっていたら別の番号にせず止まる)・
// 確かめる.mjs(落ちがあれば終わりの番号 1・表と合計が出る)・この道具のコードに「消す」と「シェルの文字列」が無い事。
// 動かし方: node --test tests/bat.test.mjs   bat そのものは動かさない(中身を読むだけ)。番号は空き番号。書き先は 出力/_tmp/ の下だけ。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { safeCleanTmp, IN_REPO } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TMP = path.join(ROOT, '出力', '_tmp', `bat-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { safeCleanTmp(TMP, { workDir: ROOT }); });

const BATS = ['確かめる.bat', 'ノーコードサイト工房を開く.bat'];
const freePort = () => new Promise((r) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });

for (const name of BATS) {
  test(`B1: ${name} は会社の決まりの形(UTF-8・BOM なし・CRLF・exit /b の上は ASCII・その下に rem desc)`, () => {
    const buf = fs.readFileSync(path.join(ROOT, name));
    assert.ok(!(buf[0] === 0xEF && buf[1] === 0xBB && buf[2] === 0xBF), 'BOM がある');
    const text = new TextDecoder('utf-8', { fatal: true }).decode(buf); // 壊れた字があれば、ここで落ちる
    assert.ok(!/(^|[^\r])\n/.test(text), 'LF だけの改行がある(CRLF にそろえる)');
    const lines = text.split('\r\n');
    if (lines[lines.length - 1] === '') lines.pop();
    // 最後から上へ rem desc / rem caution / 空の行をたどり、そのすぐ上が exit /b
    let i = lines.length - 1;
    while (i >= 0 && /^(rem (desc|caution):|\s*$)/i.test(lines[i])) i--;
    assert.equal(lines[i].toLowerCase(), 'exit /b', 'rem の上の行が、ちょうど exit /b ではない');
    const above = lines.slice(0, i + 1).join('\n');
    assert.ok(/^[\x20-\x7e\n]*$/.test(above), 'exit /b より上に ASCII でない字がある');
    const below = lines.slice(i + 1).filter((l) => l.trim() !== '');
    assert.ok(below.every((l) => /^rem (desc|caution): \S/.test(l)), 'exit /b の下に rem desc・rem caution 以外がある');
    const desc = below.filter((l) => l.startsWith('rem desc: '));
    assert.equal(desc.length, 1);
    assert.ok([...desc[0].slice(10)].length <= 60, '説明が 60 字を超えている');
    assert.ok(!/(パスワード|鍵|トークン|password|token)/i.test(below.join('\n')));
  });
}

test('B10: .gitattributes に、この道具の bat は CRLF で取り出す行がある(GitHub から Linux に取り出しても LF にならない)', () => {
  if (IN_REPO) { // 共有の置き場の中: 置き場のいちばん上の .gitattributes(置き場の型/.gitattributes)
    const own = fs.readFileSync(path.join(ROOT, '.gitattributes'), 'utf8').split(/\r?\n/);
    assert.ok(own.some((l) => /^\*\.bat\s+text\s+eol=crlf\s*$/.test(l)), '置き場の .gitattributes に「*.bat text eol=crlf」の行がありません');
    return;
  }
  const ga = fs.readFileSync(path.resolve(ROOT, '..', '..', '..', '.gitattributes'), 'utf8').split(/\r?\n/);
  assert.ok(ga.some((l) => /^成果物\/開発\/ノーコードサイト工房\/\*\.bat\s+text\s+eol=crlf\s*$/.test(l)), '.gitattributes に「成果物/開発/ノーコードサイト工房/*.bat text eol=crlf」の行がありません');
});

test('B2: 確かめる.bat は、自分と同じ名前の .mjs(確かめる.mjs)を動かし、止まる前に pause する', () => {
  const t = fs.readFileSync(path.join(ROOT, '確かめる.bat'), 'utf8');
  assert.ok(t.includes('node "%~dp0%~n0.mjs"'));
  assert.ok(fs.existsSync(path.join(ROOT, path.basename('確かめる.bat', '.bat') + '.mjs')));
  assert.match(t, /\r\npause\r\nexit \/b\r\n/);
  assert.ok(t.includes('where node') && t.includes('node-missing.txt'));
});

test('B3: 開く.bat は open.mjs を動かし、番号を書かない(8830 は open.mjs が server.mjs の決まりで取る)・node が無い時の文が読める・窓を閉じると止まる事を言う', () => {
  const t = fs.readFileSync(path.join(ROOT, 'ノーコードサイト工房を開く.bat'), 'utf8');
  assert.ok(t.includes('node "%~dp0open.mjs"'));
  assert.ok(fs.existsSync(path.join(ROOT, 'open.mjs')));
  assert.ok(!/\b(88\d\d|48\d\d|49\d\d)\b/.test(t.split('\r\nexit /b')[0]), 'bat に番号を書かない');
  assert.ok(t.includes('where node') && t.includes('if errorlevel 1 pause'));
  const miss = fs.readFileSync(path.join(ROOT, 'node-missing.txt'), 'utf8');
  assert.match(miss, /Node 20 以上/);
  const o = fs.readFileSync(path.join(ROOT, 'open.mjs'), 'utf8');
  assert.match(o, /この窓を閉じると、工房も止まります/);
  assert.match(o, /DEFAULT_PORT/);
});

test('B4: open.mjs は、番号がふさがっていたら別の番号にせず、やさしい文を出して終わりの番号 2 で止まる(ふさいだ物は止めない)', async () => {
  const port = await freePort();
  const blocker = net.createServer();
  await new Promise((r) => blocker.listen(port, '127.0.0.1', r));
  try {
    const r = spawnSync(process.execPath, [path.join(ROOT, 'open.mjs'), '--ブラウザなし'], { cwd: ROOT, env: { ...process.env, NOCODE_KOUBOU_PORT: String(port) }, encoding: 'utf8', timeout: 20000, windowsHide: true });
    assert.equal(r.status, 2, r.stdout + r.stderr);
    assert.match(r.stderr, new RegExp(`${port} が使われています`));
    assert.match(r.stderr, /止まります/);
    assert.ok(!/始めました/.test(r.stdout), '別の番号で始めてしまった');
    assert.ok(blocker.listening, 'ふさいでいた物が止まった');
  } finally { await new Promise((r) => blocker.close(r)); }
});

test('B5: open.mjs は、空いている番号で工房を立てる・道具の画面が出る・窓を閉じると止まる事を言う', async () => {
  const port = await freePort();
  const child = spawn(process.execPath, [path.join(ROOT, 'open.mjs'), '--ブラウザなし'], { cwd: ROOT, env: { ...process.env, NOCODE_KOUBOU_PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
  let out = '';
  child.stdout.on('data', (d) => { out += d; });
  child.stderr.on('data', (d) => { out += d; });
  try {
    for (let i = 0; i < 300 && !out.includes('始めました'); i++) // 重い時(HA-2 の中など)に 10 秒では間に合わず落ちた(ミスの記録 B-13)
    await new Promise((r) => setTimeout(r, 100));
    assert.ok(out.includes('始めました'), out);
    assert.ok(out.includes(`http://127.0.0.1:${port}/`));
    assert.match(out, /この窓を閉じると、工房も止まります/);
    const got = await new Promise((resolve, reject) => http.get({ host: '127.0.0.1', port, path: '/v4/', headers: { Host: `127.0.0.1:${port}` } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); }).on('error', reject));
    assert.equal(got, 200);
    // bat と open.mjs が開く道「/」は、新しい画面(/v4/)へ送られる(W25)
    const top = await new Promise((resolve, reject) => http.get({ host: '127.0.0.1', port, path: '/', headers: { Host: `127.0.0.1:${port}` } }, (res) => { res.resume(); res.on('end', () => resolve(res.statusCode)); }).on('error', reject));
    assert.equal(top, 302);
  } finally {
    child.kill();
    await new Promise((r) => { if (child.exitCode !== null) r(); else child.on('exit', r); setTimeout(r, 3000); });
  }
});

// 指摘 3(区切り 3 の安全点検): 環境変数の番号は、ほかの道具の番号と 1024〜65535 の外を断る。--番号だけ確かめる で、工房は立てずに確かめる
test('B7: open.mjs は、環境変数の番号が禁止の番号(4800・4801・4910・8765・8820・8770)・0・1024 未満・65535 超・数でない時は、やさしい文を出して終わりの番号 2 で止まる(工房は立てない)', () => {
  const run = (v) => spawnSync(process.execPath, [path.join(ROOT, 'open.mjs'), '--ブラウザなし', '--番号だけ確かめる'], { cwd: ROOT, env: { ...process.env, NOCODE_KOUBOU_PORT: v }, encoding: 'utf8', timeout: 20000, windowsHide: true });
  for (const v of ['4800', '4801', '4910', '8765', '8820', '8770', '0', '1', '80', '1023', '65536', '99999', '-1', 'abc', '8830x', ' 8830']) {
    const r = run(v);
    assert.equal(r.status, 2, `${JSON.stringify(v)}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /番号は使えません/);
    assert.match(r.stderr, /4800・4801・4910・8765・8820・8770/);
    assert.ok(!/でよい/.test(r.stdout), v);
  }
  for (const v of ['1024', '8830', '9000', '65535']) {
    const r = run(v);
    assert.equal(r.status, 0, `${v}: ${r.stdout}${r.stderr}`);
    assert.match(r.stdout, new RegExp(`番号 ${v} でよい`));
  }
});

// ---- 確かめる.mjs を、にせの試験の置き場で動かす ----
function fakeTests(name, files) {
  const dir = path.join(TMP, name);
  fs.mkdirSync(dir, { recursive: true });
  for (const [f, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, f), body);
  return dir;
}
const runKakunin = (dir, args = []) => spawnSync(process.execPath, [path.join(ROOT, '確かめる.mjs'), ...args], { cwd: ROOT, env: { ...process.env, KAKUNIN_TESTS_DIR: dir }, encoding: 'utf8', timeout: 60000, windowsHide: true });
const OK_T = "import test from 'node:test'; test('いち', () => {}); test('に', () => {});\n";
const NG_T = "import test from 'node:test'; import assert from 'node:assert/strict'; test('通る', () => {}); test('わざと落ちる', () => { assert.equal(1, 2); });\n";

test('K1: 確かめる.mjs は、全部通れば終わりの番号 0・ファイルごとの表と「通った N / 全部 N」の最後の行を出す', () => {
  const dir = fakeTests('k1', { 'a.test.mjs': OK_T, 'b.test.mjs': OK_T, 'x-browser.mjs': 'process.exit(1);\n' });
  const r = runKakunin(dir);
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /a\.test\.mjs\s+\|\s+○\s+\|\s+2 \/\s+2/);
  assert.match(r.stdout, /b\.test\.mjs\s+\|\s+○/);
  assert.ok(r.stdout.trimEnd().split('\n').pop().startsWith('通った 4 / 全部 4'), r.stdout);
  assert.match(r.stdout, /画面の確かめ 1 本.*動かしていません/, '--画面も が無い時は、画面の台本を動かさず、そう言う');
});

test('K2: 確かめる.mjs は、落ちが 1 つでもあれば終わりの番号 1・落ちたファイルと名前を出す(1 ファイルずつ動かす)', () => {
  const dir = fakeTests('k2', { 'a.test.mjs': OK_T, 'b.test.mjs': NG_T });
  const r = runKakunin(dir);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /a\.test\.mjs\s+\|\s+○/);
  assert.match(r.stdout, /b\.test\.mjs\s+\|\s+×\s+\|\s+1 \/\s+2/);
  assert.match(r.stdout, /落ちた物:\s+b\.test\.mjs\s+- わざと落ちる/);
  assert.ok(r.stdout.trimEnd().split('\n').pop().startsWith('通った 3 / 全部 4'), r.stdout);
});

test('K3: 確かめる.mjs は、動かせない試験(読みこめない・1 つも通らない)も落ちに数える', () => {
  const dir = fakeTests('k3', { 'c.test.mjs': "import './nai.mjs';\n" });
  const r = runKakunin(dir);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /c\.test\.mjs\s+\|\s+×/);
});

test('K5: KAKUNIN_TESTS_DIR は、この道具の 出力/_tmp/ の下だけ。外(会社のほかの場所・tests 自身・_tmp の上・.. で抜ける道)なら、何も動かさず終わりの番号 2', () => {
  // 外の物は、すでにある「試験を持たない」フォルダだけを使う(戻して素通りになっても、試験を本当に動かして増えないため。tests 自身は使わない)
  const bads = [path.join(ROOT, 'lib'), path.join(ROOT, 'public'), path.join(ROOT, '出力'), path.dirname(ROOT), path.join(TMP, '..', '..', 'lib'), path.join(TMP, '..', '..'), path.join(path.join(ROOT, '出力', '_tmp'), '..')];
  for (const dir of bads) {
    const r = runKakunin(dir);
    assert.equal(r.status, 2, `${dir}: ${r.stdout}${r.stderr}`);
    assert.match(r.stderr, /KAKUNIN_TESTS_DIR の場所は使えません/);
    assert.ok(!/通った/.test(r.stdout), '何も動かしていない');
  }
  // 中は通る(出力/_tmp/ の下)・_tmp 自身は断る
  const inside = fakeTests('k5', { 'a.test.mjs': OK_T });
  assert.equal(runKakunin(inside).status, 0);
  assert.equal(runKakunin(path.join(ROOT, '出力', '_tmp')).status, 2);
});

test('K2(ミス K2): 画面でない所(spawnSync)で Node が TAP の形を出す版でも、確かめる.mjs は数を読める(子に spec を明示している)', () => {
  const dir = fakeTests('k2tap', { 'a.test.mjs': OK_T, 'b.test.mjs': NG_T });
  const r = spawnSync(process.execPath, [path.join(ROOT, '確かめる.mjs')], { cwd: ROOT, env: { ...process.env, KAKUNIN_TESTS_DIR: dir }, encoding: 'utf8', timeout: 60000, windowsHide: true });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /a\.test\.mjs\s+\|\s+○\s+\|\s+2 \/\s+2/, '子の出し方に関係なく数を読む');
  assert.match(r.stdout, /落ちた物:\s+b\.test\.mjs\s+- わざと落ちる/);
  assert.ok(r.stdout.trimEnd().split('\n').pop().startsWith('通った 3 / 全部 4'), r.stdout);
  assert.match(fs.readFileSync(path.join(ROOT, '確かめる.mjs'), 'utf8'), /'--test',\s*'--test-reporter=spec'/, '子に spec を明示している');
});

test('K4: --画面も を付けると、*-browser.mjs も 1 つずつ動かし、落ちれば終わりの番号 1', (t) => {
  const exe = ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', '/usr/bin/google-chrome', '/opt/pw-browsers/chromium'].some((x) => fs.existsSync(x));
  if (!exe) return t.skip('Chrome も Edge も無い(確かめる.mjs も飛ばす)');
  const dir = fakeTests('k4', { 'a.test.mjs': OK_T, 'ok-browser.mjs': 'process.exit(0);\n', 'ng-browser.mjs': "console.log('× わざと'); process.exit(1);\n" });
  const r = runKakunin(dir, ['--画面も']);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /ok-browser\.mjs\s+\|\s+○/);
  assert.match(r.stdout, /ng-browser\.mjs\s+\|\s+×/);
  assert.ok(r.stdout.trimEnd().split('\n').pop().startsWith('通った 3 / 全部 4'), r.stdout);
});

// ---- この道具のコード(確かめる.mjs・open.mjs・通しの台本)に、消す関数も、シェルの文字列も無い ----
// 注: no-delete.test.mjs は lib/*.mjs と server.mjs だけを見る(child_process を使う物は、調べる対象の外=通信・コマンド実行の禁止と合わないため)。
//     確かめる.mjs・open.mjs・通しの台本は、node を動かす/ブラウザを起こすために child_process を使うので、ここで別に「消す関数が無い・シェルの文字列が無い」を見る。
// 式に「.rm(」の形(fs.promises.rm・fsp.rm など「ほかの物.rm(」)も足した(コード点検の指摘 10)
const DELETE = /\b(unlink|unlinkSync|rmSync|rmdir|rmdirSync|truncate|truncateSync)\s*\(|(?<![.\w])rm\s*\(|\.rm\s*\(|\bfs\.(promises\.)?(rm|unlink|rmdir)\b|Remove-Item|\bdel\s+\/|rimraf/;
const SHELL = /(?<![.\w])(execSync|exec|execFile|execFileSync)\s*\(|shell\s*:\s*true|spawn(Sync)?\(\s*[`'"][^`'"]*\s[^`'"]*[`'"]\s*[,)]/;
const codeOf = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter((l) => !l.trim().startsWith('//')).join('\n');
// 見る物: この道具のコード全部(台本 *-browser.mjs 全部・e2e の試験・public の JS 全部・open.mjs・確かめる.mjs)
const walkFiles = (dir, ok, out = []) => { for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) { const rel = `${dir}/${e.name}`; if (e.isDirectory()) walkFiles(rel, ok, out); else if (ok(e.name)) out.push(rel); } return out; };
const B6_FILES = [
  '確かめる.mjs', 'open.mjs', 'tests/e2e.test.mjs', 'tests/e2e-sample.mjs',
  ...walkFiles('tests', (n) => n.endsWith('-browser.mjs')),
  ...walkFiles('public', (n) => n.endsWith('.js') || n.endsWith('.mjs')),
];
test('B6: 見る物の一覧に、台本 8 本以上と public の JS が入っている(見る物が空にならない)', () => {
  assert.ok(B6_FILES.filter((f) => f.startsWith('tests/') && f.endsWith('-browser.mjs')).length >= 8, B6_FILES.join(' '));
  for (const f of ['public/v4/app.js', 'public/shared/render.mjs', 'public/shared/motion.js', 'tests/flow-browser.mjs', 'tests/canvas-browser.mjs']) assert.ok(B6_FILES.includes(f), f);
});
// public の fetch は、相対の道(/api/ と /site-img/)だけ。外の https:// などへは送らない(コード点検の指摘 10)
const FETCHISH = /(?<![.\w])(?:globalThis\.|win\.)?(fetchFn|fetch|call)\(\s*([^)\n]{0,80})/g;
// ネット版(public/net/)だけは、同じ出どころの静的な道(/templates/ /shared/ /kits/ /fonts/ /canvas.html)も足す(/fonts/ = 字の形。単位 Z4。道の形は kuchi-net.mjs の FONT_SRC が見る)。
// 変数の道は、先頭の「/」を保つ形(rel か ownPath の slice(1) を「/」の後ろに付ける形)だけ。ほかの public の JS には足さない(N16。ミスの記録 N16)
const NET_OK = /^(?:[`'"]\/(?:templates|shared|kits|fonts)\/|[`'"]\/canvas\.html[`'"]|`\/\$\{(?:rel|ownPath)\.slice\(1(?:\)\}`.*)?$)/; // 見る式は最初の「)」で切れるので、`/${rel.slice(1 までも通す
const urlOf = (kind, arg) => (kind === 'call' ? ((/^'(?:GET|POST)',\s*(.*)$/.exec(arg) || [])[1] || '') : arg);
test('B6: public の fetch・fetchFn・call は、/api/ か /site-img/ の相対の道だけ(外の相手へ送らない)', () => {
  let n = 0;
  for (const f of B6_FILES.filter((x) => x.startsWith('public/'))) {
    const c = codeOf(f);
    for (const m of c.matchAll(FETCHISH)) {
      if (/function\s+$/.test(c.slice(Math.max(0, m.index - 20), m.index))) continue; // 定義の行(async function call(...))
      const arg = m[2];
      if (/^(method\s*,|\.\.\.a|opts\.|url\b)/.test(arg)) continue; // 中継(call の中の fetch(url)・(...a) => fetch(...a))は、呼ぶ側を見る
      n++;
      // AI の欄(AI チャット欄 A5): 外へ送ってよいのは net/ai-call.mjs の fetchFn(endpoint, …) の 1 か所だけ。endpoint の既定は ENDPOINT(Anthropic の 1 つ)
      if (f === 'public/net/ai-call.mjs' && m[1] === 'fetchFn' && /^endpoint,/.test(arg)) continue;
      // 大きい直し(設計書_使いながら直すAI 14 章): ai-big-ui.js の call(gh.○○, …) は gh-call.mjs の関数への中継(道は gh-call.mjs の中で組み、send が GitHub の 2 つの道だけに絞る。tests/gh-call.test.mjs)
      if (f === 'public/net/ai-big-ui.js' && m[1] === 'call' && /^gh\.[A-Za-z]+,/.test(arg)) continue;
      // 鍵の窓(設計書_使いながら直すAI 20 章): kagi-client.mjs の call('名前', …) は、鍵の窓の橋への postMessage(送り先は KAGI_ORIGIN だけ。tests/kagi.test.mjs)
      if (f === 'public/net/kagi-client.mjs' && m[1] === 'call' && /^'[A-Za-z]+'/.test(arg)) continue;
      const url = urlOf(m[1], arg);
      assert.match(url, f.startsWith('public/net/') ? new RegExp(`${/^[`'"]\/(api|site-img)\//.source}|${NET_OK.source}`) : /^[`'"]\/(api|site-img)\//, `${f}: ${m[0].slice(0, 100)}`);
    }
  }
  assert.ok(n >= 20, `見た呼び出しの数 ${n}`); // N13 で app.js・assets-panel・canvas・output の fetch を口へ移した(残るのは 口 kuchi.mjs と public/net/ の呼び出し。2026-12-08 に 22。見落としに気づけるよう下限は 20)
});
test('B6: 外の相手へ送る呼び出しの見本(https の fetch・相対でない道)は、上の見方で見つかる', () => {
  for (const bad of ["fetch('https://example.com/x')", 'fetchFn(`//evil.example/a`)', "call('POST', 'http://x/a')"]) {
    const m = new RegExp(FETCHISH.source).exec(bad);
    assert.doesNotMatch(urlOf(m[1], m[2]), /^[`'"]\/(api|site-img)\//, bad);
  }
  for (const good of ["fetch('/api/sites')", 'fetchFn(`/site-img/${a}`)', "call('GET', `/api/sites/${id}`)"]) {
    const m = new RegExp(FETCHISH.source).exec(good);
    assert.match(urlOf(m[1], m[2]), /^[`'"]\/(api|site-img)\//, good);
  }
});
test('B6: ネット版の足した道の見方は、外の相手・変数の道を通さない(public/net の分だけ)', () => {
  for (const good of ["fetchFn('/shared/motion.js')", 'fetchFn(`/kits/${n}.js`)', 'fetchFn(`/templates/${名前}/site.json`)', "fetchFn('/canvas.html', { method: 'HEAD' })", 'fetchFn(`/${rel.slice(1)}`, {})', 'fetchFn(`/${ownPath.slice(1)}`, {})']) {
    const m = new RegExp(FETCHISH.source).exec(good);
    assert.match(urlOf(m[1], m[2]), NET_OK, good);
  }
  for (const bad of ["fetchFn('https://example.com/x')", 'fetchFn(`//evil.example/a`)', 'fetchFn(url)', 'fetchFn(`/${evil}`)', 'fetchFn(`${base}/shared/x`)', "fetchFn('/api/../x')", "fetchFn('/templatesX')"]) {
    const m = new RegExp(FETCHISH.source).exec(bad);
    assert.doesNotMatch(urlOf(m[1], m[2]), NET_OK, bad);
  }
});
for (const f of B6_FILES) {
  test(`B6: ${f} のコードに、消す関数も、シェルの文字列も無い`, () => {
    const c = codeOf(f);
    assert.ok(c.length > (f === 'public/net/gh-config.mjs' || /^public\/kagi\/[a-z]+-start\.mjs$/.test(f) ? 60 : 200)); // gh-config.mjs は置き場の名前など 3 行だけの短いファイル。鍵の窓の入口(*-start.mjs)も短い
    assert.ok(!DELETE.test(c), `消す関数: ${(DELETE.exec(c) || [])[0]}`);
    assert.ok(!SHELL.test(c), `シェルの文字列: ${(SHELL.exec(c) || [])[0]}`);
  });
}
test('B6: 見つける力の確かめ(消す・シェルの見本を渡すと見つける)', () => {
  for (const bad of ['fs.rmSync(x)', 'unlinkSync(x)', 'rimraf(x)', 'await fs.promises.rm(x)', 'await fsp.rm(x, {})']) assert.ok(DELETE.test(bad), bad);
  for (const bad of ["exec('dir')", 'execSync(x)', 'spawn(x, [], { shell: true })', "spawnSync('node a.js', [])"]) assert.ok(SHELL.test(bad), bad);
  for (const good of ["spawnSync(process.execPath, ['--test', f])", "spawn('cmd.exe', ['/c', 'start', '', url])"]) assert.ok(!SHELL.test(good), good);
});

// ---- ミスの記録の番号が重ならない(コード点検の指摘 9: S5・S6 が 2 回出ていた) ----
test('B8: ミスの記録.md の番号(1 列目)が重ならない', { skip: IN_REPO ? 'ミスの記録は作り手の PC にだけある' : false }, () => {
  const ids = fs.readFileSync(path.join(ROOT, 'ミスの記録.md'), 'utf8').split('\n').map((l) => /^\|\s*([A-Z]+\d+)\s*\|/.exec(l)).filter(Boolean).map((m) => m[1]);
  assert.ok(ids.length >= 30, `行の数 ${ids.length}`);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  assert.deepEqual(dup, [], `重なった番号: ${dup.join(' ')}`);
  assert.ok(ids.includes('W1') && ids.includes('W2'), '窓の分(W1・W2)');
});
// ---- 試験の書き方の穴: test(名前, await withApp(...)) のように、関数でなく結果を渡すと、中身が動かないのに通る(開発担当の報告) ----
test('B9: tests/*.test.mjs の test( の 2 つ目は関数(async・(・function・x =>)で、await などの結果を渡していない', () => {
  let n = 0;
  for (const f of fs.readdirSync(path.join(ROOT, 'tests')).filter((x) => x.endsWith('.test.mjs'))) {
    const text = fs.readFileSync(path.join(ROOT, 'tests', f), 'utf8');
    for (const m of text.matchAll(/^[ \t]*test(?:\.\w+)?\(\s*(['"`])((?:\\.|(?!\1)[^\\])*)\1\s*,[ \t\r\n]*([^\n]{0,40})/gm)) {
      n++;
      assert.match(m[3], /^(async\b|\(|function\b|\w+\s*=>|\{)/, `${f}: ${m[2].slice(0, 40)} → ${m[3]}`);
    }
  }
  assert.ok(n >= 150, `見た test の数 ${n}`);
  // 見つける力: 悪い形は上の式で「関数でない」と見える
  const bad = "test('x', await withApp(async () => {}))".match(/^[ \t]*test\(\s*'[^']*',[ \t]*(.*)$/)[1];
  assert.doesNotMatch(bad, /^(async\b|\(|function\b|\w+\s*=>|\{)/);
});

// N13: 画面(絵の欄・窓・書き出しの帯)は、fetch と /site-img/ の道を直に書かない(口 kuchi を通す。ミスの記録 N13)
test('N13: assets-panel.js・canvas.js・output.js に fetch( と /site-img/ の直書きが 0(外すと落ちる)', () => {
  for (const f of ['public/v4/assets-panel.js', 'public/canvas.js', 'public/v4/output.js']) {
    const c = codeOf(f);
    assert.doesNotMatch(c, /(?<![.\w])fetch\(|\bfetchFn\b|globalThis\.fetch|win\.fetch|\/site-img\//, `${f} に fetch か /site-img/ の直書き`);
  }
  for (const f of ['public/v4/assets-panel.js', 'public/canvas.js']) assert.match(fs.readFileSync(path.join(ROOT, f), 'utf8'), /shared\/kuchi\.mjs/, `${f} が口を読んでいない`);
});
