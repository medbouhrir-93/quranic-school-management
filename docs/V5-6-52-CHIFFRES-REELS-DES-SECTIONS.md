# V5-6.52 — Les trois sections « panneau » affichent enfin leurs vrais chiffres

**Lot** `V5-6.52` · **Installeur** `install_v5_6_52.py` · **Migration** aucune.

---

## 1. Le reste à faire que j'avais annoncé

En 6.50, trois sections de **إدارة المدرسة** affichaient un périmètre (effectifs,
groupes, comptes) au lieu de leurs propres chiffres :

| Section | Ce qu'on voulait | Ce qu'on affichait |
| --- | --- | --- |
| الإنابة المؤقتة | remplacements actifs / au registre | enseignants / groupes |
| السنة الدراسية وإعادة التسجيل | années / réinscriptions en attente | élèves actifs / groupes |
| سجل التدقيق | entrées / filtres | comptes / élèves |

La raison était honnête : ces trois panneaux chargent leurs données **eux-mêmes**
(`/api/replacements`, `/api/academic-years`, `/api/audit`). L'écran ne les a pas.

## 2. La solution : le panneau publie, l'écran affiche

Aucun appel réseau en plus, aucune duplication :

```
ReplacementsPanel / AcademicYearPanel / AuditPanel
      │  onSummary?.({ … })   ← un effet, déclenché quand la donnée arrive
      ▼
school-admin  setResumes(…)   ← rappel stable (useCallback)
      ▼
SectionNav  ← mergeMetrics(chiffres publiés, repli de périmètre)
```

- **`mergeMetrics`** (fonctions pures, testées) : les lignes publiées passent
  devant, le repli complète jusqu'à deux lignes, jamais plus de deux.
- Tant que le panneau n'a rien publié, la liste montre le périmètre — **vrai**,
  lui aussi. On ne remplace pas une absence par un zéro inventé.
- Une fois la section ouverte, les chiffres réels apparaissent et **restent** :
  le panneau ne se démonte pas au changement d'onglet.

## 3. Ce que ça change à l'usage

1. On ouvre إدارة المدرسة.
2. `سجل التدقيق` affiche d'abord « 24 comptes · 18 élèves » (périmètre).
3. On clique dessus, le panneau charge.
4. La liste affiche désormais « 128 entrées d'audit · 2 filtres actifs ».

## 4. Une correction de forme, imposée par le lint

Ma première version passait par une `ref` pour éviter une boucle de rendu. La
règle `react-hooks/refs` du projet refuse l'écriture d'une `ref` pendant le
rendu — et elle a raison : un rappel stable (`useCallback` côté écran) suffit, et
c'est plus simple à lire. Le code livré n'utilise donc aucune `ref` pour cela.

## 5. Recette

| Contrôle | Résultat |
| --- | --- |
| `tsc` / `eslint --max-warnings=0` | 0 / 0 |
| `npx vitest run` | **860 réussis / 1 ignoré (861)**, 64 fichiers |
| `section-nav.test.ts` | 35 tests (dont 4 sur `mergeMetrics`, 1 structurel sur les trois panneaux) |
| `next build` | compilé, 10/10 pages |
