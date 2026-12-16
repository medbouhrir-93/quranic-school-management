# V5-6.34 — Confirmer, rouvrir, corriger une écriture financière

**Lot :** V5-6.34 · **Version installée :** `V5-BATCH-6.34` · **Précédent :** V5-6.33
**Base de données :** migration `0015_v5_finance_entry_status` (additive)

> Le constat, mot pour mot : un enregistrement créé « en attente » y restait pour toujours.
> L'argent arrivait, l'enseignant était payé — et l'écran ne permettait ni de le dire ni de
> corriger une faute de frappe. La seule issue était de créer une seconde ligne : deux
> écritures pour un seul fait, et des totaux qui comptent double.
>
> L'écran l'avouait lui-même : « la modification ultérieure du statut n'est pas encore
> disponible ». Ce lot supprime cette phrase et fait ce qu'elle annonçait.

---

## 1. Ce qui manquait exactement

| Ce qui existait | Ce qui n'existait pas |
|---|---|
| Le serveur savait régler un frais `pending` → `paid` (`V5-A7`) | Aucun bouton pour le faire, sauf dans l'alerte des salaires en retard |
| Le serveur savait régler une rémunération `due` → `paid` | Rien dans le tableau des rémunérations : une ligne du mois en cours restait « due » |
| Les dépenses et recettes se créaient | Elles n'avaient **aucun statut** : une facture « à payer » et une facture « payée » étaient indiscernables, et comptaient pareil |
| — | Aucune correction possible : montant, date, personne, référence |

## 2. Les trois gestes

Chaque ligne de chaque tableau porte désormais trois boutons :

| Geste | Effet | Garde-fou |
|---|---|---|
| **Confirmer** (« Marquer payé / versé / reçu ») | L'écriture passe à « réglée », avec sa date de règlement | Le serveur n'accepte que depuis l'état ouvert : un double clic ne réécrit pas la date |
| **Rouvrir** | Retour à « en attente / à payer », la date de règlement est effacée | Le serveur n'accepte que depuis l'état réglé |
| **Modifier** | Fenêtre pré-remplie : montant, dates, personne, reçu, mode, notes, statut | Remplacement complet de la ligne — jamais de mise à jour partielle incohérente |

Chaque geste écrit une ligne de journal (`payment.settle`, `payroll.reopen`, `expense.edit`…)
avec l'état avant et après : on peut toujours répondre à « qui a marqué ceci payé, et quand ».

## 3. Les statuts, enfin nommés une seule fois

`src/lib/finance-entry.ts` est le seul endroit qui décide du vocabulaire :

| Nature | Ouvert | Réglé |
|---|---|---|
| Frais de scolarité | `pending` | `paid` |
| Rémunération | `due` | `paid` |
| Dépense | `due` | `paid` |
| Autre recette | `pending` | `received` |

Les deux premières lignes reprennent les mots déjà en base : aucune donnée existante n'est
réécrite. L'API et l'écran lisent ce fichier, donc ils ne peuvent plus diverger — leçon du lot
6.33, où deux définitions du « juste » avaient fini par se contredire.

## 4. Migration 0015

```sql
ALTER TABLE expenses            ADD COLUMN status text NOT NULL DEFAULT 'paid';
ALTER TABLE aq_school_expenses  ADD COLUMN status text NOT NULL DEFAULT 'paid';
ALTER TABLE school_other_income ADD COLUMN status text NOT NULL DEFAULT 'received';
-- + settled_at date
```

- **Additive** : trois colonnes par table, avec défaut ; aucune ligne réécrite, aucun `SELECT`
  d'avant cassé.
- **Le passé reste le passé** : les lignes déjà saisies deviennent « réglées ». Elles ont été
  enregistrées comme des faits accomplis ; les basculer en « en attente » inventerait des
  dettes que personne n'a déclarées.
- **Idempotente** : rejouable sans erreur (`IF NOT EXISTS`, contraintes testées avant ajout).
- **Retour arrière** : `drizzle/0015_v5_finance_entry_status.down.sql` refuse d'effacer des
  règlements tant qu'il reste des lignes en attente, et indique la requête d'export.

## 5. Ce que l'écran affiche en plus

- Deux nouveaux indicateurs : **recettes en attente** et **dépenses à payer** — l'argent promis
  n'est plus confondu avec l'argent reçu ;
- les totaux ne comptent que ce qui est réellement encaissé ou sorti : « Recettes totales
  encaissées » et « Dépenses de l'école » ont désormais le même sens que leur nom ;
- une colonne **Statut** dans les tableaux des dépenses et des recettes ;
- le formulaire de création laisse choisir le statut dès la saisie (« à payer » ou « payé »),
  pour les quatre natures.

## 6. API

`PATCH /api/admin/finance?school=…`

```json
{ "kind": "tuition", "id": 42, "op": "settle", "paidAt": "2026-11-24", "method": "Interac" }
{ "kind": "payroll", "id": 7,  "op": "reopen" }
{ "kind": "expense", "id": 9,  "op": "edit", "amount": 4500, "date": "2026-11-02", ... }
```

- `op` absent = `settle` : l'appel d'origine (`kind` + `id` + `paidAt`) continue de fonctionner.
- `400` pour une opération inconnue, un statut qui n'appartient pas à la nature, un montant
  nul ou une date invalide.
- `403` pour tout ce qui n'est pas administrateur — y compris un enseignant qui voudrait
  confirmer son propre versement.
- `409` quand la ligne n'est pas dans l'état attendu (déjà réglée, déjà ouverte) ou quand la
  référence de reçu existe déjà.

## 7. Tests

| Suite | Avant | Après |
|---|---|---|
| Total | 594 passés / 1 ignoré | **615 passés / 1 ignoré** |

- `tests/unit/finance-entry.test.ts` — 6 tests : vocabulaire, refus des statuts croisés
  (`paid` n'est pas un statut de recette), retard d'une rémunération jugé au mois.
- `tests/integration/finance-entry-status.test.ts` — 15 tests sur base réelle : encaisser un
  frais, refuser un double règlement, rouvrir, corriger sans créer de ligne, exiger une date,
  verser une rémunération, accepter la forme d'appel d'origine, dépense « à payer » puis
  payée, dépense déjà payée par défaut, recette encaissée puis rouverte, correction d'une
  recette, refus d'un statut croisé, refus d'un enseignant.

`eslint --max-warnings=0` : **0**. `tsc --noEmit` : **0**. `next build` : succès.
Migration rejouée deux fois et annulée une fois sur la base de recette : aucune erreur.

## 8. Ce que ce lot ne fait pas

- **Pas de suppression** : on corrige et on rouvre, on ne supprime pas. Une écriture financière
  effacée ne laisse aucune trace de ce qui a été dit — c'est exactement ce qu'un journal doit
  éviter. Si une ligne est vraiment fausse de bout en bout, elle se corrige à zéro… et cette
  possibilité reste à décider avec vous, pas à imposer.
- **Pas de paiement partiel** : une écriture est ouverte ou réglée. Un versement en deux fois
  se saisit en deux lignes, ce que les totaux gèrent sans ambiguïté.
