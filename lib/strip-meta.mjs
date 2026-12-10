// 絵のバイトを読んで、撮影情報(位置・日時・機械の名前など)のかたまりを外す。外の部品は使わない。
// 中身(芯)は public/core/strip-meta.mjs(ブラウザでも Node でも動く)。ここは、PC 版が今までどおり
// Buffer で受けて Buffer で返すための包み(ネット版の設計書 N1。直す前と 1 バイトも違わない)。
//
//   detectType(buf)  -> 'jpeg' | 'png' | 'webp' | 'gif' | 'svg' | null
//   stripMeta(buf)   -> { ok:true, kind, type, ext, data(Buffer), width, height, removed, orientation, orientationWarning }
//                     | { ok:false, message }
// 外す物・残す物の決まりは芯の頭に書いてある。入力が悪くても投げない。

import { detectType as coreDetect, stripMeta as coreStrip, PNG_KEEP, WEBP_KEEP } from '../public/core/strip-meta.mjs';

export { PNG_KEEP, WEBP_KEEP };

export function detectType(buf) {
  if (!Buffer.isBuffer(buf)) return null; // 今までどおり、Buffer でない物は見分けない
  return coreDetect(buf);
}

export function stripMeta(buf) {
  if (!Buffer.isBuffer(buf)) return { ok: false, message: '絵のファイルだけ入れられます' };
  const r = coreStrip(buf);
  if (r.ok && r.data) return { ...r, data: Buffer.from(r.data.buffer, r.data.byteOffset, r.data.byteLength) };
  return r;
}
