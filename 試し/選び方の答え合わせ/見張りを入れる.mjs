// 試し/選び方の答え合わせ/見張りを入れる.mjs : 動かして確かめる.mjs が --import で入れる。読みこみの見張り(読みこみの見張り.mjs)を登録するだけ。
import { register } from 'node:module';
register(new URL('./読みこみの見張り.mjs', import.meta.url).href, import.meta.url, { data: { log: process.env.HA_RT_LOG } });
