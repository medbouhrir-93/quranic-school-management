-- V5-7.02 (M1, 0033) -- RETOUR ARRIERE
--
-- Supprime la vue et la table. Aucun compte n'a ete touche par la montee, donc
-- ce retour arriere ne peut rien perdre -- sauf les arbitrages deja rendus, ce
-- qu'il faut savoir avant de le jouer. Le compte est affiche avant de detruire.

begin;

do $$
declare
  n integer;
begin
  select count(*) into n from identity_decisions;
  if n > 0 then
    raise notice 'Retour arriere : % arbitrage(s) rendu(s) vont etre detruits.', n;
  end if;
end $$;

drop view if exists identity_proposals;
drop table if exists identity_decisions;

commit;
