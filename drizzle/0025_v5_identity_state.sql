-- ============================================================================
-- Migration 0025_v5_identity_state
-- V5-6.74 — Un compte a un état, et une session peut être révoquée.
--
-- L'audit (AUDIT-GLOBAL-V6, § 7) a relevé trois manques d'identité :
--
--   * aucun **état de compte** côté Otrojah : `users` ne savait pas dire
--     « invité », « actif », « suspendu ». Un compte devait être supprimé pour
--     être fermé — c'est-à-dire perdre son historique ;
--   * aucune **révocation de session** : retirer un accès supposait d'attendre
--     trente jours ou de supprimer le compte ;
--   * aucun **identifiant unique insensible à la casse** : `users.email` était
--     unique, mais `Marie@ecole.ca` et `marie@ecole.ca` pouvaient coexister dans
--     deux tables, et le message d'erreur parlait de contrainte SQL.
--
-- Ce que cette migration ajoute, et rien de plus :
--
--   * `users` : `status`, `session_version`, `last_login_at`, `suspended_at`,
--     `suspended_reason` ;
--   * `aq_users` : les mêmes marqueurs de session (`session_version`,
--     `last_login_at`), `suspended_at` ; l'état y existe déjà (`status`).
--
-- Trois propriétés tenues :
--
--   1. **Aucune ligne réécrite.** Tous les comptes existants deviennent `active`
--      par défaut, avec `session_version = 0` : personne ne se retrouve dehors en
--      installant.
--   2. **Une base déjà en double ne bloque pas l'installation.** L'index unique
--      insensible à la casse n'est créé que si aucun doublon n'existe ; sinon la
--      migration le dit (liste des adresses) et continue. Un index posé sur des
--      doublons ferait échouer toute la migration, donc toute la mise à jour.
--   3. **Retour arrière complet** : `0025_...down.sql` retire les colonnes et
--      l'index ; aucune donnée métier n'en dépend.
-- ============================================================================

-- ── users : l'état du compte ────────────────────────────────────────────────
alter table users add column if not exists status text not null default 'active';
alter table users add column if not exists session_version integer not null default 0;
alter table users add column if not exists last_login_at timestamptz;
alter table users add column if not exists suspended_at timestamptz;
alter table users add column if not exists suspended_reason text;

-- La contrainte de domaine : trois états, pas un champ libre. `invited` décrit un
-- compte créé mais jamais entré (l'activation se fait à la première connexion).
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'users'::regclass and conname = 'users_status_check'
  ) then
    alter table users
      add constraint users_status_check
      check (status in ('invited', 'active', 'suspended'));
  end if;
end $$;

-- ── aq_users : les mêmes marqueurs de session ───────────────────────────────
alter table aq_users add column if not exists session_version integer not null default 0;
alter table aq_users add column if not exists last_login_at timestamptz;
alter table aq_users add column if not exists suspended_at timestamptz;

-- `status` existe déjà côté Ahl Al-Quran avec deux valeurs (`active`, `inactive`).
-- On ne le réécrit pas : on autorise seulement les deux valeurs d'identité que la
-- plateforme sait désormais produire, sans toucher aux lignes existantes.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'aq_users'::regclass and conname = 'aq_users_status_check'
  ) then
    alter table aq_users
      add constraint aq_users_status_check
      check (status in ('active', 'inactive', 'invited', 'suspended'));
  end if;
end $$;

-- ── L'identifiant unique, insensible à la casse ─────────────────────────────
-- Une adresse est la même quelle que soit la majuscule : `Marie@ecole.ca` et
-- `marie@ecole.ca` sont un seul compte, et c'est la base qui doit le dire.
do $$
declare
  doublons text;
begin
  if exists (
    select 1 from pg_indexes where schemaname = 'public' and indexname = 'users_email_lower_unique'
  ) then
    raise notice '0025 : index users_email_lower_unique déjà présent.';
    return;
  end if;

  select string_agg(lower(email) || ' ×' || n::text, ', ' order by n desc)
    into doublons
    from (select lower(email) as email, count(*) as n from users group by 1 having count(*) > 1) d;

  if doublons is not null then
    raise notice '0025 : index unique NON créé — adresses en double à réconcilier : %', doublons;
    return;
  end if;

  create unique index users_email_lower_unique on users (lower(email));
  raise notice '0025 : index users_email_lower_unique créé (adresses comparées sans la casse).';
end $$;

do $$
declare
  doublons text;
begin
  if exists (
    select 1 from pg_indexes where schemaname = 'public' and indexname = 'aq_users_email_lower_unique'
  ) then
    raise notice '0025 : index aq_users_email_lower_unique déjà présent.';
    return;
  end if;

  select string_agg(lower(email) || ' ×' || n::text, ', ' order by n desc)
    into doublons
    from (select lower(email) as email, count(*) as n from aq_users group by 1 having count(*) > 1) d;

  if doublons is not null then
    raise notice '0025 : index unique NON créé (Ahl Al-Quran) — adresses en double : %', doublons;
    return;
  end if;

  create unique index aq_users_email_lower_unique on aq_users (lower(email));
  raise notice '0025 : index aq_users_email_lower_unique créé.';
end $$;

-- Index de lecture : « qui est suspendu dans cette école » est une question de
-- direction, elle doit rester instantanée même avec des milliers de comptes.
create index if not exists users_status_idx on users (status);
create index if not exists aq_users_status_idx on aq_users (status);

-- Aucun compte n'est suspendu, aucune session n'est invalidée par cette migration.
do $$
declare
  total integer;
  suspendus integer;
begin
  select count(*) into total from users;
  select count(*) into suspendus from users where status <> 'active';
  raise notice '0025 : % compte(s) Otrojah, % suspendu(s) — aucune session invalidée.', total, suspendus;
end $$;
