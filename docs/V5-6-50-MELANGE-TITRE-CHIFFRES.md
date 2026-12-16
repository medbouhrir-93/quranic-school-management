# V5-6.50 — Titre, une ligne de contexte, deux lignes de chiffres

**Lot** `V5-6.50` · **Installeur** `install_v5_6_50.py` · **Migration** aucune ·
**Précédent** 6.49 · **Rétro-compatible** oui.

---

## 1. La décision

Après le 6.48 (titres seuls) puis le 6.49 (une ligne de contexte, uniquement sur
les listes courtes), la direction tranche :

> « un mélange entre l'option B et l'option C : titre + une ligne + deux lignes
> de chiffres, sans *آخر تحديث* — **pour الشؤون المالية et إدارة المدرسة** ».

C'est donc la règle des deux écrans, sans exception de longueur de liste.

## 2. Ce qui s'affiche désormais, par section

```
Titre de la section                             [compteur]
une ligne : ce qu'on va y trouver
──────────────
chiffre 1 (périmètre)
chiffre 2 (périmètre)
```

**إدارة المدرسة — les onze sections**

| Section | Contexte | Chiffre 1 | Chiffre 2 |
| --- | --- | --- | --- |
| المعلمون والموظفون | fiches, spécialités, rémunération | effectif | élèves suivis |
| مجموعات الفصول | élèves, enseignant, salle | groupes | places occupées / total |
| سجل الحضور | présences du jour | présents | absents |
| الجدول الأسبوعي | séances, salles, horaires | séances | salles |
| حضور المعلمين | entrées et sorties | enseignants | élèves suivis |
| الجدول والكشف | heures et relevé | enseignants | groupes |
| الإنابة المؤقتة | qui remplace qui | enseignants | groupes à couvrir |
| السنة الدراسية وإعادة التسجيل | années, passage, réinscription | élèves actifs | groupes |
| إحصاءات الحضور | taux par groupe | groupes | élèves |
| التقرير الشهري | synthèse du mois | groupes | enseignants |
| سجل التدقيق | qui a changé quoi | comptes | élèves |

**الشؤون المالية — les quatre sections** : factures / encaissé · solde net /
dépenses · rappels ouverts / en attente · dépenses / montant dépensé.

## 3. Trois règles tenues par le code

1. **Deux lignes, jamais trois.** `MAX_SECTION_METRICS = 2` : au-delà, chaque
   entrée pèserait plus lourd que le panneau qu'elle ouvre.
2. **Aucun chiffre inventé.** Tout est calculé à l'affichage dans
   `school-admin.tsx` / `finance.tsx`, à partir des données que l'écran possède
   déjà (élèves, groupes, présences du jour, factures, dépenses).
3. **Aucune date de dernière mise à jour** — demandé, et justifié : une date qui
   vieillit sans prévenir n'aide personne à décider. Un test interdit
   `lastUpdated` / `updatedAt` / `آخر تحديث` dans l'écran.

## 4. Lisibilité

- colonne de gauche élargie (320 px) : trois lignes tiennent sans troncature ;
- la ligne de contexte reste discrète (10 px), les chiffres plus encore (9,5 px,
  chiffres tabulaires) et séparés par un filet — l'œil descend du titre vers le
  détail, jamais l'inverse ;
- sur l'entrée active, tout passe en clair sur fond vert ; ailleurs, en gris ;
- la liste garde son défilement propre (`max-h`) et son ancrage (`sticky`) : le
  panneau de droite ne bouge pas quand on parcourt la liste.

## 5. Recette

| Contrôle | Résultat |
| --- | --- |
| `npx tsc --noEmit` | 0 erreur |
| `npx eslint . --max-warnings=0` | 0 problème |
| `npx vitest run` | **842 réussis / 1 ignoré (843)**, 62 fichiers |
| `tests/unit/section-nav.test.ts` | **30 / 30** |
| `next build` | compilé, 10/10 pages |

Tests structurels : onze sections avec contexte et **exactement deux** chiffres
chacune, quatre sections côté finances, et l'interdiction des dates de mise à
jour.
