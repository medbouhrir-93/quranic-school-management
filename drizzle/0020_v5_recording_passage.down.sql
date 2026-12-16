-- Retour arrière de 0020 : on ne perd jamais un enregistrement, seulement
-- l'étendue du passage. Le script refuse de s'exécuter si une récitation
-- couvre réellement plusieurs ayahs : cette information ne se reconstitue pas.

DO $$
DECLARE passages integer;
BEGIN
  SELECT count(*) INTO passages FROM recordings WHERE to_ayah IS NOT NULL AND to_ayah > ayah;
  IF passages > 0 THEN
    RAISE EXCEPTION 'Refus : % enregistrement(s) couvrent plusieurs ayahs. Supprimez-les explicitement avant de retirer 0020.', passages;
  END IF;
END $$;

ALTER TABLE recordings DROP CONSTRAINT IF EXISTS recordings_passage_order;
ALTER TABLE recordings DROP COLUMN IF EXISTS to_ayah;
