@echo off
setlocal
cd /d "%~dp0engine\thesis"
echo Experimental local research. Requires Windows x64, Python 3.12, curl, and 15 GB free.
echo Downloads approximately 10 GB from public model and Python repositories.
python -I -c "import sys;sys.exit(0 if sys.version_info[:2]==(3,12) and sys.maxsize>2**32 else 1)" || goto failed
python -I -m venv venv || goto failed
venv\Scripts\python.exe -I -m pip install --only-binary=:all: --no-cache-dir -r requirements.txt || goto failed
venv\Scripts\python.exe -I -B weights.py || goto failed
venv\Scripts\python.exe -E -s -B embedding.py || goto failed
venv\Scripts\python.exe -I -B prepare_cpu.py || goto failed
venv\Scripts\python.exe -I -B inference.py --smoke || goto failed
echo Setup passed. Close existing Market Desk windows and use run_ai.bat.
exit /b 0
:failed
echo Setup failed. Retry setup after checking the error above. Standard Market Desk is still available.
pause
exit /b 1
