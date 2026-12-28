<#
.SYNOPSIS
    Generates mosquitto/config/passwd for PRAXIS with users praxis_mes and
    praxis_ot_engine, reading passwords from .env (if present) or prompting interactively.
#>
$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $repoRoot ".env"
$passwdFile = Join-Path $PSScriptRoot "config\passwd"

$cmd = Get-Command mosquitto_passwd -ErrorAction SilentlyContinue
if ($cmd) {
    $mosqPasswd = $cmd.Source
} elseif (Test-Path "C:\Program Files\mosquitto\mosquitto_passwd.exe") {
    $mosqPasswd = "C:\Program Files\mosquitto\mosquitto_passwd.exe"
} else {
    Write-Error "mosquitto_passwd not found. Install Eclipse Mosquitto (e.g. winget install EclipseFoundation.Mosquitto) and try again."
    exit 1
}

$mesUser = "praxis_mes"
$mesPass = $null
$otUser = "praxis_ot_engine"
$otPass = $null

if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        if ($_ -match "^\s*MQTT_MES_USER=(.+)$") { $mesUser = $Matches[1].Trim() }
        if ($_ -match "^\s*MQTT_MES_PASS=(.+)$") { $mesPass = $Matches[1].Trim() }
        if ($_ -match "^\s*MQTT_OT_USER=(.+)$")  { $otUser  = $Matches[1].Trim() }
        if ($_ -match "^\s*MQTT_OT_PASS=(.+)$")  { $otPass  = $Matches[1].Trim() }
    }
}

if (-not $mesPass -or $mesPass -eq "change_me_mes_password") {
    $sec = Read-Host -Prompt "Password for '$mesUser'" -AsSecureString
    $mesPass = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
}

if (-not $otPass -or $otPass -eq "change_me_ot_password") {
    $sec = Read-Host -Prompt "Password for '$otUser'" -AsSecureString
    $otPass = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
}

& $mosqPasswd -c -b $passwdFile $mesUser $mesPass
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

& $mosqPasswd -b $passwdFile $otUser $otPass
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Password file created: $passwdFile" -ForegroundColor Green
Write-Host "Configured users: $mesUser, $otUser" -ForegroundColor Cyan
