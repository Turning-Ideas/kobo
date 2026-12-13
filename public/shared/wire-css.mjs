// wire-css.mjs : ワイヤーフレームの表示の決まり(設計書 第 4 版 10 章)。
// 編集の窓(canvas.js)と作業スペースの小さな窓だけに足す。書き出し・下見には入らない(render.mjs は使わない)。
// サイトの値は変えない: 色・絵・影・動きを消し、灰色の箱と線で描くだけ。
// 守る事: 窓が断る書き方(url( ・ \ ・ @import ・ expression)を使わない(tests/wire.test.mjs が見る)。
export const WIRE_CSS = [
  'html,body{background:#f4f5f7!important}',
  '*,*::before,*::after{animation:none!important;transition:none!important;text-shadow:none!important;box-shadow:none!important}',
  // 箱: うすい灰色の面と点線(入れ子になるほど少し濃くなる)。背景の動き・背景の絵は消す
  '.box{background:rgba(107,114,128,.07)!important;background-image:none!important;outline:1px dashed #9ca3af!important;outline-offset:-1px;border-color:#9ca3af!important}',
  '.box::before,.box::after{display:none!important}',
  // 字: 灰色・ふつうの形(大きさと太さは残す=どこが見出しか分かる)
  '.txt,.txt *,.qa,.qa *{color:#4b5563!important;-webkit-text-fill-color:#4b5563!important;background:none!important;font-family:sans-serif!important}',
  // ボタン: 灰色の枠
  '.btn{background:#e5e7eb!important;background-image:none!important;color:#374151!important;-webkit-text-fill-color:#374151!important;border:1px solid #6b7280!important;font-family:sans-serif!important}',
  // 絵: 中身を隠して、灰色の面に × の線
  'img.pic{object-position:-99999px -99999px!important;min-height:40px;background-color:#e5e7eb!important;background-image:linear-gradient(to top right,transparent calc(50% - 1px),#9ca3af calc(50% - 1px),#9ca3af calc(50% + 1px),transparent calc(50% + 1px)),linear-gradient(to bottom right,transparent calc(50% - 1px),#9ca3af calc(50% - 1px),#9ca3af calc(50% + 1px),transparent calc(50% + 1px))!important;outline:1px solid #9ca3af!important;outline-offset:-1px}',
  // 決まった形の部品: 色を抜く
  '.kit{filter:grayscale(1)!important}',
  // 3D: 立体を隠して「3D」の置き場所の札
  '.kit-k-3d{position:relative;background:#e5e7eb!important;outline:1px dashed #6b7280!important;outline-offset:-1px;filter:none!important}',
  '.kit-k-3d .k3d-v{visibility:hidden!important}',
  '.kit-k-3d::after{content:"3D";position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font:700 28px sans-serif;color:#6b7280;letter-spacing:.1em}',
].join('\n');
