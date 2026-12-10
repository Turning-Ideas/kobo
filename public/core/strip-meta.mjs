// 絵のバイトを読んで、撮影情報(位置・日時・機械の名前など)のかたまりを外す「芯」。
// ネット版の設計書 N1。ブラウザでも Node でも同じに動くよう、Uint8Array と DataView だけで書く(Node 専用の部品は使わない)。
// 入れる物は Uint8Array。戻りは { ok:true, ... data(Uint8Array) } か { ok:false, message }。入力が悪くても投げない。
//
//   detectType(bytes)  -> 'jpeg' | 'png' | 'webp' | 'gif' | 'svg' | null   (頭のバイトだけで見る)
//   stripMeta(bytes)   -> { ok:true, kind, type, ext, data, width, height, removed, orientation, orientationWarning }
//                      | { ok:false, message }
//
// 「残す物の一覧だけ残す」形(安全点検 S3・P4。知らないかたまり=来歴などの独自の情報は、外す):
//   JPEG: 残す=SOF・DHT・DAC・SOS・DQT・DNL・DRI・DHP・EXP・APP0 は JFIF の字と 0 で始まる物だけ・APP2 は ICC だけ・APP14 は Adobe だけ。
//         外す=APP1(Exif・XMP)・APP13・コメント・JFXX などの APP0・ほかの APP・知らないかたまり・EOI のあとの余り。
//         向きが 1 以外なら、向きの 1 項目だけの小さな APP1 を作り直す。
//   PNG : 残す=IHDR・PLTE・IDAT・IEND・tRNS・gAMA・cHRM・sRGB・iCCP・pHYs・sBIT・bKGD・acTL・fcTL・fdAT。ほかは全部外す。IEND のあとの余りも外す。
//   WebP: 残す=VP8X・VP8・VP8L・ALPH・ANIM・ANMF・ICCP。ほかは全部外す(VP8X の旗と RIFF の長さを直す)。
//   GIF : 残す=アニメの印(NETSCAPE2.0・ANIMEXTS1.0)と GCE(0xF9)。コメント・ほかのアプリのかたまりは外す。トレーラのあとの余りも外す。

const BAD = (message) => ({ ok: false, message });
const MSG_BROKEN = 'この絵は読めませんでした。こわれているか、途中で切れています';

// ---- 小さな道具(範囲の外を読むと RangeError を投げる。stripMeta が受けて「読めません」にする) ----
const view = (b) => new DataView(b.buffer, b.byteOffset, b.byteLength);
const u16be = (b, o) => view(b).getUint16(o, false);
const u16le = (b, o) => view(b).getUint16(o, true);
const u32be = (b, o) => view(b).getUint32(o, false);
const u32le = (b, o) => view(b).getUint32(o, true);
function latin1(b, s, e) {
  let r = '';
  const end = Math.min(e, b.length);
  for (let i = s; i < end; i++) r += String.fromCharCode(b[i]);
  return r;
}
function concat(parts) {
  let n = 0;
  for (const p of parts) n += p.length;
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
const PNG_SIG = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];

export function detectType(buf) {
  if (!(buf instanceof Uint8Array) || buf.length < 4) return null;
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'jpeg';
  if (buf.length >= 8 && PNG_SIG.every((v, i) => buf[i] === v)) return 'png';
  if (buf.length >= 12 && latin1(buf, 0, 4) === 'RIFF' && latin1(buf, 8, 12) === 'WEBP') return 'webp';
  if (buf.length >= 6 && /^GIF8[79]a$/.test(latin1(buf, 0, 6))) return 'gif';
  // 字の物(SVG)だけ見分ける。それ以外の字の物は null(「絵のファイルだけ」と断る)
  const head = new TextDecoder('utf-8').decode(buf.subarray(0, Math.min(buf.length, 4096))).toLowerCase();
  if (/<svg[\s>\/]/.test(head)) return 'svg';
  return null;
}

const TYPES = { jpeg: ['image/jpeg', 'jpg'], png: ['image/png', 'png'], webp: ['image/webp', 'webp'], gif: ['image/gif', 'gif'] };

export function stripMeta(buf) {
  try {
    const kind = detectType(buf);
    if (!kind || kind === 'svg') return BAD('絵のファイルだけ入れられます');
    const r = { jpeg: stripJpeg, png: stripPng, webp: stripWebp, gif: stripGif }[kind](buf);
    if (!r.data) return r;
    return { ok: true, kind, type: TYPES[kind][0], ext: TYPES[kind][1], orientationWarning: false, ...r };
  } catch {
    return BAD(MSG_BROKEN);
  }
}

// ---------------------------------------------------------------------------
// 向き(Exif の 0x0112)だけを取り出す。tiff = 「II/MM」から始まる中身
// ---------------------------------------------------------------------------
function exifOrientation(tiff) {
  if (tiff.length < 8) return null;
  const le = tiff[0] === 0x49 && tiff[1] === 0x49;
  if (!le && !(tiff[0] === 0x4D && tiff[1] === 0x4D)) return null;
  const u16 = (o) => (le ? u16le(tiff, o) : u16be(tiff, o));
  const u32 = (o) => (le ? u32le(tiff, o) : u32be(tiff, o));
  if (u16(2) !== 42) return null;
  const ifd = u32(4);
  if (ifd + 2 > tiff.length) return null;
  const count = u16(ifd);
  for (let i = 0; i < count; i++) {
    const e = ifd + 2 + i * 12;
    if (e + 12 > tiff.length) return null;
    if (u16(e) === 0x0112 && u16(e + 2) === 3 && u32(e + 4) === 1) {
      const v = u16(e + 8);
      return v >= 1 && v <= 8 ? v : null;
    }
  }
  return null;
}

// 向きの 1 項目だけの Exif(APP1)。位置・日時・機械の名前は入れない
function orientationApp1(v) {
  const body = Uint8Array.from([
    0x45, 0x78, 0x69, 0x66, 0, 0,             // "Exif\0\0"
    0x49, 0x49, 0x2A, 0x00, 8, 0, 0, 0,       // II・42・最初の IFD は 8 番目
    1, 0,                                     // 項目 1 つ
    0x12, 0x01, 3, 0, 1, 0, 0, 0, v, 0, 0, 0, // 向き・SHORT・1 つ・値
    0, 0, 0, 0,                               // 次の IFD なし
  ]);
  const head = Uint8Array.from([0xFF, 0xE1, 0, 0]);
  view(head).setUint16(2, body.length + 2, false);
  return concat([head, body]);
}

// ---------------------------------------------------------------------------
// JPEG
// ---------------------------------------------------------------------------
// 絵の組み立てに要るかたまり: SOF0〜SOF15(C8 は予約なので除く)・DHT(C4)・DAC(CC)・SOS(DA)・DQT(DB)・DNL(DC)・DRI(DD)・DHP(DE)・EXP(DF)
const JPEG_KEEP = new Set([0xC0, 0xC1, 0xC2, 0xC3, 0xC4, 0xC5, 0xC6, 0xC7, 0xC9, 0xCA, 0xCB, 0xCC, 0xCD, 0xCE, 0xCF, 0xDA, 0xDB, 0xDC, 0xDD, 0xDE, 0xDF]);
function stripJpeg(buf) {
  const n = buf.length;
  const out = [buf.subarray(0, 2)];
  let p = 2, removed = 0, width = 0, height = 0, sawSos = false, sawEoi = false;
  let orientation = 1, orientationDone = false, inserted = false;

  let insertAt = -1; // 向きの APP1 を入れる場所(最初の APP0 のあと)。向きは後ろで分かることもあるので、最後に入れる
  const flushOrientation = () => { if (!inserted) { insertAt = out.length; inserted = true; } };

  while (p < n) {
    if (buf[p] !== 0xFF) return BAD(MSG_BROKEN);
    while (p < n && buf[p] === 0xFF) p++;
    if (p >= n) return BAD(MSG_BROKEN);
    const marker = buf[p++];
    const start = p - 2;
    if (marker === 0xD9) { out.push(Uint8Array.from([0xFF, 0xD9])); sawEoi = true; break; }
    if (marker === 0x00 || marker === 0xD8) return BAD(MSG_BROKEN);
    if (marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { out.push(buf.subarray(start, p)); continue; }
    if (p + 2 > n) return BAD(MSG_BROKEN);
    const len = u16be(buf, p);
    if (len < 2 || p + len > n) return BAD(MSG_BROKEN);
    const seg = buf.subarray(start, p + len);
    const data = buf.subarray(p + 2, p + len);
    p += len;

    if (marker !== 0xE0) {
      // 向きは、最初の APP0(JFIF)のあとに入れる
      if (marker === 0xE1 && !orientationDone && data.length >= 6 && latin1(data, 0, 6) === 'Exif\0\0') {
        const o = exifOrientation(data.subarray(6));
        if (o) orientation = o;
        orientationDone = true;
      }
      flushOrientation();
    }

    // 「残す物の一覧だけ残す」: 絵が絵として見えるための物と、決まった 3 つの APP だけ。ほかは全部外す
    let keep = false;
    if (marker === 0xE0) keep = latin1(data, 0, 5) === 'JFIF\0';                 // APP0 は JFIF だけ(JFXX の小さい絵などは外す)
    else if (marker === 0xE2) keep = latin1(data, 0, 12) === 'ICC_PROFILE\0';   // APP2 は ICC だけ
    else if (marker === 0xEE) keep = latin1(data, 0, 5) === 'Adobe';             // APP14 は Adobe の色の印だけ
    else if (JPEG_KEEP.has(marker)) keep = true;                                  // SOF・DHT・DQT・DRI・SOS ほか(上の一覧)
    if (keep) out.push(seg); else removed++;

    if (marker >= 0xC0 && marker <= 0xCF && marker !== 0xC4 && marker !== 0xC8 && marker !== 0xCC && !width) {
      if (data.length < 6) return BAD(MSG_BROKEN);
      height = u16be(data, 1);
      width = u16be(data, 3);
    }
    if (marker === 0xDA) {
      sawSos = true;
      const s = p;
      while (p < n) {
        if (buf[p] === 0xFF) {
          if (p + 1 >= n) return BAD(MSG_BROKEN);
          const x = buf[p + 1];
          if (x === 0x00 || (x >= 0xD0 && x <= 0xD7)) p += 2;
          else if (x === 0xFF) p++;
          else break;
        } else p++;
      }
      if (p >= n) return BAD(MSG_BROKEN);
      out.push(buf.subarray(s, p));
    }
  }
  if (!sawEoi || !sawSos || !width || !height) return BAD(MSG_BROKEN);
  if (orientation !== 1) out.splice(insertAt < 0 ? 1 : insertAt, 0, orientationApp1(orientation));
  return { data: concat(out), width, height, removed, orientation };
}

// ---------------------------------------------------------------------------
// PNG
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; }
  return t;
})();
function crc32(b) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < b.length; i++) c = CRC_TABLE[(c ^ b[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

export const PNG_KEEP = new Set(['IHDR', 'PLTE', 'IDAT', 'IEND', 'tRNS', 'gAMA', 'cHRM', 'sRGB', 'iCCP', 'pHYs', 'sBIT', 'bKGD', 'acTL', 'fcTL', 'fdAT']);

function stripPng(buf) {
  const n = buf.length;
  const out = [buf.subarray(0, 8)];
  let p = 8, removed = 0, width = 0, height = 0, sawIdat = false, sawIend = false, first = true;
  while (p < n) {
    if (p + 12 > n) return BAD(MSG_BROKEN);
    const len = u32be(buf, p);
    if (len > n - p - 12) return BAD(MSG_BROKEN);
    const type = latin1(buf, p + 4, p + 8);
    if (!/^[A-Za-z]{4}$/.test(type)) return BAD(MSG_BROKEN);
    const crcOk = crc32(buf.subarray(p + 4, p + 8 + len)) === u32be(buf, p + 8 + len);
    if (!crcOk) return BAD(MSG_BROKEN);
    if (first) {
      if (type !== 'IHDR' || len !== 13) return BAD(MSG_BROKEN);
      width = u32be(buf, p + 8);
      height = u32be(buf, p + 12);
      first = false;
    }
    if (!PNG_KEEP.has(type)) removed++;
    else out.push(buf.subarray(p, p + 12 + len));
    if (type === 'IDAT') sawIdat = true;
    p += 12 + len;
    if (type === 'IEND') { sawIend = true; break; }
  }
  if (!sawIend || !sawIdat || !width || !height) return BAD(MSG_BROKEN);
  return { data: concat(out), width, height, removed, orientation: 1 };
}

// ---------------------------------------------------------------------------
// WebP
// ---------------------------------------------------------------------------
export const WEBP_KEEP = new Set(['VP8X', 'VP8 ', 'VP8L', 'ALPH', 'ANIM', 'ANMF', 'ICCP']);
function stripWebp(buf) {
  if (buf.length < 20) return BAD(MSG_BROKEN);
  const riffSize = u32le(buf, 4);
  const end = riffSize + 8;
  if (riffSize < 12 || end > buf.length) return BAD(MSG_BROKEN); // 途中で切れている・長さがうそ
  const chunks = [];
  let p = 12, removed = 0, width = 0, height = 0, hasImage = false, vp8x = null;
  let orientation = 1;
  while (p < end) {
    if (p + 8 > end) return BAD(MSG_BROKEN);
    const id = latin1(buf, p, p + 4);
    const size = u32le(buf, p + 4);
    if (p + 8 + size > end) return BAD(MSG_BROKEN);
    const data = buf.subarray(p + 8, p + 8 + size);
    if (chunks.length === 0 && !['VP8X', 'VP8 ', 'VP8L'].includes(id)) return BAD(MSG_BROKEN);
    if (!WEBP_KEEP.has(id)) {
      removed++;
      if (id === 'EXIF') {
        const t = data.length >= 6 && latin1(data, 0, 6) === 'Exif\0\0' ? data.subarray(6) : data;
        const o = exifOrientation(t);
        if (o) orientation = o;
      }
    } else {
      if (id === 'VP8X') {
        if (size < 10 || chunks.length) return BAD(MSG_BROKEN);
        width = 1 + (data[4] | (data[5] << 8) | (data[6] << 16));
        height = 1 + (data[7] | (data[8] << 8) | (data[9] << 16));
        vp8x = { data: new Uint8Array(data) }; // 旗を書きかえるので、写しを取る
        chunks.push({ id, data: vp8x.data });
      } else {
        if (id === 'VP8 ') {
          if (size < 10 || data[3] !== 0x9D || data[4] !== 0x01 || data[5] !== 0x2A) return BAD(MSG_BROKEN);
          if (!vp8x) { width = u16le(data, 6) & 0x3FFF; height = u16le(data, 8) & 0x3FFF; }
          hasImage = true;
        } else if (id === 'VP8L') {
          if (size < 5 || data[0] !== 0x2F) return BAD(MSG_BROKEN);
          if (!vp8x) { const v = u32le(data, 1); width = (v & 0x3FFF) + 1; height = ((v >>> 14) & 0x3FFF) + 1; }
          hasImage = true;
        } else if (id === 'ANMF') hasImage = true;
        chunks.push({ id, data });
      }
    }
    p += 8 + size + (size & 1);
  }
  if (!hasImage || !width || !height) return BAD(MSG_BROKEN);
  if (vp8x) { // 旗を、残したかたまりに合わせる: EXIF・XMP は下ろす。ICC・アニメは、残した物があるかで決める(アルファは絵の中身で決まるのでそのまま)
    const has = (nm) => chunks.some((c) => c.id === nm);
    vp8x.data[0] &= ~(0x08 | 0x04 | 0x20 | 0x02);
    if (has('ICCP')) vp8x.data[0] |= 0x20;
    if (has('ANIM')) vp8x.data[0] |= 0x02;
  }
  const parts = [Uint8Array.from([0x57, 0x45, 0x42, 0x50])]; // "WEBP"
  for (const c of chunks) {
    const h = new Uint8Array(8);
    for (let i = 0; i < 4; i++) h[i] = c.id.charCodeAt(i);
    view(h).setUint32(4, c.data.length, true);
    parts.push(h, c.data);
    if (c.data.length & 1) parts.push(new Uint8Array(1));
  }
  const body = concat(parts);
  const head = new Uint8Array(8);
  head.set([0x52, 0x49, 0x46, 0x46], 0); // "RIFF"
  view(head).setUint32(4, body.length, true);
  return { data: concat([head, body]), width, height, removed, orientation, orientationWarning: orientation !== 1 };
}

// ---------------------------------------------------------------------------
// GIF
// ---------------------------------------------------------------------------
const GIF_APPS = new Set(['NETSCAPE2.0', 'ANIMEXTS1.0']);
function stripGif(buf) {
  const n = buf.length;
  if (n < 13) return BAD(MSG_BROKEN);
  const width = u16le(buf, 6), height = u16le(buf, 8);
  const flags = buf[10];
  let p = 13;
  if (flags & 0x80) p += 3 * (1 << ((flags & 7) + 1));
  if (p > n) return BAD(MSG_BROKEN);
  const out = [buf.subarray(0, p)];
  let removed = 0, sawTrailer = false, frames = 0;

  const skipSub = (q) => { // 小さなかたまりの列の終わり(0)の次の位置
    for (;;) {
      if (q >= n) return -1;
      const l = buf[q];
      if (l === 0) return q + 1;
      q += 1 + l;
    }
  };

  while (p < n) {
    const b = buf[p];
    if (b === 0x3B) { out.push(Uint8Array.from([0x3B])); sawTrailer = true; break; }
    if (b === 0x21) {
      if (p + 2 > n) return BAD(MSG_BROKEN);
      const label = buf[p + 1];
      const e = skipSub(p + 2);
      if (e < 0) return BAD(MSG_BROKEN);
      // 残すのは、GCE(0xF9)とアニメの印だけ。コメント・XMP・ほかのアプリのかたまりは全部外す
      let keep = label === 0xF9;
      if (label === 0xFF && buf[p + 2] === 11 && GIF_APPS.has(latin1(buf, p + 3, p + 14))) keep = true;
      if (keep) out.push(buf.subarray(p, e)); else removed++;
      p = e;
    } else if (b === 0x2C) {
      if (p + 10 > n) return BAD(MSG_BROKEN);
      const lf = buf[p + 9];
      let q = p + 10;
      if (lf & 0x80) q += 3 * (1 << ((lf & 7) + 1));
      q += 1; // 圧縮の最初の大きさ
      if (q > n) return BAD(MSG_BROKEN);
      const e = skipSub(q);
      if (e < 0) return BAD(MSG_BROKEN);
      out.push(buf.subarray(p, e));
      frames++;
      p = e;
    } else return BAD(MSG_BROKEN);
  }
  if (!sawTrailer || !frames || !width || !height) return BAD(MSG_BROKEN);
  return { data: concat(out), width, height, removed, orientation: 1 };
}
