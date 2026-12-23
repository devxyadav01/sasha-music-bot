# Starts Sasha's Lavalink v4 audio node
$ErrorActionPreference = "Stop"

$lavalinkDir = Join-Path $PSScriptRoot "..\lavalink"
$jarPath = Join-Path $lavalinkDir "Lavalink.jar"

if (-not (Test-Path $jarPath)) {
    Write-Host "× Lavalink.jar not found. Running download script first..." -ForegroundColor Yellow
    & (Join-Path $PSScriptRoot "download-lavalink.ps1")
}

Push-Location $lavalinkDir
try {
    Write-Host "✦ Starting Sasha Lavalink v4 audio engine on 127.0.0.1:2333..." -ForegroundColor Magenta
    java -Xmx1G -jar Lavalink.jar
} finally {
    Pop-Location
}
