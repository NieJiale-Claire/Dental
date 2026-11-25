@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 goto missing
echo 安德鲁牙科课程系统：请保留本窗口，关闭窗口会停止本机服务。
echo 服务启动后，在浏览器打开 http://localhost:3210
echo 医生 /doctor/  前台 /reception/  财务 /finance/
echo 主管 /manager/  总部 /headquarters/
node server/main.mjs
pause
exit /b
:missing
echo 未找到 Node.js。请安装 Node.js 24 后重新打开本文件。
pause
