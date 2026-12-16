-- Retour arrière de 0029 : le registre disparaît, et le constat P0-03 avec lui.
--
-- Aucune donnée d'école n'est touchée : ce fichier ne consignait que des noms de
-- fichiers et la force de leur preuve. On perd la mémoire, pas le travail.
--
-- Ce que le retour arrière doit dire, en revanche, c'est ce qu'il rend à nouveau
-- invisible : après lui, plus rien dans la base ne dit quelles migrations ont
-- été appliquées. On le dit dans le journal d'installation, avec le nombre de
-- lignes effacées.

do $$
declare
  n integer;
  executees integer;
begin
  if to_regclass('public.schema_migrations') is null then
    raise notice 'V5-6.80 : journal déjà absent, rien à défaire.';
    return;
  end if;

  execute 'select count(*), count(*) filter (where preuve = ''execution'') from schema_migrations'
     into n, executees;

  raise notice 'V5-6.80 : le journal des migrations disparaît (% ligne(s), dont % enregistrée(s) à l''exécution). Le constat P0-03 — « aucun journal de migrations » — redevient vrai.', n, executees;
end $$;

drop table if exists schema_migrations;
