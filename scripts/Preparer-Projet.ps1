<#
.SYNOPSIS
  Prepare le projet en 4 etapes, chacune avec confirmation :
    1. sortir les sauvegardes de base (.backup, .dump, dossier backups\) du projet
       - copie, verification SHA-256, puis seulement suppression de l'original ;
    2. initialiser Git (ou verifier le depot existant) SANS rien valider si un
       fichier sensible est detecte ;
    3. installer les dependances manquantes (playwright-core, tsx) ;
    4. relancer le diagnostic sans DATABASE_URL, pour lire la VRAIE base.

  Ne touche jamais a la base de donnees. Ne supprime rien sans copie verifiee.
  Prerequis : le fichier .gitignore fourni est deja copie a la racine du projet.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\Preparer-Projet.ps1
#>
param(
  [string]$ProjectDir  = "C:\Projects\Quranic-School-Management",
  [string]$ArchivesDir = "C:\Projects\Quranic-School-Archives"
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $ProjectDir)) { throw "Dossier projet introuvable : $ProjectDir" }
$ProjectDir = (Resolve-Path -LiteralPath $ProjectDir).Path
Set-Location -LiteralPath $ProjectDir
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"

function Demander([string]$question) {
  $r = Read-Host ($question + " (o/N)")
  return ($r -match '^(o|O|y|Y)')
}
function Titre([string]$t) {
  Write-Host ""
  Write-Host ("=== " + $t + " ===") -ForegroundColor Cyan
}

# ------------------------------------------------------------------ 0. controle
Titre "0. Verifications de depart"
if (-not (Test-Path -LiteralPath (Join-Path $ProjectDir ".gitignore"))) {
  throw ".gitignore absent a la racine. Copie d'abord le fichier fourni, puis relance."
}
$contenuIgnore = Get-Content -LiteralPath (Join-Path $ProjectDir ".gitignore") -Raw
if ($contenuIgnore -notmatch "\*\.backup") {
  throw "Le .gitignore present n'est pas la nouvelle version (ligne *.backup absente). Copie le fichier fourni, puis relance."
}
Write-Host "  .gitignore : nouvelle version detectee." -ForegroundColor Green
if ($env:DATABASE_URL) {
  Write-Host "  Note : DATABASE_URL est definie dans cette session. Elle sera retiree a l'etape 4." -ForegroundColor Yellow
}

# ------------------------------------------------------------------ 1. sauvegardes
Titre "1. Sauvegardes de base a sortir du projet"
$aSortir = New-Object System.Collections.ArrayList
Get-ChildItem -LiteralPath $ProjectDir -File -Force |
  Where-Object { $_.Extension -in @(".backup", ".dump") } |
  ForEach-Object { [void]$aSortir.Add($_) }
$dossierBackups = Join-Path $ProjectDir "backups"
if (Test-Path -LiteralPath $dossierBackups) {
  Get-ChildItem -LiteralPath $dossierBackups -Recurse -File -Force |
    ForEach-Object { [void]$aSortir.Add($_) }
}

if ($aSortir.Count -eq 0) {
  Write-Host "  Rien a sortir." -ForegroundColor Green
} else {
  $totalOctets = ($aSortir | Measure-Object -Property Length -Sum).Sum
  Write-Host ("  {0} fichier(s), {1} Ko :" -f $aSortir.Count, [math]::Round($totalOctets / 1KB, 1))
  foreach ($f in $aSortir) { Write-Host ("   - " + $f.FullName.Substring($ProjectDir.Length + 1)) }

  $destination = Join-Path $ArchivesDir ("Sauvegardes-sorties-du-projet-" + $stamp)
  Write-Host ("  Destination : " + $destination)

  if (Demander "Copier (avec verification SHA-256) puis retirer du projet ?") {
    New-Item -ItemType Directory -Force -Path $destination | Out-Null
    $ok = 0
    foreach ($f in $aSortir) {
      $relatif = $f.FullName.Substring($ProjectDir.Length + 1)
      $cible = Join-Path $destination $relatif
      New-Item -ItemType Directory -Force -Path (Split-Path -Parent $cible) | Out-Null
      Copy-Item -LiteralPath $f.FullName -Destination $cible -Force
      $h1 = (Get-FileHash -LiteralPath $f.FullName -Algorithm SHA256).Hash
      $h2 = (Get-FileHash -LiteralPath $cible -Algorithm SHA256).Hash
      if ($h1 -ne $h2) {
        throw ("Empreinte differente apres copie : " + $relatif + ". Rien n'a ete supprime pour ce fichier ni les suivants.")
      }
      Remove-Item -LiteralPath $f.FullName -Force
      $ok++
    }
    Write-Host ("  {0} fichier(s) sortis et verifies." -f $ok) -ForegroundColor Green
  } else {
    Write-Host "  Etape ignoree." -ForegroundColor Yellow
  }
}

# ------------------------------------------------------------------ 2. Git
Titre "2. Git"
$prev = $ErrorActionPreference
$ErrorActionPreference = "Continue"
$racineGit = (& git rev-parse --show-toplevel 2>$null)
$estDepot = ($LASTEXITCODE -eq 0)
$ErrorActionPreference = $prev

if ($estDepot) {
  $racineGit = ($racineGit -replace "/", "\")
  if ($racineGit.TrimEnd("\") -ne $ProjectDir.TrimEnd("\")) {
    Write-Host ("  ATTENTION : le projet est dans un depot Git situe plus haut : " + $racineGit) -ForegroundColor Yellow
    Write-Host "  Rien n'est modifie. Dis-moi ce que tu veux en faire." -ForegroundColor Yellow
  } else {
    Write-Host "  Depot Git deja present ici. Etat :" -ForegroundColor Green
    & git status --short | Select-Object -First 20
    Write-Host "  (rien d'autre n'est fait : tu geres deja ce depot)"
  }
} else {
  Write-Host "  Aucun depot Git dans ce dossier."
  if (Demander "Initialiser Git (branche main) et preparer le premier commit ?") {
    & git init -b main | Out-Null
    & git add -A

    $indexes = @(& git diff --cached --name-only)
    $motifs = '(^|/)\.env|\.backup$|\.dump$|^backups/|before-test|reinscriptions-|modele-inscriptions-|\.pem$|\.key$'
    $suspects = @($indexes | Where-Object { $_ -match $motifs })

    Write-Host ("  Fichiers prets a etre valides : " + $indexes.Count)
    if ($suspects.Count -gt 0) {
      Write-Host "  STOP : fichiers sensibles detectes dans l'index :" -ForegroundColor Red
      $suspects | ForEach-Object { Write-Host ("   - " + $_) -ForegroundColor Red }
      Write-Host "  Aucun commit fait. Corrige le .gitignore (ou deplace ces fichiers), puis :" -ForegroundColor Red
      Write-Host "     git rm -r --cached ."
      Write-Host "     git add -A"
    } else {
      Write-Host "  Aucun fichier sensible detecte (.env, sauvegardes, CSV d'eleves, cles)." -ForegroundColor Green
      $nom = (& git config user.name)
      $mail = (& git config user.email)
      if (-not $nom -or -not $mail) {
        Write-Host "  Identite Git absente. Lance d'abord :" -ForegroundColor Yellow
        Write-Host '     git config --global user.name  "Ton Nom"'
        Write-Host '     git config --global user.email "ton@email"'
        Write-Host '  puis :  git commit -m "Etat de depart V5-6.94"'
      } elseif (Demander "Faire le premier commit maintenant ?") {
        & git commit -m "Etat de depart V5-6.94" | Select-Object -First 3
        Write-Host "  Premier commit fait." -ForegroundColor Green
      } else {
        Write-Host "  Index pret, commit non fait : git commit -m ""Etat de depart V5-6.94""" -ForegroundColor Yellow
      }
    }
  } else {
    Write-Host "  Etape ignoree." -ForegroundColor Yellow
  }
}

# ------------------------------------------------------------------ 3. dependances
Titre "3. Dependances (playwright-core, tsx)"
Write-Host "  Modifie package.json et package-lock.json (ajout de tsx en devDependency)."
if (Demander "Lancer npm install puis npm install -D tsx ?") {
  & npm install
  if ($LASTEXITCODE -ne 0) { throw "npm install a echoue (code $LASTEXITCODE)." }
  & npm install --save-dev tsx
  if ($LASTEXITCODE -ne 0) { throw "npm install -D tsx a echoue (code $LASTEXITCODE)." }
  & npm ls --depth=0
  Write-Host "  Dependances a jour." -ForegroundColor Green
} else {
  Write-Host "  Etape ignoree." -ForegroundColor Yellow
}

# ------------------------------------------------------------------ 4. diagnostic
Titre "4. Diagnostic sur la vraie base"
$diag = Join-Path $ProjectDir "scripts\Diagnostic-Projet.ps1"
if (-not (Test-Path -LiteralPath $diag)) {
  Write-Host "  scripts\Diagnostic-Projet.ps1 introuvable : etape ignoree." -ForegroundColor Yellow
} else {
  Write-Host "  DATABASE_URL est retiree de CETTE session ; le diagnostic lira .env.local."
  Write-Host "  Lecture seule : aucun SQL autre que SELECT."
  if (Demander "Lancer le diagnostic ?") {
    Remove-Item Env:DATABASE_URL -ErrorAction SilentlyContinue
    & powershell -ExecutionPolicy Bypass -File $diag
    Write-Host "  Envoie-moi la section 6 du nouveau RAPPORT-ANALYSE.md." -ForegroundColor Yellow
  } else {
    Write-Host "  Etape ignoree." -ForegroundColor Yellow
  }
}

Write-Host ""
Write-Host "Termine." -ForegroundColor Green
