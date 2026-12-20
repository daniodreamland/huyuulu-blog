@echo off
chcp 65001 >nul
title 胡语录 · 本地预览
cd /d "%~dp0"

where node >nul 2>nul
if %errorlevel%==0 (
  node "scripts\dev.mjs" --open
  goto done
)

set "NODE_EXE=%USERPROFILE%\.dsh\dsh-runtimes\dsh-primary-runtime\dependencies\node\bin\node.exe"
if exist "%NODE_EXE%" (
  "%NODE_EXE%" "scripts\dev.mjs" --open
  goto done
)

echo.
echo  没有找到 Node.js。
echo  请先安装 Node.js 18 或更新版本：https://nodejs.org/
echo  安装后再双击本文件即可。
echo.
pause

:done
if errorlevel 1 (
  echo.
  echo  本地预览没有正常启动，请查看上面的提示。
  pause
)
