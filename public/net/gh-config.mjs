// gh-config.mjs : 大きい直しの置き場の設定(設計書_使いながら直すAI 14 章)
// 空のあいだは、工房は GitHub に頼まない(紫のカードに「まだ準備中です」と出す)。
// 入れるのは持ち主の準備(組織・置き場・機械のアプリ)が済んだあと。ここは「変えてはいけない所」(public/net/**)。
//   REPO: '持ち主/置き場'(例 'kobo-org/kobo-site')
//   BOTS: 段の行を書いてよい機械の名前(例 'kobo-iru-kakari[bot]')。この名前の行だけ段に使う
//   TRIAL_HOST: 試しの工房の名前の後ろ(pr-<番号>. の後ろ)
export const REPO = 'Turning-Ideas/kobo';
export const BOTS = Object.freeze(['kobo-ireru[bot]']);
export const TRIAL_HOST = 'no-ko-do.pages.dev';
// STAGE: 機械の設定(機械/設定.json の「変えてよい所」)と同じにする。'all' = どの要望にも紫のカード / 'stage1' = 見た目・テンプレートだけ(設計書 19 章。試験が 2 つを比べる)
export const STAGE = 'all';
// 鍵の窓(設計書_使いながら直すAI 20 章): 工房の本番の住所と、鍵の窓の住所(同じ Pages の置き場の枝 kagi)
export const MAIN_ORIGIN = 'https://' + TRIAL_HOST;
export const KAGI_ORIGIN = 'https://kagi.' + TRIAL_HOST;
