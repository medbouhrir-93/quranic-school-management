-- ============================================================================
-- Migration 0022_v5_cancellation_guard_enforced
-- V5-6.51 — Le garde-fou d'annulation est RÉAFFIRMÉ, sans condition.
--
-- Pourquoi une migration de plus, après 0018 et 0021 ?
--
--   0018  : « si une contrainte de ce nom n'existe pas, la créer » → supposait
--           qu'une contrainte du bon nom dit forcément la bonne règle.
--   0021  : « si sa définition n'est pas exactement la règle canonique, la
--           remplacer » → suppose que la comparaison voit toutes les formes.
--   Chez le client, le garde-fou manquait encore : le test « la base refuse
--   elle-même une annulation sans motif » restait rouge, alors que 0021 avait
--   été enregistrée comme appliquée.
--
-- 0022 ne cherche donc plus à deviner : elle DÉPOSE puis RECRÉE la contrainte
-- sur les six tables d'écritures, quelle que soit sa forme d'origine, puis elle
-- VÉRIFIE le résultat et échoue bruyamment si la règle n'est pas exactement
-- celle attendue. Une migration qui répare sans vérifier ne répare pas : elle
-- espère.
--
-- Propriétés :
--   · la contrainte est posée en NOT VALID puis validée : les écritures
--     historiques ne sont jamais réécrites, et la règle s'applique dès la
--     première écriture suivante (INSERT comme UPDATE) ;
--   · si des lignes historiques contredisent la règle, la validation échoue
--     mais la contrainte reste ACTIVE : le défaut d'aujourd'hui est corrigé,
--     l'historique est laissé intact et signalé ;
--   · aucune ligne, aucun montant, aucune colonne n'est modifié ;
--   · rejouable : déposer et recréer la même règle donne le même état.
--
-- Retour arrière : drizzle/0022_v5_cancellation_guard_enforced.down.sql
-- ============================================================================

BEGIN;

DO $$
DECLARE
  t text;
  nom text;
  attendu text;
  fautives bigint;
  posees int := 0;
  a_valider int := 0;
  invalides int := 0;
BEGIN
  -- ── La règle canonique, telle que PostgreSQL la rendra ─────────────────────
  CREATE TEMP TABLE IF NOT EXISTS _canon_cancel_v2 (
    status text, cancelled_at timestamptz, cancelled_by integer,
    cancel_reason text, status_before_cancel text
  ) ON COMMIT DROP;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = '_canon_cancel_v2'::regclass
                    AND contype = 'c' AND conname = '_canon_cancel_v2_rule') THEN
    ALTER TABLE _canon_cancel_v2 ADD CONSTRAINT _canon_cancel_v2_rule CHECK (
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
  WHERE conrelid = '_canon_cancel_v2'::regclass
    AND contype = 'c' AND conname = '_canon_cancel_v2_rule';

  FOREACH t IN ARRAY ARRAY[
    'payments', 'aq_tuition_payments', 'teacher_payroll',
    'expenses', 'aq_school_expenses', 'school_other_income'
  ]
  LOOP
    IF to_regclass(t) IS NULL THEN
      -- V5-6.77 — une table obligatoire absente se DIT.
      RAISE NOTICE 'table public.% absente de cette base — ignorée.', t;
      CONTINUE;
    END IF;

    nom := t || '_cancellation_check';

    -- 1. On constate d'abord combien de lignes contredisent la règle : c'est une
    --    information, pas un obstacle — on ne refuse plus de poser le garde-fou
    --    à cause de l'historique, on refuse seulement de le taire.
    EXECUTE format(
      'SELECT count(*) FROM %I WHERE (status = ''cancelled'' AND (cancelled_at IS NULL OR cancelled_by IS NULL
          OR cancel_reason IS NULL OR length(btrim(cancel_reason)) < 10))
         OR (status <> ''cancelled'' AND (cancelled_at IS NOT NULL OR cancelled_by IS NOT NULL
          OR cancel_reason IS NOT NULL OR status_before_cancel IS NOT NULL))', t)
    INTO fautives;

    -- 2. Déposer puis recréer : plus aucune forme d'origine ne peut survivre.
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I', t, nom);
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I %s NOT VALID', t, nom, attendu);
    posees := posees + 1;

    -- 3. Valider si l'historique le permet ; sinon la contrainte reste active.
    BEGIN
      EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', t, nom);
    EXCEPTION WHEN check_violation THEN
      a_valider := a_valider + 1;
      RAISE NOTICE '0022 : % ligne(s) de % sont antérieures à la règle ; contrainte ACTIVE mais non validée sur l''historique.', fautives, t;
    END;

    -- 4. Vérifier que la règle posée est EXACTEMENT celle attendue. Une
    --    migration qui répare sans vérifier ne répare pas : elle espère.
    -- `pg_get_constraintdef` ajoute le suffixe « NOT VALID » quand la contrainte
    -- n'a pas été validée sur l'historique : c'est un état, pas une règle. On le
    -- retire avant de comparer, sinon la vérification échouerait sur la seule
    -- différence qui est justement voulue.
    SELECT count(*) INTO invalides
    FROM pg_constraint
    WHERE conname = nom
      AND conrelid = to_regclass(t)
      AND btrim(regexp_replace(regexp_replace(pg_get_constraintdef(oid), '\s+NOT VALID$', ''), '\s+', ' ', 'g'))
          = btrim(regexp_replace(attendu, '\s+', ' ', 'g'));

    IF invalides <> 1 THEN
      RAISE EXCEPTION
        '0022 : la contrainte % sur % n''a pas la règle attendue après réécriture. Rien n''a été perdu, la transaction est annulée : transmets ce message.',
        nom, t;
    END IF;
  END LOOP;

  RAISE NOTICE '0022 : garde-fou d''annulation réaffirmé sur % table(s), % à valider sur l''historique.', posees, a_valider;
END $$;

COMMIT;
