// 作る係の「道の門」(設計書_使いながら直すAI 18-12 の 2・5)。AI の道具の 1 回ごとに、使ってよいかをコードで決める。
// 読める道 = 段 1 の形(見張り.mjs の kindOf。1 か所から読む)と CLAUDE.md。書ける道 = 段 1 の形の「今ある物」と、決まったメモ(案.md・申し出.md)。
// ほかは全部ことわる(置き場の外・/proc・環境の値・.github・機械 など)。道具は Read・Glob・Grep・Edit・Write だけ。
import fs from 'node:fs';
import path from 'node:path';
import { kindOf, ownerOnly } from '../../見張り.mjs';

export const TOOLS = Object.freeze(['Read', 'Glob', 'Grep', 'Edit', 'Write']);
const SEARCH_ROOTS = ['public/v4', 'public/templates'];
const no = (why) => ({ ok: false, why });
const yes = () => ({ ok: true, why: '' });

// 本当の場所(リンクをたどった先)を返す。まだ無い物は、ある所まで親をたどってから残りを足す
function realOf(abs) {
  let cur = abs; const rest = [];
  for (let i = 0; i < 64; i += 1) {
    try { return path.join(fs.realpathSync(cur), ...rest.reverse()); } catch { /* まだ無い */ }
    const up = path.dirname(cur);
    if (up === cur) break;
    rest.push(path.basename(cur)); cur = up;
  }
  return abs;
}
// 置き場の中の道(/ 区切り)にする。外なら null
export function relOf(root, p) {
  if (typeof p !== 'string' || p === '' || p.includes('\0')) return null;
  const r = realOf(path.resolve(root));
  const abs = realOf(path.resolve(root, p));
  const rel = path.relative(r, abs);
  if (rel === '' || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  return rel.split(path.sep).join('/');
}
// メモは絶対の道だけ受ける(安全点検 2026-12-11 の 7)
const sameFile = (root, p, list) => { const a = realOf(path.resolve(root, String(p))); return list.some((m) => typeof m === 'string' && path.isAbsolute(m) && realOf(m) === a); };
// Grep で中身を出してよいファイルの形(段 1 の字の物だけ。安全点検 2026-12-11 の 5)
const GREP_GLOBS = Object.freeze(['*.css', '**/*.css', 'site.json', '**/site.json']);
const badPattern = (s) => typeof s !== 'string' || s.includes('..') || s.includes('\\') || s.includes('\0') || s.startsWith('/') || /^[A-Za-z]:/.test(s) || s.startsWith('~');

// 段「全部」(設計書_使いながら直すAI 19 章)で、読むのも探すのもいけない所(git の中身・部品・環境の値のファイル)
const HIDDEN = (rel) => rel === '.git' || rel.startsWith('.git/') || /(^|\/)node_modules(\/|$)/.test(rel) || /(^|\/)\.env/.test(rel) || /(^|\/)\.npmrc$/.test(rel);

function decideAll(tool, input, { root, memo }) {
  if (tool === 'Read' || tool === 'Edit' || tool === 'Write') {
    const p = input.file_path;
    if (tool === 'Write' && typeof p === 'string' && sameFile(root, p, memo)) return yes();
    const rel = relOf(root, p);
    if (rel === null) return no('置き場の外です');
    if (HIDDEN(rel)) return no('ここは読めません');
    if (tool === 'Read') return yes();
    // 機械と守り(見張りの OWNER_ONLY)は書けない。書けば確かめそのものが弱くなる
    if (ownerOnly(rel)) return no('機械と守りのファイルは変えられません');
    if (tool === 'Edit' && !fs.existsSync(path.resolve(root, p))) return no('そのファイルはありません');
    return yes();
  }
  if (tool === 'Glob' && badPattern(input.pattern)) return no('さがす形がちがいます');
  if (tool === 'Grep' && (typeof input.pattern !== 'string' || input.pattern.includes('\0'))) return no('さがす形がちがいます');
  if (tool === 'Grep' && input.glob !== undefined && badPattern(input.glob)) return no('glob の形がちがいます');
  const rel = typeof input.path === 'string' && input.path !== '' && path.resolve(root, input.path) === path.resolve(root) ? '' : relOf(root, input.path);
  if (rel === null) return no('さがす場所(path)を、置き場の中で決めてください');
  if (rel === '') {
    // 置き場の全体を探す時は、git の中身と部品をよけられないので、Grep は使わせない(Glob は道の名前だけ)
    if (tool === 'Grep') return no('Grep は、public などのフォルダを path に決めてください');
    return yes();
  }
  if (HIDDEN(rel)) return no('ここは探せません');
  return yes();
}

export function decide(tool, input, { root, memo = [], stage = 'stage1' } = {}) {
  if (!TOOLS.includes(tool)) return no('この道具は使えません');
  if (!root || !input || typeof input !== 'object') return no('形がちがいます');
  if (stage === 'all') return decideAll(tool, input, { root, memo });
  if (tool === 'Read' || tool === 'Edit' || tool === 'Write') {
    const p = input.file_path;
    if (tool === 'Write' && typeof p === 'string' && sameFile(root, p, memo)) return yes();
    const rel = relOf(root, p);
    if (rel === null) return no('置き場の外です');
    if (tool === 'Read') return (rel === 'CLAUDE.md' || kindOf(rel)) ? yes() : no('読めるのは段 1 のファイルと CLAUDE.md だけです');
    if (!kindOf(rel)) return no('書けるのは段 1 のファイルだけです');
    if (!fs.existsSync(path.resolve(root, p))) return no('ファイルを足す事はできません(今ある物を直すだけ)');
    return yes();
  }
  // Glob・Grep: さがす場所(path)を必ず決めさせ、段 1 のフォルダの中だけ
  // Glob の pattern は道の形。Grep の pattern は中身を探す字(正規表現)なので、道の決まりは当てない
  if (tool === 'Glob' && badPattern(input.pattern)) return no('さがす形がちがいます');
  if (tool === 'Grep' && (typeof input.pattern !== 'string' || input.pattern.includes('\0'))) return no('さがす形がちがいます');
  const rel = relOf(root, input.path);
  if (rel === null) return no('さがす場所(path)を、public/v4 か public/templates の中で決めてください');
  if (rel === 'public/shared/hajime.mjs') return yes();
  if (tool === 'Grep' && !GREP_GLOBS.includes(input.glob)) return no('Grep は glob を *.css か site.json にしてください');
  if (tool === 'Grep' && input.type !== undefined) return no('Grep の type は使えません');
  if (!SEARCH_ROOTS.some((s) => rel === s || rel.startsWith(s + '/'))) return no('さがせるのは public/v4 と public/templates の中だけです');
  // Grep がファイルを直接指すと glob が効かないので、指せるファイルは段 1 の字の物だけ
  if (tool === 'Grep') {
    const st = fs.statSync(path.resolve(root, input.path), { throwIfNoEntry: false });
    if (!st) return no('その場所はありません');
    if (!st.isDirectory() && !['css', 'json'].includes(kindOf(rel))) return no('Grep で指せるファイルは、段 1 の CSS と site.json だけです');
  }
  return yes();
}
