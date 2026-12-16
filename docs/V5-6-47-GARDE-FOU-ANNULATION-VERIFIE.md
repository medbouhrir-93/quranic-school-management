# V5-6.47 — Le garde-fou d'annulation est vérifié

**Livré le 1er décembre 2026.** Une migration (0021), aucune ligne modifiée.

---

## 1. L'échec, chez toi seulement

```
× annuler > la base refuse elle-même une annulation sans motif (garde-fou 0018)
  → promise resolved "Result{ command: 'UPDATE' }" instead of rejecting
```

Le test dit exactement ce qu'il faut : une annulation **sans motif** a été
acceptée par PostgreSQL. Le garde-fou annoncé par la 6.39 n'existait pas dans ta
base. Et pourtant : `788 passed`, un seul rouge, et tout le reste de la chaîne
(tsc, eslint, build, les dix autres tests d'annulation) vert.

## 2. La cause : « elle existe, donc elle est bonne »

La migration 0018 n'ajoute sa contrainte que sous cette condition :

```sql
IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = t || '_cancellation_check')
THEN ... ADD CONSTRAINT ... END IF;
```

C'est une hypothèse fausse. Ta base porte déjà `expenses_cancellation_check`
dans une **version plus faible** — une annulation y exige une date, mais ni
auteur ni motif. 0018 la voit, la croit correcte, passe son chemin. Le nom était
le bon ; la règle ne l'était pas.

C'est la même famille de défaut que `teacher_payroll_paid_date` (lot 6.43) :
**une contrainte du client que nos migrations supposaient identique aux nôtres.**

## 3. La correction : comparer, pas supposer

La migration 0021, sur les six tables d'écritures des deux écoles :

| État trouvé | Ce qu'elle fait |
| --- | --- |
| contrainte absente | elle la **crée** |
| contrainte conforme | elle **ne touche à rien** |
| contrainte plus faible | elle la **remplace**, après vérification |
| écritures qui contredisent la règle | elle **s'arrête** en les comptant |

Le point délicat est « conforme ». Comparer la définition à un texte recopié à la
main aurait dérivé dès la première retouche de 0018. La règle canonique est donc
**demandée à PostgreSQL lui-même** :

```sql
CREATE TEMP TABLE _canon_cancel (...);
ALTER TABLE _canon_cancel ADD CONSTRAINT _canon_cancel_rule CHECK (…);
SELECT pg_get_constraintdef(oid) INTO attendu FROM pg_constraint WHERE conname = '_canon_cancel_rule';
```

Puis la définition réelle de chaque table est comparée à `attendu`. Un test
vérifie en plus que **0018 et 0021 énoncent la même règle**, mot pour mot : les
deux fichiers ne peuvent plus diverger.

Et si une écriture contredisait la règle renforcée, la migration lève une
exception qui nomme la table et le nombre de lignes : on ne réécrit pas l'histoire
comptable d'une école pour faire passer un test.

## 4. Un second défaut trouvé par la recette : la sonde se trompait aussi

L'installeur ne joue une migration que si sa **sonde** (« déjà appliquée ? »)
répond non. La première version de ma sonde testait la présence du mot `btrim`
dans la définition. Une contrainte de façade du type

```sql
CHECK (cancel_reason IS NULL OR length(btrim(cancel_reason)) >= 10)
```

contient `btrim`… sans jamais lier le motif au statut : la sonde répondait
« déjà appliquée », 0021 était **sautée**, et ta base restait faible. Les tests
seraient passés (la base de test est reconstruite à partir des fichiers), mais la
vraie base de l'école, non. C'est exactement le piège que ce lot devait fermer.

La sonde exige désormais les **trois** marqueurs de la règle canonique :
`cancelled_by IS NOT NULL`, `btrim(cancel_reason)`, `status_before_cancel IS NULL`.

## 5. Vérifications

| Étape | Résultat |
| --- | --- |
| Dépôt complet | **807 tests passés / 1 ignoré** (61 fichiers) |
| `tests/integration/cancellation-guard-repair.test.ts` | **4 tests** : base abîmée reproduite, contrainte remplacée, annulation sans motif refusée par la base, motif valable accepté, idempotence, refus si données contradictoires |
| `tests/integration/finance-cancellation.test.ts` | **11 tests**, dont celui qui échouait — inchangé |
| `tsc --noEmit` / `eslint` / `next build` | 0 erreur / 0 problème / build OK |
| Reproduction en laboratoire (0018 affaibli, sans 0021) | **le message exact de ton log** : `promise resolved "Result{ command: 'UPDATE' }" instead of rejecting` |
| Même copie, avec 0021 | **11/11 verts** |
| Recette **6.47** sur ta base (contrainte d'annulation de façade + `teacher_payroll_paid_date` stricte) | **9/9 — EXIT=0**, `807 passed | 1 skipped` |
| Journal d'installation | `NOTICE: 0021 : contrainte expenses_cancellation_check remplacée — elle était plus faible : …` puis `0 créée(s), 1 remplacée(s), 5 déjà conforme(s)` |
| Après installation, sur la base réelle | définition stricte ; annulation sans motif **REFUSÉE** ; annulation motivée **acceptée** |

## 5. Ce que tu dois voir chez toi après installation

```sql
-- doit renvoyer une définition contenant « btrim »
SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'expenses_cancellation_check';
```

Et dans le journal d'installation, une ligne du type :

```
NOTICE: 0021 : contrainte expenses_cancellation_check remplacée — elle était plus faible : …
NOTICE: 0021 : garde-fou d'annulation — 0 créée(s), 1 remplacée(s), 5 déjà conforme(s).
```

## 6. Fichiers

| Fichier | Rôle |
| --- | --- |
| `drizzle/0021_v5_cancellation_guard_strict.sql` | vérifie et répare la contrainte d'annulation |
| `drizzle/0021_v5_cancellation_guard_strict.down.sql` | ne défait rien (renforcer n'a pas à être annulé), vérifie l'état |
| `tests/integration/cancellation-guard-repair.test.ts` | reproduit ta base, prouve la réparation |
