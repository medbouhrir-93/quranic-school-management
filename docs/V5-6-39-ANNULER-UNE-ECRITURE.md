# V5-6.39 — Annuler une écriture financière

**Lot livré le 30 novembre 2026.** Migration `0018`. 29 tests ajoutés. Aucune
ligne supprimée, aucun montant réécrit.

---

## 1. Le constat

Une écriture saisie par erreur — mauvais montant, mauvais bénéficiaire, doublon
d'un reçu — **ne pouvait pas être annulée**. L'écran savait la corriger, la
rouvrir, la régler ; il ne savait pas la sortir des comptes. Les seules issues
étaient donc :

- la laisser fausser les totaux pour toujours, ou
- la supprimer à la main en base — ce qui efface précisément la trace de ce qui
  s'est passé.

C'était le dernier geste impossible de la finance, signalé depuis le lot 6.35 et
resté sans décision. **La proposition faite alors est appliquée ici** : un statut
`cancelled`, jamais un `DELETE`.

---

## 2. Ce que l'école voit maintenant

Sur **chaque ligne** des quatre historiques (frais, rémunérations, dépenses,
recettes) :

- un bouton **« Annuler l'écriture »** — y compris sur une écriture déjà payée,
  versée ou reçue : la direction corrige ce qui est validé, c'est la règle de
  l'école ;
- une fenêtre qui demande le **motif** (10 caractères au moins) et rappelle ce qui
  va se passer : « L'écriture n'est pas supprimée : elle reste visible, avec son
  motif, son auteur et sa date, et cesse de compter dans les totaux. Ses
  justificatifs restent attachés. »
- sur une ligne annulée : badge **« Annulée »**, montant **barré**, plus aucun
  bouton de correction ni de règlement, et un seul geste possible,
  **« Rétablir »**.

Les totaux suivent : une écriture annulée ne compte ni dans « reçues », ni dans
« en attente », ni dans « salaires dus », ni dans « dépenses à payer », ni dans
« dépenses par nature », ni dans les alertes de retard. Elle reste **visible**
dans l'historique.

---

## 3. Les quatre décisions de ce lot

1. **On n'efface rien.** L'écriture garde son montant, sa description, son
   bénéficiaire, ses preuves. Une comptabilité dont on peut retirer une ligne
   sans laisser de trace n'est pas une comptabilité.
2. **Annuler n'est pas corriger.** Corriger change la ligne ; annuler la neutralise.
   Les deux gestes restent distincts, et une ligne annulée ne se corrige pas tant
   qu'elle n'est pas rétablie.
3. **Rétablir rend l'état d'avant.** Une dépense annulée alors qu'elle était
   « payée » redevient « payée », pas « à payer ». Si l'état d'avant est inconnu
   (ligne annulée avant ce lot), on retombe sur l'état **ouvert** : une écriture
   rétablie n'est jamais déclarée payée par défaut.
4. **Tout est journalisé.** `expense.cancel`, `payment.cancel`, `payroll.cancel`,
   `other_income.cancel` — et les `.restore` correspondants — dans
   `school_audit_log`, avec l'état avant, l'état après et le motif.

---

## 4. La migration `0018`

Sur les **six** tables d'écritures des deux écoles (`payments`,
`aq_tuition_payments`, `teacher_payroll`, `expenses`, `aq_school_expenses`,
`school_other_income`) :

| Colonne | Rôle |
| --- | --- |
| `cancelled_at` | la date de l'annulation |
| `cancelled_by` | qui l'a prononcée |
| `cancel_reason` | pourquoi, en clair |
| `status_before_cancel` | l'état d'avant, pour que « Rétablir » rende exactement ce qui existait |

Trois garde-fous portés par la **base**, pas seulement par le code :

- les contraintes de statut de 0015 (`expenses`, `aq_school_expenses`,
  `school_other_income`) sont élargies à `cancelled` — les valeurs d'origine
  restent acceptées ;
- une écriture `cancelled` **exige** date, auteur, motif d'au moins 10 caractères :
  une annulation anonyme est impossible, même en SQL direct ;
- une écriture **non** annulée ne peut porter aucune trace d'annulation : les deux
  états ne se mélangent pas.

Plus six index partiels (`WHERE status = 'cancelled'`) pour la question « qu'y
a-t-il d'annulé ? » et pour laisser intacts les index « reste à payer » de 0015.

### 4.1 Retour arrière

`0018_..._cancellation.down.sql` refuse de s'exécuter tant qu'une écriture est
annulée : retirer les colonnes obligerait à choisir entre repasser la ligne en
« payé » (faux) ou la supprimer (pire). En mode forcé
(`SET LOCAL v5.force_down = 'oui'`, la forme corrigée au lot 6.38), chaque ligne
annulée reprend son état d'avant, jamais « payé » par défaut.

Vérifié sur la base : refus sans autorisation, exécution forcée qui rétablit bien
`paid`, colonnes supprimées, puis migration réappliquée sans erreur.

---

## 5. L'API (aucune route nouvelle)

Tout passe par `PATCH /api/admin/finance?school=…`, qui acceptait déjà
`settle`, `reopen` et `edit` :

| `op` | Corps | Effet |
| --- | --- | --- |
| `cancel` | `{ kind, id, reason }` | statut `cancelled`, trace complète → **200** |
| `restore` | `{ kind, id }` | retour à l'état d'avant → **200** |

Codes : 400 (motif absent ou trop court), 403 (pas la direction), 404 (écriture
inconnue, ou d'une autre école), 409 (déjà annulée / pas annulée / règlement ou
correction d'une ligne annulée).

---

## 6. Les tests (29 nouveaux, 713 au total)

`tests/unit/finance-cancellation.test.ts` — **18 tests**, sans base : ce qui peut
être annulé (ouvert **et** déjà payé), jamais deux fois, motif lisible et nettoyé,
statut incohérent refusé, rétablissement vers l'état d'avant, totaux qui ignorent
les annulations, note d'affichage.

`tests/integration/finance-cancellation.test.ts` — **11 tests**, base réelle :
trace complète écrite, quatre natures d'écriture, double annulation 409, motif
court 400, enseignant 403, écriture de l'autre école invisible (404), **la base
refuse une annulation sans motif même en SQL direct**, rétablissement qui rend
`paid`, règlement et correction d'une ligne annulée refusés.

Résultat : **713 passés / 1 ignoré** (50 fichiers + 1 ignoré) ; `eslint .` 0 ;
`tsc --noEmit` 0 ; `next build` OK.

---

## 7. Ce qui n'a pas bougé

- Les justificatifs du lot 6.37 restent attachés à l'écriture annulée — c'est
  même le cas où ils servent le plus : ils disent pourquoi la ligne a été annulée.
- Les paies restent corrigeables depuis le tableau des dépenses (6.37).
- La règle du client reste intacte : **l'administration modifie tout, même après
  validation** ; l'annulation étend cette règle au lieu de la restreindre.

---

## 8. Recette

```bash
cd project
rm -rf .next
npx tsc --noEmit && npx eslint . --max-warnings=0
npx vitest run            # 713 passés / 1 ignoré
npx next build
```

Migration, deux fois, puis retour arrière :

```bash
psql "$DATABASE_URL" -f drizzle/0018_v5_finance_cancellation.sql   # 2e passage : sans erreur
psql "$DATABASE_URL" -f drizzle/0018_v5_finance_cancellation.down.sql
# -> ERROR: 0018 (annulation) : N écriture(s) encore annulée(s)…
printf "BEGIN;\nSET LOCAL v5.force_down = 'oui';\n" > /tmp/force.sql
cat drizzle/0018_v5_finance_cancellation.down.sql >> /tmp/force.sql
echo "COMMIT;" >> /tmp/force.sql && psql "$DATABASE_URL" -f /tmp/force.sql
```
