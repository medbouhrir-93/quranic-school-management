# V5-6.13 — Absence signalée à la famille, transfert de classe, archivage

Trois manques de la feuille de route V5, dont deux qui obligeaient jusqu'ici à
modifier la base à la main.

## 1. V5.4 — La famille apprend l'absence

Le déclencheur n'existait pas : le plan quotidien et les devoirs notifiaient les
parents, les impayés aussi, **mais aucune absence**.

Désormais, dès qu'un registre est enregistré :

| Statut saisi | Ce que reçoit la famille |
| --- | --- |
| `absent` | « Absence enregistrée · Contactez l'école si elle est justifiée » |
| `excused` | « Absence justifiée enregistrée » (la justification est reconnue, pas réclamée) |
| `late` | **rien** — un message par retard deviendrait du bruit, donc serait ignoré |
| `present` | rien |

Deux garanties : **un seul message par élève et par date** (réenregistrer le
registre dix fois ne crée rien de plus), et **jamais** de message pour un élève
sans compte parent. Une notification qui échoue n'annule pas le registre : elle
est rattrapée, la présence reste enregistrée et auditée.

## 2. V5.5 — Transfert d'élève entre classes

`POST /api/students/transfer` — la direction seule. Le motif est **obligatoire**,
la classe de destination doit être active et **avoir une place** (capacité
respectée), un élève archivé ne se transfère pas, et l'audit conserve l'ancienne
classe, la nouvelle, l'auteur et le motif.

## 3. V5.5 — Archivage avec motif

`POST /api/students/archive` — le statut `archived` existait et les écrans le
respectaient, mais **aucune action ne permettait de l'atteindre**. Il s'obtient
maintenant avec un motif, une seule fois, et **rien n'est supprimé** : présences,
notes, paiements et historique restent lisibles — les présences passées continuent
de compter dans les rapports de classe.

## 4. Les deux boutons

Dans *Annuaire des élèves*, chaque ligne (direction) porte **Transférer** et
**Archiver**. Le motif est obligatoire, la liste des classes vient de l'école, et
le message d'erreur du serveur est affiché tel quel (« classe pleine (12/12) »,
« motif requis », « classe inactive ») au lieu d'un échec générique.

## Vérifications

- `tsc --noEmit` : aucune erreur.
- ESLint sur les fichiers du lot : aucun problème.
- `next build` : compilation réussie.
- `npx vitest run` : **243 tests passés, 1 ignoré**, dont **12 nouveaux** :
  - 6 tests unitaires sur la décision de notifier (retard ignoré, absence
    justifiée distinguée, élève sans parent, doublon dans le lot, marque stable) ;
  - 6 tests d'intégration : notification unique malgré un réenregistrement, retard
    silencieux, transfert refusé à un enseignant, motif obligatoire, classe pleine,
    classe identique, audit du transfert, archivage unique et **présences
    conservées**.

## Étapes

1. Poser `install_v5_6_13.py` à la racine du projet.
2. Fermer le serveur (`Ctrl+C`).
3. Lancer `python install_v5_6_13.py`, puis taper `O`.
4. Étape 8 : 243 tests.
5. Vérifier : marquer un élève absent dans le registre → son parent reçoit une
   notification (une seule, même après correction).
6. Annuaire des élèves → **Transférer** / **Archiver**, avec motif.
