# V5-3.2 — Répertoire des enseignants, comptes et liaison classe ⇄ enseignant

Correctif du lot 3, après le retour d'usage de l'école (24 novembre 2026).

---

## 1. Le problème constaté

1. **« J'ajoute une classe : ça marche. J'ajoute un enseignant : rien ne se met à jour
   dans *Présence des enseignants*. La partie finance, elle, est correcte. »**
2. **« Si je choisis une classe, je dois voir l'enseignant dans la colonne suivante ;
   et si je choisis un enseignant, je dois voir la classe affectée. »**

Les deux symptômes ont la même origine technique, et le second en découle.

## 2. La cause exacte

| Écran | Table écrite | Clé utilisée |
| --- | --- | --- |
| Enseignants & employés (`staff`) | `staff` | `staff.id` |
| **Paie** (elle fonctionne) | `teacher_payroll` | `teacher_payroll.otrojah_staff_id` → `staff.id` |
| **Présence / feuille d'heures** (elle ne voit rien) | `teacher_attendance` | `teacher_attendance.teacher_id` → **`users.id`** |

Le formulaire « Ajouter un enseignant » n'écrit **que** la ligne `staff` : aucun compte
`users` n'est créé, donc `staff.user_id` reste vide. Or l'ancien répertoire filtrait
`staff.user_id IS NOT NULL` : l'enseignant était **silencieusement écarté** de la
présence et de la feuille d'heures — alors que la paie, indexée sur `staff.id`,
continuait de l'afficher. D'où l'asymétrie signalée.

Deuxième défaut, distinct : la liste des classes était construite avec la jointure
`classes.teacher_id → staff.user_id`, mais la valeur était **jetée** au moment de
renvoyer les options (`{id, name}`). Le lien existait donc en base et n'arrivait jamais
au navigateur : impossible de faire suivre l'enseignant à la classe.

Troisième défaut, latent : le filtre `status = 'active'` est sensible à la casse. Une
ligne héritée `status = 'Active'` ou `NULL` était considérée comme inactive, donc
invisible elle aussi.

## 3. Ce qui a été corrigé

### a. Répertoire complet, même sans compte — `src/lib/school-access.ts`

Nouvelle source de vérité : `listTeacherDirectory(school)` renvoie **tous** les
enseignants d'une école avec leur `staffId`, leur `userId` (s'il existe), `hasAccount`,
`active` et leurs `groupIds`.

- `listActiveTeachers()` (remplacements, feuille, paie) s'appuie dessus : seuls les
  enseignants réellement capables de porter des heures sont proposés.
- Tolérance de statut : `NULL`, `''`, `'Active'`, `'TEACHER'`… sont acceptés ;
  seuls `inactive/archived/left/terminated/suspended/disabled/deleted` (et leurs
  équivalents français) sont écartés (`isInactiveStatus`).
- **Ahl Al-Quran** : un utilisateur promu enseignant par une Halaqa
  (`aq_halaqa_teachers`) est désormais inclus même si son rôle est resté `student`.
  Plusieurs enseignants par Halaqa sont pris en charge (relation N‑N).

### b. Compte créé (ou rattaché) automatiquement — `ensureTeacherAccounts()`

À l'ajout **et** à la modification d'un employé (`POST`/`PATCH /api/resources/staff`),
l'application :

1. rattache la ligne `staff` au compte `users` de même e‑mail, s'il existe ;
2. sinon crée ce compte (`role='teacher'`) pour que les heures puissent être saisies.

Le mot de passe de ces comptes est **volontairement inutilisable**
(`unusable-<aléa>`, sans `sel:clé` → `verifySchoolPassword()` refuse toujours) : ce
compte sert d'identité pour les heures, **pas** d'accès au portail. L'accès reste
provisionné séparément, avec un vrai mot de passe.

L'opération est idempotente : deux exécutions créent au plus un compte.

### c. Rattrapage des enseignants déjà saisis — migration `0004`

`drizzle/0004_v5_teacher_accounts.sql` applique le même traitement à l'existant :
lien par e‑mail, puis création des comptes manquants, avec un `NOTICE` récapitulatif :

```
0004: 7 enseignant(s) sur 8, compte(s) rattaché(s), 1 sans compte (e-mail manquant ou en conflit).
```

Le script `down` est **non destructif** (simple message) : supprimer ces comptes ferait
perdre le lien entre les heures déjà saisies et les personnes concernées.

### d. Liaison classe ⇄ enseignant dans les deux sens — API + interface

- `GET /api/teacher-attendance` renvoie désormais
  `groups[].teacherIds` **et** `teachers[].groupIds` (plus `unlinked[]`, la liste des
  enseignants encore sans compte).
- Panneau « Présence des enseignants » :
  - choisir une **classe** sélectionne automatiquement son enseignant et affiche son nom ;
  - choisir un **enseignant** restreint la liste des classes aux siennes et, s'il n'en a
    qu'une, la sélectionne ;
  - chaque option est annotée : `Classe CM1 — Oustad Youssef`, `Oustad Bilal — classe CM2`,
    `… — aucune classe` ;
  - une ligne de rappel affiche les deux correspondances en clair ;
  - si des enseignants n'ont pas de compte, une bannière les liste avec le bouton
    **« Créer / lier les comptes maintenant »** (action `repair-teacher-accounts`,
    réservée à la direction, journalisée dans l'audit).

### e. Journalisation

Nouvelle action d'audit `teacher_attendance.repair_accounts` (acteur, avant/après).
Le rattachement automatique à l'ajout d'un employé passe par l'audit `staff` existant
(create/update).

## 4. Vérifications exécutées

- `tsc --noEmit` : OK.
- ESLint sur les fichiers du lot : 0 problème.
- `next build` : OK.
- `vitest run` : **129 tests**, 11 fichiers, verts sur **deux** baselines :
  - schéma pré‑V5 standard (`0000_baseline.sql`) ;
  - schéma réel de l'école (V5‑1 + V5‑2 appliqués + index unique hérité).

Nouveaux tests :

| Fichier | Ce qui est vérifié |
| --- | --- |
| `tests/integration/teacher-directory.test.ts` | enseignant sans compte listé mais non proposable ; rattachement idempotent ; réutilisation d'un compte de même e‑mail ; statuts `'Active'`/`NULL`/`inactive` ; liaison classe ⇄ enseignant (Otrojah) ; Halaqa à plusieurs enseignants (Ahl Al-Quran) ; migration 0004 rejouable |
| `tests/integration/api-attendance.test.ts` | `groups[].teacherIds` / `teachers[].groupIds` ; `unlinked[]` ; `repair-teacher-accounts` refusé à un enseignant (403) et accepté à la direction ; saisie d'heures réussie juste après le rattachement |

## 5. Ce que l'école doit voir après installation

1. **Enseignants & employés → ajouter un enseignant** → il apparaît immédiatement dans
   *Présence des enseignants*, dans la feuille hebdomadaire et dans la paie.
2. **Présence des enseignants → choisir une classe** → l'enseignant se remplit tout seul
   (et inversement).
3. Les enseignants déjà saisis avant cette version sont rattrapés par la migration 0004.
   Si l'un d'eux n'a pas d'e‑mail exploitable, il est listé dans la bannière ambre du
   panneau : il suffit de compléter son e‑mail dans la fiche employé, puis de cliquer
   **Créer / lier les comptes maintenant**.
4. La paie ne change pas : elle continue de pointer `staff.id` (aucune donnée déplacée).

## 6. Limites assumées

- Un enseignant sans e‑mail ne peut pas recevoir de compte automatique (le compte est
  nécessaire pour saisir des heures). L'interface le dit explicitement au lieu de le
  masquer.
- Les comptes créés automatiquement ne donnent pas accès au portail : l'activation de
  l'accès (mot de passe réel) reste une opération de direction.
- Aucune donnée n'est supprimée ni déplacée par cette version : 0004 n'ajoute que des
  lignes `users` manquantes et remplit `staff.user_id`.
