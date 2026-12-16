-- ============================================================================
-- Retour arrière de 0025_v5_identity_state
--
-- Les colonnes ajoutées ne portent que l'état d'un compte et le compteur de
-- session. Les retirer ne perd aucune donnée de l'école : les élèves, les notes,
-- les enregistrements et les écritures financières ne les référencent pas.
--
-- Ce qui est perdu, et qui doit être dit : un compte suspendu redevient actif, et
-- les sessions révoquées redeviennent valides jusqu'à leur expiration naturelle.
-- C'est le prix d'un retour arrière, pas un effet de bord caché.
-- ============================================================================
drop index if exists users_email_lower_unique;
drop index if exists aq_users_email_lower_unique;
drop index if exists users_status_idx;
drop index if exists aq_users_status_idx;

alter table users drop constraint if exists users_status_check;
alter table aq_users drop constraint if exists aq_users_status_check;

alter table users drop column if exists status;
alter table users drop column if exists session_version;
alter table users drop column if exists last_login_at;
alter table users drop column if exists suspended_at;
alter table users drop column if exists suspended_reason;

alter table aq_users drop column if exists session_version;
alter table aq_users drop column if exists last_login_at;
alter table aq_users drop column if exists suspended_at;
