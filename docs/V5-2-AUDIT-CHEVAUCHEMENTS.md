# V5-2 — Audit étendu, calendrier des remplacements, contrôles de chevauchement

Lot 2 du chantier **V5 — School Management & permissions** (priorités 1 à 3 de la feuille de route).
Il s'appuie sur le lot 1 (V5-BATCH-1.1) déjà installé chez vous et ne le remplace pas : il l'étend.

---

## 1. Ce que ce lot apporte

### 1.1 Audit étendu aux élèves, classes, paiements

Jusqu'ici, seules les actions « présences » et « remplacements » étaient tracées. Un administrateur
ne pouvait pas répondre à « qui a changé le niveau de cet élève ? », « qui a marqué cette scolarité
comme payée ? ».

Désormais chaque écriture administrative laisse une trace dans `school_audit_log` :

| Domaine | Actions tracées | Où |
| --- | --- | --- |
| Élèves | `student.create`, `student.update`, `student.delete` | `/api/resources/students` |
| Classes | `class_group.create`, `class_group.update`, `class_group.delete` | `/api/resources/classes` |
| Personnel | `staff.create`, `staff.update`, `staff.delete` | `/api/resources/staff` |
| Paiements | `payment.create`, `payment.settle` | `/api/resources/payments`, `/api/admin/finance` |
| Salaires | `payroll.create`, `payroll.settle` | `/api/admin/finance` |
| Dépenses / recettes | `expense.create`, `other_income.create` | `/api/admin/finance` |
| Élèves & enseignants AQ | `aq_student.*`, `aq_teacher.*` | `/api/ahl-alquran/users` |

Règles appliquées :

* **Seuls les champs modifiés** sont enregistrés sur une mise à jour (`metadata.changed` liste les
  colonnes). Une sauvegarde qui ne change rien n'écrit rien : pas de bruit dans l'historique.
* Les colonnes sensibles ne sont **jamais** écrites : `password_hash`, jetons de session, données
  audio. Un changement de mot de passe est enregistré comme un fait (`metadata.passwordChanged: true`),
  jamais comme une valeur.
* Une panne d'écriture d'audit **ne fait pas échouer** l'opération métier : elle est journalisée côté
  serveur. Le risque inverse (perdre une inscription parce que le journal a échoué) est écarté.

### 1.2 Journal d'audit utilisable au quotidien

L'onglet **Journal d'audit** propose maintenant :

* filtre par type d'entité (élèves, classes, paiements, salaires, remplacements…) ;
* filtre par action (`create`, `update`, `settle`, `create_override`…) — un verbe seul cherche la fin de
  l'action (`create` → tous les `*.create`), une action complète (`payment.settle`) est exacte ;
* filtre par numéro d'utilisateur et par plage de dates ;
* **pagination** (« Charger la suite ») par pages de 100, au lieu d'être plafonné à 100 lignes ;
* **détail dépliable** avant/après sur chaque ligne ;
* export CSV respectant les filtres, avec la colonne `metadata`.

### 1.3 Calendrier des remplacements

Nouvelle vue **Calendrier** dans l'onglet Remplacements :

* grille mensuelle, navigation mois précédent / suivant ;
* une puce par remplacement et par jour couvert (`groupe · remplaçant`), couleur selon l'état
  (actif aujourd'hui / programmé ou expiré / révoqué) ;
* clic sur un jour → liste des couvertures de ce jour, avec la dérogation éventuelle et son motif ;
* l'API accepte `?from=&to=` : le panneau ne télécharge que la fenêtre utile.

### 1.4 Contrôles de chevauchement (le cœur du lot)

Trois conflits sont détectés **côté serveur**, sur les vraies fenêtres horaires :

| Conflit | Signification | Forçable ? |
| --- | --- | --- |
| `group_already_covered` | ce groupe est déjà couvert par une autre délégation sur la période | **jamais** |
| `holder_busy` | le titulaire remplace lui-même un autre groupe sur la période | **jamais** |
| `substitute_busy` | le remplaçant couvre déjà un autre groupe sur la période | **oui, avec motif écrit** |

Points importants :

* les fenêtres sont **semi-ouvertes** `[début, fin)` : deux vacations qui se touchent (fin de l'une =
  début de l'autre) ne sont **pas** en conflit. Le remplacement « lundi 8h–12h » puis « lundi 12h–16h »
  est accepté ;
* la vérification et l'écriture se font **dans la même transaction**, sous un verrou consultatif
  PostgreSQL (`pg_advisory_xact_lock`) : deux créations simultanées ne peuvent pas passer toutes les
  deux ;
* un bouton **« Vérifier les chevauchements »** fait un essai à blanc (`action: "check"`) sans rien
  écrire ;
* une prolongation (`extend`) est soumise au même contrôle : impossible d'étendre une délégation
  jusqu'à recouvrir une autre.

**Dérogation explicite.** Le forçage d'un `substitute_busy` (co-enseignement, Halaqa partagée) exige
un motif d'au moins 10 caractères. Il est stocké dans `teacher_replacements.overlap_override*`,
contraint par un CHECK en base, tracé dans l'audit sous l'action `replacement.create_override`, et
affiché dans la liste et le calendrier par une pastille « dérogation ».

**Changement d'index assumé.** Le lot 1 créait `teacher_replacement_active_unique` sur
`(school, group_id, substitute_user_id) WHERE status='active'` : ce verrou global interdisait une
**seconde fenêtre non chevauchante** pour le même remplaçant (par exemple la première semaine
d'octobre puis la dernière). Il est remplacé par un index simple + le contrôle par fenêtres, strictement
plus précis. L'historique existant n'est pas réinterprété.

---

## 2. Base de données

Migration : `drizzle/0002_v5_audit_conflicts.sql` (transactionnelle, rejouable, non destructive).
Rollback : `drizzle/0002_v5_audit_conflicts.down.sql` (ne supprime que les objets du lot 2 et
**restaure** `teacher_replacement_active_unique` si les données le permettent, sinon NOTICE).

Ajouts :

* `teacher_replacements.overlap_override` (booléen, défaut `false`),
  `overlap_override_reason`, `overlap_override_by`, `overlap_override_at` ;
* contrainte `teacher_replacement_overlap_override_reason` : une dérogation sans motif est impossible ;
* index `teacher_replacement_active_window_idx`, `teacher_replacement_calendar_idx`,
  `teacher_replacement_group_window_idx`, `teacher_replacement_holder_idx` ;
* index `school_audit_action_idx`, `school_audit_type_time_idx` (filtres du journal) ;
* suppression de `teacher_replacement_active_unique` (voir §1.4).

---

## 3. Tests ajoutés (29)

`tests/integration/replacements-conflicts.test.ts` (15) — arithmétique des fenêtres, les trois types de
conflit, refus/acceptation, dérogation avec et sans motif, essai à blanc, prolongation conflictuelle,
remplacement révoqué non bloquant, filtres `from`/`to` du calendrier, visibilité par rôle.

`tests/integration/audit-coverage.test.ts` (8) — création/modification/suppression d'élève avec diff de
champs, absence d'entrée pour une sauvegarde sans changement, création de classe, création + règlement
d'un paiement, création/modification d'un compte AQ sans jamais stocker de mot de passe, filtres et
pagination de l'API d'audit, refus des non-admins.

`tests/unit/calendar-days.test.ts` (5) — arithmétique grégorienne du calendrier (mois bissextiles,
premier jour du mois, changement d'année, bornes inclusives).

`tests/integration/down-migration.test.ts` (+1) — le rollback 0002 ne perd ni remplacement ni entrée
d'audit, et ne restaure l'ancien index unique que si les données le permettent.

Total du lot : **104 tests** (75 du lot 1 + 29), tous verts sur une base reconstruite depuis la sauvegarde.

---

## 4. Points non vérifiés (à contrôler chez vous)

* Rendu navigateur réel des trois vues (liste, calendrier, journal) en français, arabe (RTL) et anglais.
* PostgreSQL 18 : les tests tournent sur PostgreSQL 17 dans mon environnement isolé ; aucune fonction
  utilisée n'est nouvelle (`pg_advisory_xact_lock` existe depuis 8.2).
* Votre configuration ESLint maison : le lint du lot est vérifié avec `typescript-eslint` +
  `react-hooks` 7.x (plus strict), mais votre `next/core-web-vitals` peut signaler autre chose.

---

## 5. Lot suivant

V5-3 proposé : feuille de présence des enseignants vue « semaine », journal des corrections de paie,
et export PDF du rapport mensuel d'activité — à confirmer selon ce que vous constatez à l'usage.
