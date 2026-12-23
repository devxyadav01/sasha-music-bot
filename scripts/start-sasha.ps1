# Starts Sasha Discord bot (builds if dist/ missing)
$ErrorActionPreference = "Stop"

$rootDir = Join-Path $PSScriptRoot ".."
Push-Location $rootDir
try {
    if (-not (Test-Path ".env")) {
        Write-Host "× .env not found. Copy .env.example to .env and add your DISCORD_TOKEN and DISCORD_CLIENT_ID." -ForegroundColor Red
        exit 1
    }

    if (-not (Test-Path "node_modules")) {
        Write-Host "◌ Installing dependencies..." -ForegroundColor Cyan
        npm.cmd install
    }

    if (-not (Test-Path "dist\index.js")) {
        Write-Host "◌ Building TypeScript..." -ForegroundColor Cyan
        npm.cmd run build
    }

    Write-Host "✦ Starting Sasha..." -ForegroundColor Magenta
    npm.cmd start
} finally {
    Pop-Location
}
