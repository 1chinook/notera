param(
    [switch]$NoBrowser,
    [switch]$StopOnly
)

$ErrorActionPreference = 'Stop'
try {
    [Console]::InputEncoding = [System.Text.Encoding]::UTF8
    [Console]::OutputEncoding = [System.Text.Encoding]::UTF8
} catch {}

$ProjectName = 'notera'
$OpenUrl = 'http://localhost:3004'
$ProjectDir = $PSScriptRoot
. (Join-Path (Split-Path -Parent $ProjectDir) '.araclar\launcher-common.ps1')

try {
    Write-Host "=== $ProjectName ===" -ForegroundColor Cyan

    Stop-PortProcess -Port 8003
    Stop-PortProcess -Port 3004
    if ($StopOnly) {
        Write-Host "[OK] $ProjectName durduruldu (Portlar: 8003, 3004)." -ForegroundColor Green
        exit 0
    }

    $nodeCmd = Get-Command node.exe -ErrorAction SilentlyContinue
    if (-not $nodeCmd) { throw "Node.js bulunamadi. Lutfen Node.js kurun." }
    $npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
    if (-not (Test-Path -LiteralPath (Join-Path $ProjectDir 'node_modules'))) {
        if (-not $npmCmd) { throw "node_modules eksik ancak npm.cmd bulunamadi." }
        Write-Host "[Kurulum] node_modules eksik; npm install calistiriliyor..." -ForegroundColor Yellow
        Push-Location $ProjectDir
        try {
            & $npmCmd.Source install
            if ($LASTEXITCODE -ne 0) { throw "npm install basarisiz oldu (Cikis kodu: $LASTEXITCODE)." }
        } finally { Pop-Location }
    }

    $tsxBin = Join-Path $ProjectDir 'node_modules\tsx\dist\cli.mjs'
    $backCmd = if (Test-Path -LiteralPath $tsxBin) {
        "`"$($nodeCmd.Source)`" `"$tsxBin`" watch src/server/index.ts"
    } else {
        "call `"$($npmCmd.Source)`" run dev:server"
    }

    $viteBin = Join-Path $ProjectDir 'node_modules\vite\bin\vite.js'
    $frontCmd = if (Test-Path -LiteralPath $viteBin) {
        "`"$($nodeCmd.Source)`" `"$viteBin`" --host --port 3004 --strictPort"
    } else {
        "call `"$($npmCmd.Source)`" run dev:client -- --port 3004 --strictPort"
    }

    $backendSvc = @{
        Name         = 'Notera Backend (Fastify)'
        Port         = 8003
        WorkDir      = $ProjectDir
        HealthUrl    = 'http://127.0.0.1:8003/api/health'
        TimeoutSec   = 45
        StartCommand = $backCmd
    }
    $frontendSvc = @{
        Name         = 'Notera Frontend (Vite)'
        Port         = 3004
        WorkDir      = $ProjectDir
        HealthUrl    = 'http://127.0.0.1:3004/'
        TimeoutSec   = 60
        StartCommand = $frontCmd
    }

    $bItem = Start-HiddenService -Service $backendSvc
    $fItem = Start-HiddenService -Service $frontendSvc

    Write-Host "[Bekleniyor] Backend (8003) ve Frontend (3004) port kontrolu..." -ForegroundColor Cyan
    Wait-ServiceReady -Name $backendSvc.Name -Port $backendSvc.Port -TcpOnly -TimeoutSec $backendSvc.TimeoutSec -WrapperProcess $bItem.Process -LogFile $bItem.LogFile
    Wait-ServiceReady -Name $frontendSvc.Name -Port $frontendSvc.Port -TcpOnly -TimeoutSec $frontendSvc.TimeoutSec -WrapperProcess $fItem.Process -LogFile $fItem.LogFile
    Write-Host "[Hazir] $ProjectName -> $OpenUrl (API: 8003)" -ForegroundColor Green

    if (-not $NoBrowser) {
        Write-Host "[Tarayici] Aciliyor: $OpenUrl" -ForegroundColor Cyan
        Start-Process $OpenUrl
    }
    exit 0
} catch {
    Write-Host "[HATA] $($_.Exception.Message)" -ForegroundColor Red
    if (-not $NoBrowser -and [Environment]::UserInteractive -and -not [Console]::IsInputRedirected) {
        try { $null = Read-Host 'Cikmak icin Enter tusuna basin' } catch {}
    }
    exit 1
}
