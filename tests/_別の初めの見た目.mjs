// 試験だけ: public/shared/hajime.mjs を、11 個とも違う値に差しかえて読ませる(node --import で使う)。ファイルは書きかえない。
import { registerHooks } from 'node:module';

export const OTHER = {
  本文の字の大きさ: 19, 本文の行の高さ: 1.75, 字の色: '#101010', 地の色: '#fdf6e3',
  見出し1の大きさ: 44, 見出し2の大きさ: 34, 見出し3の大きさ: 23,
  ボタンの字の大きさ: 19, ボタンの色: '#1d4ed8', ボタンの字の色: '#fefefe', ボタンの丸み: 14,
};

registerHooks({
  load(url, context, nextLoad) {
    if (url.endsWith('/public/shared/hajime.mjs')) {
      return { format: 'module', shortCircuit: true, source: `export default ${JSON.stringify(OTHER)};\n` };
    }
    return nextLoad(url, context);
  },
});
