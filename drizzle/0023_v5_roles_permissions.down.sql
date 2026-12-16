-- ============================================================================
-- Retour arrière de 0023_v5_roles_permissions
--
-- Les deux tables ne portent que la configuration des droits. Les retirer ne
-- change aucune donnée de l'école : la plateforme reprend ses défauts.
-- ============================================================================
drop table if exists role_permissions;
drop table if exists roles;
