// public/v4/font-samples.mjs : 字の形の一覧の「見本」に使う字の枚の表(設計書 第 4 版 書き戻し 2 の 10-3・10-6 の Z5)
// 一覧を開いた時に読むのは、ここに書いた枚だけ(見本の字が入った枚。合計 1MB 以内)。face.json(字ごとに約 0.2MB)は、一覧では読まない。
// 表の形: 字の id -> [[ファイルの名前, その枚から使う字の範囲], …]。範囲は、face.json のその枚の範囲の中だけ(見本の字の分)。
// 名簿(public/fonts/)を変えたら、ここも直す。tests/z5-font-list.test.mjs が、face.json と突き合わせる(枚がある・太さ 400・範囲の中・見本の字を全部ふくむ・合計の大きさ)。
// 守る事: JS に日本語を直接書かない(コメントは可)。日本語の見本の字は words.mjs の NAMES.fnSample。

// 欧文の字の見本(ASCII だけ)と、日本語の見本のうしろに足す欧文
export const SAMPLE_EN = 'Abc Design 123';
export const SAMPLE_TAIL = ' Abc';

// 日本語の 5 つは、配られた分け方が同じ(枚の番号が同じ)。098=永 / 105=遠 / 119=ひらがな / latin=欧文
const JA = Object.freeze([
  Object.freeze(['400-098.woff2', 'U+6C38']),
  Object.freeze(['400-105.woff2', 'U+9060']),
  Object.freeze(['400-119.woff2', 'U+3042, U+3044, U+3046']),
  Object.freeze(['400-latin.woff2', 'U+20-7E']),
]);
const EN = Object.freeze([Object.freeze(['v-latin.woff2', 'U+20-7E'])]);

export const SAMPLE_FILES = Object.freeze({
  'zen-kaku-gothic-new': JA,
  'zen-maru-gothic': JA,
  'zen-old-mincho': JA,
  'yusei-magic': JA,
  'dela-gothic-one': JA,
  inter: EN,
  montserrat: EN,
});

// 見本の字の名前(工房の画面の中だけで使う名前。サイトの字の名前とは別にする=見本は一部の字だけのため)
export const sampleFamily = (id) => `v4s-${id}`;
// 上限(1 枚・合計)。これを越える返事は使わない
export const SAMPLE_MAX_ONE = 200 * 1024;
export const SAMPLE_MAX_ALL = 1024 * 1024;
