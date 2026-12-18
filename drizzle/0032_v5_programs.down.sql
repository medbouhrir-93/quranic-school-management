-- V5-7.00 (M1, 0032) -- RETOUR ARRIERE
--
-- Supprime la table `programs` et rien d'autre. Aucune autre table ne la
-- reference a ce stade : les colonnes `program_id` arrivent en 0035.
--
-- ATTENTION : si des programmes ont ete crees a la main apres l'application,
-- ce retour arriere les perd. C'est voulu : une table de reference sans donnees
-- metier ne merite pas d'etre conservee a moitie.
--
-- A jouer avec PGCLIENTENCODING=UTF8.

begin;

drop table if exists programs;

commit;
