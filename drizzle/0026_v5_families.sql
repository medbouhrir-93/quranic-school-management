-- V5-6.75 — La famille, enfin une entité.
--
-- Jusqu'ici, « la famille » n'existait pas : un élève pointait vers UN compte
-- (`students.parent_id`), et le second parent n'avait pas de place. Une mère qui
-- inscrit trois enfants était trois lignes qui se ressemblaient, sans rien qui
-- dise qu'elles parlaient de la même maison.
--
-- Cette migration est ADDITIVE :
--   · trois tables (famille, tuteurs, périmètre par enfant) ;
--   · une colonne nullable sur `students` ;
--   · un remplissage qui donne une famille aux fratries déjà inscrites, à partir
--     du parent que l'école connaissait déjà — sans rien supprimer ni réécrire.
-- `students.parent_id` reste en place : le lot ajoute une notion, il ne remplace
-- pas celle qui fait marcher les écrans d'aujourd'hui.

create table if not exists families (
  id serial primary key,
  school text not null default 'otrojah',
  name text not null,
  /** Code court lisible par une école : FAM-0007. Unique par école, insensible à la casse. */
  code text not null,
  /** Contact principal : le compte qui reçoit les messages de la famille. */
  primary_user_id integer references users(id) on delete set null,
  phone text,
  email text,
  status text not null default 'active',
  notes text,
  created_at timestamptz not null default now(),
  constraint families_status_check check (status in ('active', 'archived'))
);

create unique index if not exists families_school_code_unique on families (school, lower(code));
create index if not exists families_school_name_idx on families (school, lower(name));
create index if not exists families_primary_user_idx on families (primary_user_id);

-- Les tuteurs d'une famille. Un tuteur peut exister SANS compte (le grand-père
-- qui récupère l'enfant) et un compte peut être rattaché plus tard.
create table if not exists family_guardians (
  id serial primary key,
  family_id integer not null references families(id) on delete cascade,
  name text not null,
  /** father | mother | guardian | other */
  role text not null default 'guardian',
  phone text,
  email text,
  /** Compte Otrojah, s'il y en a un. */
  user_id integer references users(id) on delete set null,
  /**
   * Compte Ahl Al-Quran, s'il y en a un. Lien SOUPLE (pas de clé étrangère) :
   * les deux écoles ont des identités séparées, et une base peut n'avoir qu'une
   * des deux. La validation se fait dans le code, jamais par la base.
   */
  aq_user_id integer,
  is_primary boolean not null default false,
  /** Renseigné quand un membre du personnel a vérifié le lien avec la famille. */
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  constraint family_guardians_role_check check (role in ('father', 'mother', 'guardian', 'other'))
);

create index if not exists family_guardians_family_idx on family_guardians (family_id);
create index if not exists family_guardians_user_idx on family_guardians (user_id);
create index if not exists family_guardians_aq_idx on family_guardians (aq_user_id);

-- Périmètre par enfant : un tuteur peut ne couvrir QUE certains enfants
-- (une grand-mère responsable d'un seul enfant, un beau-père arrivé après les
-- aînés). Aucune ligne = toute la famille.
create table if not exists family_guardian_students (
  guardian_id integer not null references family_guardians(id) on delete cascade,
  student_id integer not null references students(id) on delete cascade,
  primary key (guardian_id, student_id)
);

create index if not exists family_guardian_students_student_idx on family_guardian_students (student_id);

alter table students add column if not exists family_id integer references families(id) on delete set null;
create index if not exists students_family_idx on students (family_id);

-- ── Remplissage : une famille par fratrie déjà inscrite ─────────────────────
--
-- Rien n'est inventé : la famille prend le nom du compte parent que l'école
-- connaissait déjà, et son code vient de l'identifiant de ce compte (donc
-- unique, donc rejouable sans collision). Un élève dont le parent est inconnu
-- n'est pas rattaché : une famille sans contact ne servirait à personne.
do $$
declare
  parents record;
  nouvelle integer;
begin
  for parents in
    select s.parent_id as user_id
    from students s
    where s.parent_id is not null
      and s.family_id is null
      and not exists (
        select 1 from families f
        where f.school = 'otrojah' and f.primary_user_id = s.parent_id
      )
    group by s.parent_id
  loop
    insert into families (school, name, code, primary_user_id, email)
    select 'otrojah',
           'Famille ' || coalesce(nullif(trim(u.name), ''), 'parent'),
           'FAM-' || lpad(parents.user_id::text, 4, '0'),
           u.id,
           u.email
    from users u where u.id = parents.user_id
    returning id into nouvelle;

    if nouvelle is null then
      continue;
    end if;

    insert into family_guardians (family_id, name, role, email, user_id, is_primary, verified_at)
    select nouvelle, coalesce(nullif(trim(u.name), ''), 'Parent'), 'guardian', u.email, u.id, true, now()
    from users u where u.id = parents.user_id;
  end loop;

  update students s
  set family_id = f.id
  from families f
  where s.family_id is null
    and s.parent_id is not null
    and f.school = 'otrojah'
    and f.primary_user_id = s.parent_id;

  -- Une seule famille principale par compte : si un compte était déjà rattaché,
  -- on ne crée pas de doublon.
  update families f set status = 'active' where f.status is null;
end $$;

-- Constat, dans le journal d'installation : combien de familles, combien de tuteurs.
do $$
declare
  n_familles integer;
  n_tuteurs integer;
  n_eleves integer;
begin
  select count(*) into n_familles from families;
  select count(*) into n_tuteurs from family_guardians;
  select count(*) into n_eleves from students where family_id is not null;
  raise notice 'V5-6.75 : % famille(s), % tuteur(s), % élève(s) rattaché(s).', n_familles, n_tuteurs, n_eleves;
end $$;
