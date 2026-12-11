// 単位 W21-1(W22 も同じ確かめ): サイトのテンプレート(public/templates/<名前>/site.json)の形・書き出し・字の決まり
// 動かし方: node --test tests/templates.test.mjs   ブラウザは使わない。番号は使わない。書き先は 出力/_tmp/ の下だけ。
// public/templates/ の下の site.json を全部自動で見る(残りの 4 つが足されたら、同じ確かめがそのまま当たる)。
// 4 幅の Chrome は tests/templates-browser.mjs(W21-2)。
import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { checkSite, walkElements } from '../public/shared/model.mjs';
import { 気をつける事, splitSentences, countCommas } from '../public/shared/checks.mjs';
import { createStore } from '../lib/store.mjs';
import { createTemplates, TEMPLATE_NAMES } from '../lib/templates.mjs';
import { exportSite } from '../lib/export.mjs';
import { safeCleanTmp, IN_REPO } from './_片づけ.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// 文の決まり(ルール/文を確かめる.mjs)は作り手の PC にだけある。共有の置き場の中では、この 1 本を飛ばす
const KAISHA = IN_REPO ? null : path.resolve(ROOT, '..', '..', '..');
const TPL_DIR = path.join(ROOT, 'public', 'templates');
const TMP = path.join(ROOT, '出力', '_tmp', `tpl-${process.pid}`);
fs.mkdirSync(TMP, { recursive: true });
after(() => { try { safeCleanTmp(TMP, { workDir: ROOT, maxEntries: 5000 }); } catch { /* 次の回で掃除 */ } });

const names = fs.readdirSync(TPL_DIR, { withFileTypes: true }).filter((e) => e.isDirectory() && fs.existsSync(path.join(TPL_DIR, e.name, 'site.json'))).map((e) => e.name).sort();
const readSite = (name, from = TPL_DIR) => JSON.parse(fs.readFileSync(path.join(from, name, 'site.json'), 'utf8'));
const FIXED_TPL = path.join(ROOT, 'tests', 'fixtures', 'templates'); // 固定の写し(ミスの記録 B-9)
const count = (s, re) => (s.match(re) || []).length;
let seq = 0;

// テンプレートの写しを作って書き出す。口は lib/templates.mjs。
// 既知の穴(報告済み): 絵が 0 枚のテンプレートは、lib/templates.mjs が新しいサイトのフォルダを作らず 500 になる。その時だけ store の口で写す
function copyAndExport(name, mutate, from = TPL_DIR) {
  const store = createStore({ outDir: path.join(TMP, `o${++seq}`) });
  const tpl = createTemplates({ store, templatesDir: from });
  let o = tpl.open(name);
  let viaTemplates = o.ok;
  if (!o.ok) {
    const base = readSite(name, from);
    assert.equal(o.status, 500, JSON.stringify(o));
    assert.equal(base.絵.length, 0, '絵があるのに開けない');
    const made = store.createSite(name).site;
    o = { ok: true, site: { ...base, id: made.id, 名前: made.名前, 作った日時: made.作った日時, 保存した日時: made.保存した日時, 保存の番号: 1, 元のテンプレート: name } };
  }
  let site = o.site;
  if (mutate) { const c = structuredClone(site); mutate(c); site = c; }
  fs.writeFileSync(store.siteFile(site.id), JSON.stringify(site, null, 2) + '\n');
  const ex = exportSite({ store, id: site.id });
  return { site, ex, store, viaTemplates, dir: path.join(store.outDir, '書き出し', site.id) };
}

test('W21-1a テンプレートの置き場: 1 つ以上あり、名前は lib/templates.mjs の名簿の物だけ・id 名は フォルダの名前と同じ', () => {
  assert.ok(names.length >= 1, 'テンプレートが 1 つも無い');
  for (const n of names) {
    assert.ok(TEMPLATE_NAMES.includes(n), `名簿に無い名前: ${n}`);
    const s = readSite(n);
    assert.equal(s.形の版, 2, `${n}: 形の版は 2`);
    assert.equal('元のテンプレート' in s, false, `${n}: 元のテンプレートは入れない(開く時に付く)`);
    assert.ok(Array.isArray(s.絵), `${n}: 絵の名簿`);
    for (const rec of s.絵) assert.ok(fs.existsSync(path.join(TPL_DIR, n, '絵', rec.ファイル)), `${n}: 絵のファイルが無い ${rec.ファイル}`);
  }
});

for (const n of names) {
  test(`W21-1b ${n}: checkSite を通る・ページ 1 つ以上・1 ページに大見出し(h1)が 1 つ・動きの数は入れすぎない`, () => {
    const s = readSite(n);
    const r = checkSite(s);
    assert.equal(r.ok, true, JSON.stringify(r.errors.slice(0, 3)));
    for (const pg of s.ページ) {
      let h1 = 0, qa = 0, motions = 0;
      walkElements(pg.中身, (el) => {
        if (el.種類 === 'text' && el.中身.見出しの段 === 'h1') h1++;
        if (el.種類 === 'qa') qa++;
        if (el.動き && Object.keys(el.動き).length) motions++;
      });
      assert.equal(h1, 1, `${n}/${pg.名前}: h1 は 1 つ(${h1})`);
      assert.ok(motions <= 4, `${n}/${pg.名前}: 出てくる動きの箱が多すぎる(${motions})`);
    }
  });

  test(`W21-1c ${n}: lib/templates.mjs の口で写しが作れる(絵 0 枚でも)・写しも checkSite を通る`, (t) => {
    const store = createStore({ outDir: path.join(TMP, `open${++seq}`) });
    const tpl = createTemplates({ store, templatesDir: TPL_DIR });
    assert.ok(tpl.list().some((x) => x.名前 === n), '一覧に出る');
    const o = tpl.open(n);
    // 絵が 0 枚のテンプレートも開ける(ミスの記録 W20b。lib/templates.mjs の mkdir を外すと、ここが落ちる)
    assert.equal(o.ok, true, JSON.stringify(o));
    assert.equal(o.site.元のテンプレート, n);
    assert.equal(checkSite(o.site).ok, true);
  });

  test(`W21-1d ${n}: 書き出すと「気をつける事」が「絵の入っていない絵」だけ・ほかの知らせ 0・checks.mjs の知らせ 0・style= など札 0`, () => {
    const { ex, site, dir } = copyAndExport(n);
    assert.equal(ex.ok, true, JSON.stringify(ex));
    assert.equal(ex.ページ数, site.ページ.length);
    const other = ex.知らせ.filter((x) => x.コード !== '絵が空');
    assert.deepEqual(other, [], 'ほかの知らせ');
    assert.deepEqual(気をつける事(site), [], 'checks.mjs の知らせ(説明の無い絵・切れたリンク・読点・色)');
    let emptyImages = 0;
    for (const pg of site.ページ) walkElements(pg.中身, (el) => { if (el.種類 === 'image' && el.中身.絵 === '') emptyImages++; });
    assert.equal(ex.知らせ.filter((x) => x.コード === '絵が空').length, emptyImages, '空の絵の数と知らせの数が同じ');
    const html = fs.readdirSync(dir).filter((f) => f.endsWith('.html')).map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
    assert.equal(count(html, /style\s*=/gi), 0, 'style= が 0');
    assert.equal(count(html, /<style/gi), 0, '<style が 0');
    assert.equal(count(html, /<script(?![^>]*\ssrc=)/gi), 0, 'src の無い script が 0');
    assert.equal(count(html, /<[^>]*\son[a-z]+\s*=/gi), 0, 'on…= が 0');
    assert.equal(fs.readdirSync(dir).some((f) => f === 'img'), false, '絵のファイルを置いていない(絵の名簿が空のテンプレート)');
  });

  test(`W21-1e ${n}: 見本の字が 文を確かめる.mjs の決まりを通る(書き出した HTML。「、」3 つ以上・長い文・段落の文が多い が 0)`, { skip: IN_REPO ? '共有の置き場には文の決まりが無い' : false }, () => {
    const { ex, dir } = copyAndExport(n);
    assert.equal(ex.ok, true);
    const files = fs.readdirSync(dir).filter((f) => f.endsWith('.html')).map((f) => path.join(dir, f));
    const r = spawnSync(process.execPath, [path.join(KAISHA, 'ルール', '文を確かめる.mjs'), ...files], { encoding: 'utf8' });
    assert.equal(r.status, 0, `文を確かめる.mjs の出力:\n${(r.stdout || '').slice(-1200)}${(r.stderr || '').slice(-400)}`);
  });

  test(`W21-1f ${n}: 見本の字は うその固有名を書かない(実在らしい名前・電話・メールアドレス・https の外リンクは無い)・住所は〇の見本`, () => {
    const s = readSite(n);
    const texts = [];
    for (const pg of s.ページ) walkElements(pg.中身, (el) => {
      if (el.種類 === 'text' || el.種類 === 'button') texts.push(el.中身.字);
      if (el.種類 === 'qa') texts.push(el.中身.問い, el.中身.答え);
      if (el.中身 && el.中身.リンク && el.中身.リンク.外) texts.push(`外リンク ${el.中身.リンク.外}`);
    });
    const all = texts.join('\n');
    assert.equal(/https?:|@|\d{2,4}-\d{2,4}-\d{3,4}/.test(all), false, '電話番号・メール・外のリンクは入れない');
    assert.ok(/サンプル|〇〇/.test(all), '見本と分かる印(サンプル・〇〇)がある');
  });

  test(`W21-1g ${n}: 自分の「、」の数え方でも 1 文に 2 つまで(checks.mjs の数え方・文字・ボタン・問い・答え)`, () => {
    const s = readSite(n);
    const bad = [];
    for (const pg of s.ページ) walkElements(pg.中身, (el) => {
      const xs = el.種類 === 'qa' ? [el.中身.問い, el.中身.答え] : (el.種類 === 'text' || el.種類 === 'button') ? [el.中身.字] : [];
      for (const x of xs) for (const sen of splitSentences(x)) if (countCommas(sen).counted >= 3) bad.push(sen);
    });
    assert.deepEqual(bad, []);
  });
}

// ---------- 外すと落ちる ----------
test('W21-1x 外すと落ちる: 空の絵に「絵の id」を入れた写し・字に「、」を足した写し・style 属性を足した書き出しは、確かめが見つける', () => {
  const n = 'cafe'; // 絵の物がある固定の写し。本物のテンプレートは、写真を全部消す直しもある
  // 1. 絵の id が名簿に無い絵 → 「絵の入っていない絵」以外の知らせが出る
  const a = copyAndExport(n, (s) => {
    let done = false;
    for (const pg of s.ページ) walkElements(pg.中身, (el) => { if (!done && el.種類 === 'image') { el.中身.絵 = 'a9'; done = true; } });
  }, FIXED_TPL);
  assert.equal(a.ex.ok, true, JSON.stringify(a.ex));
  assert.ok(a.ex.知らせ.some((x) => x.コード !== '絵が空'), '絵の id を入れた写しに、ほかの知らせが出る');
  // 2. 「、」が 3 つの文 → 文を確かめる.mjs が落ちる
  const b = copyAndExport(n, (s) => {
    let done = false;
    for (const pg of s.ページ) walkElements(pg.中身, (el) => { if (!done && el.種類 === 'text' && el.中身.見出しの段 === 'p') { el.中身.字 = '店で焙煎した豆を、注文ごとにひいて、香りを確かめて、お出しします。'; done = true; } });
  }, FIXED_TPL);
  const files = fs.readdirSync(b.dir).filter((f) => f.endsWith('.html')).map((f) => path.join(b.dir, f));
  if (!IN_REPO) { // 文の決まりは作り手の PC にだけある
    const r = spawnSync(process.execPath, [path.join(KAISHA, 'ルール', '文を確かめる.mjs'), ...files], { encoding: 'utf8' });
    assert.notEqual(r.status, 0, '「、」が 3 つの文は文を確かめる.mjs が断る');
  }
  // 3. 説明の無い絵 → checks.mjs が見つける
  const c = copyAndExport(n, (s) => {
    let done = false;
    for (const pg of s.ページ) walkElements(pg.中身, (el) => { if (!done && el.種類 === 'image') { el.中身.説明 = ''; done = true; } });
  }, FIXED_TPL);
  assert.ok(気をつける事(c.site).length >= 1, '説明の無い絵を見つける');
  // 4. 知らない見た目の名前 → checkSite が断る
  const d = readSite(n, FIXED_TPL);
  d.ページ[0].中身.見た目 = { pc: { 知らない名前: 1 } };
  assert.equal(checkSite(d).ok, false);
});
