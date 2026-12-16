# V5-6.65 — Les rôles et leurs droits deviennent des données

**Date :** 2026-12-02 · **Lot :** 6.65 (premier de la paire 6.65 / 6.66) · **Installeur :** `install_v5_6_65.py`

## Le problème, dit simplement

Les droits étaient écrits dans le code. `permissions.ts` reçoit aujourd'hui un
catalogue de quinze droits et quatre rôles ; avant ce lot, chaque écran décidait
seul, en comparant `user.role === "admin"`. Une école qui voulait laisser sa
comptable voir les finances, ou retirer le studio à un élève, n'avait aucun
moyen de le dire — sauf en modifiant le code.

Ce lot ne change **aucun** droit. Il rend les droits modifiables.

## Ce qui a été construit

| Fichier | Rôle |
|---|---|
| `src/lib/permissions.ts` | Le catalogue, pur : `PERMISSIONS` (15 droits, 5 groupes), `DEFAULT_PERMISSIONS`, `parsePermissions`, `hasPermission`, `permissionGroups`, `summarize`, `diffPermissions`, `isDefault`, `rolesForSchool`, `roleLabelKey` |
| `drizzle/0023_v5_roles_permissions.sql` (+ `.down.sql`) | Deux tables : `roles` (`configured`) et `role_permissions` ; sept lignes semées, toutes en `configured = false` |
| `src/lib/roles.ts` | Lecture/écriture tolérante : `rolesAvailable` (`to_regclass`), `effectivePermissions`, `listRoles`, `saveRolePermissions`, `resetRole` |
| `src/app/api/admin/roles/route.ts` | `GET` (ses propres droits, et la matrice pour qui gère les rôles) · `PATCH` (enregistrer / rétablir) |
| `src/lib/navigation.ts` | Un champ `permission?` sur huit entrées, `canOpenGroup`, `granted?` accepté partout |
| `src/db/schema.ts` | `roles`, `rolePermissions` (append, aucune table existante touchée) |

## Les quinze droits

| Groupe | Droits |
|---|---|
| `pilotage` | `school.view` |
| `eleves` | `students.view`, `students.edit`, `family.view`, `learning.own` |
| `pedagogie` | `teaching.manage`, `attendance.manage`, `studio.use`, `practice.use` |
| `argent` | `finance.view`, `finance.edit`, `finance.followup` |
| `administration` | `school.staff`, `audit.view`, `roles.manage` |

Les défauts sont **exactement** ce que le code faisait au 6.64 :

| Rôle | Défauts |
|---|---|
| `admin` | les 15 |
| `teacher` | `school.view`, `students.view`, `teaching.manage`, `attendance.manage`, `studio.use`, `practice.use`, `learning.own`, `audit.view` (8) |
| `parent` | `family.view`, `learning.own`, `studio.use`, `practice.use` (4) |
| `student` | idem `parent` (4) |

Ahl Al-Quran a trois rôles : **pas de `parent`**. La liste blanche est fermée —
`effectivePermissions("ahl-alquran", "parent")` répond `[]`.

## Trois décisions qui comptent

**1. `configured` n'est pas « absence de lignes ».** Un rôle enregistré avec
zéro droit (`[]`) est un état légitime — « ce rôle ne peut plus rien » — et il
doit rester distinct de « pas encore configuré ». Sans le drapeau, une école qui
retire tous les droits d'un rôle le verrait silencieusement récupérer les
défauts au rechargement suivant.

**2. La table peut manquer, et ce n'est pas une panne.** Une base qui n'a pas
reçu la migration 0023 continue de fonctionner : `rolesAvailable()` lit
`to_regclass`, l'écran affiche une phrase, et la plateforme applique ses défauts.
Jamais de 500, jamais de « tout permis ».

**3. L'administration ne peut pas se désarmer.** `saveRolePermissions` refuse
(409) un enregistrement du rôle `admin` qui ne contient pas `roles.manage`. La
règle est dans la couche serveur, pas seulement dans l'écran : un clic
malheureux qui retirerait la main à la direction coûterait une restauration de
base.

**Retour arrière = retour aux défauts, pas copie des défauts.** `resetRole`
efface la configuration (`configured = false`) au lieu de réécrire les défauts en
lignes. L'école qui rétablit les défauts suit les défauts des versions futures ;
celle qui a personnalisé garde les siens.

## Journalisation

Chaque écriture passe par `writeAudit` (`school_audit_log`) :

- `role.permissions.updated` — avec `before`, `after`, et le diff exact
  (`metadata.added`, `metadata.removed`) ;
- `role.permissions.reset` — même forme.

Un changement de droits sans trace est un changement qu'on ne peut pas
expliquer trois mois plus tard, quand quelqu'un demande « pourquoi Ahmed ne voit
plus les finances ? ».

## La route

```
GET  /api/admin/roles[?school=ahl-alquran]     → { school, available, role, mine, roles? }
PATCH /api/admin/roles[?school=ahl-alquran]     → { role: {...}, added, removed, mine }
     body: { roleKey, permissions: [...] }  ou  { roleKey, reset: true }
```

`mine` est toujours renvoyé : c'est lui qui décide du menu. `roles` n'est renvoyé
qu'à qui détient `roles.manage`. `PATCH` vérifie l'origine, exige
`application/json` (415), et répond 403 / 400 / 503 / 409 selon le cas — sans
jamais laisser passer une écriture non journalisée.

## Vérifications

| Contrôle | Résultat |
|---|---|
| `npx tsc --noEmit` | 0 erreur |
| `npx eslint . --max-warnings=0` | 0 erreur, 0 avertissement |
| `npx vitest run tests/unit/permissions.test.ts tests/unit/roles.test.ts tests/unit/navigation.test.ts` | 14 + 13 + 13 = **40/40** |
| `npx vitest run` (complet, en fin de paire) | 1002 passés, 1 ignoré |
| `npx next build` | 75 routes, `/api/admin/roles` présente |
| Non-régression | hors de la base de test, `roles` et `role_permissions` restent vides ⇒ défauts identiques au 6.63 |
