// wipe-old.js : 前の作りで工房の窓に置いていた鍵を、ページでいちばん先に消す(設計書_使いながら直すAI 20-2 の最後・安全点検 中-2)。持ち主の物(AI には変えられない)。
// ふつうの script(module でない)を <head> のいちばん上に置くので、AI の書いたどのプログラムよりも先に動く(ネット用に作る.mjs が、いちばん最初の script かを確かめる)。
// 名前は kagi-client.mjs の OLD_KEY_NAMES と同じ(試験 KG-19 が比べる)。消すだけで、守りの本体は鍵の取りかえ(20-7 の 3)
(function () {
  var names = ['nocode-koubou-gh-key', 'nocode-koubou-ai-key', 'nocode-koubou-ai-usage'];
  try {
    for (var i = 0; i < names.length; i++) window.localStorage.removeItem(names[i]);
  } catch (e) { /* 保存が使えない時は、消す物も無い */ }
})();
