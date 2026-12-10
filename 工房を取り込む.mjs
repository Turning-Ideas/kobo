// 工房を取り込む(設計書_使いながら直すAI 3-1・15-2・15-5 の 10。単位 U3)
// 共有の置き場の写し(持ち主が GitHub から取ってきたフォルダ)から、工房のフォルダへ、置き場に入れている物だけを写し戻す。
//   - 置き場の `.github/**` と `CLAUDE.md` と `.gitattributes` は、工房の `置き場の型/` の下へ。`置き場.json` と `.git` は写さない。
//   - 1 バイトも違わない物は書かない。違う物・新しい物だけを書く。
//   - 置き場で消えた物は「消えた物」の一覧に出すだけ(工房の物は消さない。要らなければ いらないファイル/ へ移す)。
//   - リンク(ショートカット)は写さない。工房に入れない物(置き場だけの物)は一覧に出す。
// 使い方: node 工房を取り込む.mjs --から <置き場の写しのフォルダ>          … 下見(書かない)
//         node 工房を取り込む.mjs --から <置き場の写しのフォルダ> --書く   … 写し戻す
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ROOT, MARKER, mapPath, plan, isSkipped } from './置き場へ移す.mjs';

const TO_TEMPLATE = (rel) => rel === 'CLAUDE.md' || rel === '.gitattributes' || rel.startsWith('.github/');

// 置き場の道 → 工房の道(null は写さない)
// WindowsPC は大文字小文字を区別しないので、比べる時は小文字にそろえる。「:」(別の流れ)・終わりの「.」や空白・道のどこかの .git は断る(コード点検 中)
export function backPath(rel) {
  if (typeof rel !== 'string' || !rel || rel.includes('\\') || rel.includes(':')) return null;
  const segs = rel.split('/');
  if (segs.some((s) => !s || s === '.' || s === '..' || /[. ]$/.test(s) || s.toLowerCase() === '.git')) return null;
  const low = rel.toLowerCase();
  if (low === MARKER.toLowerCase() || isSkipped(rel)) return null;
  if (low === 'claude.md' || low === '.gitattributes' || low.startsWith('.github/')) return TO_TEMPLATE(rel) ? `置き場の型/${rel}` : null; // .GITHUB/ や Claude.md は断る
  if (low.startsWith('置き場の型/')) return null;
  return mapPath(rel) === rel ? rel : null;
}

// 書く先を確かめる: 工房の根から先の道に、リンク(ジャンクション)が無いこと・ある物はファイルであること
function checkDest(root, to) {
  let p = path.resolve(root);
  const parts = to.split('/');
  for (let i = 0; i < parts.length; i++) {
    p = path.join(p, parts[i]);
    let st;
    try { st = fs.lstatSync(p); } catch { return; } // ここから先はまだ無い
    if (st.isSymbolicLink()) throw new Error('書く先の道にリンクがあります(取り込みません): ' + to);
    if (i < parts.length - 1 && !st.isDirectory()) throw new Error('書く先の道の途中がファイルです(取り込みません): ' + to);
    if (i === parts.length - 1 && !st.isFile()) throw new Error('書く先がファイルではありません(取り込みません): ' + to);
  }
}

function walk(dir, base, out, links) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    const rel = path.relative(base, p).split(path.sep).join('/');
    if (rel === '.git') continue;
    if (e.isSymbolicLink()) { links.push(rel); continue; }
    if (e.isDirectory()) walk(p, base, out, links);
    else if (e.isFile()) out.push(rel);
  }
}

export function compare(from, root = ROOT) {
  const src = path.resolve(from);
  if (!fs.existsSync(path.join(src, MARKER))) throw new Error('置き場の写しではありません(いちばん上に 置き場.json がありません): ' + src);
  if (path.resolve(src) === path.resolve(root)) throw new Error('工房のフォルダそのものからは取り込めません');
  const files = []; const links = [];
  walk(src, src, files, links);
  const changed = [], added = [], same = [], outside = [];
  const present = new Set();
  for (const rel of files.sort()) {
    const to = backPath(rel);
    if (!to) { if (rel !== MARKER) outside.push(rel); continue; }
    present.add(to);
    checkDest(root, to); // 全部を確かめてから書く(途中で止まって新旧が混ざらないように)
    const dest = path.join(root, ...to.split('/'));
    const a = fs.readFileSync(path.join(src, ...rel.split('/')));
    if (!fs.existsSync(dest)) added.push({ rel, to });
    else if (Buffer.compare(a, fs.readFileSync(dest)) !== 0) changed.push({ rel, to });
    else same.push(to);
  }
  // 工房の側で置き場に入れている物のうち、写しに無い物
  const gone = plan(root).files.map((f) => f.from).filter((f) => !present.has(f));
  return { changed, added, same, gone, outside, links };
}

export function bringBack(from, root = ROOT) {
  const r = compare(from, root);
  const src = path.resolve(from);
  for (const x of [...r.changed, ...r.added]) {
    const dest = path.join(root, ...x.to.split('/'));
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(path.join(src, ...x.rel.split('/')), dest);
  }
  return r;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const i = a.indexOf('--から');
  const from = i >= 0 ? a[i + 1] : null;
  if (!from) { console.log('使い方: node 工房を取り込む.mjs --から <置き場の写しのフォルダ> [--書く]'); process.exit(2); }
  try {
    const write = a.includes('--書く');
    const r = write ? bringBack(from) : compare(from);
    for (const x of r.changed) console.log('違う: ' + x.to);
    for (const x of r.added) console.log('新しい: ' + x.to);
    for (const x of r.gone) console.log('消えた(工房の物は消していません): ' + x);
    for (const x of r.outside) console.log('置き場だけの物(写しません): ' + x);
    for (const x of r.links) console.log('リンク(写しません): ' + x);
    console.log(`${write ? '写し戻した' : '下見'}: 違う ${r.changed.length}・新しい ${r.added.length}・同じ ${r.same.length}・消えた ${r.gone.length}`);
  } catch (e) { console.log('止まりました: ' + e.message); process.exitCode = 2; }
}
