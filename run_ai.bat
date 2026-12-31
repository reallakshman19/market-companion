@echo off
setlocal
cd /d "%~dp0"
if not exist engine\thesis\venv\Scripts\python.exe goto install
if not exist engine\thesis\model\cpu.onnx goto install
set "MARKET_AI_MODE=thesis"
set "MARKET_B_AI=1"
set "MARKET_B_EVIDENCE=1"
call run_market_desk.bat
exit /b %errorlevel%
:install
echo Run setup_ai.bat first. For standard mode use run_market_desk.bat.
pause
exit /b 1
