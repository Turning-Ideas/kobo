// ネット版だけの数(設計書 3-6)。ネット版の数はここ 1 か所に置く。
// PC 版と同じはずの数(絵 1 枚 10MB・縦横 8000・保存の中身 5MB・書き出しの決まり)は、ここに写さず、芯(N2・N3・N9)から読む。
// N0b の結果で上げうる(100MB・絵の合計 30MB)ときは、この 2 つの数だけを変える。【仮】
const MB = 1024 * 1024;

export const NET_LIMITS = Object.freeze({
  // 1 サイトの絵の合計(隠した絵も含む)
  imagesTotalBytes: 30 * MB, // N0b(2026-12-08 Chrome 158)の結果で 16 → 30。PC の Chrome・Edge でも見る
  // 保存の HTML 1 つ
  saveHtmlBytes: 100 * MB, // N0b の結果で 50 → 100
});
