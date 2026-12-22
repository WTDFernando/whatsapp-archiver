# WhatsApp Archiver - Build Deployment Package
#
# Creates a clean, self-contained .zip you can copy to another PC. It:
#   - Excludes node_modules (contains native binaries compiled for THIS machine;
#     the target PC's setup.ps1 reinstalls them), personal data, and session files.
#   - Downloads the current Node.js LTS (win-x64) and bundles it under vendor\node\,
#     so the client PC needs NO pre-installed Node.js at all.
#
# Requires internet access on THIS machine to fetch the Node.js build (once - it's
# cached locally under %TEMP% for subsequent rebuilds).

$ErrorActionPreference = 'Stop'
Set-Location -Path $PSScriptRoot

$outputName = "whatsapp-archiver-deploy.zip"
$outputPath = Join-Path (Split-Path $PSScriptRoot -Parent) $outputName

$excludeDirs = @('node_modules', '.wwebjs_auth', '.wwebjs_cache', 'Downloads', 'Client Works', 'logs', '.git', 'vendor')
$excludeFiles = @('archive.db', 'archive.db-wal', 'archive.db-shm', 'MessageLog.xlsx', 'MessageLog.xlsx.tmp', 'state.json', 'settings.json', 'debug.log', $outputName)

function Get-BundledNode {
    param([string]$DestVendorDir)

    Write-Host "Resolving current Node.js LTS release..." -ForegroundColor Yellow
    $index = Invoke-RestMethod -Uri 'https://nodejs.org/dist/index.json'
    $lts = $index | Where-Object { $_.lts } | Sort-Object { [version]($_.version.TrimStart('v')) } -Descending | Select-Object -First 1
    if (-not $lts) { throw "Could not determine a current Node.js LTS release from nodejs.org/dist/index.json" }

    $version = $lts.version  # e.g. "v20.17.0"
    $zipName = "node-$version-win-x64.zip"
    $baseUrl = "https://nodejs.org/dist/$version"

    Write-Host "  Using Node.js $version" -ForegroundColor Green

    $cacheDir = Join-Path $env:TEMP "whatsapp-archiver-node-cache\$version"
    New-Item -ItemType Directory -Path $cacheDir -Force | Out-Null
    $zipPath = Join-Path $cacheDir $zipName

    if (-not (Test-Path $zipPath)) {
        Write-Host "  Downloading $zipName (cached for future rebuilds)..." -ForegroundColor Yellow
        Invoke-WebRequest -Uri "$baseUrl/$zipName" -OutFile $zipPath
    } else {
        Write-Host "  Using cached $zipName" -ForegroundColor Green
    }

    Write-Host "  Verifying checksum..." -ForegroundColor Yellow
    $shaSumsPath = Join-Path $cacheDir 'SHASUMS256.txt'
    Invoke-WebRequest -Uri "$baseUrl/SHASUMS256.txt" -OutFile $shaSumsPath

    $expectedLine = Select-String -Path $shaSumsPath -Pattern ([Regex]::Escape($zipName)) | Select-Object -First 1
    if (-not $expectedLine) { throw "Could not find checksum for $zipName in SHASUMS256.txt" }
    $expectedHash = ($expectedLine.Line -split '\s+')[0].ToLower()

    $actualHash = (Get-FileHash -Path $zipPath -Algorithm SHA256).Hash.ToLower()
    if ($actualHash -ne $expectedHash) {
        Remove-Item $zipPath -Force
        throw "Checksum mismatch for $zipName - expected $expectedHash, got $actualHash. Deleted the bad download; re-run this script."
    }
    Write-Host "  Checksum OK" -ForegroundColor Green

    $extractTmp = Join-Path $env:TEMP "whatsapp-archiver-node-extract-$([guid]::NewGuid())"
    Expand-Archive -Path $zipPath -DestinationPath $extractTmp -Force

    $extractedFolder = Get-ChildItem -Path $extractTmp -Directory | Select-Object -First 1
    if (-not $extractedFolder) { throw "Unexpected zip layout for $zipName" }

    if (Test-Path $DestVendorDir) { Remove-Item $DestVendorDir -Recurse -Force }
    New-Item -ItemType Directory -Path (Split-Path $DestVendorDir -Parent) -Force | Out-Null
    Move-Item -Path $extractedFolder.FullName -Destination $DestVendorDir

    Remove-Item $extractTmp -Recurse -Force

    $nodeExe = Join-Path $DestVendorDir 'node.exe'
    if (-not (Test-Path $nodeExe)) { throw "node.exe not found after extracting $zipName" }
    $verifyVersion = & $nodeExe --version
    Write-Host "  Bundled Node.js verified: $verifyVersion" -ForegroundColor Green
}

Write-Host "Building deployment package..." -ForegroundColor Cyan

$stagingDir = Join-Path $env:TEMP "whatsapp-archiver-package-staging"
if (Test-Path $stagingDir) { Remove-Item $stagingDir -Recurse -Force }
New-Item -ItemType Directory -Path $stagingDir | Out-Null

Get-ChildItem -Path $PSScriptRoot -Force | ForEach-Object {
    if ($_.PSIsContainer) {
        if ($excludeDirs -notcontains $_.Name) {
            Copy-Item $_.FullName -Destination (Join-Path $stagingDir $_.Name) -Recurse -Force
        }
    } else {
        if ($excludeFiles -notcontains $_.Name) {
            Copy-Item $_.FullName -Destination (Join-Path $stagingDir $_.Name) -Force
        }
    }
}

Get-BundledNode -DestVendorDir (Join-Path $stagingDir 'vendor\node')

if (Test-Path $outputPath) { Remove-Item $outputPath -Force }
Compress-Archive -Path (Join-Path $stagingDir '*') -DestinationPath $outputPath -CompressionLevel Optimal

Remove-Item $stagingDir -Recurse -Force

Write-Host ""
Write-Host "[OK] Package created: $outputPath" -ForegroundColor Green
Write-Host ""
Write-Host "To deploy on another PC:" -ForegroundColor Cyan
Write-Host "  1. Copy the zip file to the client PC and extract it" -ForegroundColor White
Write-Host "  2. Double-click INSTALL.bat" -ForegroundColor White
Write-Host "  (See DEPLOYMENT.md for details.)" -ForegroundColor White
