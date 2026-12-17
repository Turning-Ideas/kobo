// kuchi-net.mjs : 画面がサイトの中身へ頼む口(ネット版)。設計書(ネット版)6-4 の N16・付け A。
// PC 版の口 public/shared/kuchi.mjs と、同じ名前の関数・同じ返事の形 { ok, status, body } を出す。
// 違いは中身だけ: サーバーへ頼まず、ブラウザの中で芯(public/core/)と作業中の倉庫(sagyou.mjs)で答える。
// 作る道具(N21a)が、ネット用の ZIP の中の shared/kuchi.mjs を `export * from '../net/kuchi-net.mjs';` の 1 行にする。
// なので、PC 版と同じ名前(MODE・出来る・createKuchi・kuchi・名前つきの関数)を全部出す。
//
// サイトの中身: メモリに 1 件(サイト+絵の Blob)。変えるたびに、作業中の倉庫へ書く(書けなくても止めない。様子は 倉庫の様子())。
//   メモリが空の時(開き直した・はじめの画面から移った)は、openSite が作業中の倉庫から戻す。
//   1 件だけなので、作る・テンプレートを開く・ファイルを開く・新しいサイトとして残す は、今の 1 件をおきかえる(進む前の問いは画面 N17)。
// 外へは通信しない。頼むのは同じ出どころの静的なファイル(/templates/ /shared/ /kits/)への GET と、部品の HEAD だけ。
//
// 出す物:
//   MODE = 'net'・出来る = { 一覧:false, 控え:false, 下見:false, ファイル保存:true }
//   createKuchi({ sagyou, fetchFn, origin, now, makeUrl, revokeUrl, render, onStore }) … 試験用(画面は下の kuchi)
//     sagyou … createSagyou() の物(省くと、はじめて使う時に作る)。fetchFn … 同じ出どころの読み出し(試験で差しかえる)
//     origin … 今の出どころ(省くと location.origin)。partExists が同じ出どころだけ通すために見る
//     makeUrl(blob)/revokeUrl(道) … blob の道の作り方(省くと URL.createObjectURL)
//   kuchi … 画面が使う物。名前つきの関数も同じ物: listSites createSite openSite saveSite opened listBackups openBackupAsNew
//     exportSite addImage hideImage preview saveAsNew listTemplates openTemplate imageUrl imageBlob partExists saveToFile openFromFile motionBytes kitBytes
//   kuchi の足した物(ネット版だけ):
//     kuchi.sagyou … 作業中の倉庫(N17 が claim()・summary()・clear() に使う)
//     kuchi.倉庫の様子() … 最後に倉庫へ書いた結果 { ok:true } か { ok:false, 理由, … }(帯を出すかを N17 が見る)。まだ書いていなければ null
//     kuchi.放す(道) … blob の道を放す(ダウンロードを渡したあと N17 が呼ぶ)
//     kuchi.代わりに保存(ダウンロード, { win }) … 名前つきダウンロードが働かないブラウザの代わり(下に説明)
//
// 返事の形(PC 版と同じ): { ok, status, body }。ok は「状態が 2xx で、body.ok が偽でない」時だけ真。
//   ネット版に無い関数(listSites・listBackups・openBackupAsNew・preview)は { ok:false, status:404, body:null }。
//   ネット版だけの返事の足し物:
//     exportSite   … body.ダウンロード = { 道, 名前, blob, バイト }(ZIP。名前は site-<番号>-<年月日>.zip)。PC 版の 出力先・残っているファイル・控え は無い
//     saveToFile   … body = { ok:true, ダウンロード:{ 道, 名前, blob, バイト }, 知らせ, ページ数, 絵の数 }(保存の HTML。名前は <サイトの名前>_工房.html)
//     openFromFile … body = { ok:true, サイト }(開いたサイトが今の 1 件になる)。断る時は body = { ok:false, status, code, message }
//   存在しない絵の imageUrl は 'data:,' を返す(画面は絵を出さない)。
//
// 代わりの形(N0b の ⑦=名前つきダウンロードは、クラウドの Chrome で未確かめ。設計書 3-5・結果.md):
//   <a download> が働かない時は、代わりに保存(ダウンロード, { win }) を押した所で呼ぶ。
//   win.showSaveFilePicker があれば(Chrome・Edge)それで書く。無ければ、新しいタブに blob の道を開き「名前をつけて保存」を画面が案内する。
//   戻り { ok:true, 方法:'picker' | 'tab' } か { ok:false, 方法:'やめた' | 'できない' }。
// 外の部品は使わない。

import { createSagyou } from './sagyou.mjs';
import { checkImage, LIMITS as IMAGE_LIMITS } from '../core/image-core.mjs';
import { NET_LIMITS } from '../core/net-limits.mjs';
import { planTemplate, TEMPLATE_NAMES } from '../core/template-core.mjs';
import { planExport, KIT_NAME, FONT_SRC, prefetchFonts } from '../core/export-core.mjs';
import { makeZip } from '../core/zip.mjs';
import { buildSaveHtml } from '../core/save-view.mjs';
import { readSaveHtml, checkSaveSize, SITE_BYTES } from '../core/save-data.mjs';
import { stripMeta } from '../core/strip-meta.mjs';
import { checkSite, newSite, newId, LIMITS as MODEL_LIMITS, stampFormatVersion } from '../shared/model.mjs';
import { renderSite } from '../shared/render.mjs';

export const MODE = 'net';
export const 出来る = Object.freeze({ 一覧: false, 控え: false, 下見: false, ファイル保存: true });

const NONE = () => ({ ok: false, status: 404, body: null });
const ID12 = /^[a-z0-9]{12}$/;
const ASSET_ID = /^[a-z0-9]{1,12}$/;
const SAFE_IMG = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const KIT_SRC = /<script src="kits\/([^"\/]*)\.js" defer>/g;
const MB = 1024 * 1024;

const reply = (status, body) => ({ ok: status >= 200 && status < 300 && !!body && body.ok !== false, status, body });
const fail = (status, message, extra = {}) => reply(status, { ok: false, status, message, ...extra });
const brief = (errors) => (errors || []).slice(0, 20).map((e) => ({ 場所: e.場所, 理由: e.理由 }));
const isObj = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);
const utf8Length = (s) => new TextEncoder().encode(s).length;
const mimeOf = (種類) => { const t = String(種類 || ''); return t.startsWith('image/') ? t : `image/${t === 'jpg' ? 'jpeg' : t || 'png'}`; };

function ymd(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}`;
}

export function createKuchi({ sagyou, fetchFn: fetchOpt, origin, now = () => new Date().toISOString(), makeUrl, revokeUrl, render = renderSite, onStore } = {}) {
  // 同じ出どころの読み出し。呼ぶ所は、道を字で書く(bat.test の B6 が public/net の道を見る。ミスの記録 N11b・N16)
  const fetchFn = (...a) => (fetchOpt ?? globalThis.fetch)(...a);
  const mkUrl = makeUrl ?? ((b) => URL.createObjectURL(b));
  const rmUrl = revokeUrl ?? ((u) => { try { URL.revokeObjectURL(u); } catch { /* 放せなくても止めない */ } });

  let sg = sagyou || null;
  const store = () => (sg ??= createSagyou());

  let cur = null;            // { site, blobs: Map<ファイル, Blob> }
  let last = null;           // 最後に倉庫へ書いた結果
  let queue = Promise.resolve();
  const urls = new Map();    // 絵の blob の道(ファイル → 道)
  const loose = new Set();   // 渡したダウンロードの道

  // ---- 倉庫 ----
  function persist() {
    const snap = cur;
    if (!snap) return Promise.resolve({ ok: true });
    const next = queue.then(async () => {
      let r;
      try { r = await store().write({ サイト: snap.site, 絵: Object.fromEntries(snap.blobs), 保存した: false }); } catch { r = { ok: false, 理由: 'つかえない' }; }
      last = r;
      try { if (typeof onStore === 'function') onStore(r); } catch { /* 画面の失敗は止めない */ }
      return r;
    });
    queue = next.catch(() => {});
    return next;
  }

  async function restore() {
    let r;
    try { r = await store().read(); } catch { return null; }
    if (!r || !r.ok || !r.record || !isObj(r.record.サイト)) return null;
    return { site: r.record.サイト, blobs: new Map(Object.entries(r.record.絵 || {})) };
  }

  function dropUrls() {
    for (const u of urls.values()) rmUrl(u);
    urls.clear();
  }

  function become(next) {
    if (cur && cur !== next) dropUrls();
    cur = next;
  }

  async function ensure(id) {
    if (typeof id !== 'string' || !ID12.test(id)) return null;
    if (!cur) { const r = await restore(); if (r) cur = r; }
    return cur && cur.site.id === id ? cur : null;
  }
  const missing = () => fail(404, 'そのサイトが見つかりません');

  async function bytesOf(blobs) {
    const out = new Map();
    for (const [f, b] of blobs) out.set(f, new Uint8Array(await b.arrayBuffer()));
    return out;
  }
  function download(blob, 名前) {
    const 道 = mkUrl(blob);
    loose.add(道);
    return { 道, 名前, blob, バイト: blob.size };
  }

  // ---- サイト ----
  async function createSite(名前) {
    const site = newSite(typeof 名前 === 'string' && 名前.trim() ? 名前.trim() : '新しいサイト', { now: now() });
    const r = checkSite(site);
    if (!r.ok) return fail(400, 'その名前では作れません', { errors: brief(r.errors) });
    become({ site, blobs: new Map() });
    await persist();
    return reply(201, { ok: true, サイト: site });
  }

  async function openSite(id) {
    if (typeof id !== 'string' || !ID12.test(id)) return { ok: false, status: 404, body: null };
    const c = await ensure(id);
    if (!c) return missing();
    const r = checkSite(c.site);
    if (!r.ok) {
      return fail(422, r.新しい版 ? '新しい版の道具で作られたサイトです' : 'サイトの形が合いません。保存したファイルから開いてください',
        { errors: brief(r.errors), 新しい版: !!r.新しい版 });
    }
    return reply(200, { ok: true, サイト: c.site });
  }

  async function saveSite(id, 元の番号, incoming) {
    if (typeof id !== 'string' || !ID12.test(id)) return { ok: false, status: 404, body: null };
    if (isObj(incoming)) {
      let s = '';
      try { s = JSON.stringify(incoming); } catch { return fail(400, '送られた形が正しくありません'); }
      if (s.length * 3 >= SITE_BYTES && utf8Length(s) > SITE_BYTES) return fail(413, 'サイトが大きすぎて保存できません。絵や文字を減らしてください');
    }
    if (!Number.isInteger(元の番号) || 元の番号 < 0 || 元の番号 > MODEL_LIMITS.保存の番号) return fail(400, '保存の番号が正しくありません');
    if (!isObj(incoming)) return fail(400, 'サイトの形ではありません');
    if (incoming.id !== id) return fail(400, 'サイトの番号が合いません');
    const c = await ensure(id);
    if (!c) return missing();
    if (c.site.保存の番号 !== 元の番号) return fail(409, 'ほかのタブで先に保存されています。開き直してください', { 今の番号: c.site.保存の番号 });
    const next = stampFormatVersion({ ...incoming, id, 作った日時: c.site.作った日時, 保存した日時: now(), 保存の番号: c.site.保存の番号 + 1, 絵: c.site.絵 }, { raise: false }); // 版: 形を使えば 3・使わない 3 は 2(書き戻し 2 の 10-4)
    const r = checkSite(next);
    if (!r.ok) return fail(r.新しい版 ? 422 : 400, r.新しい版 ? '新しい版の道具で作られたサイトです' : '保存できない形です', { errors: brief(r.errors) });
    c.site = next;
    await persist();
    return reply(200, { ok: true, 保存の番号: next.保存の番号, 保存した日時: next.保存した日時, サイト: next });
  }

  async function opened(id) {
    if (typeof id !== 'string' || !ID12.test(id)) return { ok: false, status: 404, body: null };
    return reply(200, { ok: true });
  }

  // 今のタブの形を新しいサイトとして残す。絵は今のサイトの物を持ち越す(画面が送った「絵」は見ない)。残したサイトが今の 1 件になる
  async function saveAsNew(id, incoming, 名前) {
    if (typeof id !== 'string' || !ID12.test(id)) return { ok: false, status: 404, body: null };
    if (!isObj(incoming)) return fail(400, 'サイトの形ではありません');
    const c = await ensure(id);
    if (!c) return missing();
    const base = typeof 名前 === 'string' && 名前.trim() ? 名前.trim() : `${String(incoming.名前 || c.site.名前 || 'サイト')}(このタブの形)`;
    const t = now();
    const site = stampFormatVersion({ ...incoming, id: newId(), 名前: Array.from(base).slice(0, MODEL_LIMITS.名前字数).join(''), 作った日時: t, 保存した日時: t, 保存の番号: 1, 絵: structuredClone(c.site.絵) }, { raise: false });
    const r = checkSite(site);
    if (!r.ok) return fail(r.新しい版 ? 422 : 400, r.新しい版 ? '新しい版の道具で作られたサイトです' : '残せない形です', { errors: brief(r.errors) });
    const blobs = new Map();
    let missed = 0;
    for (const a of site.絵) { const b = c.blobs.get(a.ファイル); if (b) blobs.set(a.ファイル, b); else missed++; }
    become({ site, blobs });
    await persist();
    return reply(201, { ok: true, サイト: site, 写せなかった絵: missed });
  }

  // ---- 絵 ----
  async function addImage(id, file) {
    let buf = null;
    try { buf = file && typeof file.arrayBuffer === 'function' ? (file.size > IMAGE_LIMITS.oneBytes ? 'big' : await file.arrayBuffer()) : null; } catch { buf = null; }
    if (!buf) return { ok: false, status: 0, body: null };
    if (typeof id !== 'string' || !ID12.test(id)) return { ok: false, status: 404, body: null };
    if (buf === 'big') return fail(413, '絵が大きすぎます(10MB まで)');
    const c = await ensure(id);
    if (!c) return missing();
    const records = c.site.絵;
    if (records.length >= MODEL_LIMITS.絵の数) return fail(413, `絵は ${MODEL_LIMITS.絵の数} 枚までです`);
    const bytes = new Uint8Array(buf);
    const x = checkImage({ bytes, originalName: String(file.name || '').slice(0, 255), records, exists: (f) => c.blobs.has(f) });
    if (!x.ok) return reply(x.status, { ok: false, status: x.status, message: x.message });
    const total = records.reduce((s, a) => s + (a.バイト || 0), 0) + x.data.length; // 隠した絵も数える(保存の HTML に全部入るため)
    if (total > NET_LIMITS.imagesTotalBytes) return fail(413, `絵の置き場がいっぱいです(合計 ${Math.floor(NET_LIMITS.imagesTotalBytes / MB)}MB まで)`);
    const next = { ...c.site, 絵: [...records, x.record] };
    const r = checkSite(next);
    if (!r.ok) return fail(413, '絵の数か大きさが上限を超えています', { errors: brief(r.errors) });
    c.site = next;
    c.blobs.set(x.record.ファイル, new Blob([x.data], { type: mimeOf(x.record.種類) }));
    await persist();
    return reply(201, { ok: true, 絵: x.record, 絵の一覧: next.絵, 見る道: `/site-img/${id}/${x.record.ファイル}`, 外した数: x.removed, 知らせ: x.notice, 注意: x.warning });
  }

  async function hideImage(id, 絵のid, 隠す) {
    if (typeof id !== 'string' || !ID12.test(id) || typeof 絵のid !== 'string' || !ASSET_ID.test(絵のid)) return { ok: false, status: 404, body: null };
    const c = await ensure(id);
    if (!c) return missing();
    const i = c.site.絵.findIndex((a) => a.id === 絵のid);
    if (i < 0) return fail(404, 'その絵が見つかりません');
    const record = { ...c.site.絵[i], 隠す: !!隠す };
    const list = c.site.絵.slice();
    list[i] = record;
    const next = { ...c.site, 絵: list };
    const r = checkSite(next);
    if (!r.ok) return fail(413, '絵の数か大きさが上限を超えています', { errors: brief(r.errors) });
    c.site = next;
    await persist();
    return reply(200, { ok: true, 絵: record, 絵の一覧: next.絵 });
  }

  async function imageUrl(id, file) {
    const c = await ensure(id);
    const b = c && c.blobs.get(String(file));
    if (!b) return 'data:,';
    if (!urls.has(String(file))) urls.set(String(file), mkUrl(b));
    return urls.get(String(file));
  }

  async function imageBlob(id, file) {
    const c = await ensure(id);
    const b = c && c.blobs.get(String(file));
    if (!b) return { ok: false, status: 404, body: null };
    return { ok: true, status: 200, body: b };
  }

  // ---- テンプレート ----
  async function listTemplates() {
    return reply(200, { ok: true, テンプレート: TEMPLATE_NAMES.map((n) => ({ 名前: n, テンプレート名: n })) });
  }

  async function openTemplate(名前, 新名前) {
    if (typeof 名前 !== 'string' || !TEMPLATE_NAMES.includes(名前)) return fail(404, 'そのテンプレートはありません');
    let siteText = null;
    try { const r = await fetchFn(`/templates/${名前}/site.json`); siteText = r && r.ok ? await r.text() : null; } catch { siteText = null; }
    // 絵は、名簿の名前を見て先に全部読む(芯は同期の readImage で受けるため)。道に使えない形の名前は読まない
    const imgs = new Map();
    try {
      const tpl = siteText ? JSON.parse(siteText) : null;
      for (const a of Array.isArray(tpl && tpl.絵) ? tpl.絵 : []) {
        const f = String(a && a.ファイル);
        if (!SAFE_IMG.test(f) || imgs.has(f)) continue;
        try {
          const r = await fetchFn(`/templates/${名前}/絵/${encodeURIComponent(f)}`);
          if (r && r.ok) imgs.set(f, new Uint8Array(await r.arrayBuffer()));
        } catch { /* 読めない絵は、芯が「足りない」と断る */ }
      }
    } catch { /* 形の悪い site.json は、芯が断る */ }
    const plan = planTemplate({ name: 名前, siteText, readImage: (f) => imgs.get(String(f)) ?? null, now, 新しい名前: 新名前 });
    if (!plan.ok) return reply(plan.status, { ok: false, status: plan.status, message: plan.message, ...(plan.errors ? { errors: plan.errors } : {}) });
    const blobs = new Map();
    for (const { ファイル, data } of plan.images) {
      const rec = plan.site.絵.find((a) => a.ファイル === ファイル);
      blobs.set(ファイル, new Blob([data], { type: mimeOf(rec && rec.種類) }));
    }
    become({ site: plan.site, blobs });
    await persist();
    return reply(201, { ok: true, サイト: plan.site });
  }

  // ---- 書き出し(ZIP) ----
  async function exportSite(id) {
    if (typeof id !== 'string' || !ID12.test(id)) return { ok: false, status: 404, body: null };
    const c = await ensure(id);
    if (!c) return missing();
    const site = c.site;
    const checked = checkSite(site);
    if (!checked.ok) return fail(422, 'サイトの形が合いません。保存したファイルから開いてください', { errors: brief(checked.errors) });
    try {
      // 先に 1 回描いて、読む物(動き・部品の JS)を知り、同じ出どころから読んでおく(芯は同期の readMotion・readKit で受けるため)
      let pre = null; let preErr = null;
      try { pre = render(site); } catch (e) { preErr = e; }
      let motion = null; const kits = new Map();
      if (pre) {
        if (pre.動きあり) { const r = await fetchFn('/shared/motion.js'); motion = r && r.ok ? new Uint8Array(await r.arrayBuffer()) : null; }
        const names = new Set(pre.部品JS || []);
        for (const text of Object.values(pre.files || {})) for (const m of String(text).matchAll(KIT_SRC)) names.add(m[1]);
        for (const n of names) {
          if (!KIT_NAME.test(n)) continue;
          const r = await fetchFn(`/kits/${n}.js`);
          if (r && r.ok) kits.set(n, new Uint8Array(await r.arrayBuffer()));
        }
      }
      const imgs = await bytesOf(c.blobs);
      // 字の形(Z4): 使う字の物だけ、同じ出どころから先に読む(字を使わないサイトは、何も読まない)
      const readFont = pre ? await prefetchFonts({ rendered: pre, fetchFont: async (rel) => (await fontBytes(rel)).body, kitTexts: [...kits.values()].map((b) => new TextDecoder().decode(b)) }) : () => null;
      const core = planExport({
        site,
        render: () => { if (preErr) throw preErr; return pre; },
        readMotion: () => motion,
        readKit: (n) => kits.get(n) ?? null,
        readImage: (f) => imgs.get(f) ?? null,
        strip: stripMeta,
        readFont,
      });
      if (!core.ok) return reply(core.status, { ok: false, status: core.status, message: core.message, ...(core.errors ? { errors: core.errors } : {}) });
      const names = [...core.plan.keys()].sort();
      const z = makeZip(names.map((n) => ({ 名前: n, データ: core.plan.get(n) })));
      if (!z.ok) return fail(500, '書き出せませんでした。もう一度試してください');
      const dl = download(new Blob([z.data], { type: 'application/zip' }), `site-${id}-${ymd(new Date(now()))}.zip`);
      return reply(200, { ok: true, ファイル: names, ページ数: core.ページ数, 絵の数: core.絵の数, 知らせ: core.知らせ, ダウンロード: dl });
    } catch {
      return fail(500, '書き出せませんでした。もう一度試してください');
    }
  }

  // ---- 保存(HTML)と、開く ----
  // メモリが空でも、作業中の倉庫に物があればそこから保存する(止まる画面でも「保存(HTML)」を出せるように。批判 2)
  async function saveToFile(id) {
    let c = cur;
    if (!c) { c = await restore(); if (c) cur = c; }
    if (!c) return fail(404, '保存するサイトがありません');
    if (id !== undefined && id !== null && c.site.id !== id) return missing();
    try {
      const bytes = await bytesOf(c.blobs);
      const images = Object.fromEntries(bytes);
      const built = buildSaveHtml({ site: c.site, images, render, strip: stripMeta, savedAt: now() });
      if (!built.ok) return reply(built.status, { ok: false, status: built.status, message: built.message, ...(built.errors ? { errors: built.errors } : {}) });
      const dl = download(new Blob([built.html], { type: 'text/html;charset=utf-8' }), built.名前);
      // 「保存した」の印。付けられなくても、保存そのものは成功(倉庫の様子は次の書き込みで分かる)
      try { await store().markSaved(); } catch { /* 止めない */ }
      return reply(200, { ok: true, ダウンロード: dl, 知らせ: built.知らせ, ページ数: built.ページ数, 絵の数: built.絵の数 });
    } catch {
      return fail(500, '保存できませんでした。もう一度試してください');
    }
  }

  async function openFromFile(file) {
    const refuse = (status, code, message) => reply(status, { ok: false, status, code, message });
    if (!file || typeof file.text !== 'function') return refuse(400, 'こわれている', 'このファイルは工房で保存した物ではありません');
    const big = typeof file.size === 'number' ? checkSaveSize(file.size) : null;
    if (big) return refuse(413, big.code, big.message);
    let text;
    try { text = await file.text(); } catch { return refuse(400, 'こわれている', 'このファイルはこわれていて開けません'); }
    const r = readSaveHtml(text, { size: file.size });
    if (!r.ok) return refuse(r.code === '大きすぎる' ? 413 : 422, r.code, r.message);
    const blobs = new Map();
    for (const rec of r.site.絵 || []) {
      const d = r.images[rec.ファイル];
      if (d) blobs.set(rec.ファイル, new Blob([d], { type: mimeOf(rec.種類) }));
    }
    become({ site: r.site, blobs });
    // 開いたばかりの物は、ファイルと同じ中身なので「保存した」
    const snap = cur;
    const next = queue.then(async () => {
      let w;
      try { w = await store().write({ サイト: snap.site, 絵: Object.fromEntries(snap.blobs), 保存した: true }); } catch { w = { ok: false, 理由: 'つかえない' }; }
      last = w;
      try { if (typeof onStore === 'function') onStore(w); } catch { /* 画面の失敗は止めない */ }
    });
    queue = next.catch(() => {});
    await next;
    return reply(200, { ok: true, サイト: r.site });
  }

  // ---- 部品の HEAD(同じ出どころの道だけ) ----
  async function partExists(url) {
    try {
      const o = origin ?? globalThis.location?.origin;
      if (!o || o === 'null') return { ok: false, status: 0, body: null };
      const u = new URL(String(url), o);
      if (u.origin !== o) return { ok: false, status: 0, body: null }; // よその出どころへは送らない
      const rel = u.pathname + u.search;
      if (!rel.startsWith('/') || rel.startsWith('//')) return { ok: false, status: 0, body: null };
      const r = await fetchFn(`/${rel.slice(1)}`, { method: 'HEAD', cache: 'no-store' });
      return { ok: r.ok, status: r.status, body: null };
    } catch { return { ok: false, status: 0, body: null }; }
  }

  // プレビューの枠(Z6)が使う: 動きの部品・部品の JS の中身(バイト)。同じ出どころの決まった道だけ。PC 版の口と同じ名前・同じ返事
  async function staticBytes(r) {
    if (!r || !r.ok) return { ok: false, status: r ? r.status : 0, body: null };
    return { ok: true, status: r.status, body: new Uint8Array(await r.arrayBuffer()) };
  }
  async function motionBytes() {
    try { return await staticBytes(await fetchFn('/shared/motion.js')); } catch { return { ok: false, status: 0, body: null }; }
  }
  async function kitBytes(name) {
    const n = String(name);
    if (!KIT_NAME.test(n)) return { ok: false, status: 404, body: null };
    try { return await staticBytes(await fetchFn(`/kits/${n}.js`)); } catch { return { ok: false, status: 0, body: null }; }
  }

  // 字の形(Z4): 字の名簿の物(face.json・LICENSE・woff2)。同じ出どころの決まった形の道だけ
  async function fontBytes(rel) {
    const r = String(rel);
    if (!FONT_SRC.test(r)) return { ok: false, status: 404, body: null };
    try { return await staticBytes(await fetchFn(`/fonts/${r}`)); } catch { return { ok: false, status: 0, body: null }; }
  }

  function release(道) {
    if (loose.delete(道)) rmUrl(道);
  }

  async function saveAlternative(dl, { win } = {}) {
    const w = win ?? globalThis;
    if (!dl || !dl.blob) return { ok: false, 方法: 'できない' };
    if (typeof w.showSaveFilePicker === 'function') {
      try {
        const h = await w.showSaveFilePicker({ suggestedName: dl.名前 });
        const s = await h.createWritable();
        await s.write(dl.blob);
        await s.close();
        return { ok: true, 方法: 'picker' };
      } catch (e) {
        if (e && e.name === 'AbortError') return { ok: false, 方法: 'やめた' };
        // 書けなかった時は、新しいタブの形へ進む
      }
    }
    try {
      const t = typeof w.open === 'function' ? w.open(dl.道, '_blank', 'noopener') : null;
      return t ? { ok: true, 方法: 'tab' } : { ok: false, 方法: 'できない' };
    } catch { return { ok: false, 方法: 'できない' }; }
  }

  return Object.freeze({
    MODE, 出来る,
    get sagyou() { return store(); },
    倉庫の様子: () => last,
    放す: release,
    代わりに保存: saveAlternative,
    listSites: async () => NONE(),
    createSite, openSite, saveSite, opened,
    listBackups: async () => NONE(),
    openBackupAsNew: async () => NONE(),
    exportSite, addImage, hideImage,
    preview: async () => NONE(),
    saveAsNew, listTemplates, openTemplate, imageUrl, imageBlob, partExists, saveToFile, openFromFile, motionBytes, kitBytes, fontBytes,
  });
}

export const kuchi = createKuchi();
export const {
  listSites, createSite, openSite, saveSite, opened, listBackups, openBackupAsNew, exportSite, addImage,
  hideImage, preview, saveAsNew, listTemplates, openTemplate, imageUrl, imageBlob, partExists, saveToFile, openFromFile, motionBytes, kitBytes, fontBytes,
} = kuchi;
