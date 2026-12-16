# V5-6.28 — Voir les 91, au lieu d'en discuter

**Lot :** V5-6.28 · **Version installée :** `V5-BATCH-6.28` · **Précédent :** V5-6.27 (titulaire / remplaçants)
**Base de données :** **aucune modification.**

> « attaque ESLint dépôt complet (informatif) : ✖ 146 problems (91 errors, 55 warnings) »

## Ce que ces chiffres disent déjà

Vous étiez à **194 (91 erreurs, 103 avertissements)** avant la V5-6.25 ; vous êtes à **146
(91 erreurs, 55 avertissements)**. Les avertissements ont donc baissé de **48** — exactement
le nombre que le lot de nettoyage a corrigé. La correction a bien porté, sur votre poste
comme ici.

Les **91 erreurs, elles, n'ont pas bougé d'un iota**. C'est l'information la plus utile du
message : elles ne dépendent pas du code que j'ai touché.

## Ce que j'ai éliminé, mesures en main

L'explication donnée en V5-6.25 (les versions des règles) ne tient plus. J'ai relancé le
contrôle sur les sources livrées avec **quatre jeux de règles** :

| Environnement | Résultat |
|---|---|
| eslint 9.39.4 + typescript-eslint 8.74.0 (versions du dépôt) | 0 problème |
| **eslint 10.16.0** (ce que télécharge un `npx eslint` sans `node_modules`) + tseslint 8.74.0 | **0 problème** |
| eslint 9.39.4 + **typescript-eslint 7.x** | **0 problème** |
| eslint 10 + typescript 7.0 (qui échoue franchement) | erreur explicite, pas 146 problèmes |

Donc : ce n'est ni ESLint, ni typescript-eslint, ni la version de TypeScript. **Les 91
erreurs sont dans des fichiers que le contrôle d'ici ne voit pas** — sinon elles
apparaîtraient aussi chez moi, avec les mêmes règles.

Le candidat le plus probable : des fichiers présents sur votre poste et absents du dépôt
livré — sauvegardes, anciennes copies, dossier d'atelier, ou une version antérieure d'un
composant restée à côté du nouveau.

## Ce que le lot apporte

### `npm run lint:doctor`

Un diagnostic qui **liste** au lieu de deviner :

1. **les versions réellement chargées** (eslint, typescript-eslint, react-hooks, typescript, node) ;
2. **la configuration réellement utilisée** — et les pièges : un `.eslintrc` hérité, une clé
   `eslintConfig`, un `node_modules` absent (qui fait télécharger d'autres règles) ;
3. **le volume** : nombre de fichiers contrôlés, erreurs, avertissements ;
4. **les règles** qui déclenchent, et **les fichiers** qui concentrent ;
5. **les fichiers suspects** — `.bak`, `.orig`, ` copy`, `backups/`, `legacy/`, ou tout ce
   qui vit hors de `src/`, `tests/`, `scripts/` : c'est là qu'il faut regarder d'abord ;
6. **les 12 premiers problèmes**, prêts à être copiés (fichier:ligne:colonne, règle, message).

Il écrit aussi **`eslint-report.json`** à la racine du projet : le rapport complet, sans
aucun code source, à m'envoyer pour que je corrige précisément.

```bash
npm run lint:doctor            # diagnostic lisible
npm run lint:doctor -- --brief # version courte (celle de l'installeur)
npm run lint:doctor -- --json  # tout sur la sortie standard
```

### L'installeur le lance tout seul

Quand le contrôle du dépôt complet échoue, l'installeur exécute désormais le diagnostic et
**imprime** les versions, les règles en cause, les fichiers qui concentrent et les fichiers
suspects. Plus besoin de me décrire ce que vous voyez : votre prochaine installation le dira.

### Deux garde-fous ajoutés au passage

- `backups/**`, `**/*.bak` et `eslint-report.json` sont explicitement ignorés par ESLint :
  les sauvegardes de l'installeur ne sont pas du code livré.
- `scripts/lint-core.mjs` est désormais la **seule** comptabilité, partagée par `lint:report`
  et `lint:doctor` : les deux rapports ne peuvent pas se contredire.

## Vérifications

- **11 tests unitaires** sur le diagnostic : séparation erreurs/avertissements, règles
  classées par volume, chemins raccourcis, règle absente nommée `(sans règle)`, dépôt propre,
  détection des sauvegardes et des dossiers hors périmètre, erreurs avant avertissements.
- Campagne complète : **537 tests passés / 1 ignoré**, 38 fichiers verts.
- `eslint --max-warnings=0`, `tsc --noEmit`, `next build` : propres.
- Recette installeur : 9/9, `0` test marqué `[harness]`.

## Ce que j'attends de vous

Une seule chose : **`eslint-report.json`** (ou la sortie de `npm run lint:doctor`). Il nomme
les 91 erreurs, fichier par fichier. Je les corrige ensuite comme le reste, sans toucher aux
données ni à votre configuration.
