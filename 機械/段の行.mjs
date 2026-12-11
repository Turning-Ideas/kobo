// 段の行を作る(設計書_使いながら直すAI 12-2・15-2・15-5 の 5・8)
// 工房の画面は public/net/gh-call.mjs の readState で、入れるアプリの書いた行だけを読む。
// ここは「決まった形」と「決まった言葉」だけで行を作る。AI や人の書いた字は入れない(見張りの理由だけは、形を整えて入れる)。
import { STATES } from '../public/net/gh-call.mjs';

const SHA = /^[0-9a-f]{40}$/;
const VER = /^kobo-ban-\d{8}-\d{4}$/;

export const NOTES = Object.freeze({
  working: 'AI が直しを作り始めました',
  checking: 'AI が直しを出しました。確かめています',
  passed: '試しの工房ができました。開いて見てください',
  testFail: '確かめ(試験)で落ちました。言い直してください',
  watchFail: '見張りで落ちました。言い直してください',
  buildFail: '試しの工房を作れませんでした。作り手に知らせてください',
  conflict: 'ほかの直しとぶつかりました。言い直してください',
  ownerOnly: 'この直しは、持ち主が GitHub で中身を見て入れます',
  notReady: 'まだ全員に入れられる段ではありません',
  rebasing: '全員の工房が先に進んでいました。合わせ直しています',
  merged: '全員の工房に入りました',
  closed: 'やめました',
  reverted: '前の版に戻しました',
  revertNo: '戻せませんでした',
  limitDay: 'きょうの上限です。あした言い直してください',
  limitPerson: 'あなたのきょうの上限です。あした言い直してください',
  limitRequest: 'この頼みの上限です。作り手に知らせてください',
  timeout: '時間切れです。言い直すかやめてください',
  stopped: 'AI の作業が止まりました。言い直してください',
  noPull: 'AI が直しを出しませんでした。言い直してください',
  toMaker: 'AI では直せない頼みでした。作り手に知らせてください',
  busy: 'ほかの直しが動いています。少しあとで言い直してください',
});

// 見張りや戻す機械の理由を、1 行ずつ整える(人を呼ぶ @・HTML の形・見えない字を外し、1 行 120 字・全部で 300 字まで)
export function cleanReasons(list) {
  const out = [];
  let total = 0;
  for (const raw of Array.isArray(list) ? list : []) {
    const s = String(raw).replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '').replace(/[@<>`]/g, '').trim().slice(0, 120);
    if (!s) continue;
    if (total + s.length > 300) break;
    total += s.length;
    out.push('- ' + s);
  }
  return out;
}

// 戻り: 書きこみの本文(1 行目が段の行・2 行目からが字)
export function stateLine({ state, pr = null, sha = null, base = null, ver = null } = {}, noteKey, reasons = []) {
  if (!STATES.includes(state)) throw new Error('段の名前が違います');
  if (pr !== null && !(Number.isInteger(pr) && pr > 0 && pr < 1e9)) throw new Error('番号の形');
  if (sha !== null && !SHA.test(sha)) throw new Error('指紋の形');
  if (base !== null && !SHA.test(base)) throw new Error('main の指紋の形');
  if (ver !== null && !VER.test(ver)) throw new Error('版の名前の形');
  if (noteKey !== undefined && !Object.hasOwn(NOTES, noteKey)) throw new Error('言葉の名前が違います');
  let head = `<!-- kobo:state=${state}`;
  if (pr !== null) head += ` pr=${pr}`;
  if (sha !== null) head += ` sha=${sha}`;
  if (base !== null) head += ` base=${base}`;
  if (ver !== null) head += ` ver=${ver}`;
  head += ' -->';
  const lines = [head];
  if (noteKey) lines.push(NOTES[noteKey]);
  lines.push(...cleanReasons(reasons));
  return lines.join('\n');
}
