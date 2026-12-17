// model.mjs : site.json の形の確かめ(設計書 3-2・3-3・4-4・4-7・2-3・2-7・2-8)
// 素の ES module。Node の機能を使わない(サーバーと画面の両方で import する)。
//
// 出す物(後の単位が使う名前と引数):
//   FORMAT_VERSION                  : 新しい画面が書く形の版(2)。新しい項目(形)を使ったサイトだけ NEW_ITEMS_VERSION(3)で書く。NEWEST_FORMAT_VERSION=3(1・2・3 を開ける。READABLE_VERSIONS)
//   SHAPE_NAMES                     : 「形」の 8 つの値(四角・丸・三角・ひし形・五角形・六角形・星・矢印)
//   usesNewItems(site)              : 新しい項目(版 3 の物。見た目の「形」・字の形の新しい値・サイト全体の字の形)を 1 つでも使っているか(true/false。投げない)
//   FONT_LIST / FONT_IDS / FONT_VALUES / OLD_FONT_NAMES / fontById(id) : 字の形。工房に入れた字の一覧(id・名前・分類・太さ・可変・予備)と、書ける値の全部
//   formatVersionFor(site)          : そのサイトを書く時の版(使っていれば 3・いなければ 2)
//   stampFormatVersion(site, {raise}) : 版を合わせた写し(同じなら元のまま返す)。raise=true(既定)は 2 か 3 に。false は 2 と 3 の境目だけ直す(版 1 はそのまま)
//   KIT_TYPES                       : kit(決まった形の部品)の型の名簿(Map: 型の名前 -> {項目: Map})  ← 3-1。問い合わせは入れない(2026-12-07 の決定)
//   LIMITS                          : 上限の数(ページ 30・要素 300・深さ 8・ずらし 400・重なり 10 …)
//   STYLE_NAMES                     : 見た目の名簿(Map: 名前 -> {型, 範囲/選べる物, 使える部品})  ← 4-4。これ以外は断る
//   MOTION_NAMES                    : 動きの名簿(Map)
//   RESERVED_FILE_NAMES             : Windows で使えないファイル名(Set)
//   checkSite(site)                 : 戻り {ok:boolean, errors:[{場所,理由,コード}], 新しい版:boolean, 打ち切り:boolean}
//                                     1 か所でも断れば ok=false(捨てて直さない。3-2)。投げない・止まらない。
//   checkStyleBlock(block, kind)    : 1 つの幅の見た目(kind=box|text|image|button)。戻りは checkSite と同じ形(場所は相対)
//   checkLink(link)                 : リンク 1 つ。戻り {ok, 理由, コード}
//   checkFileName(name, {first, others}) : ページのファイル名 1 つ。戻り {ok, 理由, コード}
//                                     first=最初のページか / others=ほかのページの名前の配列
//   newId()                         : サイトの id(英小文字と数字 12 字)
//   newSite(名前, {id, now})        : 新しいサイト(ページ 1 枚 index・箱 1 つ)。now は ISO の文字(省略で今)
//   newPage(site, {ファイル名, 名前}) : site に入れていない新しいページ(id は pN を道具が決める)
//   newElement(site, 種類)          : site に入れていない新しい要素(id は eN)。種類 box|text|image|button
//   walkElements(root, fn)          : 木をたどる(fn(要素, 深さ) 。深さ 1 から。上限を超えたら止まる)
//
// 決めた物(案): JSON の名前は日本語(設計書の例のまま)。
// リンクは {"ページ":id} / {"箱":id} / {"外":"https://…" か "mailto:…"}。
// 行き先が無いリンク・無い絵の id は断らない(2-5 の「気をつける事」で知らせる物)。形だけ見る。

export const FORMAT_VERSION = 2; // 新しい画面(第 4 版)が書く版(W25 で 1 から 2 へ上げた)。版 1 のサイトも開ける(READABLE_VERSIONS)
export const NEW_ITEMS_VERSION = 3; // 新しい項目(形)を使ったサイトだけが書く版(設計書 書き戻し 2 の 10-4)。使っていないサイトは 2 のまま
export const NEWEST_FORMAT_VERSION = 3; // これより新しい版は「新しい版の道具で作られたサイト」で断る
export const READABLE_VERSIONS = Object.freeze([1, 2, 3]); // 開ける版(3-2・書き戻し 2 の 10-4)

export const LIMITS = Object.freeze({
  ページ数: 30,
  要素数: 300, // 1 ページ
  深さ: 8, // 中身の箱を 1 段目とする
  ずらし: 400,
  重なり: 10,
  字の大きさ: [14, 120],
  すき間: [0, 200],
  余白: [0, 400],
  丸み: [0, 200],
  幅高さ: [10, 2000],
  割合: [10, 100],
  行の高さ: [100, 300], // % の整数(案)
  遅らせる: [0, 1000],
  時間: [200, 1500],
  字数: 2000, // 1 つの字の欄(案)
  説明字数: 200,
  名前字数: 60, // サイトとページの名前(設計書 3-1・答え 10)
  置く左: [0, 2000], // 自由の物の左(3-1・弱み 16)
  置く上: [0, 10000],
  テンプレートid字数: 40,
  幕の字数: 60, // kit「はじめの幕」の字(案)
  ファイル名字数: 40,
  リンク字数: 2000,
  元の名前字数: 255,
  絵の数: 500, // 案
  絵1つ: 10 * 1024 * 1024,
  絵の合計: 200 * 1024 * 1024,
  絵の縦横: 8000,
  保存の番号: 1e9,
  エラー数: 100,
});

const E = (...v) => Object.freeze({ 型: '選ぶ', 選べる物: Object.freeze(v) });
const N = (min, max, only) => Object.freeze({ 型: '整数', 範囲: [min, max], ...(only ? { 使える部品: only } : {}) });
const withOnly = (spec, only) => Object.freeze({ ...spec, 使える部品: only });

// 形(書き戻し 2 の 3 章・10-5): 箱と絵を、決まった 8 つの形で切り抜く。自由な値を書く口は無い(描く側は表から引く)
export const SHAPE_NAMES = Object.freeze(['四角', '丸', '三角', 'ひし形', '五角形', '六角形', '星', '矢印']);

// 字の形(書き戻し 2 の 10-3・単位 Z4)。今までの 4 つ(PC に入っている字)と、工房に入れた字(public/fonts/名簿.json の id)。
// 下の FONT_LIST は、字の名簿(public/fonts/名簿.json)と同じ中身(tests/z4-fonts.test.mjs が突き合わせる。名簿を変えたら、ここも直す)。
// 予備 = その字が読めない時・その字に無い字を出す時の、PC の字の組(今までの 4 つの名前のどれか)。
export const OLD_FONT_NAMES = Object.freeze(['ゴシック', '明朝', '丸ゴシック', '等幅']);
const FONT = (id, 名前, 分類, 太さ, 可変, 予備) => Object.freeze({ id, 名前, 分類, 太さ: Object.freeze(太さ), 可変, 予備 });
export const FONT_LIST = Object.freeze([
  FONT('zen-kaku-gothic-new', 'Zen Kaku Gothic New', 'ゴシック', [400, 700], false, 'ゴシック'),
  FONT('zen-maru-gothic', 'Zen Maru Gothic', '丸ゴシック', [400, 700], false, '丸ゴシック'),
  FONT('zen-old-mincho', 'Zen Old Mincho', '明朝', [400, 700], false, '明朝'),
  FONT('yusei-magic', 'Yusei Magic', '手書き', [400], false, '丸ゴシック'),
  FONT('dela-gothic-one', 'Dela Gothic One', '見出し', [400], false, 'ゴシック'),
  FONT('inter', 'Inter', '欧文', [400, 700], true, 'ゴシック'),
  FONT('montserrat', 'Montserrat', '欧文', [400, 700], true, 'ゴシック'),
  // Playfair Display と Lora は外した(2026-12-16。ライセンスの文の頭に Reserved Font Name があり、分けた枚をその名前で配ってよいかを決められない。設計書 書き戻し 2 の 4 章・10-3)
]);
export const FONT_IDS = Object.freeze(FONT_LIST.map((f) => f.id));
// ライセンスの文の指紋(sha256 の 16 進。字の名簿の「ライセンス.指紋」と同じ。tests/z4-fonts.test.mjs が、名簿と、置いてあるファイルと突き合わせる)。
// 書き出しの時、読んだライセンスの文がこれと違えば、その字は入れない(public/core/export-core.mjs)。名簿を変えたら、ここも直す。
export const FONT_LICENSE_SHA = Object.freeze({
  'zen-kaku-gothic-new': '0fac78a235c98d640cb06332eb5362c211d86fa03c011df438c35005d22ad2c7',
  'zen-maru-gothic': '2a20cf7ce1909d8ee1e949095d340f7d7656705f7c810a2d6faf56800ad0cb3d',
  'zen-old-mincho': '469d214f9842809659c827b7f2adaf40ec0df6efdd5fe18b7127665c32aafaec',
  'yusei-magic': 'c74e8c47951ddd9c902f07097761cfa0457993e28d8e1e946e273c0250be77c9',
  'dela-gothic-one': 'c0014792d4f4abc0508c295b277f2b17ae44465c8dc88d12af9cea48279b5fda',
  'inter': '5b9321a4298cfeb6b34354164a1c3afc3db114569984c502b9b35d988fd58c57',
  'montserrat': '8b7141c03fa4f8d44e6345d5d4931709290f0f67875e452e95ac1fd3a027802e',
});
export const FONT_VALUES = Object.freeze([...OLD_FONT_NAMES, ...FONT_IDS]); // 「字の形」に書ける値の全部(これ以外は断る)
const FONT_BY_ID = new Map(FONT_LIST.map((f) => [f.id, f]));
export const fontById = (id) => (typeof id === 'string' && FONT_BY_ID.has(id) ? FONT_BY_ID.get(id) : null);

// 見た目の名簿(4-4)。字の太さ・字の形・行の高さの値は【案】
export const STYLE_NAMES = new Map([
  ['並び', withOnly(E('横', '縦'), 'box')],
  ['寄せ', withOnly(E('始め', '真ん中', '終わり', '両はし'), 'box')],
  ['そろえ', withOnly(E('始め', '真ん中', '終わり'), 'box')],
  ['すき間', N(...LIMITS.すき間, 'box')],
  ['折り返し', withOnly(E('折り返す', 'しない'), 'box')],
  ['はみ出し', withOnly(E('見せる', '切る'), 'box')],
  ['幅', Object.freeze({ 型: '大きさ' })],
  ['高さ', Object.freeze({ 型: '大きさ' })],
  ['余白', Object.freeze({ 型: '四方', 範囲: LIMITS.余白 })],
  ['内余白', Object.freeze({ 型: '四方', 範囲: LIMITS.余白 })],
  ['背景', Object.freeze({ 型: '色' })],
  ['字の色', Object.freeze({ 型: '色' })],
  ['字の大きさ', N(...LIMITS.字の大きさ)],
  ['字の太さ', Object.freeze({ 型: '選ぶ', 選べる物: Object.freeze([300, 400, 500, 700]) })],
  ['行の高さ', N(...LIMITS.行の高さ)],
  ['字の寄せ', E('左', '中央', '右')],
  ['字の形', E(...FONT_VALUES)],
  ['丸み', N(...LIMITS.丸み)],
  ['影', E('なし', '弱い', '強い')],
  ['はめ方', withOnly(E('切る', '全部入れる'), 'image')],
  // 形: 使えるのは箱と絵だけ(使える種類。フォームは入らない)。PC の値だけに書ける(PCだけ。タブレット・スマホにあれば断る)
  ['形', Object.freeze({ 型: '選ぶ', 選べる物: SHAPE_NAMES, 使える種類: Object.freeze(['box', 'image']), PCだけ: true })],
  ['ずらす', Object.freeze({ 型: 'ずらす' })],
  // 第 4 版(3-1・2-2)。位置は「並ぶ」が既定。自由の時の左・上(箱の左上からの距離)
  ['位置', E('並ぶ', '自由')],
  ['置く所', Object.freeze({ 型: '置く所' })],
  // 第 4 版 K1(4-2 の 3〜5): さわった時の見た目。値は名簿の物だけ。値は PC の見た目に書く(さわれない画面の分は出さない)
  ['さわると', withOnly(E('浮く', 'ズーム', '裏返す', '枠が回る'), 'box')], // 裏返すは子が 2 つの箱だけ(名簿が見る)
  ['さわる速さ', withOnly(E('ゆっくり', 'ふつう', '速い'), 'box')],
  ['枠の色', Object.freeze({ 型: '色', 使える部品: 'box' })],
  ['ボタンのさわり方', withOnly(E('へこむ', '光る', '波紋'), 'button')],
  ['光の色', Object.freeze({ 型: '色', 使える部品: 'button' })],
  ['絵のさわり方', withOnly(E('ズーム', '傾き'), 'image')],
  ['絵の強さ', withOnly(E('弱い', 'ふつう', '強い'), 'image')],
  // 第 4 版 K2(4-2 の 6〜8): 文字の動き(文字)・背景の動き(箱)・流れる帯(箱)。値は PC の見た目に書く
  ['文字の動き', withOnly(E('流れる色', '光沢', 'ずれ'), 'text')],
  ['文字の色2', Object.freeze({ 型: '色', 使える部品: 'text' })],
  ['文字の速さ', withOnly(E('ゆっくり', 'ふつう', '速い'), 'text')],
  ['背景の動き', withOnly(E('ストライプ', '市松', 'メッシュ', '浮かぶ図形', 'ボケ', '雲', '一日の空', '波紋', '溶岩'), 'box')],
  ['背景の色2', Object.freeze({ 型: '色', 使える部品: 'box' })],
  ['背景の速さ', withOnly(E('ゆっくり', 'ふつう', '速い'), 'box')],
  ['背景の向き', withOnly(E('右へ', '左へ', '上へ', '下へ'), 'box')],
  ['流れる帯', withOnly(E('左へ', '右へ', '上へ', '下へ'), 'box')], // 上へ・下へ は第 4 版 11 章(ループの箱)
  ['帯の速さ', withOnly(E('ゆっくり', 'ふつう', '速い'), 'box')],
  ['乗せると止まる', withOnly(E('はい', 'いいえ'), 'box')],
  // 第 4 版 K3(4-2 の 9・10): 数が増える(終わりの数。文字)・1字ずつ出る(速さ。文字)。値は PC の見た目に書く
  ['数が増える', N(0, 99999999, 'text')],
  ['数の時間', N(300, 10000, 'text')],
  ['数の前', Object.freeze({ 型: '字', 字数: 6, 使える部品: 'text' })],
  ['数の後', Object.freeze({ 型: '字', 字数: 6, 使える部品: 'text' })],
  ['1字ずつ出る', withOnly(E('ゆっくり', 'ふつう', '速い'), 'text')],
  // 第 4 版 K4(4-2 の 11): 問い(qa)の印の色・角。値は PC の見た目に書く
  ['問いの印の色', Object.freeze({ 型: '色', 使える部品: 'qa' })],
  ['問いの角', N(0, 40, 'qa')],
  // 第 4 版 K5(4-2 の 16): 箱の並び「横に送る」(手で送る・自動で送る)・送る間隔・点の色。値は PC の見た目に書く
  ['横に送る', withOnly(E('手で', '自動で'), 'box')],
  ['送る間隔', withOnly(E('ゆっくり', 'ふつう', '速い'), 'box')],
  ['点の色', Object.freeze({ 型: '色', 使える部品: 'box' })],
  // 第 4 版 11 章: カルーセル(横に送るの続き)・ループの箱(流れる帯の続き)・トグル(ひらく箱)。値は PC の見た目に書く
  ['送る向き', withOnly(E('横', '縦'), 'box')],
  ['見える数', N(1, 7, 'box')],
  ['送る速さ', withOnly(E('ゆっくり', 'ふつう', '速い'), 'box')],
  ['帯の毎秒', N(0, 1000, 'box')],
  ['スマホの帯', withOnly(E('同じ', '左へ', '右へ', '上へ', '下へ'), 'box')],
  ['ひらく', withOnly(E('クリック', '乗せる'), 'box')],
  ['初めに開く', withOnly(E('はい', 'いいえ'), 'box')],
  ['外で閉じる', withOnly(E('はい', 'いいえ'), 'box')],
  ['ひらく速さ', withOnly(E('ゆっくり', 'ふつう', '速い'), 'box')],
  // 第 4 版 K6(4-2 の 21〜25): 箱の「背景の絵」(canvas の 4 種)・見えたら紙吹雪。値は PC の見た目に書く。数は 1〜80・色は #RRGGBB だけ
  ['背景の絵', withOnly(E('粒', 'つなぐ点', '波', '季節の粒'), 'box')],
  ['背景絵の色2', Object.freeze({ 型: '色', 使える部品: 'box' })],
  ['背景絵の数', N(1, 80, 'box')],
  ['背景絵の速さ', withOnly(E('ゆっくり', 'ふつう', '速い'), 'box')],
  ['季節の形', withOnly(E('桜', '雪', '落ち葉'), 'box')],
  ['紙吹雪', withOnly(E('見えたら'), 'box')],
  ['紙吹雪の色', Object.freeze({ 型: '色', 使える部品: 'box' })],
  ['紙吹雪の量', withOnly(E('少ない', 'ふつう', '多い'), 'box')],
]);

// kit の型の名簿(3-1・4-2 の 12〜15・17・18)。項目の名前と値の範囲は【案】(K4・K5 で確かめて直す)。問い合わせ(20 番)は入れない
const KS = (n, spec) => [n, spec];
export const KIT_TYPES = new Map([
  ['回る印', new Map([KS('種類', E('輪', '点', '線')), KS('色', Object.freeze({ 型: '色' })), KS('大きさ', N(16, 200))])],
  ['待つ印', new Map([KS('種類', E('点が跳ねる', '棒が伸びる', '輪が満ちる')), KS('色', Object.freeze({ 型: '色' })), KS('大きさ', N(16, 200))])],
  ['天気', new Map([KS('種類', E('晴れ', 'くもり', '雨', '雪')), KS('色', Object.freeze({ 型: '色' }))])],
  ['はじめの幕', new Map([KS('字', Object.freeze({ 型: '字', 字数: LIMITS.幕の字数 })), KS('色', Object.freeze({ 型: '色' })), KS('時間', N(500, 5000))])],
  ['メニュー', new Map([KS('色', Object.freeze({ 型: '色' })), KS('並び', E('横', '縦'))])],
  ['ページの案内', new Map([KS('色', Object.freeze({ 型: '色' })), KS('印の形', E('下線', '丸', '背景'))])],
  // 第 4 版 10 章: 3D(CSS の立体だけで描く。JS なし)
  ['3D', new Map([KS('形', E('部屋', '箱', '台')), KS('色', Object.freeze({ 型: '色' })), KS('揺れ', E('ゆれる', '止める')), KS('向き', E('斜め', '正面', '上から'))])],
]);

// 動きの名簿(2-7)。要素の「動き」の中の名前
export const MOTION_NAMES = new Map([
  ['出てくる', E('ふわっと', '下から', '左から', '右から', '大きくなる', 'ぼかしから', '回りながら')],
  ['遅らせる', N(...LIMITS.遅らせる)],
  ['時間', N(...LIMITS.時間)],
  ['スクロール', E('ゆっくり上へ', 'ゆっくり下へ', 'うすくなる')],
  ['強さ', E('弱い', 'ふつう', '強い')],
  ['順番', N(0, 300)], // 箱の子に、少しずつ遅れて出す(1 つごとの遅れ ms。0 = しない)
]);

export const RESERVED_FILE_NAMES = new Set([
  'con', 'prn', 'aux', 'nul',
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((n) => [`com${n}`, `lpt${n}`]),
]);

const KINDS = new Set(['box', 'text', 'image', 'button', 'qa', 'kit', 'video', 'form', 'field']);
const KIND_LIST = '箱・文字・絵・ボタン・問い(qa)・決まった形の部品(kit)・動画(video)・フォーム(form)・フォームパーツ(field)';
// 子を持てる種類(第 4 版 11 章: フォームも子を持つ)
const PARENT_KINDS = new Set(['box', 'form']);
export const CONTAINER_KINDS = PARENT_KINDS;
// フォームパーツの型(第 4 版 11 章。送らない: 決定事項 2026-12-13 / 2)
export const FIELD_TYPES = Object.freeze(['入力', '文章', '選ぶ', 'ひとつ', '確認', 'いくつでも', 'ファイル', '送信', '検索', 'パスワード', 'メール']);
export const FIT_NAMES = Object.freeze(['cover', 'contain', 'fill', 'none', 'scale-down']);
// 飛び先の名前(第 4 版 11-4): 頭は英字・字・数字・-・_ で 32 字まで
export const ANCHOR = /^[A-Za-z][A-Za-z0-9_-]{0,31}$/;
const TEMPLATE_ID = /^[a-z0-9-]+$/;
const BREAKPOINTS = ['pc', 'tablet', 'phone'];
const HEADINGS = new Set(['h1', 'h2', 'h3', 'p']);
const MIME_EXT = new Map([
  ['image/png', ['png']],
  ['image/jpeg', ['jpg', 'jpeg']],
  ['image/webp', ['webp']],
  ['image/gif', ['gif']],
  ['video/mp4', ['mp4']], // 動画(第 4 版 11 章。10MB まで=絵と同じ上限。決定事項 2026-12-13 / 2)
  ['video/webm', ['webm']],
]);
export const VIDEO_TYPES = Object.freeze(['video/mp4', 'video/webm']);

const ID12 = /^[a-z0-9]{12}$/;
const ID_SHORT = /^[A-Za-z0-9]{1,12}$/;
const COLOR = /^#[0-9A-Fa-f]{6}$/;
const PERCENT = /^(\d{2,3})%$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?(Z|[+-]\d{2}:\d{2})$/;
const FILE_NAME = /^[a-z0-9-]+$/;
// 4-4: 自由な CSS を入れさせない。見た目の値(文字)にこれがあれば、選べる物の外である前に断る
const DANGER = /url\(|expression|@import|javascript|[;{}<>\\]|\/\*/i;
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;

// ---------- 小さな道具 ----------

const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
const get = (o, k) => (has(o, k) ? o[k] : undefined);
const isInt = (v) => typeof v === 'number' && Number.isInteger(v);
const inRange = (v, [a, b]) => isInt(v) && v >= a && v <= b;
const isObj = (v) => {
  if (v === null || typeof v !== 'object' || Array.isArray(v)) return false;
  const p = Object.getPrototypeOf(v);
  return p === Object.prototype || p === null;
};
const shown = (s) => {
  const t = String(s);
  return t.length > 24 ? `${t.slice(0, 24)}…` : t;
};

function makeCtx() {
  return { errors: [], truncated: false };
}
function bad(ctx, place, code, msg) {
  if (ctx.errors.length >= LIMITS.エラー数) {
    ctx.truncated = true;
    return;
  }
  ctx.errors.push({ 場所: place, 理由: msg, コード: code });
}
function finish(ctx, extra) {
  return { ok: ctx.errors.length === 0, errors: ctx.errors, 新しい版: false, 打ち切り: ctx.truncated, ...extra };
}

// 知らない名前は断る(捨てない)。名前が長くても落ちない
function checkKeys(ctx, place, o, allowed, required = []) {
  let unknown = 0;
  for (const k of Object.keys(o)) {
    if (!allowed.has(k)) {
      if (++unknown <= 5) bad(ctx, place, '知らない名前', `「${shown(k)}」は、使える名前ではありません`);
    }
  }
  if (unknown > 5) bad(ctx, place, '知らない名前', `ほかにも知らない名前が ${unknown - 5} 個あります`);
  for (const k of required) {
    if (!has(o, k)) bad(ctx, place, '足りない', `「${k}」がありません`);
  }
}

function checkString(ctx, place, v, name, min, max, { control = true } = {}) {
  if (typeof v !== 'string') {
    bad(ctx, place, '形が違う', `${name}は文字で書いてください`);
    return false;
  }
  if (v.length > max) {
    bad(ctx, place, '長すぎる', `${name}は ${max} 字までです`);
    return false;
  }
  if (v.length < min) {
    bad(ctx, place, '範囲外', `${name}は ${min} 字以上にしてください`);
    return false;
  }
  if (control && CONTROL.test(v)) {
    bad(ctx, place, '使えない書き方', `${name}に使えない記号(制御文字)が入っています`);
    return false;
  }
  return true;
}

// ---------- 見た目(4-4) ----------

function styleValueProblem(name, spec, v) {
  if (typeof v === 'string') {
    if (v.length > 200) return ['長すぎる', `${name}の値が長すぎます`];
    if (DANGER.test(v)) return ['使えない書き方', `${name}に使えない書き方(url( ; { } < など)が入っています`];
  }
  switch (spec.型) {
    case '選ぶ':
      return spec.選べる物.includes(v) ? null : ['選べる物の外', `${name}は決まった物から選んでください`];
    case '整数':
      if (!isInt(v)) return ['形が違う', `${name}は整数で入れてください`];
      return inRange(v, spec.範囲) ? null : ['範囲外', `${name}は ${spec.範囲[0]} から ${spec.範囲[1]} の間です`];
    case '色':
      return typeof v === 'string' && COLOR.test(v) ? null : ['選べる物の外', `${name}は #RRGGBB の形で入れてください`];
    case '字': // 第 4 版 K3: 短い字(数の前後)。< などは上の DANGER が断る。" や & は描く時に escape する
      if (typeof v !== 'string') return ['形が違う', `${name}は字で入れてください`];
      return v.length <= spec.字数 && !CONTROL.test(v) ? null : ['範囲外', `${name}は ${spec.字数} 字までです`];
    case '四方': {
      if (!Array.isArray(v) || v.length !== 4) return ['形が違う', `${name}は 上・右・下・左 の 4 つの数です`];
      return v.every((x) => inRange(x, spec.範囲)) ? null : ['範囲外', `${name}は ${spec.範囲[0]} から ${spec.範囲[1]} の整数 4 つです`];
    }
    case '大きさ': {
      if (v === '中身に合わせる' || v === 'いっぱい') return null;
      if (isInt(v)) return inRange(v, LIMITS.幅高さ) ? null : ['範囲外', `${name}は ${LIMITS.幅高さ[0]} から ${LIMITS.幅高さ[1]} の間です`];
      if (typeof v === 'string') {
        const m = PERCENT.exec(v);
        if (m && Number(m[1]) >= LIMITS.割合[0] && Number(m[1]) <= LIMITS.割合[1]) return null;
        return ['選べる物の外', `${name}は「中身に合わせる」「いっぱい」・数・割合(10〜100%)から選んでください`];
      }
      return ['形が違う', `${name}の値の種類が違います`];
    }
    default:
      return ['形が違う', `${name}の値が読めません`];
  }
}

function checkShift(ctx, place, v) {
  if (!isObj(v)) {
    bad(ctx, place, '形が違う', 'ずらすは 横・縦・重なり の 3 つで書いてください');
    return;
  }
  checkKeys(ctx, place, v, new Set(['横', '縦', '重なり']));
  for (const [k, lim] of [['横', LIMITS.ずらし], ['縦', LIMITS.ずらし], ['重なり', LIMITS.重なり]]) {
    if (!has(v, k)) continue;
    const x = v[k];
    if (!isInt(x)) bad(ctx, `${place}/${k}`, '形が違う', `ずらせる${k}は整数です`);
    else if (x < -lim || x > lim) bad(ctx, `${place}/${k}`, '範囲外', `ずらせる${k}は −${lim} から ${lim} までです`);
  }
}

function checkPlace(ctx, place, v) {
  if (!isObj(v)) {
    bad(ctx, place, '形が違う', '置く所は 左・上 の 2 つで書いてください');
    return;
  }
  checkKeys(ctx, place, v, new Set(['左', '上']), ['左', '上']);
  for (const [k, lim] of [['左', LIMITS.置く左], ['上', LIMITS.置く上]]) {
    if (!has(v, k)) continue;
    if (!isInt(v[k])) bad(ctx, `${place}/${k}`, '形が違う', `置く所の${k}は整数です`);
    else if (!inRange(v[k], lim)) bad(ctx, `${place}/${k}`, '範囲外', `置く所の${k}は ${lim[0]} から ${lim[1]} の間です`);
  }
}

function styleBlockInto(ctx, place, block, kind, bp = 'pc') {
  if (!isObj(block)) {
    bad(ctx, place, '形が違う', '見た目は 名前と値の組で書いてください');
    return;
  }
  for (const k of Object.keys(block)) {
    const spec = STYLE_NAMES.get(k);
    if (!spec) {
      bad(ctx, place, '知らない名前', `見た目の「${shown(k)}」は、使える名前ではありません`);
      continue;
    }
    const at = `${place}/${k}`;
    if (spec.使える部品 && spec.使える部品 !== (kind === 'form' ? 'box' : kind)) { // フォームは箱と同じ見た目を持つ
      bad(ctx, at, '部品に合わない', `「${k}」は ${{ box: '箱', text: '文字', image: '絵', button: 'ボタン', qa: '問い' }[spec.使える部品] || '決まった部品'}だけに使えます`);
      continue;
    }
    if (spec.使える種類 && !spec.使える種類.includes(kind)) {
      bad(ctx, at, '部品に合わない', `「${k}」は 箱と絵だけに使えます`);
      continue;
    }
    if (spec.PCだけ && bp !== 'pc') {
      bad(ctx, at, '幅に合わない', `「${k}」は PC の見た目だけに書けます`);
      continue;
    }
    const v = block[k];
    if (spec.型 === 'ずらす') {
      checkShift(ctx, at, v);
      continue;
    }
    if (spec.型 === '置く所') {
      checkPlace(ctx, at, v);
      continue;
    }
    const p = styleValueProblem(k, spec, v);
    if (p) bad(ctx, at, p[0], p[1]);
  }
}

export function checkStyleBlock(block, kind = 'box', bp = 'pc') {
  const ctx = makeCtx();
  try {
    if (!KINDS.has(kind)) bad(ctx, '', '形が違う', '部品の種類が分かりません');
    else if (!BREAKPOINTS.includes(bp)) bad(ctx, '', '形が違う', '幅の種類が分かりません');
    else styleBlockInto(ctx, '', block, kind, bp);
  } catch {
    bad(ctx, '', '確かめられない', '確かめている途中で問題が起きました');
  }
  return finish(ctx);
}

// ---------- リンク(4-7) ----------

function linkProblem(link) {
  if (!isObj(link)) return ['形が違う', 'リンクは 行き先を 1 つ書いてください'];
  let keys = Object.keys(link);
  if (keys.length === 2 && has(link, '外') && has(link, '新しいタブ')) { // 外のサイトだけ「新しいタブで開く」を足せる(第 4 版 11 章)
    if (link.新しいタブ !== true) return ['形が違う', '新しいタブは はい(true)だけ書けます'];
    keys = ['外'];
  }
  if (keys.length !== 1) return ['形が違う', 'リンクの行き先は 1 つだけです'];
  const k = keys[0];
  const v = link[k];
  if (k === 'ページ' || k === '箱') {
    return typeof v === 'string' && ID_SHORT.test(v) ? null : ['リンク', 'リンク先の id の形が違います'];
  }
  if (k === '外') {
    if (typeof v !== 'string' || v.length > LIMITS.リンク字数) return ['リンク', 'リンク先が長すぎるか、字ではありません'];
    if (/[\s<>"'`\\\u0000-\u001F\u007F]/.test(v)) return ['リンク', 'リンク先に使えない字が入っています'];
    if (/^https:\/\/[^/?#]/i.test(v) || /^mailto:[^\s]+/i.test(v)) return null;
    return ['リンク', 'リンク先は https:// か mailto: で始めてください'];
  }
  return ['知らない名前', `リンクの「${shown(k)}」は、使える名前ではありません`];
}

export function checkLink(link) {
  try {
    const p = linkProblem(link);
    return p ? { ok: false, 理由: p[1], コード: p[0] } : { ok: true };
  } catch {
    return { ok: false, 理由: '確かめている途中で問題が起きました', コード: '確かめられない' };
  }
}

// ---------- ファイル名(2-3) ----------

export function checkFileName(name, { first = false, others = [] } = {}) {
  try {
    if (typeof name !== 'string' || name.length < 1 || name.length > LIMITS.ファイル名字数) {
      return { ok: false, 理由: 'そのファイル名は使えません(1〜40 字)', コード: 'ファイル名' };
    }
    const low = name.toLowerCase();
    if (others.some((o) => typeof o === 'string' && o.toLowerCase() === low)) {
      return { ok: false, 理由: 'そのファイル名は、もう使われています', コード: '重複' };
    }
    if (!FILE_NAME.test(name) || RESERVED_FILE_NAMES.has(name)) {
      return { ok: false, 理由: 'そのファイル名は使えません', コード: 'ファイル名' };
    }
    if (first && name !== 'index') {
      return { ok: false, 理由: '最初のページのファイル名は index から変えられません', コード: 'index' };
    }
    if (!first && name === 'index') {
      return { ok: false, 理由: 'index は最初のページだけの名前です', コード: 'index' };
    }
    return { ok: true };
  } catch {
    return { ok: false, 理由: '確かめている途中で問題が起きました', コード: '確かめられない' };
  }
}

// ---------- 要素・ページ・サイト ----------

const ELEMENT_KEYS = new Set(['id', '種類', '中身', '見た目', '動き', '子', 'まとめ', '飛び先']); // まとめ・飛び先は無くてよい(第 4 版 11 章)
const CONTENT_KEYS = {
  box: new Set([]),
  text: new Set(['字', '見出しの段', 'リンク']),
  button: new Set(['字', 'リンク']),
  image: new Set(['絵', '説明']),
  qa: new Set(['問い', '答え']),
  kit: new Set(['型', '値']),
  video: new Set(['動画', '絵', '説明', 'はめ方', 'プレーヤー', '自動再生', 'ミュート', 'くり返し', 'その場で', '小窓禁止', 'ボタン']),
  form: new Set(['送信後の文', 'メール']),
  field: new Set(['型', '項目名', '必須', 'うすい字', '入力の種類', '選択肢', '字', '対象', 'アドレス']),
};
const VIDEO_FLAGS = ['プレーヤー', '自動再生', 'ミュート', 'くり返し', 'その場で', '小窓禁止', 'ボタン'];
const MAIL = /^[^\s@<>"'`\\?&=%#]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;

function checkContent(ctx, place, kind, c) {
  if (!isObj(c)) {
    bad(ctx, place, '形が違う', '中身は 名前と値の組で書いてください');
    return;
  }
  checkKeys(ctx, place, c, CONTENT_KEYS[kind]);
  if (kind === 'text' || kind === 'button') {
    if (!has(c, '字')) bad(ctx, place, '足りない', '「字」がありません');
    else checkString(ctx, `${place}/字`, c.字, '字', 0, LIMITS.字数);
  }
  if (kind === 'text' && has(c, '見出しの段') && !HEADINGS.has(c.見出しの段)) {
    bad(ctx, `${place}/見出しの段`, '選べる物の外', '見出しの段は h1・h2・h3・p から選んでください');
  }
  if ((kind === 'text' || kind === 'button') && has(c, 'リンク')) {
    const p = linkProblem(c.リンク);
    if (p) bad(ctx, `${place}/リンク`, p[0], p[1]);
  }
  if (kind === 'image') {
    if (!has(c, '絵')) bad(ctx, place, '足りない', '「絵」がありません');
    else if (typeof c.絵 !== 'string' || !(c.絵 === '' || ID_SHORT.test(c.絵))) bad(ctx, `${place}/絵`, '形が違う', '絵の id の形が違います');
    if (has(c, '説明')) checkString(ctx, `${place}/説明`, c.説明, '説明', 0, LIMITS.説明字数);
  }
  if (kind === 'qa') {
    for (const k of ['問い', '答え']) {
      if (!has(c, k)) bad(ctx, place, '足りない', `「${k}」がありません`);
      else checkString(ctx, `${place}/${k}`, c[k], k, 0, LIMITS.字数);
    }
  }
  if (kind === 'kit') checkKit(ctx, place, c);
  if (kind === 'video') {
    for (const k of ['動画', '絵']) if (has(c, k) && (typeof c[k] !== 'string' || !(c[k] === '' || ID_SHORT.test(c[k])))) bad(ctx, `${place}/${k}`, '形が違う', `${k}の id の形が違います`);
    if (!has(c, '動画')) bad(ctx, place, '足りない', '「動画」がありません');
    if (has(c, '説明')) checkString(ctx, `${place}/説明`, c.説明, '説明', 0, LIMITS.説明字数);
    if (has(c, 'はめ方') && !FIT_NAMES.includes(c.はめ方)) bad(ctx, `${place}/はめ方`, '選べる物の外', `はめ方は ${FIT_NAMES.join('・')} から選んでください`);
    for (const k of VIDEO_FLAGS) if (has(c, k) && typeof c[k] !== 'boolean') bad(ctx, `${place}/${k}`, '形が違う', `${k}は はい か いいえ です`);
  }
  if (kind === 'form') {
    if (has(c, '送信後の文')) checkString(ctx, `${place}/送信後の文`, c.送信後の文, '送信後の文', 0, LIMITS.字数);
    if (has(c, 'メール') && !(c.メール === '' || (typeof c.メール === 'string' && MAIL.test(c.メール)))) bad(ctx, `${place}/メール`, '形が違う', 'メールアドレスの形が違います');
  }
  if (kind === 'field') checkField(ctx, place, c);
}

function checkField(ctx, place, c) {
  if (!has(c, '型')) return bad(ctx, place, '足りない', '「型」がありません');
  if (!FIELD_TYPES.includes(c.型)) return bad(ctx, `${place}/型`, '選べる物の外', `フォームパーツの型は ${FIELD_TYPES.join('・')} から選んでください`);
  for (const k of ['項目名', 'うすい字', '字']) if (has(c, k)) checkString(ctx, `${place}/${k}`, c[k], k, 0, 200);
  if (has(c, '必須') && typeof c.必須 !== 'boolean') bad(ctx, `${place}/必須`, '形が違う', '必須は はい か いいえ です');
  if (has(c, '入力の種類') && !['文字', 'メール', '電話'].includes(c.入力の種類)) bad(ctx, `${place}/入力の種類`, '選べる物の外', '入力の種類は 文字・メール・電話 から選んでください');
  if (has(c, '選択肢')) {
    if (!Array.isArray(c.選択肢) || c.選択肢.length > 30) bad(ctx, `${place}/選択肢`, '形が違う', '選択肢は 30 個までの並びです');
    else c.選択肢.forEach((o, i) => checkString(ctx, `${place}/選択肢[${i}]`, o, '選択肢', 1, 100));
  }
  if (has(c, '対象') && !(c.対象 === '' || (typeof c.対象 === 'string' && ANCHOR.test(c.対象)))) bad(ctx, `${place}/対象`, '形が違う', '絞りこむ相手は、飛び先の名前で書いてください');
  if (has(c, 'アドレス') && !(c.アドレス === '' || (typeof c.アドレス === 'string' && MAIL.test(c.アドレス)))) bad(ctx, `${place}/アドレス`, '形が違う', 'メールアドレスの形が違います');
}

function checkKit(ctx, place, c) {
  if (!has(c, '型')) {
    bad(ctx, place, '足りない', '「型」がありません');
    return;
  }
  const items = typeof c.型 === 'string' ? KIT_TYPES.get(c.型) : undefined;
  if (!items) {
    bad(ctx, `${place}/型`, '選べる物の外', '決まった形の部品の型は、名簿にある物から選んでください');
    return;
  }
  if (!has(c, '値')) return;
  if (!isObj(c.値)) {
    bad(ctx, `${place}/値`, '形が違う', '値は 名前と値の組で書いてください');
    return;
  }
  for (const k of Object.keys(c.値)) {
    const spec = items.get(k);
    if (!spec) {
      bad(ctx, `${place}/値`, '知らない名前', `この部品の「${shown(k)}」は、使える名前ではありません`);
      continue;
    }
    const v = c.値[k];
    if (spec.型 === '字') {
      checkString(ctx, `${place}/値/${k}`, v, k, 0, spec.字数);
      continue;
    }
    const p = styleValueProblem(k, spec, v);
    if (p) bad(ctx, `${place}/値/${k}`, p[0], p[1]);
  }
}

function checkMotion(ctx, place, m) {
  if (!isObj(m)) {
    bad(ctx, place, '形が違う', '動きは 名前と値の組で書いてください');
    return;
  }
  for (const k of Object.keys(m)) {
    const spec = MOTION_NAMES.get(k);
    if (!spec) {
      bad(ctx, place, '知らない名前', `動きの「${shown(k)}」は、使える名前ではありません`);
      continue;
    }
    const p = styleValueProblem(k, spec, m[k]);
    if (p) bad(ctx, `${place}/${k}`, p[0], p[1]);
  }
}

// 1 つの要素の形(子の中身は見ない)。ok なら子の配列(なければ [])を返す
function checkElementShape(ctx, place, el, seenIds) {
  if (!isObj(el)) {
    bad(ctx, place, '形が違う', '要素は 名前と値の組で書いてください');
    return null;
  }
  checkKeys(ctx, place, el, ELEMENT_KEYS, ['id', '種類']);
  const label = typeof el.id === 'string' && ID_SHORT.test(el.id) ? `${place}(${el.id})` : place;
  if (has(el, 'id')) {
    if (typeof el.id !== 'string' || !ID_SHORT.test(el.id)) {
      bad(ctx, label, '形が違う', 'id は英数字 12 字までです');
    } else if (seenIds.has(el.id)) {
      bad(ctx, label, '重複', `id「${el.id}」が重なっています`);
    } else seenIds.add(el.id);
  }
  const kind = get(el, '種類');
  if (has(el, '種類') && !(typeof kind === 'string' && KINDS.has(kind))) {
    bad(ctx, label, '選べる物の外', `種類は ${KIND_LIST}のどれかです`);
    return null;
  }
  if (!KINDS.has(kind)) return null;
  if (has(el, '中身')) checkContent(ctx, `${label}/中身`, kind, el.中身);
  else if (kind !== 'box') bad(ctx, label, '足りない', '「中身」がありません');
  if (has(el, '見た目')) {
    const s = el.見た目;
    if (!isObj(s)) bad(ctx, `${label}/見た目`, '形が違う', '見た目は 幅ごとに書いてください');
    else {
      checkKeys(ctx, `${label}/見た目`, s, new Set(BREAKPOINTS));
      for (const bp of BREAKPOINTS) if (has(s, bp)) styleBlockInto(ctx, `${label}/見た目/${bp}`, s[bp], kind, bp);
    }
  }
  if (has(el, '動き')) checkMotion(ctx, `${label}/動き`, el.動き);
  if (has(el, 'まとめ') && !(el.まとめ === true && kind === 'box')) bad(ctx, `${label}/まとめ`, '形が違う', 'まとめは 箱にだけ true で書きます');
  if (has(el, '飛び先')) {
    if (typeof el.飛び先 !== 'string' || !ANCHOR.test(el.飛び先)) bad(ctx, `${label}/飛び先`, '形が違う', '飛び先の名前は、頭が英字で、英字・数字・-・_ の 32 字までです');
    else if (ctx.anchors) {
      if (ctx.anchors.has(el.飛び先)) bad(ctx, `${label}/飛び先`, '重複', `飛び先の名前「${el.飛び先}」が重なっています`);
      else ctx.anchors.add(el.飛び先);
    }
  }
  if (has(el, '子')) {
    if (!PARENT_KINDS.has(kind)) {
      bad(ctx, label, '部品に合わない', '子を持てるのは箱とフォームだけです');
      return null;
    }
    if (!Array.isArray(el.子)) {
      bad(ctx, `${label}/子`, '形が違う', '子は 並びで書いてください');
      return null;
    }
    return el.子;
  }
  return [];
}

// 1 ページの木。深さ・数は上限で止まる(とても深い・大きい物でも止まらずに終わる)
function checkTree(ctx, place, root) {
  const keepAnchors = ctx.anchors;
  ctx.anchors = new Set(); // 飛び先の名前は、木(ページ・作業スペースの物・部品)ごとに重ならない
  try { return checkTreeIn(ctx, place, root); } finally { ctx.anchors = keepAnchors; }
}
function checkTreeIn(ctx, place, root) {
  const seenIds = ctx.seenIds;
  let count = 0;
  let depthReported = false;
  let countReported = false;
  const stack = [{ el: root, depth: 1, place }];
  while (stack.length) {
    const { el, depth, place: here } = stack.pop();
    if (depth > LIMITS.深さ) {
      if (!depthReported) {
        depthReported = true;
        bad(ctx, here, '上限', `これ以上、中に入れられません(${LIMITS.深さ} 段まで)`);
      }
      continue;
    }
    if (++count > LIMITS.要素数) {
      if (!countReported) {
        countReported = true;
        bad(ctx, here, '上限', `1 ページに置けるのは ${LIMITS.要素数} 個までです`);
      }
      continue;
    }
    const kids = checkElementShape(ctx, here, el, seenIds);
    if (kids && kids.length) {
      // 数えすぎないように、上限+1 個より先は見ない
      const n = Math.min(kids.length, LIMITS.要素数 + 1);
      for (let i = n - 1; i >= 0; i--) stack.push({ el: kids[i], depth: depth + 1, place: `${here}/子[${i}]` });
      if (kids.length > n && !countReported) {
        countReported = true;
        bad(ctx, here, '上限', `1 ページに置けるのは ${LIMITS.要素数} 個までです`);
      }
    }
  }
}

function checkPages(ctx, pages) {
  if (!Array.isArray(pages)) {
    bad(ctx, 'ページ', '形が違う', 'ページは 並びで書いてください');
    return;
  }
  if (pages.length < 1) bad(ctx, 'ページ', '範囲外', 'ページは 1 枚以上必要です');
  if (pages.length > LIMITS.ページ数) {
    bad(ctx, 'ページ', '上限', `1 サイトのページは ${LIMITS.ページ数} 枚までです`);
  }
  const ids = new Set();
  const names = [];
  const n = Math.min(pages.length, LIMITS.ページ数 + 1);
  for (let i = 0; i < n; i++) {
    const pl = `ページ[${i}]`;
    const pg = pages[i];
    if (!isObj(pg)) {
      bad(ctx, pl, '形が違う', 'ページは 名前と値の組で書いてください');
      continue;
    }
    checkKeys(ctx, pl, pg, new Set(['id', 'ファイル名', '名前', '中身']), ['id', 'ファイル名', '名前', '中身']);
    if (has(pg, 'id')) {
      if (typeof pg.id !== 'string' || !ID_SHORT.test(pg.id)) bad(ctx, pl, '形が違う', 'ページの id は英数字 12 字までです');
      else if (ids.has(pg.id)) bad(ctx, pl, '重複', `ページの id「${pg.id}」が重なっています`);
      else ids.add(pg.id);
    }
    if (has(pg, '名前')) checkString(ctx, `${pl}/名前`, pg.名前, 'ページの名前', 1, LIMITS.名前字数);
    if (has(pg, 'ファイル名')) {
      const r = checkFileName(pg.ファイル名, { first: i === 0, others: names });
      if (!r.ok) bad(ctx, `${pl}/ファイル名`, r.コード, r.理由);
      if (typeof pg.ファイル名 === 'string') names.push(pg.ファイル名);
    }
    if (has(pg, '中身')) {
      if (isObj(pg.中身) && get(pg.中身, '種類') !== 'box') {
        bad(ctx, `${pl}/中身`, '部品に合わない', 'ページの一番外は箱にしてください');
      }
      checkTree(ctx, `${pl}/中身`, pg.中身);
    }
  }
}

function checkAssets(ctx, assets) {
  if (!Array.isArray(assets)) {
    bad(ctx, '絵', '形が違う', '絵は 並びで書いてください');
    return;
  }
  if (assets.length > LIMITS.絵の数) {
    bad(ctx, '絵', '上限', `絵は ${LIMITS.絵の数} 枚までです`);
    return;
  }
  const ids = new Set();
  let total = 0;
  assets.forEach((a, i) => {
    const pl = `絵[${i}]`;
    if (!isObj(a)) {
      bad(ctx, pl, '形が違う', '絵は 名前と値の組で書いてください');
      return;
    }
    const need = ['id', 'ファイル', '種類', '横', '縦', 'バイト', '元の名前', '隠す', '向き'];
    checkKeys(ctx, pl, a, new Set(need), need);
    if (has(a, 'id')) {
      if (typeof a.id !== 'string' || !ID_SHORT.test(a.id)) bad(ctx, pl, '形が違う', '絵の id は英数字 12 字までです');
      else if (ids.has(a.id)) bad(ctx, pl, '重複', `絵の id「${a.id}」が重なっています`);
      else ids.add(a.id);
    }
    const exts = typeof a.種類 === 'string' ? MIME_EXT.get(a.種類) : undefined;
    if (has(a, '種類') && !exts) bad(ctx, `${pl}/種類`, '選べる物の外', '使える絵は PNG・JPEG・WebP・GIF です');
    if (has(a, 'ファイル')) {
      const ok = typeof a.ファイル === 'string' && typeof a.id === 'string' && exts &&
        exts.some((e) => a.ファイル === `${a.id}.${e}`);
      if (!ok && exts) bad(ctx, `${pl}/ファイル`, '形が違う', '絵のファイル名は「絵の id.種類」の形です');
    }
    for (const k of ['横', '縦']) {
      if (has(a, k) && !inRange(a[k], [VIDEO_TYPES.includes(a.種類) ? 0 : 1, LIMITS.絵の縦横])) bad(ctx, `${pl}/${k}`, '範囲外', `絵の${k}は 1 から ${LIMITS.絵の縦横} の整数です`); // 動画は縦横を測らない(0)
    }
    if (has(a, 'バイト')) {
      if (!inRange(a.バイト, [0, LIMITS.絵1つ])) bad(ctx, `${pl}/バイト`, '範囲外', '絵が大きすぎます(10MB まで)');
      else if (a.隠す !== true) total += a.バイト;
    }
    if (has(a, '元の名前')) checkString(ctx, `${pl}/元の名前`, a.元の名前, '元の名前', 0, LIMITS.元の名前字数);
    if (has(a, '隠す') && typeof a.隠す !== 'boolean') bad(ctx, `${pl}/隠す`, '形が違う', '隠すは true か false です');
    if (has(a, '向き') && !inRange(a.向き, [1, 8])) bad(ctx, `${pl}/向き`, '範囲外', '向きは 1 から 8 です');
  });
  if (total > LIMITS.絵の合計) bad(ctx, '絵', '上限', '絵の合計が大きすぎます(200MB まで)');
}

function checkDate(ctx, place, v, name) {
  if (typeof v !== 'string' || v.length > 40 || !ISO.test(v) || Number.isNaN(Date.parse(v))) {
    bad(ctx, place, '日付', `${name}の日時の書き方が違います`);
  }
}

const SITE_KEYS = ['形の版', 'id', '名前', '作った日時', '保存した日時', '保存の番号', '幅', '境目', 'ページ', '絵'];
const SITE_KEYS_ALLOWED = new Set([...SITE_KEYS, '元のテンプレート', '作業スペース', '部品', '字の形']); // 字の形 = サイト全体の字の形(無くてよい。書き戻し 2 の 3 章)。 元のテンプレート・作業スペースは無くてよい(3-1・第 4 版 9-2)

// 作業スペース(第 4 版 9-2): ページの外に置いておく部品。書き出し・下見には入らない(render.mjs はページだけを描く)
export const WORKSPACE_LIMITS = Object.freeze({ 数: 50, 場所: [-20000, 20000], 幅: [10, 2000] });
const WS_ITEM_KEYS = ['要素', '左', '上', '幅'];
function checkWorkspace(ctx, list) {
  if (!Array.isArray(list)) return bad(ctx, '作業スペース', '形が違う', '作業スペースは 並びで書いてください');
  if (list.length > WORKSPACE_LIMITS.数) return bad(ctx, '作業スペース', '上限', `作業スペースに置けるのは ${WORKSPACE_LIMITS.数} 個までです`);
  const keep = ctx.seenIds;
  ctx.seenIds = new Set(); // id の重なりは作業スペースの中だけで見る(ページの id とは別の帳面)
  try {
    list.forEach((it, i) => {
      const pl = `作業スペース[${i}]`;
      if (!isObj(it)) return bad(ctx, pl, '形が違う', '作業スペースの物は 名前と値の組で書いてください');
      checkKeys(ctx, pl, it, new Set(WS_ITEM_KEYS), WS_ITEM_KEYS);
      for (const k of ['左', '上']) if (has(it, k) && !inRange(it[k], WORKSPACE_LIMITS.場所)) bad(ctx, `${pl}/${k}`, '範囲外', `作業スペースの${k}は ${WORKSPACE_LIMITS.場所[0]}〜${WORKSPACE_LIMITS.場所[1]} の整数です`);
      if (has(it, '幅') && !inRange(it.幅, WORKSPACE_LIMITS.幅)) bad(ctx, `${pl}/幅`, '範囲外', `作業スペースの幅は ${WORKSPACE_LIMITS.幅[0]}〜${WORKSPACE_LIMITS.幅[1]} の整数です`);
      if (has(it, '要素')) checkTree(ctx, `${pl}/要素`, it.要素);
    });
  } finally {
    ctx.seenIds = keep;
  }
}

// 保存した部品(第 4 版 11 章): そのサイトの中で何度でも置ける写し。書き出しには入らない
export const PARTS_LIMITS = Object.freeze({ 数: 50 }); // 名前の字数は LIMITS.名前字数
const PART_KEYS = ['id', '名前', '要素'];
function checkParts(ctx, list) {
  if (!Array.isArray(list)) return bad(ctx, '部品', '形が違う', '部品は 並びで書いてください');
  if (list.length > PARTS_LIMITS.数) return bad(ctx, '部品', '上限', `保存できる部品は ${PARTS_LIMITS.数} 個までです`);
  const keep = ctx.seenIds;
  const ids = new Set();
  try {
    list.forEach((it, i) => {
      const pl = `部品[${i}]`;
      if (!isObj(it)) return bad(ctx, pl, '形が違う', '部品は 名前と値の組で書いてください');
      checkKeys(ctx, pl, it, new Set(PART_KEYS), PART_KEYS);
      if (has(it, 'id')) {
        if (typeof it.id !== 'string' || !ID_SHORT.test(it.id)) bad(ctx, `${pl}/id`, '形が違う', 'id は英数字 12 字までです');
        else if (ids.has(it.id)) bad(ctx, `${pl}/id`, '重複', `部品の id「${it.id}」が重なっています`);
        else ids.add(it.id);
      }
      if (has(it, '名前')) checkString(ctx, `${pl}/名前`, it.名前, '部品の名前', 1, LIMITS.名前字数);
      ctx.seenIds = new Set(); // 部品の中の id は、部品ごとの帳面
      if (has(it, '要素')) checkTree(ctx, `${pl}/要素`, it.要素);
    });
  } finally {
    ctx.seenIds = keep;
  }
}

export function checkSite(site) {
  const ctx = makeCtx();
  ctx.seenIds = new Set();
  try {
    if (!isObj(site)) {
      bad(ctx, '', '形が違う', 'サイトの形ではありません');
      return finish(ctx);
    }
    // 知らない版は、ほかを見ずに止める(3-2)
    if (!has(site, '形の版')) {
      bad(ctx, '形の版', '足りない', '「形の版」がありません');
    } else if (!READABLE_VERSIONS.includes(site.形の版)) {
      bad(ctx, '形の版', '版', '新しい版の道具で作られたサイトです');
      return finish(ctx, { 新しい版: true });
    }
    checkKeys(ctx, '', site, SITE_KEYS_ALLOWED, SITE_KEYS);
    if (has(site, '元のテンプレート')) {
      const t = site.元のテンプレート;
      if (typeof t !== 'string' || t.length < 1 || t.length > LIMITS.テンプレートid字数 || !TEMPLATE_ID.test(t)) {
        bad(ctx, '元のテンプレート', '形が違う', '元のテンプレートは 英小文字・数字・「-」の 40 字までです');
      }
    }
    if (has(site, 'id') && !(typeof site.id === 'string' && ID12.test(site.id))) {
      bad(ctx, 'id', '形が違う', 'サイトの id は英小文字と数字 12 字です');
    }
    if (has(site, '名前')) checkString(ctx, '名前', site.名前, 'サイトの名前', 1, LIMITS.名前字数);
    if (has(site, '字の形') && !FONT_VALUES.includes(site.字の形)) bad(ctx, '字の形', '選べる物の外', 'サイト全体の字の形は決まった物から選んでください');
    if (has(site, '作った日時')) checkDate(ctx, '作った日時', site.作った日時, '作った');
    if (has(site, '保存した日時')) checkDate(ctx, '保存した日時', site.保存した日時, '保存した');
    if (has(site, '保存の番号') && !inRange(site.保存の番号, [0, LIMITS.保存の番号])) {
      bad(ctx, '保存の番号', '範囲外', '保存の番号は 0 以上の整数です');
    }
    const fixed = (key, want) => {
      if (!has(site, key)) return;
      const v = site[key];
      if (!isObj(v)) return bad(ctx, key, '形が違う', `${key}の形が違います`);
      checkKeys(ctx, key, v, new Set(Object.keys(want)), Object.keys(want));
      for (const [k, x] of Object.entries(want)) {
        if (has(v, k) && v[k] !== x) bad(ctx, `${key}/${k}`, '範囲外', `${key}の ${k} は ${x} です`);
      }
    };
    fixed('幅', { pc: 1280, tablet: 768, phone: 390 });
    fixed('境目', { tablet: 1023, phone: 767 });
    if (has(site, 'ページ')) checkPages(ctx, site.ページ);
    if (has(site, '絵')) checkAssets(ctx, site.絵);
    if (has(site, '作業スペース')) checkWorkspace(ctx, site.作業スペース);
    if (has(site, '部品')) checkParts(ctx, site.部品);
  } catch {
    bad(ctx, '', '確かめられない', '確かめている途中で問題が起きました');
  }
  return finish(ctx);
}

// ---------- 版(書き戻し 2 の 10-4) ----------
// 新しい項目 = 前の版の工房が「知らない名前」か「知らない値」で断る物。
//   見た目の「形」(値が「四角」でも、名前があれば数える: 前の版の工房は名前そのものを知らないため)
//   見た目の「字の形」の新しい値(工房に入れた字の id。今までの 4 つは数えない)
//   サイト全体の「字の形」(値が今までの 4 つでも、名前があれば数える)
const NEW_STYLE_NAMES = ['形'];
function elementUsesNew(el) {
  const v = el.見た目;
  if (!isObj(v)) return false;
  for (const bp of BREAKPOINTS) {
    const b = v[bp];
    if (isObj(b) && NEW_STYLE_NAMES.some((n) => has(b, n))) return true;
    if (isObj(b) && has(b, '字の形') && FONT_BY_ID.has(b.字の形)) return true;
  }
  return false;
}
// ページ・作業スペース・保存した部品の全部を見る(どれも site.json に入り、前の版の工房が読むため)
export function usesNewItems(site) {
  try {
    if (!isObj(site)) return false;
    let hit = has(site, '字の形');
    const look = (root) => { if (!hit) walkElements(root, (el) => { if (!hit && elementUsesNew(el)) hit = true; }); };
    if (Array.isArray(site.ページ)) for (const p of site.ページ) if (isObj(p)) look(p.中身);
    for (const key of ['作業スペース', '部品']) {
      if (Array.isArray(site[key])) for (const it of site[key]) if (isObj(it)) look(it.要素);
    }
    return hit;
  } catch {
    return false;
  }
}
export function formatVersionFor(site) {
  return usesNewItems(site) ? NEW_ITEMS_VERSION : FORMAT_VERSION;
}
// 版を合わせた写しを返す(元は書きかえない。同じなら元のまま)。知らない新しい版(4 から)は触らない。
//   raise=true : 画面が保存する時。版 1・2・3 と版なしを、使っていれば 3・いなければ 2 にする
//   raise=false: サーバー・ネット版が受ける時。使っていれば 3・使っていない版 3 は 2。ほか(版 1・版なし・形が違う物)はそのまま(確かめが断る)
export function stampFormatVersion(site, { raise = true } = {}) {
  if (!isObj(site)) return site;
  const v = site.形の版;
  if (isInt(v) && v > NEWEST_FORMAT_VERSION) return site;
  let want = v;
  if (usesNewItems(site)) want = NEW_ITEMS_VERSION;
  else if (raise || v === NEW_ITEMS_VERSION) want = FORMAT_VERSION;
  if (want === v) return site;
  return { ...site, 形の版: want };
}

// ---------- 作る小さな関数 ----------

export function newId() {
  const abc = 'abcdefghijklmnopqrstuvwxyz0123456789';
  const buf = new Uint8Array(12);
  const c = globalThis.crypto;
  if (c && typeof c.getRandomValues === 'function') c.getRandomValues(buf);
  else for (let i = 0; i < 12; i++) buf[i] = Math.floor(Math.random() * 256);
  let s = '';
  for (let i = 0; i < 12; i++) s += abc[buf[i] % abc.length];
  return s;
}

export function walkElements(root, fn) {
  const stack = [{ el: root, depth: 1 }];
  let count = 0;
  while (stack.length) {
    const { el, depth } = stack.pop();
    if (depth > LIMITS.深さ || ++count > LIMITS.要素数 * (LIMITS.ページ数 + 1)) continue;
    if (!isObj(el)) continue;
    fn(el, depth);
    if (Array.isArray(el.子)) for (let i = el.子.length - 1; i >= 0; i--) stack.push({ el: el.子[i], depth: depth + 1 });
  }
}

function nextNumbered(prefix, used) {
  let n = 1;
  while (used.has(`${prefix}${n}`)) n++;
  return `${prefix}${n}`;
}

export function newElement(site, 種類) {
  if (!KINDS.has(種類)) throw new Error('部品の種類が分かりません');
  const used = new Set();
  if (site && Array.isArray(site.ページ)) site.ページ.forEach((p) => p && walkElements(p.中身, (el) => typeof el.id === 'string' && used.add(el.id)));
  const id = nextNumbered('e', used);
  if (種類 === 'box') return { id, 種類, 中身: {}, 子: [] };
  if (種類 === 'text') return { id, 種類, 中身: { 字: '文字を入れてください', 見出しの段: 'p' } };
  if (種類 === 'button') return { id, 種類, 中身: { 字: 'ボタン' } };
  if (種類 === 'qa') return { id, 種類, 中身: { 問い: '', 答え: '' } };
  if (種類 === 'kit') return { id, 種類, 中身: { 型: [...KIT_TYPES.keys()][0], 値: {} } };
  if (種類 === 'video') return { id, 種類, 中身: { 動画: '', 絵: '', 説明: '', ボタン: true } };
  if (種類 === 'form') return { id, 種類, 中身: {}, 子: [] };
  if (種類 === 'field') return { id, 種類, 中身: { 型: '入力', 項目名: 'お名前' } };
  return { id, 種類, 中身: { 絵: 'a1', 説明: '' } };
}

export function newPage(site, { ファイル名, 名前 } = {}) {
  const pages = site && Array.isArray(site.ページ) ? site.ページ : [];
  const id = nextNumbered('p', new Set(pages.map((p) => p && p.id)));
  const used = new Set();
  pages.forEach((p) => p && walkElements(p.中身, (el) => typeof el.id === 'string' && used.add(el.id)));
  const first = pages.length === 0;
  return {
    id,
    ファイル名: first ? 'index' : ファイル名 || `page${pages.length + 1}`,
    名前: 名前 || (first ? 'トップ' : `ページ${pages.length + 1}`),
    中身: { id: nextNumbered('e', used), 種類: 'box', 中身: {}, 子: [] },
  };
}

export function newSite(名前 = '新しいサイト', { id, now } = {}) {
  const t = now || new Date().toISOString();
  const site = {
    形の版: FORMAT_VERSION,
    id: id || newId(),
    名前,
    作った日時: t,
    保存した日時: t,
    保存の番号: 1,
    幅: { pc: 1280, tablet: 768, phone: 390 },
    境目: { tablet: 1023, phone: 767 },
    ページ: [],
    絵: [],
  };
  site.ページ.push(newPage(site));
  return site;
}
