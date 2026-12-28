<#
.SYNOPSIS
    Gera o arquivo mosquitto/config/passwd para o PRAXIS com os usuários
    praxis_mes e praxis_ot_engine, lendo as senhas do .env (se existir)
    ou solicitando interativamente.
#>
$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $repoRoot ".env"
$passwdFile = Join-Path $PSScriptRoot "config\passwd"

# Localiza mosquitto_passwd no PATH ou no diretório padrão do Windows
$cmd = Get-Command mosquitto_passwd -ErrorAction SilentlyContinue
if ($cmd) {
    $mosqPasswd = $cmd.Source
} elseif (Test-Path "C:\Program Files\mosquitto\mosquitto_passwd.exe") {
    $mosqPasswd = "C:\Program Files\mosquitto\mosquitto_passwd.exe"
} else {
    Write-Error "mosquitto_passwd não encontrado. Instale o Eclipse Mosquitto (ex.: winget install EclipseFoundation.Mosquitto) e tente novamente."
    exit 1
}

# Carrega .env se existir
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
    $sec = Read-Host -Prompt "Senha para '$mesUser'" -AsSecureString
    $mesPass = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
}

if (-not $otPass -or $otPass -eq "change_me_ot_password") {
    $sec = Read-Host -Prompt "Senha para '$otUser'" -AsSecureString
    $otPass = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
}

# Cria/sobrescreve o arquivo passwd
& $mosqPasswd -c -b $passwdFile $mesUser $mesPass
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

& $mosqPasswd -b $passwdFile $otUser $otPass
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

Write-Host "Arquivo criado com sucesso: $passwdFile" -ForegroundColor Green
Write-Host "Usuários configurados: $mesUser, $otUser" -ForegroundColor Cyan
