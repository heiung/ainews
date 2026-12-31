@echo off
chcp 65001 >nul
title Tat AI News Server
powershell -NoProfile -ExecutionPolicy Bypass -Command "$conns = Get-NetTCPConnection -LocalPort 3077 -State Listen -ErrorAction SilentlyContinue; if (-not $conns) { Write-Output 'AI News server khong dang chay tren cong 3077.'; exit 0 }; $pids = $conns | Select-Object -ExpandProperty OwningProcess -Unique; foreach ($pidItem in $pids) { $proc = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $pidItem) -ErrorAction SilentlyContinue; if ($proc -and $proc.ParentProcessId) { $parent = Get-CimInstance Win32_Process -Filter ('ProcessId=' + $proc.ParentProcessId) -ErrorAction SilentlyContinue; if ($parent -and $parent.CommandLine -like '*preview_server.mjs*') { Stop-Process -Id $parent.ProcessId -Force -ErrorAction SilentlyContinue } }; Stop-Process -Id $pidItem -Force -ErrorAction SilentlyContinue }; Write-Output 'Da tat AI News server.' "
pause
