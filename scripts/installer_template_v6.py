#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
ARENA QURANIC — Installateur V5 (lot 6) : évaluation de la récitation
(Quran Studio, les deux écoles).

FICHIER AUTONOME : toutes les sources et la migration SQL sont embarquées.
Aucune connexion Internet, aucune dépendance Python externe (stdlib uniquement).

Exemple (CMD, Windows) :
    py -3 "C:\\Projects\\Quranic-School-Archives\\install_v5_6.py" --pg-bin "C:\\Program Files\\PostgreSQL\\17\\bin"

Ce que fait le script, dans l'ordre :
  1. Vérifie la structure du projet et la compatibilité des fichiers.
  2. Sauvegarde les fichiers concernés ET la base PostgreSQL dans
     C:\\Projects\\Quranic-School-Archives (jamais dans le projet).
  3. Écrit uniquement les fichiers nécessaires (.env.local n'est jamais touché).
  4. Applique la migration 0005 de façon transactionnelle et répétable
     (deux tables ajoutées, aucune table existante modifiée).
  5. Vérifie la base (lecture seule) et confirme que les tables Studio et les
     takes existants sont intacts.
  6. Installe la dépendance de test si elle manque (vitest, dev uniquement).
  7. Lance tsc, ESLint (si configuré), next build, puis la suite de tests
     fonctionnels et de sécurité sur une base jetable.
  8. En cas d'échec : restaure les fichiers et, si demandé, le schéma.
  9. Écrit un rapport d'exécution et met à jour le manifeste de développement.

Aucun mot de passe n'est affiché : la connexion vient de .env.local
(variable DATABASE_URL) ou de PGPASSWORD déjà présent dans l'environnement.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import json
import os
import re
import posixpath
import shutil
import subprocess
import sys
import time
import zlib
from datetime import datetime
from pathlib import Path

# ---------------------------------------------------------------------------
# Métadonnées du lot
# ---------------------------------------------------------------------------
VERSION = "V5-BATCH-6.62"
TITLE = "Six registres repliés côté adultes"
PROJECT_DEFAULT = r"C:\Projects\Quranic-School-Management"
ARCHIVE_DEFAULT = r"C:\Projects\Quranic-School-Archives"
DB_DEFAULT = "quranic_school"

PAYLOAD_B64 = "__PAYLOAD_B64__"

# V5-6.69 — nombre de fichiers par invocation d'ESLint (ligne de commande Windows).
ESLINT_BATCH = 20

# Extensions de code source (fermeture des imports, contrôle avant écriture).
SOURCE_SUFFIXES = (".ts", ".tsx", ".js", ".jsx", ".mjs")

# Ordre d'application. Le lot 2 réapplique 0001 (idempotent) pour qu'une machine
# qui aurait sauté le lot 1 arrive malgré tout dans un état correct.
MIGRATIONS_UP = [
    "drizzle/0005_v5_studio_assessment.sql",
    # 0006 doit passer APRÈS : elle retire les règles d'unicité héritées sur
    # teacher_replacements (incident de recette du 2026-11-25), y compris quand
    # 0001 a recréé son index lors d'une réinstallation.
    "drizzle/0006_v5_replacement_legacy_unique.sql",
    # Lot 4.1 : cinq tables ADDITIVES pour les questionnaires. Aucune table
    # existante n'est touchée, et la migration est rejouable.
    "drizzle/0007_v5_tajweed_quizzes.sql",
    # V5-6.3 : réconciliation par INTENTION de la règle « un remplacement actif ».
    # Doit passer en dernier : elle vérifie elle-même qu'il ne reste rien.
    "drizzle/0008_v5_replacement_active_rule.sql",
    # V5-6.16 : une table ADDITIVE pour les justifications d'absence. Aucune
    # colonne existante n'est touchée : `attendance` garde ses statuts.
    "drizzle/0009_v5_attendance_justification.sql",
    # V5-6.17 : deux tables ADDITIVES (années + inscriptions). Aucune table
    # existante n'est touchée : ni `students`, ni l'historique.
    "drizzle/0010_v5_academic_years.sql",
    # V5-6.18 : deux nouveaux formats de question, une colonne de paires, la
    # durée d'examen et la session chronométrée. Migration MODIFICATIVE, donc
    # bornée : colonnes nullables, contraintes rétablies à l'identique ailleurs.
    "drizzle/0011_v5_quiz_formats_timer.sql",
    # V5-6.20 : deux tables ADDITIVES pour la semaine de Hifz / Muraja'a.
    "drizzle/0012_v5_hifz_weekly_plan.sql",
    # V5-6.21 : réalignement des semaines sur le vendredi. Aucune structure
    # modifiée : uniquement les données déjà saisies.
    "drizzle/0013_v5_week_starts_on_friday.sql",
    # V5-6.24 : trois colonnes NULLABLES sur students (naissance, tuteur,
    # téléphone). Aucune ligne réécrite, aucun défaut, aucune contrainte retirée.
    "drizzle/0014_v5_student_identity.sql",
    # V5-6.34 : statut + date de règlement sur les dépenses et les autres
    # recettes. ADDITIVE : trois colonnes par table, avec un défaut ; les lignes
    # déjà saisies deviennent « réglées », aucune n'est réécrite.
    "drizzle/0015_v5_finance_entry_status.sql",
    # V5-6.37 : une table ADDITIVE pour les justificatifs (facture, reçu, capture).
    # Les octets vivent en base : une école sauvegarde sa base, pas un dossier.
    "drizzle/0016_v5_finance_documents.sql",
    # V5-6.38 : une table ADDITIVE pour les justifications d'absence de la seconde
    # école. Rien n'est touché au registre : c'est la décision qui l'écrit.
    "drizzle/0017_v5_aq_attendance_justifications.sql",
    # V5-6.39 : annulation d'une écriture (colonnes + garde-fous), sans jamais
    # supprimer de ligne. ADDITIVE.
    "drizzle/0018_v5_finance_cancellation.sql",
    # V5-6.43 : « une paie payée a une date » — la contrainte du client est
    # assouplie pour qu'une écriture ANNULÉE puisse garder sa date de règlement.
    # Ne supprime ni ligne ni colonne ; rejouable.
    "drizzle/0019_v5_payroll_paid_date.sql",
    # V5-6.46 : un enregistrement peut couvrir un PASSAGE (sourate entière ou
    # plusieurs ayahs). ADDITIVE : une colonne `to_ayah`, aucune ligne touchée.
    "drizzle/0020_v5_recording_passage.sql",
    # V5-6.47 : le garde-fou d'annulation est VÉRIFIÉ. 0018 ne crée sa contrainte
    # que « si ce nom n'existe pas » ; une base qui en porte une version plus
    # faible gardait donc un garde-fou de façade. 0021 la remplace.
    "drizzle/0021_v5_cancellation_guard_strict.sql",
    # V5-6.51 — 0021 comparait la définition trouvée à la règle canonique ; sur la
    # base du client, le garde-fou manquait encore. 0022 dépose et recrée la
    # contrainte sans condition, puis vérifie. Aucune forme d'origine ne survit.
    "drizzle/0022_v5_cancellation_guard_enforced.sql",
    # V5-6.65 : les rôles et leurs droits deviennent des données. ADDITIVE : deux
    # tables neuves, sept lignes semées en `configured = false`. Personne ne change
    # de droits en installant — la plateforme applique ses défauts, comme avant.
    "drizzle/0023_v5_roles_permissions.sql",
    # V5-6.70 — Le garde-fou d'annulation est réaffirmé QUEL QUE SOIT LE NOM sous
    # lequel une contrainte d'annulation existe sur la base. 0018, 0021 et 0022
    # raisonnaient toutes sur `<table>_cancellation_check` : une contrainte
    # d'annulation portant un autre nom leur échappait, et c'est l'état dans
    # lequel le client a encore vu le test du garde-fou échouer. 0024 retire ces
    # contraintes concurrentes puis repose la règle canonique et en vérifie la
    # définition. Aucune ligne, aucun montant n'est modifié.
    "drizzle/0024_v5_cancellation_guard_any_name.sql",
    # V5-6.74 — L'état de compte, la version de session et l'identifiant unique
    # insensible à la casse. Additive : toutes les lignes existantes deviennent
    # `active`, aucune session n'est invalidée.
    "drizzle/0025_v5_identity_state.sql",
    # V5-6.75 — Les familles : trois tables, une colonne nullable, et un
    # remplissage qui donne une famille aux fratries déjà inscrites.
    "drizzle/0026_v5_families.sql",
    # V5-6.76 — Les remises, les gestes et la trace des fusions. Aucune table
    # existante n'est modifiée : le relevé est un calcul, pas une copie.
    "drizzle/0027_v5_family_billing.sql",
]
# Sonde d'existence : si les deux tables existent DÉJÀ avant l'installation, la
# migration était donc appliquée et son script "down" ne doit pas être joué en cas
# d'échec — sinon on supprimerait des évaluations que l'école possédait déjà.
MIGRATION_PROBES = {
    # La sonde répond « déjà appliquée ? » : l'état visé par 0006 est *zéro* règle
    # héritée, donc on renvoie '1' quand il ne reste rien (dans ce cas un échec
    # ultérieur ne doit pas jouer le script "down").
    "drizzle/0006_v5_replacement_legacy_unique.sql":
        "select case when count(*) = 0 then '1' else '0' end from pg_index i join pg_class c on c.oid = i.indexrelid "
        "where i.indrelid = 'public.teacher_replacements'::regclass and i.indisunique "
        "and i.indisprimary = false and coalesce((select array_agg(a.attname) "
        "from unnest(i.indkey::int2[]) as k(attnum) join pg_attribute a "
        "on a.attrelid = i.indrelid and a.attnum = k.attnum "
        "where k.attnum > 0 and a.attname <> 'status'), '{}')::text[] <@ "
        "ARRAY['group_id','school','substitute_user_id']::text[]",
    "drizzle/0008_v5_replacement_active_rule.sql":
        "select case when count(*) = 0 then '1' else '0' end from pg_index i "
        "join pg_class t on t.oid = i.indrelid "
        "join pg_namespace n on n.oid = t.relnamespace "
        "where t.relname = 'teacher_replacements' and t.relkind in ('r','p') "
        "and n.nspname not in ('pg_catalog','information_schema') "
        "and i.indisunique and i.indisprimary = false "
        "and (select array_agg(a.attname::text) from unnest(i.indkey::int2[]) with ordinality as k(attnum, ord) "
        "join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum "
        "where k.attnum > 0 and k.ord <= i.indnkeyatts) @> ARRAY['group_id','substitute_user_id']::text[] "
        "and not ((select array_agg(a.attname::text) from unnest(i.indkey::int2[]) with ordinality as k(attnum, ord) "
        "join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum "
        "where k.attnum > 0 and k.ord <= i.indnkeyatts) @> ARRAY['starts_at','ends_at']::text[])",
    "drizzle/0007_v5_tajweed_quizzes.sql":
        "select case when to_regclass('public.tajweed_quiz_items') is not null "
        "and to_regclass('public.tajweed_quizzes') is not null "
        "and to_regclass('public.tajweed_quiz_items_link') is not null "
        "and to_regclass('public.tajweed_quiz_assignments') is not null "
        "and to_regclass('public.aq_quiz_attempts') is not null then '1' else '0' end",
    "drizzle/0009_v5_attendance_justification.sql":
        "select case when to_regclass('public.attendance_justifications') is not null then '1' else '0' end",
    "drizzle/0010_v5_academic_years.sql":
        "select case when to_regclass('public.academic_years') is not null "
        "and to_regclass('public.student_enrollments') is not null then '1' else '0' end",
    "drizzle/0011_v5_quiz_formats_timer.sql":
        "select case when to_regclass('public.aq_quiz_sessions') is not null "
        "and exists (select 1 from information_schema.columns where table_schema='public' "
        "and table_name='tajweed_quiz_items' and column_name='pairs') then '1' else '0' end",
    "drizzle/0012_v5_hifz_weekly_plan.sql":
        "select case when to_regclass('public.hifz_week_plans') is not null "
        "and to_regclass('public.hifz_week_sessions') is not null then '1' else '0' end",
    # La sonde vérifie l'ANCRAGE, pas l'existence : une semaine restée sur un
    # samedi signifie que le réalignement n'a pas eu lieu.
    # Sonde d'existence : les trois colonnes sont là, et la contrainte de
    # vraisemblance sur la date aussi.
    "drizzle/0014_v5_student_identity.sql":
        "select case when exists (select 1 from information_schema.columns where table_schema='public' "
        "and table_name='students' and column_name='birth_date') "
        "and exists (select 1 from information_schema.columns where table_schema='public' "
        "and table_name='students' and column_name='guardian_name') "
        "and exists (select 1 from information_schema.columns where table_schema='public' "
        "and table_name='students' and column_name='guardian_phone') then '1' else '0' end",
    "drizzle/0015_v5_finance_entry_status.sql":
        "select case when exists (select 1 from information_schema.columns where table_schema='public' "
        "and table_name='expenses' and column_name='status') "
        "and exists (select 1 from information_schema.columns where table_schema='public' "
        "and table_name='school_other_income' and column_name='settled_at') then '1' else '0' end",
    "drizzle/0016_v5_finance_documents.sql":
        "select case when to_regclass('public.school_finance_documents') is not null then '1' else '0' end",
    "drizzle/0017_v5_aq_attendance_justifications.sql":
        "select case when to_regclass('public.aq_attendance_justifications') is not null then '1' else '0' end",
    "drizzle/0018_v5_finance_cancellation.sql":
        "select case when exists (select 1 from information_schema.columns where table_schema='public' "
        "and table_name='expenses' and column_name='cancel_reason') "
        "and exists (select 1 from information_schema.columns where table_schema='public' "
        "and table_name='payments' and column_name='status_before_cancel') then '1' else '0' end",
    # 0019 n'a d'effet visible que si la base porte une contrainte de date :
    # la sonde répond « déjà appliquée » quand aucune contrainte stricte ne
    # subsiste (donc, sur une base sans contrainte, elle ne joue jamais son down).
    "drizzle/0019_v5_payroll_paid_date.sql":
        "select case when exists (select 1 from pg_constraint where conname like '%paid_date' "
        "and pg_get_constraintdef(oid) ilike '%status = ''paid'') then '0' else '1' end",
    # 0020 : la colonne existe déjà → l'installation n'a rien ajouté, son `down`
    # ne doit pas être joué en cas d'échec ultérieur.
    "drizzle/0020_v5_recording_passage.sql":
        "select case when exists (select 1 from information_schema.columns where table_schema='public' "
        "and table_name='recordings' and column_name='to_ayah') then '1' else '0' end",
    # 0021 : « déjà appliquée » seulement si CHAQUE contrainte d'annulation porte
    # la règle complète. Attention : une contrainte de façade peut parler de
    # `btrim(cancel_reason)` sans jamais lier le motif au statut — c'est
    # précisément l'état du client. La sonde exige donc les trois marqueurs de la
    # règle canonique, sinon elle répond « pas encore appliquée » et 0021 répare.
    # 0022 est volontairement TOUJOURS rejouée ('0') : elle est la réparation
    # elle-même, elle coûte quelques millisecondes, et c'est précisément l'avoir
    # sautée sur la foi d'une sonde qui a coûté deux livraisons rouges.
    "drizzle/0022_v5_cancellation_guard_enforced.sql": "select '0'",
    # 0024 est rejouée elle aussi, TOUJOURS : c'est la réparation qui rattrape
    # une contrainte concurrente. Une sonde ne peut pas prouver l'absence d'une
    # forme qu'elle n'imagine pas — c'est exactement l'erreur qui a coûté trois
    # livraisons. La migration est idempotente et ne coûte que quelques
    # millisecondes.
    "drizzle/0024_v5_cancellation_guard_any_name.sql": "select '0'",
    # 0025 est rejouée elle aussi : `add column if not exists` et l'index ne sont
    # posés que s'ils manquent. Une sonde « déjà appliquée » priverait la base
    # d'une colonne ajoutée par un lot ultérieur sur la même table.
    "drizzle/0025_v5_identity_state.sql": "select '0'",
    # 0026 est rejouée : `create table if not exists`, `add column if not exists`
    # et un remplissage qui ne retouche jamais une famille existante.
    "drizzle/0026_v5_families.sql": "select '0'",
    "drizzle/0027_v5_family_billing.sql": "select '0'",
    # 0023 : « déjà appliquée » seulement si les DEUX tables existent. La sonde
    # décide du droit de jouer le script "down" en cas d'échec ultérieur : si les
    # tables étaient là avant, on ne les retire pas — les droits de l'école y
    # vivent désormais.
    "drizzle/0023_v5_roles_permissions.sql":
        "select case when to_regclass('public.roles') is not null "
        "and to_regclass('public.role_permissions') is not null then '1' else '0' end",
    "drizzle/0021_v5_cancellation_guard_strict.sql":
        "select case when count(*) filter (where "
        "pg_get_constraintdef(oid) not ilike '%cancelled_by IS NOT NULL%' "
        "or pg_get_constraintdef(oid) not ilike '%btrim(cancel_reason)%' "
        "or pg_get_constraintdef(oid) not ilike '%status_before_cancel IS NULL%' "
        "or pg_get_constraintdef(oid) not ilike '%cancelled%' "
        ") = 0 then '1' else '0' end from pg_constraint where conname like '%_cancellation_check'",
    "drizzle/0013_v5_week_starts_on_friday.sql":
        "select case when to_regclass('public.hifz_week_plans') is null then '0' "
        "else (select case when count(*) = 0 then '1' else '0' end from public.hifz_week_plans "
        "where extract(dow from week_start) <> 5) end",
    "drizzle/0005_v5_studio_assessment.sql":
        "select case when to_regclass('public.studio_assessments') is not null "
        "and to_regclass('public.studio_assessment_findings') is not null then '1' else '0' end",
}

# ---------------------------------------------------------------------------
# Inventaire des migrations que le HARNAIS DE TESTS rejoue
# ---------------------------------------------------------------------------
# tests/integration/global-setup.ts rejoue TOUS les fichiers drizzle/000*_v5_*.sql
# présents dans le dépôt, dans l'ordre alphabétique — pas seulement ceux du lot.
# Un fichier laissé par un lot précédent et qui recrée une règle que ce lot
# supprime fait donc échouer les tests alors que la vraie base est parfaitement
# saine (incident de recette du 2026-11-25 : 409 attendu 201 sur
# teacher_replacement_active_unique). La vérification SQL, elle, interroge la
# vraie base : elle ne pouvait pas voir ce fichier. On l'inventorie ici, on le
# nomme dans le journal, et on le met hors service après sauvegarde.
HARNESS_MIGRATION_RE = re.compile(r"^\d{4}_v5_.*\.sql$")
KNOWN_V5_MIGRATIONS = {
    "0001_v5_school_management.sql",
    "0002_v5_audit_conflicts.sql",
    "0003_v5_teacher_hours.sql",
    "0004_v5_teacher_accounts.sql",
    "0005_v5_studio_assessment.sql",
    "0006_v5_replacement_legacy_unique.sql",
    "0007_v5_tajweed_quizzes.sql",
    "0008_v5_replacement_active_rule.sql",
    "0009_v5_attendance_justification.sql",
    "0010_v5_academic_years.sql",
    "0011_v5_quiz_formats_timer.sql",
    "0012_v5_hifz_weekly_plan.sql",
    "0013_v5_week_starts_on_friday.sql",
    "0014_v5_student_identity.sql",
    "0015_v5_finance_entry_status.sql",
    "0016_v5_finance_documents.sql",
    "0017_v5_aq_attendance_justifications.sql",
    "0018_v5_finance_cancellation.sql",
    "0019_v5_payroll_paid_date.sql",
    "0020_v5_recording_passage.sql",
    "0021_v5_cancellation_guard_strict.sql",
    "0022_v5_cancellation_guard_enforced.sql",
    "0023_v5_roles_permissions.sql",
    "0024_v5_cancellation_guard_any_name.sql",
    "0025_v5_identity_state.sql",
    "0026_v5_families.sql",
    "0027_v5_family_billing.sql",
}
# Objets dont la recréation par un fichier hors lot est la cause connue de
# l'échec : on les nomme dans le journal plutôt que de dire « un fichier ».
LEGACY_RULE_MARKERS = (
    "teacher_replacement_active_unique",
    "teacher_replacements_unique",
)

# Documents remplacés par un lot plus récent : on ne les laisse PAS derrière soi.
# Le nom « banque-140-items » affirmait un nombre d'items devenu faux — un
# document périmé dans le dossier de l'école est plus dangereux qu'un document
# absent. Ils sont sauvegardés puis mis hors service, jamais effacés net.
OBSOLETE_FILES = [
    # V5-6.55 — Ce fichier ne contenait plus qu'un composant mort (`FinanceView`,
    # rendu par personne) et un reçu, déplacé depuis dans
    # `src/components/finance/receipt-modal.tsx`. Chez le client, il doit
    # disparaître : un composant mort sur le disque est du code qu'on croit vivant.
    # V5-6.58 — Quatre écrans remplacés depuis longtemps, et jamais retirés : deux
    # pages de connexion (le portail les a remplacées), deux tableaux de bord
    # financiers (الشؤون المالية les a remplacés). Aucun n'était importé.
    "src/components/login-experience.tsx",
    "src/components/ahl-alquran/aq-login.tsx",
    "src/components/finance/finance-kpi-grid.tsx",
    "src/components/finance/aq-finance-overview.tsx",
    "src/components/views/finance.tsx",
    "docs/lot4/banque-140-items.html",
    "docs/lot4/banque-140-items.csv",
    "docs/lot4/banque-140-items.json",
]

# Annulation en ordre inverse.
MIGRATIONS_DOWN = [
    "drizzle/0027_v5_family_billing.down.sql",
    "drizzle/0026_v5_families.down.sql",
    "drizzle/0025_v5_identity_state.down.sql",
    "drizzle/0024_v5_cancellation_guard_any_name.down.sql",
    "drizzle/0023_v5_roles_permissions.down.sql",
    "drizzle/0021_v5_cancellation_guard_strict.down.sql",
    "drizzle/0022_v5_cancellation_guard_enforced.down.sql",
    "drizzle/0020_v5_recording_passage.down.sql",
    "drizzle/0019_v5_payroll_paid_date.down.sql",
    "drizzle/0018_v5_finance_cancellation.down.sql",
    "drizzle/0017_v5_aq_attendance_justifications.down.sql",
    "drizzle/0016_v5_finance_documents.down.sql",
    "drizzle/0015_v5_finance_entry_status.down.sql",
    "drizzle/0014_v5_student_identity.down.sql",
    "drizzle/0013_v5_week_starts_on_friday.down.sql",
    "drizzle/0012_v5_hifz_weekly_plan.down.sql",
    "drizzle/0011_v5_quiz_formats_timer.down.sql",
    "drizzle/0010_v5_academic_years.down.sql",
    "drizzle/0009_v5_attendance_justification.down.sql",
    "drizzle/0008_v5_replacement_active_rule.down.sql",
    "drizzle/0007_v5_tajweed_quizzes.down.sql",
    "drizzle/0006_v5_replacement_legacy_unique.down.sql",
    "drizzle/0005_v5_studio_assessment.down.sql",
]


# ---------------------------------------------------------------------------
# Utilitaires
# ---------------------------------------------------------------------------
def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str | None:
    if not path.is_file():
        return None
    return sha256_bytes(path.read_bytes())


def load_payload() -> dict:
    raw = zlib.decompress(base64.b64decode(PAYLOAD_B64.encode("ascii")))
    return json.loads(raw.decode("utf-8"))


class Reporter:
    """Console output that never crashes on a legacy Windows code page."""

    def __init__(self) -> None:
        self.lines: list[str] = []

    def _emit(self, text: str) -> None:
        self.lines.append(text)
        try:
            print(text)
        except UnicodeEncodeError:
            enc = sys.stdout.encoding or "cp1252"
            print(text.encode(enc, "replace").decode(enc, "replace"))

    def section(self, title: str) -> None:
        self._emit("")
        self._emit("=" * 72)
        self._emit(f" {title}")
        self._emit("=" * 72)

    def info(self, text: str) -> None:
        self._emit(f"  {text}")

    def ok(self, text: str) -> None:
        self._emit(f"  [OK]    {text}")

    def warn(self, text: str) -> None:
        self._emit(f"  [ATTN]  {text}")

    def fail(self, text: str) -> None:
        self._emit(f"  [ECHEC] {text}")


def run(cmd: list[str], cwd: Path | None = None, env: dict | None = None,
        timeout: int | None = None, capture: bool = True) -> tuple[int, str]:
    """Run a command, returning (returncode, combined output)."""
    merged = os.environ.copy()
    if env:
        merged.update({k: v for k, v in env.items() if v is not None})
    try:
        proc = subprocess.run(
            cmd,
            cwd=str(cwd) if cwd else None,
            env=merged,
            stdout=subprocess.PIPE if capture else None,
            stderr=subprocess.STDOUT if capture else None,
            timeout=timeout,
            text=True,
            encoding="utf-8",
            errors="replace",
            shell=False,
        )
        return proc.returncode, (proc.stdout or "")
    except FileNotFoundError:
        return 127, f"commande introuvable : {cmd[0]}"
    except subprocess.TimeoutExpired:
        return 124, f"délai dépassé : {' '.join(cmd)}"


def tail(text: str, limit: int = 4000) -> str:
    text = (text or "").strip()
    return text if len(text) <= limit else "…\n" + text[-limit:]


# ---------------------------------------------------------------------------
# Environnement : .env.local, outils PostgreSQL, Node
# ---------------------------------------------------------------------------
def read_env_local(project: Path) -> dict[str, str]:
    """Lit .env.local SANS jamais le modifier."""
    values: dict[str, str] = {}
    for name in (".env.local", ".env"):
        path = project / name
        if not path.is_file():
            continue
        for line in path.read_text(encoding="utf-8", errors="replace").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            key, _, value = line.partition("=")
            key = key.strip()
            value = value.strip().strip('"').strip("'")
            values.setdefault(key, value)
    return values


def find_pg_tools(pg_bin: str | None) -> dict[str, str]:
    """Localise pg_dump / psql / pg_restore / createdb (Windows: .exe)."""
    candidates: list[Path] = []
    if pg_bin:
        candidates.append(Path(pg_bin))
    candidates += [
        Path(r"C:\Program Files\PostgreSQL\18\bin"),
        Path(r"C:\Program Files\PostgreSQL\17\bin"),
        Path(r"C:\Program Files\PostgreSQL\16\bin"),
    ]
    found: dict[str, str] = {}
    for tool in ("pg_dump", "psql", "pg_restore"):
        hit = shutil.which(tool) or shutil.which(tool + ".exe")
        if hit:
            found[tool] = hit
            continue
        for folder in candidates:
            for name in (tool + ".exe", tool):
                candidate = folder / name
                if candidate.is_file():
                    found[tool] = str(candidate)
                    break
            if tool in found:
                break
    return found


def url_with_database(url: str, database: str) -> str:
    """Remplace le nom de base dans une URL postgresql://…"""
    pattern = r"(postgres(?:ql)?://[^/]+)/([^/?]+)"
    if re.search(pattern, url):
        return re.sub(pattern, lambda m: f"{m.group(1)}/{database}", url, count=1)
    return url


def build_db_url(env: dict[str, str], pg_user: str | None, pg_host: str | None,
                 pg_port: str | None, db_name: str) -> str | None:
    configured = env.get("DATABASE_URL") or os.environ.get("DATABASE_URL")
    if configured:
        return url_with_database(configured, db_name)
    if pg_user and pg_host:
        port = pg_port or "5432"
        return f"postgresql://{pg_user}@{pg_host}:{port}/{db_name}"
    return None


# ---------------------------------------------------------------------------
# Compatibilité des fichiers
# ---------------------------------------------------------------------------
def analyse_files(project: Path, files: dict) -> list[dict]:
    plan = []
    for rel, meta in sorted(files.items()):
        path = project / rel.replace("/", os.sep)
        local = sha256_file(path)
        expected_original = meta.get("originalSha256")
        if local is None:
            state = "nouveau" if expected_original is None else "manquant"
        elif local == meta["sha256"]:
            state = "deja_a_jour"
        elif expected_original is None:
            # Fichier livré par un lot précédent (donc absent de l'instantané
            # d'origine) et remplacé par celui-ci : on le nomme, sinon la mise à
            # jour d'un écran déjà installé passerait pour un simple « identique ».
            state = "mis_a_jour"
        elif local != expected_original:
            state = "divergent"
        else:
            state = "identique"
        plan.append({"rel": rel, "path": path, "state": state, "local": local, "meta": meta})
    return plan


# ---------------------------------------------------------------------------
# Base de données
# ---------------------------------------------------------------------------
def audit_harness_migrations(project: Path) -> list[dict]:
    """Fichiers drizzle/000*_v5_*.sql que le harnais de tests exécutera sans que
    ce lot les livre. On les nomme, avec l'objet hérité qu'ils recréent s'il y
    en a un."""
    stray: list[dict] = []
    ddir = project / "drizzle"
    if not ddir.is_dir():
        return stray
    for path in sorted(ddir.iterdir()):
        if not path.is_file():
            continue
        if not HARNESS_MIGRATION_RE.match(path.name) or path.name.endswith(".down.sql"):
            continue
        if path.name in KNOWN_V5_MIGRATIONS:
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            text = ""
        stray.append({
            "path": path,
            "rel": f"drizzle/{path.name}",
            "markers": [m for m in LEGACY_RULE_MARKERS if m in text],
        })
    return stray


def psql(psql_path: str, url: str, args: list[str], timeout: int = 600) -> tuple[int, str]:
    return run([psql_path, url, *args], timeout=timeout)


def sanitize_baseline(path: Path) -> None:
    """Retire les méta-commandes psql (\\restrict, \\connect…) que node-postgres
    ne comprend pas. Le dump reste un SQL standard chargeable."""
    lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    kept = [
        line for line in lines
        if not line.startswith("\\") and "pg_catalog.set_config('search_path'" not in line
    ]
    path.write_text("\r\n".join(kept) + "\r\n", encoding="utf-8")


def constraints_report(url: str, psql_path: str) -> dict:
    """Contraintes CHECK des tables concernées : indispensable pour diagnostiquer
    un refus d'écriture lié au schéma existant du client."""
    sql = (
        "select conrelid::regclass::text || ' :: ' || conname || ' :: ' || pg_get_constraintdef(oid) "
        "from pg_constraint where contype = 'c' and conrelid in ("
        "'public.teacher_attendance'::regclass, 'public.teacher_payroll'::regclass, "
        "'public.aq_attendance'::regclass, 'public.teacher_replacements'::regclass, "
        "'public.school_audit_log'::regclass) order by 1"
    )
    rc, out = psql(psql_path, url, ["-t", "-A", "-c", sql], timeout=120)
    if rc != 0:
        return {"error": f"code {rc}"}
    return {"checks": [line for line in (out or "").splitlines() if line.strip()]}


def vitest_summary(output: str) -> str:
    """Extrait « 103/103 tests, 8 fichiers » de la sortie vitest.

    Le rapport doit prouver ce qui a réellement tourné : on relit les lignes de
    synthèse de vitest au lieu d'afficher un simple [OK]."""
    if not output:
        return ""
    files_line = ""
    tests_line = ""
    for line in output.splitlines():
        stripped = line.strip().replace("\x1b", "")
        stripped = " ".join(stripped.split())
        if stripped.startswith("Test Files") and not files_line:
            files_line = stripped
        elif stripped.startswith("Tests") and not tests_line:
            tests_line = stripped
    parts = []
    if tests_line:
        parts.append(tests_line.split("Tests", 1)[1].strip())
    if files_line:
        parts.append(files_line.split("Test Files", 1)[1].strip())
    return " · ".join(parts)


IMPORT_SPEC_RE = re.compile(r'(?:\bfrom\s+|\bimport\s*\()\s*["\']([^"\']+)["\']')


def unresolved_imports(project: Path, plan: list[dict]) -> list[tuple[str, str]]:
    """V5-6.69 — Les fichiers livrés appellent-ils des fichiers absents ?

    L'incident du 6.65 : le lot embarquait `school-admin.tsx` (liste historique,
    version du jour) qui importait le `RoleManager` né au 6.66. TypeScript
    refusait l'installation, mais seulement à l'étape 7 — après 345 fichiers
    écrits et les migrations appliquées, donc après une restauration complète.

    On répond à la question AVANT d'écrire quoi que ce soit : pour chaque fichier
    du plan, chaque import local (`@/…`, `./…`, `../…`) doit exister dans le
    projet ou dans le plan. Sinon, on s'arrête et on nomme les fichiers manquants.
    """
    planned = {item["rel"] for item in plan}
    missing: list[tuple[str, str]] = []
    seen: set[tuple[str, str]] = set()
    for item in plan:
        rel = item["rel"]
        if not rel.endswith(SOURCE_SUFFIXES):
            continue
        # Le contenu LIVRÉ (pas celui du disque) : c'est lui qui sera écrit.
        text = (item.get("meta") or {}).get("content")
        if text is None:
            try:
                text = item["path"].read_text(encoding="utf-8")
            except (OSError, UnicodeDecodeError):
                continue
        top = rel.split("/")[0]
        for spec in IMPORT_SPEC_RE.findall(text):
            if spec.startswith("@/"):
                base = "src/" + spec[2:]
            elif spec.startswith(("./", "../")):
                parts: list[str] = []
                for part in (posixpath.normpath(posixpath.join(posixpath.dirname(rel), spec))).split("/"):
                    if part and part != ".":
                        parts.append(part)
                base = "/".join(parts)
            else:
                continue
            found = False
            for candidate in (base, base + ".ts", base + ".tsx", base + ".js", base + ".jsx",
                              base + ".mjs", base + "/index.ts", base + "/index.tsx", base + "/index.js"):
                if candidate in planned or (project / candidate).is_file():
                    found = True
                    break
            if not found and (rel, spec) not in seen:
                seen.add((rel, spec))
                missing.append((rel, spec))
    return missing


def verify_sql(url: str, psql_path: str) -> dict:
    checks = {
        "studio_assessments": "select coalesce(to_regclass('public.studio_assessments')::text,'MANQUANT')",
        "studio_assessment_findings": "select coalesce(to_regclass('public.studio_assessment_findings')::text,'MANQUANT')",
        "colonnes_evaluation": ("select count(*) from information_schema.columns where table_schema='public' "
                                "and table_name='studio_assessments' and column_name in "
                                "('id','school','take_id','student_user_id','engine','engine_version','segment',"
                                "'flags','metrics','payload','status','reviewed_by','reviewed_at','review_note',"
                                "'created_at','updated_at')"),
        "colonnes_constats": ("select count(*) from information_schema.columns where table_schema='public' "
                              "and table_name='studio_assessment_findings' and column_name in "
                              "('id','assessment_id','kind','rule','rule_variant','ayah_number','word_index',"
                              "'expected','received','evidence','confidence','verdict','start_ms','end_ms',"
                              "'decision','decided_by','decided_at','note','created_at')"),
        "index_unicite_take": ("select coalesce(max(indexname),'MANQUANT') from pg_indexes where schemaname='public' "
                               "and indexname='studio_assessment_take_unique'"),
        "index_eleve": ("select coalesce(max(indexname),'MANQUANT') from pg_indexes where schemaname='public' "
                        "and indexname='studio_assessment_student_idx'"),
        "index_constats": ("select coalesce(max(indexname),'MANQUANT') from pg_indexes where schemaname='public' "
                           "and indexname='studio_finding_assessment_idx'"),
        "contraintes_domaine": ("select count(*) from pg_constraint where conname in "
                                "('studio_assessments_school_check','studio_assessments_segment_check',"
                                "'studio_assessments_status_check','studio_finding_evidence_check',"
                                "'studio_finding_decision_check','studio_finding_confidence_range')"),
        # V5-6.1 : aucune règle d'unicité héritée ne doit subsister sur les
        # remplacements, sinon une deuxième fenêtre légitime est refusée (409).
        "regles_unicite_heritees": ("select count(*) from pg_index i join pg_class c on c.oid = i.indexrelid "
                                    # V5-6.72 — `regclass` échouait quand la table n'existait pas
                                    # encore (base neuve, jamais passée par le module des
                                    # remplacements) : l'installation se croyait en échec et
                                    # annulait tout. `to_regclass` rend NULL, donc zéro règle.
                                    "where i.indrelid = to_regclass('public.teacher_replacements') "
                                    "and i.indisunique and i.indisprimary = false "
                                    "and coalesce((select array_agg(a.attname) from unnest(i.indkey::int2[]) as k(attnum) "
                                    "join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum "
                                    "where k.attnum > 0 and a.attname <> 'status'), '{}')::text[] <@ "
                                    "ARRAY['group_id','school','substitute_user_id']::text[]"),
        # V5-6.3 : sonde SÉMANTIQUE (la 0006 raisonnait sur une liste de colonnes,
        # et sa sonde avait le même angle mort : d'où « 0 règle » alors qu'une
        # règle bloquait encore l'API).
        "regles_unicite_semantique": ("select count(*) from pg_index i "
                                      "join pg_class t on t.oid = i.indrelid "
                                      "join pg_namespace n on n.oid = t.relnamespace "
                                      "where t.relname = 'teacher_replacements' and t.relkind in ('r','p') "
                                      "and n.nspname not in ('pg_catalog','information_schema') "
                                      "and i.indisunique and i.indisprimary = false "
                                      "and (select array_agg(a.attname::text) from unnest(i.indkey::int2[]) with ordinality as k(attnum, ord) "
                                      "join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum "
                                      "where k.attnum > 0 and k.ord <= i.indnkeyatts) @> ARRAY['group_id','substitute_user_id']::text[] "
                                      "and not ((select array_agg(a.attname::text) from unnest(i.indkey::int2[]) with ordinality as k(attnum, ord) "
                                      "join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum "
                                      "where k.attnum > 0 and k.ord <= i.indnkeyatts) @> ARRAY['starts_at','ends_at']::text[])"),
        # Inventaire lisible de tout ce qui est UNIQUE sur la table, tous schémas :
        # c'est la ligne qui permettra de nommer l'objet fautif dans le journal.
        "objets_uniques_remplacements": ("select coalesce(string_agg(n.nspname || '.' || pg_get_indexdef(i.indexrelid), ' | '), 'aucun') "
                                         "from pg_index i "
                                         "join pg_class t on t.oid = i.indrelid "
                                         "join pg_namespace n on n.oid = t.relnamespace "
                                         "where t.relname = 'teacher_replacements' "
                                         "and n.nspname not in ('pg_catalog','information_schema') "
                                         "and i.indisunique"),
        # Où vit réellement la table ? (le client peut avoir plusieurs schémas)
        "schemas_remplacements": ("select coalesce(string_agg(n.nspname, ', ' order by n.nspname), 'aucun') "
                                  "from pg_class t join pg_namespace n on n.oid = t.relnamespace "
                                  "where t.relname = 'teacher_replacements' and t.relkind in ('r','p') "
                                  "and n.nspname not in ('pg_catalog','information_schema')"),
        # V5-6.72 — Même cause : sur une base neuve, la table n'existe pas. Une
        # sous-requête sur une table absente échoue **au moment de l'analyse**,
        # même dans une branche jamais prise ; il faut donc une requête construite
        # à l'exécution (`query_to_xml`), seule forme qui ne tombe pas avant.
        "remplacements_actifs": (
            "select case when to_regclass('public.teacher_replacements') is null then '0' "
            "else (xpath('/row/c/text()', query_to_xml("
            "\'select count(*) as c from teacher_replacements where status = ''active''\', "
            "false, true, '')))[1]::text end"),
        # Lot 4.1 : les cinq tables de questionnaires, leurs colonnes clés et
        # leurs contraintes de domaine. Aucune table existante n'est inspectée
        # ici : le lot est purement additif.
        "tables_questionnaires": ("select count(*) from (values "
                                  "(to_regclass('public.tajweed_quiz_items')),"
                                  "(to_regclass('public.tajweed_quizzes')),"
                                  "(to_regclass('public.tajweed_quiz_items_link')),"
                                  "(to_regclass('public.tajweed_quiz_assignments')),"
                                  "(to_regclass('public.aq_quiz_attempts'))) as t(v) "
                                  "where v is not null"),
        "colonnes_banque": ("select count(*) from information_schema.columns where table_schema='public' "
                            "and table_name='tajweed_quiz_items' and column_name in "
                            "('id','school','segment','format','rule','variant','prompt','options',"
                            "'correct_index','answer_text','evidence','status','approved_by','published_by','signature')"),
        "contraintes_questionnaires": ("select count(*) from pg_constraint where conname in "
                                       "('tajweed_quiz_items_school_check','tajweed_quiz_items_segment_check',"
                                       "'tajweed_quiz_items_format_check','tajweed_quiz_items_status_check',"
                                       "'tajweed_quiz_items_evidence_check','tajweed_quiz_items_difficulty_check',"
                                       "'tajweed_quizzes_status_check','aq_quiz_attempts_status_check')"),
        "index_signature_banque": ("select coalesce(max(indexname),'MANQUANT') from pg_indexes "
                                   "where schemaname='public' and indexname='tajweed_quiz_item_signature_unique'"),
        # V5-6.16 : la table des justifications et ses deux index (dont l'unicité
        # partielle « une seule demande en attente par absence »).
        "table_justifications": ("select case when to_regclass('public.attendance_justifications') is not null then '1' else '0' end"),
        "index_justifications": ("select count(*) from pg_indexes where schemaname='public' and indexname in "
                                 "('attendance_justifications_student_idx','attendance_justification_pending_unique')"),
        # V5-6.24 : les trois colonnes d'identité, leurs deux contraintes de
        # vraisemblance, et le nombre d'élèves dont la naissance est connue.
        "colonnes_identite": ("select count(*) from information_schema.columns where table_schema='public' "
                              "and table_name='students' and column_name in ('birth_date','guardian_name','guardian_phone')"),
        # V5-6.65 : les deux tables des rôles, et les sept rôles semés. Le compte
        # porte sur `roles` : une école qui a configuré ses droits garde ses sept
        # lignes, elle en change seulement le contenu.
        # V5-6.70 — Le garde-fou d'annulation, mesuré sur les SIX tables et sans
        # supposer son nom : on compte (a) les tables qui portent la règle
        # canonique complète, (b) les contraintes d'annulation CONCURRENTES qui ne
        # la portent pas. C'est la mesure qui manquait au client : 0022 vérifiait
        # la définition d'un nom, pas la présence effective d'une règle.
        "garde_fous_annulation": ("select count(*) from (values ('payments'),('aq_tuition_payments'),"
                                  "('teacher_payroll'),('expenses'),('aq_school_expenses'),('school_other_income')) as v(t) "
                                  "where exists (select 1 from pg_constraint c where c.conrelid = to_regclass('public.' || v.t) "
                                  "and c.contype = 'c' and c.conname = v.t || '_cancellation_check' "
                                  "and pg_get_constraintdef(c.oid) ilike '%cancelled_by IS NOT NULL%' "
                                  "and pg_get_constraintdef(c.oid) ilike '%btrim(cancel_reason)%' "
                                  "and pg_get_constraintdef(c.oid) ilike '%status_before_cancel IS NULL%')"),
        "garde_fous_concurrents": ("select count(*) from pg_constraint c where c.contype = 'c' "
                                   "and c.conrelid in (select to_regclass('public.' || t) from (values ('payments'),"
                                   "('aq_tuition_payments'),('teacher_payroll'),('expenses'),('aq_school_expenses'),"
                                   "('school_other_income')) as v(t)) "
                                   "and (pg_get_constraintdef(c.oid) ilike '%cancel_reason%' "
                                   "or pg_get_constraintdef(c.oid) ilike '%cancelled_by%' "
                                   "or pg_get_constraintdef(c.oid) ilike '%status_before_cancel%') "
                                   "and not (pg_get_constraintdef(c.oid) ilike '%cancelled_by IS NOT NULL%' "
                                   "and pg_get_constraintdef(c.oid) ilike '%btrim(cancel_reason)%' "
                                   "and pg_get_constraintdef(c.oid) ilike '%status_before_cancel IS NULL%')"),
        "tables_roles": ("select count(*) from information_schema.tables where table_schema='public' "
                         "and table_name in ('roles','role_permissions')"),
        "roles_lignes": "select count(*) from roles",
        "contraintes_identite": ("select count(*) from pg_constraint where conname in "
                                 "('students_birth_date_sane','students_guardian_phone_sane')"),
        "naissances_connues": "select count(*) from students where birth_date is not null",
        # V5-6.20 : la semaine de Hifz existe, avec ses contraintes et ses index.
        "ancrage_semaine": ("select case when to_regclass('public.hifz_week_plans') is null then '0' "
                            "else (select count(*) from public.hifz_week_plans where extract(dow from week_start) <> 5) end"),
        "tables_plan_hebdo": ("select count(*) from information_schema.tables where table_schema='public' "
                              "and table_name in ('hifz_week_plans','hifz_week_sessions')"),
        "index_plan_hebdo": ("select count(*) from pg_indexes where schemaname='public' "
                             "and tablename in ('hifz_week_plans','hifz_week_sessions')"),
        "contraintes_plan_hebdo": ("select count(*) from pg_constraint where contype='c' "
                                   "and conrelid in ('public.hifz_week_plans'::regclass, 'public.hifz_week_sessions'::regclass)"),
        # V5-6.18 : les deux formats ajoutés sont réellement autorisés par la
        # contrainte, et la session d'examen existe.
        "formats_questionnaires": ("select count(*) from pg_constraint where conname = 'tajweed_quiz_items_format_check' "
                                   "and pg_get_constraintdef(oid) like '%true_false%' and pg_get_constraintdef(oid) like '%matching%'"),
        "table_session_examen": ("select case when to_regclass('public.aq_quiz_sessions') is not null then '1' else '0' end"),
        "colonnes_chronometre": ("select count(*) from information_schema.columns where table_schema='public' "
                                 "and ((table_name='tajweed_quizzes' and column_name='time_limit_seconds') "
                                 "or (table_name='aq_quiz_attempts' and column_name in ('duration_seconds','timed_out')))"),
        # V5-6.17 : les deux tables de l'année scolaire, et l'invariant « une seule
        # année active » porté par un index unique partiel.
        "tables_annee_scolaire": ("select count(*) from (values "
                                  "(to_regclass('public.academic_years')),"
                                  "(to_regclass('public.student_enrollments'))) as t(v) where v is not null"),
        "index_annee_scolaire": ("select count(*) from pg_indexes where schemaname='public' and indexname in "
                                 "('academic_years_one_active','academic_years_school_label_unique',"
                                 "'student_enrollments_student_year_unique','student_enrollments_year_idx')"),
        "annees_actives": "select count(*) from academic_years where status = 'active'",
        # Informatif : une école qui n'a pas encore ouvert les questionnaires a 0 item.
        "items_questionnaires": "select count(*) from tajweed_quiz_items",
        # Informatif : rien ne doit avoir disparu côté Studio.
        "takes_otrojah": "select count(*) from ot_studio_takes",
        "takes_ahl": "select count(*) from aq_studio_takes",
        "evaluations_existantes": "select count(*) from studio_assessments",
    }
    results = {}
    for key, sql in checks.items():
        rc, out = psql(psql_path, url, ["-t", "-A", "-c", sql], timeout=120)
        results[key] = (out or "").strip() if rc == 0 else f"ERREUR ({rc})"
    return results


def migration_missing(project: Path, url: str, psql_path: str) -> list[str]:
    """V5-6.70 — Les migrations du lot dont la sonde dit « pas encore appliquée ».

    Sert au seul cas qui compte ici : les fichiers sont à jour, la base ne l'est
    pas, et l'installeur doit le dire au lieu de répondre « rien à faire ».
    """
    manquantes: list[str] = []
    for migration, probe in MIGRATION_PROBES.items():
        if probe.strip().endswith("'0'"):
            continue  # toujours rejouée : ce n'est pas une absence, c'est un choix
        if not (project / migration.replace("/", os.sep)).is_file():
            continue
        rc, out = psql(psql_path, url, ["-t", "-A", "-c", probe], timeout=120)
        if rc == 0 and (out or "").strip() in ("", "0"):
            manquantes.append(migration)
    return manquantes


def verify_ok(results: dict) -> bool:
    for key, value in results.items():
        if value == "MANQUANT" or value.startswith("ERREUR"):
            return False
        if key == "colonnes_evaluation" and value != "16":
            return False
        if key == "colonnes_constats" and value != "19":
            return False
        if key == "contraintes_domaine" and value != "6":
            return False
        if key == "regles_unicite_heritees" and value != "0":
            return False
        if key == "regles_unicite_semantique" and value != "0":
            return False
        if key == "tables_questionnaires" and value != "5":
            return False
        if key == "colonnes_banque" and value != "15":
            return False
        if key == "contraintes_questionnaires" and value != "8":
            return False
        if key == "table_justifications" and value != "1":
            return False
        if key == "index_justifications" and value != "2":
            return False
        if key == "tables_annee_scolaire" and value != "2":
            return False
        if key == "index_annee_scolaire" and value != "4":
            return False
        if key == "annees_actives" and int(value or "0") > 1:
            return False
        if key == "ancrage_semaine" and value != "0":
            return False
        if key == "tables_plan_hebdo" and int(value or "0") != 2:
            return False
        if key == "index_plan_hebdo" and int(value or "0") < 4:
            return False
        if key == "contraintes_plan_hebdo" and int(value or "0") < 9:
            return False
        if key == "formats_questionnaires" and value != "1":
            return False
        if key == "table_session_examen" and value != "1":
            return False
        if key == "colonnes_chronometre" and value != "3":
            return False
        if key == "colonnes_identite" and value != "3":
            return False
        if key == "contraintes_identite" and value != "2":
            return False
        # Les six tables portent la règle, et aucune forme concurrente ne
        # subsiste : c'est la vérification que l'école peut lire dans son journal.
        if key == "garde_fous_annulation" and int(value or "0") != 6:
            return False
        if key == "garde_fous_concurrents" and int(value or "0") != 0:
            return False
        if key == "tables_roles" and value != "2":
            return False
        # Sept rôles semés (4 pour Otrojah, 3 pour Ahl Al-Quran). Un compte plus
        # grand est légitime — on exige le minimum, pas l'égalité.
        if key == "roles_lignes" and int(value or "0") < 7:
            return False
    return True


# ---------------------------------------------------------------------------
# Programme principal
# ---------------------------------------------------------------------------
def verify_installation(rep: Reporter, project: Path, plan: list[dict], args) -> int:
    """V5-6.36 — Que manque-t-il exactement sur cette machine ?

    Répond à la seule question utile quand un écran casse après une installation :
    *le code installé et la base sont-ils d'accord ?* On nomme les fichiers
    absents, les fichiers différents, et l'état de chaque migration connue.
    Aucune écriture, aucune migration : on mesure, on ne répare pas.
    """
    rep.section("Vérification de l'installation (aucune modification)")
    labels = {
        "deja_a_jour": "à jour",
        "identique": "à jour",
        "nouveau": "ABSENT (fichier neuf du lot)",
        "manquant": "ABSENT (fichier attendu)",
        "mis_a_jour": "d'une version précédente",
        "divergent": "modifié localement",
    }
    order = ["nouveau", "manquant", "mis_a_jour", "divergent"]
    problems = [item for item in plan if item["state"] in order]
    ok_count = sum(1 for item in plan if item["state"] not in order)

    rep.info(f"{ok_count} fichier(s) conforme(s) sur {len(plan)}.")
    if problems:
        rep.warn(f"{len(problems)} fichier(s) ne sont pas dans l'état attendu :")
        for state in order:
            group = [item["rel"] for item in problems if item["state"] == state]
            if not group:
                continue
            rep.info(f"  {labels[state]} :")
            for rel in group:
                rep.info(f"    - {rel}")
    else:
        rep.ok("Tous les fichiers de ce lot sont présents et conformes.")

    # --- base de données ---------------------------------------------------
    env_local = read_env_local(project)
    tools = find_pg_tools(args.pg_bin)
    db_url = build_db_url(env_local, env_local.get("PGUSER"), env_local.get("PGHOST"),
                          env_local.get("PGPORT"), args.db_name)
    missing_migrations: list[str] = []
    if "psql" not in tools or not db_url:
        rep.warn("État des migrations inconnu : psql introuvable ou DATABASE_URL absente.")
        rep.info('Ajoute --pg-bin "C:\\\\Program Files\\\\PostgreSQL\\\\18\\\\bin" si besoin.')
        unknown_db = True
    else:
        unknown_db = False
        rep.info("Migrations (lecture seule, information_schema) :")
        for rel, probe in sorted(MIGRATION_PROBES.items()):
            rc, out = psql(tools["psql"], db_url, ["-tA", "-c", probe], timeout=60)
            applied = rc == 0 and out.strip().endswith("1")
            if applied:
                rep.ok(f"  appliquée      {rel}")
            else:
                missing_migrations.append(rel)
                rep.warn(f"  NON appliquée  {rel}")

    # --- verdict -----------------------------------------------------------
    rep.section("Verdict")
    if problems or missing_migrations:
        rep.fail("L'installation n'est pas cohérente avec ce lot.")
        if missing_migrations:
            rep.info("Migrations à appliquer : " + ", ".join(Path(rel).name for rel in missing_migrations))
        rep.info("Pour réparer, sans rien supprimer :")
        rep.info(f'  python {Path(sys.argv[0]).name} --project "{project}" --repair --yes')
        return 3
    if unknown_db:
        rep.warn("Fichiers conformes ; état de la base non vérifié (voir ci-dessus).")
        return 0
    rep.ok("Installation cohérente : fichiers et base d'accord avec ce lot.")
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(
        description=f"Installateur {VERSION} — {TITLE}",
        formatter_class=argparse.RawDescriptionHelpFormatter,
    )
    parser.add_argument("--project", default=PROJECT_DEFAULT, help="dossier du projet local")
    parser.add_argument("--archive", default=ARCHIVE_DEFAULT, help="dossier des sauvegardes (hors projet)")
    parser.add_argument("--db-name", default=DB_DEFAULT, help="nom de la base PostgreSQL")
    parser.add_argument("--pg-bin", default=None, help=r"ex. C:\Program Files\PostgreSQL\18\bin")
    parser.add_argument("--skip-db-backup", action="store_true", help="ne pas sauvegarder la base (déconseillé)")
    parser.add_argument("--skip-tests", action="store_true", help="sauter vitest")
    parser.add_argument("--skip-build", action="store_true", help="sauter next build")
    parser.add_argument("--skip-migration", action="store_true", help="écrire les fichiers seulement")
    parser.add_argument("--dry-run", action="store_true", help="tout analyser sans rien modifier")
    parser.add_argument("--keep-stray-migrations", action="store_true",
                        help="laisser en place les migrations hors lot (les tests peuvent échouer)")
    parser.add_argument("--force", action="store_true", help="ignorer le contrôle de compatibilité")
    # V5-6.36 — deux modes nés d'une installation incohérente : des fichiers
    # écrits, deux fichiers neufs absents, et la migration 0015 non appliquée.
    # Le premier mesure, le second répare. Aucun des deux ne devine.
    parser.add_argument("--verify", action="store_true",
                        help="mesurer l'écart entre les fichiers installés et ce lot, puis sortir")
    parser.add_argument("--repair", action="store_true",
                        help="réparer : écrire les fichiers absents ou différents et appliquer les migrations")
    parser.add_argument("--yes", action="store_true", help="aucune question interactive")
    parser.add_argument("--no-restore", action="store_true", help="ne pas restaurer les fichiers en cas d'échec")
    parser.add_argument("--keep-schema-on-failure", action="store_true",
                        help="ne pas annuler la migration SQL en cas d'échec")
    parser.add_argument("--keep-on-failure", action="store_true",
                        help="laisser les fichiers installés en cas d'échec (diagnostic)")
    # V5-6.37 — un cache de build périmé fait échouer `next build` en accusant un
    # export qui existe pourtant : Turbopack réutilise son graphe de modules d'avant
    # l'installation. C'est très probablement ce qui a produit « Can't resolve
    # '@/lib/finance-entry' » alors que le fichier venait d'être écrit.
    parser.add_argument("--keep-next-cache", action="store_true",
                        help="ne pas vider .next avant le build (déconseillé)")
    args = parser.parse_args()
    if args.repair:
        args.force = True

    rep = Reporter()
    started = time.time()
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    project = Path(args.project).expanduser()
    archive_root = Path(args.archive).expanduser()
    # Le dossier par défaut est un chemin Windows. Lancé ailleurs (recette, bac à
    # sable), il devenait un sous-dossier relatif DANS le projet : les sauvegardes
    # se mélangeaient au code. On retombe alors sur `<projet>/../archives`.
    if not archive_root.is_absolute():
        fallback = Path(args.project).expanduser().resolve().parent / "archives"
        print(f"  [ATTN]    --archive « {archive_root} » n'est pas un chemin absolu ici : "
              f"utilisation de {fallback}")
        archive_root = fallback
    workdir = archive_root / f"{VERSION.lower().replace('-', '_')}_{stamp}"

    rep.section(f"{VERSION} — {TITLE}")
    rep.info(f"Projet      : {project}")
    rep.info(f"Archives    : {archive_root}")
    rep.info(f"Base        : {args.db_name}")
    rep.info(f"Python      : {sys.version.split()[0]}")

    # --- 1. Structure du projet --------------------------------------------
    rep.section("1/9 — Vérification de la structure du projet")
    required = ["package.json", "tsconfig.json", "src/db/schema.ts", "src/lib", "src/app"]
    missing = [item for item in required if not (project / item).exists()]
    if missing:
        rep.fail(f"Éléments manquants : {', '.join(missing)}")
        rep.info("Vérifie --project : le dossier doit contenir package.json et src/.")
        return 2
    rep.ok("Structure du projet reconnue")

    pkg = json.loads((project / "package.json").read_text(encoding="utf-8"))
    deps = {**pkg.get("dependencies", {}), **pkg.get("devDependencies", {})}
    rep.info(f"Next.js {deps.get('next', '?')} · React {deps.get('react', '?')} · "
             f"drizzle-orm {deps.get('drizzle-orm', '?')} · TypeScript {deps.get('typescript', '?')}")
    if "drizzle-orm" not in deps:
        rep.fail("drizzle-orm absent de package.json : mauvais dossier ?")
        return 2

    node = shutil.which("node") or shutil.which("node.exe")
    npm = shutil.which("npm") or shutil.which("npm.cmd")
    if not node or not npm:
        rep.fail("Node.js/npm introuvables dans le PATH.")
        return 2
    rc, node_version = run([node, "--version"])
    rep.info(f"Node {node_version.strip()} · npm {npm}")

    env_local = read_env_local(project)
    if env_local:
        rep.ok(f".env.local détecté ({len(env_local)} variable(s)) — il ne sera jamais modifié")
    else:
        rep.warn(".env.local introuvable : DATABASE_URL devra venir de l'environnement")

    # --- 2. Payload et compatibilité ---------------------------------------
    rep.section("2/9 — Contrôle de compatibilité des sources")
    payload = load_payload()
    files = payload["files"]
    plan = analyse_files(project, files)
    counts: dict[str, int] = {}
    for item in plan:
        counts[item["state"]] = counts.get(item["state"], 0) + 1
    rep.info(f"{len(plan)} fichier(s) : " + ", ".join(f"{k}={v}" for k, v in sorted(counts.items())))

    if args.verify:
        return verify_installation(rep, project, plan, args)

    divergent = [item for item in plan if item["state"] == "divergent"]
    updated = [item for item in plan if item["state"] == "mis_a_jour"]
    missing_required = [item for item in plan if item["state"] == "manquant"]
    if updated:
        rep.info(f"{len(updated)} fichier(s) d'un lot précédent remplacé(s) par ce lot "
                 "(ancienne version sauvegardée) :")
        for item in updated:
            rep.info(f"    + {item['rel']}")
    if divergent:
        rep.warn(f"{len(divergent)} fichier(s) diffèrent de l'instantané fourni "
                 "(ta version locale est plus récente : elle sera sauvegardée puis remplacée)")
        for item in divergent[:15]:
            rep.info(f"    ~ {item['rel']}")
        if len(divergent) > 15:
            rep.info(f"    … et {len(divergent) - 15} autre(s)")
    if missing_required and not args.force:
        rep.fail(f"{len(missing_required)} fichier(s) attendus sont absents :")
        for item in missing_required[:15]:
            rep.info(f"    ! {item['rel']}")
        rep.info("Relance avec --force si tu acceptes de les créer.")
        return 3
    strays = audit_harness_migrations(project)
    if strays:
        rep.warn(f"{len(strays)} migration(s) hors lot que le harnais de tests va rejouer "
                 "(la vraie base, elle, ne les voit pas) :")
        for item in strays:
            if item["markers"]:
                rep.info(f"    ! {item['rel']} — recrée {', '.join(item['markers'])}, "
                         "que ce lot supprime")
            else:
                rep.info(f"    ! {item['rel']}")
        if args.keep_stray_migrations:
            rep.warn("--keep-stray-migrations : laissées en place, l'étape 8 peut échouer.")
        elif args.dry_run:
            rep.info("Elles seraient mises hors service (suffixe .hors-lot) après sauvegarde.")
        else:
            rep.info("Elles seront mises hors service (suffixe .hors-lot) après sauvegarde ; "
                     "le fichier d'origine reste lisible dans les archives.")
    rep.ok("Compatibilité acceptée")

    # V5-6.69 — Contrôle de complétude : un lot doit pouvoir compiler seul.
    trous = unresolved_imports(project, plan)
    if trous:
        rep.section("2bis — Contrôle de complétude du lot")
        rep.fail(f"{len(trous)} import(s) local(aux) sans fichier : le lot n'est pas complet.")
        for rel, spec in trous[:40]:
            rep.info(f"    {rel} → {spec}")
        if len(trous) > 40:
            rep.info(f"    … {len(trous) - 40} autre(s)")
        rep.info("Aucun fichier n'a été modifié. Signale ces lignes : un installeur")
        rep.info("doit embarquer tout ce que ses fichiers importent.")
        return 3
    rep.ok("Complétude vérifiée : chaque import local du lot trouve son fichier.")

    already = counts.get("deja_a_jour", 0)
    reparer = False
    if already == len(plan) and not args.force:
        rep.section("Installation déjà à jour — mais la base, elle ?")
        rep.ok("Tous les fichiers correspondent déjà à ce lot.")
        # V5-6.70 — « Fichiers à jour » ne veut pas dire « base saine ».
        #
        # C'est exactement ce que le client a vécu : il relançait l'installeur
        # pour réparer son garde-fou d'annulation, et l'installeur répondait
        # « rien à faire » sans même regarder la base. Les deux vérifications
        # ci-dessous sont donc faites AVANT de conclure, et elles ne coûtent
        # que deux requêtes.
        if not args.skip_db_backup:
            tools_j = find_pg_tools(args.pg_bin)
            url_j = build_db_url(env_local, env_local.get("PGUSER"), env_local.get("PGHOST"),
                                 env_local.get("PGPORT"), args.db_name)
            if "psql" not in tools_j or not url_j:
                rep.warn("Base non vérifiée (psql ou DATABASE_URL indisponible) : "
                         "rien n'est affirmé sur son état.")
            else:
                etat = verify_sql(url_j, tools_j["psql"])
                manquantes = migration_missing(project, url_j, tools_j["psql"])
                if verify_ok(etat) and not manquantes:
                    rep.ok("Base dans l'état attendu : garde-fous et migrations en place.")
                    rep.ok("Rien à faire.")
                    return 0
                rep.warn("La base n'est PAS dans l'état attendu : la réparation continue.")
                if manquantes:
                    rep.info("Migrations à appliquer : "
                             + ", ".join(Path(m).name for m in manquantes))
                for cle, valeur in etat.items():
                    if valeur == "MANQUANT" or str(valeur).startswith("ERREUR"):
                        rep.info(f"    vérification en échec : {cle} = {valeur}")
                # Les garde-fous mesurés, dits en clair : le client doit pouvoir
                # lire « 2 / 6 » et comprendre ce qui manque.
                for cle in ("garde_fous_annulation", "garde_fous_concurrents"):
                    if cle in etat:
                        rep.info(f"    {cle} = {etat[cle]}")
                rep.info("La réparation continue : les fichiers sont réécrits à l'identique et "
                         "les migrations de réparation (0022, 0024) sont rejouées.")
                # On NE sort PAS ici : c'est tout l'objet du correctif. Sortir
                # serait répondre « rien à faire » à une base qui a besoin d'être
                # réparée — exactement le comportement qui a laissé le client
                # avec un garde-fou absent.
                reparer = True
        else:
            rep.info("--skip-db-backup : la base n'est pas interrogée.")
            return 0

    if args.dry_run:
        rep.section("Mode --dry-run : aucune modification")
        for item in plan:
            rep.info(f"{item['state']:<14} {item['rel']}")
        return 0

    if not args.yes:
        answer = input("\nAppliquer ce lot ? Tape O puis Entrée (autre touche = annuler) : ").strip().lower()
        if answer not in ("o", "oui", "y", "yes"):
            rep.info("Annulé. Aucun fichier n'a été modifié.")
            return 0

    # --- 3. Sauvegardes (hors projet) --------------------------------------
    rep.section("3/9 — Sauvegarde des fichiers et de la base"
                + ("  (réparation : la base n'était pas dans l'état attendu)" if reparer else ""))
    files_backup = workdir / "files"
    db_backup = workdir / "db"
    workdir.mkdir(parents=True, exist_ok=True)
    files_backup.mkdir(parents=True, exist_ok=True)
    backups: list[dict] = []
    for item in plan:
        if item["path"].is_file():
            dest = files_backup / (item["rel"].replace("/", "__") + ".bak")
            shutil.copy2(item["path"], dest)
            backups.append({"rel": item["rel"], "backup": str(dest), "existed": True})
        else:
            backups.append({"rel": item["rel"], "backup": None, "existed": False})
    rep.ok(f"{sum(1 for b in backups if b['existed'])} fichier(s) sauvegardé(s) dans {files_backup}")

    tools = find_pg_tools(args.pg_bin)
    db_url = build_db_url(env_local, env_local.get("PGUSER"), env_local.get("PGHOST"),
                          env_local.get("PGPORT"), args.db_name)
    baseline_path = db_backup / "pre-v5-baseline.sql"
    dump_path = db_backup / "pre-v5.dump"
    migration_applied = False
    pre_existing: dict[str, bool] = {}

    if args.skip_db_backup:
        rep.warn("Sauvegarde de la base sautée (--skip-db-backup).")
    elif "pg_dump" not in tools or "psql" not in tools:
        rep.fail("pg_dump/psql introuvables : impossible de sauvegarder la base.")
        rep.info('Ajoute --pg-bin "C:\\Program Files\\PostgreSQL\\18\\bin" et relance.')
        return 4
    elif not db_url:
        rep.fail("DATABASE_URL introuvable dans .env.local : impossible de sauvegarder la base.")
        rep.info("Ajoute DATABASE_URL=postgresql://user:motdepasse@localhost:5432/quranic_school")
        return 4
    else:
        db_backup.mkdir(parents=True, exist_ok=True)
        rep.info("Export complet (format custom)…")
        rc, out = run([tools["pg_dump"], db_url, "-F", "c", "-f", str(dump_path)], timeout=1800)
        if rc != 0:
            rep.fail(f"pg_dump a échoué (code {rc}).")
            rep.info(tail(out, 1200))
            return 4
        rep.ok(f"Sauvegarde base : {dump_path} ({dump_path.stat().st_size // 1024} Kio)")

        rep.info("Schéma pré-V5 (base des tests)…")
        rc, out = run([tools["pg_dump"], db_url, "--schema-only", "--no-owner", "--no-privileges",
                       "--encoding=UTF8", "-f", str(baseline_path)], timeout=600)
        if rc != 0:
            rep.fail(f"pg_dump --schema-only a échoué (code {rc}).")
            rep.info(tail(out, 1200))
            return 4
        sanitize_baseline(baseline_path)
        rep.ok(f"Schéma pré-V5 : {baseline_path}")

    # --- 4. Écriture des fichiers ------------------------------------------
    rep.section("4/9 — Écriture des fichiers modifiés")
    written = 0
    try:
        for item in plan:
            target = item["path"]
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(item["meta"]["content"].encode("utf-8"))
            digest = sha256_file(target)
            if digest != item["meta"]["sha256"]:
                raise RuntimeError(f"checksum invalide après écriture : {item['rel']}")
            written += 1
        rep.ok(f"{written} fichier(s) écrit(s)")
    except Exception as exc:  # noqa: BLE001
        rep.fail(f"Échec d'écriture : {exc}")
        restore_files(rep, backups, project)
        return 5

    quarantined: list[dict] = []
    if strays and not args.keep_stray_migrations:
        qdir = workdir / "drizzle-hors-lot"
        qdir.mkdir(parents=True, exist_ok=True)
        for item in strays:
            dest = qdir / item["path"].name
            shutil.copy2(item["path"], dest)
            moved = item["path"].with_name(item["path"].name + ".hors-lot")
            item["path"].rename(moved)
            reason = (f" (elle recréait {', '.join(item['markers'])})" if item["markers"]
                      else " (le harnais de tests la rejouait à chaque fois)")
            quarantined.append({"rel": item["rel"], "movedTo": str(moved),
                                "backup": str(dest), "markers": item["markers"]})
            rep.ok(f"hors service : {item['rel']} → {moved.name}{reason}")
            rep.info(f"    copie intacte : {dest}")

    obsolete: list[dict] = []
    for rel in OBSOLETE_FILES:
        path = project / rel.replace("/", os.sep)
        if not path.is_file():
            continue
        try:
            dest = workdir / "fichiers-perimes"
            dest.mkdir(parents=True, exist_ok=True)
            copy_to = dest / path.name
            shutil.copy2(path, copy_to)
            retired = path.with_name(path.name + ".perime")
            path.rename(retired)
            obsolete.append({"rel": rel, "movedTo": str(retired), "backup": str(copy_to)})
            rep.ok(f"périmé, mis hors service : {rel} → {retired.name}")
            rep.info(f"    copie intacte : {copy_to}")
        except OSError as exc:
            rep.warn(f"document périmé non retiré ({rel}) : {exc}")

    # --- 5. Migration ------------------------------------------------------
    rep.section("5/9 — Migration de la base")
    migration_error = None
    # `constraints` est aussi utilisé par le rapport d'échec de migration :
    # il doit exister avant l'étape 5, même si la vérification n'a pas lieu.
    constraints: dict = {}

    if args.skip_migration:
        rep.warn("Migration sautée (--skip-migration).")
    elif "psql" not in tools or not db_url:
        migration_error = "psql ou DATABASE_URL indisponible"
        rep.fail(migration_error)
    else:
        # État AVANT migration : décide plus tard ce qui peut être annulé.
        for migration, probe in MIGRATION_PROBES.items():
            rc_p, out_p = psql(tools["psql"], db_url, ["-t", "-A", "-c", probe], timeout=120)
            if rc_p == 0:
                pre_existing[migration] = (out_p or "").strip() not in ("", "0")
        if pre_existing:
            already = [m.split("/")[-1] for m, present in pre_existing.items() if present]
            if already:
                rep.info("Déjà présents avant ce lot : " + ", ".join(already))

        applied_ok = []
        for migration in MIGRATIONS_UP:
            migration_file = project / migration.replace("/", os.sep)
            rc, out = psql(tools["psql"], db_url,
                           ["-v", "ON_ERROR_STOP=1", "-1", "-f", str(migration_file)], timeout=1800)
            if rc != 0:
                migration_error = f"psql code {rc} ({migration})"
                rep.fail(f"Migration {migration} échouée (code {rc}) — transaction annulée, base intacte.")
                rep.info(tail(out, 2000))
                break
            applied_ok.append(migration)
            rep.ok(f"{migration} appliquée (transactionnel, répétable)")
            for line in (out or "").splitlines():
                if "NOTICE" in line:
                    rep.info(f"  {line.strip()}")
        if not migration_error:
            migration_applied = True

    if migration_error:
        if not args.no_restore:
            rep.info("Restauration des fichiers…")
            restore_files(rep, backups, project)
        write_report(rep, workdir, args, plan, tools, baseline_path, dump_path, migration_applied,
                     checks=None, tests=None, build=None, tsc=None, eslint=None, started=started,
                     failure=migration_error, constraints=constraints)
        return 6

    # --- 6. Vérification ---------------------------------------------------
    rep.section("6/9 — Vérification de la base (lecture seule)")
    checks = {}
    if "psql" in tools and db_url:
        constraints = constraints_report(db_url, tools["psql"])
        checks = verify_sql(db_url, tools["psql"])
        for key, value in checks.items():
            (rep.ok if not (value in ("MANQUANT",) or value.startswith("ERREUR")) else rep.fail)(f"{key} = {value}")
        checks_ok = verify_ok(checks)
    else:
        checks_ok = True
        rep.warn("Vérification sautée (psql indisponible).")

    # --- 7. Dépendances, TypeScript, ESLint, build -------------------------
    rep.section("7/9 — Dépendances, TypeScript, ESLint, build")
    npm_env = {"DATABASE_URL": db_url} if db_url else None

    if not (project / "node_modules").is_dir():
        rep.info("node_modules absent : npm install…")
        rc, out = run([npm, "install", "--no-audit", "--no-fund"], cwd=project, timeout=1800)
        if rc != 0:
            rep.fail("npm install a échoué")
            rep.info(tail(out, 2000))
            return 7

    vitest_dir = project / "node_modules" / "vitest"
    if not vitest_dir.is_dir():
        rep.info("vitest manquant (dépendance de test) : installation…")
        rc, out = run([npm, "install", "-D", "vitest@^3", "--no-audit", "--no-fund"], cwd=project, timeout=1800)
        if rc != 0:
            rep.fail("installation de vitest impossible")
            rep.info(tail(out, 1500))
        else:
            rep.ok("vitest installé (dev uniquement)")

    rep.info("TypeScript (tsc --noEmit)…")
    rc_tsc, out_tsc = run([npm, "exec", "--", "tsc", "--noEmit"], cwd=project, timeout=1800)
    tsc = {"ok": rc_tsc == 0, "output": tail(out_tsc, 3000)}
    (rep.ok if tsc["ok"] else rep.fail)("tsc --noEmit")
    if not tsc["ok"]:
        rep.info(tsc["output"])

    eslint_cfg = any((project / name).exists() for name in
                     ("eslint.config.mjs", "eslint.config.js", "eslint.config.cjs", ".eslintrc.json", ".eslintrc.js"))
    eslint = {"ok": True, "skipped": True, "output": "", "global": ""}
    if not eslint_cfg:
        rep.warn("Aucune configuration ESLint trouvée : étape sautée.")
    else:
        # 1) Contrôle bloquant : uniquement les fichiers livrés par ce lot.
        lint_targets = [item["rel"] for item in plan if item["rel"].endswith((".ts", ".tsx"))]
        rep.info(f"ESLint sur les {len(lint_targets)} fichiers TypeScript du lot…")
        # V5-6.69 — Windows limite une ligne de commande à ~8191 caractères. Avec
        # 220 chemins, `eslint a.ts b.ts …` dépassait la limite et cmd.exe
        # répondait « The syntax of the command is incorrect » : l'installation
        # échouait au bilan alors que le dépôt était propre. On passe les fichiers
        # par paquets de vingt, et on n'annonce l'échec que si un paquet échoue.
        rc_esl, out_esl = 0, ""
        for start_lint in range(0, len(lint_targets), ESLINT_BATCH):
            batch = lint_targets[start_lint:start_lint + ESLINT_BATCH]
            rc_b, out_b = run([npm, "exec", "--", "eslint", *batch], cwd=project, timeout=2400)
            if rc_b != 0:
                rc_esl = rc_b
                out_esl = tail(out_b, 6000)
                break
        eslint = {"ok": rc_esl == 0, "skipped": False, "output": tail(out_esl, 6000), "global": ""}
        (rep.ok if eslint["ok"] else rep.fail)("eslint (fichiers du lot)")
        if not eslint["ok"]:
            rep.info(eslint["output"])

        # 2) Contrôle informatif : dépôt entier, avertissements compris.
        # V5-6.25 — le dépôt est désormais propre (0 erreur, 0 avertissement) avec
        # les versions verrouillées. On le mesure sans bloquer l'installation : le
        # client peut avoir ajouté ses propres fichiers, et ce n'est pas à un
        # installeur de les refuser.
        rc_all, out_all = run([npm, "exec", "--", "eslint", ".", "--max-warnings=0"], cwd=project, timeout=2400)
        summary_line = ""
        for line in (out_all or "").splitlines():
            if "problem" in line:
                summary_line = line.strip()
        eslint["global"] = summary_line or f"code {rc_all}"
        rep.info(f"ESLint dépôt complet (informatif) : {eslint['global']}")
        if rc_all == 0:
            rep.ok("eslint (dépôt complet) : aucun problème")
        else:
            # V5-6.28 — Un écart avec le dépôt livré ne s'explique plus par les
            # versions (ESLint 9 et 10, typescript-eslint 7 et 8 : 0 problème).
            # Donc les problèmes sont dans des fichiers que ce contrôle-ci ne voit
            # pas. On lance le diagnostic tout de suite et on imprime de quoi
            # comprendre, au lieu d'inviter le client à une enquête.
            rep.warn("eslint (dépôt complet) : des problèmes subsistent — diagnostic ci-dessous")
            # V5-6.30 — le diagnostic n'importe pas ESLint : si l'import échouait, il
            # n'imprimerait rien et il ne resterait qu'une ligne. Celui-ci exécute la
            # commande et lit sa sortie : il ne peut pas tomber en panne.
            rc_d, out_d = run([node, "scripts/lint-diagnostic.mjs", "--brief"], cwd=project, timeout=2400)
            if out_d and out_d.strip():
                for line_d in tail(out_d, 4000).splitlines():
                    if line_d.strip():
                        rep.info(line_d)
            else:
                rep.info("Le diagnostic n'a rien pu produire : voir `npm run lint:diagnostic`.")
            rep.info("Fichier complet : lint-diagnostic.txt (racine du projet) — aucun code source dedans.")

    build = {"ok": True, "skipped": bool(args.skip_build), "output": ""}
    if args.skip_build:
        rep.warn("next build sauté (--skip-build).")
    else:
        next_dir = project / ".next"
        if next_dir.exists() and not args.keep_next_cache:
            # `.next` est un artefact : il ne contient aucun travail de l'école.
            # Le garder après une mise à jour revient à compiler l'ancien code.
            shutil.rmtree(next_dir, ignore_errors=True)
            rep.info("Cache de build .next vidé (artefact régénéré, aucun fichier de l'école).")
        rep.info("Build de production (next build)…")
        rc_b, out_b = run([npm, "exec", "--", "next", "build"], cwd=project, env=npm_env, timeout=3600)
        build = {"ok": rc_b == 0, "skipped": False, "output": tail(out_b, 4000)}
        (rep.ok if build["ok"] else rep.fail)("next build")
        if not build["ok"]:
            rep.info(build["output"])

    # --- 8. Tests (base jetable) -------------------------------------------
    rep.section("8/9 — Tests fonctionnels et de sécurité")
    tests = {"ok": True, "skipped": True, "output": ""}
    if args.skip_tests:
        rep.warn("Tests sautés (--skip-tests).")
    elif not baseline_path.is_file():
        tests = {"ok": True, "skipped": True, "output": "baseline absente"}
        rep.warn("Tests sautés : schéma pré-V5 indisponible (--skip-db-backup ?).")
    else:
        scratch_db = f"{args.db_name}_v5_test"[:60]
        scratch_url = url_with_database(db_url, scratch_db) if db_url else None
        rep.info(f"Base jetable : {scratch_db}")
        rc_t, out_t = run(
            [npm, "exec", "--", "vitest", "run"],
            cwd=project,
            env={"DATABASE_URL": scratch_url, "BASELINE_SQL": str(baseline_path)},
            timeout=3600,
        )
        summary = vitest_summary(out_t)
        tests = {"ok": rc_t == 0, "skipped": False, "output": tail(out_t, 20000), "summary": summary}
        (rep.ok if tests["ok"] else rep.fail)(f"vitest run : {summary}" if summary else "vitest run")
        if not tests["ok"]:
            rep.info(tests["output"])
        # Les messages du harnais (règle héritée trouvée et retirée) sont la seule
        # trace qui distingue « la base est saine » de « un test l'a salie ».
        harness_lines = [line for line in (out_t or "").splitlines() if "[harness]" in line]
        if harness_lines:
            rep.info("Messages du harnais de test :")
            for line in harness_lines[:10]:
                rep.info(f"    {line.strip()}")
        if "psql" in tools and scratch_url:
            if not tests["ok"]:
                # En cas d'échec, on NOMME ce que contient la base de test au lieu
                # de la jeter : c'est la seule façon de distinguer « la base est
                # saine » (étape 6) de « la base de test ne l'est pas ».
                rc_u, out_u = psql(
                    tools["psql"], scratch_url,
                    ["-t", "-A", "-F", " | ", "-c",
                     "select c.relname, pg_get_indexdef(i.indexrelid) from pg_index i "
                     "join pg_class c on c.oid = i.indexrelid "
                     "where i.indrelid = 'public.teacher_replacements'::regclass and i.indisunique"],
                    timeout=120,
                )
                if rc_u == 0 and out_u.strip():
                    rep.info("Index uniques présents dans la base de test au moment de l'échec :")
                    for line in out_u.strip().splitlines()[:10]:
                        rep.info(f"    · {line.strip()}")
                rep.info(f"Base de test conservée pour diagnostic : {scratch_db}")
                rep.info("Fichiers du harnais utilisés : tests/integration/global-setup.ts, tests/setup-db.ts, vitest.config.ts")
            else:
                psql(tools["psql"], url_with_database(db_url, "postgres"),
                     ["-c", f'DROP DATABASE IF EXISTS "{scratch_db}" WITH (FORCE)'], timeout=120)

    # --- 9. Bilan ----------------------------------------------------------
    failures = []
    if not checks_ok:
        failures.append("vérification SQL")
    if not tsc["ok"]:
        failures.append("TypeScript")
    if not eslint["ok"]:
        failures.append("ESLint")
    if not build["ok"]:
        failures.append("next build")
    if not tests["ok"]:
        failures.append("tests")

    rep.section("9/9 — Bilan")
    if failures:
        rep.fail("Échecs : " + ", ".join(failures))
        # Ordre important : annuler le schéma tant que le script down existe encore.
        if migration_applied and not args.keep_schema_on_failure:
            if "psql" in tools and db_url:
                # Ordre inverse, et UNIQUEMENT pour les migrations que cette
                # installation a réellement créées. Une migration déjà appliquée
                # avant reste en place : ses tables contiennent des données
                # (historique d'audit, remplacements) que rien ne justifie de
                # détruire sur un simple échec de test.
                up_by_down = dict(zip(MIGRATIONS_DOWN, reversed(MIGRATIONS_UP)))
                for migration in MIGRATIONS_DOWN:
                    up_name = up_by_down.get(migration, "")
                    if pre_existing.get(up_name):
                        rep.info(f"{migration} conservée (déjà appliquée avant cette installation)")
                        continue
                    down_file = project / migration.replace("/", os.sep)
                    if not down_file.is_file():
                        rep.warn(f"{migration} introuvable — annulation partielle.")
                        continue
                    rc_d, out_d = psql(tools["psql"], db_url,
                                       ["-v", "ON_ERROR_STOP=1", "-1", "-f", str(down_file)], timeout=600)
                    (rep.ok if rc_d == 0 else rep.fail)(f"Annulation {migration} (code {rc_d})")
                    if rc_d != 0:
                        rep.info(tail(out_d, 1200))
            if dump_path.is_file():
                rep.info(f"Sauvegarde complète disponible : {dump_path}")
        if not args.no_restore and not args.keep_on_failure:
            rep.info("Restauration des fichiers d'origine…")
            restore_files(rep, backups, project)
            rep.ok("Fichiers restaurés")
        elif args.keep_on_failure:
            rep.warn("Fichiers laissés en place (--keep-on-failure) pour le diagnostic.")
        write_report(rep, workdir, args, plan, tools, baseline_path, dump_path, migration_applied,
                     checks, tests, build, tsc, eslint, started,
                     failure=", ".join(failures), constraints=constraints,
                     pre_existing=pre_existing)
        return 8

    rep.ok("Installation terminée sans échec")
    write_manifest(project, workdir, plan, migration_applied, tests, build, tsc, eslint, checks,
                   pre_existing=pre_existing, quarantined=quarantined)
    write_report(rep, workdir, args, plan, tools, baseline_path, dump_path, migration_applied,
                 checks, tests, build, tsc, eslint, started, failure=None, constraints=constraints,
                 pre_existing=pre_existing)

    rep.info("")
    rep.info("Démarrer l'application :  npm run dev   (http://localhost:3000)")
    rep.info(f"Sauvegardes           :  {workdir}")
    rep.info(f"Rapport               :  {workdir / 'RAPPORT-EXECUTION.md'}")
    return 0


def restore_files(rep: Reporter, backups: list[dict], project: Path) -> None:
    for item in backups:
        target = project / item["rel"].replace("/", os.sep)
        if item["existed"] and item["backup"]:
            shutil.copy2(item["backup"], target)
        elif not item["existed"] and target.is_file():
            target.unlink()  # fichier créé par ce lot : on retire notre ajout


def write_manifest(project: Path, workdir: Path, plan: list[dict], migration_applied: bool,
                   tests: dict, build: dict, tsc: dict, eslint: dict, checks: dict,
                   pre_existing: dict[str, bool] | None = None,
                   quarantined: list[dict] | None = None) -> None:
    manifest = {
        "installedVersion": VERSION,
        "installedAt": datetime.now().isoformat(timespec="seconds"),
        "title": TITLE,
        "archiveFolder": str(workdir),
        "modifiedFiles": [item["rel"] for item in plan],
        "newFiles": [item["rel"] for item in plan if item["state"] in ("nouveau", "manquant")],
        "migrations": list(MIGRATIONS_UP) if migration_applied else [],
        "checks": checks,
        "tests": {"ok": tests["ok"], "skipped": tests["skipped"], "summary": tests.get("summary", "")},
        "build": {"ok": build["ok"], "skipped": build["skipped"]},
        "typescript": tsc["ok"],
        "eslint": {"ok": eslint["ok"], "skipped": eslint.get("skipped", False)},
        "nextBatch": "V5 lot 4 — questionnaires de Tajwid adultes (banque de questions, sessions, correction, historique)",
        "preExistingMigrations": [m for m, present in (pre_existing or {}).items() if present],
        "strayMigrationsQuarantined": quarantined or [],
    }
    (project / "DEV-MANIFEST.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    md = [
        "# Manifeste de développement",
        "",
        f"- **Version installée** : {manifest['installedVersion']} — {manifest['title']}",
        f"- **Date** : {manifest['installedAt']}",
        f"- **Sauvegardes** : `{manifest['archiveFolder']}`",
        "",
        "## Migrations appliquées",
        *(f"- `{m}`" for m in manifest["migrations"]),
        "",
        "## Migrations hors lot neutralisées",
        *([f"- `{q['rel']}` → `{Path(q['movedTo']).name}` (recréait {', '.join(q['markers']) or 'un objet supprimé par ce lot'})"
           for q in (quarantined or [])] or ["- aucune"]),
        "",
        "## Fichiers modifiés / ajoutés",
        *(f"- `{rel}`" for rel in manifest["modifiedFiles"]),
        "",
        "## Vérifications",
        f"- TypeScript : {'OK' if tsc['ok'] else 'ÉCHEC'}",
        f"- ESLint : {'sauté' if eslint.get('skipped') else ('OK' if eslint['ok'] else 'ÉCHEC')}",
        f"- next build : {'sauté' if build['skipped'] else ('OK' if build['ok'] else 'ÉCHEC')}",
        f"- Tests : {'sautés' if tests['skipped'] else ('OK' if tests['ok'] else 'ÉCHEC')}"
        + (f" ({tests['summary']})" if tests.get('summary') else ""),
        "",
        "## Reste à faire / prochain lot",
        f"- {manifest['nextBatch']}",
        "",
    ]
    (project / "DEV-MANIFEST.md").write_text("\n".join(md), encoding="utf-8")


def write_report(rep: Reporter, workdir: Path, args, plan, tools, baseline_path, dump_path,
                 migration_applied: bool, checks, tests, build, tsc, eslint, started: float,
                 failure: str | None, constraints: dict | None = None,
                 pre_existing: dict[str, bool] | None = None) -> None:
    duration = int(time.time() - started)
    lines = [
        f"# Rapport d'exécution — {VERSION}",
        "",
        f"- Projet : `{args.project}`",
        f"- Base : `{args.db_name}`",
        f"- Démarré : {datetime.now().strftime('%Y-%m-%d %H:%M:%S')} · durée {duration}s",
        f"- Résultat : {'ÉCHEC — ' + failure if failure else 'SUCCÈS'}",
        "",
        "## Fichiers traités",
        "| Fichier | État |",
        "| --- | --- |",
        *(f"| `{item['rel']}` | {item['state']} |" for item in plan),
        "",
        "## Base de données",
        f"- Migration appliquée : {'oui' if migration_applied else 'non'}",
        f"- Sauvegarde complète : `{dump_path}`" if dump_path else "- Sauvegarde complète : aucune",
        f"- Schéma pré-V5 : `{baseline_path}`" if baseline_path else "- Schéma pré-V5 : aucun",
        *(
            ["- Déjà appliquées avant ce lot (conservées quoi qu'il arrive) : "
             + ", ".join(f"`{m}`" for m, present in pre_existing.items() if present)]
            if pre_existing and any(pre_existing.values()) else []
        ),
        "",
        "## Vérifications",
        f"- Checks SQL : {checks if checks else 'non exécutés'}",
        f"- TypeScript : {'OK' if tsc and tsc['ok'] else 'ÉCHEC' if tsc else 'non exécuté'}",
        f"- ESLint : {('sauté' if eslint.get('skipped') else ('OK' if eslint['ok'] else 'ÉCHEC')) if eslint else 'non exécuté'}",
        f"- Build : {('sauté' if build['skipped'] else ('OK' if build['ok'] else 'ÉCHEC')) if build else 'non exécuté'}",
        f"- Tests : {('sautés' if tests['skipped'] else ('OK' if tests['ok'] else 'ÉCHEC')) if tests else 'non exécutés'}"
        + (f" ({tests.get('summary')})" if tests and tests.get('summary') else ""),
        "",
        "## Contraintes CHECK présentes en base",
        "```",
        *((constraints or {}).get("checks") or ["(non collecté)"]),
        "```",
        "",
        "## Journal",
        "```",
        *rep.lines[-120:],
        "```",
        "",
    ]
    if tests and not tests["skipped"] and not tests["ok"]:
        lines += ["## Sortie des tests", "```", tests["output"], "```", ""]
    if build and not build["skipped"] and not build["ok"]:
        lines += ["## Sortie du build", "```", build["output"], "```", ""]
    (workdir / "RAPPORT-EXECUTION.md").write_text("\n".join(lines), encoding="utf-8")


if __name__ == "__main__":
    try:
        sys.exit(main())
    except KeyboardInterrupt:
        print("\nInterrompu par l'utilisateur.")
        sys.exit(130)
