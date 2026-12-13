// export-core.mjs : 書き出しの中身の並び(芯。設計書 ネット版 3-5・N3)。
// ブラウザでも Node でも動く。`node:` の部品は使わない。ファイルは読まず、書かない。
// 読む所は関数で受ける(PC はファイル、ネットは fetch とメモリ)。
//
//   planExport({ site, render, readMotion, readKit, readImage, strip, okPath? })
//     -> { ok:true, plan: Map<道, Uint8Array>, 知らせ:[{場所,理由,コード}], ページ数, 絵の数 }
//      | { ok:false, status, message, errors? }
//   render(site) -> { files, 動きあり, 部品JS, 使う絵, 知らせ }   (RenderError を投げてよい)
//   readMotion() -> Uint8Array | null          動きの部品(motion.js)
//   readKit(name) -> Uint8Array | null         部品の JS(名前は検査済みの形だけ渡す)
//   readImage(file) -> Uint8Array | null       使った絵のファイル(ファイル名は検査済みの形だけ渡す)
//   strip(bytes) -> { ok, data }               撮影情報をもう一度外す
//   okPath(道) -> boolean                      置き先に収まる道か(省略で、形だけ見る)
import { RenderError } from '../shared/render.mjs';

export const MOTION_MAX = 4096;       // 4KB 以下(H5)
export const KIT_MAX = 8192;          // 部品の JS は 1 本 8KB 以下(設計書 4-2)
export const KIT_PAGE_MAX = 24576;    // 1 ページが読む部品の JS の合計 24KB 以下
export const KIT_NAME = /^[a-z0-9-]{1,40}$/;
const KIT_SRC = /<script src="kits\/([^"\/]*)\.js" defer>/g;
const PAGE_NAME = /^[a-z0-9-]+\.html$/;
const IMG_NAME = /^[A-Za-z0-9_-]+\.(png|jpg|jpeg|webp|gif|mp4|webm)$/; // mp4・webm は動画(第 4 版 11 章)

const fail = (status, message, extra = {}) => ({ ok: false, status, message, ...extra });
const brief = (errors) => (errors || []).slice(0, 20).map((e) => ({ 場所: e.場所, 理由: e.理由 }));
const enc = new TextEncoder();

// 置き先の直下(または img/・kits/ の直下)に 1 つのファイルとして収まる形か
export function shapeOk(rel) {
  if (typeof rel !== 'string' || rel.includes('\\') || rel.includes('..')) return false;
  const parts = rel.split('/');
  if (parts.length > 2 || (parts.length === 2 && parts[0] !== 'img' && parts[0] !== 'kits')) return false;
  return true;
}

export function planExport({ site, render, readMotion, readKit, readImage, strip, okPath } = {}) {
  const pathOk = (rel) => shapeOk(rel) && (typeof okPath === 'function' ? !!okPath(rel) : true);

  let rendered;
  try { rendered = render(site); } catch (e) {
    if (e instanceof RenderError || (e && e.name === 'RenderError' && Array.isArray(e.errors))) return fail(422, e.message, { errors: brief(e.errors) });
    return fail(500, '書き出せませんでした。もう一度試してください');
  }

  const plan = new Map();
  const notes = [...(rendered.知らせ || [])];
  for (const [name, text] of Object.entries(rendered.files || {})) {
    if (!(PAGE_NAME.test(name) || name === 'style.css') || !pathOk(name)) return fail(400, 'ファイルの名前が正しくないので、書き出しません');
    plan.set(name, enc.encode(String(text)));
  }
  if (rendered.動きあり) {
    let js = null;
    try { js = readMotion(); } catch { js = null; }
    if (!js) return fail(500, '動きの部品(motion.js)が読めませんでした');
    if (js.length > MOTION_MAX) return fail(500, '動きの部品(motion.js)が 4KB を超えています');
    plan.set('motion.js', js);
  }
  // 使った部品の JS だけ kits/ に写す(名前は英小文字・数字・「-」だけ。1 本 8192・1 ページ合計 24576。超えたら何も書かない)
  const kitSize = new Map();
  const getKit = (name) => {
    if (kitSize.has(name)) return kitSize.get(name);
    let r = null;
    try {
      const buf = KIT_NAME.test(name) ? readKit(name) : null;
      if (buf && pathOk(`kits/${name}.js`)) r = buf;
    } catch { r = null; }
    kitSize.set(name, r);
    return r;
  };
  const kitNames = new Set(rendered.部品JS || []);
  const perPage = [];
  for (const [name, text] of Object.entries(rendered.files || {})) {
    if (!name.endsWith('.html')) continue;
    const used = new Set();
    for (const m of String(text).matchAll(KIT_SRC)) { used.add(m[1]); kitNames.add(m[1]); }
    perPage.push([name, used]);
  }
  for (const name of kitNames) {
    const buf = getKit(name);
    if (!buf) return fail(500, `部品の動き(${String(name).slice(0, 48)})のファイルが見つからないか、名前が正しくないので、書き出しません`);
    if (buf.length > KIT_MAX) return fail(500, `部品の動き(${name}.js)が 8KB を超えているので、書き出しません`);
    plan.set(`kits/${name}.js`, buf);
  }
  for (const [name, used] of perPage) {
    let sum = 0;
    for (const n of used) sum += (kitSize.get(n) || []).length;
    if (sum > KIT_PAGE_MAX) return fail(500, `${name} が読む部品の動きの合計が 24KB を超えているので、書き出しません`);
  }
  const records = new Map((site.絵 || []).map((a) => [a.id, a]));
  let imgCount = 0;
  for (const used of rendered.使う絵 || []) {
    const rec = records.get(used.id);
    const where = `絵(${used.id})`;
    if (!rec || !IMG_NAME.test(String(rec.ファイル)) || !pathOk(`img/${rec.ファイル}`)) { notes.push({ 場所: where, 理由: '絵のファイル名が正しくないので、写しませんでした', コード: '絵なし' }); continue; }
    if (rec.隠す) { notes.push({ 場所: where, 理由: '隠した絵が使われています。写していません(絵を戻してください)', コード: '隠した絵' }); continue; }
    let buf = null;
    try { buf = readImage(rec.ファイル); } catch { buf = null; }
    if (!buf) { notes.push({ 場所: where, 理由: '絵のファイルが見つからないので、写しませんでした', コード: '絵なし' }); continue; }
    const s = strip(buf); // 保存の時に外してあるが、書き出す前にもう一度(撮影情報を 1 つも出さない)
    if (!s.ok) { notes.push({ 場所: where, 理由: '絵が読めなかったので、写しませんでした', コード: '絵なし' }); continue; }
    plan.set(`img/${rec.ファイル}`, s.data);
    imgCount++;
  }

  return {
    ok: true,
    plan,
    知らせ: notes,
    ページ数: Object.keys(rendered.files || {}).filter((n) => n.endsWith('.html')).length,
    絵の数: imgCount,
  };
}
