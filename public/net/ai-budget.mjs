// ai-budget.mjs : AI 欄の月の目安(1 か月 50 ドル)の数え(AI チャット欄 設計書 3-4・第 2 稿の直し 11。単位 A2)
// DOM に触れない。入れ物(localStorage と同じ形)と今の時刻は引数で差しかえられる(試験用)。
// 額は画面に出さない(【決定】2026-12-09 / 9)。本当の止め役は、各自が Anthropic の管理画面でかける上限。
// 値段(2026-12-10 に claude-api の資料で確かめた。Sonnet 5.5): 100 万 tokens あたり 入力 2 ドル・出力 10 ドル・
//   キャッシュ書きこみ(5 分)2.50 ドル(入力の 1.25 倍)・キャッシュ読み 0.10 ドル。
// 数の単位は「1000 万分の 1 ドル」(UNIT)の整数。値段の表の数 = 1 token あたりの UNIT。小数の誤差を出さない。
// 値段の数は、この表の 1 か所だけに置く(ミスの記録 N9 の型。試験が、ほかのファイルに無い事を見る)。

export const USAGE_STORE_NAME = 'nocode-koubou-ai-usage';
export const UNIT_PER_DOLLAR = 10000000;
export const PRICES = Object.freeze({ input: 20, output: 100, cacheWrite: 25, cacheRead: 1 });
export const MONTHLY_LIMIT = 50 * UNIT_PER_DOLLAR;
export const MAX_TOKENS = 4000;
export const SYSTEM_TOKENS_GUESS = 3000; // system の文の見込み(多め)
const JST_MS = 9 * 60 * 60 * 1000;

function defaultStore() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

// 日本時間の YYYY-MM(ブラウザの時間帯の設定に頼らない)
export function monthKey(now = Date.now()) {
  const d = new Date(Number(now) + JST_MS);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const tok = (n) => (Number.isInteger(n) && n > 0 ? n : 0);

// usage(Anthropic の答えの usage)の額(UNIT の整数)
export function costOf(usage) {
  const u = usage && typeof usage === 'object' ? usage : {};
  return tok(u.input_tokens) * PRICES.input
    + tok(u.output_tokens) * PRICES.output
    + tok(u.cache_creation_input_tokens) * PRICES.cacheWrite
    + tok(u.cache_read_input_tokens) * PRICES.cacheRead;
}

// この回の最大の額の見込み。字 1 つを 2 tokens と多めに見る。入力は全部キャッシュ書きこみの値段で数える(多めの側)
export function maxCostOf({ chars = 0, maxTokens = MAX_TOKENS } = {}) {
  const c = Number.isInteger(chars) && chars > 0 ? chars : 0;
  return (c * 2 + SYSTEM_TOKENS_GUESS) * PRICES.cacheWrite + tok(maxTokens) * PRICES.output;
}

// 今月の使った額。保存の字が無い・こわれている・月が違う時は 0(こわれた時はその月を数え直す=第 2 稿の直し 11)
export function readSpent({ now = Date.now(), store = defaultStore() } = {}) {
  const m = monthKey(now);
  let raw = null;
  try { raw = store ? store.getItem(USAGE_STORE_NAME) : null; } catch { return 0; }
  if (typeof raw !== 'string') return 0;
  try {
    const v = JSON.parse(raw);
    if (!v || v.v !== 1 || v.month !== m || !Number.isSafeInteger(v.spent) || v.spent < 0) return 0;
    return v.spent;
  } catch {
    return 0;
  }
}

// 送ってよいか: 今月の合計 + この回の最大 ≦ 50 ドル
export function canSend({ now = Date.now(), chars = 0, store = defaultStore() } = {}) {
  return readSpent({ now, store }) + maxCostOf({ chars }) <= MONTHLY_LIMIT;
}

// 答えが来たら足す(形が違っても・断られても・切れても。お金はかかっている)。戻り 足したあとの額(保存できなければ null)
export function add({ now = Date.now(), usage, store = defaultStore() } = {}) {
  const spent = readSpent({ now, store }) + costOf(usage);
  try {
    if (!store) return null;
    store.setItem(USAGE_STORE_NAME, JSON.stringify({ v: 1, month: monthKey(now), spent }));
    return spent;
  } catch {
    return null;
  }
}
