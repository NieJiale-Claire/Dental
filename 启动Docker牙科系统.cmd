@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
where docker >nul 2>nul
if errorlevel 1 goto missing
docker compose up -d --wait --wait-timeout 90 app
if errorlevel 1 goto failed
echo.
echo 安德鲁牙科系统已在Docker中启动，可关闭此窗口。
echo 总入口 http://127.0.0.1:3210/
echo 医生 http://127.0.0.1:3210/doctor/
echo 前台 http://127.0.0.1:3210/reception/
echo 财务 http://127.0.0.1:3210/finance/
echo 门店主管 http://127.0.0.1:3210/manager/
echo 总部 http://127.0.0.1:3210/headquarters/
echo 账号密码见 docs\分岗位网页设计补充_20261101.md
echo 数据保存在Docker的try_adc_data卷，不要删除数据卷。
pause
exit /b 0
:missing
echo 未找到Docker，请先打开已安装的Docker Desktop。
pause
exit /b 1
:failed
echo 启动未成功，请保留上面的提示并反馈。确认Docker Desktop正在运行，3210端口未被其他本地服务占用。
pause
exit /b 1
