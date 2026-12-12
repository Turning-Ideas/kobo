// 手引きの確かめ(ミスの記録 A-15・設計書_使いながら直すAI 16 章・決定事項 2026-12-10 / 18・19)
// 置き場は工房専用の組織。デザイナーは GitHub のアカウントも鍵づくりも要らず、持ち主が作った「工房の鍵」を貼るだけ。
// デザイナーに鍵を作らせる・組織に招く・承認する形に戻ったら落ちる。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const top = join(here, '..');
// 置き場の型は、工房では 置き場の型/、置き場の中ではいちばん上
const designerPath = [join(top, '置き場の型', 'デザイナーの手引き.md'), join(top, 'デザイナーの手引き.md')].find(existsSync);
// 持ち主の準備は工房の外(設計のフォルダ)。置き場の中には無いので、その時は見ない
const ownerPath = join(top, '..', 'ノーコードサイト工房_使いながら直すAI', '手引き', '持ち主の準備.md');

test('TB-1 デザイナーの手引き: 工房の鍵を貼るだけ。GitHub のアカウント・鍵づくり・招待は無い', () => {
  assert.ok(designerPath, 'デザイナーの手引きが無い');
  const t = readFileSync(designerPath, 'utf8');
  // 2026-12-12: 鍵は工房に貼らず、鍵の窓に入れる形になった(設計書 20 章。点検 D-2)
  assert.match(t, /鍵は工房には貼らず、\*\*\[鍵の窓を開く\]\*\*/);
  assert.match(t, /工房の鍵を貼り、\*\*\[鍵を入れる\]\*\*/);
  assert.match(t, /押す人の名簿/);
  assert.match(t, /\[この中身で行う\]/);
  assert.match(t, /\[鍵の窓で戻す\]/);
  assert.doesNotMatch(t, /鍵を工房に貼|このブラウザにだけ残ります/);
  assert.match(t, /`kobo1:`/);
  assert.match(t, /GitHub のアカウントは要りません/);
  assert.match(t, /依頼者/);
  for (const old of [/Fine-grained tokens/, /Resource owner/, /\[Join\]/, /承認するまで使えません/, /Generate token/]) assert.doesNotMatch(t, old, String(old));
  const prep = t.slice(t.indexOf('## はじめに(端末ごとに 1 回の準備)'), t.indexOf('## 頼む'));
  assert.ok((prep.match(/^### /gm) || []).length <= 3, '準備は 3 節まで');
});

test('TB-2 持ち主の準備: 工房専用の組織・招待なし・持ち主が 1 人 2 本作り、工房の鍵にまとめて会って貼る', { skip: !existsSync(ownerPath) }, () => {
  const t = readFileSync(ownerPath, 'utf8');
  assert.match(t, /New organization/);
  assert.match(t, /デザイナーは組織に招きません/);
  assert.match(t, /Do not require administrator approval/);
  assert.match(t, /組織の\*\* Settings → Developer settings → GitHub Apps/);
  assert.match(t, /`<組織の名前>\/kobo`/);
  assert.match(t, /\*\*Public\(公開\)\*\*/); // 決定 2026-12-10 / 16
  assert.match(t, /期限: \*\*1 年\*\*/); // 決定 2026-12-10 / 19 の Q23
  assert.match(t, /持ち主の道具\/工房の鍵を作る\.html/);
  assert.match(t, /その場で貼る/);
  assert.match(t, /もう 1 つ作業場/); // 16-9 の 4
  assert.match(t, /ふだんの鍵は使いません/); // 決定 17
  for (const old of [/\[Invite member\]/, /Require administrator approval/, /Pending requests/, /Collaborators and teams/, /90 日ごとに来ます/]) assert.doesNotMatch(t, old, String(old));
});

test('TB-3 デザイナーの手引き: 鍵はもう一度もらう・準備中は持ち主へ(校閲 2026-12-10。ミスの記録 A-22)', () => {
  const t = readFileSync(designerPath, 'utf8');
  assert.match(t, /持ち主にもう一度もらってください/);
  assert.match(t, /「まだ準備中です」: [^\n]*持ち主に知らせ/);
  assert.doesNotMatch(t, /別のパソコンでは、もう一度貼ります/);
  assert.doesNotMatch(t, /準備中[^\n]*作り手に渡/);
});

test('TB-4 持ち主の準備: 手順 9 の 3 種の鍵も AI に見せない(校閲 2026-12-10)', { skip: !existsSync(ownerPath) }, () => {
  const t = readFileSync(ownerPath, 'utf8');
  const rule = t.slice(t.indexOf('**大事な決まり**'), t.indexOf('## '));
  assert.match(rule, /手順 9 で作る鍵\(GitHub の鍵・Claude の鍵・工房の鍵\)も、AI に見せない/);
});

test('TB-5 持ち主の準備: 大きい直しの回数の上限は、機械の設定の数と同じ(ミスの記録 B-8)', { skip: !existsSync(ownerPath) }, () => {
  const t = readFileSync(ownerPath, 'utf8');
  const limits = JSON.parse(readFileSync(join(top, '機械', '設定.json'), 'utf8'))['上限'];
  assert.ok(t.includes(`1 つの頼みで ${limits['頼み1つ']} 回まで`), '1 つの頼みの回数');
  // 1 回のお金は 作る.mjs の MAX_BUDGET_USD と同じ・「仮」と書かない(費用点検 2026-12-11 の 4・5)
  const usd = Number(/MAX_BUDGET_USD = (\d+(?:\.\d+)?)/.exec(readFileSync(join(top, '機械', '作る係', '作る.mjs'), 'utf8'))[1]);
  assert.ok(t.includes(`1 回で使ったお金が ${usd} ドルを超えると止まります`), '1 回のお金');
  assert.doesNotMatch(t, /ドルは仮/);
  if (limits['1日の全体'] === null) {
    assert.match(t, /1 日の回数の上限はありません/, '設定が null の時は「上限なし」と書く(決定事項 2026-12-11 / 30)');
    assert.doesNotMatch(t, /1 日では、全体で \d+ 回まで/);
  } else {
    assert.ok(t.includes(`1 日では、全体で ${limits['1日の全体']} 回までです`), '1 日の全体の回数');
    assert.doesNotMatch(t, /1 日の回数の上限はありません/);
  }
});
