# Downloads Lavalink v4.3.0 JAR into lavalink/Lavalink.jar
$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$lavalinkDir = Join-Path $PSScriptRoot "..\lavalink"
$jarPath = Join-Path $lavalinkDir "Lavalink.jar"
$url = "https://github.com/lavalink-devs/Lavalink/releases/download/4.3.0/Lavalink.jar"

New-Item -ItemType Directory -Force -Path $lavalinkDir | Out-Null

Write-Host "✦ Downloading Lavalink v4.3.0..." -ForegroundColor Magenta
if (Get-Command curl.exe -ErrorAction SilentlyContinue) {
    & curl.exe -fL --retry 3 -o $jarPath $url
    if ($LASTEXITCODE -ne 0) { throw "Download failed with exit code $LASTEXITCODE" }
} else {
    Invoke-WebRequest -Uri $url -OutFile $jarPath -UseBasicParsing
}
Write-Host "✓ Saved to $jarPath" -ForegroundColor Green
Write-Host "  Run start-lavalink.cmd to start the audio server." -ForegroundColor Gray
