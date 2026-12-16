# V5-6.17 — Années scolaires et réinscriptions

**Lot** : V5-BATCH-6.17 · **Migration** : `0010_v5_academic_years.sql` (**additive**) · **Aucune donnée déplacée**

---

## 1. Le problème de fond

Jusqu'ici, « réinscrire un élève » n'avait aucun sens dans les données. Un élève
existait une fois, avec **une seule classe**, et le passage d'une année à l'autre
se faisait en écrasant l'ancien état. Deux conséquences :

- impossible de savoir **qui était inscrit l'an dernier**, ni dans quelle classe ;
- impossible de **préparer la rentrée suivante** sans toucher à l'année en cours.

Ce lot ajoute une **couche** « année scolaire » au-dessus de l'existant : ni
`students`, ni `attendance`, ni `memorizations`, ni `payments` ne sont modifiés.

## 2. Trois règles, écrites et testées

Elles sont dans `src/lib/academic-year.ts`, pures, et les messages affichés sont
ceux du code :

1. **Une seule année active.** Deux rentrées simultanées feraient diverger toutes
   les listes. L'invariant est porté **par la base** (index unique partiel
   `academic_years_one_active`) ; le module le vérifie **avant** d'écrire pour
   renvoyer une phrase claire : « L'année « 2026-2027 » est encore active.
   Clôturez-la d'abord… », avec l'identifiant de l'année en cours.
2. **Une inscription par élève et par année.** Réinscrire deux fois met à jour la
   même ligne (unicité `student_id, year_id`) : une école qui reclique ne crée pas
   de doublon. Un élève déjà réinscrit est **écarté avec sa raison**, pas ignoré
   silencieusement.
3. **Une année clôturée n'accueille plus personne.** On ne réinscrit pas dans le
   passé : il faut rouvrir l'année, acte explicite et journalisé.

## 3. Validation à deux temps, comme ailleurs

| Étape | Effet |
|---|---|
| Réinscription (un élève ou **une sélection entière**) | ligne `pending` — **rien d'autre ne change** |
| Validation | la classe de l'année est appliquée à l'élève |
| Refus | aucun changement pour l'élève |

Point important : **une réinscription en attente ne déplace pas l'élève**. Il reste
dans sa classe actuelle jusqu'à la validation. C'est ce que la route applique et
ce qu'un test vérifie.

## 4. Élèves archivés

Un élève archivé ou diplômé **reste dans le tableau** — c'est précisément celui
qu'on réinscrit volontairement. Sa validation le **réactive** (`archived` →
`active`), et le message le dit. Les autres statuts (`paused`) ne sont pas
touchés : la réinscription ne décide pas à la place de l'école.

## 5. Lots et raisons

Une réinscription en lot (jusqu'à **500 élèves**) renvoie, **pour chaque élève
écarté**, son identifiant, son nom et la raison :

```json
{ "created": 12, "updated": 0, "skipped": [{ "studentId": 42, "name": "…",
  "reason": "Cet élève est déjà réinscrit dans cette année." }] }
```

Pas de « 0 créé » sans explication — la règle du journal qui nomme s'applique
aussi ici.

## 6. Ce que voit la direction

Nouvel onglet **« Année scolaire & réinscriptions »** dans *Gestion de l'école* :

- liste des années avec statut (préparée / en cours / clôturée), boutons
  **Ouvrir** et **Clôturer** ; libellé suivant proposé automatiquement
  (« 2027-2028 ») ;
- tableau de réinscription de l'année choisie : recherche, filtre
  (non réinscrits / en attente / réinscrits), classe cible, cases à cocher,
  **« Réinscrire la sélection »**, **Valider** / **Refuser**, badges
  « réactivation » sur les élèves archivés ;
- compteurs : élèves, non réinscrits, en attente, réinscrits ;
- **export CSV** du tableau (BOM UTF-8, ouvrable dans Excel).

Textes **FR et AR** ajoutés au dictionnaire.

## 7. Accès

| Action | Qui |
|---|---|
| Lire la liste des années | direction, enseignants, personnel |
| Créer / ouvrir / clôturer une année | **direction seule** |
| Voir et modifier le tableau de réinscription | **direction seule** (données familiales et scolaires) |

Un enseignant reçoit **403** sur le tableau de réinscription.

## 8. Migration

`drizzle/0010_v5_academic_years.sql` — deux tables additives et quatre index :

- `academic_years` : libellé, dates, statut (`draft` / `active` / `closed`),
  contrainte `starts_on < ends_on` et libellé non vide ;
- `student_enrollments` : élève, année, classe, statut (`pending` / `confirmed` /
  `refused` / `withdrawn`), demandeur, décideur, dates ;
- `academic_years_one_active` : **une seule année active par école** ;
- `academic_years_school_label_unique`, `student_enrollments_student_year_unique`,
  `student_enrollments_year_idx`.

Le script `down` ne retire que ces objets. Une école qui annule l'installation
retrouve ses élèves, ses classes et son historique **intacts**.

> ⚠️ Correctif de harnais inclus : le motif qui énumère les migrations était
> `^000\d+_v5_`, qui **ignorait silencieusement** tout fichier à partir de
> `0010`. Il est devenu `^\d{4}_v5_` dans `tests/integration/global-setup.ts` **et**
> dans l'installateur : une migration qui n'entre pas dans l'inventaire du harnais
> est exactement le genre d'oubli que ce lot devait rendre impossible.

## 9. Tests

- `tests/unit/academic-year.test.ts` — **19 cas** sans base : dates réelles (29
  février), ordre, libellé déjà pris, chevauchement nommé, année active unique,
  refus d'une année clôturée, doublon de réinscription, réutilisation de la ligne
  après refus, réactivation d'un archivé, tableau et CSV.
- `tests/integration/academic-years.test.ts` — **17 cas** sur base réelle et
  routes HTTP : création en `draft`, libellé pris (409), chevauchement (409),
  deuxième année active refusée en la nommant, ouverture après clôture, 403 hors
  direction, lot de réinscriptions sans déplacement d'élève, raison d'exclusion,
  année clôturée, validation qui applique la classe et réactive, refus sans effet,
  décision non rejouable, notification à la famille, tableau 403/200, CSV, et
  script `down` qui ne touche pas aux élèves.

## 10. Installation

```
npm ci
python3 install_v5_6_17.py --project /chemin/vers/projet --yes
```

Le journal nomme chaque fichier et chaque migration ; en cas d'échec, il nomme
l'objet fautif. L'étape 6 vérifie en base : **2 tables**, **4 index**, et
**jamais plus d'une année active**.

## 11. Vérification, en 6 étapes

1. Ouvrir **Gestion de l'école → Année scolaire & réinscriptions**.
2. Créer l'année proposée (ex. `2027-2028`) : elle apparaît **« Préparée »** et
   ne s'ouvre pas toute seule.
3. Cliquer **Ouvrir** : si une année est déjà en cours, le refus la nomme ; il
   faut la **Clôturer** d'abord.
4. Sélectionner plusieurs élèves **non réinscrits**, choisir une classe cible,
   cliquer **Réinscrire la sélection** : tous passent « En attente ».
5. **Valider** un élève : sa classe change, et un élève archivé est réactivé.
   **Refuser** un autre : rien ne change pour lui.
6. Cliquer **Exporter en CSV** : le tableau s'ouvre dans Excel, avec les compteurs
   en tête et la mention « non réinscrit » pour les autres.
