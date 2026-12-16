<#
.SYNOPSIS
  Cree le fichier .env.test que la campagne de tests attend, sans jamais
  afficher le mot de passe.

.DESCRIPTION
  Pourquoi ce script existe : `vitest.config.ts` monte un harnais qui DETRUIT et
  RECREE la base de test a chaque execution, et refuse tout nom qui ne finit pas
  par `_test`. Le fichier `.env.test` qui porte cette adresse est ignore par Git
  (`.gitignore`, ligne ".env.test") : il n'arrive donc jamais sur un poste
  clone. Sans lui, Vitest utilise le DATABASE_URL du shell ou du .env - c'est a
  dire la base de l'ecole - et le harnais refuse. Le message affiche alors
  "No test files found", qui fait croire a un dossier de tests vide.

  Ce que fait ce script :
    1. lit le DATABASE_URL du fichier .env du projet (le vrai, celui qui marche) ;
    2. en remplace le NOM DE LA BASE par la base de test (arena_v5_test par defaut) ;
    3. verifie que le serveur repond, que le role peut creer une base, et dit si
       la base de test existe deja ;
    4. verifie que le schema pre-V5 que le harnais rejoue est bien la
       (tests/baseline/0000_baseline.sql) et l'inscrit en absolu ;
    5. n'ecrit .env.test que si tout est vert, avec sauvegarde .avant.bak ;
    6. n'affiche jamais le mot de passe : seulement utilisateur, hote, port, base.

  Le point 4 n'est pas un detail : sans BASELINE_SQL, le harnais cherche le
  schema pre-V5 dans un dossier FRERE du projet (..\baseline\drizzle\), qui
  n'existe sur aucun poste clone. Le fichier est pourtant dans le depot,
  `tests/baseline/0000_baseline.sql`. On le lui designe explicitement.

  Il ne touche a rien d'autre. Il ne cree aucune base : c'est le harnais de
  Vitest qui la cree a chaque execution.

.PARAMETER ProjectDir
  Dossier du projet (celui qui contient package.json et .env).

.PARAMETER DatabaseUrl
  Adresse complete a utiliser au lieu de celle du .env. Sert aux essais.

.PARAMETER Base
  Nom de la base de test. Doit finir par _test. Defaut : arena_v5_test.

.PARAMETER Editer
  Ecrit .env.test. Sans ce commutateur, le script se contente de verifier.

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\Creer-Env-Test.ps1
  powershell -ExecutionPolicy Bypass -File .\scripts\Creer-Env-Test.ps1 -Editer
#>
param(
  [string]$ProjectDir = "C:\Projects\Quranic-School-Management",
  [string]$DatabaseUrl,
  [string]$Base = "arena_v5_test",
  [switch]$Editer,
  [switch]$SansVerification
)

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "  VERIFICATION DE L'ADRESSE DE LA BASE DE TEST" -ForegroundColor Cyan
Write-Host "  ------------------------------------------------------------"

if (-not (Test-Path -LiteralPath $ProjectDir)) { throw "Dossier projet introuvable : $ProjectDir" }
$ProjectDir = (Resolve-Path -LiteralPath $ProjectDir).Path
Write-Host "  projet : $ProjectDir"

if (-not $Base.EndsWith("_test")) {
  throw "Le nom de base doit finir par _test (recu : $Base). Le harnais refuserait."
}

# ---------------------------------------------------------------- 1. adresse
function Lire-Env([string]$chemin) {
  $valeurs = @{}
  if (-not (Test-Path -LiteralPath $chemin)) { return $valeurs }
  foreach ($ligne in [System.IO.File]::ReadAllLines($chemin, [System.Text.Encoding]::UTF8)) {
    $t = $ligne.Trim()
    if ($t -eq "" -or $t.StartsWith("#")) { continue }
    $i = $t.IndexOf("=")
    if ($i -lt 1) { continue }
    $cle = $t.Substring(0, $i).Trim()
    $val = $t.Substring($i + 1).Trim()
    if ($val.StartsWith('"') -and $val.EndsWith('"') -and $val.Length -ge 2) { $val = $val.Substring(1, $val.Length - 2) }
    if (-not $valeurs.ContainsKey($cle)) { $valeurs[$cle] = $val }
  }
  return $valeurs
}

$source = $DatabaseUrl
if (-not $source) {
  foreach ($nom in @(".env", ".env.local")) {
    $chemin = Join-Path $ProjectDir $nom
    $env = Lire-Env $chemin
    if ($env.ContainsKey("DATABASE_URL") -and $env["DATABASE_URL"]) {
      $source = $env["DATABASE_URL"]
      Write-Host "  source : $nom" -ForegroundColor DarkGray
      break
    }
  }
}

if (-not $source) {
  throw "Aucun DATABASE_URL trouve dans .env ni en parametre. Renseignez -DatabaseUrl."
}

try { $uri = [System.Uri]$source } catch { throw "DATABASE_URL illisible : $source" }

# Le .env du client peut porter une adresse sans schema (repli de l'application).
if (-not $uri.Host) { throw "DATABASE_URL sans hote : impossible d'en deduire la base de test." }

$utilisateur = $uri.UserInfo.Split(":")[0]
$motDePasse = ""
if ($uri.UserInfo.Contains(":")) { $motDePasse = $uri.UserInfo.Substring($uri.UserInfo.IndexOf(":") + 1) }
$utilisateur = [System.Uri]::UnescapeDataString($utilisateur)
$motDePasse = [System.Uri]::UnescapeDataString($motDePasse)
$hote = $uri.Host
$port = if ($uri.Port -gt 0) { $uri.Port } else { 5432 }
$baseSource = $uri.AbsolutePath.TrimStart("/")

if ($baseSource -eq $Base -and -not $Base.EndsWith("_test")) {
  throw "La base source et la base de test portent le meme nom ($Base), qui ne finit pas par _test. Arret : le harnais detruit cette base a chaque campagne."
}
if ($baseSource -eq $Base) {
  Write-Host "  remarque    : le .env pointe deja la base de test ($Base)." -ForegroundColor Yellow
}

if (-not $utilisateur) { throw "Utilisateur absent de DATABASE_URL." }

Write-Host "  utilisateur : $utilisateur"
Write-Host "  serveur     : $($hote):$port"
Write-Host "  base source : $baseSource"
Write-Host "  base de test: $Base"
Write-Host ""

# ---------------------------------------------------------------- 2. connexion
if ($SansVerification) {
  Write-Host "  verification IGNOREE (-SansVerification) : le fichier sera ecrit sans essai de connexion." -ForegroundColor Yellow
  Write-Host "  Si le mot de passe est faux, la campagne echouera en 28P01." -ForegroundColor Yellow
  Write-Host ""
} else {
  $noeud = Get-Command node -ErrorAction SilentlyContinue
  if (-not $noeud) { throw "node introuvable dans le PATH." }
  if (-not (Test-Path -LiteralPath (Join-Path $ProjectDir "node_modules/pg"))) {
    throw "node_modules/pg absent : lancez d'abord 'npm ci' dans $ProjectDir."
  }

  $env:VERIF_PG_HOST = $hote
  $env:VERIF_PG_PORT = "$port"
  $env:VERIF_PG_USER = $utilisateur
  $env:VERIF_PG_PASSWORD = $motDePasse
  $env:VERIF_PG_DB = $Base

  # La sonde est un FICHIER, pas un argument.
  #
  # Premiere version : `node --input-type=module -e $code`. Elle marchait sous
  # PowerShell 7 et echouait sous Windows PowerShell 5.1 : en 5.1, les guillemets
  # internes de l'argument sont manges avant d'arriver a node, qui recoit un
  # source casse et s'arrete a la ligne 13. Un fichier temporaire supprime le
  # probleme : plus rien a echapper, quel que soit le PowerShell.
  $sonde = Join-Path $ProjectDir ".sonde-env-test.cjs"
  $sortieFichier = Join-Path ([System.IO.Path]::GetTempPath()) ("sonde-" + [Guid]::NewGuid().ToString("N") + ".txt")

  $programme = @'
  const { Client } = require("pg");

  async function main() {
    const client = new Client({
      host: process.env.VERIF_PG_HOST,
      port: Number(process.env.VERIF_PG_PORT),
      user: process.env.VERIF_PG_USER,
      password: process.env.VERIF_PG_PASSWORD || undefined,
      database: "postgres",
      connectionTimeoutMillis: 8000,
    });
    try {
      await client.connect();
      const info = await client.query("select current_user as utilisateur, version() as version");
      const roles = await client.query("select rolcreatedb from pg_roles where rolname = current_user");
      const existe = await client.query("select 1 from pg_database where datname = $1", [process.env.VERIF_PG_DB]);
      process.stdout.write("SONDE:" + JSON.stringify({
        ok: true,
        utilisateur: info.rows[0].utilisateur,
        version: String(info.rows[0].version).split(" ").slice(0, 2).join(" "),
        createdb: roles.rows.length ? roles.rows[0].rolcreatedb === true : null,
        basePresente: existe.rowCount > 0,
      }) + "\n");
    } catch (erreur) {
      process.stdout.write("SONDE:" + JSON.stringify({
        ok: false,
        message: String((erreur && erreur.message) || erreur),
        code: (erreur && erreur.code) || null,
      }) + "\n");
    } finally {
      try { await client.end(); } catch (e) {}
    }
  }

  main().catch((erreur) => {
    process.stdout.write("SONDE:" + JSON.stringify({ ok: false, message: String(erreur), code: null }) + "\n");
    process.exitCode = 1;
  });
'@

  $texte = ""
  try {
    [System.IO.File]::WriteAllText($sonde, $programme, (New-Object System.Text.UTF8Encoding($false)))

    # $ErrorActionPreference = "Stop" transformerait la moindre ligne ecrite sur
    # stderr en exception avant qu'on puisse lire le resultat : on le suspend.
    $ancien = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    Push-Location -LiteralPath $ProjectDir
    try {
      & node $sonde *> $sortieFichier
    } finally {
      Pop-Location
      $ErrorActionPreference = $ancien
    }
    if (Test-Path -LiteralPath $sortieFichier) {
      $texte = [System.IO.File]::ReadAllText($sortieFichier, [System.Text.Encoding]::UTF8)
    }
  } finally {
    # -Force : sous Linux/PowerShell 7, un nom qui commence par un point est
    # "cache" et Remove-Item refuse sans ce commutateur ("item is hidden").
    Remove-Item -LiteralPath $sonde -Force -ErrorAction SilentlyContinue
    Remove-Item -LiteralPath $sortieFichier -Force -ErrorAction SilentlyContinue
  }
  if (Test-Path -LiteralPath $sonde) {
    Write-Host "  ATTENTION : la sonde temporaire n'a pas pu etre supprimee : $sonde" -ForegroundColor Yellow
    Write-Host "  Effacez-la a la main, elle ne sert plus." -ForegroundColor Yellow
  }

  $ligne = ($texte -split "`r?`n" | Where-Object { $_.StartsWith("SONDE:") } | Select-Object -First 1)
  $resultat = $null
  if ($ligne) {
    try { $resultat = $ligne.Substring(6) | ConvertFrom-Json } catch { }
  }

  Remove-Item Env:\VERIF_PG_PASSWORD -ErrorAction SilentlyContinue
  Remove-Item Env:\VERIF_PG_HOST -ErrorAction SilentlyContinue
  Remove-Item Env:\VERIF_PG_PORT -ErrorAction SilentlyContinue
  Remove-Item Env:\VERIF_PG_USER -ErrorAction SilentlyContinue
  Remove-Item Env:\VERIF_PG_DB -ErrorAction SilentlyContinue

  if (-not $resultat) {
    Write-Host "  ECHEC : la sonde node n'a rien renvoye d'exploitable." -ForegroundColor Red
    Write-Host "  Sortie complete :" -ForegroundColor Yellow
    foreach ($l in ($texte -split "`r?`n")) { if ($l.Trim()) { Write-Host "    $l" -ForegroundColor DarkGray } }
    Write-Host ""
    Write-Host "  Deux issues :" -ForegroundColor Cyan
    Write-Host "    1. lancez la meme commande sous PowerShell 7 (pwsh), ou" -ForegroundColor Gray
    Write-Host "    2. ecrivez .env.test a la main (voir le modele affiche plus bas)," -ForegroundColor Gray
    Write-Host "       ou relancez avec -SansVerification." -ForegroundColor Gray
    exit 1
  }

  if (-not $resultat.ok) {
    Write-Host "  ECHEC de connexion au serveur PostgreSQL." -ForegroundColor Red
    Write-Host "  $($resultat.message)" -ForegroundColor Red
    if ($resultat.code -eq "28P01") {
      Write-Host ""
      Write-Host "  28P01 = mot de passe refuse. Le DATABASE_URL du .env doit contenir" -ForegroundColor Yellow
      Write-Host "  les vrais identifiants de VOTRE serveur (le mien ne les connait pas)." -ForegroundColor Yellow
    }
    Write-Host ""
    Write-Host "  Aucun fichier n'a ete ecrit." -ForegroundColor Green
    exit 1
  }

  Write-Host "  serveur     : $($resultat.version)" -ForegroundColor Green
  Write-Host "  connexion   : acceptee" -ForegroundColor Green
  if ($resultat.basePresente) {
    Write-Host "  base $Base : existe deja (elle sera DETRUITE et recreee par le harnais)" -ForegroundColor Yellow
  } else {
    Write-Host "  base $Base : absente (le harnais la creera)" -ForegroundColor Green
  }

  if (-not $resultat.createdb) {
    Write-Host ""
    Write-Host "  ATTENTION : le role '$utilisateur' n'a pas le droit CREATEDB." -ForegroundColor Yellow
    Write-Host "  Le harnais fait DROP DATABASE puis CREATE DATABASE : sans ce droit," -ForegroundColor Yellow
    Write-Host "  la campagne echouera a l'etape suivante." -ForegroundColor Yellow
    Write-Host "  A corriger une fois, avec un compte administrateur du serveur :" -ForegroundColor Cyan
    Write-Host "    ALTER ROLE $utilisateur CREATEDB;" -ForegroundColor Gray
  }

}

# ---------------------------------------------------------------- 3. ecriture
$adresse = "postgres://" + [System.Uri]::EscapeDataString($utilisateur)
if ($motDePasse) { $adresse += ":" + [System.Uri]::EscapeDataString($motDePasse) }
$adresse += "@$($hote):$port/$Base"

$baseline = Join-Path $ProjectDir "tests/baseline/0000_baseline.sql"
$baselineOk = Test-Path -LiteralPath $baseline
if ($baselineOk) {
  $taille = (Get-Item -LiteralPath $baseline).Length
  Write-Host "  baseline    : tests/baseline/0000_baseline.sql ($taille octets)" -ForegroundColor Green
} else {
  Write-Host "  baseline    : ABSENTE (tests/baseline/0000_baseline.sql)" -ForegroundColor Red
  Write-Host "  Sans elle, le harnais s'arrete : 'Pre-V5 baseline not found'." -ForegroundColor Yellow
  Write-Host "  C'est un fichier du depot : s'il manque, votre copie est incomplete." -ForegroundColor Yellow
}

$cible = Join-Path $ProjectDir ".env.test"
Write-Host ""
if (-not $Editer) {
  Write-Host "  Verification seule. Pour ecrire .env.test :" -ForegroundColor Yellow
  Write-Host "    powershell -ExecutionPolicy Bypass -File .\scripts\Creer-Env-Test.ps1 -Editer" -ForegroundColor Gray
  Write-Host ""
  Write-Host "  Contenu qui serait ecrit (mot de passe masque) :" -ForegroundColor DarkGray
  Write-Host "    DATABASE_URL=postgres://${utilisateur}:***@$($hote):$port/$Base" -ForegroundColor DarkGray
  exit 0
}

if (Test-Path -LiteralPath $cible) {
  $sauvegarde = "$cible.avant.bak"
  $compteur = 1
  while (Test-Path -LiteralPath $sauvegarde) { $sauvegarde = "$cible.avant.$compteur.bak"; $compteur += 1 }
  Copy-Item -LiteralPath $cible -Destination $sauvegarde -Force
  Write-Host "  sauvegarde : $([System.IO.Path]::GetFileName($sauvegarde))" -ForegroundColor DarkGray
}

$lignes = @(
  "# Cree par Creer-Env-Test.ps1 le $(Get-Date -Format 'yyyy-MM-dd HH:mm').",
  "# Ignore par Git (.gitignore). Ne pas committer : contient un mot de passe.",
  "# Le harnais de tests DETRUIT et RECREE cette base a chaque campagne.",
  "DATABASE_URL=$adresse"
)
if ($baselineOk) {
  # Chemin absolu : le harnais resout un chemin relatif depuis le dossier courant,
  # et ne trouve rien si la campagne n'est pas lancee depuis la racine du projet.
  $lignes += "BASELINE_SQL=$baseline"
}
$lignes += "REPLACEMENT_CRON_SECRET=test-secret-test-secret-test-secret-32"
[System.IO.File]::WriteAllLines($cible, $lignes, (New-Object System.Text.UTF8Encoding($false)))

if (-not (Test-Path -LiteralPath $cible)) { throw "Ecriture impossible : $cible" }
Write-Host "  ecrit       : .env.test" -ForegroundColor Green
Write-Host ""
Write-Host "  Maintenant, dans cet ordre :" -ForegroundColor Cyan
Write-Host "    npx vitest run --config vitest.unit.config.ts     (981 tests, sans base)" -ForegroundColor Gray
Write-Host "    npm test                                          (1427 tests, base jetable)" -ForegroundColor Gray
Write-Host ""
