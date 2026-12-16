# V5-6.53 — Chercher et feuilleter : les registres qui grandissent

**Lot** `V5-6.53` · **Installeur** `install_v5_6_53.py` · **Migration** aucune.

---

## 1. La crainte, mot pour mot

> « ça sera difficile si le nombre d'élèves augmente, ou si سجل الرسوم الدراسية
> grossit ».

Le 6.48 a réglé la **hauteur de l'écran** (sections repliées derrière leurs
titres). Il ne réglait pas le **nombre de lignes** : le registre des frais et
celui des dépenses affichaient tout, d'un seul tenant.

## 2. Ce qui est livré

Une barre au-dessus de chaque registre : **un champ de recherche**, le **nombre
de résultats**, et — seulement s'il y a plus d'une page — **Précédent / Page 2
sur 7 / Suivant**.

- **registre des frais** : on cherche par élève, numéro de reçu, type de frais,
  statut ou moyen de paiement ;
- **registre des dépenses** : par fournisseur, catégorie, note ou montant ;
- **20 lignes par page**.

## 3. Trois propriétés, tenues par des fonctions pures

`src/lib/table-page.ts`, sans React, testé séparément :

| Propriété | Pourquoi |
| --- | --- |
| la recherche **ignore la casse et les accents**, et exige **tous les mots** dans n'importe quel ordre | on tape `fatima ndiaye` et on trouve « Fatîma Ndiaye » ; `ndiaye bilal` ne renvoie rien plutôt que n'importe quoi |
| une **page vide n'existe pas** : demander la page 9 d'un registre qui en a 2 renvoie la page 2 | personne ne doit voir un écran blanc après avoir supprimé une ligne |
| le compteur affiché est celui du **résultat filtré** | « 3 résultats », pas « 3 sur 412 » |
| une recherche **vide** ne filtre **pas** | on n'efface pas un registre au premier rendu |

Le passage à la page 1 est automatique dès qu'on tape : chercher depuis la page
4 ne renvoie jamais une page vide.

## 4. Recette

| Contrôle | Résultat |
| --- | --- |
| `tsc` / `eslint --max-warnings=0` | 0 / 0 |
| `npx vitest run` | **860 réussis / 1 ignoré (861)**, 64 fichiers |
| `table-page.test.ts` (neuf) | **13 tests** : accents, ordre des mots, bornes, tranches sans trou, flèches |
| `next build` | compilé, 10/10 pages |

## 5. Ce qui n'a pas changé

Les boutons d'ajout (`إضافة سجل جديد`, `تسجيل مصروف`) restent en tête de leur
panneau. Les exports CSV, les reçus et les suppressions sont intacts : la
recherche et la pagination ne s'appliquent qu'à **l'affichage**, jamais au
traitement.
