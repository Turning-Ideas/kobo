// export.mjs : 書き出し(設計書 3-4・3-5・4-3・4-5。単位 7)。Node の標準の機能だけ。外へ通信しない。
//
//   exportSite({ store, backup, id, motionFile?, render? })
//     -> { ok:true, 出力先, ファイル:[…], ページ数, 絵の数, 知らせ:[{場所,理由,コード}], 残っているファイル:[…], 控え }
//      | { ok:false, status, message, errors? }     (断った時は、1 バイトも書かない)
//   書く場所は  <store.outDir>/書き出し/<id>/  の中だけ。書く前に、全部の道が その中に収まるかを確かめる。
//   フォルダもファイルも消さない。前の書き出しと同じ名前は上書きし、今回の物に無いファイルは「残っているファイル」と「知らせ」に名前を出す。
//   render は試験用(省略で public/shared/render.mjs の renderSite)。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { safeJoin, writeFileAtomic } from './mamori.mjs';
import { isSiteId } from './store.mjs';
import { stripMeta } from './strip-meta.mjs';
import { renderSite } from '../public/shared/render.mjs';
import { planExport, MOTION_MAX, KIT_MAX, KIT_PAGE_MAX } from '../public/core/export-core.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const MOTION_FILE = path.resolve(HERE, '..', 'public', 'shared', 'motion.js');
export { MOTION_MAX, KIT_MAX, KIT_PAGE_MAX };
export const KIT_DIR = path.resolve(HERE, '..', 'public', 'kits');
export const FONT_DIR = path.resolve(HERE, '..', 'public', 'fonts'); // 字の形(書き戻し 2 の 10-3)。読むだけ

const fail = (status, message, extra = {}) => ({ ok: false, status, message, ...extra });

export function exportDir(store, id) {
  if (!isSiteId(id)) return null;
  const root = safeJoin(store.outDir, '書き出し');
  return root && safeJoin(root, id);
}

// dest の直下(または img/ の直下)に 1 つのファイルとして収まる道か。収まらなければ null
function targetOf(dest, rel) {
  if (typeof rel !== 'string' || rel.includes('\\') || rel.includes('..')) return null;
  const parts = rel.split('/');
  if (parts.length > 2 || (parts.length === 2 && parts[0] !== 'img' && parts[0] !== 'kits' && parts[0] !== 'fonts')) return null;
  const full = safeJoin(dest, rel);
  if (!full) return null;
  const want = path.resolve(dest, ...parts);
  return path.resolve(full) === want ? full : null;
}

function listFiles(dest) {
  const out = [];
  const walk = (dir, rel) => {
    let ents;
    try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const r = rel ? `${rel}/${e.name}` : e.name;
      if (e.isDirectory()) walk(path.join(dir, e.name), r); else out.push(r);
    }
  };
  walk(dest, '');
  return out.sort();
}

// 下見の置き場(出力/下見/<id>/)。書き出しと同じ形・同じ中身で、控えは取らない
export function previewDir(store, id) {
  if (!isSiteId(id)) return null;
  const root = safeJoin(store.outDir, '下見');
  return root && safeJoin(root, id);
}

// kitsDir は試験用(部品の JS の置き場。省略で public/kits/)
// fontsDir も試験用(字の形の置き場。省略で public/fonts/)
export function exportSite({ store, backup, id, motionFile = MOTION_FILE, render = renderSite, kitsDir = KIT_DIR, fontsDir = FONT_DIR } = {}) {
  return buildOut({ store, backup, id, motionFile, render, kitsDir, fontsDir, folder: '書き出し' });
}

// 下見: 今の site.json から、書き出しと同じ中身を 出力/下見/<id>/ に作る(控えは取らない)。見る道は /preview/<id>/
export function previewSite({ store, id, motionFile = MOTION_FILE, render = renderSite, kitsDir = KIT_DIR, fontsDir = FONT_DIR } = {}) {
  const r = buildOut({ store, backup: null, id, motionFile, render, kitsDir, fontsDir, folder: '下見' });
  return r.ok ? { ...r, 見る道: `/preview/${id}/` } : r;
}

function buildOut({ store, backup, id, motionFile, render, kitsDir, fontsDir, folder }) {
  if (!store || typeof store.openSite !== 'function') throw new Error('exportSite には store が要る');
  if (!isSiteId(id)) return fail(400, 'サイトの番号の形が違います');
  const opened = store.openSite(id);
  if (!opened.ok) return opened;
  const site = opened.site;

  const dest = folder === '下見' ? previewDir(store, id) : exportDir(store, id);
  if (!dest) return fail(500, '書き出す場所が正しくありません');

  // 1. 書く物を全部メモリの中で決める(芯 public/core/export-core.mjs。ここまでは、何も書かない)
  const imgDir = store.siteDir(id) && safeJoin(store.siteDir(id), '絵');
  const core = planExport({
    site,
    render,
    readMotion: () => { try { return fs.readFileSync(motionFile); } catch { return null; } },
    readKit: (name) => { const f = kitsDir ? safeJoin(kitsDir, `${name}.js`) : null; return f ? fs.readFileSync(f) : null; },
    readImage: (file) => { const src = imgDir && safeJoin(imgDir, file); return src ? fs.readFileSync(src) : null; },
    strip: stripMeta,
    // 字の形: 道は芯が形を確かめた物だけ来る(<字の id>/face.json・LICENSE・<名前>.woff2)。置き場の外へ出ない事を、ここでも見る
    readFont: (rel) => { const f = fontsDir ? safeJoin(fontsDir, rel) : null; return f ? fs.readFileSync(f) : null; },
    okPath: (rel) => !!targetOf(dest, rel),
  });
  if (!core.ok) return core;
  const { plan, 知らせ: notes, 絵の数: imgCount } = core;

  // 2. 前の書き出しに残っていて、今回の物に無いファイル(消さずに、名前を知らせる)
  const left = listFiles(dest).filter((f) => !plan.has(f));
  for (const f of left) notes.push({ 場所: `出力/${folder}/${id}/${f}`, 理由: `前の${folder}の物が残っています(今回は使っていません)。いらなければ、自分で消してください`, コード: '残り' });

  // 前に写した絵が、隠した・使わなくなったあとも、フォルダに残る(写し直す時に、消さないため)。残っている時だけ、そう知らせる(区切り 3 の安全点検 7)
  const leftImgs = left.filter((f) => f.startsWith('img/'));
  if (leftImgs.length) notes.push({ 場所: `出力/${folder}/${id}/img`, 理由: `前に写した絵が、${folder}のフォルダに残っています(${leftImgs.length} 枚。隠した絵・使わなくなった絵も、写したものはそのまま残ります)。人に渡す時は、自分で片づけてください`, コード: '絵の残り' });

  // 3. 控えを 1 つ(書き出しの時)
  let kae = null;
  try { kae = backup ? backup.onExport(id) : null; } catch { kae = null; }
  if (backup && !(kae && kae.ok)) notes.push({ 場所: '控え', 理由: '控えを取れませんでした(書き出しは続けました)', コード: '控えなし' });

  // 4. 書く(道は 1 の時に確かめ済み。もう一度 safeJoin を通す)
  try {
    fs.mkdirSync(dest, { recursive: true });
    for (const [rel, data] of plan) {
      const full = targetOf(dest, rel);
      if (!full) throw new Error('道');
      if (rel.startsWith('img/') || rel.startsWith('kits/') || rel.startsWith('fonts/')) fs.mkdirSync(path.dirname(full), { recursive: true });
      writeFileAtomic(full, data);
    }
  } catch {
    return fail(500, '書き出せませんでした。ほかのアプリで開いていたら閉じて、もう一度');
  }

  return {
    ok: true,
    出力先: `出力/${folder}/${id}`,
    ファイル: [...plan.keys()].sort(),
    ページ数: core.ページ数,
    絵の数: imgCount,
    知らせ: notes,
    残っているファイル: left,
    控え: kae && kae.ok ? { 名前: kae.名前, 種類: kae.種類 } : null,
  };
}
