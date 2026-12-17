// kuchi.mjs : 画面がサーバーへ頼む口(PC 版)。設計書(ネット版)6-4 の N11・付け A。
// 素の ES module。Node の機能を使わない(画面と試験の両方で import する)。
// 画面が今、直接 fetch している頼みを、関数の形にまとめた物。返事は今の call() と同じ { ok, status, body }。
// つながらない時は { ok:false, status:0, body:null }(例外で画面を止めない)。
//
// 出す物:
//   MODE = 'pc'・出来る = { 一覧:true, 控え:true, 下見:true, ファイル保存:false }
//   createKuchi({ fetchFn, base, headers })  … 試験用。base は 'http://127.0.0.1:番号'(画面では空)。headers は足す札(試験が Origin を足す)
//   kuchi  … 画面が使う物(グローバルの fetch・今の出どころ)
//   名前つきの関数(kuchi の同じ物): listSites createSite openSite saveSite opened listBackups openBackupAsNew
//     exportSite addImage hideImage preview saveAsNew listTemplates openTemplate imageUrl imageBlob partExists motionBytes kitBytes fontBytes
//   ネット版にだけある saveToFile・openFromFile は、PC 版では { ok:false, status:404, body:null }(出来る.ファイル保存 が偽)
// 関数の名前は【仮】(付け A)。

export const MODE = 'pc';
export const 出来る = Object.freeze({ 一覧: true, 控え: true, 下見: true, ファイル保存: false });

const K = Object.freeze({ 名前: '名前', サイト: 'サイト', 元の番号: '元の番号', テンプレート: 'テンプレート', 隠す: '隠す' });
const NONE = () => ({ ok: false, status: 404, body: null });
const enc = encodeURIComponent;
const KIT = /^[a-z0-9-]{1,40}$/;
const FONT = /^[a-z0-9-]{1,40}\/(?:face\.json|LICENSE|[a-z0-9-]{1,40}\.woff2)$/; // 字の形の道(public/fonts/ から)

export function createKuchi({ fetchFn, base = '', headers = {} } = {}) {
  const f = (...a) => (fetchFn ?? globalThis.fetch)(...a);
  async function call(method, path, body, extra) {
    try {
      const init = { method };
      const h = { ...headers, ...(extra?.headers ?? {}) };
      if (extra && 'raw' in extra) { init.body = extra.raw; }
      else if (body !== undefined) { h['Content-Type'] = 'application/json'; init.body = JSON.stringify(body); }
      if (Object.keys(h).length) init.headers = h;
      const r = await f(base + path, init);
      let j = null;
      try { j = await r.json(); } catch { j = null; }
      return { ok: r.ok && !!j && j.ok !== false, status: r.status, body: j };
    } catch {
      return { ok: false, status: 0, body: null };
    }
  }
  async function bytes(path) {
    try {
      const r = await f(path, { method: 'GET', ...(Object.keys(headers).length ? { headers } : {}) });
      if (!r.ok) return { ok: false, status: r.status, body: null };
      return { ok: true, status: r.status, body: new Uint8Array(await r.arrayBuffer()) };
    } catch { return { ok: false, status: 0, body: null }; }
  }
  // 道は /api/sites/<id> の形を、呼ぶ所ごとに字で書く(bat.test の B6 が「相対の /api/ だけ」を字で見るため。ミスの記録 N11b)
  return Object.freeze({
    MODE, 出来る,
    listSites: () => call('GET', '/api/sites'),
    createSite: (名前) => call('POST', '/api/sites', { [K.名前]: 名前 }),
    openSite: (id) => call('GET', `/api/sites/${enc(id)}`),
    saveSite: (id, 元の番号, site) => call('POST', `/api/sites/${enc(id)}/save`, { [K.元の番号]: 元の番号, [K.サイト]: site }),
    opened: (id) => call('POST', `/api/sites/${enc(id)}/opened`, {}),
    listBackups: (id) => call('GET', `/api/sites/${enc(id)}/backups`),
    openBackupAsNew: (id, 名前) => call('POST', `/api/sites/${enc(id)}/backups/${enc(String(名前))}/open-as-new`, {}),
    exportSite: (id) => call('POST', `/api/sites/${enc(id)}/export`, {}),
    addImage: async (id, file) => {
      let buf;
      try { buf = file && typeof file.arrayBuffer === 'function' ? await file.arrayBuffer() : null; } catch { buf = null; }
      if (!buf) return { ok: false, status: 0, body: null };
      return call('POST', `/api/sites/${enc(id)}/assets`, undefined, { raw: buf, headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': enc(String(file.name || '').slice(0, 255)) } });
    },
    hideImage: (id, 絵のid, 隠す) => call('POST', `/api/sites/${enc(id)}/assets/${enc(String(絵のid))}/hide`, { [K.隠す]: !!隠す }),
    preview: (id) => call('POST', `/api/sites/${enc(id)}/preview`, {}),
    saveAsNew: (id, site, 名前) => call('POST', `/api/sites/${enc(id)}/save-as-new`, { [K.サイト]: site, [K.名前]: 名前 }),
    listTemplates: () => call('GET', '/api/templates'),
    openTemplate: (名前, 新名前) => call('POST', '/api/templates/open', { [K.テンプレート]: 名前, ...(新名前 !== undefined ? { [K.名前]: 新名前 } : {}) }),
    imageUrl: async (id, file) => `${base}/site-img/${enc(id)}/${enc(String(file))}`,
    imageBlob: async (id, file) => {
      try {
        const r = await f(`${base}/site-img/${enc(id)}/${enc(String(file))}`, { method: 'GET', ...(Object.keys(headers).length ? { headers } : {}) });
        if (!r.ok) return { ok: false, status: r.status, body: null };
        return { ok: true, status: r.status, body: await r.blob() };
      } catch { return { ok: false, status: 0, body: null }; }
    },
    // プレビューの枠(Z6)が使う: 動きの部品・部品の JS の中身(バイト)。名前は英小文字・数字・「-」だけ。戻り body は Uint8Array
    motionBytes: () => bytes(`${base}/shared/motion.js`),
    kitBytes: (name) => (KIT.test(String(name)) ? bytes(`${base}/kits/${name}.js`) : Promise.resolve(NONE())),
    // 字の形(Z4): 字の名簿の物(face.json・LICENSE・woff2)の中身(バイト)。道は決まった形だけ
    fontBytes: (rel) => (FONT.test(String(rel)) ? bytes(`${base}/fonts/${rel}`) : Promise.resolve(NONE())),
    partExists: async (url) => {
      try { const r = await f(String(url), { method: 'HEAD', cache: 'no-store' }); return { ok: r.ok, status: r.status, body: null }; }
      catch { return { ok: false, status: 0, body: null }; }
    },
    saveToFile: async () => NONE(),
    openFromFile: async () => NONE(),
  });
}

export const kuchi = createKuchi();
export const {
  listSites, createSite, openSite, saveSite, opened, listBackups, openBackupAsNew, exportSite, addImage,
  hideImage, preview, saveAsNew, listTemplates, openTemplate, imageUrl, imageBlob, partExists, saveToFile, openFromFile, motionBytes, kitBytes, fontBytes,
} = kuchi;
