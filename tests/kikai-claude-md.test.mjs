// 置き場の Claude への決まり(置き場の型/CLAUDE.md)と、頼みの型が、見張り(見張り.mjs)と食い違わないかを見る(設計書 15-2・U5)
// 本物の Claude は呼ばない。決まりの字と、見張りの決まりが同じ答えを出すかだけを見る。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { kindOf, checkChange, ownerOnly, checkHajimeText, HAJIME_HEADER, HAJIME_KEYS, HAJIME_PATH } from '../見張り.mjs';
import { TEMPLATE_ROOT } from './_片づけ.mjs';
import { HAJIME_DEFAULTS } from '../public/shared/render.mjs';

const MD = fs.readFileSync(path.join(TEMPLATE_ROOT, 'CLAUDE.md'), 'utf8');
const section = (n) => { const s = MD.indexOf(`## ${n}.`); const e = MD.indexOf('\n## ', s + 1); return MD.slice(s, e < 0 ? undefined : e); };
const ticks = (s) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]);
// 初めの見た目(hajime.mjs)の例: 元の値に「項目=値」を重ねた字を、見張りの形で見る(設計書_使いながら直すAI 17 章)
// 今の値は使わない(AI の大きい直しで変わると、例の答えが変わる。ミスの記録 B-9)
function hajimeVerdict(where) {
  const o = { ...HAJIME_DEFAULTS };
  for (const t of ticks(where).slice(1)) {
    const m = /^([^=]+)=(.+)$/.exec(t);
    if (!m) throw new Error('項目=値 の形でない: ' + t);
    o[m[1]] = /^-?\d+(?:\.\d+)?$/.test(m[2]) ? Number(m[2]) : m[2];
  }
  const text = `${HAJIME_HEADER}\nexport default ${JSON.stringify(o, null, 2)};\n`;
  return checkHajimeText(text).length ? '断る' : '受ける';
}
const REFUSE = '<!-- kobo:to-maker -->\nこれは安全のため AI では変えられません。作り手に回します';

// 例の 1 行に、見張りならどう答えるか
function verdict(row) {
  const [p] = ticks(row.where);
  if (!p) throw new Error('道が無い例: ' + row.ask);
  if (/足す|消す|名前を変える/.test(row.where)) return '断る';
  if (!kindOf(p)) return '断る';
  // 見張りは見本の絵を通すが、作る係の道具は字しか書けないので、決まりでは断る
  if (kindOf(p) === 'png') return '断る';
  if (kindOf(p) === 'hajime') return hajimeVerdict(row.where);
  if (kindOf(p) === 'css' && /@import|url\(|content:|expression\(/.test(row.where)) {
    const bad = ticks(row.where).slice(1).join(' ');
    const r = checkChange({ files: [{ path: p, status: 'M', added: 1, removed: 0, before: '.a{color:red}', after: `${bad} "x.css"; .a{color:red}` }] });
    return r.ok ? '受ける' : '断る';
  }
  return '受ける';
}

test('KC-1 例の 17 個: 決まりに書いた「受ける/断る」が、見張りの答えと同じ・受けると断るの両方がある', () => {
  const rows = section(6).split('\n').filter((l) => /^\| \d+ \|/.test(l)).map((l) => {
    const c = l.split('|').map((x) => x.trim());
    return { n: Number(c[1]), ask: c[2], where: c[3], answer: c[4] };
  });
  assert.equal(rows.length, 17);
  for (const r of rows) assert.equal(verdict(r), r.answer, `例 ${r.n}: ${r.ask}`);
  assert.ok(rows.some((r) => r.answer === '受ける') && rows.filter((r) => r.answer === '断る').length >= 5);
  // hajime.mjs の例: 受けると断るの両方がある
  const h = rows.filter((r) => ticks(r.where)[0] === HAJIME_PATH);
  assert.ok(h.filter((r) => r.answer === '受ける').length >= 3 && h.filter((r) => r.answer === '断る').length >= 3, h.map((r) => r.n).join());
});

test('KC-2 「いつでも変えてはいけない所」は、どれも段 1 の外(見張りが落とす)・機械と守りは持ち主の印が要る', () => {
  const lines2 = section(2).split('\n');
  const exc = lines2.filter((l) => l.startsWith('- 例外:'));
  assert.equal(exc.length, 1, '例外の行は 1 つ');
  assert.deepEqual(ticks(exc[0]).filter((t) => kindOf(t)), [HAJIME_PATH], '例外は hajime.mjs の 1 つだけ');
  const list = ticks(lines2.filter((l) => !l.startsWith('- 例外:')).join('\n')).filter((t) => !t.startsWith('.') || t === '.github/');
  assert.ok(list.length >= 15, list.join());
  for (const t of list) {
    const probe = t.endsWith('/') ? `${t}a.css` : t;
    assert.equal(kindOf(probe), null, t);
  }
  for (const t of ['.github/', '機械/', '見張り.mjs', 'CLAUDE.md']) assert.ok(list.includes(t), t);
  for (const p of ['.github/workflows/x.yml', '機械/門.mjs', '見張り.mjs', 'CLAUDE.md']) assert.equal(ownerOnly(p), true, p);
});

test('KC-3 段 1 の表・上限の数・断りの字が、見張りと機械と同じ', () => {
  const s1 = section(1);
  assert.match(s1, /ファイル 10 個まで・変える行 500 行まで/);
  assert.match(s1, /200KB まで/);
  for (const w of ['@import', 'url(', 'content:', 'expression(', 'behavior:', '-moz-binding', 'javascript:']) assert.ok(s1.includes(w), w);
  assert.equal(kindOf('public/v4/editor.css'), 'css');
  assert.equal(kindOf('public/templates/cafe/site.json'), 'json');
  assert.equal(kindOf('public/templates/cafe/見本.png'), 'png');
  assert.ok(MD.includes('```\n' + REFUSE + '\n```'), '断りの字');
  // 初めの見た目: 1 の表に道・1-1 に 11 の項目と濃さの差・見出しの順・3 に受ける/断るの例外
  assert.equal(kindOf(HAJIME_PATH), 'hajime');
  assert.ok(s1.includes('`' + HAJIME_PATH + '`'));
  for (const k of HAJIME_KEYS) assert.ok(s1.includes(k), k);
  for (const w of ['4.5:1', '3:1', '見出し1 >= 見出し2 >= 見出し3', '12〜32', '1.0〜2.5', '14〜96', '12〜40', '0〜40']) assert.ok(s1.includes(w), w);
  assert.ok(section(3).includes(HAJIME_PATH), '断り方に hajime.mjs の例外');
});

test('KC-4 頼みの型: 印 kobo-big・3 つの問い・@claude', () => {
  const t = fs.readFileSync(path.join(TEMPLATE_ROOT, '.github', 'ISSUE_TEMPLATE', 'kobo-big.md'), 'utf8');
  assert.match(t, /^---\n[\s\S]*\nlabels: kobo-big\n---\n/);
  for (const q of ['どこを:', 'どう困っている:', 'どうしたい:']) assert.ok(t.includes(q), q);
  assert.match(t, /\n@claude\n$/);
});

// 本番の試し(頼み 44 番)で、AI が画面の字を JS に直接書いて試験で落ちた。決まりに書いておく(ミスの記録 B-19)
test('KC-5 段「全部」の決まりに「画面の字は words.mjs」がある・名前は words.mjs と同じ', async () => {
  const s = section(1);
  const i = s.indexOf('### 1-2.');
  assert.ok(i >= 0, '1-2 がある');
  const all = s.slice(i);
  assert.ok(all.includes('`public/v4/words.mjs`'), '1-2 に words.mjs の道');
  assert.ok(all.includes('`NAMES`') && all.includes('`NOTICES`'), '1-2 に NAMES と NOTICES');
  const w = await import('../public/v4/words.mjs');
  assert.equal(typeof w.NAMES, 'object');
  assert.equal(typeof w.NOTICES, 'object');
});

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 鍵の窓(20 章)で、段「全部」の決まりが見張りとずれないように(public の中の持ち主の物は、1-2 に全部名前がある・上限の数が同じ)
test('KC-6 段「全部」の決まり(1-2): public の持ち主の物は全部名前がある・書いた物はどれも持ち主の物・上限の数と載るフォルダが見張りと名簿と同じ', async () => {
  const s = section(1);
  const all = s.slice(s.indexOf('### 1-2.'));
  const { LIMITS_ALL } = await import('../見張り.mjs');
  assert.ok(all.includes(`ファイル ${LIMITS_ALL.files} 個まで・変える行 ${LIMITS_ALL.lines} 行まで`), '上限の数');
  assert.ok(!all.includes('持ち主の確かめが要る直しです'), '古い決まり(持ち主の印)が残っていない');
  const walk = (dir, out = []) => { for (const e of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) { const p = `${dir}/${e.name}`; if (e.isDirectory()) walk(p, out); else out.push(p); } return out; };
  const pub = walk('public').filter((p) => ownerOnly(p) && !p.startsWith('public/kagi/'));
  assert.ok(pub.length >= 15, pub.join());
  for (const p of pub) assert.ok(all.includes('`' + p.split('/').pop() + '`') || all.includes('`' + p + '`'), `1-2 に名前が無い持ち主の物: ${p}`);
  assert.ok(all.includes('`public/kagi/`'));
  for (const name of ticks(all.split('\n').filter((l) => l.startsWith('  - ')).join('\n')).filter((t) => /\.(mjs|tmpl|json)$/.test(t) && t !== 'package.json').map((t) => t.replace(/^public\//, ''))) {
    const hits = walk('public').filter((p) => p.endsWith('/' + name));
    assert.ok(hits.length ? hits.every((p) => ownerOnly(p)) : ownerOnly(name), `1-2 に書いた ${name} は持ち主の物`);
  }
  // 置き場のいちばん上の持ち主の物も、1-2 か 2 に名前がある(安全点検 低-7)
  const top = fs.readdirSync(ROOT, { withFileTypes: true }).filter((e) => e.isFile() && ownerOnly(e.name)).map((e) => e.name);
  assert.ok(top.length >= 8, top.join());
  const both = all + '\n' + section(2);
  for (const n of top) assert.ok(both.includes('`' + n + '`'), `1-2 にも 2 にも名前が無い、いちばん上の持ち主の物: ${n}`);
  const roster = JSON.parse(fs.readFileSync(path.join(ROOT, 'public', 'net', '名簿.json'), 'utf8'));
  for (const d of roster.フォルダ) assert.ok(all.includes('`' + d + '`'), `載るフォルダ ${d}`);
});
