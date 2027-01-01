param(
    [string]$Root = (Resolve-Path (Join-Path $PSScriptRoot '..\..')).Path,
    [string]$ReleaseDir = ""
)

$ErrorActionPreference = 'Stop'

if (-not $ReleaseDir) {
    $ReleaseDir = Join-Path $Root 'release\windows'
}

$frontendDir = Join-Path $Root 'frontend'
$releaseFrontend = Join-Path $ReleaseDir 'frontend-dist'
$releaseBackend = Join-Path $ReleaseDir 'backend'

foreach ($path in @($releaseFrontend, $releaseBackend)) {
    if (Test-Path $path) {
        Remove-Item -Recurse -Force $path
    }
}

New-Item -ItemType Directory -Force -Path $ReleaseDir | Out-Null
New-Item -ItemType Directory -Force -Path $releaseFrontend | Out-Null
New-Item -ItemType Directory -Force -Path $releaseBackend | Out-Null

Push-Location $frontendDir
try {
    npm run build
}
finally {
    Pop-Location
}

Copy-Item -Path (Join-Path $frontendDir 'dist\*') -Destination $releaseFrontend -Recurse -Force

Copy-Item -Path (Join-Path $Root 'backend\app') -Destination $releaseBackend -Recurse -Force
Copy-Item -Path (Join-Path $Root 'backend\alembic') -Destination $releaseBackend -Recurse -Force
Copy-Item -Path (Join-Path $Root 'backend\alembic.ini') -Destination $releaseBackend -Force
Copy-Item -Path (Join-Path $Root 'backend\requirements.txt') -Destination $releaseBackend -Force
if (Test-Path (Join-Path $Root 'backend\.env.package')) {
    Copy-Item -Path (Join-Path $Root 'backend\.env.package') -Destination (Join-Path $releaseBackend '.env.package') -Force
} else {
    Copy-Item -Path (Join-Path $Root 'backend\.env.package.example') -Destination (Join-Path $releaseBackend '.env.package.example') -Force
}
Copy-Item -Path (Join-Path $Root 'scripts\windows\start-nexusops-package.ps1') -Destination (Join-Path $ReleaseDir 'start-nexusops-package.ps1') -Force
$readme = @"
NexusOps Windows ZIP package

- frontend-dist/: built SPA assets
- backend/: Python backend source and packaged env file
- start-nexusops-package.ps1: launcher that starts the local app
- NexusOps-Windows-Package.zip: ready-to-share zip package (in `release/`)

Usage:
1. Unzip the archive on the target machine.
2. Edit backend/.env.package if the PostgreSQL settings need changes.
3. Run start-nexusops-package.ps1.
4. Open http://127.0.0.1:8000/ in a browser.
"@

$zipPath = Join-Path $Root 'release\NexusOps-Windows-Package.zip'
if (Test-Path $zipPath) {
    Remove-Item -Force $zipPath
}
Compress-Archive -Path (Join-Path $ReleaseDir '*') -DestinationPath $zipPath -Force

$readme | Set-Content -Path (Join-Path $ReleaseDir 'README.txt')

Write-Host "Release assembled at $ReleaseDir"
