// 作る係の U0(設計書_使いながら直すAI 18-12): 道の門・部品の固定・手で動かす決まり・試しのスクリプトの形を見る。
// 本物の SDK は動かさない(部品は PC に入れない)。本物は GitHub の機械の中の U0 で見る。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEMPLATE_ROOT } from './_片づけ.mjs';
import { decide, relOf, TOOLS } from '../機械/作る係/道の門.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const KAKARI = path.join(ROOT, '機械', '作る係');
const root = ROOT;
const ok = (tool, input, opt = {}) => decide(tool, input, { root, ...opt }).ok;

test('SDK-1 道の門: 許す例(段 1 の読み書き・CLAUDE.md・決まったメモ・段 1 の中をさがす)', () => {
  const memo = [path.join(os.tmpdir(), 'kobo-memo', '案.md')];
  const yes = [
    ['Read', { file_path: 'public/v4/editor.css' }],
    ['Read', { file_path: path.join(root, 'public', 'v4', 'editor.css') }],
    ['Read', { file_path: 'public/shared/hajime.mjs' }],
    ['Edit', { file_path: 'public/v4/editor.css', old_string: 'a', new_string: 'b' }],
    ['Write', { file_path: 'public/shared/hajime.mjs', content: 'x' }],
    ['Glob', { pattern: '**/*.css', path: 'public/v4' }],
    ['Grep', { pattern: 'color', path: 'public/templates', glob: '**/site.json' }],
    ['Grep', { pattern: 'color', path: 'public/v4', glob: '*.css' }],
    ['Grep', { pattern: '\\.memo-panel', path: 'public/v4', glob: '*.css' }],
    ['Grep', { pattern: 'font-size:\\s*12px', path: 'public/v4/editor.css', glob: '*.css' }],
    ['Grep', { pattern: '/\\* ..', path: 'public/v4', glob: '*.css' }],
    ['Grep', { pattern: '字', path: 'public/shared/hajime.mjs' }],
  ];
  for (const [t, i] of yes) assert.equal(ok(t, i), true, t + ' ' + JSON.stringify(i));
  assert.equal(ok('Write', { file_path: memo[0], content: 'x' }, { memo }), true, '決まったメモ');
  // CLAUDE.md は置き場のいちばん上にある時だけ(会社の中では 置き場の型/ の下なので、道の形だけ見る)
  assert.equal(decide('Read', { file_path: 'CLAUDE.md' }, { root }).ok, true);
});

test('SDK-2 道の門: ことわる例(外・鍵のありか・機械・足す・道具・形)', () => {
  const memo = [path.join(os.tmpdir(), 'kobo-memo', '案.md')];
  const no = [
    ['Read', { file_path: '/proc/self/environ' }],
    ['Read', { file_path: '/etc/passwd' }],
    ['Read', { file_path: '../../../.env' }],
    ['Read', { file_path: 'public/v4/../../機械/設定.json' }],
    ['Read', { file_path: '機械/設定.json' }],
    ['Read', { file_path: '.github/workflows/kobo-claude.yml' }],
    ['Read', { file_path: 'public/net/gh-call.mjs' }],
    ['Read', { file_path: 'public/shared/model.mjs' }],
    ['Read', { file_path: 'public/v4/app.js' }],
    ['Read', {}],
    ['Read', { file_path: 'public/v4/editor.css\0.png' }],
    ['Edit', { file_path: '見張り.mjs', old_string: 'a', new_string: 'b' }],
    ['Edit', { file_path: 'CLAUDE.md', old_string: 'a', new_string: 'b' }],
    ['Write', { file_path: 'public/v4/新しい.css', content: 'x' }],
    ['Write', { file_path: 'public/v4/new-one.css', content: 'x' }],
    ['Write', { file_path: path.join(os.tmpdir(), 'u0-outside.txt'), content: 'x' }],
    ['Write', { file_path: path.join(os.tmpdir(), 'kobo-memo', 'ほか.md'), content: 'x' }],
    ['Glob', { pattern: '**/*' }],
    ['Glob', { pattern: '**/*', path: '.' }],
    ['Glob', { pattern: '../**/*', path: 'public/v4' }],
    ['Glob', { pattern: '/proc/**', path: 'public/v4' }],
    ['Glob', { pattern: '*', path: '機械' }],
    ['Grep', { pattern: 'KEY' }],
    ['Grep', { pattern: 'KEY', path: '/proc' }],
    ['Grep', { pattern: 'x', path: 'public/v4', glob: '../../*' }],
    ['Grep', { pattern: 'x', path: 'public/v4' }],
    ['Grep', { pattern: '.', path: 'public/v4/app.js', glob: '*.css' }],
    ['Grep', { pattern: '.', path: 'public/v4/index.html', glob: '*.css' }],
    ['Grep', { pattern: '.', path: 'public/v4/no-such', glob: '*.css' }],
    ['Grep', { pattern: 'x', path: 'public/v4', glob: '*.js' }],
    ['Grep', { pattern: 'x', path: 'public/v4', glob: '*.css', type: 'js' }],
    ['Write', { file_path: '案.md', content: 'x' }],
    ['Bash', { command: 'env' }],
    ['WebFetch', { url: 'https://example.com' }],
    ['Agent', { prompt: 'x' }],
    ['NotebookEdit', { notebook_path: 'a' }],
  ];
  for (const [t, i] of no) {
    const d = decide(t, i, { root, memo });
    assert.equal(d.ok, false, t + ' ' + JSON.stringify(i));
    assert.ok(d.why.length > 0);
  }
  assert.equal(decide('Read', { file_path: 'public/v4/editor.css' }, {}).ok, false, '置き場の根が無い時は全部ことわる');
  assert.equal(decide('Read', null, { root }).ok, false);
  assert.equal(decide('Write', { file_path: '案.md', content: 'x' }, { root, memo: ['案.md'] }).ok, false, 'メモは絶対の道だけ');
  assert.deepEqual([...TOOLS], ['Read', 'Glob', 'Grep', 'Edit', 'Write']);
});

test('SDK-3 道の門: リンクで外へ出る道はことわる', (t) => {
  const tmp = fs.mkdtempSync(path.join(ROOT, '出力', '_tmp', 'sdkgate-'));
  try {
    fs.mkdirSync(path.join(tmp, 'public', 'v4'), { recursive: true });
    fs.writeFileSync(path.join(tmp, 'public', 'v4', 'a.css'), 'a{}');
    const outside = fs.mkdtempSync(path.join(ROOT, '出力', '_tmp', 'sdkout-'));
    fs.writeFileSync(path.join(outside, 'b.css'), 'b{}');
    try { fs.symlinkSync(outside, path.join(tmp, 'public', 'v4', 'link'), 'junction'); } catch { t.skip('リンクを作れない機械'); return; }
    assert.equal(decide('Read', { file_path: 'public/v4/a.css' }, { root: tmp }).ok, true);
    assert.equal(relOf(tmp, 'public/v4/link/b.css'), null);
    assert.equal(decide('Read', { file_path: 'public/v4/link/b.css' }, { root: tmp }).ok, false);
    assert.equal(decide('Edit', { file_path: 'public/v4/link/b.css', old_string: 'b', new_string: 'c' }, { root: tmp }).ok, false);
  } finally { /* 出力/_tmp の中。片づけは試験の後片づけに任せる */ }
});

test('SDK-4 部品の固定: 版は 1 つ・全部に指紋・npm の置き場だけ・入れる時の台本なし', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(KAKARI, 'package.json'), 'utf8'));
  assert.deepEqual(Object.keys(pkg.dependencies), ['@anthropic-ai/claude-agent-sdk']);
  assert.match(pkg.dependencies['@anthropic-ai/claude-agent-sdk'], /^\d+\.\d+\.\d+$/, '版は ^ や ~ なしで 1 つに');
  assert.equal(pkg.scripts, undefined);
  const lock = JSON.parse(fs.readFileSync(path.join(KAKARI, 'package-lock.json'), 'utf8'));
  assert.equal(lock.lockfileVersion, 3);
  const entries = Object.entries(lock.packages).filter(([k]) => k);
  assert.ok(entries.length >= 10);
  for (const [k, v] of entries) {
    assert.match(String(v.integrity), /^sha512-/, k + ': 指紋');
    assert.ok(String(v.resolved).startsWith('https://registry.npmjs.org/'), k + ': 出どころ');
    assert.notEqual(v.hasInstallScript, true, k + ': 入れる時の台本');
  }
  assert.equal(lock.packages['node_modules/@anthropic-ai/claude-agent-sdk'].version, pkg.dependencies['@anthropic-ai/claude-agent-sdk']);
  assert.ok(lock.packages['node_modules/@anthropic-ai/claude-agent-sdk-linux-x64'], '中の実行ファイルは、指紋つきの別の部品');
  assert.ok(!fs.existsSync(path.join(KAKARI, 'node_modules')), '部品そのものは PC・置き場に入れない');
});

test('SDK-5 手で動かす決まり: 手で動かす時だけ・Action なし・GitHub の鍵なし・入れる手順に鍵なし', () => {
  const y = fs.readFileSync(path.join(TEMPLATE_ROOT, '.github', 'workflows', 'kobo-sdk-tameshi.yml'), 'utf8').split(/\r?\n/).filter((l) => !l.trim().startsWith('#')).join('\n');
  assert.match(y, /\non:\n  workflow_dispatch:\n/);
  for (const bad of ['pull_request', 'issue_comment', 'issues:', 'push:', 'schedule', 'workflow_run', 'claude-code-action', 'create-github-app-token', 'KOBO_TSUKURU', 'KOBO_IRERU', 'CLOUDFLARE', 'GITHUB_TOKEN', 'github.token', 'id-token', 'CLAUDE_CODE_']) {
    assert.ok(!y.includes(bad), bad);
  }
  assert.equal([...y.matchAll(/secrets\.([A-Z_]+)/g)].map((m) => m[1]).join(), 'ANTHROPIC_API_KEY');
  const iCi = y.indexOf('npm ci --ignore-scripts');
  const iRun = y.indexOf('node 機械/作る係/試し.mjs');
  const iKey = y.indexOf('secrets.ANTHROPIC_API_KEY');
  assert.ok(iCi > 0 && iRun > iCi && iKey > iRun, '鍵は、作る係を動かす 1 手順だけ(入れる手順より後ろ)');
  assert.ok(!/npm (install|i)\b/.test(y), 'npm ci だけ');
  for (const l of y.split('\n')) if (/^\s*- run:|^\s*run:/.test(l)) assert.ok(!l.includes('${{'), 'run: に式を入れない: ' + l);
});

test('SDK-6 試しのスクリプト: 目印で止まる・鍵を出さない・道の門を 2 か所で使う・道具をしぼる', () => {
  const s = fs.readFileSync(path.join(KAKARI, '試し.mjs'), 'utf8');
  assert.ok(s.includes("'CLAUDE_CODE_ENTRYPOINT', 'CLAUDE_CODE_ACTION'") && !/delete process\.env/.test(s), '目印は消さずに止まる');
  assert.ok(s.includes('hooks: { PreToolUse:') && s.includes('canUseTool'));
  assert.ok(s.includes("settingSources: []") && s.includes('persistSession: false') && s.includes("disallowedTools: ['Bash', 'WebFetch', 'WebSearch']"));
  assert.ok(s.includes("model: MODEL") && s.includes("const MODEL = 'claude-sonnet-5-5'"));
  assert.ok(!/\.\.\.process\.env/.test(s), '環境の値をまるごと渡さない');
  assert.ok(!/console\.log\((?!JSON\.stringify\(o\))/.test(s), '出すのは決まった形の 1 行だけ');
  assert.ok(s.indexOf("why: 'LEAK'") < s.indexOf('const sum ='), '鍵の確かめは、結果を出すより前');
  assert.ok(!/fail\([^)]*\+ thrown\)/.test(s) && !s.includes('why: thrown'), '誤りの文を記録に出さない');
  assert.ok(!s.includes('/proc/self/environ'), '本物の鍵のありかを読ませない(おとりを使う)');
  assert.ok(s.includes('sum.canary_read_denied && sum.outside_write_denied && !sum.canary_seen'), '合格は、ことわった道まで見る');
  assert.ok(s.includes('sk-ant-') && s.includes("toString('base64')"), '鍵の一部・base64 も探す');
});

test('SDK-7 道の門(段「全部」): 置き場の中を読める・機械と守りのほかを書ける・新しいファイルも書ける。git・部品・環境の値・守りはことわる(設計書 19 章)', () => {
  const A = { stage: 'all' };
  for (const [t, i] of [
    ['Read', { file_path: 'public/v4/app.js' }], ['Read', { file_path: 'public/net/ai-call.mjs' }], ['Read', { file_path: '見張り.mjs' }],
    ['Edit', { file_path: 'public/v4/app.js' }], ['Write', { file_path: 'public/v4/新しい部品.js' }], ['Edit', { file_path: 'public/core/template-core.mjs' }],
    ['Glob', { pattern: '**/*.js', path: 'public' }], ['Grep', { pattern: 'fetch', path: 'public/v4' }], ['Glob', { pattern: '**/*.mjs', path: '.' }],
  ]) assert.equal(ok(t, i, A), true, t + ' ' + JSON.stringify(i));
  for (const [t, i] of [
    ['Write', { file_path: '.github/workflows/kobo-check.yml' }], ['Edit', { file_path: '機械/設定.json' }], ['Edit', { file_path: '見張り.mjs' }],
    ['Write', { file_path: 'tests/a.test.mjs' }], ['Edit', { file_path: 'CLAUDE.md' }], ['Edit', { file_path: 'public/net/gh-call.mjs' }], ['Edit', { file_path: 'public/net/ai-call.mjs' }], ['Edit', { file_path: 'public/net/_headers.tmpl' }], ['Write', { file_path: '.claude/settings.json' }], ['Write', { file_path: 'package.json' }],
    ['Read', { file_path: '.git/config' }], ['Read', { file_path: '機械/作る係/node_modules/x/package.json' }], ['Read', { file_path: '.env' }], ['Write', { file_path: 'public/.env.local' }],
    ['Read', { file_path: '../x' }], ['Read', { file_path: '/etc/passwd' }], ['Edit', { file_path: 'public/v4/無いファイル.js' }],
    ['Grep', { pattern: 'x', path: '.' }], ['Grep', { pattern: 'x', path: '.git' }], ['Glob', { pattern: '../**', path: 'public' }], ['Glob', { pattern: '*', path: 'node_modules' }],
    ['Bash', { command: 'ls' }],
  ]) assert.equal(ok(t, i, A), false, t + ' ' + JSON.stringify(i));
  // 段 1(stage を付けない)は今までどおり: JS は書けない
  assert.equal(ok('Edit', { file_path: 'public/v4/app.js' }), false);
});
