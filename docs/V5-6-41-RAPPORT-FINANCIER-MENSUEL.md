# V5-6.41 — Le rapport financier du mois

**Lot livré le 30 novembre 2026.** Aucune migration. 18 tests ajoutés.

---

## 1. Le constat

Chaque mois, la direction doit remettre au conseil les mêmes six chiffres : ce
qui est entré, ce qui reste à entrer, ce qui est sorti, ce qui reste à sortir, ce
qui a été annulé, et le solde. Ils existaient à l'écran — dispersés, filtrés
« à la main » sur un mois, relus à travers les tableaux. Le document, lui, était
reconstitué dans un tableur, donc jamais deux fois de la même façon.

---

## 2. Ce qui est livré

### 2.1 Un bouton, un document

Dans **Finances**, en haut à droite : **« Rapport du mois »** (imprimable) et
**`CSV`** (téléchargeable). Le mois est celui du filtre en cours ; sans filtre,
c'est le mois courant.

Le document imprimé porte :

- cinq blocs — **Entrées**, **À encaisser**, **Sorties**, **À payer**,
  **Annulé** ;
- une ligne par nature (frais de scolarité, dons et autres recettes, dépenses,
  salaires), avec le montant et le **nombre d'écritures** ;
- les **totaux** : encaissé, à encaisser, réglé, à payer, annulé, **solde du
  mois** ;
- des **notes** en clair : « N écriture(s) annulée(s) ce mois-ci (…) : elles ne
  comptent dans aucun total », « X $ restent à encaisser », « X $ restent à
  payer ».

### 2.2 Le même calcul partout

`src/lib/finance-report.ts` produit le rapport **une seule fois**. L'écran
l'imprime, la route le sert en CSV, les tests le vérifient. Aucun des trois ne
peut raconter autre chose que les autres.

Le CSV est produit par `GET /api/admin/finance?school=…&export=monthly-report&month=AAAA-MM`
(réservé à la direction ; mois invalide → 400).

---

## 3. Les quatre règles du rapport

1. **Le mois est celui du règlement** quand il existe (`paidAt`, `settledAt`),
   sinon celui de l'échéance, de la date ou de la période. Un frais échu en
   novembre et payé en décembre apparaît donc **en décembre** pour
   l'encaissement — et le rapport ne mélange pas les deux.
2. **Une écriture annulée n'entre dans aucun total** ; elle est comptée et
   affichée **à part**. C'est la règle du lot 6.39, appliquée telle quelle.
3. **Une exonération n'est ni encaissée ni due** (`waived`).
4. **« À payer » n'est pas « payé »**, et le **solde** est ce qui est réellement
   entré moins ce qui est réellement sorti : ni les attentes, ni les annulations
   n'y entrent.

---

## 4. Les tests (18)

`tests/unit/finance-report.test.ts` — **13 tests** sans base : mois d'une
écriture (règlement > échéance > période), mois invalide refusé, libellé
français, séparation encaissé / en attente / réglé / à payer, annulations hors
totaux mais comptées, exonération neutre, lignes d'un autre mois ignorées, frais
échu en novembre payé en décembre, rapport vide cohérent, notes en clair.

`tests/integration/finance-report.test.ts` — **5 tests** sur la vraie base :
mois invalide → 400, enseignant → 403, CSV avec en-têtes, montants `450,00`,
`120,00`, `99,00` et solde `-450,00`, étanchéité entre novembre et décembre,
document valide pour un mois sans écriture.

---

## 5. Recette

```bash
npx vitest run tests/unit/finance-report.test.ts tests/integration/finance-report.test.ts
# -> 18 passés
```

À l'écran : Finances → choisir un mois → **Rapport du mois** (fenêtre
d'impression) → **CSV** (téléchargement).
