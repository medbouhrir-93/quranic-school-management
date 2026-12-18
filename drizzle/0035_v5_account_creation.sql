-- 0035_v5_account_creation — Création de comptes par l'administrateur (V1).
--
-- Modèle figé : l'admin crée le compte, choisit un rôle du catalogue, reçoit
-- un mot de passe temporaire généré (affiché une seule fois) ; l'utilisateur
-- doit le changer à sa première connexion. Pas d'auto-inscription en V1 ;
-- l'invitation par lien est un lot ultérieur.
--
-- La colonne est posée sur `users` (le compte d'école que l'écran d'identité
-- lit) ; `platform_users` porte déjà tout ce qu'il faut (password_hash,
-- status) et n'a pas besoin de doublon : c'est `users` qui décrit l'état
-- scolaire du compte (« invité, jamais entré », « clé à tourner »).

alter table users add column if not exists must_change_password boolean not null default false;

-- Journal des migrations (0029) : une ligne par fichier, preuve « execution ».
insert into schema_migrations (version, nom, source, preuve)
values ('0035_v5_account_creation.sql', 'Creation de comptes : mot de passe temporaire a changer au premier passage', 'executeur', 'execution')
on conflict (version) do nothing;
