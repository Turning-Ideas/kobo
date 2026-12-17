// kakunin.js : 上げた後の確かめのページ(設計書 ネット版 N19)。
// 同じ出どころだけに GET・HEAD を送り、○× を字で出す。外へは送らない。外から来た字は textContent だけで画面に入れる。
//   runChecks({ origin, fetchFn, subtle }) -> { 項目:[{ 名前, ok, 詳しく }], 数, 良い, 全部 }  例外は投げない。
// fetchFn(道, init) は「/」で始まる道だけで呼ぶ(試験では置き場のまねへ向ける)。
import { judgePolicy, parsePolicy, kindForPath } from './fuda-check.mjs';

const NOT_FOUND_PATH = '/kakunin-nai-michi-xyz';
const BAD_PATH = /(^|\/)\.\.?(\/|$)|\/\/|\\|:|^\//;
const SHA_TOKEN = /^'sha256-[A-Za-z0-9+/]{43}='$/;

const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const toUrlPath = (rel) => `/${rel.split('/').map(encodeURIComponent).join('/')}`;
const header = (res, name) => { try { const v = res.headers.get(name); return typeof v === 'string' ? v : null; } catch { return null; } };

// 名簿の道から、.html つきの道と取った道(きれいな URL)を作る
// プレビューの枠の札(server.mjs・ネット用に作る.mjs の PV_CSP と同じ字。tests/z6-pv.test.mjs が見張る)
const PV_CSP = "default-src 'none'; script-src 'self' blob:; style-src blob:; img-src blob:; font-src blob:; media-src blob:; connect-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'; sandbox allow-scripts";
export function pathsFor(rel) {
  const p = toUrlPath(rel);
  if (rel === 'index.html') return [p, '/'];
  if (rel.endsWith('/index.html')) { const d = p.slice(0, -'index.html'.length); return [p, d, d.slice(0, -1)]; }
  return [p, p.slice(0, -'.html'.length)];
}

export async function runChecks({ origin, fetchFn, subtle } = {}) {
  const here = origin ?? globalThis.location?.origin;
  // 道は「/」で始まる相対だけ(同じ出どころ)。ブラウザの fetch には、先頭の「/」を保った形で渡す
  const doFetch = (p, init) => (fetchFn ?? ((rel, i) => globalThis.fetch(`/${rel.slice(1)}`, i)))(p, { cache: 'no-store', ...init });
  const sub = subtle ?? globalThis.crypto?.subtle;
  const 項目 = [];
  const add = (名前, ok, 詳しく = '') => 項目.push({ 名前, ok: ok === true, 詳しく: String(詳しく) });
  const same = (res) => !(typeof res.url === 'string' && res.url && !res.url.startsWith(`${here}/`));
  const get = async (p, method = 'GET') => {
    try { const r = await doFetch(p, { method }); return same(r) ? r : null; } catch { return null; }
  };
  const done = () => {
    const 良い = 項目.filter((x) => x.ok).length;
    return { 項目, 数: 項目.length, 良い, 全部: 項目.length > 0 && 良い === 項目.length };
  };

  try {
    // 1. 名簿
    const rr = await get('/%E5%90%8D%E7%B0%BF.json');
    let roster = null;
    try { roster = rr && rr.ok ? await rr.json() : null; } catch { roster = null; }
    const good = roster && typeof roster === 'object' && Array.isArray(roster.ファイル) && typeof roster.出どころ === 'string'
      && roster.ファイル.every((f) => f && typeof f.道 === 'string' && typeof f.指紋 === 'string' && !BAD_PATH.test(f.道));
    add('名簿が読める', good, good ? `ファイル ${roster.ファイル.length} 個` : '名簿が読めない、または形が違う');
    // 工房の版(版の一覧の 中身の指紋 と比べる。設計書 改善を集めるAI 第 2 稿の直し 4)。○×ではなく知らせ
    if (good) add('工房の版', true, roster.工房の中身 ? `版 ${roster.工房の版 || 'まだ無し'}・中身の指紋 ${roster.工房の中身}` : '名簿に版の印がありません');
    if (!good) return done();
    if (!sub) { add('指紋を計算できる', false, 'このブラウザでは指紋を計算できません'); return done(); }

    // 2. 全ファイルがあり、指紋が合う
    const bad = [];
    const bodies = {};
    const list = roster.ファイル.filter((f) => f.道 !== '_headers' && f.道 !== '_redirects'); // 置き場は、この 2 つを配らない
    for (let i = 0; i < list.length; i += 6) {
      await Promise.all(list.slice(i, i + 6).map(async (f) => {
        const r = await get(toUrlPath(f.道));
        const okStatus = r && (r.ok || (f.道 === '404.html' && r.status === 404));
        if (!okStatus) { bad.push(`${f.道}(無い)`); return; }
        let buf; try { buf = await r.arrayBuffer(); } catch { bad.push(`${f.道}(読めない)`); return; }
        if (hex(await sub.digest('SHA-256', buf)) !== f.指紋) { bad.push(`${f.道}(指紋が違う)`); return; }
        if (f.道 === 'canvas.html' || f.道 === 'v4/index.html') bodies[f.道] = new TextDecoder().decode(buf);
      }));
    }
    add(`名簿の全ファイル(${list.length} 個)があり、指紋が合う`, bad.length === 0, bad.length ? `合わない: ${bad.sort().slice(0, 5).join('、')}${bad.length > 5 ? ` ほか ${bad.length - 5} 個` : ''}` : '');

    // 3. ページの出どころ
    add('ページの出どころが、作った時の出どころと同じ', roster.出どころ === here, roster.出どころ === here ? '' : `作った時 ${roster.出どころ} / いま ${here}`);
    if (typeof bodies['v4/index.html'] === 'string') {
      const m = /<meta name="koubou-origin" content="([^"]*)">/.exec(bodies['v4/index.html']);
      add('工房の画面に入っている出どころが、名簿と同じ', !!m && m[1] === roster.出どころ, m ? '' : '出どころの印が無い');
    }

    // 4. 札: 工房の HTML は、.html つきの道にも取った道にも 1 つずつ
    const policies = [];
    const fudaBad = [];
    const htmls = list.map((f) => f.道).filter((d) => d.endsWith('.html') && d !== 'canvas.html' && d !== 'pv.html' && d !== '404.html');
    let count = 0;
    for (const rel of htmls) {
      for (const p of pathsFor(rel)) {
        count += 1;
        const r = await get(p, 'HEAD');
        if (!r || !r.ok) { fudaBad.push(`${p}(つながらない)`); continue; }
        const text = header(r, 'content-security-policy');
        const j = judgePolicy(text, kindForPath(p));
        if (!j.ok) fudaBad.push(`${p}(${j.詳しく})`); else policies.push(parsePolicy(text));
      }
    }
    add(`工房の HTML の札が 1 つずつ(${count} 道)。.html つきの道にもある`, htmls.length > 0 && fudaBad.length === 0, htmls.length ? fudaBad.slice(0, 4).join('、') : '名簿に HTML が無い');

    // 5. 窓の札(2 道)と、窓の中身の指紋
    const madoBad = [];
    for (const p of ['/canvas.html', '/canvas']) {
      const r = await get(p, 'HEAD');
      if (!r || !r.ok) { madoBad.push(`${p}(つながらない)`); continue; }
      const text = header(r, 'content-security-policy');
      const j = judgePolicy(text, 'mado');
      if (!j.ok) madoBad.push(`${p}(${j.詳しく})`); else policies.push(parsePolicy(text));
    }
    add('窓の札が 1 つずつ(/canvas.html と /canvas)', madoBad.length === 0, madoBad.join('、'));
    // 5-2. プレビューの枠の札(2 道): 決まった字と 1 字も違わない(外の住所なし・砂場つき。設計書 第 4 版 書き戻し 2 の 10-2)
    if (list.some((f) => f.道 === 'pv.html')) {
      const pvBad = [];
      for (const p of ['/pv.html', '/pv']) {
        const r = await get(p, 'HEAD');
        if (!r || !r.ok) { pvBad.push(`${p}(つながらない)`); continue; }
        if (header(r, 'content-security-policy') !== PV_CSP) pvBad.push(`${p}(札が違う)`);
      }
      add('プレビューの枠の札が 1 つずつ(/pv.html と /pv)', pvBad.length === 0, pvBad.join('、'));
    }
    const cv = bodies['canvas.html'];
    const sm = typeof cv === 'string' ? /<script>([\s\S]*)<\/script>/.exec(cv) : null;
    let hashOk = false;
    if (sm) {
      const want = `sha256-${b64(await sub.digest('SHA-256', new TextEncoder().encode(sm[1])))}`;
      hashOk = want === roster.窓の指紋;
      const r = await get('/canvas.html', 'HEAD');
      hashOk = hashOk && !!r && (header(r, 'content-security-policy') || '').includes(`'${want}'`);
    }
    add('窓の中身の指紋が、窓の札と名簿に合う', hashOk, hashOk ? '' : '合わない、または窓が読めない');

    // 6. script-src に 'self' と指紋のほかが無い
    const extra = policies.filter((p) => !(p['script-src'] || []).length || (p['script-src'] || []).some((t) => t !== "'self'" && !SHA_TOKEN.test(t)));
    add("script-src に 'self' と指紋のほかが無い", policies.length > 0 && extra.length === 0, policies.length ? '' : '札が 1 つも読めない');

    // 7. 無い道・窓の JS
    const nf = await get(NOT_FOUND_PATH);
    add('無い道が 404 になる', !!nf && nf.status === 404, nf ? `状態 ${nf.status}` : 'つながらない');
    const ag = await get('/canvas-agent.js');
    add('canvas-agent.js が 404 になる(単独で読めない)', !!ag && ag.status === 404, ag ? `状態 ${ag.status}` : 'つながらない');
  } catch {
    add('確かめを最後まで進められた', false, '予想しない失敗です');
  }
  return done();
}

// 画面(ブラウザだけ)。結果の字は textContent で入れる
export function render(doc, result) {
  const sum = doc.getElementById('matome');
  const ul = doc.getElementById('kekka');
  sum.textContent = result.全部 ? `全部 ○(${result.数} 項目)` : `${result.良い} / ${result.数} が ○。× があります。上げ直すか、手順書の確かめ直しを見てください`;
  ul.textContent = '';
  for (const x of result.項目) {
    const li = doc.createElement('li');
    li.textContent = `${x.ok ? '○' : '×'} ${x.名前}${x.詳しく ? `(${x.詳しく})` : ''}`;
    ul.appendChild(li);
  }
}

if (typeof document !== 'undefined' && document.getElementById('kekka')) {
  runChecks({ origin: location.origin }).then((r) => render(document, r));
}
