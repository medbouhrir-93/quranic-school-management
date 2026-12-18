-- V5-7.02 (M1, 0033) -- L'IDENTITE : LA FILE D'ARBITRAGE, PAS LA FUSION
--
-- Trois systemes de comptes coexistent aujourd'hui :
--
--   * `users`      (10 comptes, Otrojah)      -- session `noor_session`
--   * `aq_users`   (21 comptes, Ahl Al-Quran) -- session Ahl
--   * `platform_users` (29 comptes)           -- compte canonique vise
--
-- et `migration_identity_map` (30 correspondances) fait le pont, avec des trous.
--
-- CETTE MIGRATION NE FUSIONNE PERSONNE. C'est la regle posee par la direction,
-- et elle est juste : deux comptes qui partagent une adresse peuvent etre la
-- meme personne, deux parents homonymes, ou un doublon de saisie. Un script ne
-- le sait pas ; le directeur, si.
--
-- Ce que 0033 livre :
--
--   1. `identity_proposals` -- une VUE qui propose les rapprochements, sans
--      jamais rien ecrire. Recalculee a chaque lecture : aucune copie d'adresse,
--      aucun instantane qui vieillit ;
--   2. `identity_decisions` -- la seule table ecrite, et seulement par un
--      arbitrage humain : rattacher / creer / ignorer, signe et date.
--
-- CE QU'ELLE NE FAIT PAS :
--   * aucune colonne ajoutee a `users`, `aq_users`, `platform_users` ;
--   * aucune ligne deplacee, aucun mot de passe touche ;
--   * aucune session invalidee -- ce sera le cutover, pas cette etape ;
--   * aucune cle etrangere vers `schools` ou `platform_users` : ces tables de la
--     plateforme V3 vivent hors de l'arbre Drizzle et n'existent pas dans une
--     installation neuve. Une FK ici ferait echouer la montee la ou le produit
--     n'a pas encore de plateforme.
--
-- Retour arriere : suppression des deux objets. Aucun compte n'aura bouge, donc
-- le retour arriere ne peut rien perdre.

begin;

-- ---------------------------------------------------------------------------
-- 1. Les arbitrages rendus par la direction
-- ---------------------------------------------------------------------------
create table if not exists identity_decisions (
  id                serial primary key,
  school_id         integer,
  kind              text not null check (kind in (
                      'email-partagee',            -- deux comptes, une adresse
                      'telephone-partage',         -- deux comptes, un numero
                      'empreinte-inconnue',        -- mot de passe d'un format illisible
                      'correspondance-orpheline',  -- mapping sans compte canonique
                      'nom-proche'                 -- noms tres proches, a confirmer
                    )),
  source_system     text not null check (source_system ~ '^[a-z_]{3,32}$'),
  source_user_id    bigint not null,
  platform_user_id  uuid,
  decision          text not null check (decision in ('rattacher', 'creer', 'ignorer')),
  note              text,
  decided_by        integer,
  decided_at        timestamptz not null default now(),
  -- Un arbitrage par question : redecider, c'est modifier, pas empiler.
  unique (kind, source_system, source_user_id),
  -- On ne rattache pas a personne : `rattacher` exige une cible.
  constraint identity_decisions_target_check
    check (decision <> 'rattacher' or platform_user_id is not null)
);

create index if not exists identity_decisions_kind_idx on identity_decisions (kind, decided_at desc);

comment on table identity_decisions is
  'V5-7.02 -- arbitrages humains sur les rapprochements de comptes. Jamais ecrite par un script.';
comment on column identity_decisions.decided_by is
  'Identifiant du directeur dans sa propre table (users.id ou aq_users.id) : pas de FK, ces tables sont appelees a disparaitre.';

commit;

-- ---------------------------------------------------------------------------
-- 2. La vue des propositions
--
--    Elle a besoin des tables de la plateforme V3 (`platform_users`,
--    `migration_identity_map`). Sur une base qui ne les a pas encore -- une
--    installation neuve, ou la base de recette des tests -- creer la vue
--    echouerait et ferait tomber toute la chaine de migrations. On cree donc une
--    vue de meme forme, vide : le contrat de colonnes ne bouge pas, l'ecran du
--    directeur affiche « aucune proposition » au lieu d'une erreur, et la vue
--    complete est installee des que les tables existent (0033 rejouee, ou
--    migration suivante).
-- ---------------------------------------------------------------------------
do $bloc$
declare
  dependances text[] := array['users', 'aq_users', 'platform_users', 'migration_identity_map'];
  manquante text;
begin
  foreach manquante in array dependances loop
    if to_regclass('public.' || manquante) is null then
      execute 'create or replace view identity_proposals as ' || $vide$
select
  null::text as kind,
  null::text as source_system,
  null::bigint as source_user_id,
  null::uuid as candidate_platform_user_id,
  null::text as confiance,
  null::text as raison,
  null::text as decision,
  null::timestamptz as decided_at
where false
$vide$;
      raise notice 'identity_proposals : vue vide installee, la table % manque.', manquante;
      return;
    end if;
  end loop;

  execute $vue$create or replace view identity_proposals as 
with
-- Le format d'empreinte est classe exactement comme dans le rapport M0 : deux
-- outils qui ne classent pas pareil font douter de la base, pas de l'outil.
empreintes as (
  select 'users'::text as source_system, u.id as source_user_id, u.password_hash
  from users u
  union all
  select 'aq_users'::text, a.id, a.password_hash
  from aq_users a
),
classement as (
  select
    source_system,
    source_user_id,
    case
      when password_hash ~ '^[0-9a-f]{32}:[0-9a-f]{128}$' then 'scrypt V5'
      when password_hash ~ '^\$2[aby]\$'                then 'bcrypt'
      when password_hash ~ '^[0-9a-f]{32}$'             then 'md5 sans sel'
      when password_hash ~ '^[0-9a-f]{64}$'             then 'sha256 sans sel'
      when password_hash is null or password_hash = ''  then 'vide'
      else 'format inconnu'
    end as format
  from empreintes
),
-- Adresses normalisees : minuscules, sans espaces. On ne compare pas des
-- adresses telles qu'elles sont saisies, on compare des personnes probables.
adresses as (
  select 'users'::text as source_system, u.id as source_user_id,
         lower(btrim(u.email)) as email
  from users u where btrim(coalesce(u.email, '')) <> ''
  union all
  select 'aq_users'::text, a.id, lower(btrim(a.email))
  from aq_users a where btrim(coalesce(a.email, '')) <> ''
),
numeros as (
  select 'users'::text as source_system, u.id as source_user_id,
         right(regexp_replace(u.phone, '[^0-9]', '', 'g'), 9) as numero
  from users u
  where length(regexp_replace(coalesce(u.phone, ''), '[^0-9]', '', 'g')) >= 9
  union all
  select 'aq_users'::text, a.id, right(regexp_replace(a.phone, '[^0-9]', '', 'g'), 9)
  from aq_users a
  where length(regexp_replace(coalesce(a.phone, ''), '[^0-9]', '', 'g')) >= 9
),
mappes as (
  select source_system, source_user_id, platform_user_id
  from migration_identity_map
)
-- (a) une adresse deja portee par un compte canonique, sans correspondance
select
  'email-partagee'::text as kind,
  ad.source_system,
  ad.source_user_id,
  pu.id as candidate_platform_user_id,
  'haute'::text as confiance,
  'adresse identique a un compte canonique, aucune correspondance enregistree'::text as raison,
  d.decision, d.decided_at
from adresses ad
join platform_users pu on lower(btrim(pu.email)) = ad.email
left join mappes m on m.source_system = ad.source_system and m.source_user_id = ad.source_user_id
left join identity_decisions d
  on d.kind = 'email-partagee' and d.source_system = ad.source_system and d.source_user_id = ad.source_user_id
where m.source_user_id is null

union all
-- (b) la meme adresse dans les deux ecoles : un compte, deux maisons
select
  'email-partagee', a1.source_system, a1.source_user_id, null, 'haute',
  'adresse identique dans l''autre ecole',
  d.decision, d.decided_at
from adresses a1
join adresses a2 on a2.email = a1.email and a2.source_system = 'aq_users' and a1.source_system = 'users'
left join identity_decisions d
  on d.kind = 'email-partagee' and d.source_system = a1.source_system and d.source_user_id = a1.source_user_id

union all
-- (c) le meme numero dans les deux ecoles -- indice faible, jamais une preuve
select
  'telephone-partage', n1.source_system, n1.source_user_id, null, 'basse',
  'numero identique dans l''autre ecole',
  d.decision, d.decided_at
from numeros n1
join numeros n2 on n2.numero = n1.numero and n2.source_system = 'aq_users' and n1.source_system = 'users'
left join identity_decisions d
  on d.kind = 'telephone-partage' and d.source_system = n1.source_system and d.source_user_id = n1.source_user_id

union all
-- (d) une empreinte que la plateforme ne sait pas verifier : jamais un
--     rapprochement, toujours une remise a zero du mot de passe
select
  'empreinte-inconnue', c.source_system, c.source_user_id, null, 'haute',
  'empreinte de mot de passe illisible pour la plateforme (' || c.format || ')',
  d.decision, d.decided_at
from classement c
left join identity_decisions d
  on d.kind = 'empreinte-inconnue' and d.source_system = c.source_system and d.source_user_id = c.source_user_id
where c.format in ('format inconnu', 'vide', 'md5 sans sel', 'sha256 sans sel')

union all
-- (e) une correspondance enregistree vers un compte canonique absent
select
  'correspondance-orpheline', m.source_system, m.source_user_id, null, 'haute',
  'correspondance enregistree vers un compte canonique inexistant',
  d.decision, d.decided_at
from migration_identity_map m
left join identity_decisions d
  on d.kind = 'correspondance-orpheline' and d.source_system = m.source_system and d.source_user_id = m.source_user_id
where m.platform_user_id is null
$vue$;
  raise notice 'identity_proposals : vue complete installee.';
end
$bloc$;

comment on view identity_proposals is
  'V5-7.02 -- propositions de rapprochement, recalculees a chaque lecture. Ne decide rien, n''expose aucune donnee personnelle. Privee : ne sort jamais de la base.';
