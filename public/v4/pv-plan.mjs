// public/v4/pv-plan.mjs : 今のサイトから、書き出しと同じ中身(plan)を画面の中で作る口(設計書 第 4 版 書き戻し 2 の 10-2。単位 Z6)
// 素の ES module。Node でも動く(口と描き方を差しかえられる)。ローカル版でもネット版でも、同じこの 1 つを使う。
//   planFromSite(site) -> Promise<{ ok:true, plan: Map<道, Uint8Array>, pages:[ページのファイル名…], notes:[…] } | { ok:false, status, message }>
//   createPlanner({ kuchi, render, strip }) -> { plan(site), clear() }   … 試験用・たくわえを分けたい時
// 中身は public/core/export-core.mjs の planExport が作る(書き出しと同じ芯)。芯は読む所を同期の関数で受けるので、
// 先に 1 回描いて、要る物(動きの部品・部品の JS・使った絵)を口から読んでおく(ネット版の書き出しと同じやり方)。
//   動きの部品・部品の JS … 口の motionBytes()・kitBytes(名前)。1 度読んだら、たくわえる(中身は変わらない)
//   字の形(Z4)           … 口の fontBytes(道)。使う字の face.json・LICENSE・使う枚だけ。1 度読んだら、たくわえる(中身は変わらない)
//   絵                     … 口の imageBlob(サイトの id, ファイル)。撮影情報を外した結果ごと、たくわえる(今のサイトで使わなくなった物は捨てる)
// この中の JS に日本語を直接書かない。サイトの値の名前は K の表(コメントが読み方)。
import { renderSite } from '../shared/render.mjs';
import { checkSite } from '../shared/model.mjs';
import { planExport, KIT_NAME, prefetchFonts } from '../core/export-core.mjs';
import { stripMeta } from '../core/strip-meta.mjs';
import { kuchi as defaultKuchi } from '../shared/kuchi.mjs';

const K = {
  assets: '\u7d75',                         // 絵
  file: '\u30d5\u30a1\u30a4\u30eb',         // ファイル
  used: '\u4f7f\u3046\u7d75',               // 使う絵
  moving: '\u52d5\u304d\u3042\u308a',       // 動きあり
  kitJs: '\u90e8\u54c1JS',                  // 部品JS
  notes: '\u77e5\u3089\u305b',              // 知らせ
};
// (引用符は \x22 と書く。字を数える試験が、引用符の数で字と書きつけを見分けるため)
const KIT_SRC = /<script src=\x22kits\/([^\x22\/]*)\.js\x22 defer>/g;
const SAFE_IMG = /^[A-Za-z0-9_-]+\.(png|jpg|jpeg|webp|gif|mp4|webm)$/;
const fail = (status, message = '') => ({ ok: false, status, message });

export function createPlanner({ kuchi = defaultKuchi, render = renderSite, strip = stripMeta } = {}) {
  let motion = null;
  // kits: 名前 -> Uint8Array / imgs: サイトの id と ファイル -> { raw, done } / doneOf: raw -> strip の結果
  const kits = new Map();
  const fonts = new Map();
  const imgs = new Map();
  const doneOf = new WeakMap();

  async function bytesOf(blob) {
    if (!blob) return null;
    if (blob instanceof Uint8Array) return blob;
    if (typeof blob.arrayBuffer === 'function') return new Uint8Array(await blob.arrayBuffer());
    return null;
  }

  async function plan(site) {
    if (!site || typeof site !== 'object') return fail(400);
    const checked = checkSite(site);
    if (!checked.ok) return fail(422);
    let pre = null;
    let preErr = null;
    try { pre = render(site); } catch (e) { preErr = e; }
    const want = new Set();
    if (pre) {
      if (pre[K.moving] && !motion) {
        const r = await kuchi.motionBytes();
        if (r && r.ok && r.body) motion = r.body;
      }
      const names = new Set(pre[K.kitJs] || []);
      for (const text of Object.values(pre.files || {})) for (const m of String(text).matchAll(KIT_SRC)) names.add(m[1]);
      for (const n of names) {
        if (!KIT_NAME.test(n) || kits.has(n)) continue;
        const r = await kuchi.kitBytes(n);
        if (r && r.ok && r.body) kits.set(n, r.body);
      }
      const records = new Map((Array.isArray(site[K.assets]) ? site[K.assets] : []).map((a) => [a.id, a]));
      for (const u of pre[K.used] || []) {
        const rec = records.get(u.id);
        const f = rec ? String(rec[K.file]) : '';
        if (!SAFE_IMG.test(f)) continue;
        const key = `${site.id}|${f}`;
        want.add(key);
        if (imgs.has(key)) continue;
        let raw = null;
        try { const r = await kuchi.imageBlob(site.id, f); raw = r && r.ok ? await bytesOf(r.body) : null; } catch { raw = null; }
        // 読めなかった絵は、たくわえない(次にもう一度読む)
        if (!raw) continue;
        let done;
        try { done = strip(raw); } catch { done = { ok: false }; }
        doneOf.set(raw, done);
        imgs.set(key, { raw, done });
      }
    }
    for (const key of [...imgs.keys()]) if (!want.has(key)) imgs.delete(key);
    let readFont = () => null;
    if (pre && typeof kuchi.fontBytes === 'function') {
      const td = new TextDecoder();
      readFont = await prefetchFonts({
        rendered: pre,
        cache: fonts,
        fetchFont: async (rel) => { const r = await kuchi.fontBytes(rel); return r && r.ok ? await bytesOf(r.body) : null; },
        kitTexts: [...kits.values()].map((b) => td.decode(b)),
      });
    }
    const core = planExport({
      site,
      render: () => { if (preErr) throw preErr; return pre; },
      readMotion: () => motion,
      readKit: (n) => kits.get(n) ?? null,
      readImage: (f) => { const hit = imgs.get(`${site.id}|${f}`); return hit ? hit.raw : null; },
      strip: (buf) => doneOf.get(buf) || strip(buf),
      readFont,
    });
    if (!core.ok) return fail(core.status, core.message);
    return { ok: true, plan: core.plan, pages: [...core.plan.keys()].filter((n) => n.endsWith('.html')), notes: core[K.notes] || [] };
  }

  return { plan, clear() { motion = null; kits.clear(); fonts.clear(); imgs.clear(); } };
}

let shared = null;
export function planFromSite(site) {
  if (!shared) shared = createPlanner();
  return shared.plan(site);
}
