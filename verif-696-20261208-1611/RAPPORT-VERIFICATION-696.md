# Verification du lot 696 — selecteur d'eleve dans les jeux du Coran

**Date** : 2026-12-08 16:11
**Projet verifie** : `C:\Projects\Quranic-School-Management`
**Nature** : lecture seule. Ce script n'a ecrit qu'un fichier, ce rapport.

---

## 1. Les onze fichiers du lot

Chaque fichier est compare, octet par octet, a l'empreinte de ce qui a ete
mesure et valide avant livraison. Une empreinte differente ne veut pas dire
« casse » : elle veut dire **que le fichier n'est plus celui qui a ete teste**.

| Fichier | Empreinte | Lignes | Etat |
|---|---|---|---|
| `src/lib/student-selector.ts` | 0D910FB0D3095262 | 65 | conforme |
| `src/components/student-selector.tsx` | 3A28E41368A23D43 | 107 | conforme |
| `src/components/school-context.ts` | 5669F093C0ED9353 | 34 | conforme |
| `src/components/dashboard-app.tsx` | 573E3346119AB78C | 288 | conforme |
| `src/components/views/nourania.tsx` | EE46F2FD98F039B0 | 79 | conforme |
| `src/components/views/quran-games.tsx` | B885BE04D1567053 | 525 | conforme |
| `src/lib/qg-student-access.ts` | 3461A8ACA9DA7270 | 36 | conforme |
| `src/app/api/quran-games/route.ts` | BD0FDE527C4E025C | 662 | conforme |
| `src/app/api/quran-games/live/route.ts` | 0D6E603EE0BA0DDA | 293 | conforme |
| `src/i18n/dict/generated/quran-games.ts` | DB4C99C1276000D8 | 465 | conforme |
| `tests/unit/quran-games-selecteur.test.ts` | DC56ECD629A0B403 | 189 | conforme |

Les onze fichiers sont ceux qui ont ete mesures et valides.

---

## 2. Les invariants du lot

Ce ne sont pas des empreintes : ce sont les promesses faites dans le rapport de
livraison, mesurees a nouveau chez vous.

| Invariant | Attendu | Mesure | Etat |
|---|---|---|---|
| Couleurs en dur dans quran-games.tsx | 129 | 129 | conforme |
| Couleurs en dur dans le composant neuf | 0 | 0 | conforme |
| Couleurs en dur dans le module neuf | 0 | 0 | conforme |
| Selecteur monte dans les jeux du Coran | 2 ou plus | 2 | conforme |
| Selecteur monte dans Nourania | 2 ou plus | 3 | conforme |
| La partie en cours se referme au changement d'eleve | 1 ou plus | 2 | conforme |
| Garde serveur dans les deux routes | 2 | 2 | conforme |
| Tests declares dans le fichier du lot | 17 | 17 | conforme |
| Phrases du selecteur dans les trois langues | 6 | 6 | conforme |

**1 invariant(s) en ecart.**

---

## 3. Les tests du lot

La sortie de vitest n'a pas pu etre lue. Sortie complete :

```
node.exe : (node:37388) [DEP0205] DeprecationWarning: `module.register()` is deprecated. Use `module.registerHooks()` 
instead.
At line:1 char:1
+ & "C:\Program Files\nodejs/node.exe" "C:\Program Files\nodejs/node_mo ...
+ ~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~
    + CategoryInfo          : NotSpecified: ((node:37388) [D...oks()` instead.:String) [], RemoteException
    + FullyQualifiedErrorId : NativeCommandError
 
(Use `node --trace-deprecation ...` to show where the warning was created)

[1m[46m RUN [49m[22m [36mv3.2.7 [39m[90mC:/Projects/Quranic-School-Management[39m

 [32mÔ£ô[39m tests/unit/quran-games-selecteur.test.ts [2m([22m[2m17 tests[22m[2m)[22m[32m 13[2mms[22m[39m

[2m Test Files [22m [1m[32m1 passed[39m[22m[90m (1)[39m
[2m      Tests [22m [1m[32m17 passed[39m[22m[90m (17)[39m
[2m   Start at [22m 16:11:21
[2m   Duration [22m 889ms[2m (transform 307ms, setup 0ms, collect 474ms, tests 13ms, environment 0ms, prepare 137ms)[22m
```

---

## 4. Un point ouvert, deja signale

`canActForStudent` accorde l'ecriture a un parent **proprietaire** (`students.parent_id`)
et a l'eleve lui-meme, mais pas a un **tuteur** enregistre dans `family_guardians`.
Un tuteur verrait donc l'eleve dans le selecteur sans pouvoir enregistrer une
partie. A verifier chez vous : un tuteur doit pouvoir enregistrer une partie pour l'enfant dont il a la charge.

---

## 5. Ce que cette verification ne dit pas

- **Le rendu a l'ecran.** Aucun navigateur n'est ouvert ici : ni mobile, ni
  bascule arabe. Les classes sont logiques et les couleurs viennent des variables
  du theme, mais c'est a l'oeil que cela se juge.
- **Les donnees.** Deux eleves reels, avec des scores distincts, restent a
  essayer : le code garantit l'independance, la base peut en dire autre chose.
- **Le depot du lot.** Si une empreinte est differente, la question n'est pas
  « le lot est-il bon ? » mais « quelle version tourne chez vous ? ».
