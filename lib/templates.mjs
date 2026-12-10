// templates.mjs : サイトのテンプレートを開く(設計書 4-1・単位 W20)。Node の標準の機能と、今ある部品だけ。
//
//   const tpl = createTemplates({ store, templatesDir, now })
//     store          … createStore の物(新しいサイトの置き場を使う)
//     templatesDir   … テンプレートの置き場(本物は public/templates。試験は出力/_tmp/ の下のにせの物)。読むだけで、書かない
//   tpl.list()                -> [{ 名前, テンプレート名 }]            (決まった名前のうち、site.json があるものだけ)
//   tpl.open(テンプレート名, 新しい名前?) -> { ok:true, site, 絵の数 } | { ok:false, status, message, errors? }
//
// テンプレートのフォルダの約束: <templatesDir>/<名前>/site.json と <名前>/絵/<ファイル>。
//   名前は TEMPLATE_NAMES の 8 つだけ。site.json の「絵」の名簿は a1・a2 … の順で、ファイルは「<id>.<種類>」(例 a1.png)。
//   絵は芯の絵の確かめ(image-core の checkImage)を通して新しいサイトの 絵/ に置く(撮影情報を落とす・形と大きさの確かめ)。
//   受け取りは名前を a1・a2 … の順に付けるので、並びやファイル名が合わないテンプレートは断る(要素が絵の id で指すため)。
// 順序: 先に全部を読んで確かめ(何も書かない)→ 絵を置く → site.json を最後に書く。途中で止まっても site.json が無いフォルダは、一覧に出ない(消さない)。
import fs from 'node:fs';
import path from 'node:path';
import { safeJoin, writeFileAtomic } from './mamori.mjs';
import { MAX_SITE_FILE } from './store.mjs';
import { planTemplate, TEMPLATE_NAMES } from '../public/core/template-core.mjs';

// 確かめの中身(名簿・大きさ・形・絵の並びとファイル名・絵の確かめ)は芯 public/core/template-core.mjs。ここは読んで渡して、書くだけ。
export { TEMPLATE_NAMES };
const fail = (status, message) => ({ ok: false, status, message });
const isName = (n) => typeof n === 'string' && TEMPLATE_NAMES.includes(n); // 名簿にある名前だけ(道の字は通さない)

export function createTemplates({ store, templatesDir, now = () => new Date().toISOString() } = {}) {
  if (!store || typeof templatesDir !== 'string' || !templatesDir) throw new Error('createTemplates には store と templatesDir が要る');
  const root = path.resolve(templatesDir);

  function list() {
    const out = [];
    for (const n of TEMPLATE_NAMES) {
      const d = safeJoin(root, n);
      const f = d && safeJoin(d, 'site.json');
      try { if (f && fs.statSync(f).isFile()) out.push({ 名前: n, テンプレート名: n }); } catch { /* 無い物は出さない */ }
    }
    return out;
  }

  // site.json を読む(ここだけがファイルを読む)。大きすぎる物は、読む前に断る
  function readSiteText(dir) {
    const file = dir && safeJoin(dir, 'site.json');
    if (!file) return { fail: fail(500, 'テンプレートの場所が正しくありません') };
    try {
      const st = fs.statSync(file);
      if (!st.isFile()) return { fail: fail(404, 'そのテンプレートが見つかりません') };
      if (st.size > MAX_SITE_FILE) return { fail: fail(422, 'このテンプレートは大きすぎて開けません') };
      return { text: fs.readFileSync(file, 'utf8') };
    } catch (e) {
      return { fail: e && e.code === 'ENOENT' ? fail(404, 'そのテンプレートが見つかりません') : fail(500, 'テンプレートを読めませんでした') };
    }
  }

  function open(name, 新しい名前) {
    if (!isName(name)) return fail(404, 'そのテンプレートはありません');
    const dir = safeJoin(root, name);
    const got = readSiteText(dir);
    if (got.fail) return got.fail;
    const imgDir = safeJoin(dir, '絵');
    const readImage = (file) => {
      const f = imgDir && safeJoin(imgDir, String(file));
      try { return f && fs.statSync(f).isFile() ? new Uint8Array(fs.readFileSync(f)) : null; } catch { return null; }
    };
    const idTaken = (id) => { const d = store.siteDir(id); return !d || fs.existsSync(d); };
    const plan = planTemplate({ name, siteText: got.text, readImage, now, 新しい名前, idTaken });
    if (!plan.ok) return plan;

    // 書く: 絵 → site.json は最後。途中で止まっても site.json が無いフォルダは、一覧に出ない(消さない)
    const nd = store.siteDir(plan.site.id);
    const toDir = nd && safeJoin(nd, '絵');
    if (!nd || !toDir) return fail(500, 'サイトを作れませんでした。もう一度試してください');
    for (const { ファイル, data } of plan.images) {
      const full = safeJoin(toDir, ファイル);
      if (!full) return fail(500, '絵を置く場所が正しくありません');
      try { fs.mkdirSync(toDir, { recursive: true }); writeFileAtomic(full, Buffer.from(data.buffer, data.byteOffset, data.byteLength)); } catch { return fail(500, '絵を保存できませんでした。ほかのアプリで開いていたら閉じて、もう一度'); }
    }
    // 絵が 0 枚のテンプレートでは、フォルダがまだ無い。ここで作る(ミスの記録 W20b)
    try { fs.mkdirSync(nd, { recursive: true }); writeFileAtomic(safeJoin(nd, 'site.json'), plan.siteText); } catch { return fail(500, 'サイトを作れませんでした。もう一度試してください'); }
    return { ok: true, site: plan.site, 絵の数: plan.絵の数 };
  }

  return { list, open, root };
}
