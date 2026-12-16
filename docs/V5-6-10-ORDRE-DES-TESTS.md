# V5-6.10 — La vraie cause du 409 : un test qui salit la base partagée

## Ce que votre journal disait, et ce qu'il prouvait

Votre étape 8 échoue sur une seule ligne :

```
× allows a second, non-overlapping window for the same group and substitute
  → teacher_replacement_active_unique · expected 409 to be 201
```

et, juste après, votre installeur liste la base de test :

```
Index uniques présents dans la base de test au moment de l'échec :
    · teacher_replacements_pkey
```

**Ces deux lignes sont incompatibles.** Si la règle fautive n'existe plus au
moment du relevé, elle n'a pas pu produire le 409. La base de test était donc
propre à la fin… et fautive **pendant** un fichier de test précis.

C'était exactement ça.

## La cause

`drizzle/0001_v5_school_management.sql` contient :

```sql
CREATE UNIQUE INDEX IF NOT EXISTS teacher_replacement_active_unique
  ON public.teacher_replacements (school, group_id, substitute_user_id)
 WHERE status = 'active';
```

et `drizzle/0008_v5_replacement_active_rule.sql`, la migration qui installe le
modèle des fenêtres, **la supprime**.

Or `tests/integration/schema.test.ts` contient un test d'idempotence qui rejoue
`0001` **deux fois**, sur la base partagée. Rejouer `0001` réinstalle la règle :
`IF NOT EXISTS` ne l'empêche pas, puisque 0008 l'avait retirée. À partir de cet
instant, la base de test n'est plus dans l'état de production — et le fichier qui
vérifie la deuxième fenêtre légitime échoue en 409.

Chez vous, `schema.test.ts` s'exécute **avant** `replacements-conflicts.test.ts` :
l'échec. Chez moi, l'ordre est inverse : tout passait. Le résultat dépendait donc
de l'ordre des fichiers, c'est-à-dire de la taille des fichiers du dépôt — pas de
votre base, pas de vos migrations, pas du harnais.

Mes lots précédents cherchaient au mauvais endroit ; votre étape 6 avait raison
depuis le début.

## Les trois corrections

1. **Le test d'idempotence se nettoie lui-même.** Après avoir rejoué `0001`, il
   réapplique `0008` et **vérifie** que la règle héritée a disparu. Le fichier
   laisse la base dans l'état de production.
2. **Une garde avant chaque fichier de test** (`tests/setup-db.ts`). Si une règle
   héritée est présente au démarrage d'un fichier, elle est retirée **et nommée** :
   ```
   [harness] règle d'unicité héritée trouvée en base de TEST avant
             tests/integration/… : teacher_replacement_active_unique — retirée
   ```
   Un test ne peut donc plus empoisonner les suivants, quel que soit l'ordre.
3. **Un test de schéma qui affirmait l'ancienne règle.** `schema.test.ts` vérifiait
   que la base refuse deux remplacements actifs pour le même trio : c'est
   précisément ce que 0008 supprime. Il ne passait que grâce à la pollution
   ci-dessus. Il vérifie désormais le modèle réel (deux fenêtres actives
   acceptées, fenêtre inversée refusée), et nettoie ses lignes.

## Vérifié

| Scénario | Avant | Après |
| --- | --- | --- |
| Ordre client (`schema.test.ts` puis `replacements-conflicts.test.ts`) | 409, échec | **31 tests passés** |
| Ordre inverse | — | **31 tests passés** |
| Sonde qui laisse volontairement la règle en base | échec du fichier suivant | règle nommée et retirée, **fichier suivant vert** |
| Campagne complète, trois variantes de dump client (dont `…active_unique (group_id, substitute_user_id, holder_user_id)`) | — | **219 passés, 1 ignoré**, trois fois |

## Étapes

1. Poser `install_v5_6_10.py` à la racine du projet.
2. Fermer le serveur (`Ctrl+C`).
3. Lancer `python install_v5_6_10.py`, puis taper `O`.
4. Étape 8 : la campagne doit passer (219 tests). Si un fichier salit encore la
   base, la ligne `[harness] …` apparaîtra dans le journal et nommera l'objet.
