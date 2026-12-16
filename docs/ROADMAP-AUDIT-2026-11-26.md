# Feuille de route confrontée au code — 26 novembre 2026

> **Révision du 30 novembre 2026 (lot V5-6.38).** Les verdicts ci-dessous ont été
> re-vérifiés un par un dans le dépôt. **Les treize lignes qui restaient
> « partiel » ou « absent » sont désormais closes**, chacune par un lot livré et
> testé ; le tableau est annoté pour que la feuille de route cesse d'annoncer
> comme manquant ce qui existe. La liste « ce que je propose de faire, dans cet
> ordre » est donc entièrement exécutée, et la dernière asymétrie entre les deux
> écoles (justification d'absence à Ahl Al-Quran) a été traitée par le lot
> V5-6.38. État détaillé : `docs/V5-6-38-JUSTIFICATION-ABSENCE-AHL.md`.

Cette feuille de route dit elle-même qu'elle **n'est pas un audit**. En voici un.
Chaque ligne ci-dessous a été vérifiée dans le dépôt : le fichier cité est la
preuve. Trois verdicts seulement : **fait**, **partiel**, **absent**. Aucun chiffre
d'avancement n'est inventé.

---

## V5 — Gestion scolaire et sécurité (priorité P0)

| Point demandé | Verdict | Preuve / ce qui manque |
| --- | --- | --- |
| V5.1 Règles d'autorisation centralisées | **fait** | `src/lib/school-access.ts` (`canTeachGroup`, `getEffectiveGroupIds`, remplacements actifs inclus) |
| V5.1 Enseignants limités à leurs classes / halaqas / élèves | **fait** | `tests/integration/access.test.ts` (18), `tests/unit/school-access.test.ts` (20) |
| V5.1 API, recherches et accès direct par identifiant sécurisés | **fait** | refus vérifiés par identifiant dans `access.test.ts`, `attendance-export.test.ts` |
| V5.1 Permissions parents / assistants | **fait** | rôle vérifié dans chaque route ; `src/lib/auth.ts` |
| V5.1 Isolation entre les deux écoles | **fait** | colonne `school` + contrôles par école ; `notifications`, `teacher_attendance`, `replacements` |
| V5.2 Rubrique Remplacements (titulaire, remplaçant, groupe, dates) | **fait** | `src/app/api/replacements/route.ts`, `src/components/school-admin/replacements-panel.tsx` |
| V5.2 Prolongation, annulation | **fait** | `action: "extend"`, `"revoke"` ; `tests/integration/replacements-conflicts.test.ts` |
| V5.2 Permissions temporaires activées/retirées | **fait** | `getEffectiveGroupIds` fusionne permanent + remplacement actif |
| V5.2 Historique et identité de l'enseignant intervenant | **fait** | `school_audit_log` + enrichissement des lignes (`tests`, 15 cas) |
| V5.3 Déclaration directe des heures | **fait** | `src/app/api/teacher-attendance/route.ts` |
| V5.3 Plusieurs séances le même jour | **fait** | modèle par créneau ; `tests/unit/teacher-hours.test.ts` |
| V5.3 Doublons accidentels empêchés | **fait** | `teacher_attendance_idempotency_unique` (partiel, testé) |
| V5.3 Direction : déclarer et corriger | **fait** | statuts `pending/approved/rejected` + demandes de correction |
| V5.3 Exports CSV mensuels | **fait** | bouton « Exporter CSV » du relevé mensuel (`teacher-hours-board.tsx`) |
| V5.3 Historique des modifications | **fait** | `school_audit_log` (`tests/integration/audit-coverage.test.ts`) |
| V5.4 Statuts présent / retard / absent / justifié | **fait** | `src/app/api/attendance/route.ts` (`present`, `late`, `absent`, `excused`) |
| V5.4 Justification des absences | **fait** (V5-6.16 ; seconde école V5-6.38) | `attendance_justifications` : motif, pièce jointe (PDF/JPEG/PNG/WEBP, 2 Mio), décision de l'école à deux temps, notification de la famille. Ahl Al-Quran : `aq_attendance_justifications` (migration 0017). Tests : `attendance-justification.test.ts`, `aq-attendance-justifications.test.ts` |
| V5.4 **Export des présences** | **fait ce lot** | `src/app/api/attendance/export/route.ts` (CSV du mois, par classe, journalisé) |
| V5.4 **Statistiques par classe / halaqa** | **fait** (V5-6.26) | écran dédié `src/components/attendance/attendance-stats-panel.tsx` + totaux dans l'export CSV |
| V5.4 **Historique individuel** | **fait** (V5-6.16) | `src/components/attendance/student-attendance-panel.tsx` dans la fiche élève : historique, taux, justifications, dépôt de pièce |
| V5.4 Notification des parents en cas d'absence | **fait (V5-6.13)** | `src/lib/attendance-notice.ts` : absent et justifiée notifiés, retard non, un seul message par élève et par date |
| V5.5 Import / export CSV des utilisateurs | **fait** | `src/app/api/csv/route.ts` (élèves, enseignants, parents, assistants ; aperçu avant écriture) |
| V5.5 Inscriptions et réinscriptions | **fait** (V5-6.17) | `academic_years` + `student_enrollments` (statut `pending`/`confirmed`) ; `tests/integration/academic-year-registrations.test.ts` |
| V5.5 **Transfert d'élève entre groupes** | **fait (V5-6.13)** | `POST /api/students/transfer` : direction seule, motif obligatoire, capacité respectée, audit |
| V5.5 Archivage des anciens élèves | **fait (V5-6.13)** | `POST /api/students/archive` : motif obligatoire, rien n'est supprimé, audit conservé |
| V5.5 **Années scolaires** | **fait** (V5-6.17, migration 0010) | `academic_years` + `student_enrollments` ; l'année s'ajoute sans déplacer l'élève ni son historique |
| V5.5 Historique administratif | **fait** (module V5 de gestion scolaire) | `src/components/school-admin/audit-panel.tsx` : filtre par type d'objet et par objet (donc par élève), par action, par auteur et par date ; export CSV. `GET /api/audit` |

**Critère de validation V5** (« aucun utilisateur ne peut lire ou modifier hors de
ses droits, même en appelant l'API ») : **tenu et testé** pour les modules écrits —
remplacements, présences, heures, questionnaires, exports. Il reste à l'étendre aux
points marqués **absent** dès qu'ils existeront.

---

## V6 — Pédagogie et évaluations

| Point demandé | Verdict | Preuve / ce qui manque |
| --- | --- | --- |
| V6.1 Banque de questions adultes | **fait** | 140 items (`docs/lot4/banque-140-items.csv`), `src/lib/tajweed-quiz-store.ts` |
| V6.1 Validation pédagogique à deux temps | **fait** | `draft → proposed → approved`, direction seule à publier |
| V6.1 Attribution élève / plusieurs élèves / halaqa | **fait** | `src/components/ahl-alquran/tajweed-teacher-console.tsx` : `studentIds` (sélection multiple) en plus de l'élève nommé, de la halaqa et de l'école |
| V6.1 QCM | **fait** | tous les formats sont à choix |
| V6.1 Questions audio (écouter et nommer) | **fait** | format `listen_name` (10 items) |
| V6.1 Identifier les règles dans un verset | **fait** | `identify_variant` (100 items), `find_error` (10) |
| V6.1 Correction / expliquer une erreur | **fait** | `find_error`, `justify` (5, jamais notés automatiquement) |
| V6.1 **Vrai ou faux** | **fait** (migration 0011) | format `true_false` dans `src/lib/tajweed-quiz.ts`, joué par `tajweed-quiz-player.tsx` |
| V6.1 **Association** (règle ↔ exemple) | **fait** (migration 0011) | format `matching` (`matchingItems`, `item.pairs`) avec appariement à l'écran |
| V6.1 **Examens à durée configurable** | **fait** (migration 0011) | `time_limit_seconds` sur le questionnaire + `src/lib/tajweed-exam.ts` (dépassement constaté, jamais une perte de réponse) |
| V6.2 Programme de Tajwid en 4 niveaux | **fait** (V5-6.33) | `src/lib/tajweed-curriculum.ts` : niveaux 1 à 4, règles ordonnées, acquis prouvés par des items ; `curriculum-progress.ts` |
| V6.3 Plans de Hifz / Muraja'a | **fait** (V5-6.20, migrations 0012/0013) | `hifz_week_plans` : semaine vendredi→jeudi, objectifs par jour, cadence réglable par élève |
| V6.4 Évaluations et rapports mensuels | **fait** (V5-6.29) | `src/components/reports/monthly-report-panel.tsx` + `GET /api/reports/monthly` ; `tests/integration/monthly-report.test.ts` |

---

## V7 à V14

Non audités ligne à ligne dans ce document : ils dépendent de décisions encore
ouvertes (moteur de récitation, hébergement, IA). Ce qui existe déjà et ne doit pas
être reconstruit : Studio (texte, récitateur, enregistrement, comparaison),
Nourania (leçons + reconnaissance), jeux du Coran, finance, notifications de
paiement, journal d'audit.

---

## Ce que je proposais de faire, dans cet ordre (exécuté)

> Les cinq chantiers ci-dessous ont été livrés dans l'ordre annoncé (lots 6.13 à
> 6.33), puis complétés par la mise à niveau de la seconde école (V5-6.38).

1. **V5.4 — notifications d'absence aux parents** (le manque le plus visible pour
   les familles, et le déclencheur existe déjà : `notifications`).
2. **V5.5 — transfert d'élève entre groupes + archivage avec motif** (deux routes,
   deux actions d'écran ; aujourd'hui impossible sans toucher la base).
3. **V5.5 — années scolaires** (le seul point V5 qui demande une migration : à
   faire d'un bloc, avec archivage, pour ne pas le payer deux fois).
4. **V6.1 — vrai/faux, association, examen chronométré** (extension du moteur
   existant, sans toucher à l'expérience des enfants).
5. **V6.3 — plan hebdomadaire de Hifz/Muraja'a** (le différenciateur pédagogique).

Chaque lot suit la même forme : fichiers réels, migration si nécessaire, tests,
installateur, sauvegarde et procédure de restauration.
