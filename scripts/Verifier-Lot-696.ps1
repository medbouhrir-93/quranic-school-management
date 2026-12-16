<#
  Verification du lot 696 -- selecteur d'eleve dans les jeux du Coran.

  LECTURE SEULE. Le script ne modifie aucun fichier du projet : il lit, mesure,
  compare, et ecrit un rapport dans un sous-dossier horodate.

  Ce qu'il verifie :
    1. les onze fichiers du lot, octet par octet, contre les empreintes mesurees
       avant livraison ;
    2. les neuf invariants du lot (couleurs en dur, selecteur monte dans les deux
       ecrans, partie refermee, garde serveur dans les deux routes, nombre de
       tests, phrases en trois langues) ;
    3. les 17 tests du lot, executes si node_modules est present.

  Codes de sortie :
    0  tout est conforme
    1  au moins un ecart (le detail est dans le rapport)
    2  ce dossier ne ressemble pas au projet attendu -- rien n'a ete mesure

.PARAMETER ProjectDir
  Racine du projet. Par defaut : C:\Projects\Quranic-School-Management

.PARAMETER OutDir
  Dossier du rapport. Par defaut : verif-696-<horodatage> a la racine du projet.

.PARAMETER SansTests
  N'execute pas les tests (utile si node_modules est absent).

.EXAMPLE
  powershell -ExecutionPolicy Bypass -File .\scripts\Verifier-Lot-696.ps1
  powershell -ExecutionPolicy Bypass -File .\scripts\Verifier-Lot-696.ps1 -SansTests
#>
[CmdletBinding()]
param(
  [string]$ProjectDir = "C:\Projects\Quranic-School-Management",
  [string]$OutDir = "",
  [switch]$SansTests
)

$ErrorActionPreference = "Stop"

function Ecrire {
  param([string]$Texte, [string]$Couleur = "Gray")
  Write-Host $Texte -ForegroundColor $Couleur
}

function Decoder {
  param([string]$Bloc)
  return [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String(($Bloc -replace "\s", "")))
}

function Empreinte {
  param([string]$Chemin)
  $sha = [System.Security.Cryptography.SHA256]::Create()
  try {
    $hash = $sha.ComputeHash([System.IO.File]::ReadAllBytes($Chemin))
    $sb = New-Object System.Text.StringBuilder
    foreach ($o in $hash) { [void]$sb.Append($o.ToString("x2")) }
    return $sb.ToString().ToUpper().Substring(0, 16)
  } finally {
    $sha.Dispose()
  }
}

function Compter {
  param([string]$Texte, [string]$Motif)
  return ([regex]::Matches($Texte, $Motif)).Count
}

function LireTexte {
  param([string]$Chemin)
  return [System.IO.File]::ReadAllText($Chemin, [System.Text.Encoding]::UTF8)
}

$Fichiers = @(
  @{ Chemin = "src/lib/student-selector.ts"; Sha = "0D910FB0D3095262"; Lignes = 65; Role = "API du selecteur : qui voit qui, qui peut basculer" }
  @{ Chemin = "src/components/student-selector.tsx"; Sha = "3A28E41368A23D43"; Lignes = 107; Role = "la pilule de selection, sans aucune couleur en dur" }
  @{ Chemin = "src/components/school-context.ts"; Sha = "5669F093C0ED9353"; Lignes = 34; Role = "etat partage de l'eleve actif" }
  @{ Chemin = "src/components/dashboard-app.tsx"; Sha = "573E3346119AB78C"; Lignes = 288; Role = "fournit la liste des eleves au contexte" }
  @{ Chemin = "src/components/views/nourania.tsx"; Sha = "EE46F2FD98F039B0"; Lignes = 79; Role = "l'ecran de reference, inchange dans son comportement" }
  @{ Chemin = "src/components/views/quran-games.tsx"; Sha = "B885BE04D1567053"; Lignes = 525; Role = "l'ecran des jeux du Coran, avec le selecteur" }
  @{ Chemin = "src/lib/qg-student-access.ts"; Sha = "3461A8ACA9DA7270"; Lignes = 36; Role = "la garde serveur commune aux deux routes" }
  @{ Chemin = "src/app/api/quran-games/route.ts"; Sha = "BD0FDE527C4E025C"; Lignes = 662; Role = "enregistrement des parties" }
  @{ Chemin = "src/app/api/quran-games/live/route.ts"; Sha = "0D6E603EE0BA0DDA"; Lignes = 293; Role = "parties en direct" }
  @{ Chemin = "src/i18n/dict/generated/quran-games.ts"; Sha = "DB4C99C1276000D8"; Lignes = 465; Role = "les deux phrases du selecteur, en trois langues" }
  @{ Chemin = "tests/unit/quran-games-selecteur.test.ts"; Sha = "DC56ECD629A0B403"; Lignes = 189; Role = "les 17 tests du lot" }
)

$Invariants = @(
  @{ Cle = "hex_qg"; Titre = "Couleurs en dur dans quran-games.tsx"; Attendu = 129; Minimum = $false; Obtenir = "hex"; Fichier = "src/components/views/quran-games.tsx" }
  @{ Cle = "hex_selector"; Titre = "Couleurs en dur dans le composant neuf"; Attendu = 0; Minimum = $false; Obtenir = "hex"; Fichier = "src/components/student-selector.tsx" }
  @{ Cle = "hex_lib"; Titre = "Couleurs en dur dans le module neuf"; Attendu = 0; Minimum = $false; Obtenir = "hex"; Fichier = "src/lib/student-selector.ts" }
  @{ Cle = "monte_qg"; Titre = "Selecteur monte dans les jeux du Coran"; Attendu = 2; Minimum = $true; Obtenir = "motif"; Fichier = "src/components/views/quran-games.tsx"; Motif = 'StudentSelector' }
  @{ Cle = "monte_nr"; Titre = "Selecteur monte dans Nourania"; Attendu = 2; Minimum = $true; Obtenir = "motif"; Fichier = "src/components/views/nourania.tsx"; Motif = 'StudentSelector' }
  @{ Cle = "relance"; Titre = "La partie en cours se referme au changement d'eleve"; Attendu = 1; Minimum = $true; Obtenir = "motif"; Fichier = "src/components/views/quran-games.tsx"; Motif = 'setLaunch\(null\)' }
  @{ Cle = "garde"; Titre = "Garde serveur dans les deux routes"; Attendu = 2; Minimum = $false; Obtenir = "fichiers"; Fichiers = @("src/app/api/quran-games/route.ts", "src/app/api/quran-games/live/route.ts"); Motif = 'canActForStudent' }
  @{ Cle = "tests"; Titre = "Tests declares dans le fichier du lot"; Attendu = 17; Minimum = $false; Obtenir = "motif"; Fichier = "tests/unit/quran-games-selecteur.test.ts"; Motif = '(?m)^\s*(it|test)\(' }
  @{ Cle = "i18n"; Titre = "Phrases du selecteur dans les trois langues"; Attendu = 6; Minimum = $false; Obtenir = "motif"; Fichier = "src/i18n/dict/generated/quran-games.ts"; Motif = 'qg\.student' }
)

$Modele = ('IyBWZXJpZmljYXRpb24gZHUgbG90IDY5NiDigJQgc2VsZWN0ZXVyIGQnZWxldmUgZGFucyBsZXMgamV1eCBkdSBDb3JhbgoKKipE' +
    'YXRlKiogOiBAQERBVEVAQAoqKlByb2pldCB2ZXJpZmllKiogOiBgQEBQUk9KRVRAQGAKKipOYXR1cmUqKiA6IGxlY3R1cmUgc2V1' +
    'bGUuIENlIHNjcmlwdCBuJ2EgZWNyaXQgcXUndW4gZmljaGllciwgY2UgcmFwcG9ydC4KCi0tLQoKIyMgMS4gTGVzIG9uemUgZmlj' +
    'aGllcnMgZHUgbG90CgpDaGFxdWUgZmljaGllciBlc3QgY29tcGFyZSwgb2N0ZXQgcGFyIG9jdGV0LCBhIGwnZW1wcmVpbnRlIGRl' +
    'IGNlIHF1aSBhIGV0ZQptZXN1cmUgZXQgdmFsaWRlIGF2YW50IGxpdnJhaXNvbi4gVW5lIGVtcHJlaW50ZSBkaWZmZXJlbnRlIG5l' +
    'IHZldXQgcGFzIGRpcmUKwqsgY2Fzc2UgwrsgOiBlbGxlIHZldXQgZGlyZSAqKnF1ZSBsZSBmaWNoaWVyIG4nZXN0IHBsdXMgY2Vs' +
    'dWkgcXVpIGEgZXRlIHRlc3RlKiouCgp8IEZpY2hpZXIgfCBFbXByZWludGUgfCBMaWduZXMgfCBFdGF0IHwKfC0tLXwtLS18LS0t' +
    'fC0tLXwKQEBGSUNISUVSU0BACgpAQFZFUkRJQ1RfRklDSElFUlNAQAoKLS0tCgojIyAyLiBMZXMgaW52YXJpYW50cyBkdSBsb3QK' +
    'CkNlIG5lIHNvbnQgcGFzIGRlcyBlbXByZWludGVzIDogY2Ugc29udCBsZXMgcHJvbWVzc2VzIGZhaXRlcyBkYW5zIGxlIHJhcHBv' +
    'cnQgZGUKbGl2cmFpc29uLCBtZXN1cmVlcyBhIG5vdXZlYXUgY2hleiB2b3VzLgoKfCBJbnZhcmlhbnQgfCBBdHRlbmR1IHwgTWVz' +
    'dXJlIHwgRXRhdCB8CnwtLS18LS0tfC0tLXwtLS18CkBASU5WQVJJQU5UU0BACgpAQFZFUkRJQ1RfSU5WQVJJQU5UU0BACgotLS0K' +
    'CiMjIDMuIExlcyB0ZXN0cyBkdSBsb3QKCkBAVEVTVFNAQAoKLS0tCgojIyA0LiBVbiBwb2ludCBvdXZlcnQsIGRlamEgc2lnbmFs' +
    'ZQoKYGNhbkFjdEZvclN0dWRlbnRgIGFjY29yZGUgbCdlY3JpdHVyZSBhIHVuIHBhcmVudCAqKnByb3ByaWV0YWlyZSoqIChgc3R1' +
    'ZGVudHMucGFyZW50X2lkYCkKZXQgYSBsJ2VsZXZlIGx1aS1tZW1lLCBtYWlzIHBhcyBhIHVuICoqdHV0ZXVyKiogZW5yZWdpc3Ry' +
    'ZSBkYW5zIGBmYW1pbHlfZ3VhcmRpYW5zYC4KVW4gdHV0ZXVyIHZlcnJhaXQgZG9uYyBsJ2VsZXZlIGRhbnMgbGUgc2VsZWN0ZXVy' +
    'IHNhbnMgcG91dm9pciBlbnJlZ2lzdHJlciB1bmUKcGFydGllLiBAQFRVVEVVUkBACgotLS0KCiMjIDUuIENlIHF1ZSBjZXR0ZSB2' +
    'ZXJpZmljYXRpb24gbmUgZGl0IHBhcwoKLSAqKkxlIHJlbmR1IGEgbCdlY3Jhbi4qKiBBdWN1biBuYXZpZ2F0ZXVyIG4nZXN0IG91' +
    'dmVydCBpY2kgOiBuaSBtb2JpbGUsIG5pCiAgYmFzY3VsZSBhcmFiZS4gTGVzIGNsYXNzZXMgc29udCBsb2dpcXVlcyBldCBsZXMg' +
    'Y291bGV1cnMgdmllbm5lbnQgZGVzIHZhcmlhYmxlcwogIGR1IHRoZW1lLCBtYWlzIGMnZXN0IGEgbCdvZWlsIHF1ZSBjZWxhIHNl' +
    'IGp1Z2UuCi0gKipMZXMgZG9ubmVlcy4qKiBEZXV4IGVsZXZlcyByZWVscywgYXZlYyBkZXMgc2NvcmVzIGRpc3RpbmN0cywgcmVz' +
    'dGVudCBhCiAgZXNzYXllciA6IGxlIGNvZGUgZ2FyYW50aXQgbCdpbmRlcGVuZGFuY2UsIGxhIGJhc2UgcGV1dCBlbiBkaXJlIGF1' +
    'dHJlIGNob3NlLgotICoqTGUgZGVwb3QgZHUgbG90LioqIFNpIHVuZSBlbXByZWludGUgZXN0IGRpZmZlcmVudGUsIGxhIHF1ZXN0' +
    'aW9uIG4nZXN0IHBhcwogIMKrIGxlIGxvdCBlc3QtaWwgYm9uID8gwrsgbWFpcyDCqyBxdWVsbGUgdmVyc2lvbiB0b3VybmUgY2hl' +
    'eiB2b3VzID8gwrsuCg==')

# ------------------------------------------------------------------ 0. projet
Ecrire ""
Ecrire "  VERIFICATION DU LOT 696 -- LECTURE SEULE" "Cyan"
Ecrire "  ------------------------------------------------------------" "Cyan"
Ecrire ("  projet : " + $ProjectDir)

if (-not (Test-Path -LiteralPath $ProjectDir)) {
  Ecrire ("  ARRET : dossier introuvable : " + $ProjectDir) "Red"
  exit 2
}
foreach ($relatif in @("package.json", "src/app/api/quran-games/route.ts", "src/components/views/quran-games.tsx", "vitest.unit.config.ts")) {
  if (-not (Test-Path -LiteralPath (Join-Path $ProjectDir $relatif))) {
    Ecrire ("  ARRET : " + $relatif + " est absent : ce dossier n'est pas l'application attendue.") "Red"
    Ecrire "  Rien n'a ete mesure, aucun rapport n'a ete ecrit." "Red"
    exit 2
  }
}

$ecartsFichiers = 0
$lignesFichiers = New-Object System.Collections.ArrayList

# ------------------------------------------------------------------ 1. fichiers
Ecrire ""
Ecrire "  == 1. les onze fichiers ==" "White"
foreach ($f in $Fichiers) {
  $cible = Join-Path $ProjectDir $f.Chemin
  if (-not (Test-Path -LiteralPath $cible)) {
    [void]$lignesFichiers.Add("| ``" + $f.Chemin + "`` | - | - | **ABSENT** |")
    $ecartsFichiers += 1
    Ecrire ("    ABSENT    " + $f.Chemin) "Red"
    continue
  }
  $sha = Empreinte $cible
  $lignes = Compter (LireTexte $cible) "`n"
  if ($sha -eq $f.Sha) {
    [void]$lignesFichiers.Add("| ``" + $f.Chemin + "`` | " + $sha + " | " + $lignes + " | conforme |")
    Ecrire ("    conforme  " + $f.Chemin) "Green"
  } else {
    [void]$lignesFichiers.Add("| ``" + $f.Chemin + "`` | " + $sha + " (attendu " + $f.Sha + ") | " + $lignes + " | **DIFFERENT** |")
    $ecartsFichiers += 1
    Ecrire ("    DIFFERENT " + $f.Chemin + "  " + $sha + " au lieu de " + $f.Sha) "Yellow"
  }
}

# ------------------------------------------------------------------ 2. invariants
Ecrire ""
Ecrire "  == 2. les invariants ==" "White"
$ecartsInvariants = 0
$lignesInvariants = New-Object System.Collections.ArrayList
foreach ($inv in $Invariants) {
  # Toute erreur de lecture (fichier absent, droits) donne -1 : c'est un ecart,
  # pas une exception qui empecherait le rapport d'exister.
  $mesure = -1
  try {
    if ($inv.Obtenir -eq "hex") {
      $texte = LireTexte (Join-Path $ProjectDir $inv.Fichier)
      $mesure = Compter $texte '#[0-9a-fA-F]{3,8}\b'
    } elseif ($inv.Obtenir -eq "motif") {
      $texte = LireTexte (Join-Path $ProjectDir $inv.Fichier)
      $mesure = Compter $texte $inv.Motif
    } elseif ($inv.Obtenir -eq "fichiers") {
      $trouves = 0
      foreach ($relatif in $inv.Fichiers) {
        $texte = LireTexte (Join-Path $ProjectDir $relatif)
        if ((Compter $texte $inv.Motif) -gt 0) { $trouves += 1 }
      }
      $mesure = $trouves
    }
  } catch {
    $mesure = -1
  }

  $ok = $false
  if ($inv.Minimum) { $ok = ($mesure -ge $inv.Attendu) } else { $ok = ($mesure -eq $inv.Attendu) }
  $etat = if ($ok) { "conforme" } else { "**ECART**" }
  if (-not $ok) { $ecartsInvariants += 1 }
  $affiche = if ($mesure -lt 0) { "illisible" } else { [string]$mesure }
  [void]$lignesInvariants.Add("| " + $inv.Titre + " | " + $inv.Attendu + $(if ($inv.Minimum) { " ou plus" } else { "" }) + " | " + $affiche + " | " + $etat + " |")
  if ($ok) {
    Ecrire ("    conforme  " + $inv.Titre + "  (" + $affiche + ")") "Green"
  } else {
    Ecrire ("    ECART     " + $inv.Titre + "  (" + $affiche + " au lieu de " + $inv.Attendu + ")") "Red"
  }
}

# ------------------------------------------------------------------ 3. tests
Ecrire ""
Ecrire "  == 3. les tests du lot ==" "White"
$testsTexte = ""
$testsOk = $false
$testsExecutes = $false
# Les tests ont leur propre compteur : les melanger aux invariants faisait
# afficher '9 sur 9' dans le tableau et '1 invariant en ecart' juste apres.
$ecartsTests = 0
if ($SansTests) {
  $testsTexte = "Non executes : l'option -SansTests a ete demandee."
} elseif (-not (Test-Path -LiteralPath (Join-Path $ProjectDir "node_modules/vitest"))) {
  $testsTexte = "Non executes : node_modules est absent. Lancez ``npm ci`` puis relancez le script sans -SansTests."
} else {
  $testsExecutes = $true
  Push-Location -LiteralPath $ProjectDir
  try {
    $ancien = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $ancienNoColor = $env:NO_COLOR
    $env:NO_COLOR = "1"
    $sortie = & npx vitest run tests/unit/quran-games-selecteur.test.ts --config vitest.unit.config.ts 2>&1 | Out-String
    $env:NO_COLOR = $ancienNoColor
    $ErrorActionPreference = $ancien
  } finally {
    Pop-Location
  }
  # Les codes de couleur sont retires avant tout : sous Windows la ligne des
  # tests arrive prefixee par une sequence ANSI, et une ancre ^ ne matche plus.
  if (-not $sortie) { $sortie = "" }
  $sortie = ($sortie -replace ([char]27 + '\[[0-9;]*[A-Za-z]'), '')
  # -cmatch, pas -match : sans la casse, la ligne 'Duration ... tests 10ms'
  # matcherait aussi et le rapport annoncerait la duree a la place du compte.
  $ligne = ($sortie -split "`r?`n" | Where-Object { $_ -cmatch '^\s*Tests\s+\d+' } | Select-Object -Last 1)
  if ($ligne) {
    $testsOk = ($ligne -cmatch 'Tests\s+17 passed')
    $testsTexte = "Commande : ``npx vitest run tests/unit/quran-games-selecteur.test.ts --config vitest.unit.config.ts``" + "`n`n" + "Resultat : ``" + $ligne.Trim() + "``"
    if (-not $testsOk) { $ecartsTests += 1 }
  } else {
    $testsTexte = "La sortie de vitest n'a pas pu etre lue. Sortie complete :`n`n``````" + "`n" + $sortie.Trim() + "`n``````"
    $ecartsTests += 1
  }
  if ($testsOk) { Ecrire "    17 tests verts" "Green" } else { Ecrire "    ECART : les 17 tests ne sont pas tous verts" "Red" }
}

# ------------------------------------------------------------------ 4. rapport
$ecarts = $ecartsFichiers + $ecartsInvariants + $ecartsTests
$verdictFichiers = if ($ecartsFichiers -eq 0) { "Les onze fichiers sont ceux qui ont ete mesures et valides." } else { "**" + $ecartsFichiers + " fichier(s) ne sont pas dans l'etat livre.**" }
$verdictInvariants = if ($ecartsInvariants -eq 0) { "Les neuf invariants tiennent." } else { "**" + $ecartsInvariants + " invariant(s) en ecart.**" }
$verdictTests = if (-not $testsExecutes) {
  "Les tests n'ont pas ete executes : le tableau ci-dessus ne dit rien d'eux."
} elseif ($ecartsTests -eq 0) {
  "Les dix-sept tests du lot passent."
} else {
  "**Les dix-sept tests ne sont pas confirmes verts.**"
}
$tuteurTexte = "A verifier chez vous : un tuteur doit pouvoir enregistrer une partie pour l'enfant dont il a la charge."
$tuteur = ""
try { $tuteur = LireTexte (Join-Path $ProjectDir "src/lib/qg-student-access.ts") } catch { $tuteur = "" }
if ($tuteur -match "guardianStudentIds" -or $tuteur -match "guardian") {
  $tuteurTexte = "Le fichier evoque desormais le lien de tutelle : le point a peut-etre ete traite depuis."
}

$date = Get-Date -Format "yyyy-MM-dd HH:mm"
$rapport = (Decoder $Modele).Replace("@@DATE@@", $date).Replace("@@PROJET@@", $ProjectDir)
$rapport = $rapport.Replace("@@FICHIERS@@", ($lignesFichiers -join "`n"))
$rapport = $rapport.Replace("@@INVARIANTS@@", ($lignesInvariants -join "`n"))
$rapport = $rapport.Replace("@@VERDICT_FICHIERS@@", $verdictFichiers)
$rapport = $rapport.Replace("@@VERDICT_INVARIANTS@@", $verdictInvariants)
$rapport = $rapport.Replace("@@TESTS@@", ($testsTexte + "`n`n" + $verdictTests))
$rapport = $rapport.Replace("@@TUTEUR@@", $tuteurTexte)

if (-not $OutDir) {
  $OutDir = Join-Path $ProjectDir ("verif-696-" + (Get-Date -Format "yyyyMMdd-HHmm"))
}
if (-not (Test-Path -LiteralPath $OutDir)) {
  New-Item -ItemType Directory -Path $OutDir -Force | Out-Null
}
$cheminRapport = Join-Path $OutDir "RAPPORT-VERIFICATION-696.md"
[System.IO.File]::WriteAllText($cheminRapport, $rapport, (New-Object System.Text.UTF8Encoding($false)))

# ------------------------------------------------------------------ 5. bilan
Ecrire ""
Ecrire "  == 4. bilan ==" "White"
Ecrire ("    fichiers   : " + ($Fichiers.Count - $ecartsFichiers) + " conformes sur " + $Fichiers.Count) $(if ($ecartsFichiers -eq 0) { "Green" } else { "Yellow" })
Ecrire ("    invariants : " + ($Invariants.Count - [Math]::Min($ecartsInvariants, $Invariants.Count)) + " sur " + $Invariants.Count) $(if ($ecartsInvariants -eq 0) { "Green" } else { "Yellow" })
if ($testsExecutes) {
  Ecrire ("    tests      : " + $(if ($ecartsTests -eq 0) { "17 verts" } else { "non confirmes" })) $(if ($ecartsTests -eq 0) { "Green" } else { "Red" })
} else {
  Ecrire "    tests      : non executes" "Yellow"
}
Ecrire ("    rapport    : " + $cheminRapport) "Cyan"
Ecrire ""
if ($ecarts -eq 0) {
  Ecrire "  LOT 696 CONFORME." "Green"
  exit 0
}
Ecrire ("  " + $ecarts + " ECART(S). Le detail est dans le rapport.") "Red"
exit 1

