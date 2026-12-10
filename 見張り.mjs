// 守りの見張り(設計書(使いながら直す AI) の 4-2・10 章・12 章。決定事項 2026-12-10 / 12)
// AI(GitHub の機械の中の Claude)が作った「大きい直し」が、変えてよい所(段 1)だけを変えたかを見る。
//   段 1 で変えてよい物: public/v4/ の下の .css / public/templates/<名前>/site.json / public/templates/<名前>/見本.png
//   変えてよいのは「今ある物を直す」だけ(足す・消す・名前を変えるは段 1 の外)。
//   1 回の上限: ファイル 10 個・500 行(足した行+消した行)。見本.png は 200KB まで。
//   CSS: @import・外を指す url(・content: の字・expression( などを「増やす」と落とす(前からある物は数えない)。
//   site.json: JSON として読めて、サイトの形の確かめ(public/shared/model.mjs の checkSite)を通り、外の URL が 0 件。
// 使い方(機械 ② から。この見張りは必ず本物の側=main の版を使う):
//   node 見張り.mjs --基 <main の版> --先 <申し出の版> [--作り手]   … 通れば 0、落ちれば 1。理由を 1 行ずつ出す
//   --作り手: 作り手の一覧の人の申し出(15-5 の 4)。段 1 の外も通し、機械と守りを変える時は「持ち主の印が要る」と出す
// 中の決まりは checkChange() にまとめた(試験は tests/mihari.test.mjs)。プログラムは動かさない(申し出の中身は字として読むだけ)。

import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const LIMITS = Object.freeze({ files: 10, lines: 500, pngBytes: 200 * 1024 });

const CSS_OK = /^public\/v4\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+\.css$/;
const TPL_JSON = /^public\/templates\/[a-z0-9-]+\/site\.json$/;
const TPL_PNG = /^public\/templates\/[a-z0-9-]+\/見本\.png$/;

// 段 1 の中か(いけない所を先に見る)
export function kindOf(p) {
  if (typeof p !== 'string' || p.includes('..') || p.includes('\\')) return null;
  if (/^public\/(net|core|shared)\//.test(p)) return null;
  if (CSS_OK.test(p)) return 'css';
  if (TPL_JSON.test(p)) return 'json';
  if (TPL_PNG.test(p)) return 'png';
  return null;
}

// CSS の危ない形。「前にあった、まったく同じ字」でない物は全部落とす(数でなく字そのもので比べる。15-5 の 7)
// どの形も、値の終わり(; } ) まで)を含めて取り出す。同じ数のまま行き先や字を入れかえても見つかる
const CSS_BAD = [
  ['@import', /@import\b[^;]*/gi],
  ['外を指す url(', /url\(\s*['"]?\s*(?!data:image\/)(?:[a-z][a-z0-9+.-]*:|\/\/)[^)]*\)?/gi],
  ['content: の字', /(?:^|[;{\s])content\s*:\s*(?!\s*(?:none|normal|""|''|"\s*"|'\s*')\s*[;}])[^;}]*/gim],
  ['expression(', /expression\s*\(/gi],
  ['behavior:', /behavior\s*:/gi],
  ['-moz-binding', /-moz-binding/gi],
  ['javascript:', /javascript\s*:/gi],
  ['\\ の書き方(字をかくす)', /\\[0-9a-f]{1,6}/gi],
];
const hitsOf = (re, s) => (String(s || '').match(re) || []).map((x) => x.replace(/\s+/g, ' ').trim().toLowerCase());
// after の当たりのうち、before に同じ字が無い物(同じ字は、before にある数まで許す)
function newHits(re, before, after) {
  const left = new Map();
  for (const h of hitsOf(re, before)) left.set(h, (left.get(h) || 0) + 1);
  const out = [];
  for (const h of hitsOf(re, after)) { const n = left.get(h) || 0; if (n > 0) left.set(h, n - 1); else out.push(h); }
  return out;
}

// 作り手の形(15-5 の 4): 段 1 の外も通すが、機械と守りを変える物は「持ち主の印」が要る
// 機械が鍵を持ったまま読みこむ物(gh-call・model)・試しの工房を作る道具・確かめの道具も入れる(安全点検 中-3)
const OWNER_ONLY = [/^\.github\//, /^置き場の型\//, /^機械\//, /^見張り\.mjs$/, /^CLAUDE\.md$/,
  /^public\/net\/gh-call\.mjs$/, /^public\/shared\/model\.mjs$/, /^ネット用に作る\.mjs$/, /^ネット用を確かめる\.mjs$/, /^戻す機械\.mjs$/, /^版の道具\.mjs$/,
  /^確かめる\.mjs$/, /^tests\//, /^package(-lock)?\.json$/, /^\.npmrc$/, /^\.gitattributes$/];
export function ownerOnly(p) { return typeof p === 'string' && OWNER_ONLY.some((re) => re.test(p)); }

// site.json の中の外の URL を数える(字の中のどこでも)
function externalUrls(value, out = []) {
  if (typeof value === 'string') { if (/(?:https?:|javascript:|data:|\/\/)/i.test(value)) out.push(value.slice(0, 60)); }
  else if (Array.isArray(value)) for (const v of value) externalUrls(v, out);
  else if (value && typeof value === 'object') for (const k of Object.keys(value)) { externalUrls(k, out); externalUrls(value[k], out); }
  return out;
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

/**
 * @param {{ files: Array<{ path: string, status: string, added?: number, removed?: number, before?: string|Buffer, after?: string|Buffer }> }} change
 * @param {{ checkSite?: (site: any) => { ok: boolean, errors?: any[] } }} [opt]
 * @returns {{ ok: boolean, reasons: string[] }}
 */
export function checkChange(change, opt = {}) {
  const reasons = [];
  const files = Array.isArray(change?.files) ? change.files : [];
  if (!files.length) reasons.push('変えたファイルがありません');
  if (opt.mode === 'maker') {
    // 作り手の申し出: 大きさの上限も段 1 も見ない。道の形だけ見て、持ち主の印が要るかを返す(試験は ③、試しの工房は ④ が見る)
    let bad = 0;
    for (const f of files) if (typeof f?.path !== 'string' || !f.path || f.path.includes('..') || f.path.includes('\\') || f.path.startsWith('/')) bad++;
    if (bad) reasons.push(`道の形がおかしい物が ${bad} 個あります`);
    const needOwner = files.some((f) => ownerOnly(f?.path));
    return { ok: reasons.length === 0, reasons, needOwner };
  }
  if (files.length > LIMITS.files) reasons.push(`変えたファイルが多すぎます(${files.length} 個。${LIMITS.files} 個まで)`);
  let lines = 0;
  let outside = 0;
  for (const f of files) {
    const p = f?.path;
    const kind = kindOf(p);
    // 段 1 の外の道は、理由の字に出さない(申し出の道に @ などを入れて人を呼べないように。15-5 の 7)
    if (!kind) { outside++; continue; }
    if (f.status !== 'M') { reasons.push(`${p}: 足す・消す・名前を変えるは段 1 の外です(直すだけ)`); continue; }
    if (kind !== 'png') lines += (Number(f.added) || 0) + (Number(f.removed) || 0);
    if (kind === 'css') {
      for (const [name, re] of CSS_BAD) {
        const n = newHits(re, f.before, f.after).length;
        if (n) reasons.push(`${p}: 前に無かった ${name} が ${n} 個あります`);
      }
    } else if (kind === 'json') {
      let site;
      try { site = JSON.parse(String(f.after)); } catch { reasons.push(`${p}: JSON として読めません`); continue; }
      const urls = externalUrls(site);
      if (urls.length) reasons.push(`${p}: 外の URL などが ${urls.length} 件あります(0 件まで)`);
      if (opt.checkSite) {
        const r = opt.checkSite(site);
        if (!r || !r.ok) reasons.push(`${p}: サイトの形の確かめで落ちました(${(r?.errors || []).slice(0, 2).map((e) => e.理由 || e.コード || '').join('・')})`);
      }
    } else if (kind === 'png') {
      const b = Buffer.isBuffer(f.after) ? f.after : Buffer.from(f.after || '');
      if (b.length > LIMITS.pngBytes) reasons.push(`${p}: 見本の絵が大きすぎます(${b.length} バイト)`);
      if (!PNG_SIG.every((x, i) => b[i] === x)) reasons.push(`${p}: PNG の絵ではありません`);
    }
  }
  if (outside) reasons.unshift(`段 1 で変えてよい所の外の物が ${outside} 個あります`);
  if (lines > LIMITS.lines) reasons.push(`変えた行が多すぎます(${lines} 行。${LIMITS.lines} 行まで)`);
  return { ok: reasons.length === 0, reasons, needOwner: false };
}

// ---- git から集める(CLI) ----
const REF = /^[A-Za-z0-9._\/~^-]{1,100}$/;
function git(args, cwd, asBuffer = false) {
  return execFileSync('git', args, { cwd, encoding: asBuffer ? null : 'utf8', maxBuffer: 32 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}
export function collect(base, head, cwd) {
  if (!REF.test(base) || !REF.test(head) || base.startsWith('-') || head.startsWith('-')) throw new Error('版の名前の形が違います');
  const root = git(['rev-parse', '--show-toplevel'], cwd).trim();
  const prefix = git(['rev-parse', '--show-prefix'], cwd).trim(); // 工房のフォルダ(置き場の中の道)
  const st = git(['-c', 'core.quotepath=false', 'diff', '--no-renames', '--name-status', `${base}...${head}`, '--', '.'], cwd).trim();
  const num = git(['-c', 'core.quotepath=false', 'diff', '--no-renames', '--numstat', `${base}...${head}`, '--', '.'], cwd).trim();
  const counts = new Map();
  for (const line of num ? num.split('\n') : []) { const [a, r, ...rest] = line.split('\t'); counts.set(rest.join('\t'), [a, r]); }
  const files = [];
  for (const line of st ? st.split('\n') : []) {
    const [status, ...rest] = line.split('\t');
    const full = rest.join('\t');
    const rel = prefix && full.startsWith(prefix) ? full.slice(prefix.length) : full;
    const [a, r] = counts.get(full) || ['0', '0'];
    const show = (ref) => { try { return git(['show', `${ref}:${full}`], root, true); } catch { return Buffer.alloc(0); } };
    const kind = kindOf(rel);
    const before = kind && !status.startsWith('A') ? show(base) : undefined;
    const after = kind && !status.startsWith('D') ? show(head) : undefined;
    files.push({ path: rel, status: status.trim(), added: a === '-' ? 0 : Number(a), removed: r === '-' ? 0 : Number(r),
      before: kind === 'png' ? before : before?.toString('utf8'), after: kind === 'png' ? after : after?.toString('utf8') });
  }
  return { files };
}

async function main(argv) {
  const at = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : undefined; };
  const base = at('--基'); const head = at('--先');
  if (!base || !head) { console.log('使い方: node 見張り.mjs --基 <main の版> --先 <申し出の版>'); return 2; }
  const here = path.dirname(fileURLToPath(import.meta.url));
  const { checkSite } = await import(pathToFileURL(path.join(here, 'public', 'shared', 'model.mjs')).href);
  const maker = argv.includes('--作り手');
  const r = checkChange(collect(base, head, here), { checkSite, mode: maker ? 'maker' : 'stage1' });
  if (r.ok && maker) { console.log(r.needOwner ? '通りました(作り手の直し。機械か守りを変えるので、持ち主が GitHub の画面で入れます)' : '通りました(作り手の直し)'); return 0; }
  if (r.ok) { console.log('通りました(段 1 の中だけの直しです)'); return 0; }
  console.log('落ちました:'); for (const x of r.reasons) console.log('- ' + x);
  return 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((c) => { process.exitCode = c; }, (e) => { console.log('見張りが止まりました: ' + e.message); process.exitCode = 1; });
}
