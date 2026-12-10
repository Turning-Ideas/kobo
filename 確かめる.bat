@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found.
  if exist "node-missing.txt" type "node-missing.txt"
  pause
  exit /b 1
)
node "%~dp0%~n0.mjs" %*
echo.
pause
exit /b
rem desc: ノーコードサイト工房の自動の確かめを全部動かして、結果を見せる
rem caution: --画面も を付けて動かすと、ブラウザ(画面なし)も動かすので時間がかかる
