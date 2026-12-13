// 第 4 版 11 章: できている部品(動画・フォーム・トグル)と、動画の撮影情報を外す芯の試験
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { detectType, stripMeta, detectVideo, stripVideo } from '../public/core/strip-meta.mjs';
import { checkImage } from '../public/core/image-core.mjs';
import { newSite, checkSite } from '../public/shared/model.mjs';
import { renderSite, renderPage, CSP_TEXT, CSP_TEXT_VIDEO } from '../public/shared/render.mjs';

const enc = (s) => new TextEncoder().encode(s);
const be32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const box = (type, body) => Uint8Array.from([...be32(8 + body.length), ...enc(type), ...body]);
const cat = (...a) => { const out = new Uint8Array(a.reduce((s, x) => s + x.length, 0)); let o = 0; for (const x of a) { out.set(x, o); o += x.length; } return out; };
const SECRET = [...enc('+35.6895+139.6917/ GPS-SECRET')];
const zeros = (n) => new Array(n).fill(0);
const TIME = [0, 0, 0, 0, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88]; // 版 0・作った日時・変えた日時
const hdlr = (t) => box('hdlr', [0, 0, 0, 0, 0, 0, 0, 0, ...enc(t), ...zeros(12), 0]);
function mp4({ brand = 'isom', handler = 'vide', extra = [] } = {}) {
  const udta = box('udta', [...box('\xA9xyz', SECRET)]);
  const mdia = box('mdia', [...box('mdhd', [...TIME, ...zeros(8)]), ...hdlr(handler)]);
  const trak = box('trak', [...box('tkhd', [...TIME, ...zeros(8)]), ...mdia, ...box('udta', [...box('\xA9mak', [...enc('PHONE-SECRET')])])]);
  const meta = box('meta', [0, 0, 0, 0, ...box('keys', [...enc('META-SECRET')])]);
  return cat(box('ftyp', [...enc(brand), 0, 0, 2, 0]), box('moov', [...box('mvhd', [...TIME, ...zeros(8)]), ...trak, ...udta, ...meta]), ...extra, box('mdat', [9, 9, 9, 9]));
}
// webm: EBML の頭(DocType)・Segment(Info{DateUTC・Title}・Tags・Attachments・Cluster)
const el = (id, body) => [...id, 0x80 | body.length, ...body];
function webm({ doc = 'webm', unknownCluster = false, tagsAfter = false } = {}) {
  const ebml = el([0x1A, 0x45, 0xDF, 0xA3], el([0x42, 0x82], [...enc(doc)]));
  const info = el([0x15, 0x49, 0xA9, 0x66], [...el([0x2A, 0xD7, 0xB1], [0x0F, 0x42, 0x40]), ...el([0x44, 0x61], [1, 2, 3, 4, 5, 6, 7, 8]), ...el([0x7B, 0xA9], [...enc('TITLE-SECRET')])]);
  const tags = el([0x12, 0x54, 0xC3, 0x67], el([0x73, 0x73], [...enc('GPS-SECRET-TAGS')]));
  const att = el([0x19, 0x41, 0xA4, 0x69], el([0x61, 0xA7], [...enc('COVER-SECRET')]));
  if (unknownCluster) {
    const seg = [...info, 0x1F, 0x43, 0xB6, 0x75, 0xFF, 0xE7, 0x81, 0x00, ...(tagsAfter ? tags : [])];
    return Uint8Array.from([...ebml, 0x18, 0x53, 0x80, 0x67, 0xFF, ...seg]);
  }
  const seg = [...info, ...tags, ...att];
  return Uint8Array.from([...ebml, 0x18, 0x53, 0x80, 0x67, 0x40, seg.length, ...seg]);
}
const has = (b, s) => Buffer.from(b).includes(Buffer.from(s));

test('V1 mp4: 頭で見分け、いちばん上・moov・trak の udta・meta・uuid を free にして 0 で埋める・作った日時を 0 に・長さは同じ・元は変えない', () => {
  const src = mp4({ extra: [box('uuid', [...zeros(16), ...enc('XMP-SECRET pc-user-name')])] });
  const before = Uint8Array.from(src);
  assert.equal(detectVideo(src), 'mp4');
  assert.equal(detectType(src), 'mp4');
  const r = stripVideo(src);
  assert.equal(r.ok, true, r.message);
  assert.equal(r.removed, 4);
  assert.equal(r.data.length, src.length);
  for (const sec of ['GPS-SECRET', 'PHONE-SECRET', 'META-SECRET', 'XMP-SECRET']) assert.ok(!has(r.data, sec), sec);
  assert.ok(!Buffer.from(r.data).includes(Buffer.from([0x11, 0x22, 0x33, 0x44])), '作った日時が残らない');
  assert.ok(has(r.data, 'mdat') && has(r.data, 'mvhd') && has(r.data, 'vide'));
  assert.deepEqual(src, before, '元のバイトは変えない');
  const m = stripMeta(src);
  assert.equal(m.ok, true);
  assert.equal(m.type, 'video/mp4');
});

test('V1b mp4: 位置を中身に持つトラック(meta・gpmd・camm)と、mov・HEIC の型は受け取らない・64 ビットの長さの箱も読める', () => {
  for (const h of ['meta', 'gpmd', 'camm']) assert.equal(stripVideo(mp4({ handler: h })).ok, false, h);
  for (const br of ['qt  ', 'heic', 'avif', '3gp4']) assert.equal(stripVideo(mp4({ brand: br })).ok, false, br);
  const big = Uint8Array.from([0, 0, 0, 1, ...enc('free'), 0, 0, 0, 0, 0, 0, 0, 20, 1, 2, 3, 4]);
  assert.equal(stripVideo(cat(mp4(), big)).ok, true, '長さ 1(64 ビット)の箱');
});

test('V2 webm: Tags・Attachments を同じ長さの Void にし、Info の DateUTC・Title も外す・mkv は受け取らない', () => {
  const src = webm();
  assert.equal(detectVideo(src), 'webm');
  const r = stripVideo(src);
  assert.equal(r.ok, true, r.message);
  assert.equal(r.removed, 4);
  assert.equal(r.data.length, src.length);
  for (const sec of ['GPS-SECRET', 'COVER-SECRET', 'TITLE-SECRET']) assert.ok(!has(r.data, sec), sec);
  assert.ok(!Buffer.from(r.data).includes(Buffer.from([1, 2, 3, 4, 5, 6, 7, 8])), '作った日時が残らない');
  assert.equal(stripVideo(webm({ doc: 'matroska' })).ok, false, 'mkv');
});

test('V2b webm: 長さの無い Cluster の後ろに Tags があれば受け取らない(無ければ受け取る)', () => {
  assert.equal(stripVideo(webm({ unknownCluster: true })).ok, true);
  assert.equal(stripVideo(webm({ unknownCluster: true, tagsAfter: true })).ok, false);
});

test('V3 壊れた動画・動画でない物は断る(撮影情報を残したまま受け取らない)', () => {
  const bad = mp4();
  bad[3] = 0xFF; // ftyp の長さを壊す
  assert.equal(stripVideo(bad).ok, false);
  assert.equal(stripVideo(enc('hello world, not a video')).ok, false);
  assert.equal(detectVideo(enc('<svg></svg>xxxxxxxx')), null);
});

test('V4 checkImage は動画を受け取る(10MB まで・a1.mp4)・大きすぎる物は断る', () => {
  const r = checkImage({ bytes: mp4(), originalName: 'clip.mp4' });
  assert.equal(r.ok, true);
  assert.equal(r.record.ファイル, 'a1.mp4');
  assert.equal(r.record.種類, 'video/mp4');
  assert.ok(!has(r.data, 'GPS-SECRET'));
  const big = new Uint8Array(10 * 1024 * 1024 + 1);
  big.set(mp4());
  assert.equal(checkImage({ bytes: big }).ok, false);
});

// ---------- 書き出し ----------
function site(kids, assets = []) {
  const s = newSite('t');
  s.絵 = assets;
  s.ページ[0].中身.子 = [{ id: 'h1x', 種類: 'text', 中身: { 字: '見出し', 見出しの段: 'h1' } }, ...kids];
  return s;
}
const VID = { id: 'a1', ファイル: 'a1.mp4', 種類: 'video/mp4', 横: 0, 縦: 0, バイト: 10, 元の名前: 'c.mp4', 隠す: false, 向き: 1 };

test('V5 動画: video の属性・自動再生は音を消す・動画を使うページだけ media-src を足す・ほかのページの札は今のまま', () => {
  const s = site([{ id: 'v1', 種類: 'video', 中身: { 動画: 'a1', 絵: '', 説明: '紹介', ボタン: true, 自動再生: true, くり返し: true, 小窓禁止: true, はめ方: 'contain' } }], [VID]);
  assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors));
  const r = renderSite(s);
  const html = r.files['index.html'];
  assert.ok(html.includes(`content="${CSP_TEXT_VIDEO}"`));
  assert.ok(CSP_TEXT_VIDEO.includes("media-src 'self'") && !CSP_TEXT.includes('media-src'));
  assert.ok(/<video class="vid-v" src="img\/a1.mp4" preload="metadata" autoplay muted loop playsinline disablepictureinpicture aria-label="紹介"><\/video>/.test(html), html);
  assert.ok(html.includes('<script src="kits/video.js" defer></script>'));
  assert.ok(r.files['style.css'].includes('.vid-b{'));
  const canvas = renderPage(s, s.ページ[0].id, { mode: 'canvas' }).html;
  assert.equal(/<video|<form|<input/.test(canvas), false, '編集の窓には入れない');
  const plain = renderSite(site([]));
  assert.ok(!plain.files['index.html'].includes('media-src'));
  assert.ok(!plain.files['style.css'].includes('.vid') && !plain.files['style.css'].includes('.fld'), '使わないサイトの CSS は今のまま');
});

test('F1 フォーム: novalidate・送らない(action なし・札は form-action none)・必須の印と知らせ・送信後の文・JS は form', () => {
  const f = { id: 'f1', 種類: 'form', 中身: { 送信後の文: 'ありがとう' }, 子: [
    { id: 'i1', 種類: 'field', 中身: { 型: '入力', 項目名: 'お名前', 必須: true, うすい字: '山田', 入力の種類: 'メール' } },
    { id: 'i2', 種類: 'field', 中身: { 型: '文章', 項目名: '内容' } },
    { id: 'i3', 種類: 'field', 中身: { 型: '選ぶ', 項目名: '種類', 選択肢: ['A', 'B'], うすい字: '選んでください' } },
    { id: 'i4', 種類: 'field', 中身: { 型: 'ひとつ', 項目名: '色', 選択肢: ['赤', '青'], 必須: true } },
    { id: 'i5', 種類: 'field', 中身: { 型: 'いくつでも', 項目名: '曜日', 選択肢: ['月', '火'] } },
    { id: 'i6', 種類: 'field', 中身: { 型: '確認', 項目名: '同意する', 必須: true } },
    { id: 'i7', 種類: 'field', 中身: { 型: 'ファイル', 項目名: '添付', 字: 'ファイルを選ぶ' } },
    { id: 'i8', 種類: 'field', 中身: { 型: 'パスワード', 項目名: '合言葉' } },
    { id: 'i9', 種類: 'field', 中身: { 型: '送信', 字: '送る' } },
  ] };
  const s = site([f, { id: 'm1', 種類: 'field', 中身: { 型: 'メール', アドレス: 'shop@example.com' } }]);
  assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors));
  const r = renderSite(s);
  const h = r.files['index.html'];
  assert.ok(h.includes('<form class="e-f1 box form" novalidate data-k-form="1">') || /<form class="[^"]*box form"[^>]*novalidate data-k-form="1"/.test(h), h);
  assert.equal(/<form[^>]*action=/.test(h), false);
  assert.ok(h.includes("form-action 'none'"));
  assert.ok(h.includes('type="email"') && h.includes('placeholder="山田"') && h.includes('required aria-required="true"'));
  assert.ok(h.includes('<textarea') && h.includes('<select') && h.includes('<option value="">選んでください</option>'));
  assert.ok(h.includes('type="radio"') && h.includes('<fieldset') && h.includes('<legend'));
  assert.ok(h.includes('type="file"') && h.includes('type="password"') && h.includes('<button type="submit"'));
  assert.ok(h.includes('<p class="k-form-msg" role="status" hidden>ありがとう</p>'));
  assert.ok(h.includes('href="mailto:shop@example.com"'));
  assert.ok(h.includes('<script src="kits/form.js" defer></script>'));
  assert.equal(r.知らせ.some((w) => w.コード === 'フォームの外'), false);
  // フォームの外のパーツは知らせる(メールの置き場と検索は外でもよい)
  const out = renderSite(site([{ id: 'x1', 種類: 'field', 中身: { 型: '入力', 項目名: 'a' } }]));
  assert.equal(out.知らせ.some((w) => w.コード === 'フォームの外'), true);
  assert.equal(renderSite(site([{ id: 'x2', 種類: 'field', 中身: { 型: '検索', 項目名: 'a' } }])).知らせ.some((w) => w.コード === 'フォームの外'), false, '検索は外でよい');
  const deep = { id: 'f9', 種類: 'form', 中身: {}, 子: [{ id: 'bx', 種類: 'box', 中身: {}, 子: [{ id: 'x3', 種類: 'field', 中身: { 型: '入力', 項目名: 'a' } }] }] };
  assert.equal(renderSite(site([deep])).知らせ.some((w) => w.コード === 'フォームの外'), false, '箱の奥でもフォームの中');
});

test('F4 フォームの中の h1・動き・動画は、ページと同じに数える(写した ctx に閉じこめない)', () => {
  const s = site([{ id: 'f1', 種類: 'form', 中身: {}, 子: [
    { id: 'h2x', 種類: 'text', 中身: { 字: 'もう 1 つの h1', 見出しの段: 'h1' } },
    { id: 'm1', 種類: 'text', 中身: { 字: '出る' }, 動き: { 出てくる: '下から' } },
    { id: 'v1', 種類: 'video', 中身: { 動画: 'a1', ボタン: true } },
  ] }], [VID]);
  const c = checkSite(s);
  assert.equal(c.ok, true, JSON.stringify(c.errors));
  const r = renderPage(s, s.ページ[0].id);
  assert.equal(r.動きあり, true, '動き');
  assert.ok(r.知らせ.some((w) => w.コード === 'h1が多い'), 'h1 を数える');
  assert.ok(r.html.includes(CSP_TEXT_VIDEO), '動画の札');
});

test('V6 自動再生で、ボタンもプレーヤーも外した動画にも、止めるボタンを出す(N8)', () => {
  const s = site([{ id: 'v1', 種類: 'video', 中身: { 動画: 'a1', ボタン: false, プレーヤー: false, 自動再生: true, くり返し: true } }], [VID]);
  const h = renderSite(s).files['index.html'];
  assert.ok(h.includes('class="vid-b"') && h.includes('kits/video.js'), h);
  const quiet = renderSite(site([{ id: 'v1', 種類: 'video', 中身: { 動画: 'a1', ボタン: false, プレーヤー: true, 自動再生: true } }], [VID])).files['index.html'];
  assert.ok(!quiet.includes('class="vid-b"'), 'プレーヤーがあれば、ボタンを外せる');
});

test('M1 メールのアドレスの @ より前に ? & = % # は入れない(mailto に CC・本文を足させない)', () => {
  for (const bad of ['info?bcc=x@example.com', 'a&b@example.com', 'a%40@example.com', 'a#b@example.com']) {
    const s = site([{ id: 'm1', 種類: 'field', 中身: { 型: 'メール', アドレス: bad } }]);
    assert.equal(checkSite(s).ok, false, bad);
  }
  assert.equal(checkSite(site([{ id: 'm1', 種類: 'field', 中身: { 型: 'メール', アドレス: 'shop.info+a@example.co.jp' } }])).ok, true);
});

test('F2 kits の JS 5 本(form・video・toggle・marquee・carousel): 外へ通信しない・innerHTML・eval を使わない・8KB(バイト)以内・コードに日本語なし', () => {
  for (const n of ['form', 'video', 'toggle', 'marquee', 'carousel']) {
    const raw = fs.readFileSync(new URL(`../public/kits/${n}.js`, import.meta.url), 'utf8');
    const js = raw.split('\n').map((l) => l.replace(/(^|[^:'\\])\/\/.*$/, '$1')).join('\n'); // 書きつけ(//)を外して見る
    assert.ok(Buffer.byteLength(raw, 'utf8') <= 8192, n); // 書き出しはバイトで見る(export-core)
    assert.equal(/fetch\(|XMLHttpRequest|sendBeacon|WebSocket|innerHTML|eval\(|new Function/.test(js), false, n);
    assert.equal(/[^\x00-\x7F]/.test(js), false, `${n}: コードに日本語を書かない`);
  }
  const form = fs.readFileSync(new URL('../public/kits/form.js', import.meta.url), 'utf8');
  for (const line of ["f.addEventListener('submit', function (e) { e.preventDefault(); check(); });", "f.addEventListener('click', function (e) {", "f.addEventListener('keydown', function (e) { if (e.key === 'Enter'"]) assert.ok(form.includes(line), line); // B-52: 下見の窓では submit が来ない
  const mq = fs.readFileSync(new URL('../public/kits/marquee.js', import.meta.url), 'utf8').split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, '')).join('\n');
  assert.equal((mq.match(/is-loop/g) || []).length, 1, '.is-loop を付ける所は 1 つだけ(止めるボタンを付ける関数の中)');
  const fnStart = mq.indexOf('function pauseBtn(');
  const add = mq.indexOf("classList.add('is-loop')");
  assert.ok(fnStart >= 0 && mq.indexOf('box.appendChild(b)', fnStart) > fnStart && mq.indexOf('box.appendChild(b)', fnStart) < add, 'ボタンを足してから .is-loop'); // N8
});

test('T1 トグル: 箱の中身を .k-tg で包む・開き方の値は data- 属性・編集の窓では包まない', () => {
  const box = { id: 'b1', 種類: 'box', 中身: {}, 見た目: { pc: { ひらく: '乗せる', 初めに開く: 'はい', 外で閉じる: 'はい', ひらく速さ: '速い' } }, 子: [
    { id: 't1', 種類: 'text', 中身: { 字: '開く' } }, { id: 't2', 種類: 'text', 中身: { 字: '中身' } }] };
  const s = site([box]);
  assert.equal(checkSite(s).ok, true, JSON.stringify(checkSite(s).errors));
  const r = renderSite(s);
  assert.ok(r.files['index.html'].includes('<div class="k-tg" data-hover="1" data-open="1">'), '乗せる時は外で閉じるを付けない');
  assert.ok(r.files['index.html'].includes('kits/toggle.js'));
  assert.ok(r.files['style.css'].includes('rotate(225deg)') && r.files['style.css'].includes('150ms'));
  assert.equal(renderPage(s, s.ページ[0].id, { mode: 'canvas' }).html.includes('k-tg'), false);
});

test('F3 画面の JS の K の表に、同じ名前が 2 つ無い(後ろの値が前を消す。B-49: auto を 2 回書いて「中身に合わせる」が消えた)', () => {
  const dir = new URL('../public/v4/', import.meta.url);
  let seen = 0;
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.js') || x.endsWith('.mjs'))) {
    const src = fs.readFileSync(new URL(f, dir), 'utf8');
    const m = /\nconst K = \{\n([\s\S]*?)\n\};/.exec(src);
    if (!m) continue;
    seen++;
    const body = m[1].split('\n').map((l) => l.replace(/(^|\s)\/\/.*$/, '')).join('\n'); // 書きつけを外す
    const names = [...body.matchAll(/(?:^|[{,]|\s)([A-Za-z_][A-Za-z0-9_]*)\s*:\s*['"`0-9[{]/gm)].map((x) => x[1]);
    const dup = names.filter((n, i) => names.indexOf(n) !== i);
    assert.deepEqual(dup, [], `${f}: ${dup.join(',')}`);
  }
  assert.ok(seen >= 10, `K の表を見たファイル ${seen}`);
});
