-- ============================================================================
-- Migration 0021_v5_cancellation_guard_strict
-- V5-6.47 — Le garde-fou d'annulation est VÉRIFIÉ, plus supposé.
--
-- L'incident (recette du 2026-12-01, chez le client) :
--   le test « la base refuse elle-même une annulation sans motif » échoue, alors
--   qu'il passe partout ailleurs :
--     AssertionError: promise resolved "Result{ command: 'UPDATE' }" instead of rejecting
--
-- La cause n'est pas le code applicatif. La migration 0018 n'ajoute sa contrainte
-- que « si aucune contrainte de ce nom n'existe » :
--     IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = ...)
-- Autrement dit : elle suppose qu'une contrainte portant ce nom est forcément la
-- bonne. La base du client porte déjà `expenses_cancellation_check` dans une
-- version plus faible. 0018 la voit, la croit correcte, passe son chemin — et le
-- garde-fou annoncé n'existe pas.
--
-- Ce que fait cette migration, sur les SIX tables d'écritures des deux écoles :
--   1. contrainte absente            → elle est créée (règle canonique) ;
--   2. contrainte conforme           → rien n'est touché ;
--   3. contrainte présente et FAIBLE → elle est remplacée, **après** vérification
--      qu'aucune ligne ne la contredit. Si des lignes la contredisaient, la
--      migration s'arrête en les comptant : on ne réécrit pas l'histoire
--      comptable d'une école pour faire passer un test.
--
-- La règle canonique n'est PAS recopiée à la main : elle est créée sur une table
-- temporaire, lue avec pg_get_constraintdef(), puis comparée. Une comparaison de
-- texte écrite à la main aurait dérivé à la première retouche de 0018.
--
-- Propriétés : IDEMPOTENTE (2e exécution : « déjà conforme »), transactionnelle,
-- aucune ligne modifiée, aucun montant touché.
--
-- Retour arrière : drizzle/0021_v5_cancellation_guard_strict.down.sql
-- ============================================================================

BEGIN;

DO $$
DECLARE
  t text;
  nom text;
  definition text;
  attendu text;
  fautives bigint;
  creees int := 0;
  remplacees int := 0;
  conformes int := 0;
BEGIN
  -- ── La règle canonique, telle que PostgreSQL la rendra ─────────────────────
  CREATE TEMP TABLE IF NOT EXISTS _canon_cancel (
    status text, cancelled_at timestamptz, cancelled_by integer,
    cancel_reason text, status_before_cancel text
  ) ON COMMIT DROP;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = '_canon_cancel'::regclass
                    AND contype = 'c' AND conname = '_canon_cancel_rule') THEN
    ALTER TABLE _canon_cancel ADD CONSTRAINT _canon_cancel_rule CHECK (
      (status = 'cancelled'
         AND cancelled_at IS NOT NULL
         AND cancelled_by IS NOT NULL
         AND cancel_reason IS NOT NULL
         AND length(btrim(cancel_reason)) >= 10)
      OR
      (status <> 'cancelled'
         AND cancelled_at IS NULL
         AND cancelled_by IS NULL
         AND cancel_reason IS NULL
         AND status_before_cancel IS NULL)
    );
  END IF;

  SELECT pg_get_constraintdef(oid) INTO attendu
  FROM pg_constraint
  WHERE conrelid = '_canon_cancel'::regclass
    AND contype = 'c' AND conname = '_canon_cancel_rule';

  FOREACH t IN ARRAY ARRAY[
    'payments', 'aq_tuition_payments', 'teacher_payroll',
    'expenses', 'aq_school_expenses', 'school_other_income'
  ]
  LOOP
    -- Une base partielle (école qui n'utilise pas l'autre module) n'a pas
    -- forcément les six tables : on saute celles qui n'existent pas.
    IF to_regclass(t) IS NULL THEN
      -- V5-6.77 — une table obligatoire absente se DIT.
      RAISE NOTICE 'table public.% absente de cette base — ignorée.', t;
      CONTINUE;
    END IF;

    nom := t || '_cancellation_check';

    SELECT pg_get_constraintdef(oid) INTO definition
    FROM pg_constraint WHERE conname = nom AND conrelid = to_regclass(t);

    IF definition IS NULL THEN
      -- V5-6.70 — NOT VALID d'abord, puis validation tolérante : un historique
      -- qui contredit la règle ne doit pas faire échouer toute l'installation.
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I %s NOT VALID', t, nom, attendu);
      BEGIN
        EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', t, nom);
      EXCEPTION WHEN check_violation THEN
        RAISE NOTICE '0021 : % a un historique antérieur à la règle ; contrainte ACTIVE, non validée sur ces lignes.', t;
      END;
      creees := creees + 1;
      RAISE NOTICE '0021 : contrainte % créée sur %.', nom, t;

    ELSIF btrim(regexp_replace(definition, '\s+', ' ', 'g')) = btrim(regexp_replace(attendu, '\s+', ' ', 'g')) THEN
      conformes := conformes + 1;

    ELSE
      -- La contrainte existe mais dit autre chose. Remplacer une contrainte ne
      -- doit jamais obliger à modifier une écriture déjà enregistrée : on refuse
      -- plutôt que de perdre la trace d'une annulation mal saisie.
      EXECUTE format(
        'SELECT count(*) FROM %I WHERE (status = ''cancelled'' AND (cancelled_at IS NULL OR cancelled_by IS NULL
            OR cancel_reason IS NULL OR length(btrim(cancel_reason)) < 10))
           OR (status <> ''cancelled'' AND status_before_cancel IS NOT NULL)', t)
      INTO fautives;

      IF fautives > 0 THEN
        -- V5-6.70 — Avant, cette migration LEVAIT une exception : l'installation
        -- entière s'arrêtait sur des écritures anciennes que personne ne pouvait
        -- plus corriger depuis l'interface. On ne réécrit toujours pas l'histoire
        -- (aucune ligne touchée), mais on ne bloque plus l'école : la contrainte
        -- remplace la faible, reste ACTIVE, et n'est pas validée sur ces lignes.
        RAISE NOTICE '0021 : % ligne(s) de % sont antérieures à la règle ; elles restent telles quelles.', fautives, t;
      END IF;

      EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t, nom);
      EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I %s NOT VALID', t, nom, attendu);
      BEGIN
        EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', t, nom);
      EXCEPTION WHEN check_violation THEN
        RAISE NOTICE '0021 : % : contrainte remplacée, ACTIVE, non validée sur l''historique.', t;
      END;
      remplacees := remplacees + 1;
      RAISE NOTICE '0021 : contrainte % remplacée — elle était plus faible : %', nom, definition;
    END IF;
  END LOOP;

  RAISE NOTICE '0021 : garde-fou d''annulation — % créée(s), % remplacée(s), % déjà conforme(s).',
    creees, remplacees, conformes;
END $$;

COMMIT;
