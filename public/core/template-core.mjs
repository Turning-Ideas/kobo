// 芯: テンプレートを開く(ネット版の設計書 N4)。ブラウザでも Node でも同じに動く。Node だけの部品は使わない。
// ファイルは読まず、書かない。読む所は関数で受ける(PC 版はフォルダ、ネット版は fetch の結果)。書くのは呼ぶ側。
//
//   planTemplate({ name, siteText, readImage, newId, now, 新しい名前, idTaken })
//       name        … テンプレートの名前(TEMPLATE_NAMES の 8 つだけ(テンプレート 5・ワイヤーフレーム 3))
//       siteText    … テンプレートの site.json の文字(読めなければ null)
//       readImage(file) -> Uint8Array | null   … 絵のファイル(名簿の「ファイル」の名前で呼ぶ。道に使えない形は呼ばない)
//       newId()     … 新しいサイトの id
//       now()       … 日時の文字
//       新しい名前   … 省くとテンプレートの名前
//       idTaken(id) … その id がもう使われているか(省くと、使われていない)
//     -> { ok:true, site, siteText, images:[{ ファイル, data }], 絵の数 }
//      | { ok:false, status, message, errors? }          (断る時は、呼ぶ側は何も書かない)
// 断りの文は、PC 版の lib/templates.mjs の直す前と 1 字も変えない。
import { detectType, stripMeta } from './strip-meta.mjs';
import { checkImage } from './image-core.mjs';
import { checkSite, newId as defaultNewId, LIMITS } from '../shared/model.mjs';

export const TEMPLATE_NAMES = Object.freeze(['cafe', 'shop', 'product', 'profile', 'event', 'wire-works', 'wire-corp', 'wire-blog']);
export const MAX_SITE_FILE = 20 * 1024 * 1024; // lib/store.mjs の MAX_SITE_FILE と同じ(試験で同じ事を確かめる)

const fail = (status, message, extra = {}) => ({ ok: false, status, message, ...extra });
const brief = (errors) => (errors || []).slice(0, 20).map((e) => ({ 場所: e.場所, 理由: e.理由 }));
const isName = (n) => typeof n === 'string' && TEMPLATE_NAMES.includes(n);
const SAFE_FILE = /^[^/\\]+$/; // 道の字(/ と \)を含まない
const byteLength = (s) => new TextEncoder().encode(s).length;

export function planTemplate({ name, siteText, readImage, newId = defaultNewId, now = () => new Date().toISOString(), 新しい名前, idTaken = () => false } = {}) {
  if (!isName(name)) return fail(404, 'そのテンプレートはありません');
  if (typeof siteText !== 'string') return fail(404, 'そのテンプレートが見つかりません');
  if (byteLength(siteText) > MAX_SITE_FILE) return fail(422, 'このテンプレートは大きすぎて開けません');
  let tpl;
  try { tpl = JSON.parse(siteText); } catch { return fail(422, 'このテンプレートはこわれていて開けません'); }
  const checked = checkSite(tpl);
  if (!checked.ok) return fail(422, 'このテンプレートはこわれていて開けません', { errors: brief(checked.errors) });

  // 1. 全部を読んで確かめる(何も書かない)
  const items = [];
  for (let i = 0; i < tpl.絵.length; i++) {
    const rec = tpl.絵[i];
    if (rec.id !== `a${i + 1}`) return fail(422, 'このテンプレートの絵の並びが合いません');
    const file = String(rec.ファイル);
    let buf = null;
    if (SAFE_FILE.test(file) && file !== '.' && file !== '..' && typeof readImage === 'function') {
      try { buf = readImage(file) || null; } catch { buf = null; }
    }
    if (!(buf instanceof Uint8Array)) return fail(422, 'このテンプレートの絵が足りません');
    const kind = detectType(buf);
    if (!kind || kind === 'svg') return fail(422, 'このテンプレートの絵が使えない形です');
    const s = stripMeta(buf);
    if (!s.ok) return fail(422, 'このテンプレートの絵が使えない形です');
    if (`${rec.id}.${s.ext}` !== rec.ファイル) return fail(422, 'このテンプレートの絵のファイル名が合いません');
    items.push({ rec, buf });
  }

  // 2. 新しいサイトの id・名前・日時
  let nid = newId();
  for (let i = 0; i < 20 && idTaken(nid); i++) nid = newId();
  if (idTaken(nid)) return fail(500, 'サイトを作れませんでした。もう一度試してください');
  const base = typeof 新しい名前 === 'string' && 新しい名前.trim() ? 新しい名前.trim() : tpl.名前;
  const t = now();
  const site = { ...structuredClone(tpl), id: nid, 名前: Array.from(base).slice(0, LIMITS.名前字数).join(''), 作った日時: t, 保存した日時: t, 保存の番号: 1, 元のテンプレート: name, 絵: [] };

  // 3. 絵を、芯の絵の確かめ(N2)に通す(撮影情報を落とす・形と大きさ・名前 a1, a2…)
  const images = [];
  for (const { rec, buf } of items) {
    const x = checkImage({ bytes: buf, originalName: rec.元の名前, records: site.絵, exists: (f) => images.some((m) => m.ファイル === f) });
    if (!x.ok) return fail(x.status, x.message);
    if (x.record.id !== rec.id) return fail(422, 'このテンプレートの絵の並びが合いません');
    site.絵.push({ ...x.record, 隠す: !!rec.隠す });
    images.push({ ファイル: x.record.ファイル, data: x.data });
  }

  // 4. 最後の確かめと、書く文字
  const r = checkSite(site);
  if (!r.ok) return fail(422, 'このテンプレートは開けない形です', { errors: brief(r.errors) });
  let text = JSON.stringify(site, null, 2) + '\n';
  if (byteLength(text) > MAX_SITE_FILE) text = JSON.stringify(site) + '\n';
  if (byteLength(text) > MAX_SITE_FILE) return fail(413, 'サイトが大きすぎて作れません');
  return { ok: true, site, siteText: text, images, 絵の数: site.絵.length };
}
