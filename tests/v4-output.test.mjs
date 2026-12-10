// N13: 書き出しの帯(public/v4/output.js)。返事に ダウンロード があれば「ZIP を保存」・無ければ今のまま(場所をコピー)
import test from 'node:test';
import assert from 'node:assert/strict';
import { mountOutput } from '../public/v4/output.js';
import { NAMES, NOTICES } from '../public/v4/words.mjs';

const J = (...c) => String.fromCodePoint(...c);
const DL = J(0x30c0, 0x30a6, 0x30f3, 0x30ed, 0x30fc, 0x30c9), PATH = J(0x9053), NAME = J(0x540d, 0x524d), OUT = J(0x51fa, 0x529b, 0x5148);

function fakeDoc() {
  const mk = (tag) => {
    const e = { tag, attrs: {}, children: [], className: '', hidden: false, textContent: '', disabled: false, listeners: {},
      setAttribute(k, v) { this.attrs[k] = String(v); }, append(...c) { this.children.push(...c); },
      insertBefore(n, ref) { const i = this.children.indexOf(ref); this.children.splice(i < 0 ? this.children.length : i, 0, n); },
      get lastChild() { return this.children[this.children.length - 1]; },
      addEventListener(t, f) { this.listeners[t] = f; }, focus() {}, querySelector() { return null; } };
    return e;
  };
  const els = { 'btn-preview': mk('button'), 'btn-export': mk('button'), 'output-result': mk('div') };
  return { els, getElementById: (id) => els[id], createElement: mk, createElementNS: (ns, t) => mk(t) };
}
const find = (n, f, out = []) => { if (f(n)) out.push(n); for (const c of n.children || []) find(c, f, out); return out; };
async function run(body) {
  const doc = fakeDoc();
  const { doExport } = mountOutput({ api: { preview: async () => ({ ok: false }), exportSite: async () => ({ ok: true, status: 200, body }) }, doc, id: 's1' });
  await doExport();
  const box = doc.els['output-result'];
  return { box, links: find(box, (n) => n.tag === 'a'), copies: find(box, (n) => n.attrs['aria-label'] === NAMES.copyPlace), text: find(box, (n) => n.textContent !== '').map((n) => n.textContent) };
}

test('N13 ダウンロードあり: 「ZIP を保存」の <a download> が出て、「場所をコピー」は出ない', async () => {
  const r = await run({ [DL]: { [PATH]: 'blob:http://x/abc-123', [NAME]: 'site.zip', blob: {}, バイト: 10 } });
  assert.deepEqual(r.text.includes(NOTICES.exported), true);
  assert.equal(r.links.length, 1);
  assert.equal(r.links[0].attrs['aria-label'], NAMES.saveZip);
  assert.equal(r.links[0].attrs.href, 'blob:http://x/abc-123');
  assert.equal(r.links[0].attrs.download, 'site.zip');
  assert.equal(r.copies.length, 0);
});
test('N13 ダウンロードの道が blob: でない・名前が無い時は、書き出せなかった知らせ(外の道へ向けない)', async () => {
  for (const d of [{ [PATH]: 'https://evil.example/a.zip', [NAME]: 'a.zip' }, { [PATH]: 'javascript:alert(1)', [NAME]: 'a.zip' }, { [PATH]: 'blob:http://x/a', [NAME]: '' }]) {
    const r = await run({ [DL]: d });
    assert.equal(r.links.length, 0);
    assert.ok(r.text.includes(NOTICES.somethingWrong));
  }
});
test('N13 ダウンロード無し(PC 版): 今までどおり「場所をコピー」が出て、ZIP の押す所は出ない', async () => {
  const r = await run({ [OUT]: 'C:/out/site' });
  assert.equal(r.copies.length, 1);
  assert.equal(r.links.length, 0);
  assert.ok(r.text.includes(NOTICES.exported));
});
