// public/v4/start.js : はじめの画面(設計書 第 4 版 4-1 と 7-3 の W23)
// 部品の約束(app.js の頭): export function mount(studio)。
//   サイトを開いている時(studio.site.read() がある時)は何もしない。/v4/ を ?site= なしで開いた時だけ、app.js が呼んで画面を出す。
// 画面: 上にカード 6 枚(空白+テンプレート。見本の絵+名前だけ)・下に「作ったサイト」のカード。説明の文は置かない。
//   押すと、テンプレートの写し(または空のサイト)が新しいサイトとして開く(/v4/?site=<新しい番号> へ)。
// 守る事: ① JS に日本語を直接書かない(コメントは可)。画面の字は words.mjs から。サイトの値と口の日本語の名前は K の表に Unicode の書き方で持つ。
//   ② innerHTML は使わない(DOM で組む。サイトの名前など使う人の字は textContent だけ)。③ style 属性と style タグを書かない。
// サーバーの口は今のまま(GET /api/templates・POST /api/templates/open・GET/POST /api/sites・控えの口)。

import { NAMES, NOTICES, tip } from './words.mjs';
import { icon } from './icons.mjs';
import { kuchi } from '../shared/kuchi.mjs';
// 日時の字(ISO)を「12/07 10:20」にする(この PC の時刻で)。読めない字は短くして返す(古い画面の start.js の写し。v4 は古い start.js に頼らない)
function formatWhen(iso) {
  const t = Date.parse(iso);
  if (typeof iso !== 'string' || Number.isNaN(t)) return String(iso || '').replace('T', ' ').slice(0, 16);
  const d = new Date(t);
  const z = (n) => String(n).padStart(2, '0');
  return `${z(d.getMonth() + 1)}/${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())}`;
}

// コードポイントの並びから字を作る(JS に日本語を直接書かないため。書く道具が \uXXXX を日本語に戻すので、数で持つ)
const u = (...cp) => String.fromCodePoint(...cp);
const K = {
  name: u(0x540d, 0x524d),                                  // 名前
  site: u(0x30b5, 0x30a4, 0x30c8),                          // サイト
  tpl: u(0x30c6, 0x30f3, 0x30d7, 0x30ec, 0x30fc, 0x30c8),    // テンプレート
  openable: u(0x958b, 0x3051, 0x308b),                      // 開ける
  saved: u(0x4fdd, 0x5b58, 0x3057, 0x305f, 0x65e5, 0x6642),  // 保存した日時
  backups: u(0x63a7, 0x3048),                               // 控え
  bigNotes: u(0x63a7, 0x3048, 0x306e, 0x77e5, 0x3089, 0x305b), // 控えの知らせ
  took: u(0x53d6, 0x3063, 0x305f, 0x65e5, 0x6642),           // 取った日時
  pageCount: u(0x30da, 0x30fc, 0x30b8, 0x306e, 0x6570),      // ページの数
  sample: u(0x898b, 0x672c) + '.png',                       // 見本.png
};

// テンプレートの名簿(ASCII の名前 → words.mjs の NAMES のキー)。サーバーの返事がこの外の名前なら、カードにしない
const TPL_KEY = { cafe: 'tplCafe', shop: 'tplShop', product: 'tplProduct', profile: 'tplProfile', event: 'tplEvent' };
// ワイヤーフレーム(灰色の下がき。設計書_ワイヤーフレーム.md)。テンプレートの下の 2 つ目の組に並べる。開き方はテンプレートと同じ
const WIRE_KEY = { 'wire-works': 'wireWorks', 'wire-corp': 'wireCorp', 'wire-blog': 'wireBlog' };
// 口の「出来る」表の名前(日本語の並びを JS に直接書かない決まり=W5-1)
const CAN = kuchi[String.fromCodePoint(0x51fa, 0x6765, 0x308b)];
const CAN_LIST = String.fromCodePoint(0x4e00, 0x89a7);
const CAN_BACKUP = String.fromCodePoint(0x63a7, 0x3048);
const SITE_ID = /^[a-z0-9]{12}$/;

function el(tag, cls, attrs) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (attrs) for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  return e;
}
const siteHref = (id) => `/v4/?site=${encodeURIComponent(id)}`;
const go = (id) => { location.href = siteHref(id); };

function cssOnce(studio, href) {
  if (!studio || typeof studio.css !== 'function') return;
  const have = [...document.head.querySelectorAll('link')].some((l) => l.href.endsWith('/v4/' + href));
  if (!have) studio.css(href);
}

export async function mount(studio) {
  if (studio && studio.site && typeof studio.site.read === 'function' && studio.site.read()) return false; // サイトを開いている時は出さない
  if (document.getElementById('v4-start')) return false;
  cssOnce(studio, 'start.css');
  let gate = null; // ネット版だけ: { mod, startup }(PC 版は null のまま。何も読まない)
  if (kuchi.MODE === 'net') {
    try {
      const mod = await import(new URL('../net/net-panel.js', import.meta.url).href);
      const c = await mod.checkNet({ kuchi, doc: document, win: window });
      gate = { mod, startup: c.startup };
    } catch {
      gate = null;
    }
    if (!gate || !gate.startup.ok) { // 確かめが通らない時は、カードを作らず、止まる画面だけにする
      document.body.classList.add('v4-is-start');
      if (gate) gate.mod.mountNetPanel({ kuchi, studio: null, doc: document, win: window, startup: gate.startup });
      return true;
    }
  }
  await show(gate);
  return true;
}

async function show(gate) {
  document.body.classList.add('v4-is-start');
  const root = el('main', 'v4-start', { id: 'v4-start', 'data-v4': 'start' });
  const msg = el('p', 'v4-start-msg', { role: 'alert' });
  msg.hidden = true;
  const say = (text) => { msg.textContent = text || ''; msg.hidden = !text; };

  // ---- 上: カード 6 枚(空白+テンプレート) ----
  const tplHead = el('h2', 'v4-start-h');
  tplHead.textContent = NAMES.templates;
  const cards = el('ul', 'v4-cards');
  const busyOf = () => root.querySelectorAll('button[data-card]');
  let busy = false;
  const setBusy = (b) => { busy = b; for (const x of busyOf()) x.disabled = b; };
  let netPanel = null; // ネット版の押す所(下で root を置いてから付ける)
  // 今の 1 件をおきかえる前に、保存していない物があれば先に問う(ネット版だけ。やめたら undefined)
  const guarded = async (run) => {
    if (!netPanel) return run();
    const g = await netPanel.guard(run);
    return g.ran ? g.value : undefined;
  };

  const wireHead = el('h2', 'v4-start-h');
  wireHead.textContent = NOTICES.wireHead;
  const wireCards = el('ul', 'v4-cards');
  wireCards.setAttribute('data-v4', 'start-wire');

  function makeCard(id, label, list = cards) {
    const li = el('li', 'v4-cards-item');
    const b = el('button', 'v4-card', { type: 'button', 'data-card': id, title: label, 'aria-label': label });
    const pic = el('span', 'v4-card-pic');
    pic.dataset.tpl = id;
    const name = el('span', 'v4-card-name');
    name.textContent = label;
    b.append(pic, name);
    li.append(b);
    list.append(li);
    return { button: b, pic };
  }

  const blank = makeCard('blank', NAMES.blank);
  blank.pic.classList.add('is-blank');
  blank.pic.append(icon('add'));
  blank.button.addEventListener('click', async () => {
    if (busy) return;
    await guarded(async () => {
      setBusy(true); say('');
      const r = await kuchi.createSite(NAMES.newSite);
      const s = r.body && r.body[K.site];
      if (r.ok && s && SITE_ID.test(String(s.id))) { go(s.id); return; }
      say((r.body && r.body.message) || NOTICES.somethingWrong);
      setBusy(false);
    });
  });

  const tr = await kuchi.listTemplates();
  const tplRows = tr.ok && tr.body && Array.isArray(tr.body[K.tpl]) ? tr.body[K.tpl] : [];
  for (const row of tplRows) {
    const id = row && typeof row[K.name] === 'string' ? row[K.name] : '';
    const isWire = Object.hasOwn(WIRE_KEY, id);
    if (!Object.hasOwn(TPL_KEY, id) && !isWire) continue;
    const c = isWire ? makeCard(id, NAMES[WIRE_KEY[id]], wireCards) : makeCard(id, NAMES[TPL_KEY[id]]);
    const img = el('img', 'v4-card-img', { alt: '', decoding: 'async' });
    img.addEventListener('error', () => { // 見本の絵が無い時は、色の面と絵記号
      img.remove();
      c.pic.classList.add('is-noimg');
      c.pic.append(icon('templates'));
    });
    img.src = `/templates/${id}/${encodeURIComponent(K.sample)}`;
    c.pic.append(img);
    c.button.addEventListener('click', async () => {
      if (busy) return;
      await guarded(async () => {
        setBusy(true); say('');
        const r = await kuchi.openTemplate(id);
        const s = r.body && r.body[K.site];
        if (r.ok && s && SITE_ID.test(String(s.id))) { go(s.id); return; }
        say((r.body && r.body.message) || NOTICES.tplOpenFailed);
        setBusy(false);
      });
    });
  }

  // ---- 下: 作ったサイト ----
  const sitesBox = el('section', 'v4-start-sites');
  const sitesHead = el('h2', 'v4-start-h');
  sitesHead.textContent = NAMES.mySites;
  const sitesList = el('ul', 'v4-sites');
  const panel = el('section', 'v4-bk', { 'data-v4': 'start-backups', 'aria-label': NAMES.fromBackup });
  panel.hidden = true;
  sitesBox.append(sitesHead, sitesList, panel);
  sitesBox.hidden = true;

  wireHead.hidden = !wireCards.children.length;
  wireCards.hidden = !wireCards.children.length;
  root.append(tplHead, cards, wireHead, wireCards, msg, sitesBox);
  document.body.append(root);

  if (gate) { // ネット版: 「途中の物の 1 行」と「保存したファイルを開く」を、カードの下に置く
    const netSlot = el('div', 'v4-start-net');
    root.append(netSlot);
    netPanel = gate.mod.mountNetPanel({ kuchi, studio: null, doc: document, win: window, startup: gate.startup, slot: netSlot, go });
  }

  if (!CAN[CAN_LIST]) return; // ネット版は「作ったサイト」の欄を出さない
  const lr = await kuchi.listSites();
  if (!lr.ok || !lr.body || !Array.isArray(lr.body[K.site])) { say(NOTICES.listFailed); return; }
  const rows = lr.body[K.site];
  const big = new Set((Array.isArray(lr.body[K.bigNotes]) ? lr.body[K.bigNotes] : []).map((x) => x && x.id));
  sitesBox.hidden = rows.length === 0;

  async function showBackups(site, opener) {
    panel.textContent = '';
    panel.hidden = false;
    const head = el('div', 'v4-bk-head');
    const h = el('h2', 'v4-bk-title', { tabindex: '-1' });
    h.textContent = NAMES.fromBackup;
    const who = el('span', 'v4-bk-site');
    who.textContent = site.label;
    const close = el('button', 'v4-ib v4-bk-close', { type: 'button', title: tip('close'), 'aria-label': tip('close') });
    close.append(icon('close'));
    close.addEventListener('click', () => { panel.textContent = ''; panel.hidden = true; if (opener) opener.focus(); });
    head.append(h, who, close);
    const note = el('p', 'v4-bk-msg', { role: 'alert' });
    note.hidden = true;
    const list = el('ul', 'v4-bk-list');
    panel.append(head, note, list);
    h.focus();
    const r = await kuchi.listBackups(site.id);
    const items = r.ok && r.body && Array.isArray(r.body[K.backups]) ? r.body[K.backups] : null;
    if (!items) { note.textContent = NOTICES.backupFailed; note.hidden = false; return; }
    if (items.length === 0) { note.textContent = NOTICES.backupEmpty; note.hidden = false; return; }
    for (const b of items) {
      const li = el('li', 'v4-bk-row');
      const btn = el('button', 'v4-bk-item', { type: 'button', 'data-backup': String(b[K.name]) });
      const when = el('span', 'v4-bk-when');
      when.textContent = formatWhen(b[K.took]);
      btn.append(when);
      if (b[K.openable] === true) {
        if (Number.isInteger(b[K.pageCount])) {
          const pg = el('span', 'v4-bk-pages', { title: NAMES.pages, 'aria-label': NAMES.pages });
          pg.append(icon('pages'));
          const n = el('span', 'v4-bk-n');
          n.textContent = String(b[K.pageCount]);
          pg.append(n);
          btn.append(pg);
        }
        btn.addEventListener('click', async () => {
          for (const x of list.querySelectorAll('button')) x.disabled = true;
          note.hidden = true;
          const o = await kuchi.openBackupAsNew(site.id, b[K.name]);
          const s = o.body && o.body[K.site];
          if (o.ok && s && SITE_ID.test(String(s.id))) { go(s.id); return; }
          note.textContent = (o.body && o.body.message) || NOTICES.backupOpenFailed;
          note.hidden = false;
          for (const x of list.querySelectorAll('button')) x.disabled = x.dataset.broken === '1';
        });
      } else {
        btn.disabled = true;
        btn.dataset.broken = '1';
        btn.title = NOTICES.backupBroken;
        btn.append(icon('warn'));
      }
      li.append(btn);
      list.append(li);
    }
  }

  for (const s of rows) {
    const id = s && typeof s.id === 'string' ? s.id : '';
    if (!SITE_ID.test(id)) continue;
    const li = el('li', 'v4-site');
    const label = s[K.openable] ? String(s[K.name]) : id;
    if (s[K.openable]) {
      const a = el('a', 'v4-site-open', { href: siteHref(id), 'data-site': id });
      const nm = el('span', 'v4-site-name');
      nm.textContent = String(s[K.name]);
      const when = el('span', 'v4-site-when');
      when.textContent = formatWhen(s[K.saved]);
      a.append(nm, when);
      li.append(a);
    } else {
      // 壊れたサイトの title は、サーバーの理由の字を入れず、短い決まった文にする(安全点検 軽-4)
      const bad = el('p', 'v4-site-bad', { 'data-site': id, title: NAMES.brokenSite });
      bad.append(icon('warn'));
      const t = el('span', 'v4-site-bad-text');
      t.textContent = NAMES.brokenSite;
      bad.append(t);
      li.append(bad);
    }
    if (big.has(id)) {
      const w = el('span', 'v4-site-big', { title: NOTICES.backupBig, 'aria-label': NOTICES.backupBig, role: 'img' });
      w.append(icon('warn'));
      li.append(w);
    }
    if (CAN[CAN_BACKUP]) { // ネット版は控えが無いので、押す所を出さない
      const bk = el('button', 'v4-site-backup', { type: 'button', 'data-backup-of': id, title: tip('fromBackup'), 'aria-label': tip('fromBackup') });
      bk.append(icon('undo'));
      bk.addEventListener('click', () => showBackups({ id, label }, bk));
      li.append(bk);
    }
    sitesList.append(li);
  }
}
