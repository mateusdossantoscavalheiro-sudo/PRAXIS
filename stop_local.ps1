<#
.SYNOPSIS
    Encerra os processos locais do PRAXIS (Mosquitto, Motor OT C#, Uvicorn e Vite).
#>
$targets = @("mosquitto", "PraxisOtEngine")
foreach ($name in $targets) {
    Get-Process -Name $name -ErrorAction SilentlyContinue | ForEach-Object {
        Stop-Process -Id $_.Id -Force
        Write-Host "Encerrado: $name (PID $($_.Id))" -ForegroundColor Yellow
    }
}

$ports = @(8000, 8002, 5050, 5173, 1884)
foreach ($port in $ports) {
    $conns = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue
    foreach ($c in $conns) {
        Stop-Process -Id $c.OwningProcess -Force -ErrorAction SilentlyContinue
        Write-Host "Porta $port liberada (PID $($c.OwningProcess))" -ForegroundColor Yellow
    }
}

Write-Host "PRAXIS encerrado." -ForegroundColor Green
