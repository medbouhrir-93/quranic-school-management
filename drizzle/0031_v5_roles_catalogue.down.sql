-- V5-7.00 (M1, 0031) -- RETOUR ARRIERE
--
-- Remet la contrainte fermee de 0023 et retire les trois colonnes ajoutees.
--
-- GARDE-FOU : si des roles personnalises existent, la contrainte de 0023 ne peut
-- pas etre remise sans les perdre. Le script s'arrete alors avec un message qui
-- nomme les roles en cause, plutot que de choisir a la place de la direction.
--
-- A jouer avec PGCLIENTENCODING=UTF8.

begin;

do $$
declare
  intrus text;
begin
  select string_agg(role_key, ', ' order by role_key) into intrus
  from roles
  where role_key not in ('admin', 'teacher', 'parent', 'student');

  if intrus is not null then
    raise exception 'Retour arriere refuse : des roles personnalises existent (%). La contrainte de 0023 les rendrait invalides. Supprimez-les explicitement, puis relancez.', intrus;
  end if;
end $$;

alter table roles drop constraint if exists roles_status_check;
alter table roles drop constraint if exists roles_role_key_format;
alter table roles drop column if exists position;
alter table roles drop column if exists is_template;
alter table roles drop column if exists status;

alter table roles drop constraint if exists roles_role_key_check;
alter table roles add constraint roles_role_key_check
  check (role_key in ('admin', 'teacher', 'parent', 'student'));

commit;
