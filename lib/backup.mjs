// backup.mjs : 控え(時間で取る控え・控えから開く)。設計書 2-1・3-1・4-3。単位 6。Node の標準の機能だけ。
//
//   const backup = createBackup({ store, now, limitBytes, everyMs })
//     store      … createStore の物(出力/サイト/<id>/ の道と、サイトを開いて形を確かめる所を借りる)
//     now        … 時計(ISO の文字を返す関数。試験で時間を進める。省略で今)
//     limitBytes … 控えの合計の上限(既定 100MB)。超えたら知らせる
//     everyMs    … 「10 分ごと」の間(既定 10 分。試験では小さくしない=now を進める)
//   backup.onOpen(id)       … 開いた時: その日の最初の形(まだ無い時だけ)と、回る控えを 1 つ
//   backup.beforeSave(id)   … 保存の直前: まだこの起動で控えを取っていないサイトなら「開いた時」の控えを取る(GET は書かないため)
//   backup.tick(id)         … 10 分以上たち、前の控えから変更がある時だけ「10 分ごと」を 1 つ。tickAll() は開いている全部
//   backup.onExport(id)     … 書き出しの時(単位 7 が、書き出す時に呼ぶ)。変更がなくても 1 つ
//   backup.list(id)         … 控えの一覧(読むだけ)
//   backup.openAsNew(id, 名前) … 控えを新しいサイトとして開く(元の site.json・控えは書きかえない)
//   backup.usage(id) / backup.warnings() … 合計の大きさ・100MB を超えたサイト(読むだけ)
//
// 控えの名前(案): 回る控えは r01〜r30・その日の最初は d<年-月-日>。人が入れた名前は道に使わない(4-3)。
// 日は日本時間(+9 時間)で数える(案)。控えを消す操作は無い。回る 30 個は、同じ名前に書きなおす(こわれない書き方)。
import fs from 'node:fs';
import path from 'node:path';
import { safeJoin, writeFileAtomic } from './mamori.mjs';
import { checkSite, newId, LIMITS } from '../public/shared/model.mjs';
import { isSiteId } from './store.mjs';

export const ROTATE = 30;                       // 回る控えの数
export const LIMIT_BYTES = 100 * 1024 * 1024;   // 控えの合計の上限【案】
export const EVERY_MS = 10 * 60 * 1000;         // 10 分ごと
export const BACKUP_FORMAT = 1;
const MAX_BACKUP_FILE = 20 * 1024 * 1024;
const NAME_RE = /^(?:r(0[1-9]|[12][0-9]|30)|d(\d{4}-\d{2}-\d{2}))$/;

export const KIND = Object.freeze({ 開いた時: '開いた時', 十分ごと: '10分ごと', 書き出し: '書き出しの時', 日: 'その日の最初' });

const fail = (status, message, extra = {}) => ({ ok: false, status, message, ...extra });
const pad2 = (n) => String(n).padStart(2, '0');
const jst = (iso) => new Date(Date.parse(iso) + 9 * 3600 * 1000); // 日本時間の値を UTC の欄で読む
export const dayName = (iso) => { const d = jst(iso); return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`; };
const stamp = (iso) => { const d = jst(iso); return `${pad2(d.getUTCMonth() + 1)}/${pad2(d.getUTCDate())} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`; };

export function createBackup({ store, now = () => new Date().toISOString(), limitBytes = LIMIT_BYTES, everyMs = EVERY_MS } = {}) {
  if (!store || typeof store.siteDir !== 'function') throw new Error('createBackup には store が要る');
  const state = new Map(); // id -> { lastAt(ms), lastNumber }

  function dirs(id) {
    const base = store.siteDir(id);
    const root = base && safeJoin(base, '控え');
    const roll = root && safeJoin(root, '回る');
    const day = root && safeJoin(root, '日');
    return base && root && roll && day ? { base, root, roll, day } : null;
  }
  const readJsonFile = (file) => {
    const st = fs.statSync(file);
    if (!st.isFile() || st.size > MAX_BACKUP_FILE) throw new Error('big');
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  };
  const entryOf = (kind, at, seq, site) => ({ 控えの版: BACKUP_FORMAT, 取った日時: at, 種類: kind, 通し番号: seq, ページの数: site.ページ.length, サイト: site });

  function write(dir, fileName, data) {
    const file = safeJoin(dir, fileName);
    if (!file) throw new Error('書き先が正しくありません');
    fs.mkdirSync(dir, { recursive: true });
    writeFileAtomic(file, JSON.stringify(data) + '\n');
  }

  function maxSeq(roll) {
    let max = 0;
    let names;
    try { names = fs.readdirSync(roll); } catch { return 0; }
    for (const n of names) {
      const m = /^(0[1-9]|[12][0-9]|30)\.json$/.exec(n);
      if (!m) continue;
      try { const s = readJsonFile(path.join(roll, n)).通し番号; if (Number.isInteger(s) && s > max) max = s; } catch { /* こわれた控えは数えない */ }
    }
    return max;
  }

  // 回る控えを 1 つ書く。site は store.openSite で形を確かめた物
  function takeRolling(id, kind, site) {
    const d = dirs(id);
    if (!d) return fail(400, 'サイトの番号の形が違います');
    const at = now();
    const seq = maxSeq(d.roll) + 1;
    const slot = pad2(((seq - 1) % ROTATE) + 1);
    write(d.roll, `${slot}.json`, entryOf(kind, at, seq, site));
    state.set(id, { lastAt: Date.parse(at), lastNumber: site.保存の番号 });
    return { ok: true, 名前: `r${slot}`, 種類: kind, 取った日時: at };
  }

  function takeDay(id, site) {
    const d = dirs(id);
    const at = now();
    const name = dayName(at);
    const file = safeJoin(d.day, `${name}.json`);
    if (!file) throw new Error('書き先が正しくありません');
    if (fs.existsSync(file)) return null; // その日の中では上書きしない
    write(d.day, `${name}.json`, entryOf(KIND.日, at, 0, site));
    return `d${name}`;
  }

  function onOpen(id) {
    const r = store.openSite(id);
    if (!r.ok) return r;
    const day = takeDay(id, r.site);
    const t = takeRolling(id, KIND.開いた時, r.site);
    return t.ok ? { ...t, その日の最初: day } : t;
  }

  const beforeSave = (id) => (state.has(id) ? { ok: true, 取らない: true } : onOpen(id));

  function tick(id) {
    const s = state.get(id);
    if (!s) return null;
    if (Date.parse(now()) - s.lastAt < everyMs) return null;
    const r = store.openSite(id);
    if (!r.ok || r.site.保存の番号 === s.lastNumber) return null; // 変更がなければ取らない
    return takeRolling(id, KIND.十分ごと, r.site);
  }
  const tickAll = () => [...state.keys()].map((id) => { try { return tick(id); } catch { return null; } }).filter(Boolean);

  function onExport(id) {
    const r = store.openSite(id);
    return r.ok ? takeRolling(id, KIND.書き出し, r.site) : r;
  }

  function list(id) {
    const d = dirs(id);
    if (!d) return fail(400, 'サイトの番号の形が違います');
    if (!fs.existsSync(d.base)) return fail(404, 'そのサイトが見つかりません');
    const out = [];
    const add = (dir, names, mk) => {
      for (const n of names) {
        const name = mk(n);
        if (!name) continue;
        const file = safeJoin(dir, n);
        let size = 0;
        try {
          size = fs.statSync(file).size;
          const e = readJsonFile(file);
          const ok = e && e.控えの版 === BACKUP_FORMAT && typeof e.取った日時 === 'string' && e.サイト && checkSite(e.サイト).ok;
          out.push(ok
            ? { 名前: name, 開ける: true, 種類: e.種類, 取った日時: e.取った日時, ページの数: e.ページの数, 大きさ: size }
            : { 名前: name, 開ける: false, 理由: 'この控えはこわれています', 大きさ: size });
        } catch { out.push({ 名前: name, 開ける: false, 理由: 'この控えはこわれています', 大きさ: size }); }
      }
    };
    const ls = (dir) => { try { return fs.readdirSync(dir); } catch { return []; } };
    add(d.roll, ls(d.roll), (n) => { const m = /^(0[1-9]|[12][0-9]|30)\.json$/.exec(n); return m ? `r${m[1]}` : null; });
    add(d.day, ls(d.day), (n) => { const m = /^(\d{4}-\d{2}-\d{2})\.json$/.exec(n); return m ? `d${m[1]}` : null; });
    out.sort((a, b) => (b.取った日時 || '').localeCompare(a.取った日時 || '') || (a.名前 < b.名前 ? -1 : 1));
    const bytes = usage(id);
    return { ok: true, 控え: out, 合計バイト: bytes, 控えが大きい: bytes > limitBytes, ...(bytes > limitBytes ? { 知らせ: '控えが大きくなっています' } : {}) };
  }

  function openAsNew(id, name) {
    const d = dirs(id);
    if (!d) return fail(400, 'サイトの番号の形が違います');
    if (!fs.existsSync(d.base)) return fail(404, 'そのサイトが見つかりません');
    const m = typeof name === 'string' ? NAME_RE.exec(name) : null;
    if (!m) return fail(404, 'その控えが見つかりません');
    const file = safeJoin(m[1] ? d.roll : d.day, m[1] ? `${m[1]}.json` : `${m[2]}.json`);
    let e;
    try { e = readJsonFile(file); } catch (err) {
      return err && err.code === 'ENOENT' ? fail(404, 'その控えが見つかりません') : fail(422, 'この控えはこわれていて開けません');
    }
    const okShape = e && e.控えの版 === BACKUP_FORMAT && typeof e.取った日時 === 'string' && e.サイト && typeof e.サイト === 'object';
    if (!okShape || !checkSite(e.サイト).ok || e.サイト.id !== id) return fail(422, 'この控えはこわれていて開けません');

    let nid = newId();
    for (let i = 0; i < 20 && fs.existsSync(store.siteDir(nid)); i++) nid = newId();
    const nd = store.siteDir(nid);
    if (!nd || fs.existsSync(nd)) return fail(500, 'サイトを作れませんでした。もう一度試してください');
    const suffix = `(${stamp(e.取った日時)} の控え)`;
    const base = Array.from(e.サイト.名前).slice(0, Math.max(1, LIMITS.名前字数 - suffix.length)).join('');
    const t = now();
    const site = { ...structuredClone(e.サイト), id: nid, 名前: `${base}${suffix}`, 作った日時: t, 保存した日時: t, 保存の番号: 1 };
    if (!checkSite(site).ok) return fail(422, 'この控えはこわれていて開けません');

    try {
      // 絵のファイルは、元のサイトの絵/ から新しいサイトの絵/ へ写す(元は動かさない)。site.json は最後に書く
      const from = safeJoin(d.base, '絵');
      const to = safeJoin(nd, '絵');
      fs.mkdirSync(nd, { recursive: true });
      for (const a of site.絵) {
        const src = from && safeJoin(from, a.ファイル);
        const dst = to && safeJoin(to, a.ファイル);
        if (!src || !dst || !fs.existsSync(src)) continue;
        fs.mkdirSync(to, { recursive: true });
        fs.copyFileSync(src, dst);
      }
      writeFileAtomic(safeJoin(nd, 'site.json'), JSON.stringify(site, null, 2) + '\n');
    } catch { return fail(500, '控えから開けませんでした。もう一度試してください'); }
    return { ok: true, site };
  }

  function usage(id) {
    const d = dirs(id);
    if (!d) return 0;
    let total = 0;
    const walk = (dir) => {
      let ents;
      try { ents = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
      for (const x of ents) {
        const p = path.join(dir, x.name);
        if (x.isDirectory()) walk(p);
        else { try { total += fs.statSync(p).size; } catch { /* 読めない物は数えない */ } }
      }
    };
    walk(d.root);
    return total;
  }

  function warnings() {
    let names;
    try { names = fs.readdirSync(store.sitesRoot, { withFileTypes: true }); } catch { return []; }
    const out = [];
    for (const x of names) {
      if (!x.isDirectory() || !isSiteId(x.name)) continue;
      const bytes = usage(x.name);
      if (bytes > limitBytes) out.push({ id: x.name, 合計バイト: bytes, 知らせ: '控えが大きくなっています' });
    }
    return out;
  }

  return { onOpen, beforeSave, tick, tickAll, onExport, list, openAsNew, usage, warnings };
}
