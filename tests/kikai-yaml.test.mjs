// 機械の決まり(置き場の型/.github/workflows/*.yml)を YAML として読み、job ごとに秘密・権限・動かす物を見る(設計書 15-3・15-5 の 3・9)
// 部品を入れないので、この置き場の決まりが使う形だけを読む小さな読み手を使う(読めない形があれば落ちる)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TEMPLATE_ROOT } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DIR = path.join(TEMPLATE_ROOT, '.github', 'workflows');

// ---- 小さな YAML の読み手(字下げの地図・- の並び・[a, b]・{}・'字'・"字") ----
function scalar(s) {
  const t = s.trim();
  if (t === '{}') return {};
  if (t === '[]') return [];
  if (t.startsWith('[') && t.endsWith(']')) return t.slice(1, -1).split(',').map((x) => scalar(x));
  if ((t.startsWith("'") && t.endsWith("'")) || (t.startsWith('"') && t.endsWith('"') && !t.slice(1, -1).includes('"'))) return t.slice(1, -1);
  if (t === 'true') return true;
  if (t === 'false') return false;
  if (/^\d+$/.test(t)) return Number(t);
  return t;
}
export function parseYaml(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith('#')).map((l) => ({ ind: l.length - l.trimStart().length, s: l.trim() }));
  let i = 0;
  function block(ind) {
    if (i >= lines.length || lines[i].ind < ind) return null;
    if (lines[i].s.startsWith('- ')) {
      const arr = [];
      while (i < lines.length && lines[i].ind === ind && lines[i].s.startsWith('- ')) {
        const rest = lines[i].s.slice(2);
        if (/^[A-Za-z_-][\w.-]*:( |$)/.test(rest)) { lines[i] = { ind: ind + 2, s: rest }; arr.push(map(ind + 2)); }
        else { arr.push(scalar(rest)); i++; }
      }
      return arr;
    }
    return map(ind);
  }
  function map(ind) {
    const o = {};
    while (i < lines.length && lines[i].ind === ind && !lines[i].s.startsWith('- ')) {
      const s = lines[i].s;
      const k = s.indexOf(':');
      if (k <= 0 || (s[k + 1] !== undefined && s[k + 1] !== ' ')) throw new Error('読めない行: ' + s);
      const key = s.slice(0, k);
      const v = s.slice(k + 1).trim();
      i++;
      if (v) o[key] = scalar(v);
      else o[key] = i < lines.length && lines[i].ind > ind ? block(lines[i].ind) : null;
      if (Object.hasOwn(o, key) && o[key] === undefined) throw new Error('値なし: ' + key);
    }
    if (i < lines.length && lines[i].ind > ind) throw new Error('字下げが合わない行: ' + lines[i].s);
    return o;
  }
  const r = block(0);
  if (i !== lines.length) throw new Error('読み残し: ' + lines[i].s);
  return r;
}

const FILES = ['kobo-claude.yml', 'kobo-check.yml', 'kobo-kubaru.yml', 'kobo-iru.yml', 'kobo-sdk-tameshi.yml'];
// コメントの行は外して見る(「使わない」と書いた説明で落ちないように)
const raw = Object.fromEntries(FILES.map((f) => [f, fs.readFileSync(path.join(DIR, f), 'utf8').split(/\r?\n/).filter((l) => !l.trim().startsWith('#')).join('\n')]));
const wf = Object.fromEntries(FILES.map((f) => [f, parseYaml(raw[f])]));
const steps = (job) => job.steps || [];
const jobsOf = (f) => Object.entries(wf[f].jobs);
const READ_ONLY = new Set(['read', 'none']);
const SECRET = /\$\{\{\s*secrets\.([A-Z_]+)\s*\}\}/g;

test('KY-0 読み手: この形を読める・読めない形は落ちる', () => {
  assert.deepEqual(parseYaml('a: 1\nb:\n  - c: x\n    d: [p, q]\n  - y\n'), { a: 1, b: [{ c: 'x', d: ['p', 'q'] }, 'y'] });
  assert.throws(() => parseYaml('a: 1\n   b: 2\n'));
  assert.throws(() => parseYaml('a:x\n'));
  assert.deepEqual(Object.keys(wf).sort(), [...FILES].sort());
  for (const f of FILES) assert.ok(wf[f].jobs && Object.keys(wf[f].jobs).length >= 1, f);
});

test('KY-1 どの決まりも: いちばん上の権限は空か読むだけ・pull_request_target なし・allowed_non_write_users なし・使う部品は決まった 4 つ', () => {
  const USES = new Set(['actions/checkout@v4', 'actions/setup-node@v4', 'actions/create-github-app-token@v1', 'anthropics/claude-code-action@v1']);
  for (const f of FILES) {
    const top = wf[f].permissions;
    assert.ok(top && typeof top === 'object' && Object.values(top).every((v) => READ_ONLY.has(v)), f + ': いちばん上の権限');
    assert.ok(!Object.hasOwn(wf[f].on, 'pull_request_target'), f);
    assert.ok(!raw[f].includes('pull_request_target') && !raw[f].includes('allowed_non_write_users'), f);
    for (const [name, job] of jobsOf(f)) {
      assert.ok(job.permissions && typeof job.permissions === 'object', `${f} ${name}: job ごとの権限を書く`);
      for (const [k, v] of Object.entries(job.permissions)) assert.ok(READ_ONLY.has(v) || (k === 'id-token' && v === 'write' && name === 'claude'), `${f} ${name}: ${k}=${v}`);
      assert.ok(Number.isInteger(job['timeout-minutes']) && job['timeout-minutes'] <= 30, `${f} ${name}: 時間の上限`);
      for (const s of steps(job)) if (s.uses) assert.ok(USES.has(s.uses), `${f} ${name}: ${s.uses}`);
    }
  }
});

test('KY-2 run: に ${{ }} を入れない(字は env から)・頼みの欄の題・本文・書きこみ・枝の名前を使わない', () => {
  const BAD = [/github\.event\.[\w.]*\.(title|body)\b/, /comment\.body/, /head_ref/, /head\.ref/, /github\.event\.issue\.title/];
  for (const f of FILES) {
    for (const [name, job] of jobsOf(f)) {
      for (const s of steps(job)) {
        if (s.run !== undefined) assert.ok(!String(s.run).includes('${{'), `${f} ${name}: run に式 ${s.run}`);
      }
    }
    // 字を見るのは job の if: の式だけ(run: と env: と with: には入れない)
    for (const [name, job] of jobsOf(f)) {
      const inSteps = JSON.stringify(steps(job)) + JSON.stringify(job.env || {}) + JSON.stringify(job.outputs || {});
      for (const re of BAD) assert.ok(!re.test(inSteps), `${f} ${name}: ${re}`);
    }
    const ifOnly = raw[f].split('\n').filter((l) => !/^\s*if: /.test(l)).join('\n');
    for (const re of BAD) assert.ok(!re.test(ifOnly), `${f}: if: の外に ${re}`);
  }
  // 門は、人の書きこみの @claude の時だけ動く
  const gif = wf['kobo-claude.yml'].jobs.gate.if;
  assert.match(gif, /comment\.user\.type == 'User'/); assert.match(gif, /contains\(github\.event\.comment\.body, '@claude'\)/);
  assert.match(gif, /issue\.user\.type == 'User'/);
});

test('KY-3 取り出しは全部 persist-credentials: false・配る係と入れる係は main だけを取り出す(申し出のプログラムを動かさない)', () => {
  for (const f of FILES) {
    for (const [name, job] of jobsOf(f)) {
      for (const s of steps(job).filter((x) => x.uses === 'actions/checkout@v4')) {
        assert.equal(s.with?.['persist-credentials'], false, `${f} ${name}`);
        if (f !== 'kobo-check.yml' || name === 'watch') assert.equal(s.with?.ref, 'main', `${f} ${name}: main を取り出す`);
      }
    }
  }
  // 申し出の側を取り出すのは、秘密の無い ③ の試験だけ
  const t = wf['kobo-check.yml'].jobs.tests;
  assert.equal(steps(t).find((s) => s.uses === 'actions/checkout@v4').with.ref, undefined);
});

test('KY-4 確かめ(②③)は秘密なし・Environment なし・読むだけ', () => {
  assert.ok(!raw['kobo-check.yml'].includes('secrets.'));
  assert.ok(!raw['kobo-check.yml'].includes('vars.'));
  for (const [name, job] of jobsOf('kobo-check.yml')) {
    assert.equal(job.environment, undefined, name);
    assert.deepEqual(job.permissions, { contents: 'read' }, name);
  }
  assert.deepEqual(wf['kobo-check.yml'].on, { pull_request: { branches: ['main'] } });
});

test('KY-5 鍵の置き場: 入れるアプリと Cloudflare は kobo-main だけ・Anthropic と作るアプリは kobo-claude だけ', () => {
  const WHERE = { KOBO_IRERU_KEY: 'kobo-main', CLOUDFLARE_API_TOKEN: 'kobo-main', ANTHROPIC_API_KEY: 'kobo-claude', KOBO_TSUKURU_KEY: 'kobo-claude' };
  let seen = 0;
  for (const f of FILES) {
    for (const [name, job] of jobsOf(f)) {
      const text = JSON.stringify(job);
      for (const m of text.matchAll(SECRET)) {
        seen++;
        assert.ok(Object.hasOwn(WHERE, m[1]), `${f} ${name}: 知らない秘密 ${m[1]}`);
        assert.equal(job.environment, WHERE[m[1]], `${f} ${name}: ${m[1]} は ${WHERE[m[1]]} の job だけ`);
      }
    }
  }
  assert.ok(seen >= 8, '秘密を使う所を数えた');
});

test('KY-6 Claude の job: 門と別・モデル固定・回数 30・30 分・同時 1 つ・Bash と Web を使わせない・動く出来事は 2 つだけ', () => {
  const w = wf['kobo-claude.yml'];
  assert.deepEqual(w.on, { issue_comment: { types: ['created'] }, issues: { types: ['opened'] } });
  const { gate, claude, after } = w.jobs;
  assert.equal(gate.environment, 'kobo-main');
  assert.ok(gate.concurrency?.group && gate.concurrency['cancel-in-progress'] === false);
  assert.equal(claude.needs, 'gate');
  assert.match(claude.if, /needs\.gate\.outputs\.go == 'true'/);
  assert.equal(claude.environment, 'kobo-claude');
  assert.equal(claude['timeout-minutes'], 30);
  assert.ok(claude.concurrency?.group && claude.concurrency['cancel-in-progress'] === false);
  const act = steps(claude).find((s) => s.uses === 'anthropics/claude-code-action@v1');
  const args = act.with.claude_args;
  assert.match(args, /--model claude-sonnet-5-5(\s|$)/);
  assert.match(args, /--max-turns 30(\s|$)/);
  assert.match(args, /--disallowedTools "Bash,WebFetch,WebSearch"/);
  // ファイルを直す道具を許す(許さないと、機械の Claude は読むだけで終わる。2026-12-11 の初めての本物の試しで分かった)。Bash は止めたまま
  assert.match(args, /--allowedTools "Edit,MultiEdit,Write"(\s|$)/);
  assert.doesNotMatch(args, /--allowedTools "[^"]*Bash/);
  assert.equal(act.with.prompt, undefined, '頼みの欄の字を prompt に入れない');
  assert.ok(!Object.keys(act.with).some((k) => /allowed_non_write|allowed_bots/.test(k)));
  assert.match(after.if, /always\(\)/);
  assert.deepEqual(after.needs, ['gate', 'claude']);
  assert.equal(after.environment, 'kobo-main');
  assert.match(steps(after).find((s) => s.run).run, /門\.mjs 後 --結果 "\$CLAUDE_RESULT"/);
});

test('KY-7 配る係と入れる係: 動く出来事・印ごとの job・確かめの決まりの名前', () => {
  const k = wf['kobo-kubaru.yml'];
  assert.deepEqual(k.on.workflow_run, { workflows: ['kobo-check'], types: ['completed'] });
  assert.deepEqual(k.on.push, { branches: ['main'] });
  assert.equal(wf['kobo-check.yml'].name, 'kobo-check', '配る係が見る名前と同じ');
  assert.ok(steps(k.jobs.preview).some((s) => s.run === 'node 機械/配る係.mjs 後'));
  assert.ok(steps(k.jobs.preview).some((s) => /failure\(\)/.test(s.if || '') && s.run === 'node 機械/配る係.mjs 落ちた'));
  for (const s of steps(k.jobs.preview).filter((x) => x.run && /wrangler/.test(x.run))) assert.match(s.run, /--branch "pr-\$KOBO_PR"/);
  const i = wf['kobo-iru.yml'];
  assert.deepEqual(i.on, { issues: { types: ['labeled'] } });
  assert.match(i.jobs.put.if, /kobo:merge/); assert.match(i.jobs.put.if, /kobo:close/);
  assert.match(i.jobs.revert.if, /kobo:revert/);
  assert.ok(i.concurrency?.group);
});
