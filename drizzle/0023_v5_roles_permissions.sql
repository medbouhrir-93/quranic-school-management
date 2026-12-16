-- ============================================================================
-- Migration 0023_v5_roles_permissions
-- V5-6.65 — Les rôles et leurs droits deviennent des données, plus du code.
--
-- Deux tables seulement, et une règle de lecture qui tient en une phrase :
--
--   * `roles` porte une ligne par (école, rôle) avec `configured` ;
--   * `role_permissions` porte **les droits accordés** de ce rôle ;
--   * `configured = false` (état livré) ⇒ la plateforme applique ses **défauts**,
--     c'est-à-dire exactement le comportement d'avant ce lot. Aucune école ne
--     change de droits en installant, et personne n'a besoin de remplir un écran.
--
-- `configured = true` avec zéro ligne veut dire « ce rôle n'a plus aucun droit » :
-- c'est une décision légitime, et elle doit être distinguable de « pas encore
-- configuré ». D'où le drapeau plutôt qu'une simple absence de lignes.
--
-- Aucune table existante n'est touchée : pas de colonne ajoutée à `users`, pas de
-- contrainte déplacée. Retour arrière = suppression des deux tables.
-- ============================================================================

create table if not exists roles (
  id            serial primary key,
  school        text not null check (school in ('otrojah', 'ahl-alquran')),
  role_key      text not null check (role_key in ('admin', 'teacher', 'parent', 'student')),
  display_name  text,
  description   text,
  configured    boolean not null default false,
  updated_at    timestamptz not null default now(),
  updated_by    integer,
  unique (school, role_key)
);

create table if not exists role_permissions (
  id          serial primary key,
  school      text not null,
  role_key    text not null,
  permission  text not null,
  created_at  timestamptz not null default now(),
  unique (school, role_key, permission),
  foreign key (school, role_key) references roles (school, role_key) on delete cascade
);

create index if not exists role_permissions_role_idx on role_permissions (school, role_key);

-- Les rôles connus, non configurés : la plateforme applique ses défauts.
insert into roles (school, role_key, display_name, configured)
values
  ('otrojah', 'admin', 'Administrator', false),
  ('otrojah', 'teacher', 'Teacher', false),
  ('otrojah', 'parent', 'Parent', false),
  ('otrojah', 'student', 'Student', false),
  ('ahl-alquran', 'admin', 'Administrator', false),
  ('ahl-alquran', 'teacher', 'Teacher', false),
  ('ahl-alquran', 'student', 'Student', false)
on conflict (school, role_key) do nothing;
