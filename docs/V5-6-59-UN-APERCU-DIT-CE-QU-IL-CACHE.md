# V5-6.59 — Un aperçu dit toujours ce qu'il cache

**Lot** `V5-6.59` · **Installeur** `install_v5_6_59.py` · **Migration** aucune.

---

## 1. Le défaut

Un tableau de bord a le droit de montrer cinq éléments sur trente. Il n'a pas le
droit de le faire sans le dire. Sur cinq listes, l'écran coupait en silence :

| Écran | Liste | Coupée à | Ce que voyait la famille |
| --- | --- | --- | --- |
| Espace famille | Maîtrise Tajwid | 5 | rien de plus, même avec 9 thèmes |
| Espace famille | Parties récentes | 4 | rien de plus, même avec 20 parties |
| Espace famille | Devoirs assignés | 3 | rien de plus, même avec 7 devoirs |
| Espace élève | Devoirs assignés | 2 | rien de plus |
| Espace élève | Parties récentes | 6 | rien de plus |

Un parent qui voyait trois devoirs en avait sept : il n'avait aucun moyen de le
savoir, et donc aucune raison de chercher les quatre autres.

## 2. Le correctif : `lib/preview.ts`

```ts
previewRows(rows, limite)  →  { visibles, caches, total }
previewLabel(résultat)     →  "+12 / 24"   (chaîne vide si rien n'est caché)
```

Les cinq listes passent par là, et chaque titre porte désormais son compte :
**« Devoirs assignés +4 / 7 »**. Le libellé s'efface tout seul quand tout est
visible — pas de « +0 » décoratif.

Cas limites traités et testés : liste vide, liste absente (`null`/`undefined`),
limite nulle, négative ou `NaN` — toutes retombent sur la limite par défaut au lieu
d'afficher n'importe quoi.

## 3. Ce qui était déjà juste (et le reste)

Trois aperçus disaient déjà leur compte, et ce lot ne les touche pas — mais les
protège par un test :

- **Rapport mensuel** : « 12 de plus dans le CSV » sous la liste des élèves à revoir ;
- **Tableau de bord Ahl Al-Quran** : pastille « +N » sur les élèves d'une halaqa ;
- **Espace élève, maîtrise du Coran** : le titre donne déjà le nombre total
  (« n: myMems.length »).

Les listes qui ne sont **pas** des aperçus de données ne changent pas : les mains de
jeu (7 cartes d'un jeu de quiz), les échantillons de banque de questions, les
fenêtres de calendrier. Elles coupent volontairement — ce n'est pas de l'information
cachée, c'est la règle du jeu.

## 4. Recette

| Contrôle | Résultat |
| --- | --- |
| `tsc` / `eslint --max-warnings=0` | 0 / 0 |
| `npx vitest run` | **885 réussis / 1 ignoré (886)**, 68 fichiers |
| `preview.test.ts` (neuf) | 5 tests : comptes, liste vide, limites absurdes, libellé vide |
| `apercus.test.ts` (neuf) | 6 tests : les 5 aperçus muets sont branchés, les 3 qui parlaient déjà ne régressent pas |
| `next build` | compilé, 10/10 pages |
