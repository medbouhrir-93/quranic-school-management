-- V5-7.00 (M1, 0031) -- LE CATALOGUE DES ROLES S'OUVRE
--
-- La migration 0023 fermait les cles de role :
--
--     role_key text not null check (role_key in ('admin','teacher','parent','student'))
--
-- Une ecole ne pouvait donc pas creer « comptable » ou « secretaire » : PostgreSQL
-- refusait l'insertion, quel que soit l'ecran. Cette migration leve cette
-- contrainte et ajoute a `roles` les colonnes d'un role gere.
--
-- CE QU'ELLE FAIT -- et seulement cela :
--   * remplace le CHECK ferme par un format de cle : ^[a-z0-9-]{2,40}$ ;
--   * ajoute status (active / archived), is_template, position ;
--   * donne une position d'affichage aux quatre roles existants.
--
-- CE QU'ELLE NE FAIT PAS, volontairement :
--   * aucune reference a un compte : l'assignation multiple arrive en 0034, apres
--     la fusion d'identite. C'est ce qui permet d'appliquer 0031 sans toucher
--     aux comptes ;
--   * aucun droit n'est renomme ni retire : les quinze cles de 0023 restent
--     valides, une configuration existante continue de s'appliquer a l'identique ;
--   * aucune portee : elle appartient au couple (role, module), donc a 0034.
--
-- Retour arriere : voir 0031_v5_roles_catalogue.down.sql. Il REFUSE de s'executer
-- si des roles personnalises existent, plutot que de les perdre en silence.

begin;

-- 1. La contrainte fermee s'en va, un format la remplace.
alter table roles drop constraint if exists roles_role_key_check;
alter table roles drop constraint if exists roles_role_key_format;
alter table roles add constraint roles_role_key_format
  check (role_key ~ '^[a-z0-9-]{2,40}$');

-- 2. Les colonnes d'un role gere.
alter table roles add column if not exists status text not null default 'active';
alter table roles add column if not exists is_template boolean not null default false;
alter table roles add column if not exists position integer not null default 0;

alter table roles drop constraint if exists roles_status_check;
alter table roles add constraint roles_status_check
  check (status in ('active', 'archived'));

-- 3. Position d'affichage des quatre roles d'origine : la direction en tete,
--    puis l'enseignement, puis la famille, puis l'apprenant.
update roles set position = 1 where role_key = 'admin' and position = 0;
update roles set position = 2 where role_key = 'teacher' and position = 0;
update roles set position = 3 where role_key = 'parent' and position = 0;
update roles set position = 4 where role_key = 'student' and position = 0;

comment on column roles.status is
  'active | archived. Un role archive ne peut plus etre attribue ; il reste lisible pour l''historique.';
comment on column roles.is_template is
  'Vrai pour un modele propose par la plateforme, clone par la direction. Un modele ne s''attribue pas directement.';
comment on column roles.position is
  'Ordre d''affichage dans l''editeur de roles.';

commit;
