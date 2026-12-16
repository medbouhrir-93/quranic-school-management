# V5-6.16 — Justification d'absence avec pièce jointe · historique individuel des présences

**Lot** : V5-BATCH-6.16 · **Migration** : `0009_v5_attendance_justifications.sql` (**additive**) · **Aucune donnée supprimée**

---

## 1. Ce qui manquait

L'audit de la feuille de route l'avait classé « partiel » : le statut `excused`
existait, mais il n'y avait **aucun moyen de justifier une absence** — ni de
joindre un document, ni de savoir qui avait décidé quoi, ni de relire un élève
sur l'année. Un parent qui demandait « combien d'absences depuis la rentrée, et
lesquelles sont justifiées ? » obligeait la direction à compter à la main.

## 2. Trois distinctions que le lot rend visibles

Ces règles ne sont pas des commentaires dans le code : elles sont dans
`src/lib/absence-justification.ts`, testées une par une, et **les messages
affichés à la famille sont les mêmes que ceux du module**.

1. **Un oubli de saisie n'est pas une absence.** S'il n'existe aucune ligne de
   registre pour ce jour, la demande est refusée avec le message : « Aucune
   absence n'est enregistrée à cette date. Un jour non saisi n'est pas une
   absence : l'école doit d'abord remplir le registre. » Aucune ligne fantôme
   n'est créée.
2. **Un retard n'est pas une absence.** Une justification déposée sur un retard
   est refusée (`is_late`), et une décision d'acceptation ne transforme jamais
   une présence ou un retard : la fonction de décision renvoie le statut
   inchangé.
3. **Une absence justifiée est reconnue, pas réclamée.** Une fois acceptée,
   l'absence passe à `excused` et la famille reçoit : « Absence justifiée :
   reconnue par l'école, aucune démarche supplémentaire n'est demandée. »

## 3. Validation à deux temps

Comme pour les questionnaires : **une demande ne change rien au registre**.

| Étape | Qui | Effet sur `attendance` |
|---|---|---|
| Dépôt (motif + pièce jointe facultative) | parent de l'enfant, enseignant en charge, direction | **aucun** — la demande est `pending` |
| Acceptation | direction, enseignant en charge | `absent` → `excused` |
| Refus | idem | inchangé (`absent`) |

Une demande déjà traitée ne se rejoue pas : la route répond **409** en nommant
son état (« Cette demande est déjà traitée : Justification acceptée »). Une
décision est un acte daté, pas un bouton qu'on represse.

## 4. Pièce jointe

- Formats acceptés : **PDF, JPEG, PNG, WEBP** — et rien d'autre (un ZIP n'est pas
  une preuve lisible par l'école).
- Taille maximale : **2 Mio**, contrôlée sur la taille réelle du fichier, pas sur
  la longueur de la chaîne base64.
- Contenu stocké **dans la ligne** (comme les prises audio du Studio) : l'école
  n'a pas de stockage objet, et un lien externe perdu rendrait une absence
  injustifiable après coup.
- Le contenu **n'est jamais inclus dans les listes** : il sort par
  `/api/attendance/justifications/[id]/file`, qui vérifie le droit d'accès et
  **journalise chaque lecture** (donnée personnelle).
- Empreinte SHA-256 conservée : permet de vérifier qu'un document n'a pas été
  remplacé.

## 5. Historique individuel des présences

`GET /api/attendance/history?studentId=12` (JSON) et `…&format=csv` (fichier
UTF-8 avec BOM, ouvrable dans Excel). Conventions **identiques au rapport
mensuel V5.4**, pour qu'aucun écran ne contredise un autre :

- les **jours renseignés** sont le seul dénominateur ; un jour non saisi ne
  compte ni comme présence ni comme absence ;
- un **retard** compte comme présence dans le taux, mais reste compté à part ;
- **absence justifiée** et **non justifiée** sont deux colonnes distinctes ;
- une demande **en attente** ne modifie aucun chiffre (compteur dédié) ;
- un élève sans aucun jour renseigné affiche « non calculable », **jamais 0 %** ;
- une absence redéposée garde l'état de la **demande la plus récente**.

## 6. Périmètre d'accès (cohérent avec la V5.1)

| Rôle | Voit l'historique | Dépose une justification | Décide |
|---|---|---|---|
| Direction | tous les élèves | oui | oui |
| Enseignant | **ses élèves** (remplacements actifs compris) | oui | oui |
| Parent | **ses enfants** | oui | non |
| Élève | **lui-même** | — | non |

Un enseignant hors périmètre reçoit **403**, et le test vérifie qu'**aucune ligne
n'est créée** en base après la tentative.

## 7. Écrans

- **Fiche élève** (direction et enseignant) : synthèse (jours renseignés,
  présences, retards, absences justifiées / non justifiées, taux), frise des
  événements, boutons *Accepter* / *Refuser* sur les demandes en attente,
  bouton *Justifier* sur chaque absence non justifiée, lien vers la pièce jointe,
  export CSV.
- **Espace famille** : le même panneau, en version courte — le parent dépose une
  justification avec photo ou PDF, et lit « l'école examine cette justification ;
  l'absence reste inchangée jusque-là ».
- Textes **FR et AR** ajoutés au dictionnaire (`src/i18n/dict/domain-b.ts`).

## 8. Migration

`drizzle/0009_v5_attendance_justification.sql` — **une seule table additive**,
plus deux index :

- `attendance_justifications` (liée à `attendance` et `students`, suppressions en
  cascade) ;
- `attendance_justifications_student_idx` (lecture par élève) ;
- `attendance_justification_pending_unique` (index unique **partiel** : une seule
  demande en attente par absence — une famille qui appuie deux fois ne crée pas
  de doublon, alors que l'historique des demandes reste complet).

Le script `down` ne retire que ces trois objets. Aucune colonne de `attendance`,
`students`, `payments` n'est touchée.

## 9. Tests

- `tests/unit/absence-justification.test.ts` — **22 cas**, sans base : refus d'un
  jour non saisi, d'un retard, d'une présence ; tailles et formats de pièce
  jointe ; décisions ; historique (retard compté comme présence, mois, demande en
  attente neutre, taux non calculable, CSV).
- `tests/integration/attendance-justification.test.ts` — **15 cas** sur base
  réelle et routes HTTP : dépôt accepté sans toucher au registre, refus `no_record`
  / `is_late`, doublon `already_pending`, 403 hors périmètre **sans écriture**,
  parent sur son enfant, acceptation → `excused` + notification à la famille,
  refus → `absent`, décision non rejouable, pièce jointe téléchargée à
  l'identique et refusée hors périmètre, historique JSON et CSV.

## 10. Installation

```
npm ci
python3 install_v5_6_16.py --project /chemin/vers/projet --yes
```

Le journal nomme chaque fichier et chaque migration traités ; en cas d'échec, il
nomme l'objet fautif. En cas d'échec après migration, le script `down` de `0009`
ne supprime que la table des justifications — jamais le registre de présence.

## 11. Vérification, en 5 étapes

1. Ouvrir la fiche d'un élève, section **Historique des présences** : les
   chiffres s'affichent, et un élève sans registre affiche « aucune présence
   enregistrée », pas 0 %.
2. Sur une absence non justifiée, cliquer **Justifier**, saisir un motif de 10
   caractères au moins, joindre un PDF : la demande passe « en attente » et le
   statut du registre **ne change pas**.
3. Cliquer **Accepter** : l'absence devient « justifiée » et la famille reçoit la
   notification « Absence justifiée : reconnue ».
4. Rejouer une décision sur la même demande : le refus est explicite (409).
5. Cliquer **Exporter CSV** : le fichier s'ouvre dans Excel avec les accents
   corrects, et distingue retards, absences justifiées et non justifiées.
