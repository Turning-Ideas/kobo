// 橋の入口(鍵の窓の住所で、小窓として入れられた時だけ動く)
import * as cfg from '../net/gh-config.mjs';
import { startBridge } from './bridge.mjs';
if (window.location.origin === cfg.KAGI_ORIGIN && window.parent !== window) startBridge();
