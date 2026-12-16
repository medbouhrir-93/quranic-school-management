-- ============================================================================
-- Retour arrière de 0024_v5_cancellation_guard_any_name — VOLONTAIREMENT SANS EFFET.
--
-- 0024 ne crée aucune structure : elle réaffirme un garde-fou qui appartient à
-- 0018, 0021 et 0022, sous le nom canonique `<table>_cancellation_check`. Le
-- retirer ici reviendrait à retirer le garde-fou que trois migrations
-- précédentes ont posé — et à permettre à nouveau une annulation sans motif.
--
-- Le script existe pour que l'installeur puisse annoncer « annulation
-- appliquée (code 0) » et pour que la chaîne des retours arrière reste lisible.
-- Les contraintes concurrentes retirées par 0024 ne sont pas recréées : elles
-- étaient précisément la faille.
-- ============================================================================

DO $$
BEGIN
  RAISE NOTICE '0024 (retour arrière) : sans effet — le garde-fou d''annulation reste en place.';
END $$;
