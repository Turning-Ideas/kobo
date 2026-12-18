// 初めの見た目 hajime.mjs の値は、AI の大きい直しで変わる。どの値でも全部の試験が通る事を、ここで確かめる(ミスの記録 B-9)。
// 本物の頼みで「本文の字を 16 → 18」にしたら、今の値を覚えていた試験が 16 個落ち、直しが 1 つも通らなかった。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { safeCleanTmp } from './_片づけ.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const HOOK = pathToFileURL(path.join(HERE, '_別の初めの見た目.mjs')).href;
// 中で node --test を動かすので、外の試験の印は渡さない
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;

test('HA-1 差しかえが効いている(別の値が読める)', () => {
  const out = execFileSync(process.execPath, ['--import', HOOK, '--input-type=module', '-e',
    `import v from ${JSON.stringify(pathToFileURL(path.join(ROOT, 'public', 'shared', 'hajime.mjs')).href)}; console.log(v.本文の字の大きさ);`], { env, encoding: 'utf8' });
  assert.equal(out.trim(), '19');
});

// ---- HA-2 で回す試験の選び方(設計書_字の束 7-2 の 1) ----
// 差しかえが効くのは、試験のプロセスの中で public/shared/hajime.mjs を module として読んだ時だけ(試験が立てる子のプロセスには、ふつう --import が渡らない。
//   ただし child_process.fork と execArgv は --import を引きつぎうるので、読み切れない物に数える)。
// だから、各試験から読みこみ(import)をたどって選ぶ:
//   - hajime.mjs に着く試験は入れる。
//   - 読み切れない読みこみが、たどった中のどこかに 1 つでもある試験も入れる(外さない)。
//   - 外すのは「全部の読みこみを読み切れて、hajime.mjs に着かないと示せた試験」だけ。
// たどる物: import … from '…'・export … from '…'・import '…'・字をそのまま書いた import('…') と require('…')。
//   node: と外の部品(名前だけの物)と .json は飛ばす。たどる先は工房の中の .mjs / .js だけ。注と字の列の中の言葉は見ない。
//   道は Node と同じに決める(new URL(道, 読むファイル)。%xx を戻す・? と # を切る)。
//   無いファイルへの読みこみは、読み切れない物に数える。例外は KNOWN_MISSING だけ(置き場の写しには lib/safe_clean_tmp.mjs が無い。ミスの記録 B-63)。
// 読み切れない物: 道を変数で組む import(…) と require(…)・x.require(…)・createRequire・Worker・Function(…)・eval・fork(…)・execArgv・
//   vm の importModuleDynamically と SourceTextModule・\ を含む道(字の列の書き方を戻していないので)・: のある道(data: など)と # で始まる道・
//   .mjs / .js / .json でない道(.cjs・拡張子なし・フォルダ)・出力/ の下(試験の中で作る物)・読めないファイル・字句の読みそこね(閉じない字の列・正規表現・注)。
// 例外は 1 つだけ: 直前の文で「自分のフォルダ」を決め、そこに字だけをつなぐ形は、行き先が 1 つに決まるので読み切れる物とする(見張り.mjs の model.mjs)。
//   直前の文と import は同じかっこ { } の中にあること・path / fileURLToPath / pathToFileURL をファイルの中で決め直していないこと。
//     const D = path.dirname(fileURLToPath(import.meta.url));
//     const { x } = await import(pathToFileURL(path.join(D, '字', '字')).href);

// 外した試験の一覧(手で書く)。選んだ結果とこの一覧が違うと HA-2 が落ちる。
// 試験を足した・読みこみを変えた時に落ちたら、その試験が hajime.mjs に着かない事を読んで確かめてから、この一覧を直す。
const EXCLUDED = [
  'assets-jpeg.test.mjs', 'assets.test.mjs', 'backup.test.mjs', 'ban-root.test.mjs', 'ban.test.mjs', 'bat.test.mjs', 'core-template.test.mjs',
  'gh-call-more.test.mjs', 'gh-call.test.mjs', 'history.test.mjs', 'hozon-mihon.test.mjs', 'katazuke.test.mjs', 'kikai-sdk.test.mjs',
  'kikai-yaml.test.mjs', 'kobo-dodai.test.mjs', 'kobo-key-maker.test.mjs', 'kobo-key.test.mjs', 'lf-only.test.mjs', 'mienai-moji.test.mjs', 'model.test.mjs',
  'modosu.test.mjs', 'net-ai-answer.test.mjs', 'net-ai-apply.test.mjs', 'net-ai-key-budget.test.mjs', 'net-ai-voice-big.test.mjs',
  'net-ai-voice-look.test.mjs', 'net-ai-voice-ui.test.mjs', 'net-ai-voice.test.mjs', 'net-build-a.test.mjs', 'net-build.test.mjs',
  'net-kakunin.test.mjs', 'net-okiba.test.mjs', 'net-panel.test.mjs', 'net-wire.test.mjs', 'no-delete.test.mjs', 'oki-ba.test.mjs',
  'syntax.test.mjs', 'tameshi.test.mjs', 'tebiki.test.mjs', 'v4-box-fit.test.mjs', 'v4-checks.test.mjs', 'v4-freedom-align.test.mjs',
  'v4-kits.test.mjs', 'v4-move-flow.test.mjs', 'v4-move-free.test.mjs', 'v4-output.test.mjs', 'v4-place-mode.test.mjs', 'v4-props-place.test.mjs',
  'v4-saver.test.mjs', 'v4-text-edit.test.mjs', 'v4-words.test.mjs', 'z8-old-version.test.mjs',
];
// 空振りの守り: 必ず入る試験と、必ず外れる試験(重い試験の二度回しをしない)
const MUST_IN = ['render.test.mjs', 'hajime.test.mjs', 'core-export.test.mjs', 'export.test.mjs', 'templates.test.mjs', 'kits-k3.test.mjs'];
const MUST_OUT = ['net-build.test.mjs', 'modosu.test.mjs', 'syntax.test.mjs'];

const ID_START = /[\p{ID_Start}$_]/u;
const ID_PART = /[\p{ID_Continue}$\u200c\u200d]/u;
// この言葉の後の / は正規表現の始まり(ほかの言葉・数・字の列・) ] } の後は割り算)
const RE_AFTER = new Set(['return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw', 'case', 'do', 'else', 'yield', 'await']);

// JS の字を字句に分ける。注は捨てる。字の列は { t: 's', v }(${} の無い `…` も同じ)・${} のある `…` は { t: 'tpl' }。
// 読みそこねたら投げる(呼ぶ側で「読み切れない」にする)
function lex(src) {
  const toks = [];
  const open = []; // ${ を開いた時の { の深さ
  let depth = 0;
  let i = src.startsWith('#!') ? src.indexOf('\n') : 0;
  if (i < 0) i = src.length;
  const n = src.length;
  const reOk = () => {
    const p = toks[toks.length - 1];
    if (!p) return true;
    if (p.t === 'id') return RE_AFTER.has(p.v);
    if (p.t === 'tpl') return true; // ${ の直後
    if (p.t === 'p') return !(p.v === ')' || p.v === ']' || p.v === '}');
    return false;
  };
  // `…` の中を読む。` で閉じたら done
  const tpl = () => {
    let raw = '';
    while (i < n) {
      const c = src[i];
      if (c === '\\') { raw += src.slice(i, i + 2); i += 2; continue; }
      if (c === '`') { i++; return { done: true, raw }; }
      if (c === '$' && src[i + 1] === '{') { i += 2; return { done: false, raw }; }
      raw += c; i++;
    }
    throw new Error('閉じていない `…`');
  };
  while (i < n) {
    const c = src[i];
    if (c === '/' && src[i + 1] === '/') { const j = src.indexOf('\n', i); i = j < 0 ? n : j; continue; }
    if (c === '/' && src[i + 1] === '*') { const j = src.indexOf('*/', i + 2); if (j < 0) throw new Error('閉じていない注'); i = j + 2; continue; }
    if (c === "'" || c === '"') {
      let j = i + 1;
      let raw = '';
      for (;;) {
        if (j >= n || src[j] === '\n' || src[j] === '\r') throw new Error('閉じていない字の列');
        if (src[j] === '\\') { raw += src.slice(j, j + 2); j += 2; continue; }
        if (src[j] === c) break;
        raw += src[j]; j++;
      }
      toks.push({ t: 's', v: raw }); i = j + 1; continue;
    }
    if (c === '`') {
      i++;
      const r = tpl();
      if (r.done) toks.push({ t: 's', v: r.raw }); else { toks.push({ t: 'tpl' }); open.push(depth); }
      continue;
    }
    if (c === '}' && open.length && open[open.length - 1] === depth) {
      open.pop(); i++;
      const r = tpl();
      if (r.done) toks.push({ t: 'tplend' }); else { toks.push({ t: 'tpl' }); open.push(depth); }
      continue;
    }
    if (c === '/' && reOk()) {
      let j = i + 1;
      let cls = false;
      for (;;) {
        if (j >= n || src[j] === '\n' || src[j] === '\r') throw new Error('閉じていない正規表現');
        const d = src[j];
        if (d === '\\') { j += 2; continue; }
        if (cls) { if (d === ']') cls = false; } else if (d === '[') cls = true; else if (d === '/') break;
        j++;
      }
      j++;
      while (j < n && /[a-z]/i.test(src[j])) j++;
      toks.push({ t: 're' }); i = j; continue;
    }
    if (ID_START.test(c)) { let j = i + 1; while (j < n && ID_PART.test(src[j])) j++; toks.push({ t: 'id', v: src.slice(i, j) }); i = j; continue; }
    if (c >= '0' && c <= '9') { let j = i + 1; while (j < n && /[\w.]/.test(src[j])) j++; toks.push({ t: 'n' }); i = j; continue; }
    if (/\s/.test(c)) { i++; continue; }
    if (c === '{') depth++;
    if (c === '}') depth--;
    toks.push({ t: 'p', v: c }); i++;
  }
  if (open.length) throw new Error('閉じていない `…`');
  return toks;
}

// 字句が形に合うか。形: 'S' = 字の列・'ID' = 何かの名前・ほかはその字の名前か記号
const fits = (toks, at, shape) => shape.every((w, k) => {
  const t = toks[at + k];
  if (!t) return false;
  if (w === 'S') return t.t === 's';
  if (w === 'ID') return t.t === 'id';
  return (t.t === 'id' || t.t === 'p') && t.v === w;
});
const OWN_DIR = ['const', 'ID', '=', 'path', '.', 'dirname', '(', 'fileURLToPath', '(', 'import', '.', 'meta', '.', 'url', ')', ')', ';'];

// names の名前が、import の文の中・x.name の形のほかは、name. か name( でしか使われていないか(決め直し・値として渡す形が無い)
function namesOnlyCalled(toks, names) {
  const inImport = new Set();
  for (let q = 0; q < toks.length; q++) {
    const t = toks[q];
    const nx = toks[q + 1];
    if (t.t === 'id' && t.v === 'import' && !(nx && nx.t === 'p' && (nx.v === '(' || nx.v === '.')) && !(toks[q - 1] && toks[q - 1].t === 'p' && toks[q - 1].v === '.')) {
      let e = q + 1;
      while (e < toks.length && toks[e].t !== 's') e++;
      for (let x = q; x <= e; x++) inImport.add(x);
      q = e;
    }
  }
  return toks.every((t, q) => {
    if (t.t !== 'id' || !names.includes(t.v) || inImport.has(q)) return true;
    const pv = toks[q - 1];
    const nx = toks[q + 1];
    if (pv && pv.t === 'p' && pv.v === '.') return true; // x.path(名前の後)
    if (nx && nx.t === 'p' && nx.v === ':' && pv && pv.t === 'p' && (pv.v === '{' || pv.v === ',')) return true; // { path: … } の鍵(名前を決め直さない)
    return !!(nx && nx.t === 'p' && (nx.v === '.' || nx.v === '('));
  });
}

// 例外の形(上の注)。k = import の位置。行き先の字の道を返す(形が違えば null)
function ownDirImport(toks, k, src, file) {
  if (!/^import\s+path\s+from\s+['"]node:path['"]/m.test(src)) return null;
  for (const name of ['fileURLToPath', 'pathToFileURL']) {
    if (!new RegExp(`^import\\s*\\{[^}]*\\b${name}\\b[^}]*\\}\\s*from\\s*['"]node:url['"]`, 'm').test(src)) return null;
  }
  // 3 つの名前を、ファイルの中で決め直していない(const path = … ・function f(path) ・{ path } = … など)。
  // 字句で見る(注と字の列は見ない): import の文の中と、x.path(名前の後)のほかは、path. か path( の形でしか出てこないこと
  if (!namesOnlyCalled(toks, ['path', 'fileURLToPath', 'pathToFileURL'])) return null;
  if (!fits(toks, k + 1, ['(', 'pathToFileURL', '(', 'path', '.', 'join', '(', 'ID'])) return null;
  const dir = toks[k + 8].v;
  const segs = [];
  let j = k + 9;
  while (fits(toks, j, [',', 'S'])) { segs.push(toks[j + 1].v); j += 2; }
  if (!segs.length || segs.some((s) => s.includes('\\')) || !fits(toks, j, [')', ')', '.', 'href', ')'])) return null;
  // 直前の文の終わり(;)まで戻る。あいだは「const { a } = await」の形の字句だけ(関数・かっこ・同じ名前があれば例外にしない)
  let s = k - 1;
  while (s >= 0 && !(toks[s].t === 'p' && toks[s].v === ';')) {
    const t = toks[s];
    if (t.t === 'id' ? (t.v === dir || t.v === 'function' || t.v === 'class') : !(t.t === 'p' && '{},:=[]'.includes(t.v))) return null;
    s--;
  }
  // 直前の文の ; から import までの { } が、閉じる側から始まらず、釣り合っている(ブロックや関数の中で決めた名前を外で使う形を通さない)
  let bal = 0;
  for (let q = s + 1; q < k; q++) {
    const t = toks[q];
    if (t.t === 'p' && t.v === '{') bal++;
    if (t.t === 'p' && t.v === '}') { bal--; if (bal < 0) return null; }
  }
  if (bal !== 0) return null;
  const start = s - (OWN_DIR.length - 1);
  if (start < 0 || !fits(toks, start, OWN_DIR) || toks[start + 1].v !== dir) return null;
  const before = toks[start - 1];
  if (before && !(before.t === 'p' && ';{}'.includes(before.v))) return null;
  return path.join(path.dirname(file), ...segs);
}

// 1 つのファイルの読みこみ: { specs: [字の道], paths: [例外の形で決まった道], unread: [読み切れない物] }
function readsOf(src, file) {
  const toks = lex(src);
  const specs = [];
  const paths = [];
  const unread = [];
  const isP = (t, v) => t && t.t === 'p' && t.v === v;
  for (let k = 0; k < toks.length; k++) {
    const t = toks[k];
    if (t.t !== 'id') continue;
    const prev = toks[k - 1];
    const next = toks[k + 1];
    if (isP(prev, '.') && !isP(toks[k - 2], '.')) { // a.import(…) などの名前(... の後は見る)
      // 名前の後でも、読みこみや子のプロセスになる物は読み切れない(module.require(…)・new wt.Worker(…)・cp.fork(…)・process.execArgv)
      if ((t.v === 'require' || t.v === 'fork') && isP(next, '(')) unread.push(`.${t.v}(`);
      else if (t.v === 'Worker' || t.v === 'execArgv' || t.v === 'createRequire') unread.push(`.${t.v}`);
      continue;
    }
    if (t.v === 'createRequire' || t.v === 'execArgv' || t.v === 'Worker') { unread.push(t.v); continue; }
    if (t.v === 'fork' && isP(next, '(')) { unread.push('fork('); continue; }
    if (t.v === 'Function' && (isP(next, '(') || (prev && prev.t === 'id' && prev.v === 'new'))) { unread.push('Function'); continue; }
    if (t.v === 'eval') { unread.push('eval'); continue; }
    if (t.v === 'import' && next && next.t === 's') specs.push(next.v);
    else if ((t.v === 'import' || t.v === 'require') && isP(next, '(')) {
      const a = toks[k + 2];
      const b = toks[k + 3];
      if (a && a.t === 's' && (isP(b, ')') || isP(b, ','))) specs.push(a.v);
      else {
        const own = t.v === 'import' ? ownDirImport(toks, k, src, file) : null;
        if (own) paths.push(own); else unread.push(`${t.v}(…) の道が字でない`);
      }
    } else if (t.v === 'from' && next && next.t === 's') specs.push(next.v);
    else if (t.v === 'importModuleDynamically' || t.v === 'SourceTextModule') unread.push(t.v);
  }
  return { specs, paths, unread };
}

const isHajime = (p) => p.split(path.sep).join('/').endsWith('/public/shared/hajime.mjs');
// 無くても飛ばしてよいファイル(工房から見た道)。置き場の写し(kobo)には lib/safe_clean_tmp.mjs を写さない(ミスの記録 B-63)
const KNOWN_MISSING = ['lib/safe_clean_tmp.mjs'];

// 同じファイルは 1 回だけ読む(道 → readsOf の結果か { error })
const READS = new Map();
function readsCached(f) {
  if (!READS.has(f)) {
    try { READS.set(f, readsOf(fs.readFileSync(f, 'utf8'), f)); } catch (e) { READS.set(f, { error: e.message }); }
  }
  return READS.get(f);
}

// 1 つの試験からたどる: { hits: hajime.mjs に着く, unread: [読み切れない物] }
function trace(testFile, root = ROOT, knownMissing = KNOWN_MISSING) {
  const rel = (p) => path.relative(root, p).split(path.sep).join('/');
  const seen = new Set();
  const todo = [testFile];
  const unread = [];
  let hits = false;
  while (todo.length) {
    const f = todo.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    if (isHajime(f)) { hits = true; continue; }
    const r = readsCached(f);
    if (r.error) { unread.push(`${rel(f)}: ${r.error}`); continue; }
    for (const u of r.unread) unread.push(`${rel(f)}: ${u}`);
    const targets = [...r.paths];
    for (const spec of r.specs) {
      if (spec.startsWith('node:')) continue;
      // 字の列の \ の書き方(h など)は戻していないので、道として読まない
      if (spec.includes('\\')) { unread.push(`${rel(f)}: ${spec}`); continue; }
      if (spec.startsWith('./') || spec.startsWith('../') || spec.startsWith('file:')) {
        // Node と同じ決め方(%xx を戻す・? と # を切る)
        try { targets.push(fileURLToPath(new URL(spec, pathToFileURL(f)))); } catch { unread.push(`${rel(f)}: ${spec}`); }
      } else if (/^[\w@]/.test(spec) && !spec.includes(':')) continue; // 外の部品
      else unread.push(`${rel(f)}: ${spec}`);
    }
    for (const p of targets) {
      const r2 = path.relative(root, p);
      if (r2.startsWith('..') || path.isAbsolute(r2)) continue; // 工房の外
      if (isHajime(p)) { hits = true; continue; }
      if (/\.json$/.test(p)) continue; // JSON は何も読みこまない
      if (!/\.(mjs|js)$/.test(p)) { unread.push(`${rel(f)}: ${rel(p)}(.mjs / .js でない)`); continue; }
      if (r2.split(path.sep)[0] === '出力') { unread.push(`${rel(f)}: ${rel(p)}(試験の中で作る物)`); continue; }
      if (fs.existsSync(p)) todo.push(p);
      else if (!knownMissing.includes(rel(p))) unread.push(`${rel(f)}: ${rel(p)}(無いファイル)`);
    }
  }
  return { hits, unread };
}

function pickTests(dir = HERE) {
  const sel = [];
  const exc = [];
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.test.mjs') && x !== 'hajime-any.test.mjs').sort()) {
    const t = trace(path.join(dir, f));
    (t.hits || t.unread.length ? sel : exc).push(f);
  }
  return { sel, exc };
}

test('HA-3 読みこみの読み方: 注と字の列の中は見ない・字でない import は読み切れない・例外の形だけ行き先が決まる', () => {
  const f = path.join(ROOT, 'x.mjs');
  const r = (src) => readsOf(src, f);
  assert.deepEqual(r("import a from './a.mjs';\nexport { b } from \"../b.js\";\nimport './c.mjs';\nconst d = await import('./d.mjs');\n").specs, ['./a.mjs', '../b.js', './c.mjs', './d.mjs']);
  assert.deepEqual(r("// import(x)\n/* import(y) */ const s = 'import(z)'; const t = `import(${'q'})`;\n"), { specs: [], paths: [], unread: [] });
  assert.equal(r('const m = await import(x);\n').unread.length, 1);
  assert.equal(r('const m = await import(`./a${b}.mjs`);\n').unread.length, 1);
  assert.equal(r("const ok = /['\"]/.test(s); const m = await import(x);\n").unread.length, 1, '正規表現の中の字で読みそこねない');
  assert.equal(r('const m = require(name);\nnew Worker(u);\n').unread.length, 2);
  assert.throws(() => lex("const s = 'abc\nimport(x)\n"), /閉じていない/);
  const own = "import path from 'node:path';\nimport { fileURLToPath, pathToFileURL } from 'node:url';\n"
    + "async function m() {\n  const here = path.dirname(fileURLToPath(import.meta.url));\n  const { a } = await import(pathToFileURL(path.join(here, 'public', 'm.mjs')).href);\n}\n";
  assert.deepEqual(r(own), { specs: ['node:path', 'node:url'], paths: [path.join(ROOT, 'public', 'm.mjs')], unread: [] });
  // 例外の形から外れたら読み切れない: 自分のフォルダでない・あいだに別の文・名前をあいだで決め直す
  assert.equal(r(own.replace('path.dirname(fileURLToPath(import.meta.url))', 'process.cwd()')).unread.length, 1);
  assert.equal(r(own.replace('\n  const { a }', '\n  go();\n  const { a }')).unread.length, 1);
  assert.equal(r(own.replace('const { a }', 'const { here: x } = o, { a }')).unread.length, 1);
  // ブロックの中で決めた名前を、外で使う形は例外にしない(コード点検 L4)
  const block = "import path from 'node:path';\nimport { fileURLToPath, pathToFileURL } from 'node:url';\n"
    + "function g() { const D = path.dirname(fileURLToPath(import.meta.url)); }\nconst { a } = await import(pathToFileURL(path.join(D, 'x.mjs')).href);\n";
  assert.equal(r(block).unread.length, 1);
  // path などをファイルの中で決め直したら、例外にしない
  assert.equal(r(own + "const path = { join: () => 'y' };\n").unread.length, 1);
  assert.equal(r(own + 'function f(path) { return path; }\n').unread.length, 1);
  // 名前の後でも読みこみ・子のプロセスになる物と、new の無い Function・eval は読み切れない(コード点検 L2・L3)
  for (const src of ["const r = createRequire(import.meta.url);\nr('./x.js');\n", "module.require('./x.js');\n", 'new wt.Worker(u);\n',
    "Function('return 1')();\n", '(0, eval)(s);\n', "cp.fork('./c.mjs');\n", "fork('./c.mjs');\n", 'const a = process.execArgv;\n']) {
    assert.ok(r(src).unread.length >= 1, src);
  }
  assert.deepEqual(r("export * from './e.mjs';\nimport {\n  a,\n  b,\n} from\n  './m.mjs';\n").specs, ['./e.mjs', './m.mjs']);
});

test('HA-3b たどり方: hajime に着く・Node と同じ道の決め方・無いファイル・出力/ の下・.cjs・.json・外の部品・工房の外', () => {
  const T = path.join(ROOT, '出力', '_tmp', `ha3-${process.pid}`);
  const put = (p, s) => { fs.mkdirSync(path.dirname(path.join(T, p)), { recursive: true }); fs.writeFileSync(path.join(T, p), s); };
  try {
    put('public/shared/hajime.mjs', 'export default {};\n');
    put('lib/x.mjs', "export * from '../public/shared/hajime.mjs';\n");
    put('lib/y.mjs', 'export const a = 1, b = 2;\n');
    put('lib/j.json', '{}\n');
    const go = (name, src, missing) => { put(`tests/${name}`, src); return trace(path.join(T, 'tests', name), T, missing); };
    assert.deepEqual(go('a.mjs', "import '../lib/x.mjs';\n"), { hits: true, unread: [] }, 'export * from をたどる');
    assert.deepEqual(go('b.mjs', "import {\n  a,\n  b\n} from\n  '../lib/y.mjs';\n"), { hits: false, unread: [] });
    assert.equal(go('c.mjs', "import '../lib/x.mjs?v=1#h';\n").hits, true, '? と # を切る');
    assert.equal(go('d.mjs', "import '../lib/%78.mjs';\n").hits, true, '%xx を戻す(Node と同じ)');
    assert.equal(go('e.mjs', `import '${pathToFileURL(path.join(T, 'lib', 'x.mjs')).href}';\n`).hits, true, 'file: の道');
    // \ のある道は、道として決めずに読み切れない物にする(無いファイルとして数えるのではない。Node は x を x に戻して lib/x.mjs を読む)
    assert.deepEqual(go('f.mjs', "import '../lib/\\u0078.mjs';\n").unread, ['tests/f.mjs: ../lib/\\u0078.mjs'], '\\ のある道は読み切れない');
    assert.equal(go('g.mjs', "import '../lib/none.mjs';\n").unread.length, 1, '無いファイルは読み切れない');
    assert.deepEqual(go('h.mjs', "import '../lib/none.mjs';\n", ['lib/none.mjs']), { hits: false, unread: [] }, '無くてよいと決めたファイルだけ飛ばす');
    assert.equal(go('i.mjs', "import '../出力/z.mjs';\n").unread.length, 1, '出力/ の下は試験の中で作る物');
    assert.equal(go('j.mjs', "import c from '../lib/c.cjs';\n").unread.length, 1, '.cjs は読み切れない');
    assert.equal(go('k.mjs', "const d = require('../lib');\n").unread.length, 1, 'フォルダ・拡張子なしは読み切れない');
    assert.deepEqual(go('l.mjs', "import j from '../lib/j.json' with { type: 'json' };\nimport 'playwright';\nimport '../../../outside.mjs';\n"), { hits: false, unread: [] }, '.json・外の部品・工房の外は飛ばす');
  } finally { safeCleanTmp(T, { workDir: ROOT, maxEntries: 100 }); }
});

test('HA-2 初めの見た目を 11 個とも変えても、見た目と書き出しの試験が全部通る', () => {
  const { sel, exc } = pickTests();
  const added = exc.filter((f) => !EXCLUDED.includes(f));
  const gone = EXCLUDED.filter((f) => !exc.includes(f));
  assert.deepEqual({ 新しく外れた: added, 外れなくなった: gone }, { 新しく外れた: [], 外れなくなった: [] },
    'HA-2 で外す試験が、tests/hajime-any.test.mjs の EXCLUDED の一覧と違います。'
    + '新しく外れた物は hajime.mjs に着かない事を読んで確かめてから EXCLUDED に足し、外れなくなった物は EXCLUDED から除いてください。');
  for (const f of MUST_IN) assert.ok(sel.includes(f), `${f} が選ばれていません(選び方が空振りしています)`);
  for (const f of MUST_OUT) assert.ok(!sel.includes(f), `${f} が選ばれています(重い試験を二度回しています)`);
  const files = sel.map((f) => path.join('tests', f));
  const r = spawnSync(process.execPath, ['--import', HOOK, '--test', '--test-reporter=tap', ...files], { cwd: ROOT, env, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  const failed = r.stdout.split('\n').filter((l) => /^\s*not ok /.test(l)).slice(0, 20);
  assert.equal(r.status, 0, failed.join('\n') || r.stderr.slice(-2000));
});
