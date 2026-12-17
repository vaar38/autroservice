param(
    [ValidateRange(0, 65535)][int]$Port = 0,
    [switch]$NoDemo
)

$projectRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$envFile = Join-Path $projectRoot '.env'
$dockerCommand = Get-Command docker -ErrorAction SilentlyContinue
$dockerExe = if ($dockerCommand) { $dockerCommand.Source } else { $null }
if (-not $dockerExe) {
    $candidates = @(
        (Join-Path $env:LOCALAPPDATA 'Programs/DockerDesktop/resources/bin/docker.exe'),
        (Join-Path $env:ProgramFiles 'Docker/Docker/resources/bin/docker.exe')
    )
    foreach ($candidate in $candidates) {
        if (Test-Path -LiteralPath $candidate) { $dockerExe = $candidate; break }
    }
}
if (-not $dockerExe) { throw 'Docker was not found. Install and start Docker Desktop.' }

function New-RandomValue {
    $bytes = New-Object byte[] 48
    $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $generator.GetBytes($bytes) } finally { $generator.Dispose() }
    return [Convert]::ToBase64String($bytes).TrimEnd('=').Replace('+', '-').Replace('/', '_')
}

if (-not (Test-Path -LiteralPath $envFile)) {
    $initialPort = if ($Port -gt 0) { $Port } else { 8080 }
    $demoValue = if ($NoDemo) { 'false' } else { 'true' }
    $lines = @(
        'POSTGRES_DB=autoservice',
        'POSTGRES_USER=autoservice',
        "POSTGRES_PASSWORD=$(New-RandomValue)",
        "SECRET_KEY=$(New-RandomValue)",
        "SITE_PORT=$initialPort",
        "SEED_DEMO=$demoValue"
    )
    [IO.File]::WriteAllLines($envFile, $lines, (New-Object Text.UTF8Encoding $false))
    Write-Host 'Created root .env with random secrets.'
}

$selectedPort = 8080
foreach ($line in (Get-Content -LiteralPath $envFile)) {
    if ($line -match '^SITE_PORT=(\d+)') { $selectedPort = [int]$Matches[1] }
}
if ($Port -gt 0) { $selectedPort = $Port }
$oldPort = $env:SITE_PORT
$oldDemo = $env:SEED_DEMO
try {
    $env:SITE_PORT = [string]$selectedPort
    if ($NoDemo) { $env:SEED_DEMO = 'false' }
    & $dockerExe info --format '{{.ServerVersion}}'
    if ($LASTEXITCODE -ne 0) { throw 'Start Docker Desktop and wait for the engine to become ready.' }
    Push-Location $projectRoot
    try {
        & $dockerExe compose config --quiet
        if ($LASTEXITCODE -ne 0) { throw 'Invalid Compose configuration. Check root .env.' }
        & $dockerExe compose up --build --detach --wait --wait-timeout 180
        if ($LASTEXITCODE -ne 0) { throw 'Startup failed. Run docker compose logs for details.' }
    } finally { Pop-Location }
    Write-Host "Site: http://127.0.0.1:$selectedPort"
    Write-Host "Swagger: http://127.0.0.1:$selectedPort/docs"
} finally {
    $env:SITE_PORT = $oldPort
    $env:SEED_DEMO = $oldDemo
}
