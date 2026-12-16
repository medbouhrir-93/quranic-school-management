# V5-6.33 — Le programme de Tajwid en quatre niveaux

**Lot :** V5-6.33 · **Version installée :** `V5-BATCH-6.33` · **Précédent :** V5-6.32
**Point de l'audit :** V6.2 · **Base de données :** **aucune modification.**

> Jusqu'ici, les règles existaient et se filtraient : un questionnaire sur le madd, un autre
> sur la ghunnah. Mais rien ne disait **dans quel ordre les enseigner**, ni **ce qu'un élève
> sait déjà**. Chaque enseignant reconstruisait la progression de tête, élève par élève.
> Ce lot pose le programme, et le calcule.

---

## 1. Le programme, dans l'ordre d'audition

Quatre niveaux, dix règles — les dix variantes que le moteur de récitation connaît déjà.

| Niveau | Nom | Règles | Ce que l'élève apprend à entendre |
|---|---|---|---|
| 1 | Fondations | `tabeei`, `mushaddadah` | Deux temps tenus ; un son doublé que l'on prolonge |
| 2 | Rencontres de lettres | `ikhfa`, `idgham`, `iqlab` | Ce qui arrive quand deux lettres se touchent |
| 3 | Allongements | `muttasil`, `munfasil` | Quatre ou cinq temps, selon que l'on s'arrête ou non |
| 4 | Maîtrise | `lazim`, `sughra`, `kubra` | Six temps, et l'écart entre ghunnah courte et longue |

L'ordre suit la **difficulté d'audition**, pas la classification des traités : on commence par
ce qui s'entend dans chaque mot lu, on finit par ce qui demande de compter.

Fichier : `src/lib/tajweed-curriculum.ts` — un seul endroit à modifier si l'école change l'ordre.

## 2. Ce qu'est un acquis, exactement

Une règle est **acquise** quand trois conditions sont réunies :

1. **au moins 5 questions différentes** ont été répondues sur cette règle ;
2. le taux de réussite atteint **80 %** ;
3. aucune des réponses ne vient d'une question ouverte (`correctIndex === null`) — celles-là
   sont corrigées par un enseignant, jamais par la machine.

Le point 1 est le cœur du lot. La première version comptait simplement les bonnes réponses :
cinq fois la même question réussie suffisaient, donc un élève pouvait « acquérir » une règle
en révisant un seul item. Un test l'a démasqué (« tout acquis » devenait impossible dans un jeu
réaliste) et la règle a été corrigée : on compte les questions **différentes** (`distinct`).

Un niveau **s'ouvre** quand tous les niveaux précédents sont acquis ; sinon il reste
**verrouillé** et affiché comme tel — pas caché, pour que l'élève voie où il va.

## 3. Une seule définition du « juste »

`scoreAttempt()` (notation des questionnaires) et `assessCurriculum()` (progression) appelaient
chacun leur logique de correction. Deux définitions du même mot finissent toujours par diverger :
l'élève voit 4/5 au questionnaire et « non acquis » dans son programme.

`isCorrect()` est désormais la seule définition, et les deux l'utilisent. Elle connaît les
questions fermées (`correctIndex`) et les associations (`pairs`, toutes les paires doivent être
justes).

## 4. Les écrans

**Direction et enseignants** — onglet **« Programme »** dans la console de Tajwid
(`src/components/ahl-alquran/tajweed-curriculum-panel.tsx`) :

- un sélecteur d'élève, limité aux Halaqas de l'enseignant (toutes pour la direction) ;
- une barre d'avancement : niveaux acquis, règles acquises, nombre de réponses analysées ;
- la **prochaine étape** nommée en clair (« Prochaine étape : Ikhfa — niveau 2 ») ;
- les quatre niveaux dépliés, règle par règle, avec le détail `justes / répondues`,
  le nombre de questions différentes et le pourcentage ;
- les niveaux verrouillés restent visibles, en gris.

**Élève** — une carte « Ma progression » en tête de `/ahl-alquran/tajweed` : mêmes chiffres,
sans les commandes. Il voit où il en est et ce qui vient.

## 5. L'API

`GET /api/ahl-alquran/curriculum` — lecture seule, rien n'est stocké.

| Requête | Qui | Réponse |
|---|---|---|
| sans paramètre, élève | l'élève | sa progression |
| sans paramètre, enseignant ou direction | lui | la liste des élèves qu'il peut consulter |
| `?studentId=12` | direction : tout · enseignant : ses Halaqas · élève : lui seul | la progression de cet élève |

Refus : `403` hors périmètre (un élève qui demande la progression d'un autre n'obtient rien),
`400` pour un identifiant qui n'en est pas un.

Le calcul vit dans `src/lib/ahl-alquran/curriculum-progress.ts`, partagé par la route et par la
page serveur de l'élève : les deux lisent forcément la même vérité.

## 6. Ce qui n'est pas stocké — et pourquoi

Aucune colonne « acquis », aucune table de progression. Un acquis se **recalcule** à chaque
affichage depuis les passations et la banque. Conséquence assumée : si un enseignant retire une
question de la banque, l'acquis correspondant s'ajuste de lui-même, au lieu de rester figé sur un
drapeau que personne ne saurait plus expliquer.

Coût : un recalcul à l'ouverture de l'écran. La base est petite (dernières 500 passations par
élève), et l'écran n'est pas consulté des milliers de fois par minute.

## 7. Tests

| Suite | Avant | Après |
|---|---|---|
| Total | 571 passés / 1 ignoré | **594 passés / 1 ignoré** |

- `tests/unit/tajweed-curriculum.test.ts` — **14 tests** : ordre des niveaux, acquis sur cinq
  questions différentes, refus de dix fois la même question, verrouillage du niveau suivant,
  questions ouvertes jamais créditées, associations jugées paire par paire, prochaine règle.
- `tests/integration/tajweed-curriculum-route.test.ts` — **9 tests**, sur base réelle :
  départ à zéro, refus de l'acquis répété, ouverture du niveau 2, réponse fausse jamais créditée,
  périmètre élève / enseignant / direction, `403` hors Halaqa, `400` sur identifiant invalide.

`eslint --max-warnings=0` : **0**. `tsc --noEmit` : **0**. `next build` : succès, la route
`/api/ahl-alquran/curriculum` apparaît en dynamique.

## 8. Installation

Aucune migration, aucun script SQL. L'installateur remplace des fichiers et s'arrête :

```
python install_v5_6_33.py --project "C:\chemin\vers\le\projet" --yes
```

Nouveaux fichiers :

```
src/lib/tajweed-curriculum.ts
src/lib/ahl-alquran/curriculum-progress.ts
src/app/api/ahl-alquran/curriculum/route.ts
src/components/ahl-alquran/tajweed-curriculum-panel.tsx
tests/unit/tajweed-curriculum.test.ts
tests/integration/tajweed-curriculum-route.test.ts
docs/V5-6-33-PROGRAMME-TAJWID.md
```

Fichiers modifiés :

```
src/lib/tajweed-quiz.ts                     (scoreAttempt → isCorrect)
src/db/schema.ts                            (type des réponses d'association, type seul)
src/app/ahl-alquran/tajweed/page.tsx        (carte « Ma progression »)
src/components/ahl-alquran/tajweed-teacher-console.tsx   (onglet « Programme »)
```

## 9. Le détail cosmétique du lot précédent, corrigé

En V5-6.32, votre sortie affichait un chemin à séparateurs mélangés
(`…\Quranic-School-Management/lint-diagnostic.txt`). Cause : le diagnostic assemblait le
chemin avec un `/` à la main. Il utilise désormais `path.join()`, donc le chemin s'affiche
avec les séparateurs de votre poste (`\` sous Windows). C'est le seul changement de ce lot
qui ne concerne pas le programme de Tajwid.

## 10. Ce que ce lot ne fait pas

- **Pas de blocage** : même verrouillé, un niveau peut être travaillé si l'enseignant impose un
  questionnaire dessus. Le programme conseille, il n'interdit pas.
- **Pas de note** : la progression n'entre dans aucune moyenne, aucun bulletin. C'est un repère
  pédagogique, pas une évaluation.
- **Pas de réinitialisation** : pour faire repartir un élève de zéro, il faut de vraies réponses
  (la suppression de données reste la décision de l'école, jamais celle d'un script).
