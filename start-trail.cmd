@echo off
setlocal
cd /d "%~dp0"
set "FINAGENT_FORCE_PROD_LOAD=1"
set "ELECTRON_RUN_AS_NODE="
rem This launcher is for interactive use, even from a test-oriented shell.
set "FINAGENT_E2E_HIDDEN="
set "FINAGENT_E2E_VISIBLE=1"
rem Node spawn(shell:false) needs a native executable on Windows, not bunx.cmd.
if not defined FINAGENT_PI_COMMAND (
  if exist "%APPDATA%\npm\node_modules\bun\bin\bunx.exe" set "FINAGENT_PI_COMMAND=%APPDATA%\npm\node_modules\bun\bin\bunx.exe"
)
if exist "%LOCALAPPDATA%\Programs\longbridge\longbridge.exe" set "PATH=%LOCALAPPDATA%\Programs\longbridge;%PATH%"
if not exist "apps\electron\dist\renderer\index.html" (
  echo Run bun.cmd run build:electron first.
  exit /b 1
)
if /i "%~1"=="--milvus" (
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\milvus-memory\service.ps1" -Action Start -Port 18881
  if errorlevel 1 exit /b 1
  set "TRAIL_MEM0_URL=http://127.0.0.1:18881"
  set "TRAIL_MEM0_API_KEY="
  set /p "TRAIL_MEM0_API_KEY="<"%LOCALAPPDATA%\Trail\milvus-memory\api-key"
  if errorlevel 1 exit /b 1
)
set "TRAIL_ELECTRON=apps\electron\node_modules\electron\dist\electron.exe"
if not exist "%TRAIL_ELECTRON%" set "TRAIL_ELECTRON=node_modules\electron\dist\electron.exe"
"%TRAIL_ELECTRON%" "apps\electron\src\main\index.js"
endlocal
