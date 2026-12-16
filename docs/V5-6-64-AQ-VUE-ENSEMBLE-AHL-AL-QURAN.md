# V5-6.64 — Ahl Al-Quran : la même réduction, la même première diapositive

Le lot jumeau d'Otrojah (6.63), appliqué à l'école des adultes. Le défaut était
identique : plusieurs diapositives pour une seule question, et aucun écran qui
répondît d'un coup à « où en est l'école ? ».

## 1. Le menu, avant / après

| Rôle | Avant | Après |
| --- | --- | --- |
| Direction | الحلقات · الاستوديو · المعلمون · التلاميذ · المالية · **مركز إدارة المدرسة** · Tajwid | **نظرة عامة** · الحلقات · الاستوديو · **الأشخاص** *(تلاميذ / معلمون)* · المالية · Tajwid |
| Enseignant | حلقاتي · الاستوديو · Tajweed | **نظرة عامة** · حلقاتي · الاستوديو · Tajweed |
| Élève | حلقاتي · الاستوديو · **مهامي** · **تقدّمي** · **حضوري** · Tajweed | **نظرة عامة** · حلقاتي · الاستوديو · **تعلّمي** *(3 onglets)* · Tajweed |

Ce qui a changé, et rien d'autre :

1. **مركز إدارة المدرسة n'est plus une diapositive.** Le centre de contrôle garde
   sa page (`/admin/overview?school=ahl-alquran`) et sa porte : elle est dans la vue
   d'ensemble. Deux écrans à côté pour la même question, c'était un doublon.
2. **الأشخاص** réunit التلاميذ et المعلمون — deux listes voisines qui décrivaient la
   même école, en deux onglets.
3. **تعلّمي** réunit مهامي / تقدّمي / حضوري — trois diapositives qui décrivaient le
   même élève, en trois onglets.

## 2. La première diapositive

`src/lib/aq-overview.ts` (pur, testé) calcule ; `aq-overview.tsx` affiche.

**Direction** : halaqas actives et archivées · élèves (dont sans halaqa) ·
enseignants · présence du jour · **argent** (encaissé, restant dû — lu sur la
**même route** que le registre des frais, `/api/admin/finance?school=ahl-alquran`)
· porte vers le centre de contrôle · dernières séances enregistrées.

**Enseignant** : ses halaqas, ses élèves, la présence enregistrée dans ses halaqas
aujourd'hui, ses tâches en cours, les séances de son périmètre — et rien d'autre :
un enseignant ne voit pas l'halaqa de son collègue (vérifié par test).

**Élève** : ses tâches à venir (la plus proche d'abord, sans échéance en dernier),
son taux de présence, ses séances, ses évaluations.

**Aucun chiffre inventé** : une mesure absente vaut `null` et s'affiche « — ».
La finance affiche « — » tant que la réponse de la route n'est pas arrivée.

## 3. Ce qui n'a pas bougé

- Les **droits** : direction, enseignant, élève — mêmes règles, mêmes périmètres.
- L'**administration de l'école** (الإدارة المدرسية, six registres repliés en 6.62)
  vit toujours sous الحلقات.
- L'identité visuelle : vert `#11352a`, doré `#e7d3a0`, mêmes cartes, mêmes
  arrondis.
- Les trois langues : chaque texte neuf existe en **arabe, français et anglais**
  dans `src/lib/ahl-alquran/i18n.ts` (clés `ov.*`, `nav.overview`, `nav.people`,
  `nav.learning`).

## 4. Vérifications

| Contrôle | Résultat |
| --- | --- |
| `tsc --noEmit` | 0 erreur |
| `eslint . --max-warnings=0` | 0 |
| `vitest run` | **975 réussis / 1 ignoré (976)** |
| `next build` | compilé, 10 pages générées |
| Tests neufs | `aq-overview.test.ts` (18) |
