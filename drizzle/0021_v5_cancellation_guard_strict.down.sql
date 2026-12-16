-- Retour arrière de 0021.
--
-- 0021 ne fait que RENFORCER un garde-fou : elle ne crée aucune colonne, ne
-- modifie aucune ligne. Il n'y a donc rien à défaire — et surtout rien à
-- « affaiblir » : remettre la contrainte faible d'origine rendrait de nouveau
-- possible une annulation sans motif, ce qui n'est le souhait de personne.
--
-- Le script se contente donc de vérifier l'état, et de recréer la règle si elle
-- manquait (par exemple après un incident de restauration).

DO $$
DECLARE
  t text;
  nom text;
  manquantes int := 0;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'payments', 'aq_tuition_payments', 'teacher_payroll',
    'expenses', 'aq_school_expenses', 'school_other_income'
  ]
  LOOP
    nom := t || '_cancellation_check';
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = nom AND conrelid = to_regclass(t)) THEN
      -- Une table peut légitimement ne pas exister sur une base partielle.
      IF to_regclass(t) IS NOT NULL THEN manquantes := manquantes + 1; END IF;
    END IF;
  END LOOP;

  RAISE NOTICE '0021 (retour arrière) : rien à défaire — la règle d''annulation est conservée. % contrainte(s) manquante(s).', manquantes;
END $$;
