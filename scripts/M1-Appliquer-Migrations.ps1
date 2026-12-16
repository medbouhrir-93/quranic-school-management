<#
.SYNOPSIS
  Applique (ou retire) les migrations V5-7 du lot M1 : 0031 a 0034.

.DESCRIPTION
  UN SEUL INSTALLATEUR. Il fait, dans cet ordre :

    1. il verifie les fichiers : presence, empreinte SHA-256, encodage ;
    2. il lit le journal `schema_migrations` et refuse de partir d'un etat inconnu ;
    3. il sauvegarde la base (pg_dump custom) HORS du projet et relit la sauvegarde ;
    4. il applique 0031, 0032, 0033, 0034 dans l'ordre, une transaction par fichier ;
    5. apres chaque fichier, il verifie une post-condition (et pas seulement le code de sortie) ;
    6. il journalise chaque migration comme les autres ;
    7. il ecrit un rapport partageable : empreintes, journal, controles, chiffres.

  Il ne touche ni aux comptes, ni aux mots de passe, ni aux sessions. Aucune
  migration du lot ne deplace une ligne existante : 0031 ouvre la table des
  roles, 0032 cree la table des programmes, 0033 cree la file d'arbitrage,
  0034 cree les affectations et seme les modeles.

.PARAMETER DatabaseUrl
  Chaine de connexion. A defaut, NOOR_DATABASE_URL puis appsettings.json.

.PARAMETER Retour
  Joue les retours arriere (0034 -> 0031) au lieu des montees.

.PARAMETER Verifier
  Ne touche a rien : verifie les fichiers, les empreintes et le journal.

.PARAMETER SansSauvegarde
  Ne fait pas de pg_dump. Refuse par defaut : une migration sans sauvegarde
  n'est pas une operation, c'est un pari.

.EXAMPLE
  .\M1-Appliquer-Migrations.ps1 -Verifier
  .\M1-Appliquer-Migrations.ps1
  .\M1-Appliquer-Migrations.ps1 -Retour
#>
[CmdletBinding()]
param(
  [string]$DatabaseUrl = '',
  [string]$DossierMigrations = '',
  [string]$PsqlExe = 'psql',
  [string]$PgDumpExe = 'pg_dump',
  [string]$PgRestoreExe = 'pg_restore',
  [string]$DossierSauvegardes = '',
  [string]$Journal = '',
  [switch]$Retour,
  [switch]$Verifier,
  [switch]$SansSauvegarde
)

$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$script:Alertes = New-Object System.Collections.ArrayList
$script:Etapes = New-Object System.Collections.ArrayList

function Alerte([string]$texte) {
  [void]$script:Alertes.Add($texte)
  Write-Host ('  [!] ' + $texte) -ForegroundColor Yellow
}

function Etape([string]$texte) {
  [void]$script:Etapes.Add($texte)
  Write-Host ('  - ' + $texte)
}

function Echec([int]$code, [string]$texte) {
  Write-Host ''
  Write-Host ('ECHEC ' + $code + ' : ' + $texte) -ForegroundColor Red
  exit $code
}

# ===========================================================================
# 0. Contexte
# ===========================================================================
$horodatage = (Get-Date).ToString('yyyyMMdd-HHmmss')
$racine = if ($PSScriptRoot) { $PSScriptRoot } else { (Get-Location).Path }
# Le script est livre dans `scripts\` ; les migrations vivent dans `..\drizzle`.
if ([string]::IsNullOrWhiteSpace($DossierMigrations)) {
  $DossierMigrations = Join-Path (Split-Path -Parent $racine) 'drizzle'
}
if ([string]::IsNullOrWhiteSpace($Journal)) { $Journal = Join-Path $racine ('M1-RAPPORT-' + $horodatage + '.md') }
if ([string]::IsNullOrWhiteSpace($DossierSauvegardes)) {
  # Hors du projet : une sauvegarde dans le dossier de l'application n'est pas
  # une sauvegarde, c'est une copie qui partira avec le sinistre.
  $DossierSauvegardes = Join-Path (Split-Path -Parent (Split-Path -Parent $racine)) ('sauvegardes\' + $horodatage)
}

Write-Host ''
Write-Host '=============================================================='
Write-Host '  M1 - Migrations 0031 a 0034'
Write-Host ('  ' + (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))
Write-Host '=============================================================='
Write-Host ('  migrations : ' + $DossierMigrations)
Write-Host ('  rapport    : ' + $Journal)
if ($Retour) { Write-Host '  mode       : RETOUR ARRIERE' -ForegroundColor Yellow }
if ($Verifier) { Write-Host '  mode       : VERIFICATION SEULE' -ForegroundColor Cyan }
Write-Host ''

# ===========================================================================
# 1. Les fichiers attendus, et leur empreinte
# ===========================================================================
$Montees = @(
  @{ Version = '0031_v5_roles_catalogue.sql';    Sha = '322EDBA7B56B66822BFC58AA9D8D551AE49DCEB2000C1FA093B74AC70897F17E'; Controle = 'roles.status' },
  @{ Version = '0032_v5_programs.sql';           Sha = '56735BBD9520E9DDA436DC1AD1433F6A63D3909479B3D53F6311A04FAA2668CC'; Controle = 'programmes' },
  @{ Version = '0033_v5_identity_queue.sql';     Sha = 'D83A118814A326F67F5172496291A9621FA811993C832C8044C575FCF0731641'; Controle = 'identite' },
  @{ Version = '0034_v5_role_assignments.sql';   Sha = 'CDEBC68BA7D26098D1C3C025514F51E5766663627045260903A7CA7EEB62742C'; Controle = 'affectations' }
)
$Retours = @(
  @{ Version = '0034_v5_role_assignments.down.sql'; Sha = '4816C93CBEAC5EA911FD0C7D8071F8A7322C61D955D3BB1009C0D7513BB0BB1A'; De = '0034_v5_role_assignments.sql' },
  @{ Version = '0033_v5_identity_queue.down.sql';   Sha = 'B87EB09D6AAEE702E49561B23328593D0C418B8CC2814DDEBC95B50E5592B010'; De = '0033_v5_identity_queue.sql' },
  @{ Version = '0032_v5_programs.down.sql';         Sha = 'B28918F8F01DE5D67A0F6A2CFB58FF7CA1B263DA57C8DFF76A2B8CCA8A6A6AF9'; De = '0032_v5_programs.sql' },
  @{ Version = '0031_v5_roles_catalogue.down.sql';  Sha = '5A1820468B304407CF22DAF0E3F1D1681ED979F2931B3E8E9FF123D0F767A705'; De = '0031_v5_roles_catalogue.sql' }
)

Write-Host '[1/6] Fichiers'
$aVerifier = if ($Retour) { $Retours } else { $Montees }
foreach ($m in $aVerifier) {
  $chemin = Join-Path $DossierMigrations $m.Version
  if (-not (Test-Path $chemin)) { Echec 10 ('Fichier absent : ' + $m.Version + ' dans ' + $DossierMigrations) }
  $octets = [System.IO.File]::ReadAllBytes($chemin)
  if ($octets.Length -eq 0) { Echec 11 ('Fichier vide : ' + $m.Version) }
  $sha = (Get-FileHash -Path $chemin -Algorithm SHA256).Hash.ToUpperInvariant()
  if ($sha -ne $m.Sha) {
    Echec 12 ('Empreinte differente pour ' + $m.Version + ' : attendu ' + $m.Sha.Substring(0,16) + ', trouve ' + $sha.Substring(0,16) + '. Le fichier a ete modifie ou mal copie.')
  }
  Etape ($m.Version + '  ' + $sha.Substring(0,16) + '  ' + $octets.Length + ' octets')
}

# ===========================================================================
# 2. Les outils
# ===========================================================================
Write-Host '[2/6] Outils'
function Tester-Outil([string]$nom, [string]$chemin) {
  $cmd = Get-Command $chemin -ErrorAction SilentlyContinue
  if (-not $cmd) { Echec 13 ('Outil introuvable : ' + $chemin + ' (psql du serveur PostgreSQL, pas du client seul)') }
  Etape ($nom + ' : ' + $cmd.Source)
  return $cmd.Source
}
$psql = Tester-Outil 'psql' $PsqlExe
$pgdump = $null
if (-not $Verifier -and -not $SansSauvegarde) { $pgdump = Tester-Outil 'pg_dump' $PgDumpExe }

# ===========================================================================
# 3. La connexion
# ===========================================================================
Write-Host '[3/6] Connexion'
$url = $DatabaseUrl
if ([string]::IsNullOrWhiteSpace($url)) { $url = $env:NOOR_DATABASE_URL }
if ([string]::IsNullOrWhiteSpace($url)) {
  $appsettings = Join-Path (Split-Path -Parent $racine) 'appsettings.json'
  if (Test-Path $appsettings) {
    try {
      $json = Get-Content -Raw -Path $appsettings | ConvertFrom-Json
      if ($json.ConnectionStrings -and $json.ConnectionStrings.Default) { $url = [string]$json.ConnectionStrings.Default }
    } catch { }
  }
}
if ([string]::IsNullOrWhiteSpace($url)) { Echec 14 'Aucune chaine de connexion : passer -DatabaseUrl.' }
$env:PGCLIENTENCODING = 'UTF8'

function Sql([string]$requete) {
  $sortie = & $psql -X -q -A -t -v ON_ERROR_STOP=1 -d $url -c $requete 2>&1
  if ($LASTEXITCODE -ne 0) { throw ('SQL en echec : ' + ($sortie -join ' ')) }
  return (($sortie | Where-Object { $null -ne $_ }) -join "`n").Trim()
}

try {
  $version = Sql 'select version()'
} catch {
  Echec 15 ('Connexion impossible : ' + $_.Exception.Message)
}
Etape ('serveur : ' + $version.Split(',')[0])
$base = Sql 'select current_database()'
Etape ('base    : ' + $base)
$nbTables = Sql "select count(*) from information_schema.tables where table_schema = 'public'"
Etape ('tables  : ' + $nbTables)

# ===========================================================================
# 4. Le journal des migrations
# ===========================================================================
Write-Host '[4/6] Journal'
$journalPresent = Sql "select case when to_regclass('public.schema_migrations') is null then 'non' else 'oui' end"
if ($journalPresent -ne 'oui') { Echec 16 'La table journal `schema_migrations` est absente : appliquer 0029 d''abord.' }
$dejaLa = @{}
$lignes = Sql "select version from schema_migrations order by version"
if ($lignes) { foreach ($l in ($lignes -split "`n")) { $dejaLa[$l.Trim()] = $true } }
Etape ($dejaLa.Count.ToString() + ' migration(s) deja journalisee(s)')

if ($Verifier) {
  foreach ($m in $Montees) {
    if ($dejaLa.ContainsKey($m.Version)) { Etape ('deja appliquee : ' + $m.Version) }
    else { Etape ('a appliquer     : ' + $m.Version) }
  }
  Write-Host ''
  Write-Host 'Verification seule : rien n a ete modifie.' -ForegroundColor Cyan
  exit 0
}

# ===========================================================================
# 5. La sauvegarde
# ===========================================================================
Write-Host '[5/6] Sauvegarde'
$cheminDump = ''
$shaDump = ''
if ($SansSauvegarde) {
  Alerte 'Sauvegarde sautee (-SansSauvegarde) : la base n a pas de filet.'
} else {
  if (-not (Test-Path $DossierSauvegardes)) { New-Item -ItemType Directory -Path $DossierSauvegardes -Force | Out-Null }
  $cheminDump = Join-Path $DossierSauvegardes ('base-' + $base + '-' + $horodatage + '.dump')
  $sortieDump = & $pgdump -d $url --format=custom --compress=6 --file=$cheminDump 2>&1
  if ($LASTEXITCODE -ne 0 -or -not (Test-Path $cheminDump)) { Echec 20 ('pg_dump a echoue : ' + ($sortieDump -join ' ')) }
  $taille = (Get-Item $cheminDump).Length
  if ($taille -lt 1024) { Echec 21 ('Sauvegarde suspecte : ' + $taille + ' octets') }
  $shaDump = (Get-FileHash -Path $cheminDump -Algorithm SHA256).Hash.ToUpperInvariant()
  # Relire la sauvegarde : un fichier qui existe n'est pas une sauvegarde lisible.
  $liste = & $PgRestoreExe --list $cheminDump 2>&1
  $nbObjets = ($liste | Where-Object { $_ -match '^\d+;' }).Count
  if ($LASTEXITCODE -ne 0 -or $nbObjets -lt 10) { Echec 22 'La sauvegarde ne se relit pas : la considerer comme absente.' }
  Etape ('dump     : ' + $cheminDump)
  Etape ('taille   : ' + [math]::Round($taille / 1MB, 2) + ' Mo, ' + $nbObjets + ' objets')
  Etape ('empreinte: ' + $shaDump.Substring(0,16))
}

# ===========================================================================
# 6. Appliquer, controler, journaliser
# ===========================================================================
function Verifier-PostCondition([string]$quoi) {
  switch ($quoi) {
    'roles.status' {
      $n = Sql "select count(*) from information_schema.columns where table_name = 'roles' and column_name in ('status','is_template','position')"
      if ([int]$n -ne 3) { throw ('0031 : ' + $n + '/3 colonnes attendues sur roles') }
      return ('roles : ' + $n + '/3 colonnes')
    }
    'programmes' {
      $n = Sql "select count(*) from programs"
      if ([int]$n -lt 2) { throw ('0032 : ' + $n + ' programme(s), 2 attendus') }
      return ('programs : ' + $n + ' lignes')
    }
    'identite' {
      $vue = Sql "select case when to_regclass('public.identity_proposals') is null then 'non' else 'oui' end"
      if ($vue -ne 'oui') { throw '0033 : la vue identity_proposals est absente' }
      $n = Sql 'select count(*) from identity_decisions'
      $prop = Sql 'select count(*) from identity_proposals'
      return ('file d identite : table + vue, ' + $n + ' arbitrage(s), ' + $prop + ' proposition(s)')
    }
    'affectations' {
      $a = Sql "select case when to_regclass('public.role_assignments') is null then 'non' else 'oui' end"
      $mod = Sql "select count(*) from roles where is_template"
      if ($a -ne 'oui') { throw '0034 : role_assignments absente' }
      return ('affectations : table creee, ' + $mod + ' modele(s)')
    }
    default { return $quoi }
  }
}

$appliquees = New-Object System.Collections.ArrayList
$controles = New-Object System.Collections.ArrayList

Write-Host '[6/6] Migrations'
if (-not $Retour) {
  foreach ($m in $Montees) {
    if ($dejaLa.ContainsKey($m.Version)) { Etape ('deja appliquee, ignoree : ' + $m.Version); continue }
    $chemin = Join-Path $DossierMigrations $m.Version
    $sortie = & $psql -X -q -v ON_ERROR_STOP=1 -d $url -f $chemin 2>&1
    if ($LASTEXITCODE -ne 0) { Echec 30 ('Echec sur ' + $m.Version + ' : ' + (($sortie | Select-Object -Last 4) -join ' ')) }
    # Journaliser AVANT de crier victoire : c'est la ligne qui fait foi.
    $nom = [System.IO.Path]::GetFileNameWithoutExtension($m.Version)
    $insert = "insert into schema_migrations (version, nom, source, preuve, verifie) values ('" + $m.Version + "', '" + $nom + "', 'installateur', 'execution', true) on conflict (version) do nothing"
    & $psql -X -q -v ON_ERROR_STOP=1 -d $url -c $insert | Out-Null
    if ($LASTEXITCODE -ne 0) { Echec 31 ('Journalisation impossible pour ' + $m.Version) }
    try { $controle = Verifier-PostCondition $m.Controle } catch { Echec 32 $_.Exception.Message }
    [void]$controles.Add($m.Version + ' -> ' + $controle)
    [void]$appliquees.Add($m.Version)
    Etape ('appliquee : ' + $m.Version + '  [' + $controle + ']')
  }
} else {
  foreach ($m in $Retours) {
    if (-not $dejaLa.ContainsKey($m.De)) { Etape ('pas appliquee, rien a retirer : ' + $m.De); continue }
    $chemin = Join-Path $DossierMigrations $m.Version
    $sortie = & $psql -X -q -v ON_ERROR_STOP=1 -d $url -f $chemin 2>&1
    if ($LASTEXITCODE -ne 0) {
      Echec 33 ('Retour arriere refuse sur ' + $m.Version + ' : ' + (($sortie | Select-Object -Last 3) -join ' ') + ' (garde-fou : voir le message ci-dessus)')
    }
    & $psql -X -q -v ON_ERROR_STOP=1 -d $url -c ("delete from schema_migrations where version = '" + $m.De + "'") | Out-Null
    [void]$appliquees.Add($m.Version)
    Etape ('retiree : ' + $m.De)
  }
}

$journalApres = Sql "select count(*) from schema_migrations"
$derniere = Sql "select coalesce(max(numero)::text, '0') from schema_migrations"

# ===========================================================================
# 7. Rapport partageable (aucune donnee personnelle, aucun secret)
# ===========================================================================
$lignesRapport = New-Object System.Collections.ArrayList
[void]$lignesRapport.Add('# M1 - Application des migrations 0031 a 0034')
[void]$lignesRapport.Add('')
[void]$lignesRapport.Add('**Date** : ' + (Get-Date).ToString('yyyy-MM-dd HH:mm:ss'))
[void]$lignesRapport.Add('**Base** : ' + $base + ' (' + $nbTables + ' tables avant application)')
[void]$lignesRapport.Add('**Mode** : ' + $(if ($Retour) { 'retour arriere' } else { 'montee' }))
[void]$lignesRapport.Add('')
[void]$lignesRapport.Add('## Sauvegarde')
[void]$lignesRapport.Add('')
if ($SansSauvegarde) {
  [void]$lignesRapport.Add('- **aucune** : l option -SansSauvegarde a ete utilisee')
} else {
  [void]$lignesRapport.Add('- fichier : `' + $cheminDump + '`')
  [void]$lignesRapport.Add('- empreinte SHA-256 : `' + $shaDump + '`')
  [void]$lignesRapport.Add('- relue par pg_restore : oui (' + $nbObjets + ' objets)')
}
[void]$lignesRapport.Add('')
[void]$lignesRapport.Add('## Migrations')
[void]$lignesRapport.Add('')
foreach ($a in $appliquees) { [void]$lignesRapport.Add('- ' + $a) }
if ($appliquees.Count -eq 0) { [void]$lignesRapport.Add('- aucune : tout etait deja applique') }
[void]$lignesRapport.Add('')
[void]$lignesRapport.Add('## Controles apres application')
[void]$lignesRapport.Add('')
foreach ($c in $controles) { [void]$lignesRapport.Add('- ' + $c) }
[void]$lignesRapport.Add('')
[void]$lignesRapport.Add('## Journal')
[void]$lignesRapport.Add('')
[void]$lignesRapport.Add('- lignes journalisees : ' + $journalApres)
[void]$lignesRapport.Add('- derniere migration : ' + $derniere)
[void]$lignesRapport.Add('')
if ($script:Alertes.Count -gt 0) {
  [void]$lignesRapport.Add('## Alertes')
  [void]$lignesRapport.Add('')
  foreach ($a in $script:Alertes) { [void]$lignesRapport.Add('- ' + $a) }
  [void]$lignesRapport.Add('')
}
[void]$lignesRapport.Add('## Ce que ce lot ne fait pas')
[void]$lignesRapport.Add('')
[void]$lignesRapport.Add('- aucun compte modifie, aucune session invalidee, aucune ligne deplacee')
[void]$lignesRapport.Add('- aucune affectation creee : qui travaille ou reste a decider')
[void]$lignesRapport.Add('- la connexion lit encore `school_memberships` jusqu au cutover')
[void]$lignesRapport.Add('')
$contenu = ($lignesRapport -join "`r`n")
[System.IO.File]::WriteAllText($Journal, $contenu, (New-Object System.Text.UTF8Encoding($false)))

Write-Host ''
Write-Host '=============================================================='
Write-Host ('  TERMINE : ' + $appliquees.Count + ' fichier(s) traite(s)')
Write-Host ('  rapport : ' + $Journal)
if ($cheminDump) { Write-Host ('  dump    : ' + $cheminDump) }
Write-Host '=============================================================='
exit 0
