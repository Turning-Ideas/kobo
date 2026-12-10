// 芯: 絵の確かめ(ネット版の設計書 N2)。ブラウザでも Node でも同じに動く。Node だけの部品には頼らない。
// PC 版の「絵の受け取り」の確かめ(空・10MB・頭のバイト・SVG を断る・撮影情報を外す・縦横 8000・合計・名前 a1, a2…・元の名前の掃除)を、
// ファイルに書かずに行う。書くのは呼ぶ側(PC 版は lib/assets.mjs。ネット版はメモリ)。断りの文は、直す前と 1 字も変えない。
//
//   checkImage({ bytes, originalName, records, limits, exists })
//       bytes         … 絵のバイト(Uint8Array。Node の入れ物もそのまま使える)
//       originalName  … 元の名前(道には使わない。掃除して名簿に入れる)
//       records       … 今ある絵の一覧(新しい絵は含まれない)
//       limits        … 上限の差しかえ({ oneBytes, totalBytes, allBytes, maxSide } のうち変えたい物だけ)。省くと LIMITS
//       exists(file)  … その名前がもう使われているか(true なら次の番号へ)
//     -> { ok:true, record, data(Uint8Array), notice, warning|null, removed }
//      | { ok:false, status, message }
// 外す物・残す物は ./strip-meta.mjs の頭に書いてある。入力が悪くても投げない。
import { detectType, stripMeta } from './strip-meta.mjs';

export const LIMITS = Object.freeze({
  oneBytes: 10 * 1024 * 1024,      // 1 つ 10MB
  totalBytes: 200 * 1024 * 1024,   // 1 サイト 200MB(隠した絵は数えない)
  allBytes: 1024 * 1024 * 1024,    // 隠した絵も含めた合計 1GB【案】(隠してもファイルは消さないので、置ける量に上限を付ける。区切り 3 の安全点検 6)
  maxSide: 8000,                   // 縦横 8000 点
});

const refuse = (status, message) => ({ ok: false, status, message });

export function visibleRecords(records) { return records.filter((x) => !x.隠す); }
export function hiddenRecords(records) { return records.filter((x) => x.隠す); }
export function allBytes(records) { return records.reduce((s, x) => s + (x.バイト || 0), 0); } // 隠した絵も数える
export function visibleBytes(records) { return visibleRecords(records).reduce((s, x) => s + (x.バイト || 0), 0); }

export function checkImage({ bytes, originalName = '', records = [], limits = LIMITS, exists = () => false } = {}) {
  if (!(bytes instanceof Uint8Array) || bytes.length === 0) return refuse(400, '絵のファイルだけ入れられます');
  const one = limits?.oneBytes ?? LIMITS.oneBytes;
  const total = limits?.totalBytes ?? LIMITS.totalBytes;
  const all = limits?.allBytes ?? LIMITS.allBytes;
  const side = limits?.maxSide ?? LIMITS.maxSide;
  if (bytes.length > one) return refuse(413, '絵が大きすぎます(10MB まで)');
  const kind = detectType(bytes); // 名前ではなく頭のバイトで見る
  if (kind === 'svg') return refuse(415, 'SVG は今は使えません。PNG にして入れてください');
  if (!kind) return refuse(415, '絵のファイルだけ入れられます');

  const r = stripMeta(bytes); // 保存する前に撮影情報を外す。元のバイトは、どこにも渡さない
  if (!r.ok) return refuse(400, r.message);
  if (r.width > side || r.height > side) return refuse(413, '絵の縦横が大きすぎます(8000 点まで)');
  if (r.data.length > one) return refuse(413, '絵が大きすぎます(10MB まで)');
  if (visibleBytes(records) + r.data.length > total) return refuse(413, '絵の置き場がいっぱいです(合計 200MB まで)');
  if (allBytes(records) + r.data.length > all) return refuse(413, '絵の置き場がいっぱいです(隠した絵も入れて、合計 1GB まで)。いらない絵は、フォルダの中から自分で片づけてください');

  // 名前は道具が決める(a1・a2 …。隠した絵の番号も数える)
  let n = 0;
  for (const x of records) { const m = /^a(\d+)$/.exec(String(x?.id)); if (m) n = Math.max(n, Number(m[1])); }
  let id, file;
  do {
    id = `a${++n}`;
    file = `${id}.${r.ext}`;
  } while (exists(file));

  const record = {
    id, ファイル: file, 種類: r.type, 横: r.width, 縦: r.height, バイト: r.data.length,
    元の名前: cleanName(originalName), 隠す: false, 向き: r.orientation,
  };
  return {
    ok: true,
    record,
    data: r.data,
    removed: r.removed,
    notice: r.removed > 0 ? `撮影情報を外しました(${r.removed} か所)` : null,
    warning: r.orientationWarning ? '向きが変わって見えるかもしれません' : null,
  };
}

// 元の名前: 道には使わない。フォルダの部分と制御文字を落として、100 字まで。画面へは escapeHtml してから出す
// 制御文字・行の区切り・向きを変える字(右から左へなど)
function isControl(c) {
  return c <= 0x1F || c === 0x7F || (c >= 0x80 && c <= 0x9F) || c === 0x2028 || c === 0x2029 || (c >= 0x202A && c <= 0x202E) || (c >= 0x2066 && c <= 0x2069);
}

export function cleanName(name) {
  const base = String(name ?? '').split(/[\\/]/).pop();
  return [...base].filter((c) => !isControl(c.codePointAt(0))).join('').slice(0, 100);
}
