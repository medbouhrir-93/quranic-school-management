# V5-6.66 — L'écran des rôles, et les droits qui s'appliquent vraiment

**Date :** 2026-12-02 · **Lot :** 6.66 (second de la paire 6.65 / 6.66) · **Installeur :** `install_v5_6_66.py`

Le 6.65 a rendu les droits modifiables. Ce lot les rend **visibles et actifs** :
un écran pour les changer, et un menu qui obéit aux droits reçus — dans les deux
écoles.

## L'écran `RoleManager`

| Fichier | Ce qu'il fait |
|---|---|
| `src/components/school-admin/role-manager.tsx` | La matrice : les rôles à gauche (modèle `SectionNav` : titre, une ligne, deux chiffres), les quinze droits à droite, groupés par question |
| `src/components/views/school-admin.tsx` | Neuvième section `roles` de إدارة المدرسة, **réservée à la direction** |
| `src/components/ahl-alquran/aq-dashboard.tsx` | Troisième onglet de `people` (élèves · enseignants · **rôles**), mêmes composants |
| `src/i18n/dict/domain-f.ts` | Les libellés : ar / fr / en, sans exception |

Trois choses que l'écran fait exprès :

1. **Cocher n'est pas décider.** Rien n'est enregistré tant qu'on ne clique pas
   « Enregistrer ce rôle » ; le bouton reste inerte quand rien n'a bougé.
2. **Il dit d'où viennent les droits.** Chaque rôle porte « défauts de la
   plateforme » ou « personnalisé par l'école », et la date du dernier
   changement. Une matrice sans provenance ne s'explique pas.
3. **Il refuse de désarmer l'administration** : le droit `roles.manage` du rôle
   `admin` est verrouillé (cadenas), et la phrase est écrite sous la matrice —
   avant que le serveur ne le refuse, pas après.

En lecture seule (enseignant, si l'onglet lui était ouvert), les cases sont
désactivées et « Réservé à la direction » remplace les boutons. Mais c'est le
serveur qui décide : la route répond 403 de toute façon.

Si la migration 0023 n'est pas appliquée, l'écran affiche une phrase explicite
au lieu d'une matrice vide : la rentrée en matière est un état du système, pas un
mystère.

## Les droits qui s'appliquent

| Écran | Avant | Après |
|---|---|---|
| `dashboard-app.tsx` (Otrojah) | `groupsForRole(role)` | `groupsForRole(role, granted)` — `granted` vient de `GET /api/admin/roles` |
| `aq-dashboard.tsx` (Ahl Al-Quran) | `show: isAdmin / role === "student"` | `show: … && mayUse("studio.use")` etc. |

Deux précautions, dans les deux écoles :

- **Tant que la réponse n'est pas là, rien ne disparaît.** `granted === null`
  ⇒ carte du 6.63 / 6.64. Une base sans 0023, un réseau coupé, un premier
  rendu : la navigation ne clignote pas.
- **Un droit retiré en session ne laisse pas l'utilisateur sur un écran
  interdit.** Si la direction retire un droit pendant que la personne travaille,
  elle est reposée sur sa première entrée autorisée.

Le filtrage se fait sur les huit entrées qui portent un `permission` :
`learning.own` (Apprentissage), `studio.use` (Studio), `practice.use`
(Pratique), `students.view` (Élèves), `teaching.manage` (Enseignement),
`school.view` (École), `family.view` (Famille), `finance.view` (Finances).
Une entrée sans `permission` reste ouverte à qui a le rôle : on ne ferme jamais
une porte qui n'a pas de clé.

## Génération de l'écran, sans invention

Aucun chiffre n'est fabriqué : le compteur d'un rôle est `permissions.length`, le
total est `PERMISSIONS.length`, les deux lignes de contexte sont « *n* droits sur
15 » et « Modifié le *date* » ou « Jamais modifié ». Deux lignes, pas trois — la
règle du plafond (`MAX_SECTION_METRICS = 2`) tient aussi ici, et il n'y a pas de
« dernière mise à jour » dans la navigation.

## Ce que la paire ne casse pas

| Promesse | Vérification |
|---|---|
| Installer ne change aucun droit | Sept lignes semées en `configured = false` ⇒ défauts |
| L'identité des deux écoles | Otrojah 4 rôles, Ahl Al-Quran 3 (sans parent) |
| Studio / IA / Hifz / Morajaa / Nourania / jeux | Aucun de ces modules n'est touché ; seules les entrées de menu sont filtrées par un droit qui, par défaut, les laisse ouvertes |
| Un seul panneau à la fois | La neuvième section suit `SectionNav` ; `section-nav.test.ts` passe de huit à neuf sections, sans barre horizontale |
| ar / fr / en partout | `domain-f.ts` : chaque clé a ses trois langues |

## Vérifications

| Contrôle | Résultat |
|---|---|
| `npx tsc --noEmit` | 0 erreur |
| `npx eslint . --max-warnings=0` | 0 erreur, 0 avertissement |
| `npx vitest run` | **1002 passés / 1 ignoré** (76 fichiers + 1 ignoré) |
| `npx next build` | 75 routes, 0 erreur |
| Recette installateur | voir `recette-665.sh` |
