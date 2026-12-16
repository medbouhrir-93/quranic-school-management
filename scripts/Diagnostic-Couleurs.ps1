<#
.SYNOPSIS
  Mesure les couleurs ecrites en dur, fichier par fichier, et les compare au
  cliquet du depot. Lecture seule : n'ecrit que ses propres rapports.

.DESCRIPTION
  Le test `tests/unit/design-system.test.ts` refuse toute hausse du nombre de
  couleurs en dur. Quand il echoue, il nomme le fichier et les deux nombres
  ("src/... : 130 > 129") mais pas les lignes : ce script les montre.

  Il lit le budget dans `src/lib/design-system.ts` (RAW_HEX_BUDGET et
  RAW_HEX_TOTAL_BUDGET), compte avec exactement la meme expression que le test
  (`#[0-9a-fA-F]{3,8}\b`), puis :
    - affiche les fichiers en depassement, et le total ;
    - ecrit, pour chaque fichier demande, la liste de ses lignes colorees avec
      le numero de ligne et les couleurs trouvees (CSV ouvert dans Excel) ;
    - ecrit un rapport Markdown qui peut m'etre renvoye tel quel.

.PARAMETER ProjectDir
  Dossier du projet (celui qui contient src et package.json).

.PARAMETER OutDir
  Dossier des rapports. Defaut : le dossier du script.

.PARAMETER Fichier
  Fichier a detailler (chemin relatif au projet). Defaut : le premier fichier en
  depassement, sinon celui qui a le plus de couleurs.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\Diagnostic-Couleurs.ps1
  powershell -ExecutionPolicy Bypass -File .\scripts\Diagnostic-Couleurs.ps1 -Fichier src/components/views/quran-games.tsx
#>
param(
  [string]$ProjectDir = "C:\Projects\Quranic-School-Management",
  [string]$OutDir,
  [string]$Fichier
)

$ErrorActionPreference = "Stop"
if (-not $OutDir) { $OutDir = $PSScriptRoot }

if (-not (Test-Path -LiteralPath $ProjectDir)) { throw "Dossier projet introuvable : $ProjectDir" }
$ProjectDir = (Resolve-Path -LiteralPath $ProjectDir).Path
if (-not (Test-Path -LiteralPath $OutDir)) { New-Item -ItemType Directory -Path $OutDir -Force | Out-Null }

$horodatage = Get-Date -Format "yyyyMMdd-HHmmss"
$dossier = Join-Path $OutDir "couleurs-$horodatage"
New-Item -ItemType Directory -Path $dossier -Force | Out-Null

$sourceDesign = Join-Path $ProjectDir "src/lib/design-system.ts"
if (-not (Test-Path -LiteralPath $sourceDesign)) { throw "src/lib/design-system.ts introuvable. Est-ce bien le dossier du projet ?" }
$design = [System.IO.File]::ReadAllText($sourceDesign, [System.Text.Encoding]::UTF8)

# ---------------------------------------------------------------- budget
$debut = $design.IndexOf("RAW_HEX_BUDGET")
if ($debut -lt 0) { throw "RAW_HEX_BUDGET introuvable dans src/lib/design-system.ts" }
$bloc = $design.Substring($debut)

$budgets = [ordered]@{}
foreach ($m in [regex]::Matches($bloc, '"([^"]+)":\s*(\d+)')) {
  $chemin = $m.Groups[1].Value
  if (-not $budgets.Contains($chemin)) { $budgets[$chemin] = [int]$m.Groups[2].Value }
}

$mTotal = [regex]::Match($design, 'RAW_HEX_TOTAL_BUDGET\s*=\s*(\d+)')
if (-not $mTotal.Success) { throw "RAW_HEX_TOTAL_BUDGET introuvable" }
$budgetTotal = [int]$mTotal.Groups[1].Value

Write-Host ""
Write-Host "  COULEURS ECRITES EN DUR - MESURE CONTRE LE CLIQUET" -ForegroundColor Cyan
Write-Host "  ------------------------------------------------------------"
Write-Host "  projet : $ProjectDir"
Write-Host "  budget : $($budgets.Count) fichier(s), total autorise $budgetTotal"
Write-Host ""

# ---------------------------------------------------------------- mesure
$lignes = New-Object System.Collections.ArrayList
$total = 0
foreach ($entree in $budgets.GetEnumerator()) {
  $chemin = $entree.Key
  $autorise = $entree.Value
  $absolu = Join-Path $ProjectDir $chemin
  if (-not (Test-Path -LiteralPath $absolu)) {
    [void]$lignes.Add([pscustomobject]@{ Chemin = $chemin; Mesure = -1; Budget = $autorise; Ecart = 0; Etat = "absent" })
    continue
  }
  $texte = [System.IO.File]::ReadAllText($absolu, [System.Text.Encoding]::UTF8)
  $mesure = ([regex]::Matches($texte, '#[0-9a-fA-F]{3,8}\b')).Count
  $total += $mesure
  $etat = if ($mesure -gt $autorise) { "depassement" } elseif ($mesure -lt $autorise) { "marge" } else { "pile" }
  [void]$lignes.Add([pscustomobject]@{ Chemin = $chemin; Mesure = $mesure; Budget = $autorise; Ecart = ($mesure - $autorise); Etat = $etat })
}

$depassements = @($lignes | Where-Object { $_.Etat -eq "depassement" } | Sort-Object -Property Ecart -Descending)
$marges = @($lignes | Where-Object { $_.Etat -eq "marge" } | Sort-Object -Property Ecart)
$absents = @($lignes | Where-Object { $_.Etat -eq "absent" })

Write-Host "  total mesure : $total  (budget $budgetTotal)" -ForegroundColor $(if ($total -gt $budgetTotal) { "Red" } else { "Green" })

if ($depassements.Count -eq 0) {
  Write-Host "  aucun fichier au-dessus de son budget." -ForegroundColor Green
} else {
  Write-Host ""
  Write-Host "  $($depassements.Count) fichier(s) AU-DESSUS de leur budget :" -ForegroundColor Red
  foreach ($d in $depassements) {
    Write-Host ("    {0} : {1} > {2}  (+{3})" -f $d.Chemin, $d.Mesure, $d.Budget, $d.Ecart) -ForegroundColor Red
  }
}
if ($absents.Count -gt 0) {
  Write-Host ""
  Write-Host "  $($absents.Count) fichier(s) du budget ABSENT(S) du disque (budget mort) :" -ForegroundColor Yellow
  foreach ($a in $absents) { Write-Host "    $($a.Chemin)" -ForegroundColor Yellow }
}
if ($marges.Count -gt 0) {
  Write-Host ""
  Write-Host "  $($marges.Count) fichier(s) sous leur budget (marge disponible) :" -ForegroundColor DarkGray
  foreach ($m in ($marges | Select-Object -First 8)) {
    Write-Host ("    {0} : {1} / {2}" -f $m.Chemin, $m.Mesure, $m.Budget) -ForegroundColor DarkGray
  }
}

# ---------------------------------------------------------------- detail
if (-not $Fichier) {
  if ($depassements.Count -gt 0) { $Fichier = $depassements[0].Chemin }
  else { $Fichier = ($lignes | Sort-Object -Property Mesure -Descending | Select-Object -First 1).Chemin }
}

$detail = Join-Path $dossier ("lignes-" + [System.IO.Path]::GetFileName($Fichier) + ".csv")
$absoluDetail = Join-Path $ProjectDir $Fichier
$nbLignesColorees = 0
if (Test-Path -LiteralPath $absoluDetail) {
  $contenu = [System.IO.File]::ReadAllText($absoluDetail, [System.Text.Encoding]::UTF8)
  $toutes = $contenu -split "`r?`n"
  $csv = New-Object System.Collections.ArrayList
  [void]$csv.Add("ligne;nb;couleurs;extrait")
  for ($i = 0; $i -lt $toutes.Length; $i++) {
    $trouvees = [regex]::Matches($toutes[$i], '#[0-9a-fA-F]{3,8}\b')
    if ($trouvees.Count -eq 0) { continue }
    $nbLignesColorees += 1
    $liste = ($trouvees | ForEach-Object { $_.Value }) -join " "
    $extrait = $toutes[$i].Trim()
    if ($extrait.Length -gt 160) { $extrait = $extrait.Substring(0, 160) + "..." }
    $extrait = $extrait.Replace(";", ",")
    [void]$csv.Add(("{0};{1};{2};{3}" -f ($i + 1), $trouvees.Count, $liste, $extrait))
  }
  [System.IO.File]::WriteAllLines($detail, $csv, (New-Object System.Text.UTF8Encoding($false)))

  Write-Host ""
  Write-Host "  detail de $Fichier" -ForegroundColor Cyan
  Write-Host "    $nbLignesColorees ligne(s) portent une couleur en dur." -ForegroundColor Gray
  Write-Host "    liste complete : $detail" -ForegroundColor Gray
  Write-Host ""
  Write-Host "    les 15 dernieres, celles ou une ligne ajoutee se voit :" -ForegroundColor Gray
  $dernieres = $csv | Select-Object -Last 15
  foreach ($ligneCsv in $dernieres) {
    $morceaux = $ligneCsv -split ";", 4
    if ($morceaux.Count -lt 4) { continue }
    Write-Host ("      L{0,-5} {1,-22} {2}" -f $morceaux[0], $morceaux[2], $morceaux[3]) -ForegroundColor DarkGray
  }
}

# ---------------------------------------------------------------- rapport
$rapport = New-Object System.Collections.ArrayList
[void]$rapport.Add("# Couleurs ecrites en dur - $horodatage")
[void]$rapport.Add("")
[void]$rapport.Add("Projet : ``$ProjectDir``")
[void]$rapport.Add("")
[void]$rapport.Add("Total mesure **$total** / budget **$budgetTotal**." + $(if ($total -gt $budgetTotal) { " **Depassement de $($total - $budgetTotal).**" } else { "" }))
[void]$rapport.Add("")
[void]$rapport.Add("| Fichier | Mesure | Budget | Ecart |")
[void]$rapport.Add("|---|---|---|---|")
foreach ($l in ($lignes | Sort-Object -Property Ecart -Descending)) {
  $mesure = if ($l.Mesure -lt 0) { "absent" } else { "$($l.Mesure)" }
  [void]$rapport.Add("| ``$($l.Chemin)`` | $mesure | $($l.Budget) | $($l.Ecart) |")
}
if (Test-Path -LiteralPath $absoluDetail) {
  [void]$rapport.Add("")
  [void]$rapport.Add("## Lignes colorees de ``$Fichier``")
  [void]$rapport.Add("")
  [void]$rapport.Add("$nbLignesColorees ligne(s). Liste complete : ``$([System.IO.Path]::GetFileName($detail))``.")
}
$cheminRapport = Join-Path $dossier "RAPPORT-COULEURS.md"
[System.IO.File]::WriteAllLines($cheminRapport, $rapport, (New-Object System.Text.UTF8Encoding($false)))

Write-Host ""
Write-Host "  rapport : $cheminRapport" -ForegroundColor Cyan
Write-Host ""
