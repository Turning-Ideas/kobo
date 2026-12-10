// 無圧縮の ZIP を作る・読む「芯」。ネット版の設計書 N5。外の部品なし。
// ブラウザでも Node でも同じに動くよう、Uint8Array と DataView だけで書く(Node 専用の部品は使わない)。
//
//   makeZip([{ 名前, データ }]) -> { ok:true, data(Uint8Array) } | { ok:false, message }
//       名前は UTF-8(旗 0x0800)。時刻は固定(1980-01-01)で、同じ入れ物なら同じバイトになる。ZIP64 は使わない。
//   readZip(bytes)              -> { ok:true, files:[{ 名前, データ }] } | { ok:false, message }
//       無圧縮だけ読む。CRC32・大きさ・位置を全部確かめる。入力が悪くても投げない。
//
// 読む関数が断る物: 終わりの印が無い・ばらばらの ZIP・ZIP64・圧縮つき・暗号つき・後ろに大きさを書く形・
//   名前に `..`・`/` 始まり・`\`・`C:` 始まり・制御文字・空・同じ名前が 2 つ・UTF-8 でない名前・
//   中の入口と目次の食い違い・範囲の外・重なり・CRC か大きさの違い。

const BAD = (message) => ({ ok: false, message });
const MSG_BROKEN = 'この ZIP は読めませんでした。こわれているか、対応していない形です';

const SIG_LOCAL = 0x04034b50;
const SIG_CENTRAL = 0x02014b50;
const SIG_END = 0x06054b50;
const FLAG_UTF8 = 0x0800;
const DOS_DATE = 0x0021; // 1980-01-01
const DOS_TIME = 0;

// ---- CRC32 ----
const TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// ---- 名前の決まり(作る時も読む時も同じ) ----
export function nameProblem(name) {
  if (typeof name !== 'string' || name === '') return '名前が空です';
  if (name.startsWith('/')) return '名前が / で始まっています';
  if (name.includes('\\')) return '名前に \\ が入っています';
  if (/^[A-Za-z]:/.test(name)) return '名前がドライブの字で始まっています';
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(name)) return '名前に制御文字が入っています';
  if (name.split('/').some((s) => s === '..')) return '名前に .. が入っています';
  return null;
}

// ---- 作る ----
export function makeZip(entries) {
  if (!Array.isArray(entries)) return BAD('入れる物の並びが渡されていません');
  const enc = new TextEncoder();
  const seen = new Set();
  const items = [];
  let total = 22;
  for (const e of entries) {
    if (!e || !(e.データ instanceof Uint8Array)) return BAD('データが Uint8Array ではありません');
    const p = nameProblem(e.名前);
    if (p) return BAD(p);
    if (seen.has(e.名前)) return BAD(`同じ名前が 2 つあります: ${e.名前}`);
    seen.add(e.名前);
    const nb = enc.encode(e.名前);
    if (nb.length > 0xffff) return BAD('名前が長すぎます');
    if (e.データ.length >= 0xffffffff) return BAD('1 つが大きすぎます(4GB 未満まで)');
    items.push({ nb, data: e.データ, crc: crc32(e.データ) });
    total += 30 + nb.length + e.データ.length + 46 + nb.length;
  }
  if (items.length > 0xfffe || total >= 0xffffffff) return BAD('ZIP が大きすぎます(4GB 未満・65534 個まで)');
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  let o = 0;
  const offsets = [];
  for (const it of items) {
    offsets.push(o);
    dv.setUint32(o, SIG_LOCAL, true);
    dv.setUint16(o + 4, 20, true);
    dv.setUint16(o + 6, FLAG_UTF8, true);
    dv.setUint16(o + 8, 0, true);
    dv.setUint16(o + 10, DOS_TIME, true);
    dv.setUint16(o + 12, DOS_DATE, true);
    dv.setUint32(o + 14, it.crc, true);
    dv.setUint32(o + 18, it.data.length, true);
    dv.setUint32(o + 22, it.data.length, true);
    dv.setUint16(o + 26, it.nb.length, true);
    dv.setUint16(o + 28, 0, true);
    out.set(it.nb, o + 30);
    out.set(it.data, o + 30 + it.nb.length);
    o += 30 + it.nb.length + it.data.length;
  }
  const cdStart = o;
  items.forEach((it, i) => {
    dv.setUint32(o, SIG_CENTRAL, true);
    dv.setUint16(o + 4, 20, true);
    dv.setUint16(o + 6, 20, true);
    dv.setUint16(o + 8, FLAG_UTF8, true);
    dv.setUint16(o + 10, 0, true);
    dv.setUint16(o + 12, DOS_TIME, true);
    dv.setUint16(o + 14, DOS_DATE, true);
    dv.setUint32(o + 16, it.crc, true);
    dv.setUint32(o + 20, it.data.length, true);
    dv.setUint32(o + 24, it.data.length, true);
    dv.setUint16(o + 28, it.nb.length, true);
    // 30 額外 0・32 注釈 0・34 ディスク 0・36 内部属性 0・38 外部属性 0(0 のまま)
    dv.setUint32(o + 42, offsets[i], true);
    out.set(it.nb, o + 46);
    o += 46 + it.nb.length;
  });
  dv.setUint32(o, SIG_END, true);
  dv.setUint16(o + 8, items.length, true);
  dv.setUint16(o + 10, items.length, true);
  dv.setUint32(o + 12, o - cdStart, true);
  dv.setUint32(o + 16, cdStart, true);
  return { ok: true, data: out };
}

// ---- 読む ----
export function readZip(bytes) {
  if (!(bytes instanceof Uint8Array)) return BAD(MSG_BROKEN);
  try {
    return readInner(bytes);
  } catch {
    return BAD(MSG_BROKEN);
  }
}

function readInner(b) {
  const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const n = b.length;
  if (n < 22) return BAD(MSG_BROKEN);
  // 終わりの印を後ろから探す(注釈は最大 65535 字)
  let eocd = -1;
  for (let i = n - 22; i >= Math.max(0, n - 22 - 0xffff); i--) {
    if (dv.getUint32(i, true) === SIG_END && i + 22 + dv.getUint16(i + 20, true) === n) { eocd = i; break; }
  }
  if (eocd < 0) return BAD('ZIP の終わりの印が見つかりません');
  const disk = dv.getUint16(eocd + 4, true);
  const cdDisk = dv.getUint16(eocd + 6, true);
  const countHere = dv.getUint16(eocd + 8, true);
  const count = dv.getUint16(eocd + 10, true);
  const cdSize = dv.getUint32(eocd + 12, true);
  const cdOff = dv.getUint32(eocd + 16, true);
  if (disk !== 0 || cdDisk !== 0 || countHere !== count) return BAD('ばらばらに分けた ZIP には対応していません');
  if (count === 0xffff || cdSize === 0xffffffff || cdOff === 0xffffffff) return BAD('ZIP64 には対応していません');
  if (cdOff + cdSize !== eocd) return BAD(MSG_BROKEN);

  const dec = new TextDecoder('utf-8', { fatal: true });
  const files = [];
  const ranges = [[cdOff, eocd]]; // 目次の部分
  const seen = new Set();
  let p = cdOff;
  for (let i = 0; i < count; i++) {
    if (p + 46 > eocd || dv.getUint32(p, true) !== SIG_CENTRAL) return BAD(MSG_BROKEN);
    const flags = dv.getUint16(p + 8, true);
    const method = dv.getUint16(p + 10, true);
    const crc = dv.getUint32(p + 16, true);
    const csize = dv.getUint32(p + 20, true);
    const usize = dv.getUint32(p + 24, true);
    const nlen = dv.getUint16(p + 28, true);
    const elen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const lho = dv.getUint32(p + 42, true);
    if (p + 46 + nlen + elen + clen > eocd) return BAD(MSG_BROKEN);
    if (flags & 0x0001 || flags & 0x0040) return BAD('暗号のかかった ZIP には対応していません');
    if (flags & 0x0008) return BAD('大きさを後ろに書く形の ZIP には対応していません');
    if (method !== 0) return BAD('圧縮された ZIP には対応していません(無圧縮だけ読めます)');
    if (csize !== usize) return BAD(MSG_BROKEN);
    if (csize === 0xffffffff || lho === 0xffffffff) return BAD('ZIP64 には対応していません');
    const nameBytes = b.subarray(p + 46, p + 46 + nlen);
    let name;
    try { name = dec.decode(nameBytes); } catch { return BAD('名前が UTF-8 ではありません'); }
    if (!(flags & FLAG_UTF8) && /[^\u0000-\u007f]/.test(name)) return BAD('名前の字の形の印がありません');
    const problem = nameProblem(name);
    if (problem) return BAD(`この ZIP は受けられません: ${problem}`);
    if (seen.has(name)) return BAD('この ZIP は受けられません: 同じ名前が 2 つあります');
    seen.add(name);
    // 中の入口
    if (lho + 30 > cdOff || dv.getUint32(lho, true) !== SIG_LOCAL) return BAD(MSG_BROKEN);
    const lflags = dv.getUint16(lho + 6, true);
    const lmethod = dv.getUint16(lho + 8, true);
    const lcrc = dv.getUint32(lho + 14, true);
    const lcs = dv.getUint32(lho + 18, true);
    const lus = dv.getUint32(lho + 22, true);
    const lnlen = dv.getUint16(lho + 26, true);
    const lelen = dv.getUint16(lho + 28, true);
    if (lflags & 0x0008 || lmethod !== 0 || lcrc !== crc || lcs !== csize || lus !== usize) return BAD(MSG_BROKEN);
    if (lnlen !== nlen || lho + 30 + lnlen > cdOff) return BAD(MSG_BROKEN);
    for (let k = 0; k < nlen; k++) if (b[lho + 30 + k] !== nameBytes[k]) return BAD('中の入口と目次の名前が違います');
    const ds = lho + 30 + lnlen + lelen;
    const de = ds + csize;
    if (de > cdOff) return BAD(MSG_BROKEN);
    ranges.push([lho, de]);
    const data = b.slice(ds, de);
    if (crc32(data) !== crc) return BAD('中身が壊れています(CRC が合いません)');
    files.push({ 名前: name, データ: data });
    p += 46 + nlen + elen + clen;
  }
  if (p !== eocd) return BAD(MSG_BROKEN);
  ranges.sort((x, y) => x[0] - y[0]);
  for (let i = 1; i < ranges.length; i++) if (ranges[i][0] < ranges[i - 1][1]) return BAD('ZIP の中で場所が重なっています');
  return { ok: true, files };
}
