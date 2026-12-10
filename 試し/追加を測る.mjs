// 追加の試し(T1〜T5)を Chrome と Edge(画面なし)で測る。使い方: node 試し/追加を測る.mjs
// 外へは通信しない(開くのは file:// と 127.0.0.1:8831・localhost:8831・127.0.0.1:8832 だけ)。
// 8831 = 試しのサーバー / 8832 = 別の出どころの親と、「外へ出た頼み」を数える相手(同じ試しのサーバー)。
// 結果は 出力/_tmp/results9.json と tables9.md。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { start } from './serve.mjs';
import { BROWSERS, sleep, launch, closeBrowser, openCase } from './cdp-lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TMP = path.resolve(HERE, '..', '出力', '_tmp');
const P1 = 8831, P2 = 8832;
const H1 = `http://127.0.0.1:${P1}`;
const log = (...a) => console.log(...a);

async function main() {
  fs.mkdirSync(TMP, { recursive: true });
  let s1, s2;
  try { s1 = await start({ port: P1, saveDir: path.join(TMP, 'tameshi-save', 'a1-' + Date.now()) }); s2 = await start({ port: P2, saveDir: path.join(TMP, 'tameshi-save', 'a2-' + Date.now()) }); }
  catch (e) { if (s1) await s1.stop(); console.error(e.code === 'EADDRINUSE' ? '番号 8831 か 8832 がふさがっています。止まります。' : String(e)); process.exit(2); }
  const brs = [];
  const R = { when: new Date().toISOString(), browsers: {}, T1: {}, T2: {}, T3: {}, T4: {}, T5: {} };
  const evs = (srv, since) => srv.events.slice(since).map(e => `${e.method} ${e.url} -> ${e.status} (site=${e.site})`);
  const targetsNow = async br => (await br.cdp.send('Target.getTargets')).targetInfos.filter(x => x.type === 'iframe').map(x => x.url);
  const frameCase = async (br, parentUrl0, wait = 2500, open = false) => {
    const parentUrl = open ? parentUrl0 + '&open=1' : parentUrl0;
    const e1 = s1.events.length, e2 = s2.events.length;
    const c = await openCase(br.cdp, parentUrl, { settle: wait });
    const txt = await c.ev(`document.getElementById('result').textContent`);
    const out = { parent: txt ? JSON.parse(txt) : null, frames: [...(await c.frames()).map(f => f.url + (f.unreachableUrl ? ' (unreachable)' : '')), ...(await targetsNow(br))], ev8831: evs(s1, e1), ev8832: evs(s2, e2), logs: c.logs.filter(t => /Content Security|CSP|Refused|frame|blocked/i.test(t)) };
    await c.close();
    return out;
  };
  try {
    for (const b of BROWSERS) { const br = await launch(b, path.join(TMP, 'prof-' + b.name)); brs.push(br); R.browsers[b.name] = br.version; }
    for (const br of brs) {
      const N = br.name;
      log(N, 'T1');
      for (const v of ['canvas', 'canvas-selfimg', 'canvas-data'])
        R.T1[`${N}|${v}`] = await frameCase(br, `${H1}/parent-canvas.html?frame=${encodeURIComponent('/frame/' + v + '.html')}`);
      log(N, 'T2');
      const canvas = `${H1}/frame/canvas.html`;
      for (const open of [false, true]) {
        const m = open ? '親の札の frame-src を外した' : '親の札のまま(守りの部品の既定)';
        R.T2[`${N}|${m}|同じ出どころ(127.0.0.1:8831)`] = await frameCase(br, `${H1}/parent-canvas.html?frame=${encodeURIComponent('/frame/canvas.html')}`, 2500, open);
        R.T2[`${N}|${m}|localhost:8831 の親`] = await frameCase(br, `http://localhost:${P1}/parent-canvas.html?frame=${encodeURIComponent(canvas)}`, 2500, open);
        R.T2[`${N}|${m}|127.0.0.1:8832 の親`] = await frameCase(br, `http://127.0.0.1:${P2}/parent-canvas.html?frame=${encodeURIComponent(canvas)}`, 2500, open);
      }
      log(N, 'T3');
      const cases = [];
      for (const k of ['a', 'b', 'c', 'd', 'e']) for (const st of [0, 1, 2, 3]) cases.push([k, st]);
      cases.push(['f', 0], ['g', 0]);
      for (const open of [false, true]) for (const [k, st] of cases) {
        const r = await frameCase(br, `${H1}/parent-canvas.html?frame=${encodeURIComponent(`/frame/canvas-nav.html?case=${k}&stop=${st}`)}`, 1800, open);
        r.reached8832 = r.ev8832.filter(x => x.includes(`/x?case=${k}&stop=${st}`)).length;
        R.T3[`${N}|${k}|${st}|${open ? '外した' : 'そのまま'}`] = r;
      }
      log(N, 'T4・T5');
      const files = { file: n => pathToFileURL(path.join(HERE, n)).href, '127': n => `${H1}/t/${n}` };
      for (const [where, mk] of Object.entries(files)) {
        for (const pg of ['t4-base.html', 't4-ctrl.html', 't4-nocsp.html']) {
          const e2 = s2.events.length;
          const c = await openCase(br.cdp, mk(pg), { settle: 900 });
          const probe = await c.ev(`({base:document.baseURI,css:getComputedStyle(document.getElementById('css')).color==='rgb(11, 22, 33)',img:(i=>!!(i&&i.complete&&i.naturalWidth>0))(document.getElementById('img')),js:window.__plain===true,baseHref:document.baseURI})`);
          const loadEv = evs(s2, e2);
          const e2b = s2.events.length;
          const viol = await c.ev(`new Promise(r=>{const v=[];document.addEventListener('securitypolicyviolation',e=>v.push(e.violatedDirective));try{document.getElementById('f').requestSubmit()}catch(x){v.push('error:'+x.name)};setTimeout(()=>r(v),600)});`).catch(() => ['(ページが移った)']);
          await sleep(500);
          R.T4[`${N}|${where}|${pg}`] = { probe, 読みこみで8832に届いた頼み: loadEv, 送信で8832に届いた頼み: evs(s2, e2b), 送信時の違反: viol };
          await c.close();
        }
        for (const pg of ['t5-first.html', 't5-late.html']) {
          const c = await openCase(br.cdp, mk(pg), { settle: 900 });
          const probe = await c.ev(`({a_js:window.__a===true,b_js:window.__b===true,a_css:getComputedStyle(document.getElementById('c1')).color==='rgb(11, 22, 33)',b_css:getComputedStyle(document.getElementById('c2')).color==='rgb(44, 55, 66)'})`);
          R.T5[`${N}|${where}|${pg}`] = { probe, 止められた読みこみ: c.failed.map(f => f.url.split('/').pop() + (f.blocked ? ' [' + f.blocked + ']' : '')) };
          await c.close();
        }
      }
    }
  } finally {
    await s1.stop(); await s2.stop();
    for (const br of brs) await closeBrowser(br);
  }
  fs.writeFileSync(path.join(TMP, 'results9.json'), JSON.stringify(R, null, 1));
  const yn = v => (v === true ? '○' : v === false ? '×' : String(v));
  let t = '# 追加の試し(自動で出した表)\n\n' + Object.entries(R.browsers).map(([k, v]) => `- ${k}: ${v}`).join('\n') + '\n\n';
  t += '## T1 窓の中の絵\n\n| ブラウザ | 窓 | 出どころ | 直接 | ArrayBuffer→blob | Blob→blob | data: | 違反 | 8831 に届いた頼み(絵) |\n|---|---|---|---|---|---|---|---|---|\n';
  for (const [k, v] of Object.entries(R.T1)) { const g = v.parent?.got || {}; const [n, w] = k.split('|'); t += `| ${n} | ${w} | ${g.origin ?? '-'} | ${g['直接 <img src="/t/one.png">'] ?? '-'} | ${g['ArrayBuffer → blob: → img'] ?? '-'} | ${g['Blob(そのまま) → blob: → img'] ?? '-'} | ${g['data: URL → img'] ?? '-'} | ${(g.viol || []).join(' / ')} | ${v.ev8831.filter(x => /one\.png/.test(x) && /site=(cross|same-site)/.test(x)).join(' ; ') || 'なし'} |\n`; }
  t += '\n## T2 別の出どころの親\n\n| ブラウザ | 親の札 | 親 | 窓が動いた | 窓の絵(blob) | 8831 に届いた窓の頼み | 窓の行き先 |\n|---|---|---|---|---|---|---|\n';
  for (const [k, v] of Object.entries(R.T2)) { const [n, pc, w] = k.split('|'); t += `| ${n} | ${pc} | ${w} | ${yn(!!v.parent?.got)} | ${v.parent?.got?.['ArrayBuffer → blob: → img'] ?? '-'} | ${v.ev8831.filter(x => /canvas\.html/.test(x) && !/parent-canvas/.test(x)).join(' ; ') || 'なし'} | ${v.frames.join(' ; ') || '-'} |\n`; }
  t += '\n## T3 窓が外へ移るか\n\n| ブラウザ | 形 | 止める手 | 親の frame-src | 8832 に届いた頼み | 窓の行き先 |\n|---|---|---|---|---|---|\n';
  for (const [k, v] of Object.entries(R.T3)) { const [n, c, st, o] = k.split('|'); t += `| ${n} | ${c} | ${st} | ${o} | ${v.reached8832 ? v.ev8832.filter(x => x.includes('/x?case=')).join(' ; ') : '0'} | ${v.frames.join(' ; ') || '-'} |\n`; }
  t += '\n## T4 base と form\n\n| ブラウザ | 場所 | ページ | 絵 | CSS | JS | base の行き先 | 読みこみで 8832 に届いた | 送信で 8832 に届いた | 送信時の違反 |\n|---|---|---|---|---|---|---|---|---|---|\n';
  for (const [k, v] of Object.entries(R.T4)) { const [n, w, p] = k.split('|'); t += `| ${n} | ${w} | ${p} | ${yn(v.probe?.img)} | ${yn(v.probe?.css)} | ${yn(v.probe?.js)} | ${v.probe?.base} | ${v.読みこみで8832に届いた頼み.length} | ${v.送信で8832に届いた頼み.length} | ${(v.送信時の違反 || []).join(',')} |\n`; }
  t += '\n## T5 札の meta の位置\n\n| ブラウザ | 場所 | ページ | 札の前の JS | 札の後の JS | 前の CSS | 後の CSS |\n|---|---|---|---|---|---|---|\n';
  for (const [k, v] of Object.entries(R.T5)) { const [n, w, p] = k.split('|'); t += `| ${n} | ${w} | ${p} | ${yn(v.probe.a_js)} | ${yn(v.probe.b_js)} | ${yn(v.probe.a_css)} | ${yn(v.probe.b_css)} |\n`; }
  fs.writeFileSync(path.join(TMP, 'tables9.md'), t);
  log('済み。出力/_tmp/results9.json と tables9.md');
}
main().catch(e => { console.error(e); process.exit(1); });
