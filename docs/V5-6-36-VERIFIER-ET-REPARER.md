# V5-6.36 — Installation incohérente : vérifier, puis réparer

**Lot :** V5-6.36 · **Version installée :** `V5-BATCH-6.36` · **Précédent :** V5-6.35
**Base de données :** aucune migration nouvelle (0015 est désormais réappliquée par `--repair`).

> Votre sortie disait deux choses en même temps :
> `Can't resolve '@/lib/finance-entry'` — un fichier neuf du lot 6.34 n'était pas là ;
> `Failed query: select … "status", "settled_at" from "expenses"` — la base n'avait pas la
> migration 0015, alors que le code la supposait déjà appliquée.
>
> Autrement dit : le code a été mis à jour, les deux fichiers neufs et la migration ne l'ont pas
> été. Ce lot fait deux choses : il empêche l'application de casser dans cet état, et il donne à
> l'installateur un mode qui **mesure** puis un mode qui **répare**.

---

## 1. Pourquoi le tableau de bord tombait

`getSchoolData()` lisait `db.select().from(expenses)`, c'est-à-dire **toutes** les colonnes
déclarées dans `schema.ts` — y compris celles de 0015. Une base sans la migration faisait donc
échouer une requête dont le tableau de bord n'avait aucun besoin : il ne s'intéresse qu'au
montant, au fournisseur et à la date.

Désormais, les colonnes sont **nommées une par une**. Un écran ne dépend plus de colonnes qui ne
le concernent pas, et l'ordre d'application des migrations ne peut plus casser un dashboard.

## 2. Quand la migration manque, l'écran parle

L'écran Finance interroge `information_schema` (aucune écriture, un seul appel par processus,
mis en cache). Trois conséquences :

| Situation | Comportement |
|---|---|
| Colonnes présentes | tout fonctionne comme avant |
| Colonnes absentes | `GET` répond **200** avec les montants, `migrationPending: true` et un message qui nomme la migration |
| Colonnes absentes | `POST` / `PATCH` répondent **503** avec le code `MIGRATION_0015_MANQUANTE` — plutôt que d'écrire dans une colonne inexistante |

L'écran affiche alors un bandeau explicite :

> **Migration 0015 non appliquée** — Cette base ne connaît pas encore le statut des dépenses et
> des autres recettes. Les montants restent visibles et les corrections sont bloquées, le temps
> d'appliquer la migration. Sur le poste du serveur : `install_v5_6_36.py --verify` puis `--repair`.

Les boutons des dépenses et recettes affichent la même mention au lieu de proposer un geste qui
serait refusé.

## 3. Deux nouveaux modes pour l'installateur

```
python install_v5_6_36.py --project "C:\…\Quranic-School-Management" --verify
python install_v5_6_36.py --project "C:\…\Quranic-School-Management" --repair --yes
```

**`--verify`** — ne modifie rien. Il classe chaque fichier du lot :

| État | Sens |
|---|---|
| à jour | présent et identique à ce lot |
| **ABSENT (fichier neuf du lot)** | devrait exister, n'existe pas — c'est votre `finance-entry.ts` |
| **ABSENT (fichier attendu)** | fichier du projet, disparu |
| d'une version précédente | ancienne version, sera remplacée |
| modifié localement | vous l'avez modifié ; il sera sauvegardé puis remplacé |

… puis interroge chaque migration connue (via `information_schema`, en lecture seule) et termine
par un verdict, avec la commande exacte à lancer. Code de sortie `0` si tout est cohérent,
`3` sinon.

**`--repair`** — même installation que d'habitude, mais sans s'arrêter sur les fichiers absents :
il écrit ce qui manque, remplace ce qui est d'une version précédente (après sauvegarde), et
applique les migrations non passées — dont 0015.

## 4. Le défaut de mes outils, corrigé

Le script qui fabrique l'installateur écrivait `"version": "V5-BATCH-6.32"` **en dur** dans le
payload. Depuis trois lots, l'identifiant interne de chaque installeur mentait — sans effet sur
les fichiers, mais c'est exactement le genre de détail qui fait perdre une heure quand on cherche
pourquoi deux installations se ressemblent. La version est maintenant lue dans le gabarit, seule
source de vérité.

## 5. Tests

| Suite | Avant | Après |
|---|---|---|
| Total | 622 passés / 1 ignoré | **625 passés / 1 ignoré** |

`tests/integration/finance-migration-guard.test.ts` reconstitue votre incident : colonnes
retirées, cache vidé, puis

1. `GET` → **200**, montants visibles, `migrationPending: true`, message contenant `0015` ;
2. `POST` → **503** avec `MIGRATION_0015_MANQUANTE` ;
3. `PATCH` (confirmation) → **503** ;
4. colonnes remises → `migrationPending: false`, les lignes reprennent `status = 'paid'`.

(Un fichier de diagnostic `tests/unit/zz-align.test.ts`, resté d'une investigation ancienne sans
aucune assertion, a été retiré : il n'apportait rien et gonflait le compte.)

`eslint --max-warnings=0` : **0**. `tsc --noEmit` : **0**. `next build` : succès.

## 6. Marche à suivre chez vous

```
1) python install_v5_6_36.py --project "C:\…\Quranic-School-Management" --verify
   → dit exactement ce qui manque (fichiers + migration)

2) python install_v5_6_36.py --project "C:\…\Quranic-School-Management" --repair --yes
   → répare, avec sauvegarde des fichiers et de la base avant écriture

3) redémarrer npm run dev (les fichiers neufs ne sont pas vus par un serveur déjà lancé)
```

Si `--verify` annonce tout à jour et que l'erreur persiste, videz le cache Next :
`rmdir /s /q .next` puis `npm.cmd run dev`.
