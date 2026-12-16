-- V5-6.83 — Le programme de Tajwid passe en base (P1 du plan Tajweed).
--
-- CE QUE CE LOT CHANGE
--   Jusqu'ici le programme vivait dans `src/lib/tajweed-curriculum.ts` : quatre
--   niveaux, dix regles, et rien d'autre. Un enseignant ne pouvait pas changer
--   l'ordre, ajouter une lecon ou decider ce qu'une Halaqa travaille : il fallait
--   un developpeur et un redeploiement.
--
-- CE QUE CE LOT NE CHANGE PAS
--   * Aucune table existante n'est reecrite. Tout est `CREATE TABLE IF NOT EXISTS`.
--   * Aucun identifiant de regle n'est retire : `variant` reprend mot pour mot les
--     dix cles du moteur (`tabeei`, `muttasil`, `munfasil`, `lazim`,
--     `mushaddadah`, `ikhfa`, `idgham`, `iqlab`, `sughra`, `kubra`). Les acquis
--     des eleves sont calcules a partir des passations par `variant` : tant que
--     ces cles existent, aucun acquis n'est perdu ni reinterprete.
--   * Aucune note, aucune passation, aucune affectation n'est touchee.
--
-- RIWAYAH
--   `aq_tajweed_settings.riwayah` reste NULLABLE : NULL = non tranchee. L'ecole a
--   choisi Hafs ʿan ʿAsim (Tayyibat al-Nashr), mais la valeur n'est ecrite qu'une
--   fois validee par un enseignant qualifie (`riwayah_status = 'validee'`). Une
--   regle peut porter sa propre `riwayah` : tant qu'elle est NULL, elle vaut pour
--   toutes les traditions ; des qu'elle est renseignee, elle n'est servie qu'aux
--   eleves dont l'ecole suit cette tradition.
--
-- REVERSIBILITE : voir 0030_v5_tajweed_curriculum.down.sql. Aucune ligne d'une
-- table anterieure n'a ete modifiee, donc le retour arriere ne peut rien perdre
-- d'autre que le programme saisi dans les nouvelles tables.

-- ---------------------------------------------------------------------------
-- 1. Reglages de l'ecole : Riwayah, Tariq, politique de maitrise
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.aq_tajweed_settings (
    id                   integer PRIMARY KEY DEFAULT 1,
    school               text NOT NULL DEFAULT 'ahl-alquran',
    -- NULL = non tranchee. On ne suppose jamais une tradition.
    riwayah              text,
    tariq                text,
    riwayah_status       text NOT NULL DEFAULT 'non-decidee',
    riwayah_validee_par  integer REFERENCES public.aq_users(id) ON DELETE SET NULL,
    riwayah_validee_le   timestamptz,
    -- Politique de maitrise : la valeur d'origine (5 questions differentes, 80 %)
    -- devient un reglage. La changer ne recalcule aucun acquis passe.
    mastery_min_answers  integer NOT NULL DEFAULT 5,
    mastery_rate         integer NOT NULL DEFAULT 80,
    updated_at           timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT aq_tajweed_settings_single_row CHECK (id = 1),
    CONSTRAINT aq_tajweed_settings_riwayah_status_check
        CHECK (riwayah_status IN ('non-decidee', 'proposee', 'validee')),
    CONSTRAINT aq_tajweed_settings_mastery_min_answers_check
        CHECK (mastery_min_answers BETWEEN 1 AND 50),
    CONSTRAINT aq_tajweed_settings_mastery_rate_check
        CHECK (mastery_rate BETWEEN 1 AND 100),
    -- Une tradition non validee ne peut pas porter de valeur : c'est ce qui
    -- empeche un contenu specifique d'etre servi sans relecture humaine.
    CONSTRAINT aq_tajweed_settings_riwayah_requires_validation
        CHECK (riwayah IS NULL OR (riwayah_status = 'validee' AND riwayah_validee_par IS NOT NULL))
);

-- ---------------------------------------------------------------------------
-- 2. Categories du programme (منهج التجويد)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tajweed_categories (
    id          serial PRIMARY KEY,
    school      text NOT NULL DEFAULT 'ahl-alquran',
    slug        text NOT NULL,
    title       jsonb NOT NULL DEFAULT '{}'::jsonb,
    summary     jsonb NOT NULL DEFAULT '{}'::jsonb,
    position    integer NOT NULL DEFAULT 0,
    status      text NOT NULL DEFAULT 'draft',
    -- Une categorie propre a une tradition n'est servie qu'a cette tradition.
    riwayah     text,
    created_by  integer REFERENCES public.aq_users(id) ON DELETE SET NULL,
    updated_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT tajweed_categories_status_check
        CHECK (status IN ('draft', 'active', 'archived'))
);

CREATE UNIQUE INDEX IF NOT EXISTS tajweed_categories_school_slug_unique
    ON public.tajweed_categories (school, slug);
CREATE INDEX IF NOT EXISTS tajweed_categories_school_position_idx
    ON public.tajweed_categories (school, position);

-- ---------------------------------------------------------------------------
-- 3. Niveaux d'apprentissage (cinq niveaux, configurables)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tajweed_levels (
    id                  serial PRIMARY KEY,
    school              text NOT NULL DEFAULT 'ahl-alquran',
    slug                text NOT NULL,
    title               jsonb NOT NULL DEFAULT '{}'::jsonb,
    intent              jsonb NOT NULL DEFAULT '{}'::jsonb,
    position            integer NOT NULL DEFAULT 0,
    status              text NOT NULL DEFAULT 'draft',
    -- NULL = herite de aq_tajweed_settings. Un niveau peut exiger davantage.
    mastery_min_answers integer,
    mastery_rate        integer,
    created_by          integer REFERENCES public.aq_users(id) ON DELETE SET NULL,
    updated_at          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT tajweed_levels_status_check
        CHECK (status IN ('draft', 'active', 'archived')),
    CONSTRAINT tajweed_levels_mastery_min_answers_check
        CHECK (mastery_min_answers IS NULL OR mastery_min_answers BETWEEN 1 AND 50),
    CONSTRAINT tajweed_levels_mastery_rate_check
        CHECK (mastery_rate IS NULL OR mastery_rate BETWEEN 1 AND 100)
);

CREATE UNIQUE INDEX IF NOT EXISTS tajweed_levels_school_slug_unique
    ON public.tajweed_levels (school, slug);
CREATE INDEX IF NOT EXISTS tajweed_levels_school_position_idx
    ON public.tajweed_levels (school, position);

-- ---------------------------------------------------------------------------
-- 4. Regles et sous-regles
-- ---------------------------------------------------------------------------
-- `variant` EST l'identifiant du moteur de recitation : c'est la seule colonne
-- qui relie une regle aux items et aux passations deja en base. Elle ne doit
-- jamais etre renommee ; seule `title` est traduisible.
CREATE TABLE IF NOT EXISTS public.tajweed_rules (
    id          serial PRIMARY KEY,
    school      text NOT NULL DEFAULT 'ahl-alquran',
    category_id integer REFERENCES public.tajweed_categories(id) ON DELETE SET NULL,
    variant     text NOT NULL,
    title       jsonb NOT NULL DEFAULT '{}'::jsonb,
    definition  jsonb NOT NULL DEFAULT '{}'::jsonb,
    position    integer NOT NULL DEFAULT 0,
    status      text NOT NULL DEFAULT 'draft',
    riwayah     text,
    created_by  integer REFERENCES public.aq_users(id) ON DELETE SET NULL,
    updated_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT tajweed_rules_status_check
        CHECK (status IN ('draft', 'active', 'archived'))
);

CREATE UNIQUE INDEX IF NOT EXISTS tajweed_rules_school_variant_unique
    ON public.tajweed_rules (school, variant);
CREATE INDEX IF NOT EXISTS tajweed_rules_category_idx
    ON public.tajweed_rules (category_id, position);

-- ---------------------------------------------------------------------------
-- 5. Niveau <-> regle, et prerequis entre regles
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tajweed_level_rules (
    level_id integer NOT NULL REFERENCES public.tajweed_levels(id) ON DELETE CASCADE,
    rule_id  integer NOT NULL REFERENCES public.tajweed_rules(id) ON DELETE CASCADE,
    position integer NOT NULL DEFAULT 0,
    PRIMARY KEY (level_id, rule_id)
);

CREATE TABLE IF NOT EXISTS public.tajweed_rule_prerequisites (
    rule_id              integer NOT NULL REFERENCES public.tajweed_rules(id) ON DELETE CASCADE,
    prerequisite_rule_id integer NOT NULL REFERENCES public.tajweed_rules(id) ON DELETE CASCADE,
    PRIMARY KEY (rule_id, prerequisite_rule_id),
    CONSTRAINT tajweed_rule_prerequisites_not_self CHECK (rule_id <> prerequisite_rule_id)
);

-- ---------------------------------------------------------------------------
-- 6. Lecons (le contenu pedagogique attache a une regle)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tajweed_lessons (
    id               serial PRIMARY KEY,
    school           text NOT NULL DEFAULT 'ahl-alquran',
    rule_id          integer NOT NULL REFERENCES public.tajweed_rules(id) ON DELETE CASCADE,
    title            jsonb NOT NULL DEFAULT '{}'::jsonb,
    objectives       jsonb NOT NULL DEFAULT '[]'::jsonb,
    definition       jsonb NOT NULL DEFAULT '{}'::jsonb,
    conditions       jsonb NOT NULL DEFAULT '[]'::jsonb,
    letters          jsonb NOT NULL DEFAULT '[]'::jsonb,
    examples         jsonb NOT NULL DEFAULT '[]'::jsonb,
    common_mistakes  jsonb NOT NULL DEFAULT '[]'::jsonb,
    audio_ref        text,
    position         integer NOT NULL DEFAULT 0,
    status           text NOT NULL DEFAULT 'draft',
    riwayah          text,
    created_by       integer REFERENCES public.aq_users(id) ON DELETE SET NULL,
    updated_at       timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT tajweed_lessons_status_check
        CHECK (status IN ('draft', 'proposed', 'approved', 'archived'))
);

CREATE INDEX IF NOT EXISTS tajweed_lessons_rule_idx
    ON public.tajweed_lessons (rule_id, position);
CREATE INDEX IF NOT EXISTS tajweed_lessons_school_status_idx
    ON public.tajweed_lessons (school, status);

-- ---------------------------------------------------------------------------
-- 7. Placement individuel : l'historique, jamais une ecrasement
-- ---------------------------------------------------------------------------
-- Le niveau AFFECTE est ici. Le niveau CALCULE reste celui de `assessCurriculum`,
-- a partir des passations : les deux ne se confondent jamais (c'est la demande
-- explicite du client). On n'ecrase pas : on ajoute une ligne, et la ligne la plus
-- recente fait foi.
CREATE TABLE IF NOT EXISTS public.tajweed_student_levels (
    id          serial PRIMARY KEY,
    school      text NOT NULL DEFAULT 'ahl-alquran',
    student_id  integer NOT NULL REFERENCES public.aq_users(id) ON DELETE CASCADE,
    level_id    integer NOT NULL REFERENCES public.tajweed_levels(id) ON DELETE RESTRICT,
    source      text NOT NULL DEFAULT 'teacher',
    reason      text,
    assigned_by integer REFERENCES public.aq_users(id) ON DELETE SET NULL,
    created_at  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT tajweed_student_levels_source_check
        CHECK (source IN ('placement', 'teacher', 'admin', 'migration'))
);

CREATE INDEX IF NOT EXISTS tajweed_student_levels_student_idx
    ON public.tajweed_student_levels (school, student_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- 8. Programme d'une Halaqa (independant du niveau de chacun de ses eleves)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.tajweed_halaqa_programs (
    id          serial PRIMARY KEY,
    school      text NOT NULL DEFAULT 'ahl-alquran',
    halaqa_id   integer NOT NULL REFERENCES public.aq_halaqas(id) ON DELETE CASCADE,
    level_id    integer REFERENCES public.tajweed_levels(id) ON DELETE SET NULL,
    note        text,
    updated_by  integer REFERENCES public.aq_users(id) ON DELETE SET NULL,
    updated_at  timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS tajweed_halaqa_programs_halaqa_unique
    ON public.tajweed_halaqa_programs (school, halaqa_id);
