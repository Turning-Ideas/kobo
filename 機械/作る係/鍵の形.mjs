// 字の中に鍵らしい形があるかを見る(設計書_使いながら直すAI 18-12 の 2・18-14)。作る係と出す係が使う。
// 置き場は公開で、記録も包みも外の人が見られる。1 つでも当たれば、出さずに止める。
export const KEY_SHAPES = Object.freeze([
  /sk-ant-[A-Za-z0-9_-]{8,}/,
  /gh[pousr]_[A-Za-z0-9]{20,}/,
  /github_pat_[A-Za-z0-9_]{20,}/,
  /-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----/,
]);

// secrets: 今持っている本物の鍵。字そのもの・16 字ずつの切れはし・base64 も探す
export function hasKey(text, secrets = []) {
  const s = String(text);
  if (KEY_SHAPES.some((re) => re.test(s))) return true;
  for (const key of secrets) {
    if (typeof key !== 'string' || key.length < 16) continue;
    if (s.includes(key)) return true;
    for (let i = 0; i + 16 <= key.length; i += 8) if (s.includes(key.slice(i, i + 16))) return true;
    if (s.includes(Buffer.from(key).toString('base64').slice(0, 24))) return true;
  }
  return false;
}
