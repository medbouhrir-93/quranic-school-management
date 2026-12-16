-- ============================================================================
-- Retour arrière de 0022_v5_cancellation_guard_enforced
--
-- Volontairement SANS EFFET sur la règle d'annulation.
--
-- 0022 ne fait qu'une chose : réaffirmer un garde-fou qui devait déjà exister
-- depuis 0018. Le défaire remettrait la base du client dans l'état exact qui a
-- produit deux livraisons rouges de suite (« annulation sans motif acceptée »).
-- Un retour arrière qui réintroduit un défaut n'est pas un retour arrière.
--
-- Ce que ce fichier fait, et seulement cela : le dire.
-- ============================================================================

DO $$
BEGIN
  RAISE NOTICE '0022 : retour arrière sans effet — le garde-fou d''annulation reste actif (il est la correction, pas la nouveauté).';
END $$;
