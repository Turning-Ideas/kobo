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
  const USES = new Set(['actions/checkout@v4', 'actions/setup-node@v4', 'actions/create-github-app-token@v1', 'actions/upload-artifact@v4', 'actions/download-artifact@v4']);
  for (const f of FILES) {
    const top = wf[f].permissions;
    assert.ok(top && typeof top === 'object' && Object.values(top).every((v) => READ_ONLY.has(v)), f + ': いちばん上の権限');
    assert.ok(!Object.hasOwn(wf[f].on, 'pull_request_target'), f);
    assert.ok(!raw[f].includes('pull_request_target') && !raw[f].includes('allowed_non_write_users'), f);
    for (const [name, job] of jobsOf(f)) {
      assert.ok(job.permissions && typeof job.permissions === 'object', `${f} ${name}: job ごとの権限を書く`);
      for (const [k, v] of Object.entries(job.permissions)) assert.ok(READ_ONLY.has(v), `${f} ${name}: ${k}=${v}`);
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
        // 配る係の作る job は、決める job が見た main の指紋(base)か、push された main の指紋を取り出す(どちらも main の物。20-7 の 1)
        const okRef = f === 'kobo-kubaru.yml' ? ['main', '${{ needs.preview-judge.outputs.base }}', '${{ github.sha }}'] : ['main'];
        if (f !== 'kobo-check.yml' || name === 'watch') assert.ok(okRef.includes(s.with?.ref), `${f} ${name}: main を取り出す(${s.with?.ref})`);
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

const secretsIn = (x) => [...JSON.stringify(x).matchAll(SECRET)].map((m) => m[1]).sort();
const useOf = (job, name) => steps(job).find((s) => s.uses === name);

test('KY-6 大きい直しの決まり: 4 つの job・作る係は 30 分で同時 1 つ・動く出来事は 2 つだけ', () => {
  const w = wf['kobo-claude.yml'];
  assert.deepEqual(w.on, { issue_comment: { types: ['created'] }, issues: { types: ['opened'] } });
  assert.deepEqual(Object.keys(w.jobs), ['gate', 'claude', 'dasu', 'after']);
  assert.equal(w.env, undefined, '決まり全体の env は置かない(鍵が全部の job に広がる)');
  const { gate, claude, dasu, after } = w.jobs;
  assert.equal(gate.environment, 'kobo-main');
  assert.ok(gate.concurrency?.group && gate.concurrency['cancel-in-progress'] === false);
  // 仲間は 1 列・外の人は人ごと(外の人が、仲間の順番待ちを取り消せない)
  assert.equal(gate.concurrency.group, `kobo-gate-\${{ contains(fromJSON('["OWNER","MEMBER","COLLABORATOR"]'), github.event.comment.author_association || github.event.issue.author_association) && 'nakama' || github.actor }}`);
  assert.equal(claude.needs, 'gate');
  assert.match(claude.if, /needs\.gate\.outputs\.go == 'true'/);
  assert.equal(claude.environment, 'kobo-claude');
  assert.equal(claude['timeout-minutes'], 30);
  assert.ok(claude.concurrency?.group && claude.concurrency['cancel-in-progress'] === false);
  // 出す係は、作る係がうまくいった時だけ(if: を書かない。always() を付けると失敗の包みも出る)
  assert.equal(dasu.needs, 'claude');
  assert.equal(dasu.if, undefined);
  assert.equal(dasu.environment, 'kobo-claude');
  assert.match(after.if, /always\(\)/);
  assert.deepEqual(after.needs, ['gate', 'claude', 'dasu']);
  assert.equal(after.environment, 'kobo-main');
  const run = steps(after).find((s) => s.run);
  assert.equal(run.run, 'node 機械/門.mjs 後 --作る "$CLAUDE_RESULT" --出す "$DASU_RESULT" --断り "$REFUSED" --理由 "$REDO"');
  assert.equal(run.env.CLAUDE_RESULT, '${{ needs.claude.result }}');
  assert.equal(run.env.DASU_RESULT, '${{ needs.dasu.result }}');
  assert.equal(run.env.REFUSED, '${{ needs.dasu.outputs.refused || needs.claude.outputs.refused }}');
  assert.equal(dasu.outputs.refused, '${{ steps.put.outputs.refused }}');
  // 出す係が止めた理由が、門まで届く
  assert.equal(run.env.REDO, '${{ needs.dasu.outputs.redo }}');
  assert.equal(dasu.outputs.redo, '${{ steps.put.outputs.redo }}');
  assert.equal(steps(dasu).find((s) => s.id === 'put').run, 'node 機械/出す係.mjs');
});

test('KY-10 前の書きこみ: 門が集めて包みにし、作る係が同じ場所で受け取る', () => {
  const { gate, claude } = wf['kobo-claude.yml'].jobs;
  const up = useOf(gate, 'actions/upload-artifact@v4');
  const down = useOf(claude, 'actions/download-artifact@v4');
  const before = steps(gate).find((s) => s.id === 'gate');
  const make = steps(claude).find((s) => s.id === 'make');
  assert.equal(up.if, "${{ steps.gate.outputs.go == 'true' }}");
  assert.equal(up.with.name, down.with.name);
  assert.equal(up.with.path, down.with.path);
  assert.equal(up.with['retention-days'], 1);
  // 渡し損ねても job は落とさない(落とすと、画面が「作っています」のまま止まる)
  assert.equal(up['continue-on-error'], true);
  assert.equal(down['continue-on-error'], true);
  assert.equal(before.env.KOBO_HISTORY, up.with.path + '/kakikomi.json');
  assert.equal(make.env.KOBO_HISTORY, before.env.KOBO_HISTORY);
  assert.ok(steps(claude).indexOf(down) < steps(claude).indexOf(make), '受け取ってから動かす');
});

test('KY-8 鍵を分ける: AI の job に GitHub の鍵が無い・出す係に Anthropic の鍵が無い・Action を使わない', () => {
  const { claude, dasu } = wf['kobo-claude.yml'].jobs;
  assert.deepEqual(secretsIn(claude), ['ANTHROPIC_API_KEY']);
  for (const bad of ['create-github-app-token', 'KOBO_TOKEN', 'GITHUB_TOKEN', 'github.token', 'KOBO_TSUKURU', 'KOBO_IRERU']) assert.ok(!JSON.stringify(claude).includes(bad), 'claude: ' + bad);
  assert.deepEqual(secretsIn(dasu), ['KOBO_TSUKURU_KEY']);
  assert.ok(!/ANTHROPIC|claude-agent-sdk|npm /.test(JSON.stringify(dasu)), '出す係は AI も外の部品も使わない');
  for (const f of FILES) assert.ok(!raw[f].includes('claude-code-action'), f);
  // 鍵を持つ手順は 1 つだけ。部品を入れる手順には渡さない・入れる時の台本は動かさない
  assert.equal(claude.env, undefined);
  const withKey = steps(claude).filter((s) => secretsIn(s).length);
  assert.deepEqual(withKey.map((s) => s.run), ['node 機械/作る係/作る.mjs']);
  const ci = steps(claude).find((s) => /npm /.test(s.run || ''));
  assert.equal(ci.run, 'npm ci --ignore-scripts');
  assert.equal(ci['working-directory'], '機械/作る係');
  assert.equal(ci.env, undefined);
});

test('KY-9 包みの受け渡し: 名前と場所が合う・1 日で消える・値は包みの外(job の出力)で渡す', () => {
  const { claude, dasu } = wf['kobo-claude.yml'].jobs;
  const up = useOf(claude, 'actions/upload-artifact@v4').with;
  const down = useOf(dasu, 'actions/download-artifact@v4').with;
  const make = steps(claude).find((s) => s.id === 'make');
  assert.equal(up.name, down.name);
  assert.equal(up.path, make.env.KOBO_WORK + '/tsutsumi');
  assert.equal(up['retention-days'], 1);
  assert.equal(up['if-no-files-found'], 'error');
  const dasuRun = steps(dasu).find((s) => s.run);
  assert.equal(dasuRun.run, 'node 機械/出す係.mjs');
  assert.equal(dasuRun.env.KOBO_BUNDLE, down.path);
  // 出す係が読む値が全部渡っていて、作る係がその名前で返している
  const src = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
  const wanted = [...new Set([...src('機械/出す係.mjs').matchAll(/env\.(KOBO_[A-Z]+)/g)].map((m) => m[1]))].sort();
  assert.deepEqual(Object.keys(dasuRun.env).sort(), wanted);
  for (const k of ['base', 'refused', 'turns', 'cost']) {
    assert.equal(claude.outputs[k], '${{ steps.make.outputs.' + k + ' }}', k);
    assert.equal(dasuRun.env['KOBO_' + k.toUpperCase()], '${{ needs.claude.outputs.' + k + ' }}', k);
    assert.ok(src('機械/作る係/作る.mjs').includes(`output('${k}'`), k);
  }
});

test('KY-7 配る係と入れる係: 動く出来事・印ごとの job・確かめの決まりの名前', () => {
  const k = wf['kobo-kubaru.yml'];
  assert.deepEqual(k.on.workflow_run, { workflows: ['kobo-check'], types: ['completed'] });
  assert.deepEqual(k.on.push, { branches: ['main'] });
  assert.equal(wf['kobo-check.yml'].name, 'kobo-check', '配る係が見る名前と同じ');
  assert.deepEqual(Object.keys(k.jobs).sort(), ['preview-after', 'preview-build', 'preview-judge', 'preview-upload', 'production-build', 'production-upload']);
  assert.ok(steps(k.jobs['preview-after']).some((s) => s.run === 'node 機械/配る係.mjs 後' && /preview-upload\.result == 'success'/.test(s.if)));
  assert.ok(steps(k.jobs['preview-after']).some((s) => s.run === 'node 機械/配る係.mjs 落ちた' && /preview-upload\.result != 'success'/.test(s.if)));
  assert.match(k.jobs['preview-after'].if, /always\(\)/, '作る・上げるが落ちても failed を書く');
  for (const s of steps(k.jobs['preview-upload']).filter((x) => x.run && /wrangler/.test(x.run))) assert.match(s.run, /--branch "pr-\$KOBO_PR"/);
  assert.ok(steps(k.jobs['production-upload']).some((s) => /wrangler@[0-9.]+ pages deploy kagi .*--branch kagi$/.test(s.run || '')), '鍵の窓は kagi の枝');
  assert.ok(steps(k.jobs['production-build']).some((s) => /ネット用に作る\.mjs --鍵の窓 /.test(s.run || '')));
  assert.ok(!steps(k.jobs['preview-build']).some((s) => /--鍵の窓/.test(s.run || '')), '試しでは鍵の窓を作らない');
  const i = wf['kobo-iru.yml'];
  assert.deepEqual(i.on, { issues: { types: ['labeled'] } });
  assert.match(i.jobs.put.if, /kobo:merge/); assert.match(i.jobs.put.if, /kobo:close/);
  assert.match(i.jobs.revert.if, /kobo:revert/);
  assert.ok(i.concurrency?.group);
});

test('KY-8 配る係の鍵の分け方(20-7 の 1): 重ねて作る job は秘密なし・Environment なし。上げる job は取り出さず node を動かさず、wrangler は正確な版', () => {
  const k = wf['kobo-kubaru.yml'];
  const text = (job) => JSON.stringify(job);
  for (const n of ['preview-build', 'production-build']) {
    const j = k.jobs[n];
    assert.equal(j.environment, undefined, n);
    assert.ok(!/secrets\.|vars\.|steps\.token/.test(text(j)), n + ': 秘密が無い');
    assert.deepEqual(j.permissions, { contents: 'read' }, n);
  }
  assert.ok(steps(k.jobs['preview-build']).some((s) => s.run === 'node 機械/配る係.mjs 重ねる'), '重ねるのは作る job');
  for (const n of ['preview-judge', 'preview-upload', 'preview-after', 'production-upload']) {
    assert.ok(!steps(k.jobs[n]).some((s) => /重ねる|ネット用に作る|ネット用を確かめる/.test(s.run || '')), n + ': 鍵のある job では重ねない・作らない');
  }
  for (const n of ['preview-upload', 'production-upload']) {
    const st = steps(k.jobs[n]);
    assert.ok(!st.some((s) => s.uses === 'actions/checkout@v4' || s.uses === 'actions/setup-node@v4'), n + ': 取り出さない');
    assert.ok(st.filter((s) => s.run).every((s) => /^npx --yes wrangler@\d+\.\d+\.\d+ pages deploy (site|kagi) /.test(s.run)), n + ': wrangler だけ・正確な版');
    assert.deepEqual(k.jobs[n].permissions, {}, n);
  }
  for (const [n, j] of Object.entries(k.jobs)) if (/CLOUDFLARE_API_TOKEN/.test(text(j))) assert.ok(/-upload$/.test(n), n + ': Cloudflare の鍵は上げる job だけ');
  for (const [n, j] of Object.entries(k.jobs)) if (/KOBO_IRERU_KEY/.test(text(j))) assert.ok(['preview-judge', 'preview-after'].includes(n), n + ': GitHub アプリの鍵は決める・書く job だけ');
  assert.ok(!/wrangler@4 /.test(raw['kobo-kubaru.yml']), '版の幅(@4)で取らない');
});

test('KY-11 試しの配りの作る段は、札ではなく土台の main と比べる(設計書_kobo案2 2-3)。本番の段は今のまま', () => {
  const k = wf['kobo-kubaru.yml'];
  const pb = steps(k.jobs['preview-build']);
  const lay = pb.findIndex((s) => s.run === 'node 機械/配る係.mjs 重ねる');
  const build = pb.findIndex((s) => /^node ネット用に作る\.mjs /.test(s.run || ''));
  assert.ok(lay >= 0 && build > lay, '重ねる段が、作る段より前にある');
  const b = pb[build];
  assert.match(b.run, /--土台 "\$KOBO_BASE"/);
  assert.match(b.run, /--申し出の種類 "\$KOBO_MODE"/);
  assert.match(b.run, /--版なしで作る/);
  assert.equal(b.env.KOBO_BASE, '${{ needs.preview-judge.outputs.base }}');
  assert.equal(b.env.KOBO_MODE, '${{ needs.preview-judge.outputs.mode }}');
  assert.equal(pb[lay].env.KOBO_BASE, b.env.KOBO_BASE, '重ねる段と同じ土台');
  for (const s of steps(k.jobs['production-build'])) assert.ok(!/--土台|--申し出の種類/.test(s.run || ''), '本番の段は札の見張りのまま');
  for (const [f, t] of Object.entries(raw)) assert.ok(!/--見張りだけ/.test(t), f + ': --見張りだけ は試験の時だけ');
});
