#!/bin/bash
# 字の形の大きさを測る(設計書 第 4 版 書き戻し 2 の 8 章 問い 1。持ち主の OK 2026-12-16)。
# Google Fonts の CSS を 1 つずつ読み、中の woff2 の大きさ(頭だけ)を足す。字のファイルは工房に入れない。送るのは字の名前だけ。
#   bash 試し/字の大きさを測る.sh
OUT="$(dirname "$0")/../出力/_tmp/fonts-measure"
mkdir -p "$OUT"
UA='Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
measure() { # $1=名前(+ でつなぐ) $2=太さ
  local f="$OUT/$1_$2.css"
  curl -s -A "$UA" "https://fonts.googleapis.com/css2?family=$1:wght@$2&display=swap" -o "$f"
  local n; n=$(grep -c 'url(' "$f")
  local sum; sum=$(grep -o 'https://[^)]*' "$f" | xargs -P 16 -I{} curl -sI {} | tr -d '\r' | awk 'tolower($1)=="content-length:"{s+=$2} END{print s+0}')
  # ラテン文字だけ(latin と latin-ext の枠)を別に数える
  echo "$1 $2 枚数=$n 合計=$((sum/1024))KB"
}
for fam in "Noto+Sans+JP" "Zen+Kaku+Gothic+New" "M+PLUS+1p" "Noto+Serif+JP" "Shippori+Mincho" "Zen+Old+Mincho" "Zen+Maru+Gothic" "M+PLUS+Rounded+1c" "Klee+One" "Yusei+Magic" "Dela+Gothic+One" "Inter" "Montserrat" "Playfair+Display" "Lora"; do
  measure "$fam" 400
done
for fam in "Noto+Sans+JP" "Zen+Kaku+Gothic+New" "Noto+Serif+JP" "Shippori+Mincho" "Zen+Maru+Gothic"; do
  measure "$fam" 700
done
