<#
.SYNOPSIS
  Corrige les 6 erreurs ESLint relevees le 2026-12-04 (lot E, V5-6.78).

.DESCRIPTION
  Trois retouches, trois fichiers, rien d'autre :

    1. scripts\capture-i18n.mjs
       supprime la ligne `const pion = { ... }` : la variable n'est jamais lue
       (erreur no-unused-vars) et elle contenait un identifiant de demonstration
       en clair (anomalie P3-05).

    2. scripts\check-i18n.mjs
       `fichiers.map((f) =>` devient `fichiers.map(() =>` : le parametre n'est
       pas utilise par l'expression.

    3. scripts\repair-schema-676.js
       ajoute la directive eslint-disable @typescript-eslint/no-require-imports
       en premiere ligne : le fichier est un CLI CommonJS execute par node, pas un
       module du bundle client.

  Chaque retouche compte ses occurrences AVANT d'ecrire :
    0 occurrence  -> le fichier est deja corrige, rien n'est touche ;
    1 occurrence  -> sauvegarde puis retouche ;
    2 occurrences -> refus, aucune ecriture (le fichier ne correspond pas).

  Chaque fichier modifie est d'abord copie dans un sous-dossier horodate des
  Archives. Le SHA-256 est affiche apres ecriture et `node --check` est lance sur
  chaque fichier retouche. Relancer le script ne change plus rien.

  Aucun garde-fou n'est modifie : --max-warnings=0 reste en place.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\Corriger-Lint-678.ps1
#>
param(
  [string]$ProjectDir = "C:\Projects\Quranic-School-Management",
  [string]$Archives = "C:\Projects\Quranic-School-Archives"
)

$ErrorActionPreference = "Stop"
$utf8 = New-Object System.Text.UTF8Encoding($false)
$sauvegarde = [System.IO.Path]::Combine($Archives, ("lint-678-" + (Get-Date -Format "yyyyMMdd-HHmmss")))
$modifies = 0
$deja = 0
$refus = 0
$corriges = @()

function Sauver([string]$chemin) {
  if (-not (Test-Path -LiteralPath $sauvegarde)) {
    New-Item -ItemType Directory -Path $sauvegarde -Force | Out-Null
  }
  Copy-Item -LiteralPath $chemin -Destination ([System.IO.Path]::Combine($sauvegarde, (Split-Path -Leaf $chemin))) -Force
}

function Controle([string]$chemin) {
  $resultat = & node --check $chemin 2>&1
  if ($LASTEXITCODE -ne 0) {
    Write-Host ("                 node --check ECHOUE : " + ($resultat -join " ")) -ForegroundColor Red
    return $false
  }
  Write-Host "                 node --check : OK" -ForegroundColor DarkGray
  return $true
}

Write-Host ""
Write-Host "  CORRECTION DES 6 ERREURS ESLINT - V5-6.78" -ForegroundColor Cyan
Write-Host "  ------------------------------------------------------------"
Write-Host ("  projet   : " + $ProjectDir)
Write-Host ("  sauvegarde : " + $sauvegarde)
Write-Host ""

if (-not (Test-Path -LiteralPath $ProjectDir)) { throw ("Dossier projet introuvable : " + $ProjectDir) }

# ---------------------------------------------------------------- 1 sur 3
Write-Host "  [1/3] scripts\capture-i18n.mjs" -ForegroundColor Cyan
$p1 = [System.IO.Path]::Combine($ProjectDir, "scripts", "capture-i18n.mjs")
if (-not (Test-Path -LiteralPath $p1)) {
  Write-Host "        fichier absent : ignore" -ForegroundColor Yellow
} else {
  $t = [System.IO.File]::ReadAllText($p1, [System.Text.Encoding]::UTF8)
  $motif = "(?m)^const pion =[^\r\n]*(?:\r?\n)?"
  $n = [regex]::Matches($t, $motif).Count
  if ($n -eq 0) {
    Write-Host "        deja corrige (aucune ligne 'const pion =')" -ForegroundColor Green
    $deja = $deja + 1
  } elseif ($n -gt 1) {
    Write-Host ("        REFUS : " + $n + " occurrences de 'const pion =', aucune ecriture") -ForegroundColor Red
    $refus = $refus + 1
  } else {
    Sauver $p1
    $nouveau = [regex]::Replace($t, $motif, "")
    [System.IO.File]::WriteAllText($p1, $nouveau, $utf8)
    if ([regex]::IsMatch($nouveau, "(?m)^const pion =")) { throw "Retouche non appliquee sur capture-i18n.mjs" }
    $sha = (Get-FileHash -LiteralPath $p1 -Algorithm SHA256).Hash
    Write-Host "        ligne supprimee (pion et identifiants de demonstration)" -ForegroundColor Green
    Write-Host ("        SHA-256 : " + $sha.Substring(0, 16) + "..." + $sha.Substring(48))
    Controle $p1 | Out-Null
    $modifies = $modifies + 1
    $corriges = $corriges + $p1
  }
}

# ---------------------------------------------------------------- 2 sur 3
Write-Host ""
Write-Host "  [2/3] scripts\check-i18n.mjs" -ForegroundColor Cyan
$p2 = [System.IO.Path]::Combine($ProjectDir, "scripts", "check-i18n.mjs")
if (-not (Test-Path -LiteralPath $p2)) {
  Write-Host "        fichier absent : ignore" -ForegroundColor Yellow
} else {
  $t = [System.IO.File]::ReadAllText($p2, [System.Text.Encoding]::UTF8)
  $avant = "fichiers.map((f) =>"
  $apres = "fichiers.map(() =>"
  $n = ([regex]::Matches($t, [regex]::Escape($avant))).Count
  if ($n -eq 0) {
    if ($t.Contains($apres)) {
      Write-Host "        deja corrige (map(() => deja en place)" -ForegroundColor Green
      $deja = $deja + 1
    } else {
      Write-Host "        REFUS : motif introuvable, aucune ecriture" -ForegroundColor Red
      $refus = $refus + 1
    }
  } elseif ($n -gt 1) {
    Write-Host ("        REFUS : " + $n + " occurrences du motif, aucune ecriture") -ForegroundColor Red
    $refus = $refus + 1
  } else {
    Sauver $p2
    [System.IO.File]::WriteAllText($p2, $t.Replace($avant, $apres), $utf8)
    $sha = (Get-FileHash -LiteralPath $p2 -Algorithm SHA256).Hash
    Write-Host "        parametre inutilise retire : map(() =>" -ForegroundColor Green
    Write-Host ("        SHA-256 : " + $sha.Substring(0, 16) + "..." + $sha.Substring(48))
    Controle $p2 | Out-Null
    $modifies = $modifies + 1
    $corriges = $corriges + $p2
  }
}

# ---------------------------------------------------------------- 3 sur 3
Write-Host ""
Write-Host "  [3/3] scripts\repair-schema-676.js" -ForegroundColor Cyan
$p3 = [System.IO.Path]::Combine($ProjectDir, "scripts", "repair-schema-676.js")
if (-not (Test-Path -LiteralPath $p3)) {
  Write-Host "        fichier absent : ignore" -ForegroundColor Yellow
} else {
  $t = [System.IO.File]::ReadAllText($p3, [System.Text.Encoding]::UTF8)
  if ($t.Contains("no-require-imports")) {
    Write-Host "        deja corrige (directive presente)" -ForegroundColor Green
    $deja = $deja + 1
  } else {
    $directive = "/* eslint-disable @typescript-eslint/no-require-imports -- CLI CommonJS execute par node, pas un module du bundle client */"
    $nl = "`n"
    if ($t.Contains("`r`n")) { $nl = "`r`n" }
    if ($t.StartsWith("#!")) {
      $fin = $t.IndexOf("`n")
      if ($fin -lt 0) { $nouveau = $t + $nl + $directive + $nl }
      else { $nouveau = $t.Substring(0, $fin + 1) + $directive + $nl + $t.Substring($fin + 1) }
    } else {
      $nouveau = $directive + $nl + $t
    }
    if (-not $nouveau.Contains("no-require-imports")) { throw "Retouche non appliquee sur repair-schema-676.js" }
    Sauver $p3
    [System.IO.File]::WriteAllText($p3, $nouveau, $utf8)
    $sha = (Get-FileHash -LiteralPath $p3 -Algorithm SHA256).Hash
    Write-Host "        directive ajoutee en premiere ligne" -ForegroundColor Green
    Write-Host ("        SHA-256 : " + $sha.Substring(0, 16) + "..." + $sha.Substring(48))
    Controle $p3 | Out-Null
    $modifies = $modifies + 1
    $corriges = $corriges + $p3
  }
}

# ---------------------------------------------------------------- bilan
Write-Host ""
Write-Host "  ------------------------------------------------------------"
Write-Host ("  retouches appliquees : " + $modifies + "   deja en place : " + $deja + "   refus : " + $refus)
if ($modifies -gt 0) {
  Write-Host ("  originaux conserves dans : " + $sauvegarde) -ForegroundColor DarkGray
}
Write-Host ""
Write-Host "  Etape suivante :" -ForegroundColor Cyan
Write-Host "    npm run lint"
Write-Host ""
Write-Host "  Attendu : aucune sortie, code de sortie 0." -ForegroundColor Yellow
Write-Host ""
if ($refus -gt 0) { exit 1 }
exit 0
