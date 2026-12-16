# V5-6.51 — Le garde-fou d'annulation ne se devine plus, il se réaffirme

**Lot** `V5-6.51` · **Installeur** `install_v5_6_51.py` ·
**Migration** `0022_v5_cancellation_guard_enforced` · **Précédent** 6.50.

---

## 1. Le rouge, encore

Ton installation 6.47 s'est terminée sur :

```
× annuler > la base refuse elle-même une annulation sans motif (garde-fou 0018)
  → promise resolved "Result{ command: 'UPDATE', …(9) }" instead of rejecting
Tests  1 failed | 806 passed | 1 skipped (808)
```

Le même test qu'en 6.47, sur une base où 0021 était **pourtant** enregistrée comme
appliquée (son `down.sql` a été « conservée (déjà appliquée avant cette
installation) »).

## 2. Pourquoi 0018 puis 0021 n'ont pas suffi

Les deux migrations raisonnent sur des **signes**, jamais sur l'effet :

| Migration | Ce qu'elle vérifie | Ce qu'elle ne voit pas |
| --- | --- | --- |
| 0018 | le **nom** de la contrainte existe | qu'une contrainte du bon nom dit la bonne règle |
| 0021 | le **texte** de la contrainte diffère de la règle canonique | une contrainte qui cite tous les bons mots sans jamais s'appliquer |

Une règle écrite pour un autre littéral suffit à tromper les deux : le texte
contient `cancelled_by IS NOT NULL`, `btrim(cancel_reason)`,
`status_before_cancel IS NULL`… et ne se déclenche jamais sur
`status = 'cancelled'`. La comparaison de 0021 conclut « déjà conforme ». Le
garde-fou n'existe pas, et tout le monde est content.

## 3. Ce que fait 0022

Sur les **six** tables d'écritures (`payments`, `aq_tuition_payments`,
`teacher_payroll`, `expenses`, `aq_school_expenses`, `school_other_income`) :

1. elle **compte** les lignes qui contredisent la règle — information, pas
   obstacle ;
2. elle **dépose** la contrainte, quelle que soit sa forme ;
3. elle la **recrée** avec la règle canonique, en `NOT VALID`, puis tente de la
   valider : les écritures historiques ne sont **jamais réécrites**, et la règle
   s'applique dès l'écriture suivante (un `UPDATE` est contrôlé même sur une
   contrainte non validée) ;
4. elle **vérifie** que la contrainte posée est exactement la règle attendue, et
   **échoue bruyamment** sinon — une migration qui répare sans vérifier ne
   répare pas, elle espère.

Aucune ligne, aucun montant, aucune colonne n'est modifié. La règle de référence
n'est pas recopiée : elle est créée sur une table temporaire puis lue avec
`pg_get_constraintdef`, comme en 0021.

## 4. Sa sonde dit toujours « pas encore appliquée »

`MIGRATION_PROBES` contient désormais `select '0'` pour 0022. C'est volontaire :
c'est précisément l'avoir **sautée** sur la foi d'une sonde — deux fois de suite —
qui a coûté deux livraisons rouges. Elle coûte quelques millisecondes et elle est
la réparation elle-même.

## 5. Ce que prouve le nouveau fichier de tests

`tests/integration/cancellation-guard-enforced.test.ts` — 5 tests, sur une base
volontairement abîmée :

1. une **façade** (règle écrite pour `'Cancelled'`) porte tous les mots de la
   règle **et laisse passer** une annulation sans motif — le rouge est reproduit ;
2. après 0022, la base **refuse** cette annulation, refuse aussi un motif trop
   court, et accepte un motif recevable ;
3. 0022 est **rejouable** : deux exécutions donnent le même état ;
4. l'**historique** n'est pas réécrit : une ligne fautive antérieure reste
   intacte, la contrainte reste `NOT VALID` donc non validée sur le passé, mais
   active pour les écritures suivantes ;
5. 0018, 0021 et 0022 énoncent **la même règle**, mot pour mot.

## 6. Recette

| Contrôle | Résultat |
| --- | --- |
| `npx tsc --noEmit` / `eslint` | 0 / 0 |
| `npx vitest run` | **842 réussis / 1 ignoré (843)**, 62 fichiers |
| dont les deux fichiers d'annulation | 5 + 4 tests verts |
| `next build` | compilé, 10/10 pages |
| Installation (base cliente + contrainte d'origine) | voir `RAPPORT-V5-6-51.md` |

## 7. Retour arrière

`drizzle/0022_v5_cancellation_guard_enforced.down.sql` est **sans effet** et le
dit : défaire un garde-fou qui devait exister depuis 0018 remettrait la base dans
l'état exact qui a produit deux livraisons rouges. Ce n'est pas un retour
arrière, c'est une régression.
