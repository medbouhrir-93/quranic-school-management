-- Retour arrière de 0035 — la colonne n'emporte aucune donnée métier :
-- les comptes créés restent, seul le marqueur de « clé à tourner » disparaît.
alter table users drop column if exists must_change_password;
delete from schema_migrations where version = '0035_v5_account_creation.sql';
