<#
.SYNOPSIS
    Inicia todos os serviços do PRAXIS localmente no Windows (SEM Docker).
    Cada serviço sobe em uma janela separada do PowerShell.
#>
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

$mosq = "C:\Program Files\mosquitto\mosquitto.exe"
if (-not (Test-Path $mosq)) {
    $cmd = Get-Command mosquitto -ErrorAction SilentlyContinue
    if ($cmd) { $mosq = $cmd.Source } else { Write-Error "Mosquitto não encontrado."; exit 1 }
}

Write-Host "Iniciando PRAXIS (100% nativo Windows)..." -ForegroundColor Cyan

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root'; & '$mosq' -c mosquitto/config/mosquitto.conf -v" -WindowStyle Normal
Start-Sleep -Seconds 1

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\ot-engine-csharp'; dotnet run" -WindowStyle Normal
Start-Sleep -Seconds 1

Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\mes-core-python'; uvicorn app:app --host 127.0.0.1 --port 8000 --reload" -WindowStyle Normal
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\vision-service-python'; uvicorn vision_api:app --host 127.0.0.1 --port 8002" -WindowStyle Normal
Start-Process powershell -ArgumentList "-NoExit", "-Command", "cd '$root\twin-3d-web'; npm.cmd run dev" -WindowStyle Normal

Write-Host "Serviços iniciados!" -ForegroundColor Green
Write-Host "  MES Core:       http://127.0.0.1:8000  (Cadastro local: /local-admin)"
Write-Host "  Digital Twin:   http://127.0.0.1:5173"
Write-Host "  Vision OpenCV:  http://127.0.0.1:8002/health"
Write-Host "  OT Engine WS:   ws://127.0.0.1:5050/ws/twin"
Write-Host "  Mosquitto UNS:  127.0.0.1:1884"
