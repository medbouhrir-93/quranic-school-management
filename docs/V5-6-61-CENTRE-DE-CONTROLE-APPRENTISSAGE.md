# V5-6.61 — Le quatrième bloc, et des chiffres qui mènent quelque part

**Lot** `V5-6.61` · **Installeur** `install_v5_6_61.py` · **Migration** aucune.

---

## 1. Le bloc « apprentissage »

Le centre de contrôle montre désormais aussi ce que l'école produit :

| Indicateur | Source Otrojah | Source Ahl Al-Quran |
| --- | --- | --- |
| Pages mémorisées | somme de `students.memorizedPages` | — (adultes : suivi par passages) |
| Récitations déposées | `recordings` de la période | `aq_progress` de la période |
| Progressions enregistrées | idem | `aq_progress` |
| Parties jouées | `qg_sessions` de la période | `qg_sessions` |
| Résultats Nourania | `nourania_results` | `nourania_results` |
| Évaluations en attente | `evaluations` à statut prévu/attente | `aq_evaluations` de la période |

Deux familles d'écoles, deux sources, **une seule forme de chiffres** — c'est
`aqMetrics` et `otrojahMetrics` qui s'en chargent, et `addMetrics` qui recompose la
vue « les deux écoles » en recalculant les pourcentages au lieu de les additionner
(additionner deux rétentions donne un nombre qui ne veut rien dire).

## 2. Des chiffres qui mènent quelque part

Chaque indicateur renvoie vers l'écran qui le détaille : finances et paie →
`/admin/finance` ; jeux et compétitions → `/admin/quran-games` ; élèves et présence →
le tableau de bord de l'école ; évaluations AQ → `/ahl-alquran/tajweed`.

Ce qui **n'a pas** de destination n'en reçoit pas d'inventée : la rétention, le
nombre de familles ou les remplacements actifs restent des nombres. Un lien mort
serait pire qu'un nombre nu — il promet un détail qui n'existe pas.

## 3. Les deux vues restent honnêtes

- l'écran refuse les non-dirigeants (message clair, lien de retour) ;
- un administrateur d'une seule école ne voit jamais l'autre, et « les deux écoles »
  ne lui est pas proposé ;
- quand une école n'a aucune donnée sur la période, l'écran **le dit** au lieu
  d'afficher une grille de zéros qui ressemble à une mesure.

## 4. Recette

| Contrôle | Résultat |
| --- | --- |
| `tsc` / `eslint --max-warnings=0` | 0 / 0 |
| `npx vitest run` | **915 réussis / 1 ignoré (916)**, 70 fichiers |
| `centre-controle.test.ts` | quatre blocs présents, ≥ 10 indicateurs cliquables, aucun chiffre en dur |
| `next build` | compilé, 10/10 pages |

## 5. Ce que ça prépare

La paire suivante (6.62 + 6.63) pose les **tables `schools` et `school_memberships`**.
Quand elles existeront, cet écran n'aura qu'à lire la liste des écoles dans la base
au lieu de connaître deux slugs : les blocs, les filtres et les calculs ne bougeront
pas.
