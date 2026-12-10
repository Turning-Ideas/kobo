// 工房の鍵(設計書_使いながら直すAI 16-3・16-9。決定事項 2026-12-10 / 19)
// 鍵は全部にせ物(形だけ合わせた字)。本物の鍵は使わない。
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseKoboKey, makeKoboKey, saveKoboKey, loadName, looksKobo, hideKobo, NAME_STORE_NAME } from '../public/net/kobo-key.mjs';
import { GH_KEY_STORE_NAME, hideGh } from '../public/net/gh-key.mjs';
import { KEY_STORE_NAME } from '../public/net/ai-key.mjs';
import { maskText } from '../public/net/ai-page-data.mjs';
import { createRequest, byLine } from '../public/net/gh-call.mjs';

const GH = 'github_pat_' + 'A1b2C3d4E5'.repeat(6);
const CL = 'sk-ant-api03-' + 'x1Y2z3W4v5'.repeat(6);
const memStore = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), m }; };

test('KK-1 作って分けると、呼び名・GitHub の鍵・Claude の鍵が元どおり。頭が見える形(base64 にしない)', () => {
  const r = makeKoboKey({ name: 'd1', gh: GH, claude: CL });
  assert.equal(r.ok, true);
  assert.equal(r.key, `kobo1:d1:${GH}:${CL}`);
  assert.ok(r.key.includes('github_pat_') && r.key.includes('sk-ant-'), 'GitHub の秘密の見張りが見つけられる形');
  assert.deepEqual(parseKoboKey(r.key), { ok: true, name: 'd1', gh: GH, claude: CL });
  assert.deepEqual(parseKoboKey(` ${r.key}\n`), { ok: true, name: 'd1', gh: GH, claude: CL }, '前後の空白と改行は取る');
});

test('KK-2 形の違う物は断る(呼び名は記号だけ・片方だけ・古い形・区切りの数)', () => {
  const bad = [
    ['', 'head'], [GH, 'head'], [`kobo1:d1:${GH}`, 'parts'], [`kobo1:d1:${GH}:${CL}:x`, 'parts'],
    [`kobo1:Taro:${GH}:${CL}`, 'name'], [`kobo1:山田:${GH}:${CL}`, 'name'], [`kobo1:1d:${GH}:${CL}`, 'name'], [`kobo1:abcdefghi:${GH}:${CL}`, 'name'],
    [`kobo1:d1:ghp_${'a'.repeat(36)}:${CL}`, 'gh'], [`kobo1:d1:${GH}:sk-ant-api03-short`, 'claude'],
  ];
  for (const [t, why] of bad) assert.equal(parseKoboKey(t).why, why, t.slice(0, 30));
  assert.equal(makeKoboKey({ name: 'Taro', gh: GH, claude: CL }).ok, false);
  assert.equal(makeKoboKey({ name: 'd1', gh: 'ghp_' + 'a'.repeat(36), claude: CL }).ok, false);
});

test('KK-3 入れる: 3 つを今の場所に分けて入れ、工房の鍵そのものは残さない', () => {
  const s = memStore();
  const key = makeKoboKey({ name: 'd2', gh: GH, claude: CL }).key;
  assert.deepEqual(saveKoboKey(key, s), { ok: true, name: 'd2' });
  assert.equal(s.getItem(GH_KEY_STORE_NAME), GH);
  assert.equal(s.getItem(KEY_STORE_NAME), CL);
  assert.equal(s.getItem(NAME_STORE_NAME), 'd2');
  assert.equal(loadName(s), 'd2');
  for (const v of s.m.values()) assert.ok(!v.startsWith('kobo1:'), '工房の鍵の形では残さない');
  const s2 = memStore();
  assert.equal(saveKoboKey(`kobo1:d2:${GH}`, s2).ok, false);
  assert.equal(s2.m.size, 0, '形が違えば何も入れない');
  assert.equal(loadName(memStore()), '');
});

test('KK-4 伏せる: 小窓・メモ・公開の頼みに工房の鍵が混ざっても、呼び名ごと [key] になる', () => {
  const key = makeKoboKey({ name: 'd3', gh: GH, claude: CL }).key;
  const text = `これを使って ${key} 直して`;
  for (const out of [maskText(text).text, hideGh(text), hideKobo(text)]) {
    assert.ok(!out.includes('kobo1') && !out.includes('github_pat_') && !out.includes('sk-ant-') && !out.includes('d3:'), out);
    assert.match(out, /\[key\]/);
  }
  assert.equal(maskText(text).masked, true);
  assert.equal(looksKobo(` ${key}`), true);
  assert.equal(looksKobo(CL), false);
});

test('KK-5 頼みに依頼者(記号だけ)を 1 行書く。形が違えば書かない', async () => {
  assert.equal(byLine('d1'), '\n\n<!-- kobo:by=d1 -->依頼者: d1');
  for (const v of ['', 'Taro', '山田', 'd1 --><b>', undefined, 'abcdefghi']) assert.equal(byLine(v), '', String(v));
  let sent = null;
  const fetchFn = async (url, init) => { sent = JSON.parse(init.body); return { ok: true, status: 201, json: async () => ({ number: 5 }), headers: { get: () => null } }; };
  const r = await createRequest({ key: GH, repo: 'kobo-org/kobo', title: 'ボタン', body: '直して', by: 'd1', fetchFn });
  assert.equal(r.ok, true);
  assert.match(sent.body, /依頼者: d1\n\n@claude$/);
  await createRequest({ key: GH, repo: 'kobo-org/kobo', title: 'ボタン', body: '直して', by: 'Taro', fetchFn });
  assert.ok(!sent.body.includes('依頼者'));
});

test('KK-6 途中で折れた鍵(改行・見えない字)も「鍵らしい字」と見て送らない。ふつうの字は通す(安全点検 中-1)', async () => {
  const { hasKeyLoose } = await import('../public/net/ai-page-data.mjs');
  const key = makeKoboKey({ name: 'd4', gh: GH, claude: CL }).key;
  const ZW = String.fromCharCode(0x200b);
  const broken = [key.slice(0, 30) + '\n' + key.slice(30), GH.slice(0, 20) + ZW + GH.slice(20), 'gith ub_pat_' + 'x'.repeat(30), CL.slice(0, 5) + ' ' + CL.slice(5), key];
  for (const s of broken) assert.equal(hasKeyLoose('これ ' + s + ' です'), true, s.slice(0, 16));
  // 伏せ字だけでは、折れた鍵の後ろ半分が残る(だから送らずに断る)
  assert.ok(maskText(GH.slice(0, 20) + '\n' + GH.slice(20)).text.includes(GH.slice(20)));
  for (const s of ['右の欄の字が小さい', 'ボタンの色を青に', '[key] は伏せ字です', 'github の画面', '']) assert.equal(hasKeyLoose(s), false, s);
});
