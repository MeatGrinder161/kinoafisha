@echo off
cd /d "%~dp0"
if not exist node_modules\.bin\esbuild.cmd call npm.cmd ci
call npm.cmd run build || exit /b 1
powershell.exe -NoProfile -Command "$pass = Read-Host 'Set cashier password' -AsSecureString; if (!$pass.Length) {exit 1}; $env:PROKAT_PASSWORD = [Net.NetworkCredential]::new('', $pass).Password; dotnet run --urls http://127.0.0.1:5187"
pause
