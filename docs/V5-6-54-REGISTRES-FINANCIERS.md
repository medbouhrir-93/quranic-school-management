# V5-6.54 — الشؤون المالية : quatre registres, un seul affiché à la fois

**Lot** `V5-6.54` · **Installeur** `install_v5_6_54.py` · **Migration** aucune.

---

## 1. Une découverte, d'abord : ce n'était pas le bon fichier

Depuis trois lots (6.48 → 6.53), je modifiais `src/components/views/finance.tsx`.
Or ce composant (`FinanceView`) **n'est rendu par personne** : l'écran
الشؤون المالية réel est `src/components/finance/school-finance-management.tsx`,
rendu par `dashboard-app.tsx` (école Otrojah) et `aq-dashboard.tsx` (Ahl Al-Quran).

Autrement dit : la navigation, le contexte et la recherche livrés en 6.48, 6.49 et
6.53 sur cet écran ne s'affichaient pas. C'est corrigé ici, et le composant mort
part au lot 6.55.

## 2. Ce que l'écran montre maintenant

Au-dessus : l'en-tête, les indicateurs, l'alerte des salaires en retard et le
**formulaire `إضافة سجل جديد` / *Nouvel enregistrement*** — toujours visibles,
comme demandé (« make this one on top just after »).

Puis **une liste verticale de quatre registres**, dans l'ordre demandé :

| Registre | Ligne de contexte | Chiffre 1 | Chiffre 2 |
| --- | --- | --- | --- |
| **سجل الرسوم الدراسية** | الرسوم والاستحقاقات وإيصالات التلاميذ | nombre d'enregistrements | montant total |
| **سجل المصروفات التفصيلي** | كل مصروف ومورده ومستنده | nombre d'enregistrements | montant total |
| **سجل التبرعات والإيرادات الأخرى** | التبرعات والمنح والإيرادات خارج الرسوم | nombre d'enregistrements | montant total |
| **سجل رواتب المعلمين** | الرواتب المستحقة والمصروفة حسب الفترة | nombre d'enregistrements | montant total |

Un seul registre est rendu à la fois : les quatre tableaux ne sont plus empilés.
**Aucune date de dernière mise à jour** — règle tenue par un test.

Les chiffres suivent le filtre du mois déjà présent en haut de l'écran : ce sont
les montants de la période choisie, pas un total qui la contredirait.

## 3. Ce que ça règle

L'écran empilait six panneaux (formulaire, quatre historiques, dépenses par
nature). Avec quarante élèves et trois ans d'écritures, il fallait faire défiler
plusieurs écrans pour atteindre les salaires. Désormais : quatre titres, un
contenu — et le formulaire d'ajout reste à portée, en haut.

## 4. Recette

| Contrôle | Résultat |
| --- | --- |
| `tsc` / `eslint --max-warnings=0` | 0 / 0 |
| `npx vitest run` | **863 réussis / 1 ignoré (864)**, 64 fichiers |
| `finance-registers.test.ts` (neuf) | **5 tests** : ordre des registres, libellés arabes exacts, compteur + contexte + 2 chiffres, un seul rendu, formulaire avant la liste |
| `next build` | compilé, 10/10 pages |
