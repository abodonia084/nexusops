param(
    [string]$Root = (Resolve-Path $PSScriptRoot).Path,
    [string]$BackendPort = "8000",
    [string]$FrontendDistDir = ""
)

$ErrorActionPreference = 'Stop'

$backendDir = Join-Path $Root 'backend'
$frontendDist = if ($FrontendDistDir) { $FrontendDistDir } else { Join-Path $Root 'frontend-dist' }
$envFile = Join-Path $backendDir '.env.package'

if (Test-Path $envFile) {
    Get-Content $envFile | ForEach-Object {
        if ($_ -match '^\s*#' -or $_ -notmatch '=') { return }
        $name, $value = $_ -split '=', 2
        Set-Item -Path "Env:$name" -Value $value
    }
}

$env:ENVIRONMENT = $(if ($env:ENVIRONMENT) { $env:ENVIRONMENT } else { 'production' })
$env:SERVE_FRONTEND = 'true'
$env:FRONTEND_DIST_DIR = $frontendDist
$env:POSTGRES_PORT = $(if ($env:POSTGRES_PORT) { $env:POSTGRES_PORT } else { '5433' })
$env:POSTGRES_SERVER = $(if ($env:POSTGRES_SERVER) { $env:POSTGRES_SERVER } else { '127.0.0.1' })
$env:USE_HTTPONLY_COOKIES = $(if ($env:USE_HTTPONLY_COOKIES) { $env:USE_HTTPONLY_COOKIES } else { 'true' })
$env:CORS_ORIGINS = $(if ($env:CORS_ORIGINS) { $env:CORS_ORIGINS } else { "http://127.0.0.1:$BackendPort,http://localhost:$BackendPort" })

Push-Location $backendDir
try {
    python -m uvicorn app.main:app --host 127.0.0.1 --port $BackendPort
}
finally {
    Pop-Location
}
