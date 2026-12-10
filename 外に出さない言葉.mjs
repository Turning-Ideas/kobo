// 外に出さない言葉(置き場へ移す.mjs・ネット用に作る.mjs・ネット用を確かめる.mjs と、その試験が使う)。
// 置き場は公開になるかもしれないので、言葉そのものはこのファイルにも書かない。字の番号と、さかさの字から作る。
// 足す時: 字の番号(0x…)か、さかさの字で足し、tests/oki-ba.test.mjs の OK-6 で数をそろえる。
const s = (...c) => String.fromCharCode(...c);
const rev = (t) => [...t].reverse().join('');

export const W = Object.freeze({
  name: s(0x552f), // 持ち主の名前の 1 字
  co: rev('ynapmoc'), // 会社のフォルダの名前
  office: s(0x79d8, 0x66f8, 0x5ba4), // 差配の部屋の名前
  checker: s(0x70b9, 0x691c, 0x54e1), // 点検の役の名前
  namePart: rev('iuy'), // 名前の一部
  pcUser: rev('85iuy'), // PC の利用者名
  account: rev('192bal'), // GitHub のアカウント名
  downloads: rev('sdaolnwoD'), // PC の道
  works: s(0x6210, 0x679c, 0x7269), // 会社のフォルダの中の道
  mail: '@' + rev('moc.liamg'), // メールの形
});

export const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const re = (t, flags = '') => new RegExp(esc(t), flags);
