-- ============================================================================
-- Migration 0019_v5_payroll_paid_date
-- V5-6.43 — « Une paie payée a une date » — sans bloquer l'annulation.
--
-- Le constat vient de l'installation réelle du lot 6.39 chez le client :
--
--   new row for relation "teacher_payroll"
--   violates check constraint "teacher_payroll_paid_date"
--
-- Sa base porte une contrainte qu'aucune migration V5 ne crée : une rémunération
-- au statut « paid » doit avoir un `paid_at`. Elle est juste — sauf qu'elle
-- devient fausse dès qu'on annule. Le lot 6.39 **garde** la date de règlement
-- quand une écriture payée est annulée (c'est la trace de ce qui a eu lieu) ;
-- une règle écrite comme « payé ⇔ daté » refuse alors l'annulation.
--
-- Cette migration ne supprime aucune donnée. Elle remplace uniquement la forme
-- trop stricte par la forme juste :
--
--     AVANT : (status = 'paid') = (paid_at IS NOT NULL)      -- biconditionnel
--     APRÈS : (status <> 'paid') OR (paid_at IS NOT NULL)    -- une implication
--
-- Autrement dit : « si c'est payé, c'est daté » reste vrai ; « si ce n'est pas
-- payé, ce n'est pas daté » cesse d'être imposé — c'est exactement ce qui
-- empêchait de conserver la date d'une écriture annulée après coup.
--
-- Portée : les six tables d'écritures (deux écoles). Les contraintes créées par
-- le lot 6.39 (`*_cancellation_check`) ne sont jamais touchées.
--
-- V5-6.77 — deux corrections de fond, mesurées à la recette du 2026-12-03 :
--
--   1. la colonne de règlement est celle de la table : `paid_at` là où elle
--      existe, `settled_at` sur `expenses`, `aq_school_expenses` et
--      `school_other_income`. L'ancienne version réécrivait `paid_at` partout ;
--      sur une base portant la règle légitime « dépense payée ⇒ date de
--      règlement », la migration échouait (`column "paid_at" does not exist`,
--      SQLSTATE 42703) et faisait échouer TOUTE l'installation ;
--   2. seule la forme BICONDITIONNELLE « réglé ⇔ daté » est réécrite. Une règle
--      qui mentionne la date sans être de cette forme (plafond, motif
--      d'annulation, cohérence avec une autre colonne) n'est pas une ancienne
--      version du garde-fou : elle est CONSERVÉE et nommée dans le journal.
--      L'ancienne version la supprimait et la remplaçait par une règle qui ne
--      mesurait plus rien sur les trois tables sans `paid_at`.
--
-- Idempotente : rejouable ; une base sans ces contraintes ne voit rien changer.
-- Retour arrière : drizzle/0019_v5_payroll_paid_date.down.sql
-- ============================================================================

BEGIN;

DO $$
DECLARE
  t text;
  c record;
  date_col text;
  valeur text;
  def_simple text;
  traitees int := 0;
  ignorees int := 0;
  absentes int := 0;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'teacher_payroll',
    'payments',
    'aq_tuition_payments',
    'expenses',
    'aq_school_expenses',
    'school_other_income'
  ]
  LOOP
    -- V5-6.77 — une table absente est SIGNALÉE, jamais sautée en silence : une
    -- base partielle doit apparaître dans le journal d'installation.
    IF to_regclass(format('public.%I', t)) IS NULL THEN
      RAISE NOTICE '0019 : table public.% absente de cette base — ignorée.', t;
      absentes := absentes + 1;
      CONTINUE;
    END IF;

    -- La colonne de règlement RÉELLE de cette table. Trois des six tables n'ont
    -- pas de `paid_at` : elles datent avec `settled_at`.
    SELECT column_name INTO date_col
      FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = t
       AND column_name IN ('paid_at', 'settled_at')
     ORDER BY CASE column_name WHEN 'paid_at' THEN 1 ELSE 2 END
     LIMIT 1;

    IF date_col IS NULL THEN
      RAISE NOTICE '0019 : public.% n''a ni paid_at ni settled_at — ignorée.', t;
      CONTINUE;
    END IF;

    FOR c IN
      SELECT con.conname AS conname, pg_get_constraintdef(con.oid) AS def
        FROM pg_constraint con
       WHERE con.conrelid = format('public.%I', t)::regclass
         AND con.contype = 'c'
         AND con.conname NOT LIKE '%cancellation_check'
         AND con.conname NOT LIKE '%status_check'
         AND pg_get_constraintdef(con.oid) ILIKE '%' || date_col || '%'
    LOOP
      def_simple := regexp_replace(
        regexp_replace(c.def, '::(text|character varying|character|date|timestamp[ a-z]*)', '', 'g'),
        '\s+', ' ', 'g');

      -- Le statut « réglé » de CETTE table, tel que la contrainte l'écrit
      -- ('paid' pour les dépenses et les paies, 'received' pour les autres
      -- recettes).
      valeur := substring(def_simple from 'status = ''([a-z_]+)''');

      -- Forme visée : le BICONDITIONNEL « réglé ⇔ daté ». Une implication
      -- (« si réglé alors daté ») est déjà la bonne forme : on n'y touche pas.
      IF valeur IS NOT NULL
         AND def_simple ~ ('\(status = ''' || valeur || '''\) = \(' || date_col || ' IS NOT NULL\)') THEN
        EXECUTE format('ALTER TABLE public.%I DROP CONSTRAINT %I', t, c.conname);
        EXECUTE format(
          'ALTER TABLE public.%I ADD CONSTRAINT %I CHECK (status <> %L OR %I IS NOT NULL)',
          t, c.conname, valeur, date_col
        );
        traitees := traitees + 1;
        RAISE NOTICE
          '0019 : % sur public.% assouplie — « si % alors % renseigné » ; une écriture annulée garde sa date.',
          c.conname, t, valeur, date_col;
      ELSE
        ignorees := ignorees + 1;
        RAISE NOTICE
          '0019 : % sur public.% mentionne % sans être « réglé ⇔ daté » — conservée telle quelle.',
          c.conname, t, date_col;
      END IF;
    END LOOP;
  END LOOP;

  RAISE NOTICE '0019 : % contrainte(s) assouplie(s), % conservée(s) hors forme cible, % table(s) absente(s).',
    traitees, ignorees, absentes;
END $$;

COMMIT;
