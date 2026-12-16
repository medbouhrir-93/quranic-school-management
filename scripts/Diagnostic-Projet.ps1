<#
.SYNOPSIS
  Analyse en lecture seule du projet : ce qui est en place, ce qui manque, et quoi faire.

.DESCRIPTION
  Le script ne modifie RIEN dans le projet : aucune ecriture, aucun .bak, aucune
  connexion en ecriture a la base. Il lit, mesure, et rend un rapport.

  Il verifie, dans cet ordre :

    1. l'environnement (Windows, PowerShell, Node, npm) ;
    2. l'arborescence : nombre de fichiers par dossier, les plus gros, les recents ;
    3. les fichiers des lots 691, 692, 693b et 694 : presents ? a l'empreinte
       pres ? ecrases par un lot ulterieur ? ;
    4. les garde-fous : magasin de programme, exports de schema, route POST,
       editeur, test de mise a niveau ;
    5. les migrations : fichiers presents, paires .up/.down, trous de numerotation ;
    6. la base vivante, en SELECT seulement : nombre de tables, registre des
       migrations, les neuf tables du programme de Tajwid et leur contenu ;
    7. le code : couleurs en dur par fichier, coupes silencieuses, dictionnaires,
       routes, versions des dependances ;
    8. les tests : fichiers et cas par dossier, presence des tests de garde.

  Sortie : un dossier horodate contenant RAPPORT-ANALYSE.md, fichiers.csv,
  couleurs-en-dur.csv, migrations.csv et tables-base.csv. Le chemin du dossier et
  l'empreinte SHA-256 de chaque fichier sont affiches a la fin.

  Ce que le script ne fait pas : il n'applique aucun lot, ne joue aucune migration,
  ne lance ni build ni test. Une analyse ne repare rien - c'est voulu, pour qu'on
  puisse la lancer sans crainte sur le poste de production.

.PARAMETER ProjectDir
  Racine du projet. Par defaut C:\Projects\Quranic-School-Management.

.PARAMETER OutDir
  Dossier des rapports, hors du projet. Un sous-dossier horodate y est cree a
  chaque passage : relancer n'ecrase jamais une analyse precedente.

.PARAMETER SansBase
  Saute l'etape 6. Utile quand PostgreSQL n'est pas demarre ou que le mot de passe
  n'est pas disponible : le reste du rapport est produit quand meme.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\Diagnostic-Projet.ps1

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\Diagnostic-Projet.ps1 -SansBase

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\Diagnostic-Projet.ps1 -ProjectDir "D:\Ecole\Projet"
#>
param(
  [string]$ProjectDir = "C:\Projects\Quranic-School-Management",
  [string]$OutDir = "C:\Projects\Quranic-School-Analyse",
  [switch]$SansBase
)

$ErrorActionPreference = "Stop"

if (-not (Test-Path -LiteralPath $ProjectDir)) {
  throw "Dossier projet introuvable : $ProjectDir"
}
$ProjectDir = (Resolve-Path -LiteralPath $ProjectDir).Path

$horodatage = Get-Date -Format "yyyyMMdd-HHmmss"
$Dossier = Join-Path $OutDir ("analyse-" + $horodatage)
New-Item -ItemType Directory -Path $Dossier -Force | Out-Null

$md = New-Object System.Collections.ArrayList
$kos = New-Object System.Collections.ArrayList
$avertissements = New-Object System.Collections.ArrayList

function L([string]$texte) { [void]$md.Add($texte) }
function Section([string]$titre) {
  [void]$md.Add("")
  [void]$md.Add("## $titre")
  [void]$md.Add("")
}
function Puce([string]$etat, [string]$texte) {
  [void]$md.Add("- **$etat** $texte")
  if ($etat -eq "KO") { [void]$kos.Add($texte) }
  if ($etat -eq "ATTENTION") { [void]$avertissements.Add($texte) }
}
function Tableau([string[]]$entetes, [string[]]$rangees) {
  [void]$md.Add("| " + ($entetes -join " | ") + " |")
  [void]$md.Add("| " + (($entetes | ForEach-Object { "---" }) -join " | ") + " |")
  foreach ($rangee in $rangees) {
    if ($null -eq $rangee -or $rangee -eq "") { continue }
    [void]$md.Add("| " + $rangee + " |")
  }
}

function Get-Empreinte([string]$texte) {
  $normalise = $texte.Replace("`r`n", "`n").Replace("`r", "`n")
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try { $hash = $sha.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($normalise)) }
  finally { $sha.Dispose() }
  return ([System.BitConverter]::ToString($hash)).Replace("-", "")
}

function Get-EmpreinteFichier([string]$chemin) {
  return Get-Empreinte ([System.IO.File]::ReadAllText($chemin, [System.Text.Encoding]::UTF8))
}

function Get-Octets([string]$chemin) { return (Get-Item -LiteralPath $chemin).Length }

function Version-Outil([string]$nom, [string]$arguments) {
  $commande = Get-Command $nom -ErrorAction SilentlyContinue
  if (-not $commande) { $commande = Get-Command ($nom + ".cmd") -ErrorAction SilentlyContinue }
  if (-not $commande) { return $null }
  try {
    $sortie = & $commande.Source $arguments 2>$null
    return (($sortie | Select-Object -First 1) -as [string]).Trim()
  } catch { return $null }
}

function Masquer([string]$url) {
  if (-not $url) { return "" }
  return ($url -replace "://([^:]+):[^@]*@", "://`$1:***@")
}

Write-Host ""
Write-Host "  ANALYSE DU PROJET - LECTURE SEULE" -ForegroundColor Cyan
Write-Host "  ------------------------------------------------------------"
Write-Host "  projet  : $ProjectDir"
Write-Host "  rapport : $Dossier"
Write-Host ""

$md.Clear()
L("# Analyse du projet - " + (Get-Date -Format "dd/MM/yyyy HH:mm"))
L("")
L("Projet : ``$ProjectDir``  ")
L("Machine : $([System.Environment]::MachineName)  ")
L("Analyse produite par ``Diagnostic-Projet.ps1``. Aucune ecriture dans le projet, aucun ordre SQL autre que SELECT.")

# ---------------------------------------------------------------- 1. environnement
Section "1. Environnement"
$psv = $PSVersionTable.PSVersion.ToString()
$os = [System.Environment]::OSVersion.VersionString
$node = Version-Outil "node" "-v"
$npm = Version-Outil "npm" "-v"
L("- Windows / OS : $os")
L("- PowerShell : $psv")
L("- Node : " + $(if ($node) { $node } else { "absent du PATH" }))
L("- npm : " + $(if ($npm) { $npm } else { "absent du PATH" }))
if (-not $node) { Puce "KO" "Node n'est pas dans le PATH : le build et les tests ne peuvent pas tourner depuis cette session." }

$packageJson = Join-Path $ProjectDir "package.json"
$paquet = $null
if (Test-Path -LiteralPath $packageJson) {
  $paquet = Get-Content -LiteralPath $packageJson -Raw | ConvertFrom-Json
  L("- package.json : present, version du projet " + $(if ($paquet.version) { $paquet.version } else { "non declaree" }))
} else {
  Puce "KO" "package.json absent : le dossier indique n'est pas la racine du projet."
}

# ---------------------------------------------------------------- 2. arborescence
Section "2. Arborescence"
$exclus = @("node_modules", ".next", ".git", ".turbo", "coverage", "dist", "out")
$tous = Get-ChildItem -LiteralPath $ProjectDir -Recurse -File -ErrorAction SilentlyContinue | Where-Object {
  $relatif = $_.FullName.Substring($ProjectDir.Length).TrimStart("\", "/")
  $premier = ($relatif -split "[\\/]")[0]
  return ($exclus -notcontains $premier)
}
L("- Fichiers hors node_modules / .next / .git : **" + $tous.Count + "**")

$parDossier = $tous | Group-Object { $r = $_.FullName.Substring($ProjectDir.Length).TrimStart("\", "/"); ($r -split "[\\/]")[0] } |
  Sort-Object Count -Descending | Select-Object -First 12
$rangees = @()
foreach ($groupe in $parDossier) { $rangees += ((@([string]$groupe.Name, [string]$groupe.Count)) -join " | ") }
Tableau @("Dossier", "Fichiers") $rangees

$csvFichiers = New-Object System.Collections.ArrayList
[void]$csvFichiers.Add("chemin;octets;sha256;modifie")
$grosFichiers = @()
foreach ($f in $tous) {
  $relatif = $f.FullName.Substring($ProjectDir.Length).TrimStart("\", "/").Replace("\", "/")
  $empreinte = ""
  try { $empreinte = Get-EmpreinteFichier $f.FullName } catch { $empreinte = "illisible" }
  [void]$csvFichiers.Add("$relatif;$($f.Length);$empreinte;$($f.LastWriteTime.ToString('yyyy-MM-dd HH:mm'))")
  $grosFichiers += [pscustomobject]@{ Chemin = $relatif; Octets = $f.Length; Le = $f.LastWriteTime }
}
L("- Detail complet, fichier par fichier, dans ``fichiers.csv``.")

L("")
L("### Les 10 fichiers les plus volumineux")
$rangees = @()
foreach ($gros in ($grosFichiers | Sort-Object Octets -Descending | Select-Object -First 10)) {
  $rangees += ((@(($gros.Chemin), [string]$gros.Octets)) -join " | ")
}
Tableau @("Fichier", "Octets") $rangees

L("")
L("### Fichiers modifies dans les 7 derniers jours")
$recents = $grosFichiers | Where-Object { $_.Le -gt (Get-Date).AddDays(-7) } | Sort-Object Le -Descending | Select-Object -First 25
if ($recents.Count -eq 0) { L("Aucun.") } else {
  $rangees = @()
  foreach ($recent in $recents) { $rangees += ((@(($recent.Chemin), $recent.Le.ToString("dd/MM HH:mm"))) -join " | ") }
  Tableau @("Fichier", "Modifie le") $rangees
}

# ---------------------------------------------------------------- 3. lots livres
Section "3. Fichiers des lots livres"
L("Chaque fichier livre est compare a l'empreinte SHA-256 de sa livraison (retours a la ligne normalises).")
L("Un fichier livre par deux lots est juge sur **le lot le plus recent** : c'est le seul etat attendu.")
L("")

$manifeste = @(
  @{ Lot = "691"; Chemin = "src/i18n/dict/domain-i.ts"; Sha = "0AA073FD35336670E06FE49A7E616CAA39E3149BCFE592ADFB6DEFDE55501C3C"; Octets = 29881 },
  @{ Lot = "691"; Chemin = "src/components/ahl-alquran/tajweed-teacher-console.tsx"; Sha = "F6483345237525E426862E117AA6929BCBD4879581D433B20D06D6E1A7804DFA"; Octets = 31136 },
  @{ Lot = "691"; Chemin = "src/components/ahl-alquran/tajweed-quiz-player.tsx"; Sha = "E221E2D3AB5D847BC5D72CD6C2C7F82F582608A12F0AD1063C91A3396B620816"; Octets = 19393 },
  @{ Lot = "691"; Chemin = "src/components/ahl-alquran/tajweed-curriculum-panel.tsx"; Sha = "3419AAF0BC1B85F6E1DF3B1C96266F27CA9D8ABFFD75FF7E50ECE5012063AEA4"; Octets = 9941 },
  @{ Lot = "691"; Chemin = "src/app/api/ahl-alquran/quizzes/route.ts"; Sha = "2DE8354B32A1594F90F0B808398093A049A0AAD22AAA3FEBA712A27EFCA04AAD"; Octets = 31374 },
  @{ Lot = "691"; Chemin = "tests/unit/tajweed-i18n.test.ts"; Sha = "23AB87BA933EBEF1ACC683F6F1389422C23318334451A54BF3191E354641204B"; Octets = 4847 },
  @{ Lot = "692"; Chemin = "drizzle/0030_v5_tajweed_curriculum.sql"; Sha = "9BE93B6A96C61C2CE2B7E00B444400136D3F6E86B4A614BC755B30BE5FA49154"; Octets = 11940 },
  @{ Lot = "692"; Chemin = "drizzle/0030_v5_tajweed_curriculum.down.sql"; Sha = "B274FDC91659C731E4F5A4CB4036FE46E772CACA34B9490E34939900D633B154"; Octets = 967 },
  @{ Lot = "692"; Chemin = "src/db/schema.ts"; Sha = "DEAEB565A4DE4437445C4BC5A24670D7BF644D5A350B1A84CA80C246000E2553"; Octets = 97485 },
  @{ Lot = "692"; Chemin = "src/lib/tajweed-curriculum-seed.ts"; Sha = "5F20187C7B4C19E690D68F4664AC5B65A9BE2E1F7C11E7F005CBC5203B046E08"; Octets = 14896 },
  @{ Lot = "692"; Chemin = "src/lib/tajweed-curriculum-store.ts"; Sha = "38C451E0CDE315C3E35DFA00400CD6EDD8EE71B3FA3122B5B50B87AA44B772E0"; Octets = 11097 },
  @{ Lot = "692"; Chemin = "tests/unit/tajweed-curriculum-seed.test.ts"; Sha = "351C9A8D377BFABF6D615A1D5B747566ACF9DB734892E27933FD625655D1A8FA"; Octets = 7105 },
  @{ Lot = "692"; Chemin = "src/app/api/ahl-alquran/curriculum/route.ts"; Sha = "59BD2035F02F7AB127A54A9F7F7EDEB25887FB3C09B66FE8E3C0483F2E086B07"; Octets = 4836 },
  @{ Lot = "693"; Chemin = "src/lib/tajweed-programme-edit.ts"; Sha = "4194B1DC085D0C364B2166308C39FD300DFF5D51E0DF03144DC64EC6FD049593"; Octets = 5279 },
  @{ Lot = "693"; Chemin = "src/app/api/ahl-alquran/curriculum/route.ts"; Sha = "88F2F1A3C88E20143740239C4468580A8F68CD94540E01095EB2D94CD7E8D0CD"; Octets = 13977 },
  @{ Lot = "693"; Chemin = "src/components/ahl-alquran/tajweed-programme-editor.tsx"; Sha = "821E0DBBAAA2DA9B22163081EEBF697082A2E67F4B49FE0D924EDD2F78503DAE"; Octets = 12057 },
  @{ Lot = "693"; Chemin = "src/components/ahl-alquran/tajweed-teacher-console.tsx"; Sha = "30026D7857B6384C91023316755B1A9D02F50B5F34CA508B3240D8B875168B88"; Octets = 31327 },
  @{ Lot = "693"; Chemin = "src/i18n/dict/domain-i.ts"; Sha = "BC1D48CDCAEA988C16602C7921A58DC68E2BCD74E6AFF8ABD9F9A9AC182A8DF5"; Octets = 31703 },
  @{ Lot = "693"; Chemin = "tests/unit/tajweed-programme-edit.test.ts"; Sha = "E46BAB8E8E6A27366577483E0319B3D9E83862FDB60A8D90CD9F14802CD1B0EA"; Octets = 6360 },
  @{ Lot = "693"; Chemin = "tests/unit/tajweed-i18n.test.ts"; Sha = "188798CA85C2EE3FEA45FAF103F4386135601994AD17397187649C7E872E6A8F"; Octets = 5060 },
  @{ Lot = "694"; Chemin = "tests/integration/migration-upgrade.test.ts"; Sha = "3F7418F94829DE8A5985F8AA2A30EDA1617AB3ADF546B0A11D59BD2171290CB4"; Octets = 5557 },
  @{ Lot = "694"; Chemin = "src/components/ahl-alquran/tajweed-programme-editor.tsx"; Sha = "8CD599100CA5D9AF051693F29E047EDBEDA2C276CEBC89927C27146A5CE007FF"; Octets = 12376 }
)

$dernierParChemin = @{}
$ordreLots = @("691", "692", "693", "694")
foreach ($entree in $manifeste) {
  $rang = [array]::IndexOf($ordreLots, $entree.Lot)
  $actuel = $dernierParChemin[$entree.Chemin]
  if (-not $actuel -or $actuel.Rang -lt $rang) {
    $dernierParChemin[$entree.Chemin] = @{ Lot = $entree.Lot; Sha = $entree.Sha; Octets = $entree.Octets; Rang = $rang }
  }
}

$lignesLots = @()
foreach ($chemin in ($dernierParChemin.Keys | Sort-Object)) {
  $attendu = $dernierParChemin[$chemin]
  $cible = Join-Path $ProjectDir $chemin
  if (-not (Test-Path -LiteralPath $cible)) {
    $lignesLots+= ((@($chemin, $attendu.Lot, "absent", "-") -join " | "))
    Puce "KO" ("fichier du lot " + $attendu.Lot + " absent : " + $chemin)
    continue
  }
  $empreinte = Get-EmpreinteFichier $cible
  $octets = Get-Octets $cible
  if ($empreinte -eq $attendu.Sha) {
    $lignesLots+= ((@($chemin, $attendu.Lot, "a jour", $octets) -join " | "))
  } else {
    $lignesLots+= ((@($chemin, $attendu.Lot, "different", "$octets (attendu " + $attendu.Octets + ")") -join " | "))
    Puce "ATTENTION" ("fichier du lot " + $attendu.Lot + " present mais modifie : " + $chemin)
  }
}
Tableau @("Fichier", "Lot attendu", "Etat", "Octets") $lignesLots

L("")
L("### Scripts de depot presents")
$scriptsAttendus = @(
  "scripts/Deposer-Tajwid-691.ps1", "scripts/Deposer-Tajwid-692.ps1",
  "scripts/Deposer-Tajwid-693.ps1", "scripts/Deposer-Tajwid-693b.ps1",
  "scripts/Deposer-Tajwid-694.ps1"
)
$lignesScripts = @()
foreach ($s in $scriptsAttendus) {
  $cible = Join-Path $ProjectDir $s
  if (Test-Path -LiteralPath $cible) {
    $lignesScripts+= ((@($s, "present", (Get-Octets $cible), (Get-EmpreinteFichier $cible).Substring(0, 16)) -join " | "))
  } else {
    $lignesScripts+= ((@($s, "absent", "-", "-") -join " | "))
  }
}
Tableau @("Script", "Etat", "Octets", "SHA-256 (16)") $lignesScripts

# ---------------------------------------------------------------- 4. garde-fous
Section "4. Garde-fous applicatifs"
$verifications = @(
  @{ Nom = "Magasin du programme (692)"; Chemin = "src/lib/tajweed-curriculum-store.ts"; Marqueur = "ensureTajweedCurriculum" },
  @{ Nom = "Semis du programme (692)"; Chemin = "src/lib/tajweed-curriculum-seed.ts"; Marqueur = "export const NIVEAUX" },
  @{ Nom = "schema.ts : tajweedLevels (692)"; Chemin = "src/db/schema.ts"; Marqueur = "export const tajweedLevels" },
  @{ Nom = "schema.ts : tajweedHalaqaPrograms (692)"; Chemin = "src/db/schema.ts"; Marqueur = "export const tajweedHalaqaPrograms" },
  @{ Nom = "Route : GET de 692 (semis + placement)"; Chemin = "src/app/api/ahl-alquran/curriculum/route.ts"; Marqueur = "lireNiveauAffecte" },
  @{ Nom = "Route : POST de 693 (quatre gestes)"; Chemin = "src/app/api/ahl-alquran/curriculum/route.ts"; Marqueur = "tajweed.student.place" },
  @{ Nom = "Regles pures de 693"; Chemin = "src/lib/tajweed-programme-edit.ts"; Marqueur = "export function gestesAutorises" },
  @{ Nom = "Editeur branche dans l'onglet Programme"; Chemin = "src/components/ahl-alquran/tajweed-teacher-console.tsx"; Marqueur = "tajweed-programme-editor" },
  @{ Nom = "Editeur : regle importee, pas recopiee (694)"; Chemin = "src/components/ahl-alquran/tajweed-programme-editor.tsx"; Marqueur = "gestesAutorises" },
  @{ Nom = "Test de mise a niveau : jalons lus (694)"; Chemin = "tests/integration/migration-upgrade.test.ts"; Marqueur = "const dernier = toutes" }
)
$lignesGardes = @()
foreach ($v in $verifications) {
  $cible = Join-Path $ProjectDir $v.Chemin
  if (-not (Test-Path -LiteralPath $cible)) {
    $lignesGardes+= ((@($v.Nom, "absent", "-") -join " | "))
    Puce "KO" ($v.Nom + " : fichier absent (" + $v.Chemin + ")")
    continue
  }
  $texte = [System.IO.File]::ReadAllText($cible, [System.Text.Encoding]::UTF8)
  if ($texte -match [regex]::Escape($v.Marqueur)) {
    $lignesGardes+= ((@($v.Nom, "en place", $v.Marqueur) -join " | "))
  } else {
    $lignesGardes+= ((@($v.Nom, "MANQUANT", $v.Marqueur) -join " | "))
    Puce "KO" ($v.Nom + " : le marqueur " + $v.Marqueur + " est absent")
  }
}
Tableau @("Verification", "Etat", "Marqueur") $lignesGardes

# ---------------------------------------------------------------- 5. migrations
Section "5. Migrations"
$dossierMigrations = Join-Path $ProjectDir "drizzle"
$csvMigrations = New-Object System.Collections.ArrayList
[void]$csvMigrations.Add("fichier;octets;sha256")
if (Test-Path -LiteralPath $dossierMigrations) {
  $sql = Get-ChildItem -LiteralPath $dossierMigrations -Filter "*.sql" -File | Sort-Object Name
  $montantes = $sql | Where-Object { $_.Name -notlike "*.down.sql" }
  $descendantes = $sql | Where-Object { $_.Name -like "*.down.sql" }
  L("- Fichiers SQL : **" + $sql.Count + "** dont **" + $montantes.Count + "** montants et **" + $descendantes.Count + "** descendants.")
  foreach ($f in $sql) { [void]$csvMigrations.Add($f.Name + ";" + $f.Length + ";" + (Get-EmpreinteFichier $f.FullName)) }

  $sansDescente = @()
  foreach ($m in $montantes) {
    $attendu = $m.FullName.Replace(".sql", ".down.sql")
    if (-not (Test-Path -LiteralPath $attendu)) { $sansDescente += $m.Name }
  }
  if ($sansDescente.Count) { Puce "ATTENTION" ("migration sans retour arriere : " + ($sansDescente -join ", ")) }

  $numeros = $montantes | ForEach-Object { [int]($_.Name.Substring(0, 4)) } | Sort-Object
  $max = ($numeros | Measure-Object -Maximum).Maximum
  $trous = @()
  for ($i = 1; $i -le $max; $i++) { if ($numeros -notcontains $i) { $trous += ("{0:d4}" -f $i) } }
  if ($trous.Count) { Puce "ATTENTION" ("numeros de migration sans fichier montant : " + ($trous -join ", ")) }

  $dernieres = $montantes | Sort-Object Name | Select-Object -Last 6
  $rangees = @()
  foreach ($migration in $dernieres) { $rangees += ((@($migration.Name, [string]$migration.Length)) -join " | ") }
  Tableau @("Dernieres migrations montantes", "Octets") $rangees

  $journal = Join-Path $dossierMigrations "meta/_journal.json"
  if (Test-Path -LiteralPath $journal) { Puce "ATTENTION" "drizzle/meta/_journal.json est present : il est hors campagne pour ce projet et doit rester archive." }
} else {
  Puce "KO" "dossier drizzle/ absent : le projet n'est pas au bon endroit."
}

$reference = Join-Path $dossierMigrations "schema-reference.json"
if (Test-Path -LiteralPath $reference) {
  try {
    $ref = Get-Content -LiteralPath $reference -Raw | ConvertFrom-Json
    $objets = @($ref.objets)
    $tablesRef = @($objets | Where-Object { $_.nature -eq "table" } | ForEach-Object { $_.table } | Sort-Object -Unique)
    L("")
    L("- ``drizzle/schema-reference.json`` : **" + $objets.Count + "** objets, **" + $tablesRef.Count + "** tables distinctes, genere le " + $ref.genere_le + ".")
    $tajweedRef = @($tablesRef | Where-Object { $_ -match "tajweed|^aq_tajweed" })
    if ($tajweedRef.Count) { L("- Tables de Tajwid dans la reference : " + ($tajweedRef -join ", ")) }
    else { Puce "KO" "aucune table de Tajwid dans schema-reference.json : la reference date d'avant 692." }
    if ($tajweedRef.Count -and ($tajweedRef.Count -lt 10)) {
      Puce "ATTENTION" ("seulement " + $tajweedRef.Count + " tables de Tajwid dans la reference, 10 attendues (9 de 0030 + aq_tajweed_settings)")
    }
  } catch { Puce "KO" ("schema-reference.json illisible : " + $_.Exception.Message) }
} else {
  Puce "ATTENTION" "drizzle/schema-reference.json absent : la campagne d'integration ne peut pas comparer les schemas."
}

# ---------------------------------------------------------------- 6. base vivante
Section "6. Base vivante (lecture seule)"
$csvTables = New-Object System.Collections.ArrayList
[void]$csvTables.Add("table;lignes")
if ($SansBase) {
  L("Etape sautee : option -SansBase.")
} else {
  $url = $env:DATABASE_URL
  $source = "variable d'environnement"
  if (-not $url) {
    foreach ($fichierEnv in @(".env.local", ".env.test", ".env")) {
      $cheminEnv = Join-Path $ProjectDir $fichierEnv
      if (-not (Test-Path -LiteralPath $cheminEnv)) { continue }
      foreach ($ligne in (Get-Content -LiteralPath $cheminEnv)) {
        if ($ligne -match "^\s*DATABASE_URL\s*=\s*(.+)$") {
          $url = $matches[1].Trim().Trim('"').Trim("'")
          $source = $fichierEnv
          break
        }
      }
      if ($url) { break }
    }
  }

  if (-not $url) {
    Puce "ATTENTION" "DATABASE_URL introuvable (ni variable, ni .env.local) : etape 6 sautee."
  } else {
    L("- Source de la connexion : " + $source + " -> " + (Masquer $url))
    $sonde = Join-Path $Dossier "sonde-db.cjs"
    $script = @'
const { Client } = require("pg");
const url = process.env.ANALYSE_DATABASE_URL;

async function compter(client, table) {
  try {
    const r = await client.query('select count(*)::int as n from "' + table + '"');
    return r.rows[0].n;
  } catch (e) { return null; }
}

(async () => {
  const sortie = { ok: false, tables: [], nbTables: 0, erreurs: [] };
  const client = new Client({ connectionString: url, connectionTimeoutMillis: 8000 });
  try {
    await client.connect();
    sortie.ok = true;
    const t = await client.query("select table_name from information_schema.tables where table_schema = 'public' order by 1");
    sortie.tables = t.rows.map((l) => l.table_name);
    sortie.nbTables = sortie.tables.length;

    try {
      const j = await client.query("select count(*)::int as n from schema_migrations");
      sortie.journalLignes = j.rows[0].n;
      const d = await client.query("select * from schema_migrations order by 1 desc limit 5");
      sortie.journalDernieres = d.rows;
    } catch (e) { sortie.journalLignes = null; sortie.erreurs.push("schema_migrations : " + e.message); }

    const tajweed = ["aq_tajweed_settings", "tajweed_categories", "tajweed_levels", "tajweed_rules",
      "tajweed_level_rules", "tajweed_rule_prerequisites", "tajweed_lessons",
      "tajweed_student_levels", "tajweed_halaqa_programs"];
    sortie.tajweed = {};
    for (const table of tajweed) sortie.tajweed[table] = await compter(client, table);

    try {
      const n = await client.query('select slug, position, status from tajweed_levels order by position');
      sortie.niveaux = n.rows;
    } catch (e) { sortie.niveaux = null; }
    try {
      const r = await client.query('select variant from tajweed_rules order by variant');
      sortie.regles = r.rows.map((l) => l.variant);
    } catch (e) { sortie.regles = null; }
    try {
      const s = await client.query('select * from aq_tajweed_settings where id = 1');
      sortie.reglages = s.rows[0] || null;
    } catch (e) { sortie.reglages = null; }
  } catch (e) {
    sortie.ok = false;
    sortie.erreurs.push(e.message);
  } finally {
    try { await client.end(); } catch (e) { /* rien */ }
  }
  process.stdout.write(JSON.stringify(sortie));
})();
'@
    [System.IO.File]::WriteAllText($sonde, $script, (New-Object System.Text.UTF8Encoding($false)))

    $nodeChemin = (Get-Command node -ErrorAction SilentlyContinue)
    if (-not $nodeChemin) {
      Puce "KO" "Node absent : la base ne peut pas etre interrogee."
    } else {
      $env:ANALYSE_DATABASE_URL = $url
      $env:NODE_PATH = (Join-Path $ProjectDir "node_modules")
      $brut = & $nodeChemin.Source $sonde 2>&1
      $env:ANALYSE_DATABASE_URL = $null
      try {
        $sondeJson = $brut | ConvertFrom-Json
      } catch {
        $sondeJson = $null
        Puce "KO" ("la sonde de base n'a rien rendu d'exploitable : " + ($brut -join " "))
      }
      if ($sondeJson) {
        if (-not $sondeJson.ok) {
          Puce "KO" ("connexion impossible a la base : " + ($sondeJson.erreurs -join " ; "))
        } else {
          L("- Connexion : **OK**. Tables dans ``public`` : **" + $sondeJson.nbTables + "**.")
          if ($null -ne $sondeJson.journalLignes) {
            L("- Registre ``schema_migrations`` : **" + $sondeJson.journalLignes + "** ligne(s).")
          } else {
            Puce "KO" "registre ``schema_migrations`` absent : la migration 0029 n'a jamais ete jouee sur cette base."
          }
          $lignesTajweed = @()
          $manquantes = 0
          foreach ($table in $sondeJson.tajweed.PSObject.Properties.Name) {
            $n = $sondeJson.tajweed.$table
            if ($null -eq $n) { $lignesTajweed += ((@($table, "absente", "-") -join " | ")); $manquantes += 1 }
            else {
              $lignesTajweed += ((@($table, "presente", [string]$n)) -join " | ")
              [void]$csvTables.Add($table + ";" + $n)
            }
          }
          Tableau @("Table de Tajwid", "Etat", "Lignes") $lignesTajweed
          if ($manquantes -gt 0) {
            Puce "KO" ("$manquantes table(s) de Tajwid absente(s) de la base vivante : la migration 0030 n'a pas ete jouee.")
          } else {
            Puce "OK" "les 9 tables de Tajwid existent dans la base vivante."
          }
          if ($sondeJson.niveaux) {
            L("")
            L("**Niveaux en base** (" + @($sondeJson.niveaux).Count + ")")
            $rangees = @()
            foreach ($niveau in @($sondeJson.niveaux)) { $rangees += ((@([string]$niveau.position, $niveau.slug, $niveau.status)) -join " | ") }
            Tableau @("Position", "Slug", "Statut") $rangees
          }
          if ($sondeJson.regles) {
            L("")
            L("**Regles en base** (" + @($sondeJson.regles).Count + ") : " + ((@($sondeJson.regles)) -join ", "))
          }
          if ($sondeJson.reglages) {
            $r = $sondeJson.reglages
            L("")
            L("**Reglages de l'ecole** : riwayah = " + $r.riwayah + ", statut = " + $r.riwayah_status + ", seuil de maitrise = " + $r.mastery_rate + " % sur " + $r.mastery_min_answers + " reponses.")
            if ($r.riwayah -and ($r.riwayah_status -ne "validee")) {
              Puce "ATTENTION" "une riwayah est enregistree mais pas validee : le contenu propre a la transmission doit rester en brouillon."
            }
          }
        }
      }
    }
  }
}

# ---------------------------------------------------------------- 7. code
Section "7. Code"
$sources = Get-ChildItem -LiteralPath (Join-Path $ProjectDir "src") -Recurse -File -Include "*.ts", "*.tsx" -ErrorAction SilentlyContinue

$csvCouleurs = New-Object System.Collections.ArrayList
[void]$csvCouleurs.Add("fichier;couleurs_en_dur")
$couleurs = @()
$totalCouleurs = 0
foreach ($f in $sources) {
  $texte = [System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8)
  $n = ([regex]::Matches($texte, "#[0-9a-fA-F]{3,8}\b")).Count
  if ($n -gt 0) {
    $relatif = $f.FullName.Substring($ProjectDir.Length).TrimStart("\", "/").Replace("\", "/")
    $couleurs += [pscustomobject]@{ Chemin = $relatif; Nombre = $n }
    [void]$csvCouleurs.Add($relatif + ";" + $n)
    $totalCouleurs += $n
  }
}
L("- Couleurs en dur dans ``src`` : **" + $totalCouleurs + "** sur **" + $couleurs.Count + "** fichier(s).")
if ($couleurs.Count) {
  $rangees = @()
  foreach ($couleur in ($couleurs | Sort-Object Nombre -Descending | Select-Object -First 12)) {
    $rangees += ((@(($couleur.Chemin), [string]$couleur.Nombre)) -join " | ")
  }
  Tableau @("Fichier", "Couleurs") $rangees
}

$coupes = @()
foreach ($f in $sources) {
  $lignesSource = [System.IO.File]::ReadAllLines($f.FullName, [System.Text.Encoding]::UTF8)
  foreach ($ligne in $lignesSource) {
    $nue = $ligne.Trim()
    if ($nue.StartsWith("//") -or $nue.StartsWith("*") -or $nue.StartsWith("/*")) { continue }
    if ($ligne -match "\.slice\(0,\s*\d{1,3}\)") {
      $relatif = $f.FullName.Substring($ProjectDir.Length).TrimStart("\", "/").Replace("\", "/")
      $coupes += [pscustomobject]@{ Chemin = $relatif; Extrait = $nue }
    }
  }
}
L("")
L("- Coupes ``.slice(0, N)`` dans ``src`` : **" + $coupes.Count + "** occurrence(s).")
L("  Ce compte inclut les coupes legitimes (initiales, dates, annees) que la garde de troncature exclut : c'est un majorant, pas un verdict.")
if ($coupes.Count) {
  $rangees = @()
  foreach ($coupe in ($coupes | Select-Object -First 12)) {
    $rangees += ((@(($coupe.Chemin), ($coupe.Extrait))) -join " | ")
  }
  Tableau @("Fichier", "Ligne") $rangees
}

$dictionnaires = Get-ChildItem -LiteralPath (Join-Path $ProjectDir "src/i18n/dict") -File -ErrorAction SilentlyContinue
$lignesDict = @()
foreach ($d in $dictionnaires) {
  $texte = [System.IO.File]::ReadAllText($d.FullName, [System.Text.Encoding]::UTF8)
  $n = ([regex]::Matches($texte, '(?m)^\s*"[^"]+"\s*:\s*\[')).Count
  $lignesDict+= ((@($d.Name, $n, (Get-Octets $d.FullName)) -join " | "))
}
if ($lignesDict.Count) {
  L("")
  L("- Dictionnaires de traduction")
  Tableau @("Fichier", "Cles", "Octets") $lignesDict
}

$routes = Get-ChildItem -LiteralPath (Join-Path $ProjectDir "src/app") -Recurse -File -Filter "route.ts" -ErrorAction SilentlyContinue
$totalGet = 0; $totalPost = 0; $totalAutres = 0
foreach ($r in $routes) {
  $texte = [System.IO.File]::ReadAllText($r.FullName, [System.Text.Encoding]::UTF8)
  if ($texte -match "export async function GET") { $totalGet += 1 }
  if ($texte -match "export async function POST") { $totalPost += 1 }
  if ($texte -match "export async function (PUT|PATCH|DELETE)") { $totalAutres += 1 }
}
L("")
L("- Routes d'API : **" + $routes.Count + "** fichiers (GET : " + $totalGet + ", POST : " + $totalPost + ", PUT/PATCH/DELETE : " + $totalAutres + ").")

if ($paquet) {
  L("")
  L("### Dependances principales")
  $cles = @("next", "react", "react-dom", "drizzle-orm", "pg", "zod", "typescript", "vitest", "tailwindcss")
  $lignesDeps = @()
  foreach ($cle in $cles) {
    $v = $null
    if ($paquet.dependencies -and $paquet.dependencies.$cle) { $v = $paquet.dependencies.$cle + " (prod)" }
    elseif ($paquet.devDependencies -and $paquet.devDependencies.$cle) { $v = $paquet.devDependencies.$cle + " (dev)" }
    if ($v) { $lignesDeps+= ((@($cle, $v) -join " | ")) }
  }
  Tableau @("Paquet", "Version") $lignesDeps

  if ($paquet.scripts) {
    L("")
    L("### Scripts npm")
    $lignesScriptsNpm = @()
    foreach ($p in $paquet.scripts.PSObject.Properties) { $lignesScriptsNpm+= ((@($p.Name, $p.Value) -join " | ")) }
    Tableau @("Nom", "Commande") $lignesScriptsNpm
  }
}

# ---------------------------------------------------------------- 8. tests
Section "8. Tests"
$dossiersTests = @("tests/unit", "tests/integration", "tests/benchmark")
$lignesTests = @()
foreach ($d in $dossiersTests) {
  $chemin = Join-Path $ProjectDir $d
  if (-not (Test-Path -LiteralPath $chemin)) { $lignesTests += ((@($d, "absent", "-") -join " | ")); continue }
  $fichiersTest = Get-ChildItem -LiteralPath $chemin -Recurse -File -Filter "*.test.ts" -ErrorAction SilentlyContinue
  $cas = 0
  foreach ($f in $fichiersTest) {
    $texte = [System.IO.File]::ReadAllText($f.FullName, [System.Text.Encoding]::UTF8)
    $cas += ([regex]::Matches($texte, '(?m)^\s*(it|test)\(')).Count
  }
  $lignesTests += ((@($d, $fichiersTest.Count, $cas) -join " | "))
}
Tableau @("Dossier", "Fichiers de test", "Cas declares (approx.)") $lignesTests

L("")
L("### Tests de garde")
$gardes = @(
  @{ Nom = "Cliquet des couleurs en dur"; Chemin = "tests/unit/design-system.test.ts" },
  @{ Nom = "Garde de troncature"; Chemin = "tests/unit/truncation-guard.test.ts" },
  @{ Nom = "Modules orphelins"; Chemin = "tests/unit/modules-rendus.test.ts" },
  @{ Nom = "Traduction des ecrans Tajwid"; Chemin = "tests/unit/tajweed-i18n.test.ts" },
  @{ Nom = "Mise a niveau du schema"; Chemin = "tests/integration/migration-upgrade.test.ts" },
  @{ Nom = "Cycle des migrations"; Chemin = "tests/integration/migration-cycle.test.ts" },
  @{ Nom = "Registre des migrations"; Chemin = "tests/integration/migrations-ledger.test.ts" }
)
$lignesGardesTests = @()
foreach ($g in $gardes) {
  $cible = Join-Path $ProjectDir $g.Chemin
  if (Test-Path -LiteralPath $cible) { $lignesGardesTests+= ((@($g.Nom, "present", $g.Chemin) -join " | ")) }
  else { $lignesGardesTests+= ((@($g.Nom, "absent", $g.Chemin) -join " | ")) }
}
Tableau @("Garde", "Etat", "Fichier") $lignesGardesTests

# ---------------------------------------------------------------- 9. synthese
Section "9. Synthese"
if ($kos.Count -eq 0 -and $avertissements.Count -eq 0) {
  L("Aucun ecart detecte par cette analyse.")
} else {
  L("**" + $kos.Count + " point(s) bloquant(s)**, **" + $avertissements.Count + " avertissement(s)**.")
  if ($kos.Count) {
    L("")
    L("### Bloquants")
    foreach ($k in $kos) { L("- " + $k) }
  }
  if ($avertissements.Count) {
    L("")
    L("### Avertissements")
    foreach ($a in $avertissements) { L("- " + $a) }
  }
}

L("")
L("### Ce que cette analyse ne dit pas")
L("- Elle ne dit rien de la qualite pedagogique du contenu : elle compte des lignes, pas des lecons.")
L("- Elle ne verifie pas le rendu a l'ecran : le RTL et les couleurs se regardent, ils ne se comptent pas.")
L("- Elle ne teste pas la base en ecriture : aucune note, aucune passation n'a ete creee.")
L("")
L("### Fichiers de cette analyse")
L("- ``RAPPORT-ANALYSE.md`` : ce rapport.")
L("- ``fichiers.csv`` : chaque fichier du projet, octets, SHA-256, date.")
L("- ``couleurs-en-dur.csv`` : couleurs en dur, fichier par fichier.")
L("- ``migrations.csv`` : chaque fichier SQL de ``drizzle/``, octets, SHA-256.")
L("- ``tables-base.csv`` : tables de Tajwid et nombre de lignes.")

# ---------------------------------------------------------------- ecriture
$cheminRapport = Join-Path $Dossier "RAPPORT-ANALYSE.md"
[System.IO.File]::WriteAllText($cheminRapport, ($md -join "`r`n"), (New-Object System.Text.UTF8Encoding($false)))

function Ecrire-Csv([string]$nom, $lignesCsv) {
  $chemin = Join-Path $Dossier $nom
  [System.IO.File]::WriteAllLines($chemin, $lignesCsv, (New-Object System.Text.UTF8Encoding($false)))
  return $chemin
}

$csv1 = Ecrire-Csv "fichiers.csv" $csvFichiers
$csv2 = Ecrire-Csv "couleurs-en-dur.csv" $csvCouleurs
$csv3 = Ecrire-Csv "migrations.csv" $csvMigrations
$csv4 = Ecrire-Csv "tables-base.csv" $csvTables
$sondeCheminee = Join-Path $Dossier "sonde-db.cjs"
if (Test-Path -LiteralPath $sondeCheminee) { Remove-Item -LiteralPath $sondeCheminee -Force }

Write-Host ""
Write-Host "  ANALYSE TERMINEE" -ForegroundColor Cyan
Write-Host "  ------------------------------------------------------------"
foreach ($f in @($cheminRapport, $csv1, $csv2, $csv3, $csv4)) {
  if (Test-Path -LiteralPath $f) {
    $empreinte = (Get-EmpreinteFichier $f)
    Write-Host ("  {0,-22} {1,10} octets  SHA256 {2}" -f (Split-Path -Leaf $f), (Get-Octets $f), $empreinte.Substring(0, 16)) -ForegroundColor Green
  }
}
Write-Host ""
Write-Host "  Dossier a m'envoyer en entier :" -ForegroundColor Yellow
Write-Host "    $Dossier" -ForegroundColor Yellow
Write-Host ""
Write-Host "  Rien n'a ete modifie dans le projet : ni fichier, ni base." -ForegroundColor DarkGray
Write-Host "  Aucun ordre SQL autre que SELECT n'a ete envoye." -ForegroundColor DarkGray
Write-Host ""
