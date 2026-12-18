-- ============================================================
-- SOCLE V3 — OUTIL DE DÉVELOPPEMENT ARENA UNIQUEMENT
-- NE JAMAIS EXÉCUTER SUR LE PC CLIENT NI SUR NEON.
--
-- Les six tables « plateforme V3 » (platform_users, platform_sessions,
-- schools, school_memberships, school_settings, migration_identity_map)
-- viennent de l'installateur Python sur le PC ; les migrations ne les
-- créent pas (cf. scripts/repair-schema-676.js — le « socle du portail »).
-- Une base de test construite depuis tests/baseline/0000_baseline.sql +
-- la chaîne drizzle ne les a donc pas. Ce script les pose pour les tests.
--
-- Types alignés sur la réalité production (relevés sur le dump client) :
--   platform_users.id          serial  (platform_users_id_seq)
--   migration_identity_map     unique (source_system, source_user_id)
--   school_memberships         unique (school_id, user_id)
--   schools.slug               unique
-- ============================================================

create table if not exists platform_users (
  id            serial primary key,
  name          text not null,
  email         text not null,
  password_hash text,
  status        text not null default 'active',
  last_login_at timestamptz,
  created_at    timestamptz not null default now()
);
create unique index if not exists platform_users_email_ci on platform_users (lower(email));

create table if not exists platform_sessions (
  token_hash text primary key,
  user_id    integer not null references platform_users(id) on delete cascade,
  expires_at timestamptz not null
);

create table if not exists schools (
  id   serial primary key,
  slug text not null unique,
  name text not null
);

create table if not exists school_memberships (
  id        serial primary key,
  school_id integer not null references schools(id),
  user_id   integer not null references platform_users(id),
  status    text not null default 'active',
  unique (school_id, user_id)
);

create table if not exists school_settings (
  school_id integer primary key references schools(id)
);

create table if not exists migration_identity_map (
  id              serial primary key,
  platform_user_id integer not null references platform_users(id),
  source_system   text not null,
  source_user_id  bigint not null,
  unique (source_system, source_user_id)
);

-- Les deux écoles de référence (leurs identifiants sont LUS par le code,
-- jamais codés en dur — cf. règle « identifiants jamais devinés »).
insert into schools (slug, name) values
  ('otrojah', 'École Otrojah'),
  ('ahl-alquran', 'Ahl Al-Quran')
on conflict (slug) do nothing;
