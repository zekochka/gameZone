@echo off
setlocal
cd /d "%~dp0"
if not exist ".venv\Scripts\python.exe" (
    where py >nul 2>&1
    if errorlevel 1 (
        python -m venv .venv
    ) else (
        py -3 -m venv .venv
    )
    if errorlevel 1 exit /b 1
)
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check --prefer-binary --no-compile -r requirements.txt
if errorlevel 1 exit /b 1
".venv\Scripts\python.exe" -m streamlit run app.py --server.address 127.0.0.1 --server.port 8515 --server.headless false --server.showEmailPrompt false --browser.gatherUsageStats false
exit /b %errorlevel%

