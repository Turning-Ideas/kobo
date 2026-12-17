// 試し/選び方の答え合わせ/読みこみの見張り.mjs : public/shared/hajime.mjs が読みこまれたら、記録のファイルに 1 行書く(どの試験かは HA_RT_TEST)。
// 読みこみ自体は変えない(次の係にそのまま渡す)。
import fs from 'node:fs';
let LOG;
export function initialize(data) { LOG = data && data.log; }
export async function resolve(spec, ctx, next) {
  const r = await next(spec, ctx);
  if (LOG && /\/public\/shared\/hajime\.mjs(?:[?#].*)?$/.test(r.url)) fs.appendFileSync(LOG, `${process.env.HA_RT_TEST || '?'}\t${r.url}\t${ctx.parentURL || ''}\n`);
  return r;
}
