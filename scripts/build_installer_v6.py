#!/usr/bin/env python3
"""Génère install_v5_6_3.py : installateur autonome du lot V5-6 (évaluation de la récitation).

Le lot est ADDITIF : on n'embarque que les fichiers créés par V5-6, plus les deux
fichiers existants réellement modifiés (schema.ts pour les deux tables, et
recitation-studio.tsx pour le panneau). Leurs empreintes d'origine sont lues dans
l'instantané V5-3.2, ce qui permet à l'installateur d'annoncer « ce fichier diffère
de l'instantané fourni » et de sauvegarder la version locale avant remplacement.

Usage (dans le bac à sable de développement) :
    python scripts/build_installer_v6.py
"""
from __future__ import annotations

import base64
import hashlib
import json
import re
import pathlib
import sys
from pathlib import Path
import zlib

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / "install_v5_6_40.py"  # remplacé par le lot choisi (--lot)
TEMPLATE = ROOT / "scripts" / "installer_template_v6.py"
SNAPSHOT = pathlib.Path("/home/user/uploads/ARENA-QURANIC-SOURCE.json")

FILES = [
    # --- base de données (ajout pur) ---------------------------------------
    "drizzle/0005_v5_studio_assessment.sql",
    "drizzle/0005_v5_studio_assessment.down.sql",
    # V5-6.1 : correction de l'incident de recette (unicité héritée)
    "drizzle/0006_v5_replacement_legacy_unique.sql",
    "drizzle/0006_v5_replacement_legacy_unique.down.sql",
    # V5-6.2 / lot 4.1 : questionnaires de Tajwid (tables additives)
    "drizzle/0007_v5_tajweed_quizzes.sql",
    "drizzle/0007_v5_tajweed_quizzes.down.sql",
    # V5-6.3 : réconciliation par intention de la règle « remplacement actif »
    "drizzle/0008_v5_replacement_active_rule.sql",
    "drizzle/0008_v5_replacement_active_rule.down.sql",
    "src/app/api/replacements/route.ts",
    "src/db/schema.ts",
    # --- moteur d'évaluation (module isolé) --------------------------------
    "src/lib/recitation-assessment/types.ts",
    "src/lib/recitation-assessment/flags.ts",
    "src/lib/recitation-assessment/phonetics.ts",
    "src/lib/recitation-assessment/rules.ts",
    "src/lib/recitation-assessment/align.ts",
    "src/lib/recitation-assessment/pedagogy.ts",
    "src/lib/recitation-assessment/engine.ts",
    "src/lib/recitation-assessment/index.ts",
    # --- exposition HTTP + interface ---------------------------------------
    "src/app/api/studio/assessment/route.ts",
    "src/components/studio/assessment-panel.tsx",
    "src/components/studio/recitation-studio.tsx",
    # --- tests --------------------------------------------------------------
    # V5-6.7 : le harnais de test lui-même. Il n'avait jamais été livré, donc la
    # base de test était reconstruite par une version ancienne, incapable de
    # rejouer 0008 — d'où un échec de l'étape 8 alors que la vraie base était saine.
    "tests/integration/global-setup.ts",
    "tests/setup-db.ts",
    "vitest.config.ts",
    "tests/unit/recitation-assessment.test.ts",
    "tests/integration/studio-assessment.test.ts",
    "tests/integration/legacy-replacement-index.test.ts",
    "tests/integration/down-migration.test.ts",
    "tests/integration/replacements-conflicts.test.ts",
    "tests/benchmark/assessment-benchmark.test.ts",
    "tests/fixtures/recitation-gold.example.jsonl",
    # --- lot 4.1 : questionnaires de Tajwid ---------------------------------
    "src/lib/tajweed-quiz.ts",
    "src/lib/tajweed-text.ts",
    "src/lib/tajweed-quiz-store.ts",
    "src/app/api/ahl-alquran/quizzes/route.ts",
    "tests/unit/tajweed-quiz-bank.test.ts",
    "tests/integration/tajweed-quizzes.test.ts",
    "tests/integration/schema.test.ts",
    # --- lot 4.2 : écrans et branchement dans la plateforme Ahl Al-Quran -----
    "src/app/ahl-alquran/tajweed/page.tsx",
    "src/app/ahl-alquran/tajweed/[id]/page.tsx",
    "src/components/ahl-alquran/tajweed-teacher-console.tsx",
    "src/components/ahl-alquran/tajweed-quiz-player.tsx",
    # --- plateforme Otrojah (enfants) : banque générée + file de vérification --
    "src/lib/qg-bank-generated.ts",
    "src/app/api/quran-games/questions/route.ts",
    "src/components/quran-games/pending-questions.tsx",
    "src/app/admin/quran-games/page.tsx",
    "tests/unit/qg-bank-generated.test.ts",
    # fichiers existants modifiés (entrée de menu + libellés AR/FR/EN)
    "src/components/ahl-alquran/aq-dashboard.tsx",
    "src/lib/ahl-alquran/i18n.ts",
    "src/lib/qg-seed.ts",
    "src/app/admin/overview/page.tsx",
    # --- documentation ------------------------------------------------------
    "V5-6-README.md",
    "docs/V5-6-EVALUATION-RECITATION.md",
    "docs/V5-6-CORPUS-ANNOTATION.md",
    "docs/V5-6-1-CORRECTION-UNICITE.md",
    "docs/V5-6-2-MIM-ET-QUESTIONNAIRES.md",
    "docs/V5-6-3-CORRECTION-REGLE-REMPLACEMENT.md",
    "docs/V5-6-4-RENDU-QUESTIONNAIRES.md",
    "docs/V5-6-5-MIGRATION-HORS-LOT.md",
    "docs/V5-6-6-BARRES-VISIBILITE-TRADUCTIONS.md",
    "docs/V5-6-7-HARNAIS-DE-TEST.md",
    "docs/V5-6-8-BANQUE-ENFANT-TRADUCTIONS.md",
    "docs/V5-6-9-COULEURS-LOT-STUDIO.md",
    "docs/V5-6-10-ORDRE-DES-TESTS.md",
    "docs/V5-6-11-MENU-UNE-SEULE-LISTE.md",
    "docs/V5-6-12-EXPORT-PRESENCES.md",
    "docs/ROADMAP-AUDIT-2026-11-26.md",
    "src/lib/attendance-report.ts",
    "src/app/api/attendance/export/route.ts",
    "src/components/views/school-admin.tsx",
    "src/i18n/dict/domain-b.ts",
    "tests/unit/attendance-report.test.ts",
    "tests/integration/attendance-export.test.ts",
    "docs/V5-6-13-ABSENCES-TRANSFERT-ARCHIVAGE.md",
    "src/lib/attendance-notice.ts",
    "src/app/api/attendance/route.ts",
    "src/app/api/students/transfer/route.ts",
    "src/app/api/students/archive/route.ts",
    "src/components/school-admin/student-lifecycle-actions.tsx",
    "src/components/views/students.tsx",
    "tests/unit/attendance-notice.test.ts",
    "tests/integration/student-lifecycle.test.ts",
    "docs/V5-6-14-HARNAIS-QUI-NOMME-ET-MULTI-ELEVES.md",
    "tests/setup-db.ts",
    "src/app/ahl-alquran/tajweed/page.tsx",
    "src/components/ahl-alquran/tajweed-teacher-console.tsx",
    "src/app/api/ahl-alquran/quizzes/route.ts",
    "tests/integration/tajweed-quizzes.test.ts",
    "docs/V5-7-LOT-4-CADRAGE-QUESTIONNAIRES.md",
    # V5-6.18 : le document de relecture ne porte plus un nombre d'items dans son
    # nom (il devenait faux dès le premier ajout). Les anciens fichiers sont
    # remplacés : `banque-140-items.*` est périmé et supprimé du livrable.
    "docs/lot4/banque-items.html",
    "docs/lot4/banque-items.csv",
    "docs/lot4/banque-items.json",
    "docs/lot4/apercu-diapositives.html",
    # --- V5-6.15 : périmètre de l'enseignant (V5.1) -------------------------
    "docs/V5-6-15-PERIMETRE-ENSEIGNANT.md",
    "src/lib/data-scope.ts",
    "src/lib/data.ts",
    "src/app/dashboard/page.tsx",
    "src/components/dashboard-app.tsx",
    "src/app/api/resources/[resource]/route.ts",
    "eslint.config.mjs",
    "src/components/quran-games/core-games.tsx",
    "tests/unit/data-scope.test.ts",
    "tests/integration/dashboard-scope.test.ts",
    # --- V5-6.16 : justification d'absence + historique individuel ----------
    "docs/V5-6-16-JUSTIFICATION-ABSENCE-ET-HISTORIQUE.md",
    "drizzle/0009_v5_attendance_justification.sql",
    "drizzle/0009_v5_attendance_justification.down.sql",
    "src/lib/absence-justification.ts",
    "src/lib/attendance-history.ts",
    "src/app/api/attendance/justifications/route.ts",
    "src/app/api/attendance/justifications/[id]/route.ts",
    "src/app/api/attendance/justifications/[id]/file/route.ts",
    "src/app/api/attendance/history/route.ts",
    "src/components/attendance/student-attendance-panel.tsx",
    "src/components/views/family.tsx",
    "tests/unit/absence-justification.test.ts",
    "tests/integration/attendance-justification.test.ts",
    # --- V5-6.17 : années scolaires et réinscriptions ------------------------
    "docs/V5-6-17-ANNEES-SCOLAIRES-ET-REINSCRIPTIONS.md",
    "drizzle/0010_v5_academic_years.sql",
    "drizzle/0010_v5_academic_years.down.sql",
    "src/lib/academic-year.ts",
    "src/app/api/academic-years/route.ts",
    "src/app/api/academic-years/enrollments/route.ts",
    "src/components/school-admin/academic-year-panel.tsx",
    "src/components/views/school-admin.tsx",
    "tests/unit/academic-year.test.ts",
    "tests/integration/academic-years.test.ts",
    "tests/integration/global-setup.ts",
    # --- V5-6.18 : vrai/faux, association, examen chronométré ----------------
    "docs/V5-6-18-VRAI-FAUX-ASSOCIATION-EXAMEN-CHRONOMETRE.md",
    "drizzle/0011_v5_quiz_formats_timer.sql",
    "drizzle/0011_v5_quiz_formats_timer.down.sql",
    "src/lib/tajweed-exam.ts",
    "src/lib/tajweed-quiz.ts",
    "src/lib/tajweed-quiz-store.ts",
    "src/app/api/ahl-alquran/quizzes/route.ts",
    "src/components/ahl-alquran/tajweed-quiz-player.tsx",
    "src/components/ahl-alquran/tajweed-teacher-console.tsx",
    "scripts/export-quiz-bank.ts",
    "tests/unit/tajweed-exam.test.ts",
    "tests/unit/tajweed-quiz-bank.test.ts",
    "tests/integration/tajweed-quizzes.test.ts",
    # --- V5-6.19 : nouvelles inscriptions (élève + import CSV) ----------------
    "docs/V5-6-19-INSCRIPTIONS-NOUVEL-ELEVE-ET-IMPORT.md",
    "src/lib/enrolment-intake.ts",
    "src/app/api/academic-years/registrations/route.ts",
    "src/components/school-admin/academic-year-panel.tsx",
    "src/i18n/dict/domain-b.ts",
    "tests/unit/enrolment-intake.test.ts",
    "tests/integration/academic-year-registrations.test.ts",
    # --- V5-6.20 : plan hebdomadaire Hifz / Muraja'a --------------------------
    "docs/V5-6-20-PLAN-HEBDOMADAIRE-HIFZ-MURAJAA.md",
    "drizzle/0012_v5_hifz_weekly_plan.sql",
    "drizzle/0012_v5_hifz_weekly_plan.down.sql",
    "src/lib/hifz-week.ts",
    "src/app/api/hifz-week/route.ts",
    "src/components/learning/weekly-hifz-panel.tsx",
    "src/components/views/learning.tsx",
    "tests/unit/hifz-week.test.ts",
    "tests/integration/hifz-week.test.ts",
    # --- V5-6.21 : semaine du vendredi (correctif) ----------------------------
    "docs/V5-6-21-SEMAINE-DU-VENDREDI.md",
    "drizzle/0013_v5_week_starts_on_friday.sql",
    "drizzle/0013_v5_week_starts_on_friday.down.sql",
    # --- V5-6.22 : import d'un classeur Excel (sans dépendance) ---------------
    # Aucune migration : ce lot ne touche pas à la base.
    "docs/V5-6-22-IMPORT-EXCEL.md",
    "src/lib/xlsx-lite.ts",
    "tests/unit/xlsx-lite.test.ts",
    # --- V5-6.23 : vue du dimanche soir (écran de classe) ---------------------
    # Aucune migration non plus : l'écran lit la route du plan hebdomadaire.
    "docs/V5-6-23-VUE-DIMANCHE-SOIR.md",
    "src/components/learning/sunday-overview-panel.tsx",
    "src/components/views/learning.tsx",
    "src/lib/hifz-week.ts",
    "tests/unit/hifz-week.test.ts",
    "tests/integration/hifz-week.test.ts",
    # --- V5-6.24 : identité de l'élève (naissance, sexe, tuteur, téléphone) ---
    # Migration ADDITIVE : trois colonnes nullables, aucune ligne réécrite.
    "docs/V5-6-24-IDENTITE-ELEVE.md",
    "drizzle/0014_v5_student_identity.sql",
    "drizzle/0014_v5_student_identity.down.sql",
    "src/lib/resources.ts",
    # --- V5-6.25 : dépôt propre (code mort retiré, lint verrouillé) -----------
    # Aucune migration : que du code jamais exécuté et des signatures de paramètres.
    "docs/V5-6-25-LINT-PROPRE.md",
    "scripts/lint-report.mjs",
    "package.json",
    "src/app/ahl-alquran/page.tsx",
    "src/app/api/ahl-alquran/auth/route.ts",
    "src/app/api/ahl-alquran/whiteboard/route.ts",
    "src/app/api/auth/session/route.ts",
    "src/components/dashboard-app.tsx",
    "src/components/quran-games/studio-and-admin.tsx",
    "src/components/views/family.tsx",
    "src/components/views/journey.tsx",
    "src/components/views/nourania.tsx",
    "src/components/views/overview.tsx",
    "src/components/views/quran-games.tsx",
    "src/components/views/quran-studio.tsx",
    "src/components/views/students.tsx",
    "src/components/views/teaching.tsx",
    "src/lib/auth.ts",
    "src/lib/csv-import.ts",
    "src/lib/school-auth-common.ts",
    # --- V5-6.26 : présences d'un mois à l'écran (statistiques) ----------------
    # Aucune migration : la route lit les tables existantes.
    "docs/V5-6-26-STATISTIQUES-PRESENCE.md",
    "src/lib/attendance-report.ts",
    "src/app/api/attendance/report/route.ts",
    "src/components/attendance/attendance-stats-panel.tsx",
    "src/components/views/school-admin.tsx",
    "tests/unit/attendance-report.test.ts",
    "tests/integration/attendance-report-route.test.ts",
    # --- V5-6.27 : titulaire absent ⇄ remplaçants ------------------------------
    # Aucune migration : la classe connaissait déjà son titulaire, l'écran l'ignorait.
    "docs/V5-6-27-TITULAIRE-REMPLACANT.md",
    "src/lib/school-access.ts",
    "src/lib/replacement-holders.ts",
    "src/components/school-admin/replacements-panel.tsx",
    "tests/integration/teacher-directory.test.ts",
    "tests/unit/replacement-holders.test.ts",
    # --- V5-6.28 : diagnostic de lint (nommer les problèmes, pas les discuter) ---
    # Aucune migration. Le diagnostic ne modifie aucun fichier de l'application,
    # il écrit un rapport local ignoré par git.
    "docs/V5-6-28-VOIR-LES-91.md",
    "scripts/lint-core.mjs",
    "scripts/lint-core.d.mts",
    "scripts/lint-doctor.mjs",
    "scripts/lint-report.mjs",
    "scripts/installer_template_v6.py",
    "package.json",
    "eslint.config.mjs",
    ".gitignore",
    "tests/unit/lint-summary.test.ts",
    # --- V5-6.29 : rapport mensuel consolidé (point V6.4) ----------------------
    # Aucune migration : le rapport lit les tables existantes et n'écrit rien.
    "docs/V5-6-29-RAPPORT-MENSUEL.md",
    "src/lib/monthly-consolidated.ts",
    "src/app/api/reports/monthly/route.ts",
    "src/components/reports/monthly-report-panel.tsx",
    "src/components/views/school-admin.tsx",
    "tests/unit/monthly-consolidated.test.ts",
    "tests/integration/monthly-report.test.ts",
    # --- V5-6.30 : règles citées mais non chargées (les 91 erreurs) ------------
    # Aucune migration. Aucune règle n'est activée en plus : les plugins sont
    # déclarés pour que leurs noms existent, c'est tout.
    "docs/V5-6-30-REGLES-NON-CHARGEES.md",
    "eslint.config.mjs",
    "scripts/lint-core.mjs",
    "scripts/lint-core.d.mts",
    "scripts/lint-diagnostic.mjs",
    "scripts/installer_template_v6.py",
    "package.json",
    ".gitignore",
    "tests/unit/eslint-config.test.ts",
    "tests/unit/lint-summary.test.ts",
    # --- V5-6.31 : copies oubliées dans le dossier du projet -------------------
    # Aucune migration. On n'exclut que ce qui n'est pas l'application ; aucun
    # fichier du client n'est supprimé.
    "docs/V5-6-31-COPIES-OUBLIEES.md",
    "eslint.config.mjs",
    "tsconfig.json",
    "scripts/lint-core.mjs",
    "scripts/lint-core.d.mts",
    "scripts/lint-diagnostic.mjs",
    "scripts/installer_template_v6.py",
    "tests/unit/lint-summary.test.ts",
    # --- V5-6.32 : PowerShell refuse npm (problème de poste, pas de code) ------
    # Aucune migration, aucun fichier de l'application modifié.
    "docs/V5-6-32-POWERSHELL-ET-NPM.md",
    "scripts/installer_template_v6.py",
    # --- V5-6.33 : le programme de Tajwid en quatre niveaux (point V6.2) --------
    # Aucune migration : la progression se recalcule depuis les passations.
    "docs/V5-6-33-PROGRAMME-TAJWID.md",
    "src/lib/tajweed-curriculum.ts",
    "src/lib/tajweed-quiz.ts",
    "src/lib/ahl-alquran/curriculum-progress.ts",
    "src/app/api/ahl-alquran/curriculum/route.ts",
    "src/components/ahl-alquran/tajweed-curriculum-panel.tsx",
    "src/components/ahl-alquran/tajweed-teacher-console.tsx",
    "src/app/ahl-alquran/tajweed/page.tsx",
    "src/db/schema.ts",
    "scripts/lint-diagnostic.mjs",
    "tests/unit/tajweed-curriculum.test.ts",
    "tests/integration/tajweed-curriculum-route.test.ts",
    "scripts/installer_template_v6.py",
    # --- V5-6.34 : confirmer, rouvrir et corriger une écriture financière ------
    # Migration 0015 additive : statut + date de règlement sur les dépenses et
    # les autres recettes. Les lignes existantes deviennent « réglées ».
    "docs/V5-6-34-MODIFIER-UNE-ECRITURE-FINANCIERE.md",
    "drizzle/0015_v5_finance_entry_status.sql",
    "drizzle/0015_v5_finance_entry_status.down.sql",
    "src/lib/finance-entry.ts",
    "src/components/finance/finance-entry-dialog.tsx",
    "src/db/schema.ts",
    "tests/unit/finance-entry.test.ts",
    "tests/integration/finance-entry-status.test.ts",
    "scripts/installer_template_v6.py",
    # --- V5-6.35 : l'administrateur corrige même ce qui est déjà validé --------
    # Aucune migration : l'écran, ses libellés et les tests.
    "docs/V5-6-35-ADMIN-CORRIGE-APRES-VALIDATION.md",
    "src/components/finance/finance-entry-dialog.tsx",
    "tests/integration/finance-entry-status.test.ts",
    "scripts/installer_template_v6.py",
    # --- V5-6.36 : installation incohérente — vérifier et réparer --------------
    # Aucune migration nouvelle. Le code cesse de casser quand 0015 manque, et
    # l'installeur sait désormais mesurer l'écart (--verify) et le combler (--repair).
    "docs/V5-6-36-VERIFIER-ET-REPARER.md",
    "src/lib/finance-migration.ts",
    "src/lib/data.ts",
    "tests/integration/finance-migration-guard.test.ts",
    "drizzle/0015_v5_finance_entry_status.sql",
    "drizzle/0015_v5_finance_entry_status.down.sql",
    "scripts/installer_template_v6.py",
    # --- V5-6.37 : justificatifs (PDF, photo de reçu) des écritures financières --
    # Migration 0016 additive : une table neuve, rien de touché. Les salaires
    # redeviennent modifiables depuis le tableau des dépenses.
    "docs/V5-6-37-JUSTIFICATIFS-FINANCIERS.md",
    "drizzle/0016_v5_finance_documents.sql",
    "drizzle/0016_v5_finance_documents.down.sql",
    "src/lib/finance-documents.ts",
    "src/app/api/admin/finance/documents/route.ts",
    "src/components/finance/finance-documents.tsx",
    "src/db/schema.ts",
    "tests/unit/finance-documents.test.ts",
    "tests/integration/finance-documents.test.ts",
    "scripts/installer_template_v6.py",
    # --- V5-6.38 : justification d'absence à Ahl Al-Quran -----------------------
    # Migration 0017 additive : le registre de la seconde école reçoit enfin son
    # circuit de justification (dépôt par l'élève, décision par l'école). Au
    # passage, le garde-fou des retours arrière 0015/0016/0017 est corrigé :
    # « SET LOCAL v5_force_down » était refusé par PostgreSQL (nom sans point),
    # donc l'échappatoire documentée ne fonctionnait pas.
    "docs/V5-6-38-JUSTIFICATION-ABSENCE-AHL.md",
    "docs/ROADMAP-AUDIT-2026-11-26.md",
    "drizzle/0017_v5_aq_attendance_justifications.sql",
    "drizzle/0017_v5_aq_attendance_justifications.down.sql",
    "drizzle/0015_v5_finance_entry_status.down.sql",
    "drizzle/0016_v5_finance_documents.down.sql",
    "src/lib/aq-absence-justification.ts",
    "src/app/api/ahl-alquran/attendance/justifications/route.ts",
    "src/app/api/ahl-alquran/attendance/justifications/[id]/route.ts",
    "src/app/api/ahl-alquran/attendance/justifications/[id]/file/route.ts",
    "src/components/ahl-alquran/aq-absence-justifications.tsx",
    "src/components/ahl-alquran/aq-dashboard.tsx",
    "src/db/schema.ts",
    "tests/unit/aq-absence-justification.test.ts",
    "tests/integration/aq-attendance-justifications.test.ts",
    "scripts/installer_template_v6.py",
    # --- V5-6.39 : annuler une écriture financière sans l'effacer -----------------
    # Migration 0018 additive : quatre colonnes de trace sur les six tables
    # d'écritures, contraintes de statut élargies, garde-fou « une annulation est
    # datée, signée, motivée ». Aucune ligne supprimée, aucun montant réécrit.
    "docs/V5-6-39-ANNULER-UNE-ECRITURE.md",
    "drizzle/0018_v5_finance_cancellation.sql",
    "drizzle/0018_v5_finance_cancellation.down.sql",
    "src/lib/finance-cancellation.ts",
    # `src/app/api/admin/finance/route.ts` et
    # `src/components/finance/school-finance-management.tsx` sont désormais livrés
    # PAR LE LOT 6.41 : leur version courante contient l'export du rapport
    # mensuel. Les embarquer dans 6.40 ferait dépendre 6.40 d'un module (le
    # rapport) qui n'arrive qu'après — vérifié : `tsc` échouait sur
    # `Cannot find module '@/lib/finance-report'` pendant la recette.
    "src/db/schema.ts",
    "tests/unit/finance-cancellation.test.ts",
    "tests/integration/finance-cancellation.test.ts",
    "scripts/installer_template_v6.py",
]

# --- V5-6.40 : le dossier de l'élève en une page ---------------------------
# Aucune migration : la page lit les tables existantes (registre, frais, preuves,
# mémorisations, évaluations, audit) et applique les règles de la finance du lot
# 6.39 (une annulation ne compte ni en reçu ni en dû). La fiche élèves reçoit un
# lien vers la page ; l'ancienne fiche est inchangée par ailleurs.
FILES_640 = [
    "docs/V5-6-40-DOSSIER-DE-L-ELEVE.md",
    "src/lib/student-dossier.ts",
    "src/lib/student-dossier-data.ts",
    "src/app/students/[id]/page.tsx",
    "src/components/views/students.tsx",
    "src/i18n/dict/domain-b.ts",
    "tests/unit/student-dossier.test.ts",
    "tests/integration/student-dossier.test.ts",
    "scripts/installer_template_v6.py",
]

# --- V5-6.41 : le rapport financier du mois --------------------------------
# Aucune migration : le rapport se calcule à partir des écritures déjà en base,
# par une seule fonction (`lib/finance-report`) que l'écran, le CSV et les tests
# partagent. La route de finance gagne un export `monthly-report`.
FILES_641 = [
    "docs/V5-6-41-RAPPORT-FINANCIER-MENSUEL.md",
    "src/lib/finance-report.ts",
    "src/app/api/admin/finance/route.ts",
    "src/components/finance/school-finance-management.tsx",
    "tests/unit/finance-report.test.ts",
    "tests/integration/finance-report.test.ts",
    "scripts/installer_template_v6.py",
]

# --- V5-6.42 : le lien de la réunion --------------------------------------
# Aucune migration : `classes.meeting_url` / `delivery_mode` existent déjà côté
# Otrojah, et `aq_halaqas` porte le lien depuis toujours. Le lot ouvre la fiche,
# la validation et la lecture par les élèves ; l'enseignant n'écrit que le lien.
FILES_642 = [
    "docs/V5-6-42-LIEN-DE-LA-REUNION.md",
    "src/lib/class-link.ts",
    "src/lib/resources.ts",
    "src/lib/types.ts",
    "src/app/api/resources/[resource]/route.ts",
    "src/app/api/ahl-alquran/halaqas/route.ts",
    "src/components/views/school-admin.tsx",
    "src/components/views/learning.tsx",
    "src/components/ahl-alquran/modals.tsx",
    "src/components/ahl-alquran/aq-dashboard.tsx",
    "src/i18n/dict/domain-b.ts",
    "tests/unit/class-link.test.ts",
    "tests/integration/class-meeting-link.test.ts",
    # La migration 0019 part AUSSI avec 6.42, et ce n'est pas un doublon : sa
    # recette, chez un client dont la base porte `teacher_payroll_paid_date`,
    # échoue sur l'annulation d'une paie payée (500 au lieu de 200) — le défaut
    # même que 0019 corrige. Un lot ne doit jamais laisser sa propre recette
    # rouge, donc le correctif voyage avec les deux lots de la vague.
    "drizzle/0019_v5_payroll_paid_date.sql",
    "drizzle/0019_v5_payroll_paid_date.down.sql",
    "tests/integration/payroll-paid-date.test.ts",
]

# --- V5-6.43 : la paie datée ----------------------------------------------
# Le correctif de l'échec réel du lot 6.39 : migration 0019 (assouplissement de
# la contrainte de date du client), semeurs de tests portables, et le cas du
# client reproduit puis corrigé. Le GABARIT part avec ce lot seulement : sa
# version courante déclare 0019, qui n'existe qu'ici.
FILES_643 = [
    "docs/V5-6-43-PAIE-DATEE-ET-ANNULATION.md",
    "drizzle/0019_v5_payroll_paid_date.sql",
    "drizzle/0019_v5_payroll_paid_date.down.sql",
    "tests/integration/payroll-paid-date.test.ts",
    "tests/integration/finance-cancellation.test.ts",
    "scripts/installer_template_v6.py",
]

# --- V5-6.44 : le chronomètre juste ---------------------------------------
# Aucune migration. Le compte à rebours d'un examen ne peut plus dépasser la
# durée fixée : l'écart d'arrondi entre l'horloge de PostgreSQL (microseconde)
# et celle de JavaScript (milliseconde) offrait une seconde à l'élève.
FILES_644 = [
    "docs/V5-6-44-CHRONOMETRE-JUSTE.md",
    "src/lib/tajweed-exam.ts",
    "src/app/api/ahl-alquran/quizzes/route.ts",
    "tests/unit/tajweed-exam.test.ts",
]

# --- V5-6.45 : le chronomètre lit l'heure de la base ----------------------
# Aucune migration. Le décompte d'un examen est calculé par PostgreSQL, entre deux
# instants qu'il a lui-même produits : plus d'écart d'horloge entre la base et le
# processus Node (l'échec « expected 421 to be less than or equal to 420 »).
FILES_645 = [
    "docs/V5-6-45-CHRONOMETRE-HEURE-DE-LA-BASE.md",
    "src/lib/tajweed-exam.ts",
    "src/app/api/ahl-alquran/quizzes/route.ts",
    "tests/unit/tajweed-exam.test.ts",
    "tests/integration/tajweed-quizzes.test.ts",
]

# --- V5-6.46 : la récitation porte sur un passage -------------------------
# Otrojah : l'onglet « وضع التسميع » (TajweedFormer) disparaît, les quatre autres
# restent. Dans « Read & listen » et « Recitation checker », l'élève choisit la
# sourate entière ou plusieurs ayahs, plus seulement une. Migration 0020.
FILES_646 = [
    "docs/V5-6-46-PASSAGE-DE-RECITATION.md",
    "src/lib/quran-passage.ts",
    "src/components/views/quran-studio.tsx",
    "src/app/api/recordings/route.ts",
    "src/db/schema.ts",
    "src/lib/types.ts",
    "src/i18n/dict/domain-b.ts",
    "drizzle/0020_v5_recording_passage.sql",
    "drizzle/0020_v5_recording_passage.down.sql",
    "tests/unit/quran-passage.test.ts",
    "tests/integration/quran-recording-passage.test.ts",
]

# --- V5-6.47 : le garde-fou d'annulation est vérifié -----------------------
# Chez le client, la base portait déjà `expenses_cancellation_check` en version
# faible : 0018 la croyait bonne et n'ajoutait rien. 0021 compare la définition
# réelle à la règle canonique et la remplace si elle est plus faible.
FILES_647 = [
    "docs/V5-6-47-GARDE-FOU-ANNULATION-VERIFIE.md",
    "drizzle/0021_v5_cancellation_guard_strict.sql",
    "drizzle/0021_v5_cancellation_guard_strict.down.sql",
    "tests/integration/cancellation-guard-repair.test.ts",
]

FILES_648 = [
    "docs/V5-6-48-NAVIGATION-ONGLETS.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "src/lib/section-nav.ts",
    "src/components/ui/section-nav.tsx",
    "src/components/views/school-admin.tsx",
    "src/i18n/dict/domain-a.ts",
    "tests/unit/section-nav.test.ts",
]

FILES_649 = [
    "docs/V5-6-49-LIGNE-DE-CONTEXTE.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "src/lib/section-nav.ts",
    "src/components/ui/section-nav.tsx",
    "src/i18n/dict/domain-a.ts",
    "tests/unit/section-nav.test.ts",
]

FILES_650 = [
    "docs/V5-6-50-MELANGE-TITRE-CHIFFRES.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "src/lib/section-nav.ts",
    "src/components/ui/section-nav.tsx",
    "src/components/views/school-admin.tsx",
    "src/i18n/dict/domain-a.ts",
    "tests/unit/section-nav.test.ts",
]
FILES_651 = [
    "docs/V5-6-51-GARDE-FOU-REAFFIRME.md",
    "drizzle/0022_v5_cancellation_guard_enforced.sql",
    "drizzle/0022_v5_cancellation_guard_enforced.down.sql",
    "tests/integration/cancellation-guard-enforced.test.ts",
]

FILES_652 = [
    "docs/V5-6-52-CHIFFRES-REELS-DES-SECTIONS.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "src/lib/section-nav.ts",
    "src/components/views/school-admin.tsx",
    "src/components/school-admin/replacements-panel.tsx",
    "src/components/school-admin/academic-year-panel.tsx",
    "src/components/school-admin/audit-panel.tsx",
    "src/i18n/dict/domain-a.ts",
    "tests/unit/section-nav.test.ts",
]
FILES_653 = [
    "docs/V5-6-53-CHERCHER-ET-FEUILLETER.md",
    "src/lib/table-page.ts",
    "src/i18n/dict/domain-a.ts",
    "tests/unit/table-page.test.ts",
]

FILES_654 = [
    "docs/V5-6-54-REGISTRES-FINANCIERS.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "src/components/finance/school-finance-management.tsx",
    "tests/unit/finance-registers.test.ts",
]
FILES_655 = [
    "docs/V5-6-55-REGISTRES-CHERCHABLES.md",
    "src/components/finance/school-finance-management.tsx",
    "src/components/finance/receipt-modal.tsx",
    "src/components/views/students.tsx",
    "tests/unit/finance-registers.test.ts",
    "tests/unit/table-page.test.ts",
    "tests/unit/section-nav.test.ts",
]

FILES_656 = [
    "docs/V5-6-56-MEME-RECHERCHE-AILLEURS.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "src/components/views/students.tsx",
    "src/components/attendance/student-attendance-panel.tsx",
    "src/components/finance/person-finance.tsx",
    "src/i18n/dict/domain-a.ts",
    "tests/unit/registres-cherchables.test.ts",
]
FILES_657 = [
    "docs/V5-6-57-COMPTE-EXACT-DU-JOURNAL.md",
    "src/app/api/audit/route.ts",
    "src/components/school-admin/audit-panel.tsx",
    "tests/integration/audit-coverage.test.ts",
]

FILES_658 = [
    "docs/V5-6-58-AUCUN-MODULE-ORPHELIN.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "src/components/dashboard-app.tsx",
    "src/i18n/dict/shell.ts",
    "tests/unit/modules-rendus.test.ts",
]
FILES_659 = [
    "docs/V5-6-59-UN-APERCU-DIT-CE-QU-IL-CACHE.md",
    "src/lib/preview.ts",
    "src/components/views/family.tsx",
    "src/components/views/quran-games.tsx",
    "tests/unit/preview.test.ts",
    "tests/unit/apercus.test.ts",
]

FILES_660 = [
    "docs/V5-6-60-CENTRE-DE-CONTROLE.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "src/lib/control-center.ts",
    "src/app/admin/overview/page.tsx",
    "src/components/dashboard-app.tsx",
    "src/components/ahl-alquran/aq-dashboard.tsx",
    "src/i18n/dict/shell.ts",
    "tests/unit/control-center.test.ts",
    "tests/unit/centre-controle.test.ts",
]
FILES_661 = [
    "docs/V5-6-61-CENTRE-DE-CONTROLE-APPRENTISSAGE.md",
    "src/lib/control-center.ts",
    "src/app/admin/overview/page.tsx",
    "tests/unit/control-center.test.ts",
    "tests/unit/centre-controle.test.ts",
]

FILES_662 = [
    "docs/V5-6-62-ADMINISTRATION-AQ-REPLIEE.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "src/components/ahl-alquran/aq-school-management.tsx",
    "src/components/ahl-alquran/aq-tuition-register.tsx",
    "src/components/ahl-alquran/aq-dashboard.tsx",
    "src/components/teacher-attendance-panel.tsx",
    "src/components/teacher-hours-board.tsx",
    "src/components/ahl-alquran/aq-absence-justifications.tsx",
    "tests/unit/aq-school-management.test.ts",
]

FILES_663 = [
    "docs/V5-6-63-NAVIGATION-REDUITE.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "src/lib/navigation.ts",
    "src/lib/overview-sheet.ts",
    "src/components/views/overview.tsx",
    "src/components/views/practice.tsx",
    "src/components/views/finance-group.tsx",
    "src/components/views/family.tsx",
    "src/components/views/school-admin.tsx",
    "src/components/dashboard-app.tsx",
    "src/i18n/dict/shell.ts",
    "src/i18n/dict/domain-e.ts",
    "src/i18n/index.ts",
    "tests/unit/navigation.test.ts",
    "tests/unit/overview-sheet.test.ts",
    "tests/unit/section-nav.test.ts",
    "tests/unit/centre-controle.test.ts",
]

FILES_664 = [
    "docs/V5-6-64-AQ-VUE-ENSEMBLE-AHL-AL-QURAN.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "src/lib/aq-overview.ts",
    "src/components/ahl-alquran/aq-overview.tsx",
    "src/components/ahl-alquran/aq-dashboard.tsx",
    "src/lib/ahl-alquran/i18n.ts",
    "tests/unit/aq-overview.test.ts",
]

FILES_665 = [
    "docs/V5-6-65-ROLES-PERMISSIONS.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "drizzle/0023_v5_roles_permissions.sql",
    "drizzle/0023_v5_roles_permissions.down.sql",
    "src/lib/permissions.ts",
    "src/lib/roles.ts",
    "src/app/api/admin/roles/route.ts",
    "src/db/schema.ts",
    "src/lib/navigation.ts",
    "tests/unit/permissions.test.ts",
    "tests/unit/roles.test.ts",
    "tests/unit/navigation.test.ts",
]

FILES_666 = [
    "docs/V5-6-66-ROLES-APPLIQUES.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "src/components/school-admin/role-manager.tsx",
    "src/components/views/school-admin.tsx",
    "src/components/ahl-alquran/aq-dashboard.tsx",
    "src/components/dashboard-app.tsx",
    "src/i18n/dict/domain-f.ts",
    "src/i18n/index.ts",
    "tests/unit/section-nav.test.ts",
]

FILES_667 = [
    "docs/V5-6-67-ECRITURE-FINANCIERE-PROXY.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "src/lib/request-origin.ts",
    "src/app/api/admin/finance/route.ts",
    "src/app/api/admin/finance/documents/route.ts",
    "src/app/api/admin/payroll-reminders/route.ts",
    "src/app/api/admin/roles/route.ts",
    "tests/unit/request-origin.test.ts",
    "tests/unit/finance-origin.test.ts",
]

FILES_668 = [
    "docs/V5-6-68-ELEVES-ET-OUTILS-DANS-ECOLE.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "src/lib/use-granted-permissions.ts",
    "src/components/views/school-admin.tsx",
    "src/i18n/dict/domain-f.ts",
    "tests/unit/section-nav.test.ts",
]

FILES_669 = [
    "docs/V5-6-69-INSTALLEUR-COMPLET.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "scripts/build_installer_v6.py",
    "scripts/installer_template_v6.py",
    "scripts/check_installer_payload.py",
]

FILES_670 = [
    # ── Le style des quatre panneaux du signalement ───────────────────────────
    "src/components/teacher-hours-board.tsx",
    "src/components/teacher-attendance-panel.tsx",
    "src/components/school-admin/audit-panel.tsx",
    "src/components/school-admin/replacements-panel.tsx",
    "src/components/school-admin/replacements-calendar.tsx",
    # ── Le centre de contrôle ────────────────────────────────────────────────
    "src/app/admin/overview/page.tsx",
    # ── Le dollar canadien, un seul formateur ────────────────────────────────
    "src/lib/utils.ts",
    "src/components/ahl-alquran/aq-overview.tsx",
    "src/components/ahl-alquran/aq-tuition-register.tsx",
    "src/components/ahl-alquran/aq-dashboard.tsx",
    # ── Le garde-fou d'annulation, quel que soit le nom de la contrainte ─────
    "drizzle/0024_v5_cancellation_guard_any_name.sql",
    "drizzle/0024_v5_cancellation_guard_any_name.down.sql",
    # V5-6.70 — 0018 et 0021 ne doivent plus faire échouer une installation
    # entière à cause d'une écriture ancienne : NOT VALID d'abord, validation
    # tolérante ensuite. Aucune ligne n'est réécrite.
    "drizzle/0018_v5_finance_cancellation.sql",
    "drizzle/0021_v5_cancellation_guard_strict.sql",
    "tests/integration/finance-cancellation.test.ts",
    "tests/integration/cancellation-guard-repair.test.ts",
    "docs/V5-6-70-STYLE-MONNAIE-GARDE-FOU.md",
    "docs/INSTALLATION.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "scripts/installer_template_v6.py",
    "scripts/build_installer_v6.py",
]

FILES_671 = [
    # ── Le remède à la coupe muette ──────────────────────────────────────────
    "src/components/show-more.tsx",
    "src/components/attendance/attendance-stats-panel.tsx",
    "src/components/reports/monthly-report-panel.tsx",
    "src/components/ahl-alquran/halaqa-workspace.tsx",
    "src/components/ahl-alquran/modals.tsx",
    "src/components/quran-games/live-arena.tsx",
    "src/components/studio/recitation-studio.tsx",
    # ── Le garde-fou qui empêche le retour du motif ──────────────────────────
    "tests/unit/show-more.test.ts",
    "tests/unit/truncation-guard.test.ts",
    "tests/unit/truncation-baseline.json",
    # Le test des aperçus décrivait l'ancien comportement du rapport mensuel : il
    # décrit désormais le nouveau (la liste se déplie), et fait partie du lot.
    "tests/unit/apercus.test.ts",
    # ── Les trois chantiers de la feuille de route ──────────────────────────
    "docs/V5-6-71-TRONCATURE.md",
    "docs/V5-6-71-MOIS-CLOS.md",
    "docs/AUDIT-6.48-6.53.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "scripts/build_installer_v6.py",
]

FILES_672 = [
    # ── Navigation : deux entrées en moins, deux adresses qui restent valides ──
    "src/lib/navigation.ts",
    "src/components/dashboard-app.tsx",
    "src/components/views/school-admin.tsx",
    # ── Le socle visuel : un sélecteur de langue, un bouton retour ────────────
    "src/components/language-selector.tsx",
    "src/components/ui/back-button.tsx",
    "src/i18n/switcher.tsx",
    "src/components/ahl-alquran/aq-dashboard.tsx",
    "src/app/admin/overview/page.tsx",
    "src/app/admin/finance/page.tsx",
    "src/app/students/[id]/page.tsx",
    "src/app/ahl-alquran/tajweed/page.tsx",
    # Les jetons sémantiques, et les deux écoles qui partagent le même cadre.
    "src/app/globals.css",
    # ── Les droits, appliqués côté serveur ────────────────────────────────────
    "src/lib/server-permissions.ts",
    "src/app/api/students/archive/route.ts",
    "src/app/api/students/transfer/route.ts",
    "src/app/api/payments/reminders/route.ts",
    "src/app/api/academic-years/route.ts",
    "src/app/api/academic-years/enrollments/route.ts",
    "src/app/api/academic-years/registrations/route.ts",
    "src/app/api/audit/route.ts",
    # ── Les garde-fous du lot ────────────────────────────────────────────────
    "tests/unit/navigation.test.ts",
    "tests/unit/permissions.test.ts",
    "tests/unit/shared-chrome.test.ts",
    "tests/unit/server-permissions.test.ts",
    # ── Le dossier de lot ────────────────────────────────────────────────────
    "docs/AUDIT-GLOBAL-V6.md",
    "docs/V5-6-72-SOCLE-PARTAGE.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "scripts/build_installer_v6.py",
    # Le gabarit porte les deux sondes SQL corrigées (base neuve sans table des
    # remplacements) : sans lui, l'installeur de ce lot se croirait en échec.
    "scripts/installer_template_v6.py",
]

FILES_673 = [
    # ── Le module d'entrée audio : les règles, hors de l'écran ───────────────
    "src/lib/studio/recording-intake.ts",
    # ── L'atelier existant : importer, états, télécharger, exporter ──────────
    "src/components/studio/recitation-studio.tsx",
    "src/lib/tajweedformer/i18n.ts",
    # ── Les garde-fous du lot ────────────────────────────────────────────────
    "tests/unit/recording-intake.test.ts",
    "tests/unit/studio-intake-wiring.test.ts",
    # ── Le dossier de lot ────────────────────────────────────────────────────
    "docs/V5-6-73-STUDIO-ENTREE-SORTIE.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "scripts/build_installer_v6.py",
]

FILES_674 = [
    # ── L'état du compte : trois valeurs, et une session qu'on peut fermer ───
    "drizzle/0025_v5_identity_state.sql",
    "drizzle/0025_v5_identity_state.down.sql",
    "src/db/schema.ts",
    "src/lib/identity.ts",
    "src/lib/identity-store.ts",
    "src/app/api/admin/identity/route.ts",
    # La connexion : trace d'entrée, activation d'un invité, limitation des essais.
    "src/lib/auth.ts",
    "src/lib/ahl-alquran/auth.ts",
    "src/lib/auth/login-throttle.ts",
    "src/app/api/platform/login/route.ts",
    # ── L'écran : un panneau dans la section des rôles, des deux côtés ───────
    "src/components/identity/account-access-panel.tsx",
    "src/components/views/school-admin.tsx",
    "src/components/ahl-alquran/aq-dashboard.tsx",
    "src/i18n/dict/domain-b.ts",
    # `audit.view` : une seule règle, côté écran et côté API.
    "src/lib/permissions.ts",
    "src/app/api/audit/route.ts",
    # ── Les garde-fous du lot ────────────────────────────────────────────────
    "tests/unit/identity.test.ts",
    "tests/unit/login-throttle.test.ts",
    "tests/unit/identity-wiring.test.ts",
    "tests/integration/identity-accounts.test.ts",
    "tests/unit/roles.test.ts",
    "tests/unit/server-permissions.test.ts",
    # ── Le dossier de lot ────────────────────────────────────────────────────
    "docs/V5-6-74-IDENTITE-ACCES.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "scripts/build_installer_v6.py",
    "scripts/installer_template_v6.py",
]

FILES_675 = [
    # ── La famille : trois tables, une colonne, un remplissage ───────────────
    "drizzle/0026_v5_families.sql",
    "drizzle/0026_v5_families.down.sql",
    "src/db/schema.ts",
    # ── Les règles, sans base : codes, contacts, périmètre, import ───────────
    "src/lib/families.ts",
    "src/lib/family-csv.ts",
    "src/lib/family-store.ts",
    "src/app/api/admin/families/route.ts",
    # ── Le second parent, dans les trois portées d'accès ────────────────────
    "src/lib/student-access.ts",
    "src/lib/data-scope.ts",
    "src/lib/data.ts",
    "src/app/api/resources/[resource]/route.ts",
    "src/components/dashboard-app.tsx",
    "src/lib/types.ts",
    # ── Le panneau, sous l'annuaire des élèves ──────────────────────────────
    "src/components/families/family-panel.tsx",
    "src/components/views/students.tsx",
    "src/i18n/dict/domain-b.ts",
    # ── Rattrapages du 6.72 et du 6.74 ──────────────────────────────────────
    "src/lib/school-user-validation.ts",
    "src/app/api/ahl-alquran/users/route.ts",
    "src/app/admin/finance/page.tsx",
    # ── Les garde-fous du lot ───────────────────────────────────────────────
    "tests/unit/families.test.ts",
    "tests/unit/family-csv.test.ts",
    "tests/unit/family-wiring.test.ts",
    "tests/integration/families.test.ts",
    # ── Le dossier de lot ───────────────────────────────────────────────────
    "docs/V5-6-75-FAMILLES.md",
    "docs/CONFORMITE-CONTRAT-GLOBAL.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "scripts/build_installer_v6.py",
    "scripts/installer_template_v6.py",
]

FILES_676 = [
    # ── La facturation : remises, gestes, fusion ─────────────────────────────
    "drizzle/0027_v5_family_billing.sql",
    "drizzle/0027_v5_family_billing.down.sql",
    "src/db/schema.ts",
    "src/lib/family-billing.ts",
    "src/lib/family-billing-store.ts",
    "src/app/api/admin/families/route.ts",
    # ── L'écran : le relevé dans la famille dépliée ──────────────────────────
    "src/components/families/family-billing-panel.tsx",
    "src/components/families/family-panel.tsx",
    "src/components/views/students.tsx",
    "src/i18n/dict/domain-b.ts",
    # ── Les garde-fous du lot ────────────────────────────────────────────────
    "tests/unit/family-billing.test.ts",
    "tests/integration/family-billing.test.ts",
    "tests/unit/family-wiring.test.ts",
    # ── Le dossier de lot ────────────────────────────────────────────────────
    "docs/V5-6-76-FACTURATION-FAMILLE.md",
    "docs/CONFORMITE-CONTRAT-GLOBAL.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "scripts/build_installer_v6.py",
    "scripts/installer_template_v6.py",
]

FILES_677 = [
    "src/i18n/dict/domain-g.ts",
    "src/i18n/dict/domain-h.ts",
    "src/i18n/dict/domain-i.ts",
    "src/i18n/dict/keyed-english.ts",
    "src/i18n/dict/aq.ts",
    "src/i18n/dict/studio.ts",
    "src/i18n/index.ts",
    "src/i18n/scoped.ts",
    "src/lib/ahl-alquran/i18n.ts",
    "src/lib/tajweedformer/i18n.ts",
    "postcss.config.mjs",
    "src/app/portal/page.tsx",
    "src/app/login/page.tsx",
    "src/app/admin/quran-games/page.tsx",
    "src/app/ahl-alquran/tajweed/page.tsx",
    "src/app/students/[id]/page.tsx",
    "src/components/platform-login.tsx",
    "src/components/pedagogy-dashboard.tsx",
    "src/components/bulk-exercise-form.tsx",
    "src/components/recording-history.tsx",
    "src/components/views/school-admin.tsx",
    "src/components/finance/school-finance-management.tsx",
    "src/components/school-admin/student-lifecycle-actions.tsx",
    "src/components/school-admin/audit-panel.tsx",
    "src/components/school-admin/replacements-panel.tsx",
    "src/components/school-admin/replacements-calendar.tsx",
    "src/components/teacher-attendance-panel.tsx",
    "src/components/teacher-hours-board.tsx",
    "src/components/ahl-alquran/tajweed-quiz-player.tsx",
    "src/components/ahl-alquran/tajweed-teacher-console.tsx",
    "src/components/ahl-alquran/tajweed-curriculum-panel.tsx",
    "src/components/ahl-alquran/aq-dashboard.tsx",
    "src/components/quran-games/live-arena.tsx",
    "src/components/quran-games/studio-and-admin.tsx",
    "src/components/quran-games/world-and-hifz.tsx",
    "src/components/quran-games/pending-questions.tsx",
    "src/components/quran-games/core-games.tsx",
    "src/components/quran-games/arcade-games.tsx",
    "src/components/studio/recitation-studio.tsx",
    "src/components/studio/assessment-panel.tsx",
    "src/lib/platform/schools.ts",
    "scripts/check-i18n.mjs",
    "scripts/capture-i18n.mjs",
    "tests/unit/i18n-coverage.test.ts",
    "package.json",
    "docs/V5-6-77-TRADUCTION-RTL.md",
    "docs/V5-6-77-RAPPORT-FIN.md",
    "docs/HISTORIQUE-DES-LOTS.md",
    "scripts/build_installer_v6.py",
    "scripts/installer_template_v6.py",
]

# La vague se livre deux lots à la fois : chaque lot garde son propre installeur,
# avec son nom, son titre et ses fichiers — jamais un installeur « fourre-tout »
# dont on ne sait plus ce qu'il contient.
LOT_SPECS = {
    "6.42": ("V5-BATCH-6.42", "Le lien de la réunion", "install_v5_6_42.py", FILES + FILES_640 + FILES_641 + FILES_642),
    "6.43": ("V5-BATCH-6.43", "La paie datée, et l'annulation qui reste possible", "install_v5_6_43.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643),
    "6.44": ("V5-BATCH-6.44", "Le chronomètre ne dépasse plus la durée", "install_v5_6_44.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644),
    "6.45": ("V5-BATCH-6.45", "Le chronomètre lit l'heure de la base", "install_v5_6_45.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645),
    "6.46": ("V5-BATCH-6.46", "La récitation porte sur un passage", "install_v5_6_46.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646),
    "6.47": ("V5-BATCH-6.47", "Le garde-fou d'annulation est vérifié", "install_v5_6_47.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647),
    "6.48": ("V5-BATCH-6.48", "La navigation par sections, le détail au clic", "install_v5_6_48.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648),
    "6.49": ("V5-BATCH-6.49", "Une ligne de contexte, là où la liste est courte", "install_v5_6_49.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649),
    "6.50": ("V5-BATCH-6.50", "Titre, une ligne de contexte, deux lignes de chiffres", "install_v5_6_50.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650),
    "6.51": ("V5-BATCH-6.51", "Le garde-fou d'annulation réaffirmé", "install_v5_6_51.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651),
    "6.52": ("V5-BATCH-6.52", "Les sections affichent leurs vrais chiffres", "install_v5_6_52.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652),
    "6.53": ("V5-BATCH-6.53", "Chercher et feuilleter les registres", "install_v5_6_53.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653),
    "6.54": ("V5-BATCH-6.54", "Quatre registres, un seul affiché", "install_v5_6_54.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654),
    "6.55": ("V5-BATCH-6.55", "Des registres cherchables, sans le code mort", "install_v5_6_55.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655),
    "6.56": ("V5-BATCH-6.56", "La même recherche, ailleurs", "install_v5_6_56.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656),
    "6.57": ("V5-BATCH-6.57", "Le compte exact du journal", "install_v5_6_57.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657),
    "6.58": ("V5-BATCH-6.58", "Aucun module orphelin", "install_v5_6_58.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658),
    "6.59": ("V5-BATCH-6.59", "Un aperçu dit ce qu'il cache", "install_v5_6_59.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659),
    "6.60": ("V5-BATCH-6.60", "Le centre de contrôle", "install_v5_6_60.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660),
    "6.61": ("V5-BATCH-6.61", "Le centre de contrôle, complet", "install_v5_6_61.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661),
    "6.62": ("V5-BATCH-6.62", "L'administration d'Ahl Al-Quran, repliée", "install_v5_6_62.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662),
    "6.63": ("V5-BATCH-6.63", "Quatorze diapositives, ramenées à dix", "install_v5_6_63.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662 + FILES_663),
    "6.64": ("V5-BATCH-6.64", "Ahl Al-Quran : une première diapositive par rôle", "install_v5_6_64.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662 + FILES_663 + FILES_664),
    "6.65": ("V5-BATCH-6.65", "Les rôles et leurs droits deviennent des données", "install_v5_6_65.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662 + FILES_663 + FILES_664 + FILES_665),
    "6.66": ("V5-BATCH-6.66", "L'écran des rôles, et les droits qui s'appliquent", "install_v5_6_66.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662 + FILES_663 + FILES_664 + FILES_665 + FILES_666),
    "6.67": ("V5-BATCH-6.67", "L'écriture financière derrière un proxy", "install_v5_6_67.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662 + FILES_663 + FILES_664 + FILES_665 + FILES_666 + FILES_667),
    "6.68": ("V5-BATCH-6.68", "Les élèves et les outils pédagogiques dans l'école", "install_v5_6_68.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662 + FILES_663 + FILES_664 + FILES_665 + FILES_666 + FILES_667 + FILES_668),
    "6.69": ("V5-BATCH-6.69", "Un installeur doit pouvoir compiler seul", "install_v5_6_69.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662 + FILES_663 + FILES_664 + FILES_665 + FILES_666 + FILES_667 + FILES_668 + FILES_669),
    "6.70": ("V5-BATCH-6.70", "Le style, le centre de contrôle, le dollar canadien", "install_v5_6_70.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662 + FILES_663 + FILES_664 + FILES_665 + FILES_666 + FILES_667 + FILES_668 + FILES_669 + FILES_670),
    "6.71": ("V5-BATCH-6.71", "La troncature silencieuse, tenue", "install_v5_6_71.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662 + FILES_663 + FILES_664 + FILES_665 + FILES_666 + FILES_667 + FILES_668 + FILES_669 + FILES_670 + FILES_671),
    "6.72": ("V5-BATCH-6.72", "Le socle partagé", "install_v5_6_72.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662 + FILES_663 + FILES_664 + FILES_665 + FILES_666 + FILES_667 + FILES_668 + FILES_669 + FILES_670 + FILES_671 + FILES_672),
    "6.73": ("V5-BATCH-6.73", "Le Studio : importer, écouter, sortir", "install_v5_6_73.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662 + FILES_663 + FILES_664 + FILES_665 + FILES_666 + FILES_667 + FILES_668 + FILES_669 + FILES_670 + FILES_671 + FILES_672 + FILES_673),
    "6.74": ("V5-BATCH-6.74", "L'identité : un état, une session", "install_v5_6_74.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662 + FILES_663 + FILES_664 + FILES_665 + FILES_666 + FILES_667 + FILES_668 + FILES_669 + FILES_670 + FILES_671 + FILES_672 + FILES_673 + FILES_674),
    "6.75": ("V5-BATCH-6.75", "La famille, enfin une entité", "install_v5_6_75.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662 + FILES_663 + FILES_664 + FILES_665 + FILES_666 + FILES_667 + FILES_668 + FILES_669 + FILES_670 + FILES_671 + FILES_672 + FILES_673 + FILES_674 + FILES_675),
    "6.76": ("V5-BATCH-6.76", "Facturer une famille", "install_v5_6_76.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662 + FILES_663 + FILES_664 + FILES_665 + FILES_666 + FILES_667 + FILES_668 + FILES_669 + FILES_670 + FILES_671 + FILES_672 + FILES_673 + FILES_674 + FILES_675 + FILES_676),
    "6.77": ("V5-BATCH-6.77", "Traduction & RTL", "install_v5_6_77.py", FILES + FILES_640 + FILES_641 + FILES_642 + FILES_643 + FILES_644 + FILES_645 + FILES_646 + FILES_647 + FILES_648 + FILES_649 + FILES_650 + FILES_651 + FILES_652 + FILES_653 + FILES_654 + FILES_655 + FILES_656 + FILES_657 + FILES_658 + FILES_659 + FILES_660 + FILES_661 + FILES_662 + FILES_663 + FILES_664 + FILES_665 + FILES_666 + FILES_667 + FILES_668 + FILES_669 + FILES_670 + FILES_671 + FILES_672 + FILES_673 + FILES_674 + FILES_675 + FILES_676 + FILES_677),
}


IMPORT_RE = re.compile(r'(?:\bfrom\s+|\bimport\s*\()\s*["\']([^"\']+)["\']')
SOURCE_SUFFIXES = (".ts", ".tsx", ".js", ".jsx", ".mjs")
SOURCE_SUFFIXES_OF_BUILD = SOURCE_SUFFIXES


def resolve_local_import(origin_rel: str, spec: str) -> str | None:
    """Chemin de fichier du dépôt pour un import local, ou None (paquet externe)."""
    if spec.startswith("@/"):
        base = Path("src") / spec[2:]
    elif spec.startswith(("./", "../")):
        base = (Path(origin_rel).parent / spec)
    else:
        return None
    # Normalise « src/../src/lib/x » sans toucher au disque.
    parts: list[str] = []
    for part in base.as_posix().split("/"):
        if part in ("", "."):
            continue
        if part == "..":
            if parts:
                parts.pop()
            continue
        parts.append(part)
    stem = "/".join(parts)
    candidates = [stem, stem + ".ts", stem + ".tsx", stem + ".js", stem + ".jsx",
                  stem + ".mjs", stem + "/index.ts", stem + "/index.tsx", stem + "/index.js"]
    for candidate in candidates:
        if (ROOT / candidate).is_file():
            return candidate
    return None


def close_over_imports(file_list: list[str]) -> tuple[list[str], list[str]]:
    """V5-6.69 — Un installeur doit être **complet**.

    Le gabarit embarque la version COURANTE de chaque fichier de sa liste. Or
    certains de ces fichiers importent des modules nés dans un lot ultérieur :
    `school-admin.tsx` (liste historique) importe le `RoleManager` du 6.66,
    `i18n/index.ts` importe `domain-f`. L'installeur du 6.65 embarquait donc un
    écran qui appelait un fichier absent — et TypeScript refusait l'installation
    entière, chez le client, après la migration.

    On ferme la liste sur elle-même : tout import local d'un fichier embarqué est
    embarqué aussi, jusqu'à ce qu'il n'y ait plus rien à ajouter. Un installeur
    livré seul, sur une machine à l'état du lot précédent, doit compiler.
    """
    ordered: list[str] = []
    seen: set[str] = set()
    for rel in file_list:
        if rel not in seen:
            seen.add(rel)
            ordered.append(rel)
    added: list[str] = []
    index = 0
    while index < len(ordered):
        rel = ordered[index]
        index += 1
        if not rel.endswith(SOURCE_SUFFIXES):
            continue
        path = ROOT / rel
        if not path.is_file():
            continue
        try:
            text = path.read_text(encoding="utf-8")
        except (UnicodeDecodeError, OSError):
            continue
        for spec in IMPORT_RE.findall(text):
            target = resolve_local_import(rel, spec)
            if target and target not in seen:
                seen.add(target)
                ordered.append(target)
                added.append(target)
    return ordered, added


def restrict_migrations(script: str, available: set[str]) -> str:
    """Ne garde dans MIGRATIONS_UP / MIGRATIONS_DOWN que ce que le lot livre.

    Le gabarit décrit toujours l'état LE PLUS RÉCENT du dépôt. Un installeur de
    lot plus ancien héritait donc de migrations qu'il n'embarque pas : la recette
    du 6.42 a échoué exactement là — `drizzle/0019_...sql: No such file or
    directory`, alors que 0019 arrive avec 6.43. Chaque installeur n'applique
    désormais que les migrations présentes dans son propre payload.
    """
    for name in ("MIGRATIONS_UP", "MIGRATIONS_DOWN"):
        match = re.search(rf"^{name} = \[(.*?)^\]", script, re.S | re.M)
        if not match:
            continue
        body = match.group(1)
        kept = [
            line for line in body.splitlines()
            if not re.search(r'"drizzle/[^"]+\.sql"', line)
            or re.search(r'"drizzle/([^"]+)"', line).group(1) in available
        ]
        script = script[: match.start(1)] + "\n".join(kept) + "\n" + script[match.end(1):]
    return script


def main() -> int:
    # V5-6.36 — la version du payload était écrite en dur à « V5-BATCH-6.32 » et
    # n'avait plus bougé depuis trois lots : la seule chose qui identifiait un
    # installeur mentait. Elle se lit désormais dans le gabarit, seule source.
    lot = ""
    argv = sys.argv[1:]
    for index, value in enumerate(argv):
        if value == "--lot" and index + 1 < len(argv):
            lot = argv[index + 1]
    if lot not in LOT_SPECS:
        print("Lot inconnu. Utilisez --lot " + " ou --lot ".join(sorted(LOT_SPECS)))
        return 1
    version, title, out_name, file_list = LOT_SPECS[lot]
    # V5-6.69 — la liste est fermée sur ses propres imports avant tout emballage.
    file_list, auto_added = close_over_imports(list(file_list))
    if auto_added:
        print(f"  + {len(auto_added)} fichier(s) ajouté(s) pour fermer les imports :")
        for rel in auto_added:
            print(f"      {rel}")
    out_path = ROOT / out_name
    template_version = re.search(r'^VERSION = "([^"]+)"', TEMPLATE.read_text(encoding="utf-8"), re.M)
    snapshot_files: dict = {}
    if SNAPSHOT.is_file():
        snapshot_files = json.loads(SNAPSHOT.read_text(encoding="utf-8")).get("files", {})

    files: dict[str, dict] = {}
    missing: list[str] = []
    for rel in file_list:
        path = ROOT / rel
        if not path.is_file():
            missing.append(rel)
            continue
        data = path.read_bytes()
        original = snapshot_files.get(rel)
        original_text = None
        if original is not None:
            original_text = original if isinstance(original, str) else original.get("content")
        files[rel] = {
            "content": data.decode("utf-8"),
            "sha256": hashlib.sha256(data).hexdigest(),
            "originalSha256": (
                hashlib.sha256(original_text.encode("utf-8")).hexdigest() if original_text else None
            ),
            "bytes": len(data),
        }
    if missing:
        print("Fichiers manquants :", *missing, sep="\n  ")
        return 1

    # V5-6.69 — Contrôle final : le payload doit être fermé sur ses imports.
    # Sans cette garde, un installeur peut partir incomplet et n'échouer que chez
    # le client, à l'étape 7, après la migration (incident du 6.65).
    planned = set(files)
    holes: list[tuple[str, str]] = []
    for rel, meta in files.items():
        if not rel.endswith(SOURCE_SUFFIXES_OF_BUILD):
            continue
        for spec in IMPORT_RE.findall(meta["content"]):
            target = resolve_local_import(rel, spec)
            if target is None:
                continue
            if target not in planned:
                holes.append((rel, spec))
    if holes:
        print("Installeur INCOMPLET : des imports pointent hors du payload")
        for rel, spec in holes[:40]:
            print(f"  {rel} → {spec}")
        return 1

    payload = {
        "format": "arena-quranic-installer/1",
        # V5-6.69 — la version du payload est celle du LOT, pas celle du gabarit
        # (le 6.65 s'annonçait « V5-BATCH-6.62 » dans son propre payload).
        "version": version,
        "files": files,
    }
    blob = base64.b64encode(
        zlib.compress(json.dumps(payload, ensure_ascii=False).encode("utf-8"), 9)
    ).decode("ascii")

    template = TEMPLATE.read_text(encoding="utf-8")
    # L'identité du script embarqué est celle du lot, pas celle du gabarit : deux
    # lots construits le même jour doivent porter deux noms différents.
    template = re.sub(r'^VERSION = "[^"]+"', f'VERSION = "{version}"', template, count=1, flags=re.M)
    # Les migrations listées par le gabarit sont filtrées sur le payload du lot.
    template = restrict_migrations(template, {
        rel.split("drizzle/", 1)[1] for rel in files if rel.startswith("drizzle/")
    })
    template = re.sub(r'^TITLE = "[^"]+"', f'TITLE = "{title}"', template, count=1, flags=re.M)
    if "__PAYLOAD_B64__" not in template:
        print("Le gabarit ne contient pas le marqueur __PAYLOAD_B64__")
        return 1
    # Découpe le payload en lignes courtes : certains éditeurs Windows n'aiment pas
    # les très longues lignes.
    chunks = [blob[i:i + 400] for i in range(0, len(blob), 400)]
    literal = '(\n    "' + '"\n    "'.join(chunks) + '"\n)'
    script = template.replace('"__PAYLOAD_B64__"', literal)
    out_path.write_text(script, encoding="utf-8", newline="\r\n")

    total = sum(meta["bytes"] for meta in files.values())
    print(
        f"{out_path.name} : {len(files)} fichiers embarqués, {total / 1024:.0f} Kio de sources, "
        f"script {out_path.stat().st_size / 1024:.0f} Kio"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
