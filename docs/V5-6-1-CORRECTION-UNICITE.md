# V5-6.1 — Incident de recette du 2026-11-25 : unicité héritée sur les remplacements

## Ce qui s'est passé

À l'installation du lot V5-6, `vitest run` s'est arrêté sur **un seul test**, les
162 autres passant :

```
FAIL tests/integration/replacements-conflicts.test.ts
  > POST /api/replacements — overlap guard
  > allows a second, non-overlapping window for the same group and substitute
AssertionError: expected 409 to be 201
```

L'installateur a fait exactement ce qu'il devait faire : il a **annulé** la
migration 0005 et **restauré** les fichiers d'origine. Aucune perte, aucun état
intermédiaire.

## Cause racine

Depuis le lot V5-2, la règle métier est : *deux remplacements peuvent se suivre
pour la même classe et le même remplaçant, tant que leurs **fenêtres** ne se
chevauchent pas*. C'est le code (`findReplacementConflicts`) qui tranche.

La base du client porte encore l'ancienne règle du lot V5-1 : *un seul
remplacement actif par classe et par remplaçant*, sous forme d'un objet UNIQUE.
PostgreSQL refuse donc la deuxième fenêtre avec un `duplicate key`, que l'API
traduit en `409`.

La migration 0003 supprimait déjà cette règle, **mais uniquement** lorsque ses
colonnes étaient exactement `(school, group_id, substitute_user_id)`. Toute
variante — même règle, colonnes différentes, autre nom, index ou contrainte —
passait au travers. C'est précisément le cas de la base du client.

## Reproduction exacte

Le banc de développement ne reproduisait pas l'incident, parce que sa base de
test ne contenait que la variante canonique (que 0003 sait supprimer). Nous avons
ajouté au dépôt une base de référence qui reproduit le poste client :

```
/home/user/baseline/drizzle/client_variant_legacy_unique_20261125.sql
  + CREATE UNIQUE INDEX teacher_replacement_one_active_v2
        ON teacher_replacements (group_id, substitute_user_id)
        WHERE status = 'active';
```

Avec cette base, **le même test échoue de la même façon**, et il n'échoue plus
après la correction. C'est la preuve avant/après demandée pour ce lot.

## Correction

1. **Migration `0006_v5_replacement_legacy_unique.sql`** — supprime tout objet
   UNIQUE de `teacher_replacements` dont les colonnes (hors `status`) sont un
   **sous-ensemble** de `(school, group_id, substitute_user_id)` et contiennent
   `group_id` **et** `substitute_user_id` : c'est toute forme de l'ancienne règle,
   quel que soit son nom.
   Ne sont jamais touchés : la clé primaire, l'index anti-doublon exact
   `(…, starts_at, ends_at)` du lot V5-2, et tous les index non uniques
   (calendrier, recherche de chevauchement). Idempotente, rejouable.
2. **Diagnostic rendu lisible** dans `src/app/api/replacements/route.ts` : un
   `409` de cette famille renvoie désormais le **nom de l'objet fautif** et une
   piste d'action. L'incident devient lisible depuis le journal, sans accès psql.
3. **Test de non-régression** `tests/integration/legacy-replacement-index.test.ts` :
   fabrique la variante, vérifie qu'elle **bloque bien** (409 nommé), applique
   0006, vérifie que la même requête repasse en **201** et qu'aucun remplacement
   n'est perdu.
4. **Vérification à l'installation** : le rapport n'est déclaré réussi que si
   `regles_unicite_heritees = 0`. Si une forme inconnue subsistait, l'installateur
   le dirait au lieu d'attendre le test.
5. `tests/integration/down-migration.test.ts` applique désormais 0006 sur sa base
   jetable, comme le fait l'installateur.

## Résultat

| Base de test | Avant | Après |
| --- | --- | --- |
| `0000_baseline.sql` (nominal) | 164/165 | **165/165** |
| `legacy_client_with_inherited_index_s.sql` | 164/165 (selon l'ordre des fichiers) | **165/165** |
| `client_variant_legacy_unique_20261125.sql` (reproduction) | **1 échec : 409 ≠ 201** | **165/165** |

`tsc --noEmit` propre · `next build` propre · installateur `install_v5_6_1.py`
recetté **9/9** sur une base reproduisant le poste client.

## Ce que cela change pour l'école

- Une deuxième vacation de remplacement pour la même classe et le même
  remplaçant est de nouveau acceptée, comme prévu depuis V5-2.
- Le contrôle de chevauchement reste actif : deux fenêtres qui se croisent sont
  toujours refusées, et un doublon exact aussi.
- Aucun remplacement existant n'est supprimé : la migration ne touche qu'aux
  règles de la base, jamais aux données.
