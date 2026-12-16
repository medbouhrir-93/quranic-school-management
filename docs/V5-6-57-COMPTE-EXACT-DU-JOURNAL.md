# V5-6.57 — Le compte exact du journal d'audit

**Lot** `V5-6.57` · **Installeur** `install_v5_6_57.py` · **Migration** aucune.

---

## 1. Le défaut

L'écran du journal d'audit affichait **« 100+ entrées »**. Ce n'était pas un total :
c'était la taille de la page chargée (cent lignes), suivie d'un `+`. Un
administrateur qui se demandait « combien d'annulations ce trimestre ? » lisait donc
la taille d'une page de pagination.

La gauche de l'écran publiait le même chiffre approximatif dans « {count} entrées
d'audit », et le panneau se contentait de compter les lignes déjà descendues.

## 2. Le correctif

La route `GET /api/audit` renvoie désormais un champ **`total`** : un `count(*)`
calculé avec **exactement les mêmes conditions** que la page (école, types d'entité,
action exacte ou suffixe, acteur, bornes de dates). Une seule requête de plus par
appel, pas une par ligne.

- Le panneau affiche ce total tel quel, sans `+` : « 1 842 entrées ».
- La liste de gauche de إدارة المدرسة publie le même chiffre.
- « Charger plus » continue de fonctionner : la page suivante ne change pas le
  total (vérifié par un test), seul l'affichage de la page bouge.
- Un filtre qui ne trouve rien renvoie `total: 0` et zéro ligne — pas « inconnu ».
- **L'export CSV ne paie pas ce coût** : il n'a pas besoin du total et ne le
  demande pas.

## 3. Pourquoi pas `count(*)` partout depuis le début

Le commentaire d'origine expliquait qu'une ligne supplémentaire suffisait à savoir
s'il fallait un bouton « charger plus », sans compter une grande table. C'était vrai
pour ce bouton, faux pour le chiffre affiché : on montrait l'effet de bord d'une
optimisation comme s'il s'agissait d'un total. Les deux informations coexistent
maintenant : `hasMore` reste bon marché, `total` est exact.

## 4. Recette

| Contrôle | Résultat |
| --- | --- |
| `tsc` / `eslint --max-warnings=0` | 0 / 0 |
| `npx vitest run` | **870 réussis / 1 ignoré (871)**, 65 fichiers |
| `audit-coverage.test.ts` (intégration, base réelle) | `total` = `count(*)` en SQL, stable au feuilletage, `0` sur un filtre vide |
| `next build` | compilé, 10/10 pages |

Le test d'intégration compare le total de la route à un `count(*)` écrit en SQL dans
le test : si un jour la route et la base divergent (filtre oublié, condition
ajoutée d'un seul côté), le test tombe.
