# GRAY Convert - opdatering: stop, hent nyeste version fra GitHub, koer testene og start igen.
# Fejler testene, rulles programfilerne tilbage til den forrige version, som startes igen.
# Roerer kun filer, der er under versionsstyring. secrets, data og config\indstillinger.json er udelukket fra Git og roeres ikke.
$ErrorActionPreference = 'Stop'
$App = Split-Path -Parent $PSScriptRoot
Set-Location -LiteralPath $App

function Skriv($Tekst, $Farve = 'Gray') { Write-Host $Tekst -ForegroundColor $Farve }
function Stop-Med($Tekst) { Skriv "STOP: $Tekst" 'Red'; exit 1 }

# Port fra lokale indstillinger (standard 3071)
$Port = 3071
$IndstFil = Join-Path $App 'config\indstillinger.json'
if (Test-Path -LiteralPath $IndstFil) { try { $p = (Get-Content -LiteralPath $IndstFil -Raw | ConvertFrom-Json).port; if ($p) { $Port = [int]$p } } catch { } }

function Lytter { try { return Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop } catch { return $null } }

function Stop-Convert {
  if (-not (Lytter)) { return }
  Skriv "Stopper GRAY Convert ..."
  # v0.8.2: Convert afviser stop (409), mens en koersel er i gang. Saa stoppes opdateringen, og processen draebes ikke.
  $Optaget = $null
  try { Invoke-WebRequest -Uri "http://127.0.0.1:$Port/api/stop" -Method Post -UseBasicParsing -TimeoutSec 5 | Out-Null }
  catch { $r = $_.Exception.Response; if ($r -and [int]$r.StatusCode -eq 409) { $Optaget = 'Convert er i gang med en koersel (fx import eller bilag).' } }
  if ($Optaget) { Stop-Med "$Optaget Vent, til den er faerdig, og koer opdateringen igen. Intet er aendret." }
  for ($i = 0; $i -lt 20 -and (Lytter); $i++) { Start-Sleep -Milliseconds 500 }
  $l = Lytter
  if ($l) {
    # Svarer programmet ikke, stoppes processen, der lytter paa porten
    foreach ($x in $l) { Stop-Process -Id $x.OwningProcess -Force -ErrorAction SilentlyContinue }
    Start-Sleep -Seconds 1
  }
  if (Lytter) { Stop-Med "Porten $Port er stadig i brug. Luk GRAY Convert manuelt og proev igen." }
}

function Pakker($Foer) {
  $Efter = (Get-FileHash -LiteralPath (Join-Path $App 'package-lock.json')).Hash
  if ($Foer -ne $Efter -or -not (Test-Path -LiteralPath (Join-Path $App 'node_modules\playwright-core\package.json'))) {
    Skriv "Installerer pakker ..."
    & npm ci --omit=dev
    if ($LASTEXITCODE -ne 0) { return $false }
  }
  return $true
}

if (-not (Get-Command git -ErrorAction SilentlyContinue)) { Stop-Med 'Git findes ikke paa maskinen.' }
if (-not (Get-Command node -ErrorAction SilentlyContinue)) { Stop-Med 'Node.js findes ikke paa maskinen.' }

# Lokale aendringer i programfilerne overskrives aldrig
$Aendret = & git status --porcelain --untracked-files=no
if ($LASTEXITCODE -ne 0) { Stop-Med 'git status fejlede. Er mappen et Git-repo?' }
if ($Aendret) { Skriv ($Aendret -join "`n") 'Yellow'; Stop-Med 'Der er lokale aendringer i programfilerne (se ovenfor). Opdateringen er stoppet, og intet er aendret.' }

$Foer = (& git rev-parse HEAD).Trim()
$LockFoer = (Get-FileHash -LiteralPath (Join-Path $App 'package-lock.json')).Hash

Skriv "Henter nyeste version fra GitHub ..."
& git fetch origin main
if ($LASTEXITCODE -ne 0) { Stop-Med 'Kunne ikke hente fra GitHub. Programmet er ikke aendret.' }
$Ny = (& git rev-parse origin/main).Trim()
if ($Ny -eq $Foer) {
  Skriv "Du har allerede den nyeste version ($($Foer.Substring(0,7))). Genstarter GRAY Convert ..." 'Green'
  Stop-Convert
  Start-Process -FilePath (Join-Path $App 'Start Convert.cmd') -WorkingDirectory $App
  exit 0
}

Stop-Convert
& git merge --ff-only origin/main
if ($LASTEXITCODE -ne 0) { Stop-Med 'Den nye version kunne ikke laegges ind (ikke en ren fremadopdatering). Programmet er ikke aendret.' }
Skriv "Opdateret: $($Foer.Substring(0,7)) -> $($Ny.Substring(0,7))"
& git log --oneline "$Foer..$Ny"

$Ok = Pakker $LockFoer
if ($Ok) {
  Skriv "Koerer testene ..."
  & node --test "test/**/*.test.mjs"
  $Ok = ($LASTEXITCODE -eq 0)
}

if (-not $Ok) {
  Skriv "Testene fejlede. Ruller tilbage til den forrige version ($($Foer.Substring(0,7))) ..." 'Red'
  & git reset --hard $Foer
  Pakker $Ny | Out-Null
  Start-Process -FilePath (Join-Path $App 'Start Convert.cmd') -WorkingDirectory $App
  Stop-Med "Den nye version er IKKE taget i brug. Den forrige version er startet igen. Send fejlen ovenfor til Claude."
}

Skriv "Testene er godkendt. Starter GRAY Convert ..." 'Green'
Start-Process -FilePath (Join-Path $App 'Start Convert.cmd') -WorkingDirectory $App
exit 0
