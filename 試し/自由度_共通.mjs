// 自由度の台本(再現・F1〜)が共有する小さな道具。この PC の中(127.0.0.1)だけ・番号 0。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { sleep } from './cdp-lib.mjs';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export async function openPage(cdp, url, w, h) {
  const t = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const a = await cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: true });
  const sessionId = a.sessionId;
  const S = (m, p) => cdp.send(m, p, sessionId);
  const errors = [];
  const hnd = (m) => {
    if (m.sessionId !== sessionId) return;
    const p = m.params || {};
    if (m.method === 'Runtime.exceptionThrown') errors.push('exception ' + ((p.exceptionDetails.exception || {}).description || p.exceptionDetails.text || '').slice(0, 140));
    else if (m.method === 'Log.entryAdded' && p.entry.level === 'error' && !(p.entry.text || '').startsWith('Failed to load resource')) errors.push('log ' + (p.entry.text || '').slice(0, 140));
  };
  cdp.handlers.push(hnd);
  for (const d of ['Page', 'Runtime', 'Log']) await S(d + '.enable');
  await S('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await S('Emulation.setFocusEmulationEnabled', { enabled: true });
  await S('Page.navigate', { url });
  const ev = async (expr) => {
    const r = await S('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + ((r.exceptionDetails.exception || {}).description || '').slice(0, 120));
    return r.result.value;
  };
  const waitFor = async (expr, ms = 8000) => {
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
      try { if (await ev(expr)) return true; } catch (e) { /* まだ */ }
      await sleep(100);
    }
    return false;
  };
  const shot = async (file) => { fs.mkdirSync(path.dirname(file), { recursive: true }); const r = await S('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); };
  const close = async () => { cdp.handlers.splice(cdp.handlers.indexOf(hnd), 1); try { await cdp.send('Target.closeTarget', { targetId: t.targetId }); } catch (e) { /* 閉じた */ } };
  return { ev, waitFor, shot, close, errors, S };
}
export const inPage = (fn, ...args) => '(' + fn.toString() + ').apply(null,' + JSON.stringify(args) + ')';
export const call = async (pg, fn, ...args) => JSON.parse(await pg.ev('JSON.stringify(' + inPage(fn, ...args) + ')'));
export const Q_SITE = () => JSON.parse(JSON.stringify(window.v4studio.site.read()));
export const Q_SETTLED = () => {
  const s = window.v4studio, m = s.canvas['測り']();
  if (!m) return false;
  const have = new Set(m.items.map((i) => i[0]));
  let all = true;
  const walk = (el) => { const c = /^e[0-9]+$/.test(el.id) ? el.id : 'e-' + el.id; if (!have.has(c)) all = false; for (const k of el['子'] || []) walk(k); };
  for (const p of s.site.read()['ページ']) if (p.id === s.page()) walk(p['中身']);
  return all;
};
export const Q_CARD = (key) => { const b = document.querySelector('[data-add="' + key + '"]'); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
export async function click(pg, x, y) {
  await pg.S('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await pg.S('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', buttons: 1, clickCount: 1 });
  await pg.S('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', buttons: 0, clickCount: 1 });
}
export const sig = (el) => el.id + ':' + el['種類'] + (el['子'] && el['子'].length ? '(' + el['子'].map(sig).join(',') + ')' : '');
export const rootOf = (site) => site['ページ'][0]['中身'];

// 長いページの見本(箱 n 個。それぞれに余白と文字)。箱は e2, e4, … 文字は e3, e5, …
export function makeLongSite(app, n = 15, title = 'long') {
  const made = app.store.createSite(title);
  const file = path.join(app.store.siteDir(made.site.id), 'site.json');
  const site = JSON.parse(fs.readFileSync(file, 'utf8'));
  const kids = [];
  for (let i = 0; i < n; i++) {
    kids.push({ id: 'e' + (2 + i * 2), '種類': 'box', '中身': {}, '見た目': { pc: { '背景': '#dce6fb', '内余白': [60, 24, 60, 24] } }, '子': [{ id: 'e' + (3 + i * 2), '種類': 'text', '中身': { '字': 'line ' + i, '見出しの段': 'p' } }] });
  }
  site['ページ'][0]['中身']['子'] = kids;
  fs.writeFileSync(file, JSON.stringify(site));
  return made.site.id;
}
