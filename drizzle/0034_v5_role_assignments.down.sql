-- V5-7.04 (M1, 0034) -- RETOUR ARRIERE
--
-- Supprime les portees, les affectations et les modeles semes. Ne touche ni aux
-- roles de l'ecole, ni aux droits, ni a `school_memberships`.
--
-- GARDE-FOU : si des affectations existent, le script s'arrete. Un retour
-- arriere qui efface silencieusement « qui travaille ou » n'est pas un retour
-- arriere, c'est une perte.

begin;

do $$
declare
  n integer;
begin
  select count(*) into n from role_assignments;
  if n > 0 then
    raise exception 'Retour arriere refuse : % affectation(s) existent. Supprimez-les explicitement, ou n''appliquez pas ce retour arriere.', n;
  end if;
end $$;

drop table if exists role_assignment_scopes;
drop table if exists role_assignments;

-- Les modeles semes par 0034, et eux seuls : `is_template = true`.
delete from roles where is_template = true;

commit;
