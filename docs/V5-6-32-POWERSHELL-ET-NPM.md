# V5-6.32 — PowerShell refuse `npm` (et non l'inverse)

**Lot :** V5-6.32 · **Version installée :** `V5-BATCH-6.32`
**Base de données :** aucune modification. **Aucun fichier de code modifié.**

---

## Le message

```
PS C:\Projects\Quranic-School-Management> npm run lint:diagnostic
npm : File C:\Program Files\nodejs\npm.ps1 cannot be loaded because running scripts is
disabled on this system.                      CategoryInfo : SecurityError
```

Rien à voir avec le projet. Sous Windows, `npm` existe en trois exemplaires :
`npm.cmd` (pour l'invite de commandes), `npm` (pour Git Bash) et **`npm.ps1`** (pour
PowerShell). Windows refuse par défaut d'exécuter des scripts `.ps1` — donc PowerShell refuse
`npm.ps1`, et par conséquent **toute** commande `npm run …` tapée dans PowerShell.

L'installeur, lui, n'est pas concerné : il appelle directement `npm.CMD`
(votre journal le montre : `npm C:\Program Files\nodejs\npm.CMD`).

---

## Trois façons de passer, de la plus rapide à la plus durable

### 1. Tout de suite, sans rien changer

```powershell
npm.cmd run lint:diagnostic
```

Ou, sans npm du tout :

```powershell
node .\scripts\lint-diagnostic.mjs
```

`npm.cmd` est le vrai exécutable : il n'est pas soumis à la politique des scripts.

### 2. Pour de bon, sans droits administrateur (recommandé)

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

`RemoteSigned` autorise **les scripts locaux** (les vôtres) et exige une signature pour ceux
téléchargés d'Internet. C'est le réglage que Microsoft recommande pour les développeurs, il ne
vaut que pour votre compte, et il ne demande pas d'élévation. `npm`, `npm run dev`, `npm run
lint` fonctionnent ensuite normalement.

Pour revenir en arrière un jour :

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy Undefined
```

### 3. Depuis l'invite de commandes (cmd)

```bat
cd C:\Projects\Quranic-School-Management
npm run lint:diagnostic
```

`cmd` utilise `npm.cmd` : aucun réglage à toucher.

---

## Vérifier que c'est bien la politique et rien d'autre

```powershell
Get-ExecutionPolicy -List
```

Si `CurrentUser` affiche `Undefined` ou `Restricted`, c'est confirmé. Une sortie typique sur un
poste non configuré :

```
        Scope ExecutionPolicy
        ----- ---------------
MachinePolicy       Undefined
   UserPolicy       Undefined
      Process       Undefined
  CurrentUser       Undefined      ← c'est cette ligne qui bloque
 LocalMachine       Restricted
```

---

## Ce que ce lot contient

Rien d'autre que cette note, et le rappel dans le guide de dépannage. Aucun fichier de
l'application n'est touché : c'est un problème de poste, pas de code, et il ne justifiait pas
une modification du produit.
