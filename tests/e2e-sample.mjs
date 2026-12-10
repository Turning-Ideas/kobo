// 通しの確かめ(e2e.test.mjs と e2e-export-browser.mjs)が一緒に使う部品。試験ではない(*.test.mjs でも *-browser.mjs でもない)。
// 見本のサイト(3 ページ・絵 3 つ・動き・ずらし・ページどうしと箱へのリンク)を、サーバーの口だけで作る。
// 127.0.0.1 の中だけで通信する。ファイルは消さない。
import http from 'node:http';
import zlib from 'node:zlib';

// ---- 本物の PNG(撮影情報つき。保存の時に外れる事も見られるように tEXt を 1 つ入れる) ----
const CRC_T = (() => { const t = []; for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t.push(c >>> 0); } return t; })();
const crc = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC_T[(c ^ x) & 0xFF] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
const chunk = (type, data) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const c = Buffer.alloc(4); c.writeUInt32BE(crc(body));
  return Buffer.concat([len, body, c]);
};
export function makePng(w, h, i = 0) {
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const o = y * (w * 3 + 1) + 1 + x * 3;
    raw[o] = (x * 255 / w + i * 60) % 256; raw[o + 1] = (y * 255 / h) % 256; raw[o + 2] = (i * 90) % 256;
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]), chunk('IHDR', ihdr),
    chunk('tEXt', Buffer.from('Location\0GPSLatitude 35.68', 'latin1')),
    chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---- サーバーの口を呼ぶ(書きかえる頼みは、自分と同じ出どころの印つき) ----
export function call(port, method, path, { json, body, headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const p = path.replace(/[^\x21-\x7e]/g, (c) => encodeURIComponent(c));
    const data = json !== undefined ? Buffer.from(JSON.stringify(json)) : body;
    const h = { Host: `127.0.0.1:${port}`, ...headers };
    if (method === 'POST') { h.Origin = `http://127.0.0.1:${port}`; h['Sec-Fetch-Site'] = 'same-origin'; }
    if (json !== undefined) h['Content-Type'] = 'application/json';
    const r = http.request({ host: '127.0.0.1', port, method, path: p, headers: h }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        let j = null;
        try { j = JSON.parse(buf.toString('utf8')); } catch { /* 字ではない */ }
        resolve({ status: res.statusCode, headers: res.headers, buf, json: j });
      });
    });
    r.on('error', reject);
    if (data) r.write(data);
    r.end();
  });
}

const T = (id, 字, 段 = 'p', extra = {}) => ({ id, 種類: 'text', 中身: { 字, 見出しの段: 段 }, ...extra });
const BOX = (id, 子, extra = {}) => ({ id, 種類: 'box', 中身: {}, 子, ...extra });
const IMG = (id, 絵, 説明, extra = {}) => ({ id, 種類: 'image', 中身: { 絵, 説明 }, 見た目: { pc: { 幅: 300 } }, ...extra });
const BTN = (id, 字, リンク) => ({ id, 種類: 'button', 中身: { 字, リンク } });
const COL = { 見た目: { pc: { 並び: '縦', すき間: 16, 内余白: [24, 24, 24, 24], 背景: '#FFFFFF' } } };

// 見本の中身(サイトの形)。絵の id を 3 つ渡す
export function sampleBody(a) {
  return {
    ページ: [
      { 中身: BOX('e1', [
        T('e2', 'ようこそ', 'h1', { 動き: { 出てくる: '下から' } }),
        IMG('e3', a[0], '店の外', { 動き: { 出てくる: 'ふわっと' } }),
        BTN('e4', 'メニューを見る', { ページ: 'p2' }),
        BTN('e5', 'アクセスへ', { ページ: 'p3' }),
        BTN('e6', '地図の箱へ', { 箱: 'map' }),
        BOX('e19', [T('e0', '下へ')], { 見た目: { pc: { 高さ: 700 } } }), // 画面の下に「出てくる」物を置くための余白
        T('e7', '左から出てきます', 'p', { 動き: { 出てくる: '左から' } }),
        T('e8', '右から出てきます', 'p', { 動き: { 出てくる: '右から' } }),
        T('e9', '大きくなって出てきます', 'p', { 動き: { 出てくる: '大きくなる' } }),
        // ずらした物に「出てくる」をつける(U17-5)
        T('e10', 'ずらした字です', 'p', { 見た目: { pc: { ずらす: { 横: -24, 縦: 12, 重なり: 1 } } }, 動き: { 出てくる: '下から' } }),
        T('e18', 'ふわっと出てきます', 'p', { 動き: { 出てくる: 'ふわっと' } }),
        BOX('e11', [T('e12', '余白の箱')], { 見た目: { pc: { 高さ: 700 } } }),
        T('e13', 'ゆっくり上へ動きます', 'p', { 動き: { スクロール: 'ゆっくり上へ' } }),
        T('e14', 'ゆっくり下へ動きます', 'p', { 動き: { スクロール: 'ゆっくり下へ' } }),
        T('e15', 'うすくなります', 'p', { 動き: { スクロール: 'うすくなる' } }),
        BOX('e16', [T('e17', '最後の箱')], { 見た目: { pc: { 高さ: 500 } } }),
      ], COL) },
      { id: 'p2', ファイル名: 'menu', 名前: 'メニュー', 中身: BOX('e20', [
        T('e21', 'メニュー', 'h1'),
        IMG('e22', a[1], 'コーヒー'),
        BTN('e23', 'トップへ', { ページ: 'p1' }),
        BTN('e24', 'トップの箱へ', { 箱: 'e1' }),
      ], COL) },
      { id: 'p3', ファイル名: 'access', 名前: 'アクセス', 中身: BOX('e30', [
        T('e31', 'アクセス', 'h1'),
        BOX('e36', [T('e37', 'この下に地図があります')], { 見た目: { pc: { 高さ: 1500 } } }),
        BOX('map', [T('e32', '駅から歩いて 5 分です'), IMG('e33', a[2], '地図の絵')], COL),
        BTN('e38', 'この地図へ', { 箱: 'map' }),
        BTN('e34', 'メニューへ', { ページ: 'p2' }),
        BTN('e35', 'トップへ', { ページ: 'p1' }),
      ], COL) },
    ],
  };
}

// 口だけで見本を作る。戻り { id, site }。失敗したら Error
export async function buildSample(port) {
  const must = (r, what) => { if (!r.json || r.json.ok === false || r.status >= 300) throw new Error(`${what}に失敗(${r.status}) ${r.buf.toString('utf8').slice(0, 200)}`); return r.json; };
  const made = must(await call(port, 'POST', '/api/sites', { json: { 名前: '見本の店' } }), '作る');
  const id = made.サイト.id;
  const ids = [];
  for (let i = 0; i < 3; i++) {
    const r = must(await call(port, 'POST', `/api/sites/${id}/assets`, { body: makePng(320, 200, i), headers: { 'Content-Type': 'image/png', 'X-File-Name': encodeURIComponent(`絵${i + 1}.png`) } }), '絵を足す');
    ids.push(r.絵.id);
  }
  const opened = must(await call(port, 'GET', `/api/sites/${id}`), '開く').サイト;
  const body = sampleBody(ids);
  const site = { ...opened, ページ: body.ページ.map((p, k) => (k === 0 ? { ...opened.ページ[0], 中身: p.中身 } : p)) };
  const saved = must(await call(port, 'POST', `/api/sites/${id}/save`, { json: { 元の番号: opened.保存の番号, サイト: site } }), '保存');
  return { id, site: saved.サイト, 絵の番号: ids };
}
