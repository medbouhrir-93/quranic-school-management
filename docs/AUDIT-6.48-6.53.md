# Audit des lots 6.48 → 6.53 — ce qui tient, ce qui ne tient pas

**Demandé** : « auditer les lots 6.48 → 6.53 » (feuille de route, point 5a).
**Méthode** : pour chaque lot, la promesse est relue dans son document, puis
confrontée au code **tel qu'il est aujourd'hui** (fichiers, tests, migrations).
Aucune promesse n'est validée sur parole. Date : 24 novembre 2026.

---

## 1. Verdict d'ensemble

| Lot | Promesse | État vérifié aujourd'hui | Verdict |
| --- | --- | --- | --- |
| 6.48 | Les sections d'abord, le détail au clic | `src/lib/section-nav.ts` (`MAX_TAB_SECTIONS = 6`), `tests/unit/section-nav.test.ts` (31 cas) | **tient** |
| 6.49 | Une ligne de contexte, seulement où la liste est courte | `sectionHint` + `MAX_HINT_LENGTH`, même test | **tient** |
| 6.50 | Titre, une ligne, deux lignes de chiffres | `sectionMetrics` + `MAX_SECTION_METRICS = 2` | **tient** |
| 6.51 | Le garde-fou d'annulation réaffirmé (0022) | 0022 ne regarde **qu'un nom** de contrainte | **ne tient pas** → 6.70 |
| 6.52 | Les trois sections « panneau » publient leurs vrais chiffres | `onSummary` présent dans les trois panneaux, `mergeMetrics` testé | **tient** |
| 6.53 | Chercher et feuilleter les registres qui grandissent | `src/lib/table-page.ts` utilisé par 5 registres ; la troncature silencieuse hors périmètre | **tient, avec une réserve** → 6.71 |

Trois lots solides, un lot inopérant sur une base cliente, un lot juste mais
incomplet. Le détail suit, avec la preuve pour chacun.

---

## 2. 6.48 — Navigation par sections

**Promesse** : au-delà de six entrées, on n'empile plus des onglets ; on liste
des titres, et le détail s'ouvre au clic.

**Vérifié** :
- `src/lib/section-nav.ts` : `MAX_TAB_SECTIONS = 6`, nettoyage des identifiants
  vides, dédoublonnage, `normalizeSections()` ;
- `tests/unit/section-nav.test.ts` : 31 cas, dont la limite exacte (6 → onglets,
  7 → liste) et les doublons ;
- `src/components/school-admin/school-admin.tsx` : les onze sections passent par
  ce modèle.

**Conclusion** : tient. Rien à reprendre.

## 3. 6.49 et 6.50 — La ligne de contexte et les deux lignes de chiffres

**Promesse** : une phrase courte sous chaque titre, et jamais plus de deux
chiffres — les vrais.

**Vérifié** :
- `sectionHint` tronque proprement (`.trimEnd()` avant l'espace fine, jamais un
  mot coupé net) ;
- `sectionMetrics` publie au plus deux lignes (`MAX_SECTION_METRICS = 2`) et
  refuse les valeurs vides plutôt que d'afficher un blanc ;
- `mergeMetrics` (6.52) place les chiffres publiés devant le repli.

**Conclusion** : tient. Une remarque de forme : la coupe de la ligne de contexte
est la seule troncature du dépôt qui soit **visible** (elle finit par « … » et
la phrase est un résumé, non une liste). Elle reste hors du périmètre du
garde-fou de troncature du 6.71, à juste titre.

## 4. 6.51 — Le garde-fou d'annulation : le seul lot qui ne tient pas

**Promesse** : après 0022, la base refuse elle-même une annulation sans motif,
sur les six tables qui écrivent de l'argent.

**Ce qui s'est passé** : le test `finance-cancellation.test.ts > la base refuse
elle-même une annulation sans motif (garde-fou 0018)` échoue encore chez toi —
l'`UPDATE` passe (`rowCount: 1`). Trois migrations (0018, 0021, 0022) ont
pourtant été écrites pour ça. Un lecteur pressé conclurait « la migration n'a pas
tourné ». C'est plus précis que ça.

**La cause** : les trois migrations raisonnent sur **un nom** :
`<table>_cancellation_check`.

- 0018 : « s'il n'existe pas de contrainte de ce nom, la créer » ;
- 0021 : « si sa définition n'est pas la bonne, la remplacer » ;
- 0022 : « la déposer et la recréer sans condition ».

Aucune ne se demande **ce qui d'autre, sur cette table, parle d'annulation**. Une
contrainte héritée d'une version antérieure, d'un script d'exploitation ou d'une
restauration partielle, portant un autre nom (`expenses_cancel_rule`,
`aq_tp_cancel_check`…) reste donc en place — et PostgreSQL applique **toutes** les
contraintes d'une table : la plus faible suffit à laisser passer l'écriture.
La définition canonique peut même être parfaitement posée à côté, ce qui rend le
diagnostic « la contrainte existe » techniquement vrai et pratiquement faux.

**La réparation (livrée au 6.70)** : migration
`0024_v5_cancellation_guard_any_name.sql`.

1. elle cherche, sur chacune des six tables, **toute** contrainte `CHECK` dont la
   définition mentionne `cancel_reason`, `cancelled_by` ou
   `status_before_cancel` — quel que soit son nom ;
2. elle les retire (ce sont précisément la faille) ;
3. elle repose la règle canonique sous le nom attendu, `NOT VALID` puis
   `VALIDATE` : aucune ligne, aucun montant n'est modifié ;
4. si l'historique contredit la règle, la contrainte reste **ACTIVE** et le
   journal le dit — on ne réécrit pas le passé pour faire passer une migration ;
5. elle **échoue** si, après réécriture, la définition n'est pas exactement la
   bonne : transaction annulée, rien n'est perdu, et le message dit quoi
   transmettre.

Elle est **toujours rejouée** (sonde = `'0'`, comme 0022) : une sonde ne peut pas
prouver l'absence d'une forme qu'elle n'imagine pas, et c'est exactement l'erreur
qui a coûté trois livraisons rouges.

**Vérifié sur une vraie base, trois scénarios** :

| Situation posée | Résultat |
| --- | --- |
| Contrainte concurrente `expenses_cancel_rule` (règle de façade) | retirée, règle canonique reposée, annulation sèche **refusée** |
| Contrainte canonique absente | recréée, annulation sèche **refusée** |
| Historique non conforme (ligne annulée sans motif avant la règle) | contrainte posée **ACTIVE**, non validée sur l'historique, nouvelle annulation sèche **refusée** |

Le harnais de tests rejoue désormais 0024 à chaque exécution : une base de
recette ne peut plus « guérir » par accident d'un état où le garde-fou manque.

## 5. 6.52 — Les chiffres réels des trois sections

**Promesse** : الإنابة المؤقتة, السنة الدراسية وإعادة التسجيل et سجل التدقيق
publient leurs propres chiffres, sans appel réseau supplémentaire.

**Vérifié** :
- `replacements-panel.tsx:108` publie `{ active, total }` ;
- `academic-year-panel.tsx:121` publie `{ years, pending }` ;
- `audit-panel.tsx:75` publie `{ entries, filters }`, avec le **total exact**
  renvoyé par la route (6.57) et non le nombre de lignes chargées ;
- `mergeMetrics` garde le repli de périmètre tant que rien n'est publié : aucune
  valeur inventée.

**Conclusion** : tient. Seule remarque : le journal d'audit pagine par 100
(`PAGE_SIZE`), ce qui est cohérent avec 6.53 ; ce n'est pas une troncature, le
total est affiché à côté.

## 6. 6.53 — Chercher et feuilleter : juste, mais incomplet

**Promesse** : « ça sera difficile si le nombre d'élèves augmente, ou si
سجل الرسوم الدراسية grossit » → chercher et feuilleter dans les registres.

**Vérifié** : `src/lib/table-page.ts` (recherche insensible à la casse et aux
accents, pagination, bornage de page) est bien branché sur cinq registres :

| Registre | Fichier |
| --- | --- |
| Élèves | `src/components/views/students.tsx` |
| Finances de l'école | `src/components/finance/school-finance-management.tsx` |
| Fiche financière d'une personne | `src/components/finance/person-finance.tsx` |
| Assiduité d'un élève | `src/components/attendance/student-attendance-panel.tsx` |
| Frais d'Ahl Al-Quran | `src/components/ahl-alquran/aq-tuition-register.tsx` |

**La réserve** : 6.53 traitait le cas où la liste est **le sujet de l'écran**.
Elle laissait intact l'autre cas, plus sournois : la liste qui n'est qu'un aperçu
dans une carte, coupée par un `.slice(0, N)` sans un mot. C'est le point 5b de la
feuille de route, traité au 6.71 (voir `V5-6-71-TRONCATURE.md`).

## 7. Ce que l'audit change dans la suite

1. **Aucune régression à réparer** sur 6.48, 6.49, 6.50, 6.52 : ils sont tenus par
   des tests, pas par la mémoire de celui qui les a écrits.
2. **6.51 est refermé autrement** : 0022 est conservée (elle reste utile), 0024 la
   complète et la dépasse. On ne « refait » pas 6.51, on le rend vrai.
3. **La leçon de méthode** : une migration qui vérifie « la contrainte de ce nom
   est-elle bonne ? » ne répond pas à la question « la base refuse-t-elle ? ».
   Toute migration de garde-fou à venir sera écrite du point de vue de l'effet
   constaté, pas du nom de l'objet.
