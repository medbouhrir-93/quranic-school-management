-- ============================================================================
-- Migration 0024_v5_cancellation_guard_any_name
-- V5-6.70 — Le garde-fou d'annulation, quelle que soit la forme qu'il a prise.
--
-- Après 0018, 0021 et 0022, un client a encore vu le test « la base refuse
-- elle-même une annulation sans motif » échouer : la mise à jour passait, donc
-- une forme de garde-fou manquait ou était contournée sur SA base.
--
-- 0018 : « s'il n'existe pas de contrainte de ce nom, la créer ».
-- 0021 : « si sa définition n'est pas la bonne, la remplacer ».
-- 0022 : « déposer puis recréer, sans condition, et vérifier ».
--
-- Toutes trois raisonnaient sur UN nom : `<table>_cancellation_check`. Une
-- contrainte d'annulation portant un AUTRE nom (version antérieure du produit,
-- script d'exploitation, restauration partielle) leur échappait entièrement.
--
-- 0024 change d'angle : elle cherche **toutes** les contraintes CHECK de la table
-- qui parlent d'annulation — `cancel_reason`, `cancelled_by`,
-- `status_before_cancel` — quel que soit leur nom, les retire, puis repose la
-- règle canonique sous le nom attendu, et vérifie que la contrainte est bien
-- attachée, active, et que sa définition est exactement la bonne.
--
-- Propriétés :
--   · aucune ligne, aucun montant, aucune colonne n'est modifié ;
--   · la contrainte est posée NOT VALID puis validée : l'historique n'est jamais
--     réécrit, et la règle s'applique à la première écriture suivante ;
--   · si l'historique contredit la règle, la contrainte reste ACTIVE et le
--     journal le dit — la migration ne défait pas le présent pour préserver le
--     passé ;
--   · rejouable : déposer et recréer la même règle donne le même état.
--
-- V5-6.77 — deux corrections : (a) les contraintes concurrentes ne sont plus
-- retirées sur simple MENTION des colonnes d'annulation, seulement si leur
-- définition est identique à la règle canonique (doublon exact) ; (b) toutes les
-- recherches dans pg_constraint sont qualifiées par schéma + table + type + nom,
-- y compris la règle canonique lue sur la table temporaire.
--
-- Retour arrière : drizzle/0024_v5_cancellation_guard_any_name.down.sql
-- (volontairement sans effet : le garde-fou appartient à 0018/0021/0022).
-- ============================================================================

BEGIN;

DO $$
DECLARE
  t text;
  nom text;
  attendu text;
  rec record;
  posees int := 0;
  retirees int := 0;
  conservees int := 0;
  def_simple text;
  canonique text;
  a_valider int := 0;
  attachee int;
BEGIN
  -- ── La règle canonique, telle que PostgreSQL la rendra ────────────────────
  CREATE TEMP TABLE IF NOT EXISTS _canon_cancel_v3 (
    status text, cancelled_at timestamptz, cancelled_by integer,
    cancel_reason text, status_before_cancel text
  ) ON COMMIT DROP;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint
                  WHERE conrelid = '_canon_cancel_v3'::regclass
                    AND contype = 'c' AND conname = '_canon_cancel_v3_rule') THEN
    ALTER TABLE _canon_cancel_v3 ADD CONSTRAINT _canon_cancel_v3_rule CHECK (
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
  WHERE conrelid = '_canon_cancel_v3'::regclass
    AND contype = 'c' AND conname = '_canon_cancel_v3_rule';

  -- Forme normalisée de la règle canonique, pour ne retirer que les doublons
  -- EXACTS (comparaison de définitions, jamais de noms).
  canonique := btrim(regexp_replace(
    regexp_replace(regexp_replace(attendu,
      '::(text|character varying|character|date|timestamp[ a-z]*)', '', 'g'),
      '\s+NOT VALID$', ''),
    '\s+', ' ', 'g'));

  FOREACH t IN ARRAY ARRAY[
    'payments', 'aq_tuition_payments', 'teacher_payroll',
    'expenses', 'aq_school_expenses', 'school_other_income'
  ]
  LOOP
    IF to_regclass(t) IS NULL THEN
      -- V5-6.77 — jamais en silence : une table obligatoire absente doit être
      -- lisible dans le journal d'installation.
      RAISE NOTICE '0024 : table public.% absente de cette base — ignorée.', t;
      CONTINUE;
    END IF;

    nom := t || '_cancellation_check';

    -- 1. Contraintes concurrentes : on ne retire QUE le doublon exact.
    --
    --    V5-6.77 — l'ancienne version retirait toute contrainte CHECK qui
    --    MENTIONNAIT `cancel_reason`, `cancelled_by` ou `status_before_cancel`.
    --    Mentionner une colonne ne fait pas d'une règle une ancienne version du
    --    garde-fou : « motif exigé seulement pour certaines catégories »,
    --    « statut antérieur dans une liste fermée », « annulation datée dans le
    --    mois » sont des protections légitimes — elles étaient supprimées sans
    --    être remplacées, donc du contrôle en moins, en silence.
    --
    --    Règle actuelle : une contrainte dont la définition normalisée est
    --    IDENTIQUE à la règle canonique est un simple doublon, sous un autre nom ;
    --    elle est retirée. Toute autre contrainte est CONSERVÉE et nommée.
    FOR rec IN
      SELECT c.conname, pg_get_constraintdef(c.oid) AS def
      FROM pg_constraint c
      WHERE c.conrelid = to_regclass(t)
        AND c.contype = 'c'
        AND c.conname <> nom
        AND (
          pg_get_constraintdef(c.oid) ILIKE '%cancel_reason%'
          OR pg_get_constraintdef(c.oid) ILIKE '%cancelled_by%'
          OR pg_get_constraintdef(c.oid) ILIKE '%status_before_cancel%'
        )
    LOOP
      def_simple := btrim(regexp_replace(
        regexp_replace(regexp_replace(rec.def,
          '::(text|character varying|character|date|timestamp[ a-z]*)', '', 'g'),
          '\s+NOT VALID$', ''),
        '\s+', ' ', 'g'));

      IF def_simple = canonique THEN
        EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t, rec.conname);
        retirees := retirees + 1;
        RAISE NOTICE '0024 : doublon exact du garde-fou retiré de % : %', t, rec.conname;
      ELSE
        conservees := conservees + 1;
        RAISE NOTICE
          '0024 : contrainte % sur % conservée — elle ne double pas le garde-fou, elle ajoute une règle : %',
          rec.conname, t, def_simple;
      END IF;
    END LOOP;

    -- 2. Déposer puis recréer la canonique, sans condition.
    EXECUTE format('ALTER TABLE %I DROP CONSTRAINT IF EXISTS %I', t, nom);
    EXECUTE format('ALTER TABLE %I ADD CONSTRAINT %I %s NOT VALID', t, nom, attendu);
    posees := posees + 1;

    -- 3. Valider si l'historique le permet ; sinon la contrainte reste ACTIVE.
    BEGIN
      EXECUTE format('ALTER TABLE %I VALIDATE CONSTRAINT %I', t, nom);
    EXCEPTION WHEN check_violation THEN
      a_valider := a_valider + 1;
      RAISE NOTICE '0024 : % contient des écritures antérieures à la règle ; contrainte ACTIVE mais non validée sur l''historique.', t;
    END;

    -- 4. Vérifier ce qui compte vraiment : la contrainte est ATTACHÉE à la table
    --    et sa définition est exactement la bonne (le suffixe « NOT VALID » est
    --    un état d'historique, pas une règle).
    SELECT count(*) INTO attachee
    FROM pg_constraint
    WHERE conname = nom
      AND conrelid = to_regclass(t)
      AND contype = 'c'
      AND btrim(regexp_replace(regexp_replace(pg_get_constraintdef(oid), '\s+NOT VALID$', ''), '\s+', ' ', 'g'))
          = btrim(regexp_replace(attendu, '\s+', ' ', 'g'));

    IF attachee <> 1 THEN
      RAISE EXCEPTION
        '0024 : après réécriture, la contrainte % sur % n''a pas la règle attendue. Transaction annulée, rien n''est perdu : transmets ce message.',
        nom, t;
    END IF;
  END LOOP;

  RAISE NOTICE '0024 : garde-fou réaffirmé sur % table(s) ; % doublon(s) exact(s) retiré(s) ; % contrainte(s) supplémentaire(s) conservée(s) ; % à valider sur l''historique.',
    posees, retirees, conservees, a_valider;
END $$;

COMMIT;
