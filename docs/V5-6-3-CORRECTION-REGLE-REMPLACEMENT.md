# V5-6.3 — La règle héritée « un remplacement actif », corrigée pour de bon

**Date :** 2026-11-25
**Déclencheur :** échec de l'installation V5-6.2 chez le client, étape 8, un seul test :

```
× allows a second, non-overlapping window for the same group and substitute
  {"error":"The database still enforces an inherited uniqueness rule…",
   "constraint":"teacher_replacement_active_unique", …} — expected 409 to be 201
```

L'installation s'est arrêtée proprement : fichiers restaurés, base intacte, aucune
donnée perdue.

## 1. Ce qui n'allait pas

Trois migrations tentaient déjà de supprimer cette règle héritée. Aucune ne
l'attrapait, pour trois raisons différentes :

| Migration | Sa règle de reconnaissance | Pourquoi elle a manqué |
|---|---|---|
| 0002 | nom exact `teacher_replacement_active_unique`, **index autonome**, schéma `public` | ne voit pas une **contrainte**, ni un autre schéma |
| 0003 | colonnes **exactement** `(group_id, school, substitute_user_id)` | une colonne en plus ⇒ ignorée |
| 0006 | colonnes ⊆ `(group_id, school, substitute_user_id)` | idem, et sa **sonde** avait le même angle mort |

C'est le second point qui explique le silence du journal : la sonde
`regles_unicite_heritees` répondait **0** alors que la base bloquait encore. Le
diagnostic et le correctif partageaient la même erreur de raisonnement.

## 2. Ce que fait la V5-6.3

Migration `drizzle/0008_v5_replacement_active_rule.sql` :

- parcourt **chaque** table nommée `teacher_replacements`, dans **tous** les
  schémas non système ;
- supprime tout objet UNIQUE — **index ou contrainte** — qui contient
  `group_id` **et** `substitute_user_id` et qui **ne contient aucune borne de
  temps** (`starts_at` / `ends_at`) ;
- **conserve** le garde-fou anti-doublon exact du lot V5-2, qui porte justement
  sur les bornes de temps ;
- **vérifie son propre résultat** et lève une exception en nommant le schéma et
  l'objet s'il en reste un. L'installation s'arrête alors à l'étape 5, avec un
  message exact, au lieu d'échouer à l'étape 8 sur un test obscur.

Deux contrôles ont été ajoutés au journal d'installation, précisément pour que
ce cas ne puisse plus passer inaperçu :

```
[OK]  regles_unicite_semantique = 0
[OK]  objets_uniques_remplacements = public.CREATE UNIQUE INDEX teacher_replacements_pkey …
[OK]  schemas_remplacements = public
```

`schemas_remplacements` répond à une question qu'on n'avait jamais posée : dans
quel(s) schéma(s) vit réellement la table chez le client.

## 3. Preuve, et non supposition

L'échec du client a été **reproduit** en laboratoire avec une base portant une
règle héritée qui échappe à 0002, 0003 et 0006 (nom non visé, colonne en plus,
aucune borne de temps) :

| Recette | Résultat |
|---|---|
| Installeur **6.2** sur cette base | **échec**, 5 tests rouges, `409`, sonde à `0` — exactement le symptôme client |
| Installeur **6.3** sur la même base | **9/9**, EXIT=0, `regles_unicite_semantique = 0` |
| Installeur **6.3** sur la base standard | **9/9** (non-régression) |
| Migration 0008 jouée deux fois | idempotente (0 règle la seconde fois) |
| Suite complète sur les deux bases | 205 réussis, 1 ignoré (206) |

Un seul test a été modifié : `down-migration.test.ts` rejoue désormais 0008 dans
sa base de travail. Son propre commentaire dit « l'installeur applique toutes les
migrations, la base de recette doit faire de même » — la liste était simplement
restée en arrière. Aucune assertion n'a été affaiblie.

## 4. Reste à confirmer côté école

Le laboratoire reproduit **la classe** de défaut, pas nécessairement **la forme
exacte** de l'objet présent dans la base du client. Deux façons de lever le doute,
la seconde suffisant :

1. envoyer le fichier déjà sauvegardé par l'installeur :
   `…\Quranic-School-Archives\v5_batch_6.2_20261125-162558\db\pre-v5-baseline.sql` ;
2. lancer la 6.3 et regarder les deux lignes du journal citées au §2 : si
   `regles_unicite_semantique = 0` et que l'étape 8 passe, la question est close.

Si l'objet vivait dans un autre schéma, `schemas_remplacements` le dira
explicitement.
