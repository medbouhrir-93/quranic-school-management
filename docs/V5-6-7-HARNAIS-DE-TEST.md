# V5-6.7 — Le harnais de test est enfin livré

## Le vrai défaut, celui qui résistait depuis trois lots

Votre étape 8 échoue toujours sur la même ligne :

```
× allows a second, non-overlapping window for the same group and substitute
  → constraint: teacher_replacement_active_unique · expected 409 to be 201
```

alors que l'étape 6 affiche `regles_unicite_semantique = 0`. Les deux disent vrai.
Ils ne regardent pas le même endroit, et **l'endroit qui compte n'était pas à jour**.

| | Votre vraie base `quranic_school` | Base jetable `quranic_school_v5_test` |
|---|---|---|
| Qui la construit | l'installeur, avec **mon** code | `tests/integration/global-setup.ts`, avec **votre** version |
| Migrations rejouées | 0005 → 0008, à chaque lot | la liste de votre version, qui ne connaît pas 0008 |
| Règle héritée | absente | **présente**, héritée du dump pré-V5 |

**`tests/integration/global-setup.ts`, `tests/setup-db.ts` et `vitest.config.ts`
n'ont jamais été dans mes lots.** Depuis V5-6, chaque correction de migration
arrivait donc dans la vraie base mais **jamais** dans la base de test. Mes correctifs
précédents (0006, 0008, la règle par intention) étaient justes — ils n'étaient
simplement jamais rejoués de votre côté. C'est ma faute, pas la vôtre.

## Ce que fait maintenant le lot

1. **Il livre le harnais** : `tests/integration/global-setup.ts`, `tests/setup-db.ts`,
   `vitest.config.ts`. Votre version locale est sauvegardée avant remplacement.
2. **Le harnais se vérifie lui-même.** Après chaque migration, il regarde s'il vient
   d'apparaître une règle d'unicité sur `teacher_replacements` qui ne tient pas
   compte des bornes de temps. S'il en trouve une qui survit à la dernière
   migration, il **la nomme** et la retire de la base de test seulement :
   ```
   [harness] règle d'unicité héritée retirée de la base de TEST : teacher_replacement_active_unique
             (réintroduite par drizzle/0009_….sql)
   [harness] base de test alignée sur le modèle des fenêtres (aucune règle héritée).
   ```
   Si elle ne peut pas être retirée, il **s'arrête en la nommant** — plus d'échec muet.
3. **L'installeur ne jette plus la base de test en cas d'échec.** Il affiche dans le
   journal les index uniques trouvés dans `quranic_school_v5_test`, avec leur
   définition, et la conserve pour diagnostic.

## Vérifié ici, en reproduisant votre symptôme

Scénario : une migration ajoutée après 0008 qui recrée `teacher_replacement_active_unique`
(c'est exactement l'état de votre base de test). Résultat :

```
[harness] 0009_v5_zz_scenario.sql a (re)créé une règle d'unicité héritée : teacher_replacement_active_unique
[harness] règle d'unicité héritée retirée de la base de TEST : teacher_replacement_active_unique
[harness] base de test alignée sur le modèle des fenêtres (aucune règle héritée).
Test Files  18 passed | 1 skipped (19)
Tests       213 passed | 1 skipped (214)
```

Sans correctif, ce même scénario donnait votre `409 attendu 201`.

## Aucune migration, aucune donnée touchée

Le lot ne change ni la base, ni les questionnaires, ni les traductions : il ne
corrige que l'outillage de test et le journal d'installation.

## Étapes pour vous

1. Poser `install_v5_6_7.py` à la racine du projet.
2. Fermer le serveur (`Ctrl+C`).
3. Lancer `python install_v5_6_7.py`, puis taper `O`.
4. Étape 2 : `tests/integration/global-setup.ts`, `tests/setup-db.ts` et
   `vitest.config.ts` doivent apparaître dans les fichiers remplacés.
5. Étape 8 : les tests doivent passer (213). Si jamais ils échouent encore, le
   journal nommera désormais l'index fautif et gardera la base de test : envoyez-moi
   ces lignes.
6. Puis vérifier à l'écran : la barre (24 px / 14 px), l'imposition « Toute l'école »
   visible par l'élève et par l'enseignant, et les traductions FR/AR.
