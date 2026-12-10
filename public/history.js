// history.js : 戻す・やり直す(設計書 2-2 の「戻す/やり直す」・6-2 の U9)
// 素の ES module。DOM に触れない(Node の試験でそのまま動く)。
//
// 出す物:
//   HISTORY_LIMIT                    : 戻せる回数の上限(50【案】。設計書 2-2)
//   createHistory(site, {limit, onChange}) : 履歴を作る。site は JSON の形のサイト。写しを持つ(外から書きかえられても壊れない)
//     h.get()                        : いまの形の写し(書きかえても履歴に響かない)
//     h.apply(命令, {まとめ})        : 変更を 1 回として積む。命令(draft)=写しを直す関数。新しい形を return してもよい。
//                                      まとめ(文字列)を付けると「引いている間・字を打っている間」: 同じ まとめ の続きは 1 回にまとまる。
//                                      手を離す・欄を出る・Enter・別の まとめ に変わる時に閉じる(h.close())。
//                                      続き: true を付けると、新しい「戻す」の段を積まず、直前の段に含める(自動の直し=箱の高さの見張りが使う)。
//                                      積んだ段が 1 つも無い時は、ふつうに積む。開いている まとめ は閉じない・変えない。やり直しの列は、ふつうと同じく捨てる。
//                                      戻り: 変わったら true / 変わらなければ false(積まない)
//     h.close()                      : まとめを閉じる(手を離した時・欄を出た時・Enter)
//     h.undo() / h.redo()            : 戻す・やり直す(まとめの途中なら先に閉じる)。戻り true/false(できない時 false)
//     h.canUndo() / h.canRedo()      : 押せるか
//     h.counts()                     : {戻せる, やり直せる}
//     h.replace(site)                : 開き直し・控えから開く時。形を入れかえ、履歴を空にする
//     h.version()                    : 形が変わるたびに 1 増える数(単位 8 の「変更があれば 2 秒後に保存」が見る)
//     h.subscribe(fn)                : 変わった事を知らせる。fn({種類, 版, 戻せる, やり直せる})。戻り値で解除。
//                                      種類 = 'apply'|'undo'|'redo'|'replace'|'close'
//   keyAction(e)                     : キーイベント(ctrlKey/metaKey/shiftKey/key/altKey)から 'undo'|'redo'|null
//
// 単位 8(app.js)がつなぐ所:
//   - 引く・ずらす: pointerdown で同じ まとめ 名(例 `move:e5`)で h.apply を続け、pointerup で h.close()
//   - 数・字の欄: input のたびに h.apply(…, {まとめ:`field:e5:字の大きさ`})、blur か Enter で h.close()
//   - ボタン・消す・複製: まとめ なしで h.apply(…)
//   - 保存の表示: h.subscribe で「変更あり」を受け、2 秒後に保存。保存の番号はこの履歴の外(サーバーの値)
//   - 欄に文字を打っている最中に Ctrl+Z を押した時は、ブラウザ標準の取り消しに任せるか h.close() してから h.undo() にするかは app.js が決める
//   - 戻した後は、画面の選択が消えた要素を指さないよう、app.js が選びを確かめる

export const HISTORY_LIMIT = 50;

const copy = (x) => JSON.parse(JSON.stringify(x));

export function createHistory(site, opts = {}) {
  const limit = Number.isInteger(opts.limit) && opts.limit > 0 ? opts.limit : HISTORY_LIMIT;
  let current = copy(site);
  let past = []; // 文字(JSON)で持つ。外から触れない
  let future = [];
  let openKey = null; // 開いているまとめ
  let openBase = null; // まとめを開いた時の形(JSON)。閉じた時に変わっていなければ積みを取り消す
  let ver = 0;
  const listeners = new Set();

  const notify = (種類) => {
    const info = { 種類, 版: ver, 戻せる: past.length, やり直せる: future.length };
    for (const fn of [...listeners]) {
      try { fn(info); } catch { /* 受け手のミスで履歴を止めない */ }
    }
  };

  // まとめを閉じる。戻り: 閉じたか
  const closeQuiet = () => {
    if (openKey === null) return false;
    if (past.length && past[past.length - 1] === openBase && JSON.stringify(current) === openBase) past.pop(); // 結局変わらなかった
    openKey = null;
    openBase = null;
    return true;
  };

  const api = {
    get: () => copy(current),
    apply(命令, { まとめ, 続き } = {}) {
      if (typeof 命令 !== 'function') throw new TypeError('命令は関数です');
      const key = typeof まとめ === 'string' && まとめ ? まとめ : null;
      const amend = 続き === true && past.length > 0;
      if (!amend && openKey !== null && openKey !== key) closeQuiet();
      const before = JSON.stringify(current);
      const draft = copy(current);
      const r = 命令(draft);
      const next = r === undefined ? draft : r;
      const after = JSON.stringify(next);
      if (after === before) return false; // 変わらない物は積まない
      if (amend) {
        // 続き: 段は積まない(直前の段に含める)。まとめも閉じない・変えない
      } else if (openKey === null || openKey !== key) {
        past.push(before);
        if (past.length > limit) past.shift();
        if (key !== null) { openKey = key; openBase = before; }
      }
      future = []; // 戻した後に新しい変更をしたら、やり直しの列を捨てる
      current = JSON.parse(after);
      ver += 1;
      notify('apply');
      return true;
    },
    close() {
      if (closeQuiet()) notify('close');
    },
    undo() {
      closeQuiet();
      if (!past.length) return false;
      future.push(JSON.stringify(current));
      current = JSON.parse(past.pop());
      ver += 1;
      notify('undo');
      return true;
    },
    redo() {
      closeQuiet();
      if (!future.length) return false;
      past.push(JSON.stringify(current));
      if (past.length > limit) past.shift();
      current = JSON.parse(future.pop());
      ver += 1;
      notify('redo');
      return true;
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
    counts: () => ({ 戻せる: past.length, やり直せる: future.length }),
    replace(newSite) {
      current = copy(newSite);
      past = [];
      future = [];
      openKey = null;
      openBase = null;
      ver += 1;
      notify('replace');
    },
    version: () => ver,
    subscribe(fn) {
      if (typeof fn !== 'function') throw new TypeError('受け手は関数です');
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
  };
  if (typeof opts.onChange === 'function') listeners.add(opts.onChange);
  return api;
}

export function keyAction(e) {
  if (!e || e.altKey) return null;
  if (!(e.ctrlKey || e.metaKey)) return null;
  const k = String(e.key || '').toLowerCase();
  if (k === 'z') return e.shiftKey ? 'redo' : 'undo';
  if (k === 'y' && !e.shiftKey) return 'redo';
  return null;
}
