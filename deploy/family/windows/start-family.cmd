@echo off
setlocal
cd /d "%~dp0"
set "EBK_WORK_DIR=%CD%"
set "EBK_SERVER_HTTP_ADDR=127.0.0.1"
set "EBK_SERVER_HTTP_PORT=8081"
set "EBK_SERVER_ROOT_URL=http://127.0.0.1:8081/"
set "EBK_MCP_ENABLE_MCP=false"
set "EBK_MCP_READ_ONLY=true"
if not exist "data\family-secret.txt" (
    powershell.exe -NoProfile -Command "$b = New-Object byte[] 32; $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); try { $rng.GetBytes($b); [IO.File]::WriteAllText((Join-Path (Get-Location).Path 'data\family-secret.txt'), [BitConverter]::ToString($b).Replace('-','')) } finally { $rng.Dispose() }"
    if errorlevel 1 exit /b 1
)
set /p "EBK_SECURITY_SECRET_KEY="<"data\family-secret.txt"
if not defined EBK_SECURITY_SECRET_KEY (
    echo Could not read the private ledger secret.
    pause
    exit /b 1
)
echo Open http://127.0.0.1:8081/ in your browser.
ezbookkeeping.exe server run
if errorlevel 1 pause
