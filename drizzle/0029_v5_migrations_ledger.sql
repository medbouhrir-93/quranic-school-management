-- V5-6.80 (P0-03) — Le journal des migrations appliquées.
--
-- CONSTAT, mesuré le 2026-12-04 par deux outils indépendants (`audit-678.js`
-- → `AUTO-LEDGER`, et la lecture directe de `information_schema.tables`) :
--
--     aucune table de journal de migrations n'existe dans la base.
--
-- Conséquence, et c'est ce qui la rend P0 : personne ne peut répondre à la seule
-- question qui compte avant une livraison — « cette base est-elle à l'état 0024
-- ou à l'état 0027 ? ». Le diagnostic du 6.76 l'a payé : l'application tournait
-- sur une base restée à 0024, `aq_users.session_version` n'existait pas, et
-- Ahl Al-Quran était en panne sans qu'aucun écran ne le dise. Six tables
-- `family*` manquaient, et la facturation famille ne pouvait pas fonctionner.
--
-- CE QUE CETTE MIGRATION FAIT — et seulement cela
-- -----------------------------------------------
-- Elle crée le registre, puis y consigne ce que l'on sait VRAIMENT. Elle ne
-- modifie aucune table d'école, aucune ligne de données, aucune contrainte.
--
-- Trois forces de preuve, et une colonne qui les nomme (`preuve`) :
--
--   'execution'    la ligne a été écrite par le moteur qui venait d'exécuter le
--                  fichier, à cet instant même. `verifie = true`.
--   'objet'        le fichier est antérieur au registre, mais son TÉMOIN est
--                  présent dans la base (une table, une colonne ou un index que
--                  ce fichier crée, et que le socle pré-V5 ne contenait pas).
--                  L'objet est là : `verifie = true`, la date reste inconnue.
--   'declaration'  le fichier ne crée aucun objet constatable (il ne fait que
--                  reprendre des contraintes ou des données). On le déclare
--                  appliqué, et `verifie = false` dit qu'on ne l'a pas constaté.
--                  Une ligne `declaration` ne prétend jamais être vérifiée : la
--                  contrainte `schema_migrations_verifie_check` l'interdit.
--
-- Ce que cela donne sur une base restée en 0024 (le cas réel) : les migrations
-- `0025`, `0026` et `0027` n'ont pas de témoin, donc ELLES N'ONT PAS DE LIGNE.
-- Le trou apparaît dans le registre au lieu d'être découvert six mois plus tard
-- par une colonne manquante.
--
-- LE NUMÉRO 0028 SAUTE, volontairement : il est réservé à la paie. Un numéro
-- qui n'a pas de fichier ne peut pas être appliqué par erreur.
--
-- La colonne `numero` est CALCULÉE à partir de `version` : deux colonnes ne
-- peuvent pas se contredire quand l'une dérive de l'autre.

create table if not exists schema_migrations (
  version text primary key,
  numero integer generated always as (nullif(regexp_replace(version, '\D.*$', ''), '')::integer) stored,
  nom text not null,
  source text not null default 'executeur',
  preuve text not null default 'execution',
  verifie boolean not null default true,
  applique_le timestamptz not null default now(),
  constraint schema_migrations_version_check check (version ~ '^[0-9]{4}_v5_[a-z0-9_]+\.sql$'),
  constraint schema_migrations_source_check check (source in ('executeur', 'installateur', 'rattrapage-0029')),
  constraint schema_migrations_preuve_check check (preuve in ('execution', 'objet', 'declaration')),
  -- Une ligne déclarée ne peut pas se dire vérifiée : c'est tout l'intérêt.
  constraint schema_migrations_verifie_check check (verifie = false or preuve in ('execution', 'objet'))
);

comment on table schema_migrations is
  'Journal des migrations V5 appliquées (V5-6.80, P0-03). Une ligne par fichier drizzle/000*.sql, avec la force de la preuve.';
comment on column schema_migrations.preuve is
  'execution = écrit par le moteur au moment de l''exécution ; objet = témoin présent dans la base ; declaration = aucun objet constatable.';
comment on column schema_migrations.verifie is
  'true si et seulement si l''effet a été constaté (exécution enregistrée, ou objet témoin présent).';
comment on column schema_migrations.numero is
  'Calculé depuis version — ne peut pas la contredire.';

-- ── Rattrapage : ce que le dépôt contient, et ce que la base montre ──────────
-- `cible` dépend de la nature du témoin :
--   table / index  → un nom d'objet résolu par to_regclass (schéma public)
--   colonne        → « table.colonne », cherché dans information_schema
--   null           → aucun objet constatable : déclaration seule
with temoins(version, objet, cible) as (
  values
    ('0001_v5_school_management.sql',              'table',   'teacher_replacements'),
    ('0002_v5_audit_conflicts.sql',                'colonne', 'teacher_replacements.overlap_override'),
    ('0003_v5_teacher_hours.sql',                  'index',   'teacher_attendance_correction_idx'),
    ('0004_v5_teacher_accounts.sql',               null,      null),
    ('0005_v5_studio_assessment.sql',              'table',   'studio_assessments'),
    ('0006_v5_replacement_legacy_unique.sql',      null,      null),
    ('0007_v5_tajweed_quizzes.sql',                'table',   'tajweed_quizzes'),
    ('0008_v5_replacement_active_rule.sql',        null,      null),
    ('0009_v5_attendance_justification.sql',       'table',   'attendance_justifications'),
    ('0010_v5_academic_years.sql',                 'table',   'academic_years'),
    ('0011_v5_quiz_formats_timer.sql',             'table',   'aq_quiz_sessions'),
    ('0012_v5_hifz_weekly_plan.sql',               'table',   'hifz_week_plans'),
    ('0013_v5_week_starts_on_friday.sql',          'index',   'hifz_week_session_day_kind'),
    ('0014_v5_student_identity.sql',               'colonne', 'students.birth_date'),
    ('0015_v5_finance_entry_status.sql',           'colonne', 'school_other_income.status'),
    ('0016_v5_finance_documents.sql',              'table',   'school_finance_documents'),
    ('0017_v5_aq_attendance_justifications.sql',   'table',   'aq_attendance_justifications'),
    ('0018_v5_finance_cancellation.sql',           null,      null),
    ('0019_v5_payroll_paid_date.sql',              null,      null),
    ('0020_v5_recording_passage.sql',              'colonne', 'recordings.to_ayah'),
    ('0021_v5_cancellation_guard_strict.sql',      null,      null),
    ('0022_v5_cancellation_guard_enforced.sql',    null,      null),
    ('0023_v5_roles_permissions.sql',              'table',   'roles'),
    ('0024_v5_cancellation_guard_any_name.sql',    null,      null),
    ('0025_v5_identity_state.sql',                 'colonne', 'users.status'),
    ('0026_v5_families.sql',                       'table',   'families'),
    ('0027_v5_family_billing.sql',                 'table',   'family_discount_rules'),
    ('0029_v5_migrations_ledger.sql',              'table',   'schema_migrations')
),
constat as (
  select t.version,
         t.objet,
         case t.objet
           when 'table'   then to_regclass('public.' || t.cible) is not null
           when 'index'   then to_regclass('public.' || t.cible) is not null
           when 'colonne' then exists (
             select 1 from information_schema.columns c
              where c.table_schema = 'public'
                and c.table_name = split_part(t.cible, '.', 1)
                and c.column_name = split_part(t.cible, '.', 2))
           else true
         end as present
    from temoins t
)
insert into schema_migrations (version, nom, source, preuve, verifie)
select c.version,
       c.version,
       'rattrapage-0029',
       case when c.objet is null then 'declaration' else 'objet' end,
       case when c.objet is null then false else true end
  from constat c
 where c.present
   and not exists (select 1 from schema_migrations m where m.version = c.version);

-- Ce que le registre a trouvé, dit à haute voix dans le journal d'installation.
do $$
declare
  total integer;
  declares integer;
  constates integer;
  manquants text;
begin
  select count(*), count(*) filter (where preuve = 'declaration'), count(*) filter (where preuve = 'objet')
    into total, declares, constates
    from schema_migrations;

  raise notice 'V5-6.80 — journal des migrations : % ligne(s), dont % constatée(s) par un objet et % déclarée(s).',
    total, constates, declares;

  select string_agg(v, ', ' order by v) into manquants
    from (values
      ('0025_v5_identity_state.sql'), ('0026_v5_families.sql'), ('0027_v5_family_billing.sql')
    ) as attendu(v)
   where not exists (select 1 from schema_migrations m where m.version = attendu.v);

  if manquants is not null then
    raise warning 'V5-6.80 — migration(s) sans témoin dans cette base : %. Ce sont elles qui manquaient en 6.76 ; appliquez-les, ou vérifiez que leur absence est voulue.', manquants;
  end if;
end $$;
