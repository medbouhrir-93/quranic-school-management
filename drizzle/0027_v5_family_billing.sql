-- V5-6.76 — Facturer une famille, pas trois enfants qui se ressemblent.
--
-- Le 6.75 a donné une entité aux familles. Ce lot-ci s'en sert :
--   · une **remise fratrie** configurable (2e enfant, 3e enfant…), décidée par
--     l'école et lue partout de la même façon ;
--   · des **allocations, bourses et crédits** portés par la FAMILLE, pas par un
--     élève au hasard ;
--   · un **relevé consolidé** par famille et par mois ;
--   · la **fusion** de deux familles, avec sa trace.
--
-- Additive une fois encore : aucune table existante n'est modifiée, aucune ligne
-- de `payments` n'est réécrite. Le relevé est un calcul, pas une copie : si un
-- paiement change demain, le relevé de la famille change avec lui.

create table if not exists family_discount_rules (
  id serial primary key,
  school text not null default 'otrojah',
  label text not null,
  /** sibling : par rang d'enfant ; allocation / scholarship : gestes de l'école. */
  kind text not null default 'sibling',
  /** Rang à partir duquel la règle s'applique (2 = à partir du 2e enfant). */
  from_child integer not null default 2,
  /** Remise en pourcentage de la scolarité due (0-100), ou montant fixe. */
  percent integer,
  amount_cents integer,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  constraint family_discount_rules_kind_check check (kind in ('sibling', 'allocation', 'scholarship')),
  constraint family_discount_rules_percent_check check (percent is null or (percent > 0 and percent <= 100)),
  constraint family_discount_rules_amount_check check (amount_cents is null or amount_cents > 0),
  -- Une règle sans valeur ne remise rien : on refuse plutôt que de laisser croire.
  constraint family_discount_rules_value_check check (percent is not null or amount_cents is not null)
);

create index if not exists family_discount_rules_school_idx on family_discount_rules (school, active);

create table if not exists family_adjustments (
  id serial primary key,
  family_id integer not null references families(id) on delete cascade,
  /** allocation | credit | scholarship | sibling_discount */
  kind text not null,
  label text,
  /** Toujours positif : c'est un geste EN FAVEUR de la famille, jamais une dette. */
  amount_cents integer not null,
  /** `AAAA-MM` pour un geste d'un mois précis ; NULL = valable toute l'année. */
  period text,
  status text not null default 'active',
  note text,
  created_by integer references users(id) on delete set null,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by integer,
  constraint family_adjustments_kind_check check (kind in ('allocation', 'credit', 'scholarship', 'sibling_discount')),
  constraint family_adjustments_status_check check (status in ('active', 'void')),
  constraint family_adjustments_amount_check check (amount_cents > 0),
  constraint family_adjustments_period_check check (period is null or period ~ '^\d{4}-(0[1-9]|1[0-2])$')
);

create index if not exists family_adjustments_family_idx on family_adjustments (family_id, status);
create index if not exists family_adjustments_period_idx on family_adjustments (period);

/**
 * La trace d'une fusion. La famille absorbée n'est ni supprimée ni vidée de son
 * histoire : elle passe `archived`, et cette ligne dit où ses enfants sont allés.
 * Une école qui se demande « où est passée la famille Karim ? » a la réponse.
 */
create table if not exists family_merges (
  id serial primary key,
  kept_family_id integer not null references families(id) on delete cascade,
  merged_family_id integer not null,
  merged_code text not null,
  merged_name text not null,
  students_moved integer not null default 0,
  guardians_moved integer not null default 0,
  adjustments_moved integer not null default 0,
  actor_user_id integer,
  reason text,
  created_at timestamptz not null default now()
);

create index if not exists family_merges_kept_idx on family_merges (kept_family_id);

do $$
declare
  n_regles integer;
begin
  select count(*) into n_regles from family_discount_rules;
  raise notice 'V5-6.76 : % règle(s) de remise en place (aucune n''est créée d''office).', n_regles;
end $$;
