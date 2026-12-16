<#
.SYNOPSIS
  Depose le correctif V5-6.95 (corrections du lot 693) dans le projet.

  Garde-fous :
    - verifie l'empreinte SHA-256 de chaque fichier recu (rien n'est depose si l'un
      a ete altere ou tronque pendant le telechargement) ;
    - refuse de s'appliquer si les lots 692 et 693 ne sont pas deja en place ;
    - sauvegarde chaque fichier remplace en <nom>.avant-695.bak ;
    - verifie l'empreinte apres ecriture ;
    - ne touche ni a la base de donnees ni a package.json.

  -DryRun : montre ce qui serait fait, n'ecrit rien.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\Deposer-Correctif-695.ps1 -Source "$env:USERPROFILE\Downloads\Correctif-695" -DryRun
  powershell -ExecutionPolicy Bypass -File .\scripts\Deposer-Correctif-695.ps1 -Source "$env:USERPROFILE\Downloads\Correctif-695"
#>
param(
  [Parameter(Mandatory = $true)][string]$Source,
  [string]$ProjectDir = "C:\Projects\Quranic-School-Management",
  [switch]$DryRun
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $ProjectDir)) { throw "Dossier projet introuvable : $ProjectDir" }
if (-not (Test-Path -LiteralPath $Source))     { throw "Dossier source introuvable : $Source" }
$ProjectDir = (Resolve-Path -LiteralPath $ProjectDir).Path
$Source     = (Resolve-Path -LiteralPath $Source).Path

# nom recu -> destination dans le projet, empreinte attendue
$Fichiers = @(
  @{ Nom = "tajweed-programme-edit.ts";           Cible = "src/lib/tajweed-programme-edit.ts";                   Sha = "5DF4BF642C8C042C0E6E8C9A87E5521EBA3F39931D3A9F9301AA571648FBCEA0" },
  @{ Nom = "tajweed-curriculum-store.ts";         Cible = "src/lib/tajweed-curriculum-store.ts";                 Sha = "C71219315CE7AC357D11028D15D26AC708B265FB611F6CCB4A8977C32F48D813" },
  @{ Nom = "curriculum-route.ts";                 Cible = "src/app/api/ahl-alquran/curriculum/route.ts";         Sha = "0B8CFEBC04EF6FC656B673D10D7DC8830D29FFDA303D17F46EEFAC2F9E92A382" },
  @{ Nom = "tajweed-693-corrections.test.ts";     Cible = "tests/integration/tajweed-693-corrections.test.ts";   Sha = "E863D1AF48D8A5FCABBFCE2C75FEEE51FED4A54E06EA4A8A17D814EDF8194DF4" }
)

function Empreinte([string]$chemin) { return (Get-FileHash -LiteralPath $chemin -Algorithm SHA256).Hash.ToUpper() }

Write-Host ""
Write-Host "CORRECTIF V5-6.95" -ForegroundColor Cyan
if ($DryRun) { Write-Host "  (simulation : aucune ecriture)" -ForegroundColor Yellow }
Write-Host "  projet : $ProjectDir"
Write-Host "  source : $Source"
Write-Host ""

# ---------------------------------------------------------------- 1. fichiers recus
Write-Host "1. Fichiers recus" -ForegroundColor Cyan
foreach ($f in $Fichiers) {
  $chemin = Join-Path $Source $f.Nom
  if (-not (Test-Path -LiteralPath $chemin)) { throw ("Fichier manquant dans la source : " + $f.Nom) }
  $h = Empreinte $chemin
  if ($h -ne $f.Sha) {
    throw ("Empreinte differente pour " + $f.Nom + " (attendue " + $f.Sha.Substring(0, 16) + ", obtenue " + $h.Substring(0, 16) + "). Telecharge-le a nouveau. Rien n'a ete depose.")
  }
  Write-Host ("   OK  " + $f.Nom + "  " + $h.Substring(0, 16)) -ForegroundColor Green
}

# ---------------------------------------------------------------- 2. prerequis
Write-Host ""
Write-Host "2. Lots prealables (692 et 693)" -ForegroundColor Cyan
$store = Join-Path $ProjectDir "src/lib/tajweed-curriculum-store.ts"
$route = Join-Path $ProjectDir "src/app/api/ahl-alquran/curriculum/route.ts"
$edit  = Join-Path $ProjectDir "src/lib/tajweed-programme-edit.ts"
foreach ($p in @($store, $route, $edit)) {
  if (-not (Test-Path -LiteralPath $p)) { throw ("Fichier du projet introuvable : " + $p + " (lots 692/693 absents ?)") }
}
if ((Get-Content -LiteralPath $store -Raw) -notmatch "ensureTajweedCurriculum") { throw "Lot 692 absent (ensureTajweedCurriculum introuvable). Arret." }
if ((Get-Content -LiteralPath $route -Raw) -notmatch "tajweed\.student\.place")  { throw "Lot 693 absent (tajweed.student.place introuvable). Arret." }
if ((Get-Content -LiteralPath $edit -Raw)  -notmatch "export function gestesAutorises") { throw "Lot 693 absent (gestesAutorises introuvable). Arret." }
Write-Host "   OK  lots 692 et 693 en place." -ForegroundColor Green

foreach ($f in $Fichiers) {
  $dossier = Split-Path -Parent (Join-Path $ProjectDir $f.Cible)
  if (-not (Test-Path -LiteralPath $dossier)) { throw ("Dossier de destination introuvable : " + $dossier) }
}

# ---------------------------------------------------------------- 3. depot
Write-Host ""
Write-Host "3. Depot" -ForegroundColor Cyan
$depose = 0
$identiques = 0
foreach ($f in $Fichiers) {
  $src   = Join-Path $Source $f.Nom
  $cible = Join-Path $ProjectDir $f.Cible
  if ((Test-Path -LiteralPath $cible) -and ((Empreinte $cible) -eq $f.Sha)) {
    Write-Host ("   =   " + $f.Cible + "  (deja a jour)")
    $identiques++
    continue
  }
  if ($DryRun) {
    Write-Host ("   ->  " + $f.Cible + "  (serait depose)") -ForegroundColor Yellow
    continue
  }
  if (Test-Path -LiteralPath $cible) {
    $bak = $cible + ".avant-695.bak"
    if (Test-Path -LiteralPath $bak) { $bak = $cible + ".avant-695." + (Get-Date -Format "HHmmss") + ".bak" }
    Copy-Item -LiteralPath $cible -Destination $bak
  }
  Copy-Item -LiteralPath $src -Destination $cible -Force
  if ((Empreinte $cible) -ne $f.Sha) { throw ("Verification apres ecriture echouee : " + $f.Cible) }
  Write-Host ("   OK  " + $f.Cible) -ForegroundColor Green
  $depose++
}

Write-Host ""
if ($DryRun) {
  Write-Host "Simulation terminee. Relance sans -DryRun pour deposer." -ForegroundColor Yellow
} else {
  Write-Host ("Termine : {0} fichier(s) depose(s), {1} deja a jour." -f $depose, $identiques) -ForegroundColor Green
  Write-Host ""
  Write-Host "Ensuite, dans cet ordre :" -ForegroundColor Cyan
  Write-Host "  1. npx tsc --noEmit"
  Write-Host "  2. npm run lint"
  Write-Host "  3. npm run test:unit"
  Write-Host "  4. Tests d'integration, sur la BASE DE TEST uniquement (DATABASE_URL se terminant par _test) :"
  Write-Host "       npx vitest run tests/integration/tajweed-693-corrections.test.ts tests/integration/tajweed-curriculum-route.test.ts"
  Write-Host "  5. Relancer l'application (scripts\Lancer-App.ps1) pour qu'elle charge le nouveau code."
}
