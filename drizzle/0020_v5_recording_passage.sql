-- V5-6.46 — Un enregistrement peut couvrir un passage, pas seulement une ayah.
--
-- L'élève peut réciter la sourate entière ou plusieurs ayahs d'affilée. La ligne
-- `recordings` doit alors dire où le passage commence (`ayah`) et où il finit
-- (`to_ayah`). Rejouable : la colonne n'est ajoutée qu'une fois, et les lignes
-- existantes — qui portent une seule ayah — reçoivent leur propre fin.

ALTER TABLE recordings ADD COLUMN IF NOT EXISTS to_ayah integer;

UPDATE recordings SET to_ayah = ayah WHERE to_ayah IS NULL;

ALTER TABLE recordings DROP CONSTRAINT IF EXISTS recordings_passage_order;
ALTER TABLE recordings ADD CONSTRAINT recordings_passage_order
  CHECK (to_ayah IS NULL OR to_ayah >= ayah);
