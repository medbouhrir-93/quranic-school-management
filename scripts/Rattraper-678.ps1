<#
.SYNOPSIS
  Applique le rattrapage de schema 0025 -> 0026 -> 0027 -> 0029 (etape A0 du plan).

.DESCRIPTION
  Par defaut, le script ne fait QUE le constat en lecture seule (MODE = "check")
  et rappelle la commande exacte pour appliquer.

  Avec -Confirmer, il applique :

    1. sauvegarde du script dans un dossier horodate des Archives ;
    2. passage de MODE en "repair" dans scripts\repair-schema-676.js ;
    3. execution de node scripts\repair-schema-676.js (sauvegarde JSON des tables
       < 50 Mo, puis 0025, 0026, 0027 et 0029 dans UNE SEULE transaction : en cas
       d'echec, tout est annule et la base reste intacte) ;
       V5-6.80 : 0029 est le journal des migrations (P0-03). Il s'applique APRES
       0025-0027 pour que ses temoins (users.status, families,
       family_discount_rules) soient constates, et il recoit dans la meme
       transaction les quatre fichiers marques << execute >> ;
    4. retour de MODE en "check" dans TOUS LES CAS (y compris en cas d'erreur) ;
    5. nouveau constat en lecture seule pour montrer l'etat final.

  Ce que le script ne fait pas : aucune retouche des migrations, aucun DROP, aucun
  contournement de garde-fou. Le nombre de garde-fous attendu apres rattrapage est 6.

.PARAMETER Confirmer
  Sans ce commutateur, rien n'est ecrit et rien n'est migre.

.PARAMETER EnvFile
  Fichier d'environnement a utiliser a la place de .env.local (variable ENV_FILE du
  script node). Utile pour une repetition sur une base jetable.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\Rattraper-678.ps1

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\Rattraper-678.ps1 -Confirmer
#>
param(
  [switch]$Confirmer,
  [string]$ProjectDir = "C:\Projects\Quranic-School-Management",
  [string]$Archives = "C:\Projects\Quranic-School-Archives",
  [string]$EnvFile = ""
)

$ErrorActionPreference = "Stop"
$utf8 = New-Object System.Text.UTF8Encoding($false)
$scriptNode = [System.IO.Path]::Combine($ProjectDir, "scripts", "repair-schema-676.js")
$dossierDrizzle = [System.IO.Path]::Combine($ProjectDir, "drizzle")
$migrations = @("0025_v5_identity_state.sql", "0026_v5_families.sql", "0027_v5_family_billing.sql", "0029_v5_migrations_ledger.sql")

Write-Host ""
Write-Host "  RATTRAPAGE DE SCHEMA 0025 -> 0027 -> 0029 - V5-6.80" -ForegroundColor Cyan
Write-Host "  ------------------------------------------------------------"
Write-Host ("  projet : " + $ProjectDir)
if ($Confirmer) { Write-Host "  mode   : APPLICATION (-Confirmer)" -ForegroundColor Yellow }
else { Write-Host "  mode   : CONSTAT EN LECTURE SEULE (aucun -Confirmer)" -ForegroundColor Green }
Write-Host ""

# ------------------------------------------------------------- verifications
$manquants = @()
if (-not (Test-Path -LiteralPath $ProjectDir)) { throw ("Dossier projet introuvable : " + $ProjectDir) }
if (-not (Test-Path -LiteralPath $scriptNode)) { $manquants = $manquants + $scriptNode }
foreach ($m in $migrations) {
  $chemin = [System.IO.Path]::Combine($dossierDrizzle, $m)
  if (-not (Test-Path -LiteralPath $chemin)) { $manquants = $manquants + $chemin }
}
$fichierEnv = [System.IO.Path]::Combine($ProjectDir, ".env.local")
if ($EnvFile -ne "") { $fichierEnv = $EnvFile }
if (-not (Test-Path -LiteralPath $fichierEnv)) { $manquants = $manquants + $fichierEnv }

if ($manquants.Count -gt 0) {
  Write-Host "  ARRET : element(s) manquant(s) :" -ForegroundColor Red
  foreach ($m in $manquants) { Write-Host ("    " + $m) -ForegroundColor Red }
  # Un fichier de migration absent ne se repare pas a la main : il vient d'un
  # depositeur, et l'ordre des depots compte. Le dire ici evite la boucle
  # " je relance le meme constat " qu'a coutee un aller-retour le 04/12.
  $migrationsAbsentes = @()
  foreach ($m in $manquants) {
    if ([System.IO.Path]::GetFileName($m) -match '^\d{4}_v5_.*\.sql$') { $migrationsAbsentes = $migrationsAbsentes + [System.IO.Path]::GetFileName($m) }
  }
  if ($migrationsAbsentes.Count -gt 0) {
    Write-Host ""
    Write-Host "  Ces fichiers ne sont pas ecrits par ce script : ils sont DEPOSES." -ForegroundColor Yellow
    Write-Host ("    " + ($migrationsAbsentes -join ", ")) -ForegroundColor Yellow
    Write-Host "  Appliquez d'abord le depositeur qui les porte, puis relancez ce constat :" -ForegroundColor Yellow
    Write-Host "    powershell -ExecutionPolicy Bypass -File .\scripts\Deposer-Journal-682.ps1" -ForegroundColor Yellow
    if ($migrationsAbsentes -notcontains "0029_v5_migrations_ledger.sql") {
      Write-Host "    (si le fichier manquant n'est pas 0029, verifiez etat-683.csv des depots precedents)" -ForegroundColor Yellow
    }
  }
  Write-Host ""
  exit 2
}

# ------------------------------------------------------------- lecture du MODE
$texte = [System.IO.File]::ReadAllText($scriptNode, [System.Text.Encoding]::UTF8)
$motif = '(?m)^const MODE = "(check|repair|down)";'
$trouves = [regex]::Matches($texte, $motif)
if ($trouves.Count -ne 1) {
  Write-Host ("  ARRET : ligne 'const MODE' trouvee " + $trouves.Count + " fois dans " + $scriptNode) -ForegroundColor Red
  Write-Host "          aucune execution, aucune ecriture." -ForegroundColor Red
  Write-Host ""
  exit 2
}
$modeActuel = $trouves[0].Groups[1].Value
Write-Host ("  MODE actuel dans le script : " + $modeActuel)

# ------------------------------------------------------------- constat
if ($modeActuel -ne "check") {
  Write-Host ("  le script est en MODE """ + $modeActuel + """ : il faut le remettre en ""check"" avant de continuer.") -ForegroundColor Red
  Write-Host ""
  exit 2
}

Push-Location $ProjectDir
try {
  if ($EnvFile -ne "") { $env:ENV_FILE = $EnvFile }
  Write-Host ""
  Write-Host "  === CONSTAT (lecture seule) ===" -ForegroundColor Cyan
  & node $scriptNode 2>&1 | ForEach-Object { Write-Host ("  " + $_) }
  $codeConstat = $LASTEXITCODE

  if (-not $Confirmer) {
    Write-Host ""
    Write-Host "  ------------------------------------------------------------"
    Write-Host ("  constat termine, code " + $codeConstat + " - AUCUNE ECRITURE, AUCUNE MIGRATION.") -ForegroundColor Green
    Write-Host ""
    Write-Host "  Pour appliquer le rattrapage (sauvegarde JSON puis une seule transaction) :" -ForegroundColor Cyan
    Write-Host "    powershell -ExecutionPolicy Bypass -File .\scripts\Rattraper-678.ps1 -Confirmer"
    Write-Host ""
    exit $codeConstat
  }

  # ----------------------------------------------------------- application
  $dossierSauvegarde = [System.IO.Path]::Combine($Archives, ("rattrapage-678-" + (Get-Date -Format "yyyyMMdd-HHmmss")))
  New-Item -ItemType Directory -Path $dossierSauvegarde -Force | Out-Null
  Copy-Item -LiteralPath $scriptNode -Destination ([System.IO.Path]::Combine($dossierSauvegarde, "repair-schema-676.js")) -Force
  Write-Host ""
  Write-Host ("  script sauvegarde dans : " + $dossierSauvegarde) -ForegroundColor DarkGray

  Write-Host ""
  Write-Host "  === APPLICATION (MODE = repair) ===" -ForegroundColor Cyan
  [System.IO.File]::WriteAllText($scriptNode, [regex]::Replace($texte, $motif, 'const MODE = "repair";'), $utf8)
  $codeRepair = 1
  try {
    & node $scriptNode 2>&1 | ForEach-Object { Write-Host ("  " + $_) }
    $codeRepair = $LASTEXITCODE
  } finally {
    $apres = [System.IO.File]::ReadAllText($scriptNode, [System.Text.Encoding]::UTF8)
    [System.IO.File]::WriteAllText($scriptNode, [regex]::Replace($apres, $motif, 'const MODE = "check";'), $utf8)
    $verif = [System.IO.File]::ReadAllText($scriptNode, [System.Text.Encoding]::UTF8)
    if (-not [regex]::IsMatch($verif, '(?m)^const MODE = "check";')) {
      Write-Host "  ALERTE : MODE n'a pas pu etre remis a check, verifier le fichier." -ForegroundColor Red
    } else {
      Write-Host ""
      Write-Host '  MODE remis a "check" dans scripts\repair-schema-676.js' -ForegroundColor Green
    }
  }

  Write-Host ""
  Write-Host "  === CONSTAT FINAL (lecture seule) ===" -ForegroundColor Cyan
  & node $scriptNode 2>&1 | ForEach-Object { Write-Host ("  " + $_) }
  $codeFinal = $LASTEXITCODE

  Write-Host ""
  Write-Host "  ------------------------------------------------------------"
  Write-Host ("  code application : " + $codeRepair + "   code constat final : " + $codeFinal)
  Write-Host ("  sauvegarde JSON des tables : voir le dossier indique ci-dessus")
  Write-Host ""
  if ($codeRepair -eq 0 -and $codeFinal -eq 0) {
    Write-Host "  Rattrapage termine. Redemarrer l'application :" -ForegroundColor Green
    Write-Host "    npm run build"
    Write-Host "    npm run start"
  } else {
    Write-Host "  Rattrapage incomplet : envoyer la sortie ci-dessus sans rien relancer." -ForegroundColor Red
  }
  Write-Host ""
  if ($codeRepair -eq 0 -and $codeFinal -eq 0) { exit 0 } else { exit 1 }
} finally {
  Pop-Location
}
