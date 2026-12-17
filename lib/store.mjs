// store.mjs : サイトの保存(設計書 3-1・3-2・4-3)。単位 5。Node の標準の機能だけ。
//
//   const store = createStore({ outDir, now })
//     outDir … 「出力」にあたるフォルダ(本物は ノーコードサイト工房/出力。試験は 出力/_tmp/ の下)。書くのはこの中の サイト/<id>/ だけ
//     now    … 時計(試験用。ISO の文字を返す関数。省略で今)
//   store.createSite(名前)            -> { ok:true, site } | { ok:false, status, message }
//   store.listSites()                 -> [{ id, 開ける:true, 名前, 保存した日時, 保存の番号 } | { id, 開ける:false, 理由 }]   (読むだけ)
//   store.openSite(id)                -> { ok:true, site } | { ok:false, status, message, errors?, 新しい版?, 控えから開く:true }  (読むだけ)
//   store.saveSite(id, 元の番号, incoming) -> { ok:true, site } | { ok:false, status, message, errors?, 今の番号? }
//   store.updateAssets(id, fn)        -> { ok:true, site, result } | { ok:false, status, message, … }  site.json の「絵」の名簿だけを変える(下に説明)
//   store.createFrom(fromId, incoming, 名前?) -> { ok:true, site, 写せなかった絵 } | { ok:false, … }  「このタブの形を新しいサイトとして残す」(絵を持ち越す)
//   isSiteId(id)                      … 道具が決めた形(英小文字と数字 12 字)か
//   siteDir(id) / siteFile(id)        … 書き先の道(safeJoin を通す。外なら null)
//
// 決めた物(案): 保存で、サーバーが決める欄は 作った日時(前のまま)・保存した日時・保存の番号(前の番号+1)・絵(前のまま。絵は絵の口が変える)。
// 画面が送った物は、この欄を除いて checkSite(model.mjs)を通ってから書く。1 か所でも通らなければ 1 バイトも書かない(捨てて直さない)。
// 読み書きはぜんぶ同期(await なし)なので、「番号の確かめ → 書く」の間に別の保存は入らない。
// 版(書き戻し 2 の 10-4): 書く前に、新しい項目(形)を使っていれば 3・使っていない版 3 は 2 に合わせる(stampFormatVersion。画面の保存と同じ関数)。
import fs from 'node:fs';
import path from 'node:path';
import { safeJoin, writeFileAtomic } from './mamori.mjs';
import { checkSite, newSite, newId, LIMITS, stampFormatVersion } from '../public/shared/model.mjs';

const ID12 = /^[a-z0-9]{12}$/;
export const isSiteId = (id) => typeof id === 'string' && ID12.test(id);
export const MAX_SITE_FILE = 20 * 1024 * 1024; // 開く時に読む site.json の上限(こわれた巨大ファイルで止まらないため)

const fail = (status, message, extra = {}) => ({ ok: false, status, message, ...extra });
const brief = (errors) => (errors || []).slice(0, 20).map((e) => ({ 場所: e.場所, 理由: e.理由 }));

export function createStore({ outDir, now = () => new Date().toISOString(), maxSiteFile = MAX_SITE_FILE } = {}) {
  if (typeof outDir !== 'string' || !outDir) throw new Error('createStore には outDir が要る');
  const sitesRoot = path.join(path.resolve(outDir), 'サイト');

  function siteDir(id) {
    if (!isSiteId(id)) return null;
    return safeJoin(sitesRoot, id);
  }
  function siteFile(id) {
    const dir = siteDir(id);
    return dir ? safeJoin(dir, 'site.json') : null;
  }

  // 1 つ読んで形を確かめる。書かない
  function readChecked(id) {
    const file = siteFile(id);
    if (!file) return fail(400, 'サイトの番号の形が違います');
    let text;
    try {
      const st = fs.statSync(file);
      if (!st.isFile()) return fail(404, 'そのサイトが見つかりません');
      if (st.size > maxSiteFile) return fail(422, 'サイトのファイルが大きすぎて開けません', { 控えから開く: true });
      text = fs.readFileSync(file, 'utf8');
    } catch (e) {
      if (e && e.code === 'ENOENT') return fail(404, 'そのサイトが見つかりません');
      return fail(500, 'サイトを読めませんでした');
    }
    let site;
    try { site = JSON.parse(text); } catch { return fail(422, 'サイトのファイルがこわれています。控えから開いてください', { 控えから開く: true }); }
    const r = checkSite(site);
    if (!r.ok) {
      return fail(422, r.新しい版 ? '新しい版の道具で作られたサイトです' : 'サイトの形が合いません。控えから開いてください',
        { errors: brief(r.errors), 新しい版: !!r.新しい版, 控えから開く: true });
    }
    if (site.id !== id) return fail(422, 'サイトの番号がフォルダと合いません。控えから開いてください', { 控えから開く: true });
    return { ok: true, site };
  }

  function writeSite(site) {
    const dir = siteDir(site.id);
    const file = dir && safeJoin(dir, 'site.json');
    if (!dir || !file) throw new Error('書き先が正しくありません');
    fs.mkdirSync(dir, { recursive: true });
    // 書くファイルが「開く時の上限」を超えると、あとで開けなくなる。字下げつきで超えるなら字下げなしで書き、それでも超えるなら書かずに断る
    let text = JSON.stringify(site, null, 2) + '\n';
    if (Buffer.byteLength(text) > maxSiteFile) text = JSON.stringify(site) + '\n';
    if (Buffer.byteLength(text) > maxSiteFile) { const e = new Error('サイトが大きすぎます'); e.code = 'TOOBIG'; throw e; }
    writeFileAtomic(file, text);
  }

  function createSite(名前) {
    const site = newSite(typeof 名前 === 'string' && 名前.trim() ? 名前.trim() : '新しいサイト', { now: now() });
    const r = checkSite(site);
    if (!r.ok) return fail(400, 'その名前では作れません', { errors: brief(r.errors) });
    if (fs.existsSync(siteDir(site.id))) return fail(500, 'サイトを作れませんでした。もう一度試してください'); // id の重なり(ほぼ無い)
    writeSite(site);
    return { ok: true, site };
  }

  function listSites() {
    let names;
    try { names = fs.readdirSync(sitesRoot, { withFileTypes: true }); } catch { return []; }
    const out = [];
    for (const d of names) {
      if (!d.isDirectory() || !isSiteId(d.name)) continue;
      const r = readChecked(d.name);
      // site.json が無く、控えも無いフォルダは、サイトではない(「新しいサイトとして残す」が途中で止まった時の残りなど)。一覧に数えない。
      // 控えがあるフォルダは、控えから開けるので、これまでどおり「開けません」で出す。フォルダは消さない
      if (!r.ok && r.status === 404 && !fs.existsSync(path.join(sitesRoot, d.name, '控え'))) continue;
      if (r.ok) out.push({ id: d.name, 開ける: true, 名前: r.site.名前, 保存した日時: r.site.保存した日時, 保存の番号: r.site.保存の番号 });
      else out.push({ id: d.name, 開ける: false, 理由: r.message });
    }
    return out;
  }

  const openSite = (id) => readChecked(id);

  function saveSite(id, 元の番号, incoming) {
    if (!isSiteId(id)) return fail(400, 'サイトの番号の形が違います');
    if (!Number.isInteger(元の番号) || 元の番号 < 0 || 元の番号 > LIMITS.保存の番号) return fail(400, '保存の番号が正しくありません');
    if (incoming === null || typeof incoming !== 'object' || Array.isArray(incoming)) return fail(400, 'サイトの形ではありません');
    if (incoming.id !== id) return fail(400, 'サイトの番号が合いません');
    const cur = readChecked(id);
    if (!cur.ok) return cur.status === 404 ? cur : fail(422, 'いまあるサイトのファイルが開けないので、上書きしません。控えから開いてください', { 控えから開く: true });
    if (cur.site.保存の番号 !== 元の番号) {
      return fail(409, 'ほかのタブで先に保存されています。開き直してください', { 今の番号: cur.site.保存の番号 });
    }
    const next = stampFormatVersion({ ...incoming, id, 作った日時: cur.site.作った日時, 保存した日時: now(), 保存の番号: cur.site.保存の番号 + 1, 絵: cur.site.絵 }, { raise: false });
    const r = checkSite(next);
    if (!r.ok) return fail(r.新しい版 ? 422 : 400, r.新しい版 ? '新しい版の道具で作られたサイトです' : '保存できない形です', { errors: brief(r.errors) });
    try { writeSite(next); } catch (e) {
      if (e && e.code === 'TOOBIG') return fail(413, 'サイトが大きすぎて保存できません。絵や文字を減らしてください');
      return fail(500, '保存できませんでした。ほかのアプリで開いていたら閉じて、もう一度');
    }
    return { ok: true, site: next };
  }

  // 絵の口(単位 16)が使う。fn(今の絵の名簿) は { ok:true, records, … } か { ok:false, status, message } を返す(同期)。
  // 変えるのは「絵」だけ(ページ・要素・名前・作った日時・保存の番号・保存した日時は、そのまま)【案】。
  // 保存の番号を上げない理由: 絵を足すたびに、開いているタブの番号が古くなって、次の保存が 409 になるのを防ぐ。
  // 保存の口は「絵」を前の物のまま残す(サーバーが決める欄)ので、ほかのタブの保存で絵が消えることはない。
  // 読んでから書くまで await が無いので、別の保存は入らない。
  function updateAssets(id, fn) {
    if (!isSiteId(id)) return fail(400, 'サイトの番号の形が違います');
    const cur = readChecked(id);
    if (!cur.ok) return cur.status === 404 ? cur : fail(422, 'いまあるサイトのファイルが開けないので、絵を足せません。控えから開いてください', { 控えから開く: true });
    const res = fn(cur.site.絵);
    if (!res || !res.ok) return res || fail(500, '絵を変えられませんでした');
    const next = { ...cur.site, 絵: res.records };
    const r = checkSite(next);
    if (!r.ok) return fail(413, '絵の数か大きさが上限を超えています', { errors: brief(r.errors) });
    try { writeSite(next); } catch (e) {
      if (e && e.code === 'TOOBIG') return fail(413, 'サイトが大きすぎて、絵を足せません');
      return fail(500, '絵の名簿を保存できませんでした。ほかのアプリで開いていたら閉じて、もう一度');
    }
    return { ok: true, site: next, result: res };
  }

  // 「このタブの形を新しいサイトとして残す」【案】: 形(ページ)は画面が送った物、絵の名簿と絵のファイルは「元のサイト」のサーバー側の物を持ち越す
  // (画面が送った「絵」は見ない)。新しいサイトの id・日時・保存の番号 1 はサーバーが決める。site.json は最後に書く。元のサイトは書きかえない。
  function createFrom(fromId, incoming, 名前) {
    if (!isSiteId(fromId)) return fail(400, 'サイトの番号の形が違います');
    if (incoming === null || typeof incoming !== 'object' || Array.isArray(incoming)) return fail(400, 'サイトの形ではありません');
    const cur = readChecked(fromId);
    if (!cur.ok) return cur.status === 404 ? cur : fail(422, '元のサイトのファイルが開けないので、残せません。控えから開いてください', { 控えから開く: true });
    let nid = newId();
    for (let i = 0; i < 20 && fs.existsSync(siteDir(nid)); i++) nid = newId();
    const nd = siteDir(nid);
    if (!nd || fs.existsSync(nd)) return fail(500, 'サイトを作れませんでした。もう一度試してください');
    const base = typeof 名前 === 'string' && 名前.trim() ? 名前.trim() : `${String(incoming.名前 || cur.site.名前 || 'サイト')}(このタブの形)`;
    const t = now();
    const site = stampFormatVersion({ ...incoming, id: nid, 名前: Array.from(base).slice(0, LIMITS.名前字数).join(''), 作った日時: t, 保存した日時: t, 保存の番号: 1, 絵: structuredClone(cur.site.絵) }, { raise: false });
    const r = checkSite(site);
    if (!r.ok) return fail(r.新しい版 ? 422 : 400, r.新しい版 ? '新しい版の道具で作られたサイトです' : '残せない形です', { errors: brief(r.errors) });
    let missed = 0;
    try {
      const from = safeJoin(siteDir(fromId), '絵');
      const to = safeJoin(nd, '絵');
      fs.mkdirSync(nd, { recursive: true });
      for (const a of site.絵) {
        const src = from && safeJoin(from, a.ファイル);
        const dst = to && safeJoin(to, a.ファイル);
        if (!src || !dst || !fs.existsSync(src)) { missed++; continue; }
        fs.mkdirSync(to, { recursive: true });
        fs.copyFileSync(src, dst, fs.constants.COPYFILE_EXCL);
      }
      writeSite(site);
    } catch (e) {
      if (e && e.code === 'TOOBIG') return fail(413, 'サイトが大きすぎて残せません');
      return fail(500, '新しいサイトとして残せませんでした。もう一度試してください');
    }
    return { ok: true, site, 写せなかった絵: missed };
  }

  return { outDir: path.resolve(outDir), sitesRoot, siteDir, siteFile, createSite, listSites, openSite, saveSite, updateAssets, createFrom };
}
