#Requires -Version 5.1
<#
  M0 -- MESURE DE REFERENCE AVANT UNIFICATION (lecture seule)

  Ce script ne modifie NI la base active NI le code du projet. Il :
    1. verifie l'environnement et trouve la base reellement configuree ;
    2. sauvegarde les sources et en verifie l'integrite (empreintes SHA-256) ;
    3. sauvegarde la base (pg_dump format custom) et en verifie la lisibilite ;
    4. restaure cette sauvegarde dans une base ISOLEE et compare les comptages ;
    5. mesure l'inventaire, les identites en doublon, les references molles,
       les formats d'empreintes de mot de passe, les finances, les roles ;
    6. ecrit un rapport partageable et un rapport prive (identites) ;
    7. s'arrete net si une sauvegarde ou une restauration n'est pas verifiee.

  Codes de sortie :
    0  M0 termine, mesures completes
    10 environnement ou outillage insuffisant
    11 sauvegarde des sources non verifiee
    12 sauvegarde de la base non verifiee
    13 restauration isolee non verifiee (M0 s'arrete ici)
    14 mesure impossible (requete en echec)
    15 validation applicative en echec (le rapport est ecrit quand meme)

  Exemple :
    powershell -ExecutionPolicy Bypass -File .\M0-Baseline-Unification.ps1
    powershell -ExecutionPolicy Bypass -File .\M0-Baseline-Unification.ps1 -SansTests
#>

[CmdletBinding()]
param(
  [string]$ProjectDir = "C:\Projects\Quranic-School-Management",
  [string]$ArchiveDir = "C:\Projects\Quranic-School-Archives",
  [string]$PGBin = "",
  [string]$DatabaseUrl = "",
  [switch]$SansTests,
  [switch]$GarderBaseTest
)

$ErrorActionPreference = "Stop"
$ProgressPreference = "SilentlyContinue"

$script:Rapport = New-Object System.Collections.ArrayList
$script:Prive = New-Object System.Collections.ArrayList
$script:CsvTables = New-Object System.Collections.ArrayList
$script:Avertissements = New-Object System.Collections.ArrayList
$script:Stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$script:Code = 0
$script:Ansi = [char]27

$script:CouleursAutorisees = -not [Console]::IsOutputRedirected

function Ecrire {
  param([string]$Texte = "", [string]$Couleur = "")
  if ($Couleur -and $script:CouleursAutorisees -and $Host.UI.SupportsVirtualTerminal) {
    $couleurs = @{ "Green" = "32"; "Red" = "31"; "Yellow" = "33"; "Cyan" = "36"; "White" = "97" }
    $code = $couleurs[$Couleur]
    if ($code) { Write-Host ($script:Ansi + "[" + $code + "m" + $Texte + $script:Ansi + "[0m"); return }
  }
  Write-Host $Texte
}

function Masquer {
  param([string]$Texte)
  if (-not $Texte) { return "" }
  if ($Texte.Length -le 4) { return "****" }
  return $Texte.Substring(0, 2) + "****" + $Texte.Substring($Texte.Length - 2)
}

function Alerte {
  param([string]$Texte)
  [void]$script:Avertissements.Add($Texte)
  Ecrire ("  AVERTISSEMENT : " + $Texte) "Yellow"
}

function Reduire {
  param([string]$Texte, [int]$Lignes = 4)
  if (-not $Texte) { return "" }
  $t = ($Texte -split "`r?`n" | Where-Object { $_.Trim() }) | Select-Object -First $Lignes
  $r = ($t -join " / ")
  if ($r.Length -gt 600) { $r = $r.Substring(0, 600) + " ..." }
  return $r
}

function Echec {
  param([int]$Code, [string]$Message, [string]$Detail = "")
  $Detail = Reduire $Detail
  Ecrire ""
  Ecrire ("  ARRET (" + $Code + ") : " + $Message) "Red"
  if ($Detail) { Ecrire ("  " + $Detail) "Red" }
  Ecrire ""
  Ecrire "  Aucune migration n'a ete appliquee. La base active n'a pas ete modifiee."
  exit $Code
}

# ---------------------------------------------------------------------------
# 0. Environnement, chemins, outillage
# ---------------------------------------------------------------------------
Ecrire ""
Ecrire "  =============================================================="
Ecrire "   M0 -- MESURE DE REFERENCE AVANT UNIFICATION (lecture seule)"
Ecrire "  =============================================================="
Ecrire ""
Ecrire ("  Dossier projet  : " + $ProjectDir)
Ecrire ("  Dossier archives: " + $ArchiveDir)
Ecrire ""

if (-not (Test-Path -LiteralPath $ProjectDir)) {
  Echec 10 ("Dossier projet introuvable : " + $ProjectDir)
}
if (-not (Test-Path -LiteralPath (Join-Path $ProjectDir "package.json"))) {
  Echec 10 "package.json absent : ce dossier n'est pas l'application attendue."
}

$cheminCompletProjet = [System.IO.Path]::GetFullPath($ProjectDir).TrimEnd("\", "/")
$cheminCompletArchive = [System.IO.Path]::GetFullPath($ArchiveDir).TrimEnd("\", "/")
if ($cheminCompletArchive.ToLowerInvariant().StartsWith($cheminCompletProjet.ToLowerInvariant())) {
  Echec 10 "Le dossier d'archives est DANS le dossier projet." "Une sauvegarde ne vit pas dans le dossier qu'elle protege."
}

$dossierRun = Join-Path $ArchiveDir ("M0-" + $script:Stamp)
if (-not (Test-Path -LiteralPath $dossierRun)) { New-Item -ItemType Directory -Path $dossierRun -Force | Out-Null }

# --- outillage PostgreSQL ---------------------------------------------------
$outils = @{}
foreach ($outil in @("psql", "pg_dump", "pg_restore", "createdb", "dropdb")) {
  $trouve = $null
  if ($PGBin) {
    $candidat = Join-Path $PGBin ($outil + ".exe")
    if (Test-Path -LiteralPath $candidat) { $trouve = $candidat }
    if (-not $trouve) {
      $candidat = Join-Path $PGBin $outil
      if (Test-Path -LiteralPath $candidat) { $trouve = $candidat }
    }
  }
  if (-not $trouve) {
    $cmd = Get-Command $outil -ErrorAction SilentlyContinue
    if ($cmd) { $trouve = $cmd.Source }
  }
  if (-not $trouve) {
    $racines = @("C:\Program Files\PostgreSQL", "C:\Program Files (x86)\PostgreSQL")
    foreach ($racine in $racines) {
      if (Test-Path -LiteralPath $racine) {
        $versions = Get-ChildItem -LiteralPath $racine -Directory -ErrorAction SilentlyContinue | Sort-Object Name -Descending
        foreach ($v in $versions) {
          $candidat = Join-Path (Join-Path $v.FullName "bin") ($outil + ".exe")
          if (Test-Path -LiteralPath $candidat) { $trouve = $candidat; break }
        }
      }
      if ($trouve) { break }
    }
  }
  if (-not $trouve) {
    Echec 10 ("Outil PostgreSQL introuvable : " + $outil) "Installez le client PostgreSQL, ou passez -PGBin 'C:\Program Files\PostgreSQL\18\bin'."
  }
  $outils[$outil] = $trouve
}
$script:psql = $outils["psql"]

# --- configuration de la base, sans jamais l'afficher en clair --------------
function Lire-EnvFichier {
  param([string]$Chemin)
  $valeurs = @{}
  if (-not (Test-Path -LiteralPath $Chemin)) { return $valeurs }
  foreach ($ligne in [System.IO.File]::ReadAllLines($Chemin)) {
    $t = $ligne.Trim()
    if (-not $t -or $t.StartsWith("#")) { continue }
    $i = $t.IndexOf("=")
    if ($i -lt 1) { continue }
    $cle = $t.Substring(0, $i).Trim()
    $val = $t.Substring($i + 1).Trim()
    if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
      $val = $val.Substring(1, $val.Length - 2)
    }
    $valeurs[$cle] = $val
  }
  return $valeurs
}

$sourceConfig = "variables d'environnement PG* de la session"
$url = $DatabaseUrl
if (-not $url -and $env:DATABASE_URL) { $url = $env:DATABASE_URL; $sourceConfig = "variable d'environnement DATABASE_URL" }
if (-not $url) {
  foreach ($nomFichier in @(".env.local", ".env.production", ".env")) {
    $chemin = Join-Path $ProjectDir $nomFichier
    $valeurs = Lire-EnvFichier $chemin
    foreach ($cle in @("DATABASE_URL", "POSTGRES_URL", "PG_URL")) {
      if ($valeurs.ContainsKey($cle) -and $valeurs[$cle]) { $url = $valeurs[$cle]; $sourceConfig = $nomFichier + " (" + $cle + ")"; break }
    }
    if ($url) { break }
    if ($valeurs.ContainsKey("PGDATABASE") -and $valeurs["PGDATABASE"]) {
      if (-not $env:PGDATABASE) { $env:PGDATABASE = $valeurs["PGDATABASE"] }
      if ($valeurs.ContainsKey("PGUSER") -and -not $env:PGUSER) { $env:PGUSER = $valeurs["PGUSER"] }
      if ($valeurs.ContainsKey("PGHOST") -and -not $env:PGHOST) { $env:PGHOST = $valeurs["PGHOST"] }
      if ($valeurs.ContainsKey("PGPORT") -and -not $env:PGPORT) { $env:PGPORT = $valeurs["PGPORT"] }
      if ($valeurs.ContainsKey("PGPASSWORD") -and -not $env:PGPASSWORD) { $env:PGPASSWORD = $valeurs["PGPASSWORD"] }
      $sourceConfig = $nomFichier + " (PG*)"
      break
    }
  }
}

if ($url) {
  $brut = $url.Trim()
  # La chaine de connexion explicite gagne sur les variables PG* de la session :
  # sinon un PGPORT oublie dans le terminal ferait mesurer une autre base en silence.
  if ($brut -match "^(postgres|postgresql)://([^:]+):([^@]*)@([^:/]+):(\d+)/([^?]*)(\?.*)?$") {
    $env:PGUSER = $Matches[2]
    if ($Matches[3]) { $env:PGPASSWORD = [uri]::UnescapeDataString($Matches[3]) }
    $env:PGHOST = $Matches[4]
    $env:PGPORT = $Matches[5]
    $env:PGDATABASE = $Matches[6]
  } elseif ($brut -match "^(postgres|postgresql)://([^@]+)@([^:/]+):(\d+)/([^?]*)(\?.*)?$") {
    $env:PGUSER = $Matches[2]
    $env:PGHOST = $Matches[3]
    $env:PGPORT = $Matches[4]
    $env:PGDATABASE = $Matches[5]
  } else {
    Echec 10 "La chaine de connexion trouvee n'a pas un format reconnu." ("Source : " + $sourceConfig)
  }
}

if (-not $env:PGDATABASE) {
  Echec 10 "Aucune base de donnees configuree n'a ete trouvee." "Renseignez DATABASE_URL dans .env.local, ou passez -DatabaseUrl."
}
if (-not $env:PGHOST) { $env:PGHOST = "localhost" }
if (-not $env:PGPORT) { $env:PGPORT = "5432" }
if (-not $env:PGUSER) { $env:PGUSER = "postgres" }
$env:PGCLIENTENCODING = "UTF8"

$script:PsqlArgs = @("-X", "-q", "-A", "-t", "-F", "|")

function Sql {
  param([string]$Requete)
  $sortie = & $script:psql @($script:PsqlArgs) -c $Requete 2>&1
  if ($LASTEXITCODE -ne 0) {
    Echec 14 "Requete en echec." (($sortie | Out-String).Trim())
  }
  return ($sortie | Out-String).Trim()
}

function SqlTest {
  param([string]$Requete)
  $sortie = & $script:psql @($script:PsqlArgs) -c $Requete 2>&1
  if ($LASTEXITCODE -ne 0) { return $null }
  return ($sortie | Out-String).Trim()
}

$versionServeur = SqlTest "select version()"
if (-not $versionServeur) {
  Echec 10 "Connexion a la base impossible." ("Hote " + $env:PGHOST + ":" + $env:PGPORT + ", base " + $env:PGDATABASE + ", utilisateur " + $env:PGUSER + ". Le mot de passe n'est jamais affiche.")
}
$versionDump = (& $outils["pg_dump"] --version 2>&1 | Out-String).Trim()
$tailleBase = SqlTest "select pg_size_pretty(pg_database_size(current_database()))"
$nomBaseReel = SqlTest "select current_database()"

Ecrire ("  Base mesuree    : " + $nomBaseReel + " @ " + $env:PGHOST + ":" + $env:PGPORT + " (utilisateur " + $env:PGUSER + ")")
Ecrire ("  Configuration   : " + $sourceConfig)
Ecrire ("  Mot de passe    : " + $(if ($env:PGPASSWORD) { "renseigne, jamais affiche" } else { "absent (trou d'authentification Windows ou .pgpass)" }))
Ecrire ("  Taille de la base : " + $tailleBase)
Ecrire ("  psql            : " + $script:psql)
Ecrire ("  pg_dump         : " + $versionDump)
Ecrire ""

# --- comparaison client / serveur ------------------------------------------
$versionServeurCourte = "inconnue"
if ($versionServeur -match "PostgreSQL (\d+)\.(\d+)") { $versionServeurCourte = $Matches[1] + "." + $Matches[2] }
$versionClientCourte = "inconnue"
if ($versionDump -match "(\d+)\.(\d+)") { $versionClientCourte = $Matches[1] + "." + $Matches[2] }
if ($versionClientCourte -ne "inconnue" -and $versionServeurCourte -ne "inconnue") {
  $majeurClient = [int](($versionClientCourte -split "\.")[0])
  $majeurServeur = [int](($versionServeurCourte -split "\.")[0])
  if ($majeurClient -lt $majeurServeur) {
    Alerte ("pg_dump " + $versionClientCourte + " est plus ancien que le serveur " + $versionServeurCourte + ". Utilisez le pg_dump de la meme version majeure que le serveur, sinon la sauvegarde peut etre refusee ou incomplete.")
  }
}

# ---------------------------------------------------------------------------
# 1. Sauvegarde des sources, verifiee
# ---------------------------------------------------------------------------
Ecrire "  == 1. sauvegarde des sources =="
$dossierSource = Join-Path $dossierRun "source"
New-Item -ItemType Directory -Path $dossierSource -Force | Out-Null
$exclus = @("node_modules", ".next", ".turbo", ".git", "coverage", "dist", "out", ".venv", "__pycache__", ".vercel")
# Parcours manuel : enumerer node_modules puis filtrer couterait des minutes sur
# Windows. On ecarte les dossiers exclus AVANT d'y descendre.
$fichiers = New-Object System.Collections.ArrayList
$pile = New-Object System.Collections.Stack
$pile.Push($cheminCompletProjet)
while ($pile.Count -gt 0) {
  $dossier = $pile.Pop()
  try {
    foreach ($cheminFichier in [System.IO.Directory]::EnumerateFiles($dossier)) {
      [void]$fichiers.Add((New-Object System.IO.FileInfo($cheminFichier)))
    }
    foreach ($sousDossier in [System.IO.Directory]::EnumerateDirectories($dossier)) {
      $nomDossier = [System.IO.Path]::GetFileName($sousDossier)
      if ($exclus -contains $nomDossier) { continue }
      $pile.Push($sousDossier)
    }
  } catch {
    Alerte ("Dossier illisible, ignore : " + $dossier)
  }
}

$manifeste = New-Object System.Collections.ArrayList
$octets = 0
foreach ($f in $fichiers) {
  $rel = $f.FullName.Substring($cheminCompletProjet.Length).TrimStart("\", "/")
  $dest = Join-Path $dossierSource $rel
  $dossierDest = Split-Path -Parent $dest
  if (-not (Test-Path -LiteralPath $dossierDest)) { New-Item -ItemType Directory -Path $dossierDest -Force | Out-Null }
  Copy-Item -LiteralPath $f.FullName -Destination $dest -Force
  $h = (Get-FileHash -LiteralPath $dest -Algorithm SHA256).Hash
  $octets += $f.Length
  [void]$manifeste.Add(($rel + "|" + $h + "|" + $f.Length))
}
[System.IO.File]::WriteAllLines((Join-Path $dossierRun "source-manifeste.csv"), $manifeste, (New-Object System.Text.UTF8Encoding($false)))

$verifies = 0
$ecarts = New-Object System.Collections.ArrayList
foreach ($ligne in $manifeste) {
  $parts = $ligne.Split("|")
  $cheminCopie = Join-Path $dossierSource $parts[0]
  if (-not (Test-Path -LiteralPath $cheminCopie)) { [void]$ecarts.Add($parts[0] + " (absent apres copie)"); continue }
  $h2 = (Get-FileHash -LiteralPath $cheminCopie -Algorithm SHA256).Hash
  if ($h2 -ne $parts[1]) { [void]$ecarts.Add($parts[0] + " (empreinte differente)") } else { $verifies += 1 }
}
$hashManifeste = (Get-FileHash -LiteralPath (Join-Path $dossierRun "source-manifeste.csv") -Algorithm SHA256).Hash

Ecrire ("    fichiers copies : " + $manifeste.Count + " (" + [math]::Round($octets / 1MB, 1) + " Mo)")
Ecrire ("    empreintes verifiees : " + $verifies + " / " + $manifeste.Count)
if ($ecarts.Count -gt 0) {
  Echec 11 ("La sauvegarde des sources n'est pas verifiee : " + $ecarts.Count + " fichier(s) divergent.") (($ecarts | Select-Object -First 5) -join " ; ")
}
Ecrire ("    manifeste : " + $hashManifeste.Substring(0, 16) + " ...") "Green"

$git = Get-Command git -ErrorAction SilentlyContinue
$commit = ""
if ($git -and (Test-Path -LiteralPath (Join-Path $ProjectDir ".git"))) {
  Push-Location -LiteralPath $ProjectDir
  try { $commit = (& git rev-parse HEAD 2>$null | Out-String).Trim() } catch { $commit = "" } finally { Pop-Location }
}

# ---------------------------------------------------------------------------
# 2. Sauvegarde de la base, verifiee
# ---------------------------------------------------------------------------
Ecrire ""
Ecrire "  == 2. sauvegarde de la base =="
$fichierDump = Join-Path $dossierRun ("base-" + $nomBaseReel + "-" + $script:Stamp + ".dump")
$dumpSortie = & $outils["pg_dump"] --format=custom --compress=6 --file=$fichierDump 2>&1
$codeDump = $LASTEXITCODE
if ($codeDump -ne 0 -or -not (Test-Path -LiteralPath $fichierDump)) {
  Echec 12 "pg_dump a echoue : la sauvegarde de la base n'existe pas." (($dumpSortie | Out-String).Trim())
}
$tailleDump = (Get-Item -LiteralPath $fichierDump).Length
if ($tailleDump -lt 1024) {
  Echec 12 ("La sauvegarde fait " + $tailleDump + " octets : elle est vide ou tronquee.")
}
$listeDump = & $outils["pg_restore"] --list $fichierDump 2>&1
if ($LASTEXITCODE -ne 0) {
  Echec 12 "pg_restore ne sait pas lire la sauvegarde : elle est inutilisable." (($listeDump | Out-String).Trim())
}
$entrees = ($listeDump | Where-Object { $_ -match ";" }).Count
if ($entrees -lt 10) {
  Echec 12 ("La sauvegarde ne contient que " + $entrees + " objet(s) : ce n'est pas une base.")
}
$hashDump = (Get-FileHash -LiteralPath $fichierDump -Algorithm SHA256).Hash
Ecrire ("    fichier  : " + (Split-Path -Leaf $fichierDump))
Ecrire ("    taille   : " + [math]::Round($tailleDump / 1MB, 1) + " Mo, " + $entrees + " objets listes")
Ecrire ("    empreinte: " + $hashDump.Substring(0, 16) + " ...") "Green"

# ---------------------------------------------------------------------------
# 3. Restauration isolee, verifiee
# ---------------------------------------------------------------------------
Ecrire ""
Ecrire "  == 3. restauration dans une base isolee =="
$baseTest = ("m0_restore_" + $script:Stamp).ToLowerInvariant() -replace "[^a-z0-9_]", "_"
if ($baseTest.Length -gt 60) { $baseTest = $baseTest.Substring(0, 60) }

$creation = & $outils["createdb"] --template=template0 $baseTest 2>&1
if ($LASTEXITCODE -ne 0) {
  Echec 13 ("Impossible de creer la base isolee " + $baseTest + ".") ((($creation | Out-String).Trim()) + " -- le test de restauration est la seule preuve de retour arriere : sans lui, M0 s'arrete. Verifiez le droit CREATEDB de l'utilisateur " + $env:PGUSER + ".")
}

$restauration = & $outils["pg_restore"] --dbname=$baseTest --no-owner --no-privileges --exit-on-error $fichierDump 2>&1
$codeRestau = $LASTEXITCODE
if ($codeRestau -ne 0) {
  & $outils["dropdb"] --if-exists $baseTest 2>&1 | Out-Null
  Echec 13 "La restauration isolee a echoue : la sauvegarde ne prouve aucun retour arriere." (($restauration | Out-String).Trim())
}

$compteSource = Sql "select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname = 'public'"
$compteTest = (& $script:psql @($script:PsqlArgs) -c ("select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname = 'public'") --dbname=$baseTest 2>&1 | Out-String).Trim()
if ($compteSource -ne $compteTest) {
  & $outils["dropdb"] --if-exists $baseTest 2>&1 | Out-Null
  Echec 13 ("La base restauree n'a pas le meme nombre de tables : " + $compteTest + " au lieu de " + $compteSource + ".")
}

# Comparaison ligne par ligne, table par table
$requeteComptes = "select c.relname, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', c.relname), false, true, '')))[1]::text::bigint as n from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' and n.nspname = 'public' order by 1"
$lignesSource = (Sql $requeteComptes) -split "`r?`n"
$lignesTest = (& $script:psql @($script:PsqlArgs) -c $requeteComptes --dbname=$baseTest 2>&1 | Out-String).Trim() -split "`r?`n"
$divergences = New-Object System.Collections.ArrayList
$indexTest = @{}
foreach ($l in $lignesTest) { if ($l -match "^([^|]+)\|(\d+)$") { $indexTest[$Matches[1]] = [int64]$Matches[2] } }
$totalLignes = [int64]0
foreach ($l in $lignesSource) {
  if ($l -match "^([^|]+)\|(\d+)$") {
    $nom = $Matches[1]
    $n = [int64]$Matches[2]
    $totalLignes += $n
    if (-not $indexTest.ContainsKey($nom)) { [void]$divergences.Add($nom + " absente de la base restauree") }
    elseif ($indexTest[$nom] -ne $n) { [void]$divergences.Add($nom + " : " + $indexTest[$nom] + " lignes restaurees au lieu de " + $n) }
  }
}
if ($divergences.Count -gt 0) {
  & $outils["dropdb"] --if-exists $baseTest 2>&1 | Out-Null
  Echec 13 ("La restauration ne restitue pas les donnees a l'identique : " + $divergences.Count + " divergence(s).") (($divergences | Select-Object -First 5) -join " ; ")
}

Ecrire ("    base isolee : " + $baseTest)
Ecrire ("    tables      : " + $compteSource + " de part et d'autre")
Ecrire ("    lignes      : " + $totalLignes + " verifiees, aucune divergence") "Green"

if ($GarderBaseTest) {
  Ecrire ("    conservee   : " + $baseTest + " (option -GarderBaseTest)")
} else {
  $drop = & $outils["dropdb"] --if-exists $baseTest 2>&1
  if ($LASTEXITCODE -ne 0) { Alerte ("La base de test " + $baseTest + " n'a pas pu etre supprimee : " + (($drop | Out-String).Trim())) }
}

# ---------------------------------------------------------------------------
# 4. Inventaire et mesures
# ---------------------------------------------------------------------------
Ecrire ""
Ecrire "  == 4. inventaire de la base =="
$lignesTables = @()
foreach ($l in $lignesSource) { if ($l -match "^([^|]+)\|(\d+)$") { $lignesTables += ,@($Matches[1], [int64]$Matches[2]) } }

foreach ($t in $lignesTables) {
  [void]$script:CsvTables.Add(($t[0] + "|" + $t[1]))
}
[System.IO.File]::WriteAllLines((Join-Path $dossierRun "comptes-par-table.csv"), @("table;lignes") + ($script:CsvTables | ForEach-Object { $_ -replace "\|", ";" }), (New-Object System.Text.UTF8Encoding($false)))

$nbTables = $lignesTables.Count
$nbColonnes = Sql "select count(*) from information_schema.columns where table_schema = 'public'"
$nbCles = Sql "select count(*) from pg_constraint c join pg_namespace n on n.oid = c.connamespace where n.nspname = 'public'"
$nbIndex = Sql "select count(*) from pg_indexes where schemaname = 'public'"
$nbSequences = Sql "select count(*) from information_schema.sequences where sequence_schema = 'public'"
Ecrire ("    tables : " + $nbTables + " | colonnes : " + $nbColonnes + " | contraintes : " + $nbCles + " | index : " + $nbIndex + " | sequences : " + $nbSequences)

# --- ORM, migrations, base : trois sources a confronter --------------------
$tablesOrm = New-Object System.Collections.ArrayList
$fichierSchema = Join-Path $ProjectDir "src\db\schema.ts"
if (-not (Test-Path -LiteralPath $fichierSchema)) { $fichierSchema = Join-Path $ProjectDir "src/db/schema.ts" }
if (Test-Path -LiteralPath $fichierSchema) {
  $contenuSchema = [System.IO.File]::ReadAllText($fichierSchema)
  foreach ($m in [regex]::Matches($contenuSchema, 'pgTable\(\s*"([a-z0-9_]+)"')) { [void]$tablesOrm.Add($m.Groups[1].Value) }
}
$nomsBase = @{}
foreach ($t in $lignesTables) { $nomsBase[$t[0]] = $t[1] }
$dansOrmPasBase = @($tablesOrm | Where-Object { -not $nomsBase.ContainsKey($_) } | Sort-Object)
$dansBasePasOrm = @($nomsBase.Keys | Where-Object { $tablesOrm -notcontains $_ } | Sort-Object)

Ecrire ("    tables declarees dans le schema Drizzle : " + $tablesOrm.Count)
if ($dansOrmPasBase.Count -gt 0) { Alerte ("Tables declarees dans le code mais ABSENTES de la base : " + ($dansOrmPasBase -join ", ")) }
if ($dansBasePasOrm.Count -gt 0) { Ecrire ("    tables en base hors schema Drizzle : " + $dansBasePasOrm.Count) }

# --- infrastructure plateforme V3 -----------------------------------------
$tablesPlateforme = @("platform_users", "platform_sessions", "schools", "school_memberships", "school_settings", "migration_identity_map")
$lignesPlateforme = New-Object System.Collections.ArrayList
foreach ($tp in $tablesPlateforme) {
  $existe = SqlTest ("select to_regclass(" + [char]39 + "public." + $tp + [char]39 + ") is not null")
  if ($existe -eq "t") {
    $n = Sql ("select count(*) from public." + $tp)
    $cols = Sql ("select count(*) from information_schema.columns where table_schema = 'public' and table_name = " + [char]39 + $tp + [char]39)
    [void]$lignesPlateforme.Add("| ``" + $tp + "`` | presente | " + $n + " | " + $cols + " |")
    $nomsBase[$tp] = $n
  } else {
    [void]$lignesPlateforme.Add("| ``" + $tp + "`` | **absente** | - | - |")
  }
}

# --- historique des migrations -------------------------------------------
$dossierDrizzle = Join-Path $ProjectDir "drizzle"
$fichiersMigration = @()
if (Test-Path -LiteralPath $dossierDrizzle) {
  $fichiersMigration = @(Get-ChildItem -LiteralPath $dossierDrizzle -File -Filter "*.sql" | Where-Object { $_.Name -notlike "*.down.sql" } | Sort-Object Name | ForEach-Object { $_.Name })
}
# Le journal reel de cette application est `schema_migrations` (migration 0029),
# pas `migrations_ledger` : la premiere version de ce script cherchait le mauvais
# nom et annoncait "0 journalisee". On essaie le vrai nom, puis le repli.
$appliquees = @()
$journalNom = "aucun"
$preuvesJournal = "-"
if ((SqlTest "select to_regclass('public.schema_migrations') is not null") -eq "t") {
  $journalNom = "schema_migrations"
  $sortieLedger = SqlTest "select version from public.schema_migrations order by version"
  if ($sortieLedger) { $appliquees = @($sortieLedger -split "`r?`n" | Where-Object { $_ }) }
  $preuvesJournal = SqlTest "select coalesce(string_agg(preuve || '=' || n, ', '), '-') from (select preuve, count(*) as n from public.schema_migrations group by preuve order by 1) t"
} elseif ((SqlTest "select to_regclass('public.migrations_ledger') is not null") -eq "t") {
  $journalNom = "migrations_ledger"
  $sortieLedger = SqlTest "select filename from public.migrations_ledger order by id"
  if ($sortieLedger) { $appliquees = @($sortieLedger -split "`r?`n" | Where-Object { $_ }) }
}
$nonAppliquees = @($fichiersMigration | Where-Object { $appliquees -notcontains $_ })
Ecrire ("    fichiers de migration : " + $fichiersMigration.Count + " | journal (" + $journalNom + ") : " + $appliquees.Count + " | non journalises : " + $nonAppliquees.Count)
if ($nonAppliquees.Count -gt 0) { Ecrire ("    non journalisees : " + (($nonAppliquees | Select-Object -First 8) -join ", ") + $(if ($nonAppliquees.Count -gt 8) { ", ..." } else { "" })) }

# --- references molles : colonnes _id sans cle etrangere -------------------
$requeteMolles = "select c.table_name, c.column_name from information_schema.columns c where c.table_schema = 'public' and c.column_name like '%_id' and not exists (select 1 from information_schema.table_constraints tc join information_schema.key_column_usage kcu on kcu.constraint_name = tc.constraint_name and kcu.table_schema = tc.table_schema where tc.constraint_type = 'FOREIGN KEY' and tc.table_schema = 'public' and tc.table_name = c.table_name and kcu.column_name = c.column_name) order by 1, 2"
$molles = SqlTest $requeteMolles
$nbMolles = 0
if ($molles) { $nbMolles = @($molles -split "`r?`n" | Where-Object { $_ }).Count }
Ecrire ("    colonnes *_id sans cle etrangere (references non garanties) : " + $nbMolles)

# --- formats d'empreintes de mot de passe, sans jamais lire une empreinte --
function Formats {
  param([string]$Table)
  $existe = SqlTest ("select to_regclass('public." + $Table + "') is not null")
  if ($existe -ne "t") { return @() }
  $aColonne = SqlTest ("select count(*) from information_schema.columns where table_schema = 'public' and table_name = '" + $Table + "' and column_name = 'password_hash'")
  if ($aColonne -eq "0") { return @() }
  $q = "select case when password_hash ~ '^[0-9a-f]{32}:[0-9a-f]{128}$' then 'scrypt V5 (salt:hash)' when password_hash ~ '^\`$2[aby]\`$' then 'bcrypt' when password_hash ~ '^[0-9a-f]{32}$' then 'md5 sans sel' when password_hash ~ '^[0-9a-f]{64}$' then 'sha256 sans sel' when password_hash is null or password_hash = '' then 'vide' else 'format inconnu' end as fmt, count(*) from public." + $Table + " group by 1 order by 2 desc"
  $res = SqlTest $q
  if (-not $res) { return @() }
  return @($res -split "`r?`n" | Where-Object { $_ })
}

$formatUsers = Formats "users"
$formatAq = Formats "aq_users"
$formatPlatform = Formats "platform_users"

$comptesFormatInconnu = @()
foreach ($paire in @(@("users", $formatUsers), @("aq_users", $formatAq), @("platform_users", $formatPlatform))) {
  foreach ($l in $paire[1]) {
    if ($l.StartsWith("format inconnu|") -or $l.StartsWith("vide|")) {
      $res = SqlTest ("select id || ' ; ' || coalesce(email, '(sans adresse)') from public." + $paire[0] + " where not (password_hash ~ '^[0-9a-f]{32}:[0-9a-f]{128}$') order by id")
      if ($res) {
        foreach ($ligneCompte in ($res -split "`r?`n")) {
          if ($ligneCompte) { $comptesFormatInconnu += ($paire[0] + " : compte " + $ligneCompte) }
        }
      }
    }
  }
}

$lignesFormats = New-Object System.Collections.ArrayList
foreach ($paire in @(@("users", $formatUsers), @("aq_users", $formatAq), @("platform_users", $formatPlatform))) {
  $nomTable = $paire[0]
  $liste = $paire[1]
  if ($liste.Count -eq 0) {
    [void]$lignesFormats.Add("| ``" + $nomTable + "`` | table absente ou sans colonne | - |")
    continue
  }
  foreach ($l in $liste) {
    $p = $l.Split("|")
    [void]$lignesFormats.Add("| ``" + $nomTable + "`` | " + $p[0] + " | " + $p[1] + " |")
  }
}

# --- doublons d'identite ---------------------------------------------------
$doublonsEmail = @()
$doublonsTel = @()
$existeUsers = (SqlTest "select to_regclass('public.users') is not null") -eq "t"
$existeAq = (SqlTest "select to_regclass('public.aq_users') is not null") -eq "t"
if ($existeUsers -and $existeAq) {
  $q = "select lower(btrim(email)) as e from public.users where email is not null and btrim(email) <> '' intersect select lower(btrim(email)) from public.aq_users where email is not null and btrim(email) <> '' order by 1"
  $res = SqlTest $q
  if ($res) { $doublonsEmail = @($res -split "`r?`n" | Where-Object { $_ }) }
  $qTel = "select regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') as t from public.users where coalesce(phone,'') <> '' intersect select regexp_replace(coalesce(phone,''), '[^0-9]', '', 'g') from public.aq_users where coalesce(phone,'') <> '' order by 1"
  $resTel = SqlTest $qTel
  if ($resTel) { $doublonsTel = @($resTel -split "`r?`n" | Where-Object { $_ -and $_.Length -ge 6 }) }
}

# --- references molles orphelines connues ---------------------------------
$orphelins = New-Object System.Collections.ArrayList
$controles = @(
  @("family_guardians", "aq_user_id", "aq_users"),
  @("family_guardians", "user_id", "users"),
  @("roles", "updated_by", "users")
)
foreach ($c in $controles) {
  $t = $c[0]; $col = $c[1]; $cible = $c[2]
  $okT = (SqlTest ("select to_regclass('public." + $t + "') is not null")) -eq "t"
  $okC = (SqlTest ("select to_regclass('public." + $cible + "') is not null")) -eq "t"
  $okCol = (SqlTest ("select count(*) from information_schema.columns where table_schema='public' and table_name='" + $t + "' and column_name='" + $col + "'")) -ne "0"
  if ($okT -and $okC -and $okCol) {
    $n = SqlTest ("select count(*) from public." + $t + " s where s." + $col + " is not null and not exists (select 1 from public." + $cible + " x where x.id = s." + $col + ")")
    if ($n -and $n -ne "0") { [void]$orphelins.Add($t + "." + $col + " -> " + $cible + " : " + $n + " reference(s) orpheline(s)") }
  }
}

# --- finances : totaux bruts, sans conversion d'unite ----------------------
$tablesFinance = @(
  @("payments", "amount"),
  @("expenses", "amount"),
  @("aq_tuition_payments", "amount"),
  @("aq_school_expenses", "amount"),
  @("family_adjustments", "amount_cents"),
  @("school_other_income", "amount"),
  @("teacher_payroll", "amount")
)
$lignesFinance = New-Object System.Collections.ArrayList
foreach ($tf in $tablesFinance) {
  $t = $tf[0]; $col = $tf[1]
  if ((SqlTest ("select to_regclass('public." + $t + "') is not null")) -ne "t") { continue }
  if ((SqlTest ("select count(*) from information_schema.columns where table_schema='public' and table_name='" + $t + "' and column_name='" + $col + "'")) -eq "0") { continue }
  $typeCol = SqlTest ("select data_type from information_schema.columns where table_schema='public' and table_name='" + $t + "' and column_name='" + $col + "'")
  $aggregat = SqlTest ("select count(*) || '|' || coalesce(sum(" + $col + "),0) from public." + $t)
  if ($aggregat) {
    $p = $aggregat.Split("|")
    [void]$lignesFinance.Add("| ``" + $t + "`` | " + $typeCol + " | " + $p[0] + " | " + $p[1] + " |")
  }
}

# --- roles et sessions -----------------------------------------------------
$lignesRoles = New-Object System.Collections.ArrayList
if ((SqlTest "select to_regclass('public.roles') is not null") -eq "t") {
  $res = SqlTest "select school || '|' || role_key || '|' || coalesce(configured,false)::text || '|' || (select count(*) from public.role_permissions rp where rp.school = r.school and rp.role_key = r.role_key) from public.roles r order by school, role_key"
  if ($res) { foreach ($l in ($res -split "`r?`n")) { if ($l) { [void]$lignesRoles.Add($l) } } }
}
$sessionsActives = "-"
if ((SqlTest "select to_regclass('public.sessions') is not null") -eq "t") {
  $sessionsActives = (SqlTest "select count(*) filter (where expires_at > now()) || '/' || count(*) from public.sessions")
}
$sessionsAq = "-"
if ((SqlTest "select to_regclass('public.aq_sessions') is not null") -eq "t") {
  $sessionsAq = (SqlTest "select count(*) filter (where expires_at > now()) || '/' || count(*) from public.aq_sessions")
}

# --- modules pedagogiques et leurs dependances de donnees -----------------
$modules = @(
  @("Tajwid", @("tajweed_categories", "tajweed_levels", "tajweed_rules", "tajweed_lessons", "tajweed_quizzes", "tajweed_quiz_items", "tajweed_student_levels", "tajweed_quiz_assignments", "aq_quiz_attempts", "aq_quiz_sessions")),
  @("Nourania", @("nourania_progress", "nourania_results", "nourania_games", "nourania_assignments", "nourania_audio", "nourania_reviews", "nourania_mastery", "nourania_competitions")),
  @("Jeux du Coran", @("qg_sessions", "qg_player_profiles", "qg_questions", "qg_topics", "qg_assignments", "qg_settings", "qg_custom_games", "qg_topic_mastery", "qg_live_rooms")),
  @("Studio Coran", @("studio_assessments", "studio_assessment_findings", "recordings", "ot_studio_takes", "ot_studio_settings", "ot_studio_errors", "aq_studio_takes", "aq_studio_settings", "aq_studio_errors")),
  @("Hifz / Morajaa", @("hifz_week_plans", "hifz_week_sessions", "memorizations", "revisions", "daily_goals")),
  @("Presence", @("attendance", "attendance_justifications", "aq_attendance", "aq_attendance_justifications")),
  @("Familles", @("families", "family_guardians", "family_guardian_students", "family_discount_rules", "family_adjustments", "family_merges")),
  @("Finances", @("payments", "expenses", "aq_tuition_payments", "aq_school_expenses", "school_finance_documents", "school_other_income", "payroll_reminders", "payment_reminders")),
  @("Groupes", @("classes", "aq_halaqas", "aq_halaqa_teachers", "student_enrollments", "aq_enrollments", "teacher_replacements")),
  @("Comptes et roles", @("users", "aq_users", "sessions", "aq_sessions", "roles", "role_permissions", "school_audit_log"))
)
$lignesModules = New-Object System.Collections.ArrayList
$compteModules = @{}
$clesModules = @("tajwid", "nourania", "jeux", "studio", "hifz", "presence", "familles", "finances", "groupes", "comptes")
$indiceModule = 0
foreach ($mod in $modules) {
  $nom = $clesModules[$indiceModule]
  $indiceModule += 1
  $presentes = 0
  $lignesMod = [int64]0
  $detail = New-Object System.Collections.ArrayList
  foreach ($t in $mod[1]) {
    if ($nomsBase.ContainsKey($t)) {
      $presentes += 1
      $lignesMod += $nomsBase[$t]
      [void]$detail.Add($t + "=" + $nomsBase[$t])
    }
  }
  [void]$lignesModules.Add("| " + $nom + " | " + $presentes + " / " + $mod[1].Count + " | " + $lignesMod + " |")
  $compteModules[$nom] = [string]$presentes + " / " + [string]$mod[1].Count + " | " + [string]$lignesMod
}

# ---------------------------------------------------------------------------
# 5. Validation applicative de reference
# ---------------------------------------------------------------------------
Ecrire ""
Ecrire "  == 5. validation applicative =="
$validationTexte = "Non executee."
$validationOk = $true
$nodeModules = Join-Path $ProjectDir "node_modules"
if ($SansTests) {
  $validationTexte = "Non executee : option -SansTests."
  Ecrire "    non demandee (-SansTests)"
} elseif (-not (Test-Path -LiteralPath $nodeModules)) {
  $validationTexte = "Non executee : node_modules absent."
  Alerte "node_modules absent : la validation applicative n'a pas pu tourner."
  Ecrire "    impossible : node_modules absent"
} else {
  Push-Location -LiteralPath $ProjectDir
  try {
    $ancien = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $ancienNoColor = $env:NO_COLOR
    $env:NO_COLOR = "1"
    $sortie = & npx vitest run --config vitest.unit.config.ts 2>&1 | Out-String
    $env:NO_COLOR = $ancienNoColor
    $ErrorActionPreference = $ancien
  } finally {
    Pop-Location
  }
  if (-not $sortie) { $sortie = "" }
  $sortie = ($sortie -replace ([char]27 + "\[[0-9;]*[A-Za-z]"), "")
  $ligne = ($sortie -split "`r?`n" | Where-Object { $_ -cmatch "^\s*Tests\s+\d+" } | Select-Object -Last 1)
  if ($ligne) {
    $validationTexte = $ligne.Trim()
    if ($ligne -cmatch "\d+ failed") { $validationOk = $false }
    Ecrire ("    " + $ligne.Trim()) $(if ($validationOk) { "Green" } else { "Red" })
  } else {
    $validationTexte = "Sortie de vitest illisible."
    Alerte "La sortie de vitest n'a pas pu etre lue : la validation de reference n'est pas etablie."
    Ecrire "    sortie illisible"
  }
}

# ---------------------------------------------------------------------------
# 6. Rapports
# ---------------------------------------------------------------------------
Ecrire ""
Ecrire "  == 6. rapports =="

$valeurs = @{}
$valeurs["@@DATE@@"] = (Get-Date -Format "yyyy-MM-dd HH:mm")
$valeurs["@@PROJET@@"] = $ProjectDir
$valeurs["@@BASE@@"] = $nomBaseReel
$valeurs["@@HOTE@@"] = $env:PGHOST + ":" + $env:PGPORT
$valeurs["@@UTILISATEUR@@"] = $env:PGUSER
$valeurs["@@SOURCE_CONFIG@@"] = $sourceConfig
$valeurs["@@NB_FICHIERS_SRC@@"] = [string]$manifeste.Count
$valeurs["@@MO_SRC@@"] = [string][math]::Round($octets / 1MB, 1)
$valeurs["@@VERIF_SRC@@"] = [string]$verifies
$valeurs["@@MANIFESTE@@"] = $hashManifeste
$valeurs["@@FICHIER_DUMP@@"] = (Split-Path -Leaf $fichierDump)
$valeurs["@@MO_DUMP@@"] = [string][math]::Round($tailleDump / 1MB, 1)
$valeurs["@@OBJETS@@"] = [string]$entrees
$valeurs["@@HASH_DUMP@@"] = $hashDump
$valeurs["@@NB_TABLES@@"] = [string]$nbTables
$valeurs["@@TOTAL_LIGNES@@"] = [string]$totalLignes
$valeurs["@@BASE_TEST@@"] = $baseTest
$valeurs["@@NB_COLONNES@@"] = [string]$nbColonnes
$valeurs["@@NB_CONTRAINTES@@"] = [string]$nbCles
$valeurs["@@NB_INDEX@@"] = [string]$nbIndex
$valeurs["@@NB_SEQUENCES@@"] = [string]$nbSequences
$valeurs["@@TAILLE_BASE@@"] = [string]$tailleBase
$valeurs["@@TABLES_ORM@@"] = [string]$tablesOrm.Count
$valeurs["@@MOLLES@@"] = [string]$nbMolles
$valeurs["@@NB_MIGRATIONS@@"] = [string]$fichiersMigration.Count
$valeurs["@@NB_APPLIQUEES@@"] = [string]$appliquees.Count
$valeurs["@@JOURNAL@@"] = $journalNom
$valeurs["@@PREUVES_JOURNAL@@"] = [string]$preuvesJournal
$valeurs["@@LIGNES_EN_BASE@@"] = [string]$totalLignes
$valeurs["@@DOUBLONS_EMAIL@@"] = [string]$doublonsEmail.Count
$valeurs["@@DOUBLONS_TEL@@"] = [string]$doublonsTel.Count
$valeurs["@@ORPHELINS@@"] = [string]$orphelins.Count
$valeurs["@@SESSIONS@@"] = [string]$sessionsActives
$valeurs["@@SESSIONS_AQ@@"] = [string]$sessionsAq
$valeurs["@@VALIDATION@@"] = [string]$validationTexte

# --- listes injectees dans le modele --------------------------------------
$valeurs["@@LISTE_ORM_ABSENTES@@"] = if ($dansOrmPasBase.Count -gt 0) { ($dansOrmPasBase -join ", ") + "." } else { "aucune." }
$valeurHorsOrm = "aucune."
if ($dansBasePasOrm.Count -gt 0) {
  $valeurHorsOrm = "(" + $dansBasePasOrm.Count + ") " + (($dansBasePasOrm | Select-Object -First 30) -join ", ") + $(if ($dansBasePasOrm.Count -gt 30) { ", ..." } else { "" }) + "."
}
$valeurs["@@LISTE_BASE_HORS_ORM@@"] = $valeurHorsOrm
$valeurNonAppliquees = "aucune."
if ($nonAppliquees.Count -gt 0) {
  $valeurNonAppliquees = (($nonAppliquees | Select-Object -First 15) -join ", ") + $(if ($nonAppliquees.Count -gt 15) { " ..." } else { "." })
}
$valeurs["@@LISTE_NON_APPLIQUEES@@"] = $valeurNonAppliquees

$lignesRolesTable = New-Object System.Collections.ArrayList
if ($lignesRoles.Count -eq 0) {
  [void]$lignesRolesTable.Add("| - | - | - | - |")
} else {
  foreach ($l in $lignesRoles) {
    $p = $l.Split("|")
    [void]$lignesRolesTable.Add("| " + $p[0] + " | ``" + $p[1] + "`` | " + $p[2] + " | " + $p[3] + " |")
  }
}
$valeurs["@@LIGNES_PLATEFORME@@"] = ($lignesPlateforme -join "`n")
$valeurs["@@LIGNES_FORMATS@@"] = ($lignesFormats -join "`n")
$valeurs["@@LIGNES_FINANCE@@"] = ($lignesFinance -join "`n")
foreach ($cle in @("tajwid", "nourania", "jeux", "studio", "hifz", "presence", "familles", "finances", "groupes", "comptes")) {
  $jeton = "@@MOD_" + $cle.ToUpperInvariant() + "@@"
  $valeur = "0 / 0 | 0"
  if ($compteModules.ContainsKey($cle)) { $valeur = $compteModules[$cle] }
  $valeurs[$jeton] = $valeur
}

$blocVolume = ""
if ($totalLignes -lt 5000) {
  $blocVolume = "**Volume faible** : " + $totalLignes + " lignes au total, toutes tables confondues. C'est compatible avec une ecole qui demarre, et avec une base de demonstration. **Confirmez qu'il s'agit bien de la base de production avant M2** : une migration repetee sur la mauvaise base ne prouve rien." + "`n`n"
}
$valeurs["@@BLOC_VOLUME@@"] = $blocVolume

$valeurs["@@LIGNES_ROLES@@"] = ($lignesRolesTable -join "`n")

$blocAvertissements = "Aucun."
if ($script:Avertissements.Count -gt 0) {
  $blocAvertissements = (($script:Avertissements | ForEach-Object { "- " + $_ }) -join "`n")
}
$valeurs["@@BLOC_AVERTISSEMENTS@@"] = $blocAvertissements

# --- modele, decode et rempli ---------------------------------------------
$b64Modele = (@"
IyBNMCDigJQgTWVzdXJlIGRlIHLDqWbDqXJlbmNlIGF2YW50IHVuaWZpY2F0aW9uCgoqKkRhdGUqKiA6IEBAREFURUBACioqUHJv
amV0KiogOiBgQEBQUk9KRVRAQGAKKipCYXNlIG1lc3Vyw6llKiogOiBgQEBCQVNFQEBgIHN1ciBgQEBIT1RFQEBgICh1dGlsaXNh
dGV1ciBgQEBVVElMSVNBVEVVUkBAYCkKKipOYXR1cmUqKiA6IGxlY3R1cmUgc2V1bGUuIEF1Y3VuZSBtaWdyYXRpb24gYXBwbGlx
dcOpZSwgYXVjdW4gY29tcHRlIGZ1c2lvbm7DqSwgYXVjdW5lIHRhYmxlIHN1cHByaW3DqWUuCioqQ29uZmlndXJhdGlvbiBsdWUg
ZGVwdWlzKiogOiBAQFNPVVJDRV9DT05GSUdAQAoKLS0tCgojIyAxLiBTYXV2ZWdhcmRlcyBldCByZXN0YXVyYXRpb24KCnwgw4ls
w6ltZW50IHwgUsOpc3VsdGF0IHwKfC0tLXwtLS18CnwgU291cmNlcyBjb3Bpw6llcyB8IEBATkJfRklDSElFUlNfU1JDQEAgZmlj
aGllcnMsIEBATU9fU1JDQEAgTW8gfAp8IEVtcHJlaW50ZXMgZGUgc291cmNlcyB2w6lyaWZpw6llcyB8IEBAVkVSSUZfU1JDQEAg
LyBAQE5CX0ZJQ0hJRVJTX1NSQ0BAIHwKfCBNYW5pZmVzdGUgZGVzIHNvdXJjZXMgfCBgQEBNQU5JRkVTVEVAQGAgfAp8IFNhdXZl
Z2FyZGUgZGUgbGEgYmFzZSB8IGBAQEZJQ0hJRVJfRFVNUEBAYCwgQEBNT19EVU1QQEAgTW8gfAp8IE9iamV0cyBsaXN0w6lzIHBh
ciBgcGdfcmVzdG9yZWAgfCBAQE9CSkVUU0BAIHwKfCBFbXByZWludGUgZGUgbGEgc2F1dmVnYXJkZSB8IGBAQEhBU0hfRFVNUEBA
YCB8CnwgUmVzdGF1cmF0aW9uIGlzb2zDqWUgfCAqKnLDqXVzc2llKiogOiBAQE5CX1RBQkxFU0BAIHRhYmxlcywgQEBUT1RBTF9M
SUdORVNAQCBsaWduZXMgaWRlbnRpcXVlcyB8CgpMZSByZXRvdXIgYXJyacOocmUgZXN0IGRvbmMgKipwcm91dsOpKiogOiBsYSBz
YXV2ZWdhcmRlIHNlIHJlc3RhdXJlLCBldCBlbGxlIHJlc3RpdHVlIGxlcyBtw6ptZXMgZG9ubsOpZXMg4oCUIHRhYmxlIHBhciB0
YWJsZSwgbGlnbmUgcGFyIGxpZ25lLiBFbGxlIGEgw6l0w6kgcmVzdGF1csOpZSBkYW5zIGxhIGJhc2UgaXNvbMOpZSBgQEBCQVNF
X1RFU1RAQGAsIGNvbXBhcsOpZSDDoCBsYSBiYXNlIHNvdXJjZSwgcHVpcyBzdXBwcmltw6llLiBMYSBiYXNlIGRlIHByb2R1Y3Rp
b24gbidhIGphbWFpcyDDqXTDqSDDqWNyaXRlLgoKIyMgMi4gSW52ZW50YWlyZSBkZSBsYSBiYXNlCgp8IE1lc3VyZSB8IFZhbGV1
ciB8CnwtLS18LS0tfAp8IFRhYmxlcyB8IEBATkJfVEFCTEVTQEAgfAp8IENvbG9ubmVzIHwgQEBOQl9DT0xPTk5FU0BAIHwKfCBD
b250cmFpbnRlcyB8IEBATkJfQ09OVFJBSU5URVNAQCB8CnwgSW5kZXggfCBAQE5CX0lOREVYQEAgfAp8IFPDqXF1ZW5jZXMgfCBA
QE5CX1NFUVVFTkNFU0BAIHwKfCBUYWlsbGUgZGUgbGEgYmFzZSB8IEBAVEFJTExFX0JBU0VAQCB8CnwgVGFibGVzIGTDqWNsYXLD
qWVzIGRhbnMgbGUgc2Now6ltYSBEcml6emxlIHwgQEBUQUJMRVNfT1JNQEAgfAp8IENvbG9ubmVzIGAqX2lkYCBzYW5zIGNsw6kg
w6l0cmFuZ8OocmUgfCBAQE1PTExFU0BAIHwKfCBGaWNoaWVycyBkZSBtaWdyYXRpb24gfCBAQE5CX01JR1JBVElPTlNAQCB8Cnwg
TWlncmF0aW9ucyBqb3VybmFsaXPDqWVzIGVuIGJhc2UgKGBAQEpPVVJOQUxAQGApIHwgQEBOQl9BUFBMSVFVRUVTQEAgfAp8IFBy
ZXV2ZXMgcG9ydMOpZXMgcGFyIGxlIGpvdXJuYWwgfCBAQFBSRVVWRVNfSk9VUk5BTEBAIHwKfCBMaWduZXMgZW4gYmFzZSwgdG91
dGVzIHRhYmxlcyB8IEBATElHTkVTX0VOX0JBU0VAQCB8CgoqKlRhYmxlcyBkw6ljbGFyw6llcyBkYW5zIGxlIGNvZGUgbWFpcyBh
YnNlbnRlcyBkZSBsYSBiYXNlKiogOiBAQExJU1RFX09STV9BQlNFTlRFU0BACgpVbmUgdGFibGUgZMOpY2xhcsOpZSBldCBub24g
Y3LDqcOpZSBlc3QgdW4gcGnDqGdlIDogbGUgY29kZSBjb21waWxlLCBsYSByZXF1w6p0ZSDDqWNob3VlIMOgIGwnZXjDqWN1dGlv
bi4KCioqVGFibGVzIHByw6lzZW50ZXMgZW4gYmFzZSBob3JzIGR1IHNjaMOpbWEgRHJpenpsZSoqIDogQEBMSVNURV9CQVNFX0hP
UlNfT1JNQEAKCkMnZXN0IGzDoCBxdWUgdml0IGwnaW5mcmFzdHJ1Y3R1cmUgVjMgOiBlbGxlIGV4aXN0ZSBlbiBiYXNlIGV0IG4n
ZXN0IHBhcyBkYW5zIGwnT1JNLgoKKipNaWdyYXRpb25zIHByw6lzZW50ZXMgZW4gZmljaGllciBtYWlzIG5vbiBqb3VybmFsaXPD
qWVzIGVuIGJhc2UqKiA6IEBATElTVEVfTk9OX0FQUExJUVVFRVNAQAoKVW5lIG1pZ3JhdGlvbiBhcHBsaXF1w6llIMOgIGxhIG1h
aW4gbidlc3QgcGFzIGpvdXJuYWxpc8OpZSwgZXQgcG91cnJhaXQgZG9uYyDDqnRyZSByZWpvdcOpZS4KCkBAQkxPQ19WT0xVTUVA
QExlIGTDqXRhaWwgdGFibGUgcGFyIHRhYmxlIGVzdCBkYW5zIGBjb21wdGVzLXBhci10YWJsZS5jc3ZgLgoKIyMgMy4gSW5mcmFz
dHJ1Y3R1cmUgcGxhdGVmb3JtZSBWMwoKfCBUYWJsZSB8IMOJdGF0IHwgTGlnbmVzIHwgQ29sb25uZXMgfAp8LS0tfC0tLXwtLS18
LS0tfApAQExJR05FU19QTEFURUZPUk1FQEAKCiMjIDQuIElkZW50aXTDqXMgZXQgbW90cyBkZSBwYXNzZQoKfCBUYWJsZSB8IEZv
cm1hdCBkJ2VtcHJlaW50ZSB8IENvbXB0ZXMgfAp8LS0tfC0tLXwtLS18CkBATElHTkVTX0ZPUk1BVFNAQAoKfCBEb3VibG9ucyB8
IE5vbWJyZSB8CnwtLS18LS0tfAp8IEFkcmVzc2VzIHByw6lzZW50ZXMgZGFucyBgdXNlcnNgICoqZXQqKiBgYXFfdXNlcnNgIHwg
QEBET1VCTE9OU19FTUFJTEBAIHwKfCBUw6lsw6lwaG9uZXMgcHLDqXNlbnRzIGRlcyBkZXV4IGPDtHTDqXMgfCBAQERPVUJMT05T
X1RFTEBAIHwKfCBSw6lmw6lyZW5jZXMgbW9sbGVzIG9ycGhlbGluZXMgfCBAQE9SUEhFTElOU0BAIHwKCkxlcyB2YWxldXJzIGVs
bGVzLW3Dqm1lcyBuZSBmaWd1cmVudCAqKmphbWFpcyoqIGljaSA6IGVsbGVzIHNvbnQgZGFucyBsZSByYXBwb3J0IHByaXbDqSwg
w6AgbGlyZSBzdXIgcGxhY2UuCgp8IFNlc3Npb25zIHwgQWN0aXZlcyAvIHRvdGFsIHwKfC0tLXwtLS18CnwgYHNlc3Npb25zYCAo
T3Ryb2phaCkgfCBAQFNFU1NJT05TQEAgfAp8IGBhcV9zZXNzaW9uc2AgKEFobCBBbC1RdXJhbikgfCBAQFNFU1NJT05TX0FRQEAg
fAoKfCDDiWNvbGUgfCBSw7RsZSB8IENvbmZpZ3Vyw6kgfCBEcm9pdHMgfAp8LS0tfC0tLXwtLS18LS0tfApAQExJR05FU19ST0xF
U0BACgojIyA1LiBGaW5hbmNlcyA6IMOpdGF0IGRlIHLDqWbDqXJlbmNlCgpNb250YW50cyBicnV0cywgZGFucyBsJ3VuaXTDqSBk
ZSBsYSBjb2xvbm5lLiBBdWN1bmUgY29udmVyc2lvbiwgYXVjdW4gdG90YWwgY29uc29saWTDqSA6IGMnZXN0IGxhIHLDqWbDqXJl
bmNlIMOgIGxhcXVlbGxlIGNoYXF1ZSBtaWdyYXRpb24gc3VpdmFudGUgc2VyYSBjb21wYXLDqWUuIFNpIHVuZSBzb21tZSBjaGFu
Z2Ugc2FucyBxdSd1bmUgw6ljcml0dXJlIGNvbXB0YWJsZSBsJ2V4cGxpcXVlLCBsYSBtaWdyYXRpb24gZXN0IGZhdXRpdmUuCgp8
IFRhYmxlIHwgVHlwZSB8IExpZ25lcyB8IFNvbW1lIGJydXRlIHwKfC0tLXwtLS18LS0tfC0tLXwKQEBMSUdORVNfRklOQU5DRUBA
CgojIyA2LiBNb2R1bGVzIGV0IGxldXJzIGTDqXBlbmRhbmNlcyBkZSBkb25uw6llcwoKfCBNb2R1bGUgfCBUYWJsZXMgcHLDqXNl
bnRlcyB8IExpZ25lcyB8CnwtLS18LS0tfC0tLXwKfCBUYWp3aWQgKGN1cnJpY3VsdW0sIHF1aXosIHBsYWNlbWVudCkgfCBAQE1P
RF9UQUpXSURAQCB8CnwgTm91cmFuaWEgfCBAQE1PRF9OT1VSQU5JQUBAIHwKfCBKZXV4IGR1IENvcmFuIHwgQEBNT0RfSkVVWEBA
IHwKfCBTdHVkaW8gQ29yYW4gZXQgVGFqd2VlZEZvcm1lciB8IEBATU9EX1NUVURJT0BAIHwKfCBIaWZ6IGV0IE1vcmFqYWEgfCBA
QE1PRF9ISUZaQEAgfAp8IFByw6lzZW5jZSBldCBqdXN0aWZpY2F0aWZzIHwgQEBNT0RfUFJFU0VOQ0VAQCB8CnwgRmFtaWxsZXMg
ZXQgdHV0ZXVycyB8IEBATU9EX0ZBTUlMTEVTQEAgfAp8IEZpbmFuY2VzIHwgQEBNT0RfRklOQU5DRVNAQCB8CnwgR3JvdXBlcyBl
dCBpbnNjcmlwdGlvbnMgfCBAQE1PRF9HUk9VUEVTQEAgfAp8IENvbXB0ZXMsIHLDtGxlcyBldCBzZXNzaW9ucyB8IEBATU9EX0NP
TVBURVNAQCB8CgojIyA3LiBWYWxpZGF0aW9uIGFwcGxpY2F0aXZlIGRlIHLDqWbDqXJlbmNlCgpgQEBWQUxJREFUSU9OQEBgCgpD
J2VzdCBsYSBwaG90b2dyYXBoaWUgZGUgbCfDqXRhdCBkZSBkw6lwYXJ0IDogdG91dGUgcsOpZ3Jlc3Npb24gdWx0w6lyaWV1cmUg
c2UgbWVzdXJlIHBhciByYXBwb3J0IMOgIGNldHRlIGxpZ25lLgoKCiMjIDguIEluZnJhc3RydWN0dXJlIHBsYXRlZm9ybWUgVjMg
4oCUIGNvcnJlY3Rpb24gZGUgbW9uIGF1ZGl0CgoqKkplIG1lIHN1aXMgdHJvbXDDqSwgZXQgaWwgZmF1dCBsZSBkaXJlIGF2YW50
IHRvdXQgbGUgcmVzdGUuKiogTW9uIMOpdHVkZSBhZmZpcm1haXQgcXVlIGBwbGF0Zm9ybV91c2Vyc2AsIGBwbGF0Zm9ybV9zZXNz
aW9uc2AsIGBzY2hvb2xzYCwgYHNjaG9vbF9tZW1iZXJzaGlwc2AsIGBzY2hvb2xfc2V0dGluZ3NgIGV0IGBtaWdyYXRpb25faWRl
bnRpdHlfbWFwYCBuJ2V4aXN0YWllbnQgcGFzLiBDJ8OpdGFpdCB2cmFpIGR1ICoqc2Now6ltYSBEcml6emxlKiogKGBzcmMvZGIv
c2NoZW1hLnRzYCkgZXQgKipmYXV4IGRlIGxhIGJhc2UqKi4KCkxhIHByZXV2ZSBlc3QgZGFucyBsJ2VuLXTDqnRlIGRlIGxhIG1p
Z3JhdGlvbiBgZHJpenpsZS8wMDAxX3Y1X3NjaG9vbF9tYW5hZ2VtZW50LnNxbGAgOgoKPiBEb2VzIE5PVCB0b3VjaCBwbGF0Zm9y
bSBWMyB0YWJsZXMgKGBwbGF0Zm9ybV91c2Vyc2AsIGBzY2hvb2xzYCwgYHNjaG9vbF9tZW1iZXJzaGlwc2AsIGBwbGF0Zm9ybV9z
ZXNzaW9uc2AsIGBzY2hvb2xfc2V0dGluZ3NgLCBgbWlncmF0aW9uX2lkZW50aXR5X21hcGApICoqd2hpY2ggbGl2ZSBvdXRzaWRl
IGBzcmMvZGIvc2NoZW1hLnRzYCoqLgoKQ2VzIHRhYmxlcyBzb250IGRvbmMgY3LDqcOpZXMgcGFyIGxhIHBsYXRlZm9ybWUgVjMs
IGhvcnMgT1JNLCBldCBsZSBjb2RlIHF1aSBsZXMgaW50ZXJyb2dlIG4nZXN0ICoqcGFzKiogZHUgY29kZSBtb3J0IDoKCnwgw4ls
w6ltZW50IHwgw4l0YXQgcsOpZWwgfAp8LS0tfC0tLXwKfCBgc3JjL2xpYi9wbGF0Zm9ybS9zZXNzaW9uLnRzYCB8IDU0IGxpZ25l
cywgc2Vzc2lvbnMgYXZlYyBqZXRvbiAqKmhhY2jDqSBlbiBTSEEtMjU2KiosIGNvb2tpZSBgcGxhdGZvcm1fc2Vzc2lvbmAgfAp8
IGBzcmMvYXBwL2FwaS9wbGF0Zm9ybS9sb2dpbi9yb3V0ZS50c2AgfCByb3V0ZSBkZSBjb25uZXhpb24gKipyw6llbGxlKiosIGF2
ZWMgbGltaXRhdGlvbiBkZSBkw6liaXQgfAp8IGBzcmMvYXBwL3BvcnRhbC9wYWdlLnRzeGAgfCBwb3J0YWlsIHF1aSBsaXQgbCdp
ZGVudGl0w6kgcGxhdGVmb3JtZSB8CnwgYHNyYy9hcHAvc2Nob29scy9bc2Nob29sU2x1Z10vZGFzaGJvYXJkL3BhZ2UudHN4YCB8
IHJlZGlyZWN0aW9uIHBhciDDqWNvbGUgdmlhIGBzY2hvb2xfbWVtYmVyc2hpcHNgIHwKCkNlIHF1ZSBsYSBzZWN0aW9uIDMgZGUg
Y2UgcmFwcG9ydCBtZXN1cmUgdHJhbmNoZSBsYSBxdWVzdGlvbiA6IHNpIGxlcyBzaXggdGFibGVzIHNvbnQgcHLDqXNlbnRlcyAq
KmV0IHBldXBsw6llcyoqLCBsJ2luZnJhc3RydWN0dXJlIGVzdCByw6l1dGlsaXNhYmxlIGV0ICoqTTIgZG9pdCBzJ2FwcHV5ZXIg
ZGVzc3VzKiogYXUgbGlldSBkZSBjcsOpZXIgdW4gYGlkZW50aXR5X21hcGAgcGFyYWxsw6hsZS4gYG1pZ3JhdGlvbl9pZGVudGl0
eV9tYXAoc291cmNlX3N5c3RlbSwgc291cmNlX3VzZXJfaWQsIHBsYXRmb3JtX3VzZXJfaWQpYCBlc3QgKipleGFjdGVtZW50Kiog
bGEgdGFibGUgZGUgY29ycmVzcG9uZGFuY2UgcXVlIGplIHByb3Bvc2FpcyBkJ2ludmVudGVyIOKAlCBlbGxlIGV4aXN0ZSBkw6lq
w6AsIGF2ZWMgbGEgYm9ubmUgY2zDqSBkJ3VuaWNpdMOpLgoKQ29uc8OpcXVlbmNlIHN1ciBsZSBwbGFuIDogbGEgY2libGUgwqsg
dW5lIGlkZW50aXTDqSwgZGVzIGFwcGFydGVuYW5jZXMsIHBsdXNpZXVycyDDqWNvbGVzIMK7IG4nZXN0IHBhcyDDoCBjb25zdHJ1
aXJlLCBlbGxlIGVzdCDDoCAqKmJyYW5jaGVyKiouIExlIHRyYXZhaWwgZGUgTTIgZGV2aWVudCBwbHVzIGNvdXJ0IGV0IHBsdXMg
c8O7ciDigJQgZXQgYydlc3Qgdm90cmUgbGVjdHVyZSwgcGFzIGxhIG1pZW5uZSwgcXVpIGEgw6l2aXTDqSB1bmUgcmVjb25zdHJ1
Y3Rpb24gaW51dGlsZS4KCi0tLQoKIyMgOS4gU8OpY3VyaXTDqSA6IGNlIHF1aSBlc3QgdXJnZW50LCBjZSBxdWkgYXR0ZW5kCgpW
b3VzIGRlbWFuZGV6IGRlIG5lIHBhcyBsYWlzc2VyIGRlcyBmYWlsbGVzIG91dmVydGVzIGVuIGF0dGVuZGFudCBsYSBtaWdyYXRp
b24uIEQnYWNjb3JkLCDDoCBjb25kaXRpb24gZGUgbmUgcGFzIGNvbmZvbmRyZSBkZXV4IGNoYW50aWVycy4KCiMjIyA5LjEgQ29y
cmVjdGlvbnMgdXJnZW50ZXMg4oCUIGluZMOpcGVuZGFudGVzIGRlIGwndW5pZmljYXRpb24KCnwgIyB8IENvbnN0YXQgbWVzdXLD
qSB8IEdyYXZpdMOpIHwgQ29ycmVjdGlvbiB8CnwtLS18LS0tfC0tLXwtLS18CnwgMSB8ICoqMzYgcm91dGVzIHN1ciA1OCoqIGNv
bXBhcmVudCBsZSByw7RsZSBicnV0ICgxMDcgb2NjdXJyZW5jZXMpIGF1IGxpZXUgZCdhcHBlbGVyIGByZXF1aXJlUGVybWlzc2lv
bmAgfCAqKsOpbGV2w6llKiogfCBjb252ZXJ0aXIgcm91dGUgcGFyIHJvdXRlLCBhdmVjIGxhIHByZXV2ZSBxdSdhdmFudCBldCBh
cHLDqHMgY2hhcXVlIHLDtGxlIGdhcmRlIGxhIG3Dqm1lIGxpc3RlIGRlIHJvdXRlcyBhdXRvcmlzw6llcyB8CnwgMiB8IExhIGxp
bWl0YXRpb24gZGVzIHRlbnRhdGl2ZXMgKGBsb2dpbi10aHJvdHRsZS50c2ApIHZpdCAqKmVuIG3DqW1vaXJlIGR1IHByb2Nlc3N1
cyoqIDogY2FkdXF1ZSBhdSByZWTDqW1hcnJhZ2UsIG5vbiBwYXJ0YWfDqWUgZW50cmUgaW5zdGFuY2VzIHwgbW95ZW5uZSB8IGNv
bXB0ZXVyIGVuIGJhc2UgcGFyIChpZGVudGlmaWFudCwgSVApIHN1ciBsZXMgcm91dGVzIGRlIGNvbm5leGlvbiBldCBkJ2FjdGl2
YXRpb24gfAp8IDMgfCBEZXV4IGNvb2tpZXMgZGUgc2Vzc2lvbiBjb2V4aXN0ZW50IChgb3Ryb2phaGAgZXQgYGFobC1hbHF1cmFu
YCkgOiB1bmUgbcOqbWUgcGVyc29ubmUgY29ubmVjdMOpZSBhdXggZGV1eCBhIGRldXggc2Vzc2lvbnMgaW5kw6lwZW5kYW50ZXMs
IHLDqXZvY2FibGVzIHPDqXBhcsOpbWVudCB8IG1veWVubmUgfCDDoCB0cmFuY2hlciBhdmVjIE0yIDogdW5lIHNlc3Npb24sIG91
IGRldXggc2Vzc2lvbnMgZXhwbGljaXRlbWVudCBhc3N1bcOpZXMgfAp8IDQgfCBFbXByZWludGVzIGRlIG1vdCBkZSBwYXNzZSA6
IGBzY3J5cHRgIGF2ZWMgbGVzIHBhcmFtw6h0cmVzICoqcGFyIGTDqWZhdXQgZGUgTm9kZSoqIChgTj0xNjM4NCwgcj04LCBwPTFg
KSwgc2VsIGRlIDE2IG9jdGV0cyB8IGZhaWJsZSB8IG1vbnRlciBgTmAgw6AgMl4xNyBsb3JzIGRlIGxhIHByb2NoYWluZSDDqWNy
aXR1cmUgZGUgbW90IGRlIHBhc3NlIDsgbmUgcGFzIHLDqcOpY3JpcmUgbGVzIGVtcHJlaW50ZXMgZXhpc3RhbnRlcyB8CnwgNSB8
IGAvYXBpL3BsYXRmb3JtL2xvZ2luYCByZW52b2llIGxlIG5vbWJyZSBkJ2Vzc2FpcyByZXN0YW50cyB8IGZhaWJsZSB8IGdhcmRl
ciBsZSBjb21wdGV1ciwgY2Vzc2VyIGRlIGxlIGTDqXRhaWxsZXIgcHVibGlxdWVtZW50IHwKfCA2IHwgQXVjdW5lIHJvdXRlIGQn
YWN0aXZhdGlvbiwgZG9uYyAqKmF1Y3VuZSBsaW1pdGF0aW9uKiogc3VyIHVuZSBmdXR1cmUgcm91dGUgZCdhY3RpdmF0aW9uIHwg
w6AgcHLDqXZvaXIgfCBsYSBsaW1pdGF0aW9uIGFycml2ZSAqKmF2ZWMqKiBsZXMgamV0b25zLCBwYXMgYXByw6hzIHwKCkxlcyBw
b2ludHMgMiBldCA1IHNlIGNvcnJpZ2VudCBlbiB1bmUgam91cm7DqWUgZXQgbmUgZMOpcGVuZGVudCBkJ2F1Y3VuZSBtaWdyYXRp
b24uIExlIHBvaW50IDEgZXN0IGxlIGdyb3MgbW9yY2VhdSA6IGlsIG5lIHNlIHRyYWl0ZSBwYXMgw6AgbW9pdGnDqS4KCiMjIyA5
LjIgQ2UgcXVpIGF0dGVuZCBsJ3VuaWZpY2F0aW9uCgpMYSBjb252ZXJzaW9uIGRlcyAzNiByb3V0ZXMgZG9pdCBzZSBmYWlyZSAq
KnVuZSBzZXVsZSBmb2lzKiosIGFwcsOocyBNMiAoc2lub24gZWxsZSBlc3Qgw6ljcml0ZSBjb250cmUgZGV1eCBzeXN0w6htZXMg
ZCdpZGVudGl0w6kpLiBDZSBuJ2VzdCBwYXMgdW4gcmVwb3J0IGRlIHPDqWN1cml0w6kgOiBjJ2VzdCBsZSBtw6ptZSB0cmF2YWls
LCBmYWl0IHVuZSBmb2lzIGF1IGxpZXUgZGUgZGV1eC4KCiMjIyA5LjMgVsOpcmlmaWNhdGlvbiBkZXMgZW1wcmVpbnRlcywgc2Fu
cyBqYW1haXMgbGVzIGxpcmUKCkxhIHNlY3Rpb24gNCBkdSByYXBwb3J0IGNsYXNzZSBsZXMgZW1wcmVpbnRlcyBwYXIgKipmb3Jt
YXQqKiAoYHNjcnlwdCBWNSBzYWx0Omhhc2hgLCBgYmNyeXB0YCwgYG1kNSBzYW5zIHNlbGAsIGBzaGEyNTYgc2FucyBzZWxgLCBg
dmlkZWAsIGBpbmNvbm51YCkuIEF1Y3VuZSBlbXByZWludGUgbidlc3Qgw6ljcml0ZSwgbmkgZW4gY2xhaXIsIG5pIHRyb25xdcOp
ZS4KCkNlIHF1ZSBjZWxhIGTDqWNpZGUgOiBzaSBgYXFfdXNlcnNgIGV0IGB1c2Vyc2AgcGFydGFnZW50IGxlIGZvcm1hdCBgc2Fs
dDpoYXNoYCwgKipsYSBmdXNpb24gZCdpZGVudGl0w6kgcHLDqXNlcnZlIHRvdXMgbGVzIG1vdHMgZGUgcGFzc2UqKiBldCBwZXJz
b25uZSBuZSBzZSByw6lpbnNjcml0LiBTaSB1biBzZXVsIGNvbXB0ZSBlc3QgZW4gYGJjcnlwdGAgb3UgZW4gYG1kNWAsIGlsIGVz
dCAqKmluY29tcGF0aWJsZSoqIGF2ZWMgYHZlcmlmeVNjaG9vbFBhc3N3b3JkYCBldCBkZXZyYSDDqnRyZSByw6lpbml0aWFsaXPD
qSDDoCBsYSBiYXNjdWxlIOKAlCB1biBwYXIgdW4sIGphbWFpcyBlbiBtYXNzZS4KCi0tLQoKIyMgMTAuIEludmVudGFpcmUgZm9u
Y3Rpb25uZWwgw6AgcHLDqXNlcnZlcgoKTGEgc2VjdGlvbiA2IG1lc3VyZSBsZXMgdGFibGVzIHBhciBtb2R1bGUuIFZvaWNpIGwn
w6l0YXQgcsOpZWwsIGR1IHbDqXJpZmnDqSBhdSBwYXJ0aWVsIOKAlCBzYW5zIGNvbmZvbmRyZSBsZXMgZGV1eC4KCnwgTW9kdWxl
IHwgVGFibGVzIHwgw4l0YXQgfCBDZSBxdWUgbGEgbWlncmF0aW9uIGRvaXQgcHLDqXNlcnZlciB8CnwtLS18LS0tfC0tLXwtLS18
CnwgVGFqd2lkIChjdXJyaWN1bHVtLCBxdWl6LCBwbGFjZW1lbnQpIHwgMTAgfCBXT1JLSU5HIOKAlCAxMCB0YWJsZXMsIG1vdGV1
ciBkJ2FuYWx5c2UgMzE1IGwuLCBpbXBvcnQgQ1NWIDY2MSBsLiB8IGNsw6lzIGBhcV91c2Vycy5pZGAg4oaSIMOgIHJlLWNsw6kg
dmVycyBsJ2FwcHJlbmFudCB1bmlmacOpIChNNSkgfAp8IE5vdXJhbmlhIHwgOCB8IFdPUktJTkcgfCBjbMOpcyBgc3R1ZGVudHMu
aWRgIHwKfCBKZXV4IGR1IENvcmFuIHwgOSBwcsOpc2VudGVzIHwgV09SS0lORyB8IGNsw6lzIGBzdHVkZW50cy5pZGAsIHPDqWxl
Y3RldXIgZCfDqWzDqHZlIGxpdnLDqSAobG90IDY5NikgfAp8IFN0dWRpbyBDb3JhbiArIFRhandlZWRGb3JtZXIgfCA5IHwgV09S
S0lORyB8IGRldXggamV1eCBgb3Rfc3R1ZGlvXypgIC8gYGFxX3N0dWRpb18qYCDihpIgdW4gc2V1bCAoTTYpIHwKfCBIaWZ6IC8g
TW9yYWphYSB8IDUgfCBXT1JLSU5HIHwg4oCUIHwKfCBQcsOpc2VuY2UgKyBqdXN0aWZpY2F0aWZzIHwgNCB8IFdPUktJTkcgfCBm
dXNpb24gYGF0dGVuZGFuY2VgIC8gYGFxX2F0dGVuZGFuY2VgIChNNCkgfAp8IEZhbWlsbGVzIGV0IHR1dGV1cnMgfCA2IHwgV09S
S0lORyB8IGNvbG9ubmUgYGFxX3VzZXJfaWRgICoqc2FucyBjbMOpIMOpdHJhbmfDqHJlKiogw6AgY29udmVydGlyIGVuIHZyYWll
IGNsw6kgfAp8IEZpbmFuY2VzIHwgOCB8IFdPUktJTkcgfCAqKmhvcnMgcMOpcmltw6h0cmUgZGUgZnVzaW9uKiogOiB0b3RhdXgg
ZGUgcsOpZsOpcmVuY2UgbWVzdXLDqXMgZW4gc2VjdGlvbiA1IHwKfCBHcm91cGVzIC8gaW5zY3JpcHRpb25zIHwgNiB8IFdPUktJ
TkcgfCBgY2xhc3Nlc2AgLyBgYXFfaGFsYXFhc2AgKE0zKSB8CnwgQ29tcHRlcywgcsO0bGVzLCBzZXNzaW9ucyB8IDcgfCBXT1JL
SU5HIHwgbGUgY8WTdXIgZGUgTTIgfAp8IEltcG9ydCBDU1YgZGVzIGNvbXB0ZXMgfCDigJQgfCAqKlBBUlRJQUwqKiDigJQgcsOp
cG9uZCA1MDEgYXZlYyB1biBtZXNzYWdlIGhvbm7DqnRlIHwgbGEgZ2FyZGUgZXhpc3RlIDsgbGEgZm9uY3Rpb25uYWxpdMOpIG1h
bnF1ZSAoUDQpIHwKfCBDZXJ0aWZpY2F0cyB8IGBhY2hpZXZlbWVudHMuY2VydGlmaWNhdGVfY29kZWAgfCBQQVJUSUFMIHwgw6Ag
bmUgcGFzIGNhc3NlciB8CnwgQ29tbXVuaWNhdGlvbiAoV2hhdHNBcHAsIGUtbWFpbCkgfCDigJQgfCBQQVJUSUFMIHwgYXVjdW4g
ZW52b2kgYXV0b21hdGlxdWUgdGFudCBxdWUgbGUgc2VydmljZSBuJ2VzdCBwYXMgY29uZmlndXLDqSB8CgpUcm9pcyBjaG9zZXMg
bmUgZG9pdmVudCBwYXMgYm91Z2VyLCBldCBzb250IHbDqXJpZmlhYmxlcyBwYXIgZW1wcmVpbnRlIDogbGUgdGV4dGUgY29yYW5p
cXVlIChgcXVyYW4tZGF0YS50c2AsIGBxZy1jdXJyaWN1bHVtLnRzYCksIGxlIHLDqWNpdGF0ZXVyIHBhciBkw6lmYXV0ICgqKk1h
aG1vdWQgS2hhbGlsIEFsLUh1c2FyeSoqKSwgZXQgbGVzIGRpY3Rpb25uYWlyZXMgaTE4biB0cmlsaW5ndWVzIGF2ZWMgUlRMLgoK
LS0tCgojIyAxMS4gTnVtw6lyb3RhdGlvbiBkZXMgbWlncmF0aW9ucyBldCBvcmRyZSBkZXMgZMOpcGVuZGFuY2VzCgpWb3VzIGF2
ZXogcmFpc29uIDogKiowMDMxIGFwcGFyYWlzc2FpdCBkZXV4IGZvaXMqKiDigJQgY2F0YWxvZ3VlIGRlIHLDtGxlcyBkYW5zIGxl
IGxvdCByw7RsZXMsIHByb2dyYW1tZXMgZGFucyBtb24gcm9hZG1hcC4gQydlc3QgdW5lIGZhdXRlIGRlIHLDqWRhY3Rpb24gZGUg
bWEgcGFydCwgZXQgZWxsZSBhdXJhaXQgcHJvZHVpdCB1biBjb25mbGl0IGRlIGZpY2hpZXJzLgoKIyMjIDExLjEgUsOoZ2xlIGRl
IG51bcOpcm90YXRpb24KCj4gKipVbiBudW3DqXJvID0gdW4gZG9tYWluZSA9IHVuZSBtaWdyYXRpb24uKiogTGUgbnVtw6lybyBl
c3QgcsOpc2VydsOpIHBhciBkb21haW5lIGTDqHMgc2EgY29uY2VwdGlvbiwgbcOqbWUgc2kgc29uIGFwcGxpY2F0aW9uIHZpZW50
IHBsdXMgdGFyZC4gTGUgZmljaGllciBgZHJpenpsZS8wME5OXyouc3FsYCBldCBzb24gYC5kb3duLnNxbGAgcG9ydGVudCBsZSBt
w6ptZSBudW3DqXJvLiAqKkxlIGpvdXJuYWwgZW4gYmFzZSAoYG1pZ3JhdGlvbnNfbGVkZ2VyYCkgZmFpdCBmb2kqKiDigJQgcGFz
IGwnb3JkcmUgYWxwaGFiw6l0aXF1ZSBkZXMgZmljaGllcnMuCgojIyMgMTEuMiBQbGFuIGRlIG51bcOpcm90YXRpb24gcHJvcG9z
w6kKCnwgTnVtw6lybyB8IERvbWFpbmUgfCBDb250ZW51IHwgUGV1dCDDqnRyZSBhcHBsaXF1w6kgYXZhbnQgbCd1bmlmaWNhdGlv
biA/IHwKfC0tLXwtLS18LS0tfC0tLXwKfCAqKjAwMzEqKiB8IFLDtGxlcywgY2F0YWxvZ3VlIHwgbGV2ZXIgbGUgYENIRUNLYCBk
ZSAwMDIzLCBjb2xvbm5lcyBkZSBnZXN0aW9uLCB0cmFkdWN0aW9uIGRlcyAxNSBkcm9pdHMgdmVycyB+NzAgfCAqKm91aSoqLCBz
YW5zIHLDqWbDqXJlbmNlIMOgIHVuIGNvbXB0ZSB8CnwgKiowMDMyKiogfCBQcm9ncmFtbWVzIHwgdGFibGUgYHByb2dyYW1zYCAq
KnNldWxlKiogKDIgbGlnbmVzIDogT3Ryb2phaCwgQWhsIEFsLVF1cmFuKSB8IG91aSwgYXVjdW5lIGTDqXBlbmRhbmNlIHwKfCAq
KjAwMzMqKiB8IElkZW50aXTDqSB8IGB1c2Vyc2AgYWJzb3JiZSBgYXFfdXNlcnNgLCBgc3R1ZGVudHNgIGFic29yYmUgbGVzIGFw
cHJlbmFudHMgYWR1bHRlcywgYHNlc3Npb25zYCBhYnNvcmJlIGBhcV9zZXNzaW9uc2AsIGJyYW5jaGVtZW50IHN1ciBgcGxhdGZv
cm1fdXNlcnNgIC8gYHNjaG9vbF9tZW1iZXJzaGlwc2AgLyBgbWlncmF0aW9uX2lkZW50aXR5X21hcGAgfCDigJQgYydlc3QgbGEg
YmFzY3VsZSB8CnwgKiowMDM0KiogfCBSw7RsZXMgbXVsdGlwbGVzIHwgYGFjY291bnRfcm9sZXNgICh1bmUgcGVyc29ubmUsIHBs
dXNpZXVycyByw7RsZXMpICsgcG9ydMOpZXMgfCAqKm5vbioqIDogZMOpcGVuZCBkZSAwMDMzIHwKfCAqKjAwMzUqKiB8IEdyb3Vw
ZXMgZXQgaW5zY3JpcHRpb25zIHwgYGNsYXNzZXNgIGFic29yYmUgYGFxX2hhbGFxYXNgLCBgc3R1ZGVudF9lbnJvbGxtZW50c2Ag
YWJzb3JiZSBgYXFfZW5yb2xsbWVudHNgLCBjb2xvbm5lcyBgcHJvZ3JhbV9rZXlgIHwgbm9uIDogZMOpcGVuZCBkZSAwMDMzIHwK
fCAqKjAwMzYqKiB8IFByw6lzZW5jZXMgfCBgYXR0ZW5kYW5jZWAgYWJzb3JiZSBgYXFfYXR0ZW5kYW5jZWAgfCBub24gOiBkw6lw
ZW5kIGRlIDAwMzUgfAp8ICoqMDAzNyoqIHwgTW9kdWxlcyByZS1jbMOpcyB8IGB0YWp3ZWVkXypgIHZlcnMgbCdhcHByZW5hbnQg
dW5pZmnDqSA7IGBsZWdhY3lfYXFfdXNlcl9pZGAgY29uc2VydsOpIHwgbm9uIDogZMOpcGVuZCBkZSAwMDMzIHwKfCAqKjAwMzgq
KiB8IEV4dGluY3Rpb24gfCBgYXFfKmAgcmVub21tw6llcyBgbGVnYWN5XypgLCBwbHVzIGF1Y3VuZSDDqWNyaXR1cmUgfCBub24g
OiBkw6lwZW5kIGRlIDAwMzXigJMwMDM3IHwKCiMjIyAxMS4zIFBvdXJxdW9pIGxlcyBwcm9ncmFtbWVzIGZpZ3VyYWllbnQgYXZh
bnQgbCdpZGVudGl0w6kg4oCUIGV0IGNlIHF1J2lsIGZhdXQgY29ycmlnZXIKCk1hIGp1c3RpZmljYXRpb24gaW5pdGlhbGUgw6l0
YWl0IDogwqsgZG9ubmVyIGxlIHZvY2FidWxhaXJlIGNpYmxlIGF2YW50IGxhIGJhc2N1bGUgwrsuIEVsbGUgbmUgdGllbnQgcXUn
w6AgKip1bmUgY29uZGl0aW9uKiogcXVlIGplIG4nYXZhaXMgcGFzIMOpbm9uY8OpZSA6IHF1ZSAwMDMyIG5lIHRvdWNoZSAqKnF1
ZSoqIGxhIHRhYmxlIGBwcm9ncmFtc2AsIHNhbnMgYWpvdXRlciBgcHJvZ3JhbV9rZXlgIMOgIGBjbGFzc2VzYCBuaSBhdXggaW5z
Y3JpcHRpb25zLiBTaW5vbiwgY2VzIGNvbG9ubmVzIHNlcmFpZW50IGFqb3V0w6llcyDDoCBgY2xhc3Nlc2AgKipwdWlzKiogw6Ag
YGFxX2hhbGFxYXNgLCBldCDDoCBgc3R1ZGVudF9lbnJvbGxtZW50c2AgKipwdWlzKiogw6AgYGFxX2Vucm9sbG1lbnRzYCDigJQg
ZXhhY3RlbWVudCBsZSB0cmF2YWlsIGZhaXQgZGV1eCBmb2lzIHF1ZSBsJ3VuaWZpY2F0aW9uIGNoZXJjaGUgw6Agc3VwcHJpbWVy
LgoKKipDb3JyZWN0aW9uIHJldGVudWUgOioqIDAwMzIgPSBgcHJvZ3JhbXNgIHNldWxlLiBMZXMgY29sb25uZXMgYHByb2dyYW1f
a2V5YCBhcnJpdmVudCBlbiAqKjAwMzUqKiwgdW5lIGZvaXMgbGVzIGdyb3VwZXMgZXQgaW5zY3JpcHRpb25zIHVuaWZpw6lzLiBM
ZXMgcHJvZ3JhbW1lcyBwYXNzZW50IGRvbmMgYXZhbnQgbCdpZGVudGl0w6kgKipjb21tZSBkb25uw6llIGRlIHLDqWbDqXJlbmNl
KiosIGphbWFpcyBjb21tZSBjb2xvbm5lIHN1ciB1bmUgdGFibGUgcXVpIHZhIGZ1c2lvbm5lci4KCiMjIyAxMS40IE9yZHJlIGRl
cyBkw6lwZW5kYW5jZXMsIGNvbXBsZXQKCmBgYAowMDMxIHLDtGxlcyAoY2F0YWxvZ3VlKSAgICAgICAwMDMyIHByb2dyYW1tZXMg
KHRhYmxlIHNldWxlKQogICAgICAgIFwgICAgICAgICAgICAgICAgICAgICAgICAgLwogICAgICAgICBcICAgICAgICAgICAgICAg
ICAgICAgICAvCiAgICAgICAgICAwMDMzICBJREVOVElUw4kgIDwtLSBsYSBiYXNjdWxlCiAgICAgICAgICAgLyAgICAgfCAgICAg
IFwKICAgIDAwMzQgcsO0bGVzICAgfCAgICAwMDM1IGdyb3VwZXMgKyBpbnNjcmlwdGlvbnMKICAgIG11bHRpcGxlcyAgICB8ICAg
ICAgICAgICAgfAogICAgICAgICAgICAgICAgIHwgICAgICAgIDAwMzYgcHLDqXNlbmNlcwogICAgICAgICAgICAgICAgIHwgICAg
ICAgICAgICB8CiAgICAgICAgICAgICAgICAgKy0tLS0tPjAwMzcgbW9kdWxlcyByZS1jbMOpcwogICAgICAgICAgICAgICAgICAg
ICAgICAgICAgICB8CiAgICAgICAgICAgICAgICAgICAgICAgICAgMDAzOCBleHRpbmN0aW9uCmBgYAoKUmllbiBkZSBjZSBxdWkg
ZXN0IGVuIGRlc3NvdXMgZGUgMDAzMyBuZSBwZXV0IMOqdHJlIGFwcGxpcXXDqSBhdmFudCBlbGxlLiBMZXMgZGV1eCBzZXVsZXMg
bWlncmF0aW9ucyBxdWkgcGV1dmVudCBhdmFuY2VyIHBlbmRhbnQgTTAgc29udCAqKjAwMzEqKiBldCAqKjAwMzIqKiwgZXQgYXVj
dW5lIG5lIHRvdWNoZSBhdXggY29tcHRlcy4KCiMjIyAxMS41IMKrIFRyb2lzIGNvbG9ubmVzIHN1ZmZpc2VudCDCuyDigJQgY2Ug
bifDqXRhaXQgcGFzIHbDqXJpZmnDqQoKVm91cyBhdmV6IHJhaXNvbiBkZSByZWZ1c2VyIGNldHRlIGFmZmlybWF0aW9uLiBMJ2lu
dmVudGFpcmUgY2ktZGVzc3VzIG1vbnRyZSBxdWUgbGVzIGTDqXBlbmRhbmNlcyByw6llbGxlcyBzb250IDoKCi0gKipjb2xvbm5l
cyBub3V2ZWxsZXMqKiA6IGBzdHVkZW50cy5hY2NvdW50X2lkYCwgYGNsYXNzZXMucHJvZ3JhbV9rZXlgICgwMDM1KSwgYHN0dWRl
bnRfZW5yb2xsbWVudHMucHJvZ3JhbV9rZXlgICgwMDM1KSA7Ci0gKipjbMOpcyDDqXRyYW5nw6hyZXMgw6AgcmVjcsOpZXIqKiA6
IGBmYW1pbHlfZ3VhcmRpYW5zLmFxX3VzZXJfaWRgIChhdWpvdXJkJ2h1aSBzYW5zIEZLKSwgYHJvbGVzLnVwZGF0ZWRfYnlgLCB0
b3VzIGxlcyBgKl9pZGAgbGlzdMOpcyBjb21tZSDCqyByw6lmw6lyZW5jZXMgbW9sbGVzIMK7IGVuIHNlY3Rpb24gMiA7Ci0gKipz
w6lxdWVuY2VzIMOgIHJlY2FsZXIqKiBhcHLDqHMgcmVtcGxpc3NhZ2UgKHBpw6hnZSBjbGFzc2lxdWUgOiBsYSBzw6lxdWVuY2Ug
cmVzdGUgZW4gYXJyacOocmUgZXQgbGEgcHJlbWnDqHJlIGluc2VydGlvbiDDqWNob3VlKSA7Ci0gKip0YWJsZXMgZmluYW5jacOo
cmVzIHF1aSByZXN0ZW50IGFjdGl2ZXMqKiA6IGBwYXltZW50c2AsIGBleHBlbnNlc2AsIGBhcV90dWl0aW9uX3BheW1lbnRzYCwg
YGFxX3NjaG9vbF9leHBlbnNlc2Ag4oCUIGVsbGVzIG5lIHNlcm9udCAqKmphbWFpcyoqIHJlbm9tbcOpZXMgYGxlZ2FjeV8qYCwg
cHVpc3F1J2VsbGVzIHJlc3RlbnQgbGEgc291cmNlIGRlIHbDqXJpdMOpLiBMYSByw6hnbGUgwqsgb24gbidhcmNoaXZlIHBhcyB1
bmUgdGFibGUgZW5jb3JlIHV0aWxpc8OpZSDCuyBzJ2FwcGxpcXVlIMOgIGVsbGVzIGVuIHByZW1pZXIuCgotLS0KCiMjIDEyLiBS
ZXRvdXIgYXJyacOocmUgOiBjZSBxdSd1bmUgdGFibGUgZGUgY29ycmVzcG9uZGFuY2UgbmUgZmFpdCBwYXMKClZvdXMgYXZleiBy
YWlzb24sIGV0IGMnZXN0IGxhIHJlbWFycXVlIGxhIHBsdXMganVzdGUgZGUgdm90cmUgbGlzdGUuIGBtaWdyYXRpb25faWRlbnRp
dHlfbWFwYCByw6lwb25kIMOgIMKrIHF1aSDDqXRhaXQgcXVpIMK7LiBFbGxlIG5lIHLDqXBvbmQgw6AgYXVjdW5lIGRlcyBxdWVz
dGlvbnMgc3VpdmFudGVzLgoKfCBTaXR1YXRpb24gfCBDZSBxdWUgbGUgbWFwcGluZyBuZSBmYWl0IHBhcyB8IE3DqWNhbmlzbWUg
cmV0ZW51IHwKfC0tLXwtLS18LS0tfAp8IEVucmVnaXN0cmVtZW50cyAqKmNyw6nDqXMqKiBhcHLDqHMgbGEgYmFzY3VsZSB8IGls
IG5lIGxlcyBkw6lmYWl0IHBhcyB8ICoqZmVuw6p0cmUgZGUgbWFpbnRlbmFuY2UqKiA6IGFwcGxpY2F0aW9uIGVuIGxlY3R1cmUg
c2V1bGUgcGVuZGFudCBsYSBiYXNjdWxlLCBkdXLDqWUgdmlzw6llIDMwIMOgIDYwIG1pbnV0ZXMgfAp8IEVucmVnaXN0cmVtZW50
cyAqKm1vZGlmacOpcyoqIGFwcsOocyBsYSBiYXNjdWxlIHwgaWwgbmUgcmVzdGl0dWUgcGFzIGwnYW5jaWVubmUgdmFsZXVyIHwg
aWRlbSA6IHBhcyBkJ8OpY3JpdHVyZSBwZW5kYW50IGxhIGZlbsOqdHJlLCBkb25jIHJpZW4gw6AgcsOpY29uY2lsaWVyIHwKfCDD
iWNyaXR1cmVzICoqY29uY3VycmVudGVzKiogfCBpbCBuZSBsZXMgb3Jkb25uZSBwYXMgfCBhdWN1bmUgZG91YmxlIMOpY3JpdHVy
ZSA6IG9uICoqw6l0ZW5kKiosIG9uIHJlbXBsaXQsIG9uIGJhc2N1bGUsIG9uIMOpdGVpbnQg4oCUIGphbWFpcyBkZXV4IHNvdXJj
ZXMgYWN0aXZlcyB8CnwgSWRlbnRpZmlhbnRzIGVuIGRvdWJsb24gYXByw6hzIHJlbXBsaXNzYWdlIHwgaWwgbmUgbGVzIHJlbnVt
w6lyb3RlIHBhcyB8IHPDqXF1ZW5jZXMgcmVjYWzDqWVzIChgc2V0dmFsYCkgZGFucyBsYSBtw6ptZSB0cmFuc2FjdGlvbiwgdsOp
cmlmacOpIHBhciB1bmUgaW5zZXJ0aW9uIGQnZXNzYWkgfAp8IFLDqWbDqXJlbmNlcyBmaW5hbmNpw6hyZXMgfCBpbCBuZSBsZXMg
cHJvdMOoZ2UgcGFzIHwgKipjb21wdGFnZSBhdmFudC9hcHLDqHMqKiBkZXMgbGlnbmVzIGV0IGRlcyBzb21tZXMsIHRhYmxlIHBh
ciB0YWJsZSA7IMOpY2FydCBub24gbnVsID0gcmV0b3VyIGFycmnDqHJlIHwKfCBTZXNzaW9ucyBpbnZhbGlkw6llcyB8IGlsIG5l
IGxlcyByZXNzdXNjaXRlIHBhcyAoZXQgYydlc3Qgdm91bHUpIHwgaW52YWxpZGF0aW9uIGFzc3Vtw6llIMOgIGxhIGJhc2N1bGUg
OiB0b3V0IGxlIG1vbmRlIHNlIHJlY29ubmVjdGUgfAp8IFLDtGxlcyBtb2RpZmnDqXMgcGVuZGFudCBsYSBiYXNjdWxlIHwgaWwg
bmUgbGVzIHJlam91ZSBwYXMgfCBsYSBmZW7DqnRyZSBlc3QgZW4gbGVjdHVyZSBzZXVsZSwgeSBjb21wcmlzIHBvdXIgbGVzIMOp
Y3JhbnMgZCdhZG1pbmlzdHJhdGlvbiB8CnwgTm91dmVhdXggY29tcHRlcyBjcsOpw6lzIGFwcsOocyB8IGlscyBkaXNwYXJhw650
cmFpZW50IGVuIGNhcyBkZSByZXN0YXVyYXRpb24gfCBsYSByZXN0YXVyYXRpb24gZXN0IGxlICoqZGVybmllcioqIHJlY291cnMs
IHBhcyBsZSBwbGFuIEEgOiBsZSBwbGFuIEEgZXN0IHF1ZSBsYSBiYXNjdWxlIHNvaXQgYXNzZXogY291cnRlIHBvdXIgbmUgcmll
biBwZXJkcmUgfAoKKipSw6hnbGUgZGUgZMOpY2lzaW9uIDoqKgoKMS4gc2kgbGEgdsOpcmlmaWNhdGlvbiBhdmFudC9hcHLDqHMg
ZXN0IHZlcnRlLCBvbiBjb250aW51ZSA7CjIuIHNpIGVsbGUgZXN0IHJvdWdlLCBvbiAqKnJlc3RhdXJlKiogbGUgZHVtcCDigJQg
ZXQgbCdvbiBwZXJkIGFsb3JzIHRvdXQgY2UgcXVpIGEgw6l0w6kgw6ljcml0IGRlcHVpcyBsYSBzYXV2ZWdhcmRlLCBjZSBxdWkg
ZG9pdCDDqnRyZSAqKmFubm9uY8OpKiogZXQgYm9ybsOpIHBhciBsYSBmZW7DqnRyZSA7CjMuIG9uIG5lIHJlc3RhdXJlICoqamFt
YWlzKiogc2FucyBhdm9pciBwcm91dsOpIGF1cGFyYXZhbnQgcXVlIGxlIGR1bXAgc2UgcmVzdGF1cmUgOiBjJ2VzdCBleGFjdGVt
ZW50IGNlIHF1ZSBsYSBzZWN0aW9uIDEgZGUgY2UgcmFwcG9ydCBtZXN1cmUgw6AgY2hhcXVlIGV4w6ljdXRpb24uCgoqKlRlc3Qg
ZGUgcmVzdGF1cmF0aW9uIDoqKiBmYWl0IHN1ciB1bmUgYmFzZSBpc29sw6llIChgbTBfcmVzdG9yZV8qYCksIGNvbXBhcsOpZSB0
YWJsZSBwYXIgdGFibGUgZXQgbGlnbmUgcGFyIGxpZ25lIMOgIGxhIGJhc2Ugc291cmNlLCBwdWlzIHN1cHByaW3DqWUuIExhIGJh
c2UgZGUgcHJvZHVjdGlvbiBuJ2VzdCBqYW1haXMgw6ljcml0ZS4KCi0tLQoKIyMgMTMuIEVmZm9ydCByw6llc3RpbcOpCgpMZXMg
b3JkcmVzIGRlIGdyYW5kZXVyIGNpLWRlc3NvdXMgcmVtcGxhY2VudCBjZXV4IGRlIGwnw6l0dWRlLiBJbHMgaW50w6hncmVudCBs
YSByw6l1dGlsaXNhdGlvbiBkZSBsJ2luZnJhc3RydWN0dXJlIFYzLCBxdWkgcmFjY291cmNpdCBNMi4KCnwgw4l0YXBlIHwgQXZh
bnQgfCBBcHLDqHMgTTAgKHLDqXZpc8OpKSB8IFBvdXJxdW9pIMOnYSBjaGFuZ2UgfAp8LS0tfC0tLXwtLS18LS0tfAp8IDAwMzEg
csO0bGVzIChjYXRhbG9ndWUpIHwgM+KAkzUgaiB8IDPigJM1IGogfCBpbmNoYW5nw6ksIGluZMOpcGVuZGFudCB8CnwgMDAzMiBw
cm9ncmFtbWVzICh0YWJsZSBzZXVsZSkgfCAy4oCTMyBqIHwgKioxIGoqKiB8IHVuZSB0YWJsZSwgZGV1eCBsaWduZXMgfAp8IDAw
MzMgaWRlbnRpdMOpIHwgMuKAkzQgc2VtLiB8ICoqMSw14oCTMyBzZW0uKiogfCBhcHBhcnRlbmFuY2VzIGV0IGNvcnJlc3BvbmRh
bmNlIGTDqWrDoCBwcsOpc2VudGVzIGVuIFYzIHwKfCAwMDM0IHLDtGxlcyBtdWx0aXBsZXMgKyBwb3J0w6llcyB8IChpbmNsdXMp
IHwgKiox4oCTMiBzZW0uKiogfCBkw6lwZW5kIGRlIDAwMzMgfAp8IDAwMzUgZ3JvdXBlcyArIGluc2NyaXB0aW9ucyB8IDHigJMy
IHNlbS4gfCAx4oCTMiBzZW0uIHwg4oCUIHwKfCAwMDM2IHByw6lzZW5jZXMgfCAxIHNlbS4gfCAxIHNlbS4gfCDigJQgfAp8IDAw
MzcgbW9kdWxlcyByZS1jbMOpcyB8IDEgc2VtLiB8IDHigJMxLDUgc2VtLiB8IFRhandpZCwgTm91cmFuaWEsIEpldXggOiB0cm9p
cyByZS1jbMOpcyB2w6lyaWZpw6llcyB8CnwgMDAzOCBleHRpbmN0aW9uIHwgMuKAkzMgaiB8IDLigJMzIGogfCBhcHLDqHMgMzAg
am91cnMgc2FucyDDqWNyaXR1cmUgfAoKQ2VzIGR1csOpZXMgc3VwcG9zZW50IGRlcyB2b2x1bWVzIHF1ZSAqKmNlIHJhcHBvcnQg
bWVzdXJlKiogKGNvbXB0ZXMsIGluc2NyaXB0aW9ucywgcHLDqXNlbmNlcykuIFN1ciB1bmUgYmFzZSBkZSBxdWVscXVlcyBkaXph
aW5lcyBkZSBjb21wdGVzLCBsYSBiYXNjdWxlIGR1cmUgZGVzIG1pbnV0ZXMgOyBzdXIgcGx1c2lldXJzIG1pbGxpZXJzLCBlbGxl
IHNlIHByw6lwYXJlIGVuIHLDqXDDqXRpdGlvbiBnw6luw6lyYWxlIHN1ciBsYSBjb3BpZSByZXN0YXVyw6llLgoKLS0tCgojIyAx
NC4gQmxvY2FnZXMgZXQgZMOpY2lzaW9ucyByZXN0YW50ZXMKCiMjIyAxNC4xIEJsb2NhZ2VzIChyaWVuIG5lIHBldXQgYXZhbmNl
ciBzYW5zKQoKfCAjIHwgQmxvY2FnZSB8IFF1aSB0cmFuY2hlIHwKfC0tLXwtLS18LS0tfAp8IDEgfCAqKk1vZMOobGUgZCdpZGVu
dGl0w6kgY2Fub25pcXVlKiogOiByw6l1dGlsaXNlciBgdXNlcnNgICsgYHN0dWRlbnRzYCDDqXRlbmR1cywgb3UgcHJvbW91dm9p
ciBgcGxhdGZvcm1fdXNlcnNgIGNvbW1lIHRhYmxlIGQnaWRlbnRpdMOpIHVuaXF1ZSA/IHwgZGlyZWN0aW9uICsgbW9pLCBzdXIg
bGVzIGNoaWZmcmVzIGRlIGxhIHNlY3Rpb24gMyB8CnwgMiB8ICoqTXVsdGktcsO0bGUqKiA6IHVuIHLDtGxlIHMnYXR0YWNoZS10
LWlsIGF1IGNvbXB0ZSwgb3UgYXUgY291cGxlIChjb21wdGUsIHByb2dyYW1tZSkgPyDCqyBFbnNlaWduYW50IMOgIE90cm9qYWgs
IHBhcmVudCDDoCBBaGwgwrsgbmUgc2UgZGl0IHBhcyBkZSBsYSBtw6ptZSBmYcOnb24gfCBkaXJlY3Rpb24gfAp8IDMgfCAqKlZv
Y2FidWxhaXJlKiogOiBsZXMgYWR1bHRlcyBkJ0FobCBkZXZpZW5uZW50IGRlcyBhcHByZW5hbnRzIDsgYWNjZXB0ZXotdm91cyBs
ZSBtb3Qgwqsgw6lsw6h2ZSDCuyBwb3VyIHVuIGFkdWx0ZSBkZSA1MCBhbnMsIG91IGZhdXQtaWwgwqsgYXBwcmVuYW50IMK7IHBh
cnRvdXQgPyB8IGRpcmVjdGlvbiB8CnwgNCB8ICoqU2F1dmVnYXJkZXMqKiA6IGRlc3RpbmF0aW9uIGhvcnMgcHJvamV0LCByw6l0
ZW50aW9uLCBldCBxdWkgdsOpcmlmaWUgbGEgcmVzdGF1cmF0aW9uIGVuIHByb2R1Y3Rpb24gfCBkaXJlY3Rpb24gfAoKIyMjIDE0
LjIgRMOpY2lzaW9ucyBkw6lqw6AgcHJpc2VzLCDDoCBuZSBwYXMgcm91dnJpcgoKLSBPcHRpb24gRCBhcHByb3V2w6llIDsgcGFz
IGRlIHLDqcOpY3JpdHVyZS4KLSBGaW5hbmNlcyA6IMOpdGF0cyB1bmlmacOpcywgdGFibGVzIHPDqXBhcsOpZXMuCi0gU2Vzc2lv
bnMgOiBpbnZhbGlkw6llcyDDoCBsYSBiYXNjdWxlLCBwYXMgbWlncsOpZXMuCi0gQXVjdW5lIGZ1c2lvbiBhdXRvbWF0aXF1ZSBk
J2lkZW50aXTDqXMsIGphbWFpcy4KLSBVbiBzZXVsIGluc3RhbGxhdGV1ciwgw6AgbGEgZmluLgoKIyMgMTUuIEF2ZXJ0aXNzZW1l
bnRzIG1lc3Vyw6lzCgpAQEJMT0NfQVZFUlRJU1NFTUVOVFNAQAo=
"@) -replace "\s", ""
$modele = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($b64Modele))
foreach ($cle in $valeurs.Keys) { $modele = $modele.Replace($cle, [string]$valeurs[$cle]) }

$cheminRapport = Join-Path $dossierRun "M0-UNIFICATION-BASELINE-REPORT.md"
[System.IO.File]::WriteAllLines($cheminRapport, ($modele -split "`r?`n"), (New-Object System.Text.UTF8Encoding($false)))

# --- rapport prive ---------------------------------------------------------
[void]$script:Prive.Add("# M0 -- Identites a reconcilier (document prive)")
[void]$script:Prive.Add("")
[void]$script:Prive.Add("**Ne pas diffuser.** Ce fichier contient des adresses et des numeros en clair.")
[void]$script:Prive.Add("**Date** : " + (Get-Date -Format "yyyy-MM-dd HH:mm"))
[void]$script:Prive.Add("")
[void]$script:Prive.Add("Aucune fusion n'a ete faite. Chaque ligne doit etre arbitree par la direction.")
[void]$script:Prive.Add("")
[void]$script:Prive.Add("## 1. Adresses presentes dans les deux mondes")
[void]$script:Prive.Add("")
if ($doublonsEmail.Count -eq 0) {
  [void]$script:Prive.Add("Aucune.")
} else {
  [void]$script:Prive.Add("| Adresse | Compte Otrojah (id, role) | Compte Ahl (id, role) |")
  [void]$script:Prive.Add("|---|---|---|")
  foreach ($e in $doublonsEmail) {
    $eSecurise = $e.Replace("'", "''")
    $c1 = SqlTest ("select id || ', ' || role from public.users where lower(btrim(email)) = '" + $eSecurise + "' limit 1")
    $c2 = SqlTest ("select id || ', ' || role from public.aq_users where lower(btrim(email)) = '" + $eSecurise + "' limit 1")
    [void]$script:Prive.Add("| " + $e + " | " + $c1 + " | " + $c2 + " |")
  }
}
[void]$script:Prive.Add("")
[void]$script:Prive.Add("## 2. Telephones presents des deux cotes")
[void]$script:Prive.Add("")
if ($doublonsTel.Count -eq 0) { [void]$script:Prive.Add("Aucun.") } else { foreach ($t in $doublonsTel) { [void]$script:Prive.Add("- " + $t) } }
[void]$script:Prive.Add("")
try {
[void]$script:Prive.Add("## 3. Comptes dont l'empreinte n'est pas au format attendu")
[void]$script:Prive.Add("")
if ($comptesFormatInconnu.Count -eq 0) {
  [void]$script:Prive.Add("Aucun : toutes les empreintes sont au format salt:hash (scrypt).")
} else {
  [void]$script:Prive.Add("Ces comptes ne peuvent pas etre verifies par verifySchoolPassword : mot de passe a reinitialiser un par un, jamais en masse.")
  [void]$script:Prive.Add("")
  foreach ($c in $comptesFormatInconnu) { [void]$script:Prive.Add("- " + $c) }
}
[void]$script:Prive.Add("")
[void]$script:Prive.Add("## 4. Comptes herites absents de la table de correspondance")
[void]$script:Prive.Add("")
$orphelinsMap = $null
try {
  if ((SqlTest "select to_regclass('public.migration_identity_map') is not null") -eq "t") {
    $orphelinsMap = SqlTest "select 'users ' || u.id || ' ; ' || coalesce(u.email,'') from public.users u where not exists (select 1 from public.migration_identity_map m where m.source_system = 'otrojah' and m.source_user_id::text = u.id::text) union all select 'aq_users ' || a.id || ' ; ' || coalesce(a.email,'') from public.aq_users a where not exists (select 1 from public.migration_identity_map m where m.source_system = 'ahl-alquran' and m.source_user_id::text = a.id::text) order by 1"
  }
} catch {
  $orphelinsMap = $null
  Alerte "La correspondance des identites n'a pas pu etre lue : le rapport prive est incomplet sur ce point."
}
[void]$script:Prive.Add("")
if ($orphelinsMap) {
  foreach ($l in ($orphelinsMap -split "`r?`n")) { if ($l) { [void]$script:Prive.Add("- " + $l) } }
} else {
  [void]$script:Prive.Add("Mesure indisponible (table absente ou requete refusee) : a verifier a la main.")
}
[void]$script:Prive.Add("")
[void]$script:Prive.Add("## 5. References molles orphelines")
[void]$script:Prive.Add("")
if ($orphelins.Count -eq 0) { [void]$script:Prive.Add("Aucune.") } else { foreach ($o in $orphelins) { [void]$script:Prive.Add("- " + $o) } }
[void]$script:Prive.Add("")
} catch {
  Alerte "Le rapport prive n'a pas pu etre complete : " + $_.Exception.Message
  [void]$script:Prive.Add("")
  [void]$script:Prive.Add("Une partie de ce rapport n'a pas pu etre mesuree. Le rapport partageable, lui, est complet.")
}

$cheminPrive = Join-Path $dossierRun "M0-IDENTITES-PRIVE.md"
[System.IO.File]::WriteAllLines($cheminPrive, $script:Prive, (New-Object System.Text.UTF8Encoding($false)))

Ecrire ("    rapport partageable : " + $cheminRapport)
Ecrire ("    rapport prive       : " + $cheminPrive)
Ecrire ("    comptes par table   : " + (Join-Path $dossierRun "comptes-par-table.csv"))

# ---------------------------------------------------------------------------
# 7. Bilan
# ---------------------------------------------------------------------------
Ecrire ""
Ecrire "  == 7. bilan =="
Ecrire ("    sources  : " + $manifeste.Count + " fichiers, empreintes " + $verifies + "/" + $manifeste.Count) "Green"
Ecrire ("    base     : " + (Split-Path -Leaf $fichierDump) + ", " + [math]::Round($tailleDump / 1MB, 1) + " Mo, " + $entrees + " objets") "Green"
Ecrire ("    restauration isolee : " + $compteSource + " tables, " + $totalLignes + " lignes identiques") "Green"
Ecrire ("    inventaire : " + $nbTables + " tables, " + $nbColonnes + " colonnes, " + $nbMolles + " references molles")
Ecrire ("    identites  : " + $doublonsEmail.Count + " adresse(s) en doublon, " + $doublonsTel.Count + " telephone(s)")
Ecrire ("    validation : " + $validationTexte)
Ecrire ""
if (-not $validationOk) {
  Ecrire "  M0 MESURE, MAIS LA VALIDATION APPLICATIVE N'EST PAS VERTE." "Yellow"
  Ecrire "  Le rapport est ecrit. Corrigez la suite de tests avant M1."
  exit 15
}
Ecrire "  M0 TERMINE. Toutes les sauvegardes sont verifiees, la restauration est prouvee."
Ecrire "  Rien n'a ete migre. Le rapport est a lire avant d'autoriser M1."
exit 0
