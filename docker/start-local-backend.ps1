$ErrorActionPreference = 'Stop'
$dockerDesktop = Join-Path $env:LOCALAPPDATA 'Programs\DockerDesktop\Docker Desktop.exe'

$ErrorActionPreference = 'Continue'
docker version --format '{{.Server.Version}}' *> $null
$engineReady = $LASTEXITCODE -eq 0
$ErrorActionPreference = 'Stop'
if (-not $engineReady) {
    if (-not (Test-Path -LiteralPath $dockerDesktop)) { throw 'Docker Desktop is not installed at the expected location.' }
    Start-Process -FilePath $dockerDesktop -WindowStyle Hidden
    for ($attempt = 0; $attempt -lt 36; $attempt++) {
        Start-Sleep -Seconds 5
        $ErrorActionPreference = 'Continue'
        docker version --format '{{.Server.Version}}' *> $null
        $engineReady = $LASTEXITCODE -eq 0
        $ErrorActionPreference = 'Stop'
        if ($engineReady) { break }
    }
    if (-not $engineReady) { throw 'Docker Engine did not start.' }
}

$project = 'ballagh-mobile-d464d0585e'
$services = @(
    "$project-db-1", "$project-web-1", "$project-auth-api-1",
    "$project-incident-api-a-1", "$project-incident-api-b-1",
    "$project-assistance-api-1", "$project-gateway-1"
)
foreach ($service in $services) {
    docker inspect $service *> $null
    if ($LASTEXITCODE -ne 0) { throw "Required existing container is missing: $service" }
    docker start $service *> $null
    if ($LASTEXITCODE -ne 0) { throw "Could not start $service" }
}

$healthy = $false
for ($attempt = 0; $attempt -lt 24; $attempt++) {
    $code = curl.exe -sS -o NUL -w '%{http_code}' --max-time 5 'http://127.0.0.1:3100/api/me' 2>$null
    if ($code -eq '401') { $healthy = $true; break }
    Start-Sleep -Seconds 5
}
if (-not $healthy) { throw 'Local authentication API did not become healthy.' }

docker inspect ballagh-pages-demo-tunnel *> $null
if ($LASTEXITCODE -ne 0) { throw 'Existing Cloudflare Quick Tunnel container is missing.' }
docker update --restart unless-stopped ballagh-pages-demo-tunnel *> $null
docker start ballagh-pages-demo-tunnel *> $null
if ($LASTEXITCODE -ne 0) { throw 'Could not start the Cloudflare tunnel.' }

$url = $null
for ($attempt = 0; $attempt -lt 24; $attempt++) {
    $ErrorActionPreference = 'Continue'
    $logs = docker logs --tail 200 ballagh-pages-demo-tunnel 2>&1 | Out-String
    $ErrorActionPreference = 'Stop'
    $matches = [regex]::Matches($logs, 'https://[a-z-]+\.trycloudflare\.com')
    if ($matches.Count) {
        $url = $matches[$matches.Count - 1].Value
        $code = curl.exe -sS -o NUL -w '%{http_code}' --max-time 8 "$url/api/me" 2>$null
        if ($code -eq '401') { break }
    }
    Start-Sleep -Seconds 5
}
if (-not $url -or $code -ne '401') { throw 'Public HTTPS API did not become healthy.' }

Write-Host "Ballagh local backend is healthy: $url"
Write-Host 'Unauthenticated /api/me returned HTTP 401, as expected.'
$expected = 'https://ethics-dallas-invitation-florist.trycloudflare.com'
if ($url -ne $expected) {
    Write-Warning "Tunnel URL changed. The current iPhone IPA expects $expected and will need a new build."
}
