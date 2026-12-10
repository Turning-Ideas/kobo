// 絵の受け取り(設計書 2-6・4-5)。サーバーの口は後の単位。ここは「Buffer と置き場のフォルダを受けて結果を返す」関数だけ。
//
//   receiveImage({ dir, buf, originalName, records })
//       dir      … そのサイトの絵の置き場のフォルダ(出力/サイト/<id>/絵/)。書くのはこの中だけ
//       buf      … 受け取ったバイト
//       records  … 今ある絵の一覧(site.json の「絵」)。新しい絵は含まれない
//     -> { ok:true, record, notice, warning|null, removed }
//      | { ok:false, status, message }       (断った時は、1 バイトも書かない)
//   setHidden(records, id, hidden) -> { ok:true, records, record } | { ok:false, message }   (ファイルは消さない)
//   visibleRecords(records) / hiddenRecords(records) / visibleBytes(records)
//   displayName(record)    … 画面に出す元の名前(escapeHtml 済み)
import fs from 'node:fs';
import { safeJoin, escapeHtml, writeFileAtomic } from './mamori.mjs';
import { checkImage, LIMITS, visibleRecords, hiddenRecords, allBytes, visibleBytes } from '../public/core/image-core.mjs';

// 確かめの中身(断りの文・上限・名前の決め方)は芯 public/core/image-core.mjs。ここは Buffer を受けて、フォルダに書くだけ。
export { LIMITS, visibleRecords, hiddenRecords, allBytes, visibleBytes };

const refuse = (status, message) => ({ ok: false, status, message });

export function receiveImage({ dir, buf, originalName = '', records = [], limits = LIMITS } = {}) {
  if (!Buffer.isBuffer(buf) || buf.length === 0) return refuse(400, '絵のファイルだけ入れられます');
  let badPath = false;
  const r = checkImage({
    bytes: buf, originalName, records, limits,
    exists: (file) => { const full = safeJoin(dir, file); if (!full) { badPath = true; return false; } return fs.existsSync(full); },
  });
  if (!r.ok) return r;
  const full = safeJoin(dir, r.record.ファイル);
  if (badPath || !full) return refuse(500, '絵を置く場所が正しくありません');
  try {
    fs.mkdirSync(dir, { recursive: true });
    writeFileAtomic(full, Buffer.from(r.data.buffer, r.data.byteOffset, r.data.byteLength));
  } catch {
    return refuse(500, '絵を保存できませんでした。ほかのアプリで開いていたら閉じて、もう一度');
  }
  return { ok: true, record: r.record, removed: r.removed, notice: r.notice, warning: r.warning };
}

export function displayName(record) {
  return escapeHtml(record?.元の名前 ?? '');
}

// 隠す・戻す。ファイルは消さない(控えのどれから開いても絵がそろうように)
export function setHidden(records, id, hidden) {
  const i = records.findIndex((x) => x.id === id);
  if (i < 0) return { ok: false, message: 'その絵が見つかりません' };
  const record = { ...records[i], 隠す: !!hidden };
  const next = records.slice();
  next[i] = record;
  return { ok: true, records: next, record };
}
