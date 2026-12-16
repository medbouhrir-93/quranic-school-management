# V5-6.30 — Les 91 erreurs, trouvées

**Lot :** V5-6.30 · **Version installée :** `V5-BATCH-6.30` · **Précédent :** V5-6.29 (rapport mensuel)
**Base de données :** **aucune modification.**

> ESLint dépôt complet (informatif) : ✖ 146 problems (91 errors, 55 warnings)

Le nombre ne bougeait plus depuis quatre lots : 91 erreurs avant, 91 erreurs après. Ce n'était
donc pas le code que je corrigeais. Voici la cause, reproduite puis éliminée.

---

## La cause

ESLint ne se contente pas d'ignorer un commentaire `// eslint-disable-next-line règle` quand
cette règle **n'est pas chargée** par la configuration. Il répond :

```
Definition for rule '@next/next/no-img-element' was not found.   ← une ERREUR
```

**Une par commentaire.** Un dépôt qui contient quatre-vingt-onze commentaires de ce genre
annonce donc quatre-vingt-onze erreurs — sans qu'une seule ligne de code soit en faute.

Et mon `eslint.config.mjs` en était la cause directe : il ne chargeait **ni** le plugin Next,
**ni** `jsx-a11y`, **ni** `react`, **ni** `import`. Pire, il croyait régler le problème depuis
la V5-6.15 en écrivant `"@next/next/no-img-element": "off"` — or **mettre une règle « off »
ne la définit pas**. Le commentaire restait donc une erreur.

Vérifié sur les sources d'origine du projet : le fichier `src/components/quran-games/core-games.tsx`
contient exactement ce commentaire, et produit exactement cette erreur.

## La preuve : le compte exact est reproduit

Le détail qui rend le diagnostic certain : une règle **citée dans les `rules`** mais dont le
plugin n'est pas chargé produit une **erreur** ; une règle dont personne ne parle produit un
simple avertissement. La configuration livrée jusqu'ici déclarait
`"@next/next/no-img-element": "off"` — sans charger le plugin Next. Chaque fichier contenant
`// eslint-disable-next-line @next/next/no-img-element` comptait donc pour une erreur.

J'ai reconstruit le cas : 91 fichiers, chacun avec ce commentaire, et la configuration de la
V5-6.29.

| Configuration | Résultat |
|---|---|
| V5-6.29 (règle déclarée `off`, plugin Non chargé) | **✖ 91 problems (91 errors, 0 warnings)** |
| V5-6.30 (plugins chargés, règles déclarées) | **aucun problème** |

Le compte tombe exactement — 91 erreurs — ce qui explique aussi pourquoi il ne bougeait pas :
ces fichiers ne sont jamais ceux que je corrigeais.

Côté avertissements, les commentaires citant d'autres règles non chargées
(`jsx-a11y/*`, `react/*`, `import/*`) produisent le même message, un cran plus bas : c'est la
plus grosse part des 55 avertissements. Les deux disparaissent avec la même correction.

## Ce que le lot change

1. **Les plugins sont chargés et leurs règles déclarées `off`.**
   `@next/next`, `jsx-a11y`, `react`, `import` — tous livrés avec `eslint-config-next`, déjà
   présent. Aucune règle n'est **activée** : les noms existent, rien ne se met à signaler.
   Si un plugin manque (installation allégée), la configuration continue sans lui.
2. **Les commentaires devenus inutiles ne sont plus des avertissements.**
   `linterOptions.reportUnusedDisableDirectives: "off"`. Un commentaire qui ne sert plus n'est
   pas un défaut du code, et je ne réécris pas les fichiers du client pour l'effacer. Pour
   repartir à la chasse plus tard, il suffit de le repasser à `"warn"`.
3. **Un diagnostic qui ne peut pas tomber en panne** — `npm run lint:diagnostic`.
   Le précédent importait ESLint : si l'import échouait (dépendances incomplètes), il
   n'imprimait rien et il ne restait que la ligne « des problèmes subsistent ». Celui-ci
   **exécute** la commande ESLint et lit sa sortie JSON : aucune dépendance à charger, donc
   aucun mode de panne silencieux. Il écrit `lint-diagnostic.txt` (aucun code source dedans)
   et nomme, s'il en reste, les règles non chargées avec leur nombre et leurs fichiers.
4. **L'installeur** lance ce diagnostic et imprime ses lignes quand le contrôle échoue.

## Vérifications

- **5 tests de configuration** : les commentaires citant Next, jsx-a11y, react et import ne
  produisent plus rien ; un commentaire inutile ne produit plus d'avertissement ; une règle
  réellement inconnue **reste** signalée (on ne masque rien) ; un `any` reste un
  avertissement ; une image sans `alt` ne devient pas un problème (les règles sont
  déclarées, pas activées).
- **3 tests** sur la détection des règles non chargées : regroupement par règle, fichiers
  concernés, indifférence aux vrais défauts de code.
- Campagne complète : **566 passés / 1 ignoré** (567), 40 fichiers verts.
- `eslint --max-warnings=0`, `tsc --noEmit`, `next build` : propres.
- Recette installeur : 9/9, `0` test marqué `[harness]`.

## Si votre compteur n'est toujours pas à zéro

Lancez une fois :

```bash
npm run lint:diagnostic
```

Il écrit `lint-diagnostic.txt` : les règles en cause, les fichiers, les 40 premiers cas, et la
configuration réellement utilisée. Envoyez-moi ce fichier : il ne contient aucun code source.
