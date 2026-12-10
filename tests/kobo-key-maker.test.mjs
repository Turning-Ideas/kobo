// 持ち主の道具「工房の鍵を作る」(設計書_使いながら直すAI 16-3・16-9 の 2)。鍵は全部にせ物。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { parseKoboKey } from '../public/net/kobo-key.mjs';
import { isSkipped } from '../置き場へ移す.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const JS = path.join(ROOT, '持ち主の道具', '工房の鍵を作る.js');
const HTML = path.join(ROOT, '持ち主の道具', '工房の鍵を作る.html');
// 置き場の写しには持ち主の道具を写さない(置き場へ移す.mjs の SKIP_HEAD)。置き場の中(印 置き場.json がある時)だけ、道具を読む試験を飛ばす。
// 工房の中で道具が無くなった時は、飛ばさずに落とす(ミスの記録 A-23)
const IN_KOBO = fs.existsSync(path.join(ROOT, '置き場.json')) && !fs.existsSync(JS);
const src = IN_KOBO ? '' : fs.readFileSync(JS, 'utf8');
const box = {};
if (!IN_KOBO) vm.runInNewContext(src, { globalThis: box, String });
const make = box.makeKoboKeyText;
const toolTest = IN_KOBO ? test.skip : test; // 置き場の中には持ち主の道具を写さない

const GH = 'github_pat_' + 'A1b2C3d4E5'.repeat(6);
const CL = 'sk-ant-api03-' + 'x1Y2z3W4v5'.repeat(6);

toolTest('KM-1 持ち主の道具で作った字を、工房がそのまま読める', () => {
  const r = make('d1', ` ${GH}\n`, CL);
  assert.equal(r.ok, true);
  assert.deepEqual(parseKoboKey(r.key), { ok: true, name: 'd1', gh: GH, claude: CL });
  assert.equal(make('Taro', GH, CL).why, 'name');
  assert.equal(make('d1', 'ghp_' + 'a'.repeat(36), CL).why, 'gh');
  assert.equal(make('d1', GH, 'sk-ant-short').why, 'claude');
});

test('KM-2a 持ち主の道具は、配る物と置き場に入らない(置き場の中でも動く)', () => {
  assert.equal(isSkipped('持ち主の道具/工房の鍵を作る.html'), true, '置き場へ写さない');
  assert.equal(isSkipped('持ち主の道具/工房の鍵を作る.js'), true);
  assert.ok(!fs.existsSync(path.join(ROOT, 'public', '持ち主の道具')), '配る工房(public)の中に置かない');
});

toolTest('KM-2 持ち主の道具は、送らない・残さない・字を画面や console に出さない', () => {
  for (const bad of [/fetch\s*\(/, /XMLHttpRequest/, /localStorage|sessionStorage|indexedDB/, /console\./, /\.textContent\s*=\s*made/, /innerHTML/, /WebSocket|sendBeacon/]) assert.ok(!bad.test(src), String(bad));
  const html = fs.readFileSync(HTML, 'utf8');
  assert.match(html, /connect-src 'none'/);
  assert.ok(!/<script>[^<]/.test(html), 'script はファイルに分ける');
});

toolTest('KM-3 持ち主の道具と工房で、鍵の字数の端がそろう(安全点検 低-3)', () => {
  const gh = (n) => 'github_pat_' + 'a'.repeat(n - 11);
  const cl = (n) => 'sk-ant-api' + 'b'.repeat(n - 10);
  for (const [g, c] of [[gh(40), cl(40)], [gh(255), cl(300)]]) {
    const r = make('d1', g, c);
    assert.equal(r.ok, true, g.length + '/' + c.length);
    assert.equal(parseKoboKey(r.key).ok, true, g.length + '/' + c.length);
  }
  for (const [g, c] of [[gh(39), cl(40)], [gh(256), cl(40)], [gh(40), cl(39)], [gh(40), cl(301)]]) {
    assert.equal(make('d1', g, c).ok, false, g.length + '/' + c.length);
    assert.equal(parseKoboKey('kobo1:d1:' + g + ':' + c).ok, false, g.length + '/' + c.length);
  }
});
