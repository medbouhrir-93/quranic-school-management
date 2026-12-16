<#
.SYNOPSIS
  Lance l'application sur le poste, contre la VRAIE base, en mode production.

.DESCRIPTION
  Ce script ne migre rien et ne repare rien : il REFUSE de demarrer quand la base
  n'est pas a jour, et il dit quoi lancer a la place.

  Trois verifications avant le demarrage :

    1. il existe un .env.local avec DATABASE_URL - sans elle, rien ne demarre ;
    2. la base visee n'est pas une base jetable (le nom ne finit pas par _test) ;
    3. le socle du portail est present (six tables que les migrations ne creent
       pas). Sans elles, la page de connexion repond 500 et rien ne sert de
       demarrer. Refus avec le code 4, en nommant la base visee ;
    4. le constat de schema (scripts\repair-schema-676.js, en lecture seule)
       rend 0 : colonnes 0025, tables 0026-0027, journal des migrations 0029.

  REPLACEMENT_CRON_SECRET n'est PAS bloquante, et c'est delibere : elle ne sert
  qu'a la route du tacheron des remplacements (>= 32 caracteres). Sans elle,
  l'application fonctionne, l'acces aux donnees ne change pas (l'expiration est
  recalculee a chaque requete) - seul l'archivage periodique des remplacements
  echoue, avec un 401 clair. Le script le signale et continue.

  Pourquoi refuser : ouvrir l'application sur une base en retard, c'est publier
  Ahl Al-Quran en panne et une facturation famille absente. Le diagnostic du
  6.76 est la pour memoire - six tables manquantes, une colonne absente, et
  aucun ecran qui le dise.

  Ensuite seulement : `npm ci` si node_modules manque, `npm run build` puis
  `npm run start`. Le build est saute avec -SansBuild quand il vient d'etre fait.

  Ecoute : 127.0.0.1 par defaut, donc joignable de ce poste uniquement.
  -EcouteExterne ecoute sur toutes les interfaces (necessaire pour un tunnel ou
  un acces depuis le reseau local) - a n'ouvrir qu'en connaissance de cause.

.PARAMETER Port
  Port d'ecoute. 3000 par defaut.

.PARAMETER Dev
  Mode developpement (next dev, rechargement a chaud). Pas de build.

.PARAMETER EcouteExterne
  Ecoute sur 0.0.0.0 au lieu de 127.0.0.1.

.PARAMETER SansBuild
  Ne refait pas le build (reutilise le dernier .next valide).

.PARAMETER Forcer
  Passe outre les verifications 2 et 3. A utiliser en connaissance de cause :
  c'est exactement ce que le script cherche a empecher.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\Lancer-App.ps1

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\Lancer-App.ps1 -Dev -Port 3001
#>
param(
  [string]$ProjectDir = "C:\Projects\Quranic-School-Management",
  [int]$Port = 3000,
  [switch]$Dev,
  [switch]$EcouteExterne,
  [switch]$SansBuild,
  [switch]$Forcer
)

$ErrorActionPreference = "Stop"

function Ecrire([string]$texte, [string]$couleur = "Gray") { Write-Host $texte -ForegroundColor $couleur }
function Arret([string]$texte) {
  Ecrire ""
  Ecrire ("  ARRET : " + $texte) "Red"
  Ecrire ""
  exit 2
}

Ecrire ""
Ecrire "  LANCEMENT DE L'APPLICATION - V5-6.80" "Cyan"
Ecrire "  ------------------------------------------------------------"

if (-not (Test-Path -LiteralPath $ProjectDir)) { Arret ("dossier projet introuvable : " + $ProjectDir) }
Set-Location -LiteralPath $ProjectDir

# ?? 1. environnement ????????????????????????????????????????????????????????
$fichierEnv = Join-Path $ProjectDir ".env.local"
if (-not (Test-Path -LiteralPath $fichierEnv)) {
  Ecrire "  Il n'y a pas de .env.local : c'est lui qui porte la chaine de connexion." "Yellow"
  Ecrire "  A creer a partir de .env.example, avec la base de l'installation :" "Yellow"
  Ecrire '    Copy-Item .env.example .env.local'
  Ecrire '    notepad .env.local'
  Arret "fichier .env.local absent"
}

$envTexte = [System.IO.File]::ReadAllText($fichierEnv, [System.Text.Encoding]::UTF8)
$trouveUrl = [regex]::Match($envTexte, '(?m)^\s*DATABASE_URL\s*=\s*(.+?)\s*$')
if (-not $trouveUrl.Success) { Arret "DATABASE_URL absente de .env.local" }
$url = $trouveUrl.Groups[1].Value.Trim('"').Trim("'")

$trouveSecret = [regex]::Match($envTexte, '(?m)^\s*REPLACEMENT_CRON_SECRET\s*=\s*(.+?)\s*$')
# Le secret du tacheron : un avertissement, pas un barrage. Il ne protege que
# /api/replacements/cron ; la session, elle, s'appuie sur la table `sessions`,
# pas sur une signature. Refuser de demarrer pour cela serait une exigence en
# l'air, et elle bloquait l'acces a l'application pour un accessoire.
$secretPresent = $trouveSecret.Success
$secretAssezLong = $false
if ($secretPresent) {
  $valeurSecret = $trouveSecret.Groups[1].Value.Trim('"').Trim("'")
  $secretAssezLong = $valeurSecret.Length -ge 32
}

try { $uri = [System.Uri]$url } catch { Arret "DATABASE_URL n'est pas une URL valide" }
$base = $uri.AbsolutePath.TrimStart("/")
Ecrire ("  base visee : " + $base + " sur " + $uri.Host + ":" + $uri.Port)

if (-not $secretPresent) {
  Ecrire "  AVERTISSEMENT : REPLACEMENT_CRON_SECRET absente de .env.local." "Yellow"
  Ecrire "  L'application demarre : seule la route du tacheron repondra 401, et les" "Yellow"
  Ecrire "  remplacements expires ne seront pas archives automatiquement a l'heure." "Yellow"
  Ecrire "  Pour la creer (64 caracteres hexadecimaux, jamais affiches) :" "Yellow"
  Ecrire '    $r = New-Object System.Security.Cryptography.RNGCryptoServiceProvider; $b = New-Object byte[] 32; $r.GetBytes($b); Add-Content -LiteralPath "C:\Projects\Quranic-School-Management\.env.local" -Value ("REPLACEMENT_CRON_SECRET=" + (($b | ForEach-Object { $_.ToString("x2") }) -join ""))'
  Ecrire ""
} elseif (-not $secretAssezLong) {
  Ecrire ("  AVERTISSEMENT : REPLACEMENT_CRON_SECRET fait " + $valeurSecret.Length + " caracteres, il en faut 32 au moins.") "Yellow"
  Ecrire "  En dessous, la route du tacheron refuse tout jeton (401), par construction." "Yellow"
  Ecrire ""
}

# ?? 2. base jetable ? ???????????????????????????????????????????????????????
if ($base -match "_test$" -and -not $Forcer) {
  Ecrire "  Cette base finit par _test : c'est une base jetable du harnais." "Yellow"
  Ecrire "  L'application n'y a pas ses donnees ; le harnais la supprime a chaque campagne." "Yellow"
  Arret "base jetable (utiliser -Forcer pour passer outre)"
}

$scriptConstat = Join-Path $ProjectDir "scripts\repair-schema-676.js"
if (-not (Test-Path -LiteralPath $scriptConstat)) { Arret ("constat de schema introuvable : " + $scriptConstat) }

# ?? 3a. le socle du portail ??????????????????????????????????????????????????
# Six tables que les migrations NE creent PAS : platform_users, platform_sessions,
# schools, school_memberships, school_settings, migration_identity_map. Elles
# viennent de l'installateur. Le constat de schema les ignorait, donc une base
# " a jour " pouvait demarrer et refuser toute connexion avec un 500 muet.
$sortiePortail = & node $scriptConstat --portail 2>&1
$codePortail = $LASTEXITCODE
if ($codePortail -eq 3) {
  Ecrire ""
  $sortiePortail | ForEach-Object { Ecrire ("  " + $_) "Yellow" }
  Ecrire ""
  Ecrire "  ARRET : cette base ne peut ouvrir aucune session. L'application n'est pas lancee." "Red"
  Ecrire "  Le nom de base ci-dessus est celui que DATABASE_URL designe. S'il ne correspond" "Yellow"
  Ecrire "  pas a la base utilisee au quotidien, c'est la ligne DATABASE_URL de .env.local" "Yellow"
  Ecrire "  qu'il faut corriger - pas la base." "Yellow"
  exit 4
}

# ?? 3. la base est-elle a jour ? ????????????????????????????????????????????
Ecrire ""
Ecrire "  === CONSTAT DE SCHEMA (lecture seule) ===" "Cyan"
$sortie = & node $scriptConstat 2>&1
$code = $LASTEXITCODE
$sortie | ForEach-Object { Ecrire ("  " + $_) }

if ($code -ne 0) {
  Ecrire ""
  if ($Forcer) {
    Ecrire "  Constat en echec, mais -Forcer : on continue quand meme. L'application peut echouer a l'ecran." "Yellow"
  } else {
    Ecrire "  La base n'est pas a jour : l'application n'est pas lancee." "Red"
    Ecrire "  Le constat ci-dessus nomme ce qui manque. Pour appliquer, apres lecture :" "Yellow"
    Ecrire "    powershell -ExecutionPolicy Bypass -File .\scripts\Rattraper-678.ps1"
    Ecrire "    powershell -ExecutionPolicy Bypass -File .\scripts\Rattraper-678.ps1 -Confirmer"
    exit 2
  }
}

# ?? 4. dependances ??????????????????????????????????????????????????????????
if (-not (Test-Path -LiteralPath (Join-Path $ProjectDir "node_modules"))) {
  Ecrire ""
  Ecrire "  node_modules absent : npm ci (installe exactement le package-lock)" "Cyan"
  & npm ci --no-audit --no-fund
  if ($LASTEXITCODE -ne 0) { Arret "npm ci a echoue" }
}

# ?? 5. build puis demarrage ?????????????????????????????????????????????????
$hote = if ($EcouteExterne) { "0.0.0.0" } else { "127.0.0.1" }

if ($Dev) {
  Ecrire ""
  Ecrire ("  next dev sur http://" + $hote + ":" + $Port + "  (Ctrl+C pour arreter)") "Green"
  & npx next dev -p $Port -H $hote
  exit $LASTEXITCODE
}

if (-not $SansBuild) {
  Ecrire ""
  Ecrire "  === BUILD (npm run build) ===" "Cyan"
  & npm run build
  if ($LASTEXITCODE -ne 0) { Arret "le build a echoue : rien n'est demarre, la base n'a pas ete touchee" }
}

Ecrire ""
Ecrire ("  === DEMARRAGE sur http://" + $hote + ":" + $Port + " ===") "Cyan"
Ecrire "  Ctrl+C pour arreter."
Ecrire ""
Ecrire "  Une chose a savoir : en mode production, les cookies de session sont SECURE." "DarkGray"
Ecrire "  Sur http://127.0.0.1 ou http://localhost, c'est accepte. Sur un domaine en" "DarkGray"
Ecrire "  http://, la connexion ne tiendra pas : il faut du HTTPS." "DarkGray"
Ecrire ""
Ecrire "  Tacheron des remplacements (une fois, depuis le Planificateur de taches) :" "DarkGray"
Ecrire '    powershell -ExecutionPolicy Bypass -Command "$m=[regex]::Match([IO.File]::ReadAllText(''C:\Projects\Quranic-School-Management\.env.local''),''(?m)^REPLACEMENT_CRON_SECRET=(.+)$'').Groups[1].Value.Trim(); Invoke-RestMethod -Method Post -Uri http://127.0.0.1:3000/api/replacements/cron -Headers @{ Authorization = ''Bearer '' + $m }"'
Ecrire ""
& npm run start -- -p $Port -H $hote
exit $LASTEXITCODE
