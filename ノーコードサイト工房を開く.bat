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
node "%~dp0open.mjs"
if errorlevel 1 pause
exit /b
rem desc: ノーコードサイト工房を開く(8830 番。この窓を閉じると止まる)
rem caution: 8830 番が使われていたら、別の番号にせず止まる
