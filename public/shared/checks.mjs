// checks.mjs : 書き出す前の「気をつける事」(設計書 2-5・3-6・単位 21)
// 作っているサイトを見て、読みにくい所・足りない所を「知らせる」だけ。止めない・直さない。
// 外の部品なし・通信なし・ファイルを書かない。投げない(こわれた形でも、空の一覧か、見える所だけ返す)。
//
// 出す物:
//   気をつける事(site)  : [{場所, 種類, 文}] を返す。種類は下の 種類名 のどれか
//   まとめる(list)      : 種類ごとの数 [{種類, 件数, 文}] (「説明の無い絵が 2 つあります」の形)
//   contrastRatio(色1, 色2) : WCAG の明るさの比(1〜21)。色は #RRGGBB
//   countCommas(文) / splitSentences(文章) : 「、」の数え方(ルール/文を確かめる.mjs の写し。U21-2 で比べる)
//   種類名 / READABLE_RATIO(4.5) / COMMA_LIMIT(3)
// ここで見ない物(Chrome の窓で測る。単位 21 の画面側): 横にはみ出して切れる物・隠れたボタン。

import { LIMITS, SHAPE_NAMES } from './model.mjs';

export const 種類名 = Object.freeze({
  説明なし: '説明の無い絵',
  切れたリンク: '行き先が無いリンク',
  大見出しなし: '大見出しの無いページ',
  読点が多い: '「、」が多い文',
  読みにくい色: '読みにくい色の字',
  形で切れる: '中身が切れる形の箱', // 書き戻し 2 の 2-2: 形つきの箱に子がある(形の外にはみ出た所は切れる)
});

export const READABLE_RATIO = 4.5; // これより小さいと知らせる(4.5 ちょうどは出さない)
export const COMMA_LIMIT = 3; // 数えた「、」がこれ以上なら知らせる(1 文に 2 つまでは出ない)

// ---------- 「、」の数え方(ルール/文を確かめる.mjs の写し。8 章の決まり) ----------

const PARTICLES = ['から', 'まで', 'より', 'ので', 'のに', 'けど',
  'は', 'が', 'を', 'に', 'で', 'と', 'も', 'へ', 'や', 'の', 'ね', 'よ', 'て', 'し', 'だ', 'た', 'ら', 'り', 'ど', 'く'];
const NARABE_MAX = 12;
const WORD_RE = /[\p{L}\p{N}]/u;
const OPEN_ALL = new Set(['「', '『', '(', '（']);
const CLOSE_ALL = new Set(['」', '』', ')', '）']);
const TERM = new Set(['。', '!', '?', '！', '？']);

function endsWithParticle(seg) {
  return PARTICLES.some((p) => seg.endsWith(p));
}
function isNarabe(seg) {
  const chars = Array.from(seg.replace(/\s+/g, ''));
  return chars.length > 0 && chars.length <= NARABE_MAX && !endsWithParticle(chars.join(''));
}

export function countCommas(sentence) {
  let seg = '';
  let total = 0;
  let counted = 0;
  for (const ch of sentence) {
    if (ch === '、' || ch === '，') {
      total++;
      if (!isNarabe(seg)) counted++;
      seg = '';
    } else seg += ch;
  }
  return { total, counted };
}

export function splitSentences(text) {
  const out = [];
  let cur = '';
  let depth = 0;
  const chars = Array.from(text);
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    cur += ch;
    if (OPEN_ALL.has(ch)) depth++;
    else if (CLOSE_ALL.has(ch)) depth = Math.max(0, depth - 1);
    if (TERM.has(ch) && depth === 0) {
      while (i + 1 < chars.length && (TERM.has(chars[i + 1]) || CLOSE_ALL.has(chars[i + 1]))) {
        cur += chars[i + 1];
        i++;
      }
      out.push(cur);
      cur = '';
    }
  }
  if (cur.trim()) out.push(cur);
  return out.map((s) => s.trim()).filter((s) => WORD_RE.test(s));
}

// ---------- 色の読みやすさ(WCAG 2.x の式) ----------

const COLOR = /^#[0-9A-Fa-f]{6}$/;

function luminance(hex) {
  const ch = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function contrastRatio(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || !COLOR.test(a) || !COLOR.test(b)) return null;
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// ---------- 見る ----------

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const BPS = ['pc', 'tablet', 'phone']; // 上から順に引き継ぐ(小さい幅は、書かなければ上の幅と同じ)
const head = (s, n = 20) => {
  const a = Array.from(String(s));
  return a.slice(0, n).join('') + (a.length > n ? '…' : '');
};

// 1 ページの木をたどる(深さ・数は上限で止まる)。fn(要素, 親の背景の幅別の表)
function walkWithBg(root, fn) {
  const stack = [{ el: root, depth: 1, bg: {} }];
  let count = 0;
  while (stack.length) {
    const { el, depth, bg } = stack.pop();
    if (depth > LIMITS.深さ || !isObj(el) || ++count > LIMITS.要素数 * 2) continue;
    // 幅ごとの「いまの背景」: 自分で決めた物(小さい幅は、上の幅の自分の分も引き継ぐ)→ なければ親の物
    const own = (bp) => {
      const v = isObj(el.見た目) && isObj(el.見た目[bp]) ? el.見た目[bp].背景 : undefined;
      return typeof v === 'string' && COLOR.test(v) ? v : undefined;
    };
    const mine = {
      pc: own('pc') ?? bg.pc,
      tablet: own('tablet') ?? own('pc') ?? bg.tablet,
      phone: own('phone') ?? own('tablet') ?? own('pc') ?? bg.phone,
    };
    fn(el, mine);
    if (Array.isArray(el.子)) for (let i = el.子.length - 1; i >= 0; i--) stack.push({ el: el.子[i], depth: depth + 1, bg: mine });
  }
}

function textColorAt(el) {
  const out = {};
  let last;
  for (const bp of BPS) {
    const v = isObj(el.見た目) && isObj(el.見た目[bp]) ? el.見た目[bp].字の色 : undefined;
    if (typeof v === 'string' && COLOR.test(v)) last = v;
    out[bp] = last;
  }
  return out;
}

export function 気をつける事(site) {
  const list = [];
  try {
    if (!isObj(site) || !Array.isArray(site.ページ)) return list;
    const pages = site.ページ.slice(0, LIMITS.ページ数 + 1).filter(isObj);
    const pageIds = new Set();
    const boxIds = new Set();
    for (const pg of pages) {
      if (typeof pg.id === 'string') pageIds.add(pg.id);
      walkWithBg(pg.中身, (el) => {
        if (typeof el.id === 'string' && (el.種類 === 'box' || typeof el.飛び先 === 'string')) boxIds.add(el.id); // 箱か、飛び先の名前のある物
      });
    }
    for (const pg of pages) {
      const pname = `ページ「${head(typeof pg.名前 === 'string' ? pg.名前 : '', 20)}」`;
      let hasH1 = false;
      walkWithBg(pg.中身, (el, bg) => {
        const c = isObj(el.中身) ? el.中身 : {};
        const at = `${pname}/${typeof el.id === 'string' ? el.id : '?'}`;
        if (el.種類 === 'image') {
          if (typeof c.説明 !== 'string' || c.説明.trim() === '') {
            list.push({ 場所: at, 種類: 種類名.説明なし, 文: `${pname}に、説明の無い絵があります。見えない人のために、説明を入れてください。` });
          }
        }
        if ((el.種類 === 'text' || el.種類 === 'button') && isObj(c.リンク)) {
          const k = c.リンク;
          const lost = (k.ページ !== undefined && !pageIds.has(k.ページ)) || (k.箱 !== undefined && !boxIds.has(k.箱));
          if (lost) list.push({ 場所: at, 種類: 種類名.切れたリンク, 文: `${pname}に、行き先が無いリンクがあります。消したページか、消した飛び先(名前を外した物)を指しています。` });
        }
        // 形つきの箱(四角以外)に子がある: 形の外にはみ出た所は切れる(形は PC の値だけ)
        if (el.種類 === 'box' && Array.isArray(el.子) && el.子.length > 0) {
          const shape = isObj(el.見た目) && isObj(el.見た目.pc) ? el.見た目.pc.形 : undefined;
          if (typeof shape === 'string' && shape !== SHAPE_NAMES[0] && SHAPE_NAMES.includes(shape)) {
            list.push({ 場所: at, 種類: 種類名.形で切れる, 文: `${pname}に、形で切り抜いた箱の中に物があります。形からはみ出た所は切れます。` });
          }
        }
        if (el.種類 === 'text' && c.見出しの段 === 'h1') hasH1 = true;
        if ((el.種類 === 'text' || el.種類 === 'button') && typeof c.字 === 'string') {
          for (const s of splitSentences(c.字)) {
            if (countCommas(s).counted >= COMMA_LIMIT) {
              list.push({ 場所: at, 種類: 種類名.読点が多い, 文: `${pname}に、「、」が多い文があります。短く分けると読みやすくなります:「${head(s)}」` });
            }
          }
          const fg = textColorAt(el);
          for (const bp of BPS) {
            const r = contrastRatio(fg[bp], bg[bp]);
            if (r !== null && r < READABLE_RATIO) {
              list.push({ 場所: at, 種類: 種類名.読みにくい色, 文: `${pname}に、字と背景の色が近くて読みにくい字があります。` });
              break; // 1 つの字につき 1 件
            }
          }
        }
      });
      if (!hasH1) list.push({ 場所: pname, 種類: 種類名.大見出しなし, 文: `${pname}に、大見出しがありません。` });
    }
  } catch {
    // 知らせるだけの道具。こわれた形でも止めない
  }
  return list;
}

export function まとめる(list) {
  const counts = new Map();
  for (const x of Array.isArray(list) ? list : []) counts.set(x.種類, (counts.get(x.種類) ?? 0) + 1);
  return [...counts].map(([種類, 件数]) => ({ 種類, 件数, 文: `${種類}が ${件数} つあります` }));
}

// ---------- 場所の言い方(画面に出す用。機械の中の道を、人の言い方にする) ----------
// render.mjs の知らせの場所(「ページ(p1)/中身/子[1]/中身/説明」など)を、
// 「「トップ」のページの、2 番目の絵」「…の、文字『朝 8 時から…』」の形にする。番号は人の数え方(1 から・同じ種類の中で上から)。
// 分からない道は '' を返す(機械の道を、そのまま画面に出さない)。投げない。
const KIND_NAME = { box: '箱', text: '文字', image: '絵', button: 'ボタン' };
const flat = (t, n) => head(String(t).replace(/\s+/g, ' ').trim(), n);
const PLACE_PAGE = /^ページ\(([A-Za-z0-9]+)\)(?:\/中身((?:\/子\[\d+\])*)(?:\/中身\/(?:説明|絵|リンク))?)?$/;

export function 場所の言い方(site, 場所) {
  try {
    const s = String(場所 ?? '');
    if (s === '控え') return '控え';
    const a = /^絵\(([A-Za-z0-9]+)\)$/.exec(s);
    if (a) {
      const rec = isObj(site) && Array.isArray(site.絵) ? site.絵.find((x) => isObj(x) && x.id === a[1]) : null;
      const nm = rec && typeof rec.元の名前 === 'string' && rec.元の名前.trim() !== '' ? flat(rec.元の名前, 20) : '';
      return nm ? `絵の置き場の「${nm}」` : '絵の置き場の絵';
    }
    const m = PLACE_PAGE.exec(s);
    if (!m || !isObj(site) || !Array.isArray(site.ページ)) return '';
    const pg = site.ページ.find((x) => isObj(x) && x.id === m[1]);
    if (!pg) return '';
    const pname = `「${head(typeof pg.名前 === 'string' ? pg.名前 : '', 20)}」のページ`;
    const path = [...(m[2] || '').matchAll(/\[(\d+)\]/g)].map((x) => Number(x[1]));
    if (path.length === 0) return pname;
    let el = pg.中身;
    for (const i of path) { el = isObj(el) && Array.isArray(el.子) ? el.子[i] : undefined; if (!isObj(el)) return pname; }
    const kind = KIND_NAME[el.種類] || '物';
    const c = isObj(el.中身) ? el.中身 : {};
    if ((el.種類 === 'text' || el.種類 === 'button') && typeof c.字 === 'string' && c.字.trim() !== '') return `${pname}の、${kind}『${flat(c.字, 12)}』`;
    // 字が無い物は、同じ種類の中で上から数えた番号で言う
    let n = 0;
    let seen = 0;
    const stack = [pg.中身];
    while (stack.length) {
      const x = stack.pop();
      if (!isObj(x) || ++seen > LIMITS.要素数 * 2) continue;
      if (x.種類 === el.種類) n++;
      if (x === el) break;
      if (Array.isArray(x.子)) for (let i = x.子.length - 1; i >= 0; i--) stack.push(x.子[i]);
    }
    return `${pname}の、${n} 番目の${kind}`;
  } catch {
    return '';
  }
}
