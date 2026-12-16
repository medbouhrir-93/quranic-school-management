# V5-6.43 — La paie datée, et l'annulation qui reste possible

**Livré le 30 novembre 2026.** Migration 0019. Correctif né d'un échec réel chez
le client, à l'installation du lot 6.39.

---

## 1. Ce qui s'est passé

Pendant l'étape 8 de l'installeur 6.39, chez le client :

```
× annuler > fonctionne sur les quatre natures d'écriture
  → new row for relation "teacher_payroll"
    violates check constraint "teacher_payroll_paid_date"

Test Files  1 failed | 49 passed | 1 skipped (51)
Tests       2 failed | 711 passed | 1 skipped (714)
```

Deux causes distinctes, toutes les deux réelles :

1. **Le test semait une paie « payée » sans date.** La base du client porte une
   contrainte `teacher_payroll_paid_date` — « une paie payée a une date » — que
   nos migrations V5 ne créent pas, donc que notre base de recette n'avait pas.
   Le test passait ici et échouait là-bas.
2. **Cette contrainte, écrite en biconditionnel, interdisait l'annulation.**
   `(status = 'paid') = (paid_at IS NOT NULL)` : dès qu'une écriture payée passe
   à « annulée », elle garde sa date (c'est la trace de ce qui a eu lieu) et
   viole la règle. Le lot 6.39 ne pouvait donc pas annuler une paie payée sur
   cette base.

---

## 2. Le correctif

### 2.1 Migration 0019 — `teacher_payroll_paid_date`

La règle juste est une **implication**, pas une équivalence :

```
AVANT : (status = 'paid') = (paid_at IS NOT NULL)     -- payé ⇔ daté
APRÈS : (status <> 'paid') OR (paid_at IS NOT NULL)   -- payé ⇒ daté
```

« Si c'est payé, c'est daté » reste vrai. « Si ce n'est pas payé, ce n'est pas
daté » cesse d'être imposé — c'est exactement ce qui empêchait de conserver la
date d'une écriture annulée.

La migration traite **les six tables d'écritures** des deux écoles, ne touche
jamais les contraintes d'annulation du lot 6.39, ne supprime aucune ligne et
aucune colonne, et se rejoue sans effet sur une base qui n'a pas ces contraintes.

**Retour arrière** : la forme stricte n'est restaurée que si aucune écriture
annulée ne porte de date. Sinon la règle souple reste et le script le dit —
plutôt que d'effacer une trace pour retrouver l'ancienne forme.

### 2.2 Les semeurs de tests deviennent portables

`tests/integration/finance-cancellation.test.ts` : une paie « payée » est semée
avec sa date, une dépense réglée avec sa date de règlement, une recette reçue
avec la sienne. Un semeur qui suppose l'absence d'une contrainte n'est pas un
test : c'est un test qui ne teste qu'ici.

### 2.3 Le cas du client reproduit, puis corrigé

`tests/integration/payroll-paid-date.test.ts` (6 tests) :

1. la contrainte stricte est recréée **telle que le client la porte** ;
2. une paie payée sans date est refusée — la simulation est réelle ;
3. l'annulation est refusée tant que la contrainte est stricte ;
4. la migration 0019 est appliquée pour de vrai, puis **l'annulation passe par
   l'API**, la date de versement restant attachée à la ligne ;
5. « payé sans date » est **toujours** refusé après la migration ;
6. la migration est rejouable.

La contrainte de test est retirée à la fin : les autres suites ne doivent pas
hériter d'une règle qui n'est pas la leur.

---

## 3. Ce que tu dois faire

1. Installer **6.42** puis **6.43** (dans cet ordre).
2. L'étape 8 doit afficher `783 passed | 1 skipped`.
3. Si l'installation avait déjà été tentée et avait restauré les fichiers, il
   suffit de relancer l'installeur 6.43 : il applique 0019 et rejoue les tests.

---

## 4. Vérifications

- Migration appliquée deux fois sur la base de test : aucune erreur.
- 6 nouveaux tests d'intégration, plus les 11 du lot 6.39 corrigés et verts.
- Dépôt : **783 passés / 1 ignoré**, `tsc` 0, `eslint` 0, `next build` OK.
- Recette simulateur : voir le rapport de vague.
