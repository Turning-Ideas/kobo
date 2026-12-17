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
//   readFont(道) -> Uint8Array | null          字の形(public/fonts/ からの道: <字の id>/face.json・<字の id>/LICENSE・<字の id>/<名前>.woff2。検査済みの形だけ渡す)
//
// 字の形(設計書 第 4 版 書き戻し 2 の 10-3・単位 Z4): 工房に入れた字を使ったサイトだけ、fonts.css と fonts/ を足す。
//   fonts/<字の id>--<名前>.woff2   使った字・使った太さ・サイトの字が入った枚だけ(中身は変えない。大きさか指紋が face.json と違う物は写さない)
//   fonts/<字の id>--LICENSE.txt    その字のライセンスの全文(中身は変えない)。ライセンスが読めない字・指紋が字の一覧(model.mjs の FONT_LICENSE_SHA)と違う字は、字のファイルも写さない
//   fonts.css                       写せた枚だけの @font-face(字が 1 つも写せなくても、ページが読む 1 行があるので、空の印だけのファイルを置く)
//   字を使わないサイトは、何も足さない(readFont も呼ばない)。
//   fontSheetsFor(rendered, faces, kitTexts) -> 枚の並び      読む枚を先に知りたい時(ブラウザ)
//   fontSheetsFrom(rendered, readFont, kitTexts) -> 枚の並び  同じ物を、readFont から(読める face.json だけで)
//   prefetchFonts({ rendered, fetchFont, cache, kitTexts }) -> Promise<readFont>   ブラウザ用: 要る物を先に読んで、同期の readFont を返す
import { RenderError, fontChars, fontWeights, fontSheets, renderFontsCss, fontLicensePath } from '../shared/render.mjs';
import { FONT_LICENSE_SHA } from '../shared/model.mjs';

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
const dec = new TextDecoder();

// ---- SHA-256(同期。crypto に頼らず、ブラウザでも Node でも同じ。save-view.mjs もこれを使う) ----
const primes = (count) => {
  const out = [];
  for (let n = 2; out.length < count; n++) {
    let p = true;
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { p = false; break; }
    if (p) out.push(n);
  }
  return out;
};
const K = primes(64).map((n) => Math.floor((n ** (1 / 3) % 1) * 2 ** 32) >>> 0);
const H0 = primes(8).map((n) => Math.floor((n ** 0.5 % 1) * 2 ** 32) >>> 0);
export function sha256Bytes(bytes) {
  const H = H0.slice();
  const len = bytes.length;
  const total = ((len + 9 + 63) >> 6) << 6;
  const m = new Uint8Array(total);
  m.set(bytes); m[len] = 0x80;
  const dv = new DataView(m.buffer);
  dv.setUint32(total - 8, Math.floor((len * 8) / 2 ** 32), false);
  dv.setUint32(total - 4, (len * 8) >>> 0, false);
  const w = new Uint32Array(64);
  const rotr = (x, n) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < total; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15], 7) ^ rotr(w[i - 15], 18) ^ (w[i - 15] >>> 3);
      const s1 = rotr(w[i - 2], 17) ^ rotr(w[i - 2], 19) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const mj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + mj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    [a, b, c, d, e, f, g, h].forEach((v, i) => { H[i] = (H[i] + v) >>> 0; });
  }
  const out = new Uint8Array(32);
  const o = new DataView(out.buffer);
  H.forEach((v, i) => o.setUint32(i * 4, v, false));
  return out;
}
export const sha256Hex = (bytes) => Array.from(sha256Bytes(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
export const FONT_ID = /^[a-z0-9-]{1,40}$/;
export const FONT_OUT = /^fonts\/[a-z0-9-]{1,40}--(?:[a-z0-9-]{1,40}\.woff2|LICENSE\.txt)$/; // 書き出しの中の字の道
export const FONT_SRC = /^[a-z0-9-]{1,40}\/(?:face\.json|LICENSE|[a-z0-9-]{1,40}\.woff2)$/; // 工房の中の字の道(public/fonts/ から)

// 置き先の直下(または img/・kits/・fonts/ の直下)に 1 つのファイルとして収まる形か
export function shapeOk(rel) {
  if (typeof rel !== 'string' || rel.includes('\\') || rel.includes('..')) return false;
  const parts = rel.split('/');
  if (parts.length > 2 || (parts.length === 2 && parts[0] !== 'img' && parts[0] !== 'kits' && parts[0] !== 'fonts')) return false;
  if (parts.length === 2 && parts[0] === 'fonts' && !FONT_OUT.test(rel)) return false;
  return true;
}

// 読んだ中身の指紋が、控えの指紋(sha256 の 16 進 64 字)と同じか。控えが無い・形が違う時は「違う」にする(入れない向き)。同じバイトは 1 回だけ数える
const HEX64 = /^[0-9a-f]{64}$/;
const hashCache = new WeakMap();
function sameHash(buf, want) {
  if (!buf || typeof buf !== 'object' || typeof want !== 'string' || !HEX64.test(want)) return false;
  let got = hashCache.get(buf);
  if (got === undefined) { got = sha256Hex(buf); hashCache.set(buf, got); }
  return got === want;
}

// face.json(バイト)-> 読んだ物。同じバイトは 1 回だけ読む
const faceCache = new WeakMap();
function parseFace(buf, id) {
  if (!buf || typeof buf !== 'object') return null;
  if (faceCache.has(buf)) return faceCache.get(buf);
  let face = null;
  try { const j = JSON.parse(dec.decode(buf)); if (j && typeof j === 'object' && j.id === id && Array.isArray(j.ファイル)) face = j; } catch { face = null; }
  faceCache.set(buf, face);
  return face;
}
const usedOf = (rendered) => (Array.isArray(rendered && rendered.使う字) ? rendered.使う字.filter((u) => u && typeof u.id === 'string' && FONT_ID.test(u.id)) : []);

// 使う枚の並び(描いた結果・face.json・部品の JS の字から決める。書き出しとブラウザの先読みが、同じこの 1 つを使う)
export function fontSheetsFor(rendered, faces, kitTexts = []) {
  const files = (rendered && rendered.files) || {};
  return fontSheets({ used: usedOf(rendered), faces, chars: fontChars(shownTexts(files, kitTexts)), weights: fontWeights(files) });
}

// 画面に出る字だけを拾う(タグや CSS の記号まで数えると、要らない枚まで写すため)。多めに拾う向き:
//   HTML = タグの外の字と、タグの中の見える値(placeholder・value・alt・title・aria-label・label・data-…)。CSS と JS = 引用符の中の字と、ASCII の外の字。
//   数字と、無害にした時に書きかわる 5 つの記号は、いつも足す(数える部品・& < > " ' のため)。
const SHOWN_ATTR = /\s(?:placeholder|value|alt|title|aria-label|label|data-[a-z0-9-]+)="([^"]*)"/g;
const QUOTED = /"([^"\n]*)"|'([^'\n]*)'|`([^`]*)`/g;
const NOT_ASCII = /[^\x00-\x7f]+/g;
export function shownTexts(files, kitTexts = []) {
  const out = ['0123456789&<>"\''];
  const code = (text) => {
    const s = String(text ?? '');
    for (const m of s.matchAll(QUOTED)) out.push(m[1] ?? m[2] ?? m[3] ?? '');
    for (const m of s.matchAll(NOT_ASCII)) out.push(m[0]);
  };
  for (const [name, text] of Object.entries(files || {})) {
    if (name.endsWith('.html')) {
      out.push(String(text ?? '').replace(/<[^>]*>/g, (tag) => ` ${[...tag.matchAll(SHOWN_ATTR)].map((m) => m[1]).join(' ')} `));
    } else code(text);
  }
  for (const t of kitTexts) code(t);
  return out;
}

// 読める face.json だけを使って、使う枚を決める(編集の窓も使う)
export function fontSheetsFrom(rendered, readFont, kitTexts = []) {
  const faces = {};
  for (const u of usedOf(rendered)) {
    let f = null;
    try { f = parseFace(readFont(`${u.id}/face.json`), u.id); } catch { f = null; }
    if (f) faces[u.id] = f;
  }
  return fontSheetsFor(rendered, faces, kitTexts);
}

// ブラウザ用: 要る字の物(face.json・ライセンス・使う枚)を先に読んで、同期の readFont を返す。
//   fetchFont(道) -> Promise<Uint8Array | null>   cache = Map<道, Uint8Array>(呼ぶ側が持てば、次からは読まない)
export async function prefetchFonts({ rendered, fetchFont, cache = new Map(), kitTexts = [] } = {}) {
  const read = (rel) => cache.get(rel) ?? null;
  const used = usedOf(rendered);
  if (!used.length || typeof fetchFont !== 'function') return read;
  const get = async (rel) => {
    if (!FONT_SRC.test(rel) || cache.has(rel)) return;
    let buf = null;
    try { buf = await fetchFont(rel); } catch { buf = null; }
    if (buf) cache.set(rel, buf); // 読めなかった物は、たくわえない(次にもう一度読む)
  };
  await Promise.all(used.flatMap((u) => [get(`${u.id}/face.json`), get(`${u.id}/LICENSE`)]));
  const want = fontSheetsFrom(rendered, read, kitTexts).map((s) => s.元).filter((rel) => !cache.has(rel));
  for (let i = 0; i < want.length; i += 8) await Promise.all(want.slice(i, i + 8).map(get)); // 8 つずつ
  return read;
}

export function planExport({ site, render, readMotion, readKit, readImage, strip, okPath, readFont } = {}) {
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
  // 字の形: 工房に入れた字を使ったサイトだけ(使わないサイトは、ここを通らない)
  let fontCount = 0;
  const usedFonts = usedOf(rendered);
  if (usedFonts.length) {
    if (!pathOk('fonts.css')) return fail(400, 'ファイルの名前が正しくないので、書き出しません');
    const readF = (rel) => { try { return FONT_SRC.test(rel) && typeof readFont === 'function' ? (readFont(rel) || null) : null; } catch { return null; } };
    const faces = {};
    const lost = new Set();
    const changed = new Set(); // 指紋が違った字(中身が、工房に入れた時と違う)
    for (const u of usedFonts) {
      const f = parseFace(readF(`${u.id}/face.json`), u.id);
      if (f) faces[u.id] = f; else lost.add(u.id);
    }
    const kitTexts = [];
    for (const name of kitNames) { try { kitTexts.push(dec.decode(kitSize.get(name))); } catch { /* 読めない物は数えない */ } }
    const license = new Map();
    const done = [];
    for (const s of fontSheetsFor(rendered, faces, kitTexts)) {
      if (lost.has(s.id)) continue;
      if (!license.has(s.id)) {
        const lic = pathOk(fontLicensePath(s.id)) ? readF(`${s.id}/LICENSE`) : null;
        license.set(s.id, lic);
        if (!lic) { lost.add(s.id); continue; }
        if (!sameHash(lic, Object.prototype.hasOwnProperty.call(FONT_LICENSE_SHA, s.id) ? FONT_LICENSE_SHA[s.id] : null)) { license.set(s.id, null); lost.add(s.id); changed.add(s.id); continue; }
      }
      const buf = pathOk(s.道) ? readF(s.元) : null;
      if (!buf || (Number.isInteger(s.大きさ) && buf.length !== s.大きさ)) { lost.add(`${s.id} `); continue; } // その枚だけ出さない(字の一部が予備の字になる)
      if (!sameHash(buf, s.指紋)) { lost.add(`${s.id} `); changed.add(s.id); continue; } // 指紋が face.json と違う枚は入れない
      plan.set(s.道, buf);
      done.push(s);
      fontCount++;
    }
    for (const [id, lic] of license) if (lic && done.some((s) => s.id === id)) plan.set(fontLicensePath(id), lic);
    plan.set('fonts.css', enc.encode(renderFontsCss(done) || '/* (no font files) */\n'));
    for (const u of usedFonts) {
      if (changed.has(u.id)) notes.push({ 場所: `字の形(${u.名前 || u.id})`, 理由: '字の形のファイルの中身が、工房に入れた時と違うので、その分は写しませんでした(PC の字で出ます)', コード: '字なし' });
      else if (lost.has(u.id)) notes.push({ 場所: `字の形(${u.名前 || u.id})`, 理由: '字の形のファイルが読めなかったので、写しませんでした(PC の字で出ます)', コード: '字なし' });
      else if (lost.has(`${u.id} `)) notes.push({ 場所: `字の形(${u.名前 || u.id})`, 理由: '字の形のファイルの一部が読めなかったので、その分は写しませんでした(一部が PC の字で出ます)', コード: '字なし' });
    }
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
    ...(usedFonts.length ? { 字の数: fontCount } : {}),
  };
}
