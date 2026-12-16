-- Retour arrière de 0027. Aucune donnée d'école n'est touchée : les paiements
-- restent, les familles restent. Seules les règles de remise, les gestes
-- (allocations/crédits) et la trace des fusions disparaissent — ce sont eux que
-- le lot apportait.
--
-- Une fusion déjà faite n'est PAS défaite : ses enfants sont désormais dans la
-- famille conservée, et les séparer à nouveau demanderait de décider qui va où.
-- Le script le laisse tel quel et le dit dans son journal.

do $$
declare
  n integer;
begin
  select count(*) into n from family_merges;
  if n > 0 then
    raise notice 'V5-6.76 : % fusion(s) déjà appliquée(s) ; les enfants restent dans la famille conservée.', n;
  end if;
end $$;

drop index if exists family_merges_kept_idx;
drop table if exists family_merges;

drop index if exists family_adjustments_period_idx;
drop index if exists family_adjustments_family_idx;
drop table if exists family_adjustments;

drop index if exists family_discount_rules_school_idx;
drop table if exists family_discount_rules;
