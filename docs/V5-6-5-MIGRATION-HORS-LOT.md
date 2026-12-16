# V5-6.5 — Migration hors lot neutralisée

## Ce qui s'est passé chez vous (étape 8 en échec)

Le journal affichait **« base saine »** :

```
[OK] regles_unicite_heritees  = 0
[OK] regles_unicite_semantique = 0
[OK] objets_uniques_remplacements = public.CREATE UNIQUE INDEX teacher_replacements_pkey … (id)
```

et pourtant un test échouait :

```
× allows a second, non-overlapping window for the same group and substitute
  → {"constraint":"teacher_replacement_active_unique"} : expected 409 to be 201
```

**Les deux disent la vérité.** Ils ne regardent pas le même endroit :

| | Vraie base `quranic_school` | Base jetable de test |
|---|---|---|
| Construite par | l'installeur, qui n'applique **que** les migrations du lot (0005 → 0008) | `tests/integration/global-setup.ts`, qui rejoue **tous** les fichiers `drizzle/000*_v5_*.sql` du dépôt |
| Contient `teacher_replacement_active_unique` | non | **oui**, recréé par une migration que le lot ne livre pas |

La cause est donc un **fichier de migration resté dans `drizzle/`** — d'un ancien essai ou d'un
lot abandonné — qui recrée l'index `teacher_replacement_active_unique`. Il ne touche jamais la
production (l'installeur ne le joue pas), mais le harnais de test le rejoue à chaque fois, et
c'est lui qui fait échouer l'étape 8. Je l'ai reproduit ici à l'identique avant de corriger.

## Ce que fait maintenant l'installeur

1. **Étape 2** : il inventorie `drizzle/` et **nomme** tout fichier `000*_v5_*.sql` qui n'est pas
   du lot :
   ```
   [!!] 1 migration(s) hors lot que le harnais de tests va re jouer :
        ! drizzle/0009_….sql — recrée teacher_replacement_active_unique, que ce lot supprime
   ```
2. **Étape 4** : il en garde une copie intacte dans les archives
   (`…\v5_batch_6.5_…\drizzle-hors-lot\`) puis renomme le fichier en `.sql.hors-lot`.
   Il reste dans votre dossier, visible, mais le harnais ne le rejoue plus.
3. **Rapport et `DEV-MANIFEST.md`** : nouvelle rubrique « Migrations hors lot neutralisées »,
   avec le nom du fichier et l'objet qu'il recréait.

Le renommage est **réversible** : `0009_….sql.hors-lot` → `0009_….sql`.

Si vous préférez les laisser en place, l'option existe : `--keep-stray-migrations`, et le risque
d'échec de l'étape 8 est alors annoncé dans le journal.

## Message d'erreur de l'application corrigé

Le 409 parlait d'appliquer « la migration 0003 », ce qui était faux depuis V5-6.3. Le message
indique maintenant la migration **0008** et dit où chercher si l'objet revient : un fichier de
`drizzle/` que l'installeur n'a pas livré.

## Rien d'autre ne change

Aucune migration nouvelle, aucune donnée touchée, aucune règle modifiée. Ce lot livre : ce
document, le message d'erreur corrigé (`src/app/api/replacements/route.ts`) et l'installeur qui
sait nommer et neutraliser une migration hors lot.

## Vérifications faites ici

- Cas reproduit : dépôt + fichier `0009` recréant l'index → **échec identique** à celui de chez vous.
- Même dépôt après neutralisation par l'installeur → **9/9, « Installation terminée sans échec »**.
- `tsc`, ESLint sur les fichiers du lot, `next build`, `vitest` : voir le rapport d'installation.

## Étapes pour vous

1. Poser `install_v5_6_5.py` à la racine du projet.
2. Fermer le serveur (`Ctrl+C`).
3. Lancer `python install_v5_6_5.py` puis taper `O`.
4. Lire l'étape 2 : elle doit nommer la migration hors lot (probablement une seule).
5. Lire l'étape 8 : les tests doivent passer.
6. Si un jour cette migration vous est nécessaire, elle est dans les archives du lot —
   dites-le-moi avant de la remettre en place.
