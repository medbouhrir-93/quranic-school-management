# V5-6.31 — Les copies oubliées

**Lot :** V5-6.31 · **Version installée :** `V5-BATCH-6.31` · **Précédent :** V5-6.30
**Base de données :** **aucune modification.**

> ESLint dépôt complet : ✖ 146 problems (91 errors, 55 warnings) — puis votre diagnostic :
> `audit-reports\backups\…\core-games.tsx`, `quran_work\src\components\…`

Le diagnostic a fait son travail : il a nommé les fichiers. Voici ce qu'ils disent.

---

## La cause, enfin visible

Votre dossier de projet contient **deux copies de l'application** :

| Dossier | Ce que c'est |
|---|---|
| `quran_work\src\…` | une **ancienne copie de travail** du code source |
| `audit-reports\backups\react-games-v3-…\` | les **sauvegardes** d'un ancien correctif |

Ce ne sont pas des dossiers du projet : Next.js ne les compile pas, aucun import ne les
atteint. Mais `eslint .` analyse **tout ce qui est sous la racine** — donc il jugeait le code
d'il y a six mois, dans une version que personne n'exécute.

D'où les deux symptômes :

- **91 erreurs** : `react-hooks/purity` (53), `react-hooks/set-state-in-effect` (20),
  `react-hooks/refs` (10), `@typescript-eslint/no-require-imports` (4)… concentrées dans
  `core-games.tsx` (16 + 16), `arcade-games.tsx` (14 + 14) — **les mêmes fichiers, en double** ;
- **un compteur qui ne bougeait jamais** : je corrigeais `src/`, les erreurs étaient dans
  `quran_work/`.

Et la correction que j'annonçais en V5-6.30 n'était pas la bonne : elle réglait un autre
problème, réel mais différent. Le diagnostic l'a prouvé, c'est ce qui compte.

## Deux défauts de mes outils, révélés par vos chiffres

1. **Chemins Windows.** Vos chemins arrivent avec des `\`. Mon rapport ne retirait pas le
   préfixe, donc il affichait des chemins absolus et classait **les 40 fichiers** en
   « suspects » au lieu des 2 vrais. Corrigé : normalisation en barres obliques, testé.
2. **Rien ne distinguait une copie d'un dossier du projet.** Ajouté : le diagnostic repère
   les **arbres secondaires** (un dossier de premier niveau qui n'est ni `src/`, `tests/`,
   `scripts/`, `drizzle/`…) et les nomme avec leur poids.

## Ce que le lot change

- **ESLint ignore ce qui n'est pas l'application** : `quran_work/**`, `audit-reports/**`,
  `patch/**`, `react-purity-v3-batch1/**`, `backups/**`, `dist/**`, `out/**`, `coverage/**`,
  et les scripts `.cjs` ponctuels d'anciennes migrations.
- **TypeScript aussi** (`tsconfig.json`) : `quran_work` et `audit-reports` n'étaient pas
  exclus, donc `tsc` vérifiait une seconde copie de l'application à chaque build.
- **Le diagnostic nomme les arbres secondaires** et explique quoi en faire.
- **Les chemins Windows sont normalisés** dans tous les rapports.

Reproduction, sur une arborescence identique à la vôtre (un `quran_work/src/`, un
`audit-reports/backups/`, un script `.cjs` et un fichier sain) :

| Configuration | Résultat |
|---|---|
| Avant | **4 problèmes** (1 erreur, 3 avertissements) |
| Après | **0 problème** |

## Ce que je ne fais pas

Je **ne supprime rien** sur votre poste. `quran_work/` et `audit-reports/` ne servent à rien
à l'exécution, mais c'est votre disque et votre historique : les exclure suffit à retrouver un
compteur juste, les archiver est une décision qui vous appartient.

## Vérifications

- **7 tests** ajoutés sur mes deux défauts : chemins Windows raccourcis et non classés
  « suspects », détection des arbres secondaires, dossiers légitimes non confondus, fichier
  isolé à la racine traité comme suspect mais pas comme arbre.
- Campagne complète : **571 passés / 1 ignoré** (572), 41 fichiers.
- `eslint --max-warnings=0`, `tsc --noEmit`, `next build` : propres.
- Recette installeur : 9/9, `0` test marqué `[harness]`.
