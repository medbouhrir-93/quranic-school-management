# V5-6.62 — الإدارة المدرسية لأهل القرآن : six registres repliés, fusionnés dans إدارة الحلقات

**Lot** `V5-6.62` · **Installeur** `install_v5_6_62.py` · **Migration** aucune.

---

## 1. Ce qui manquait, exactement

L'écran **الإدارة المدرسية** d'Ahl Al-Quran empilait **cinq** panneaux complets :
présence des enseignants, feuille d'heures, remplacements, journal d'audit,
justificatifs en attente. Pour atteindre le dernier, il fallait faire défiler tout ce
qui précède — et les chiffres de chaque panneau n'étaient visibles qu'une fois
arrivé dessus.

Sixième manque, plus grave : **le registre des frais de scolarité n'existait pas** au
niveau de l'école. Les montants n'apparaissaient qu'au cas par cas, dans la fiche
d'un adulte. Un directeur ne pouvait pas répondre à « combien nous doit-on ? » sans
ouvrir les fiches une par une.

## 2. Ce que l'écran fait maintenant

Une seule liste verticale de **six titres**, chacun avec :

- **un titre** (celui demandé, mot pour mot) ;
- **une ligne de contexte** — ce qu'on va trouver derrière ;
- **un compteur** à droite ;
- **deux lignes de chiffres** au maximum, jamais trois, et **aucune date de dernière
  mise à jour**.

| Section | Deux lignes de chiffres |
| --- | --- |
| **سجل الرسوم الدراسية** | nombre d'écritures · montant restant dû |
| **حضور المعلمين** | pointages · en attente de validation |
| **الجدول الأسبوعي** | enseignants suivis · corrections |
| **الإنابة المؤقتة للمعلمين** | remplacements actifs · au registre |
| **سجل التدقيق** | entrées d'audit · filtres actifs |
| **تبريرات بانتظار المعالجة** | à traiter · date de la plus ancienne |

Un seul panneau est ouvert à la fois, dans une zone de **≈ 690 px qui défile court**.

## 3. Les chiffres ne sont pas inventés

Chaque panneau **publie son périmètre** (`onSummary`) dès qu'il a chargé :
`TeacherAttendancePanel`, `TeacherHoursBoard`, `ReplacementsPanel`, `AuditPanel`,
`AqJustificationQueue` et le nouveau `AqTuitionRegister`. Tant qu'un panneau n'a rien
publié, la liste affiche le **périmètre de repli de l'école** (halaqas, élèves,
enseignants) — des chiffres vrais, jamais des zéros présentés comme des mesures.
C'est le mécanisme `mergeMetrics` du lot 6.52, appliqué ici pour la première fois
hors d'Otrojah.

## 4. Le registre des frais de scolarité (nouveau)

`components/ahl-alquran/aq-tuition-register.tsx` lit **la même source** que la fiche
individuelle (`/api/admin/finance?school=ahl-alquran`) : une seule vérité, deux
portes. Il apporte ce que les autres registres ont déjà : recherche (reçu, échéance,
statut, montant), **20 lignes par page**, compteur du résultat filtré, et un message
« aucun résultat pour cette recherche » distinct de « aucun frais enregistré ».

## 5. La fusion : إدارة الحلقات devient la section principale

L'entrée **الإدارة المدرسية** a disparu de la navigation. Ses cinq panneaux vivent
désormais **dans إدارة الحلقات**, sous la liste des halaqas, sous le titre
« الإدارة المدرسية ».

- **Les droits ne changent pas** : le bloc est monté pour la direction **et** les
  enseignants (`isAdmin || user.role === "teacher"`), et chaque panneau reçoit son
  drapeau `admin` — un test vérifie que les quatre panneaux d'administration le
  reçoivent bien. Les élèves ne voient rien de plus qu'avant.
- **Un seul endroit à connaître** : le directeur ouvre إدارة الحلقات et trouve, dans
  l'ordre, ses halaqas puis les six registres.

## 6. Recette

| Contrôle | Résultat |
| --- | --- |
| `tsc` / `eslint --max-warnings=0` | 0 / 0 |
| `npx vitest run` | **925 réussis / 1 ignoré (926)**, 71 fichiers |
| `aq-school-management.test.ts` (neuf) | 10 tests : fusion, six titres arabes exacts, six compteurs, deux chiffres max, pas de « آخر تحديث », un panneau à la fois, 690 px, droits conservés, source réelle du registre |
| `next build` | compilé, 10/10 pages |
