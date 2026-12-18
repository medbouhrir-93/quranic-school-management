-- V5-7.04 (M1, 0034) -- LES ROLES MULTIPLES, LES PORTEES, LES MODELES
--
-- La decision de la direction :
--
--   > Un role est attribue PAR PROGRAMME, et la meme personne peut travailler
--   > dans les deux programmes -- enseigner dans l'un et l'autre, ou etre
--   > secretaire pour les deux.
--
-- CE QUE CETTE MIGRATION APPORTE :
--
--   1. `role_assignments` -- un compte, un programme, un role. Plusieurs lignes
--      par compte : c'est ce qui permet d'enseigner a Otrojah le matin et d'etre
--      surveillant a Ahl Al-Quran l'apres-midi sans que la seconde affectation
--      ecrase la premiere.
--   2. `role_assignment_scopes` -- la portee d'une affectation : tout le
--      programme (aucune ligne), une halaqa, un groupe d'eleves, une famille.
--      Un droit detenu dans un programme ne vaut QUE dans ce programme : c'est
--      ici que la regle s'ecrit.
--   3. les ONZE MODELES de roles, semes en `is_template = true` : ils se
--      clonent, ils ne s'attribuent pas.
--
-- CE QU'ELLE NE FAIT PAS, volontairement :
--
--   * elle ne touche PAS `school_memberships`. Cette table de la plateforme V3
--     est encore lue par la session : sa contrainte `unique (user_id, school_id)`
--     interdit deux programmes a la meme personne. La modifier maintenant ferait
--     bouger la connexion avant que l'arbitrage d'identite soit rendu. Les
--     affectations vivent donc a cote, et c'est le cutover qui basculera la
--     session de l'une vers l'autre -- en une fois, avec la possibilite de
--     revenir en arriere.
--   * elle n'attribue personne : zero ligne dans `role_assignments`. Semer des
--     affectations reviendrait a decider a la place de la direction qui
--     travaille ou.
--   * elle ne convertit aucun droit herite : les quinze cles d'origine restent
--     valides (0031).
--
-- Retour arriere : voir 0034_v5_role_assignments.down.sql. Il refuse de
-- s'executer si des affectations ont ete creees, plutot que de les perdre.

begin;

-- ---------------------------------------------------------------------------
-- 1. Les affectations : un compte, un programme, un role
-- ---------------------------------------------------------------------------
create table if not exists role_assignments (
  id               serial primary key,
  -- Le compte canonique. Pas de cle etrangere : `platform_users` est une table
  -- de la plateforme V3, absente d'une installation neuve (0033, meme raison).
  platform_user_id uuid not null,
  -- Le programme, lui, est du V5 : la cle etrangere est legitime.
  program_id       integer not null references programs (id) on delete cascade,
  role_key         text not null,
  status           text not null default 'active' check (status in ('active', 'suspended', 'revoked')),
  granted_at       timestamptz not null default now(),
  granted_by       uuid,
  revoked_at       timestamptz,
  revoked_by       uuid,
  note             text,
  -- Deux fois le meme role dans le meme programme n'a pas de sens ; deux roles
  -- differents dans le meme programme, si (enseignant et surveillant).
  unique (platform_user_id, program_id, role_key),
  -- Un role revoque garde sa date : l'historique d'une delegation se lit.
  constraint role_assignments_revoked_check
    check (status <> 'revoked' or revoked_at is not null)
);

create index if not exists role_assignments_user_idx on role_assignments (platform_user_id, status);
create index if not exists role_assignments_program_idx on role_assignments (program_id, role_key);

comment on table role_assignments is
  'V5-7.04 -- un compte, un programme, un role. Plusieurs lignes par compte : c''est la decision de la direction (une personne peut travailler dans les deux programmes).';

-- ---------------------------------------------------------------------------
-- 2. Les portees : ce sur quoi le role s'exerce
--    Aucune ligne = tout le programme.
-- ---------------------------------------------------------------------------
create table if not exists role_assignment_scopes (
  id          serial primary key,
  assignment_id integer not null references role_assignments (id) on delete cascade,
  scope_type  text not null check (scope_type in ('halaqa', 'group', 'students', 'family')),
  scope_ref   text not null,
  created_at  timestamptz not null default now(),
  unique (assignment_id, scope_type, scope_ref)
);

create index if not exists role_assignment_scopes_assignment_idx on role_assignment_scopes (assignment_id);

comment on table role_assignment_scopes is
  'V5-7.04 -- portee d''une affectation : une halaqa, un groupe, des eleves nommes, une famille. Aucune ligne = tout le programme.';

-- ---------------------------------------------------------------------------
-- 3. Les onze modeles
--
--    `is_template = true` les distingue d'un role de l'ecole. Un modele ne
--    s'attribue pas : `roleKnown` les exclut, et l'ecran les presente comme des
--    points de depart a cloner. Les cles sont prefixees `modele-` pour qu'un
--    modele ne prenne jamais la place d'un role reel.
-- ---------------------------------------------------------------------------
insert into roles (school, role_key, display_name, configured, is_template, position)
values
  ('otrojah', 'modele-directeur', 'Directeur d''ecole', true, true, 20),
  ('otrojah', 'modele-adjoint', 'Adjoint a la direction', true, true, 21),
  ('otrojah', 'modele-comptable', 'Comptable', true, true, 22),
  ('otrojah', 'modele-secretaire', 'Secretaire', true, true, 23),
  ('otrojah', 'modele-surveillant', 'Surveillant pedagogique', true, true, 24),
  ('otrojah', 'modele-enseignant', 'Enseignant', true, true, 25),
  ('otrojah', 'modele-enseignant-tajwid', 'Enseignant de Tajwid', true, true, 26),
  ('otrojah', 'modele-assistant', 'Assistant d''enseignement', true, true, 27),
  ('otrojah', 'modele-parent', 'Parent ou tuteur', true, true, 28),
  ('otrojah', 'modele-apprenant-adulte', 'Apprenant adulte', true, true, 29),
  ('otrojah', 'modele-apprenant-enfant', 'Apprenant enfant', true, true, 30),
  ('ahl-alquran', 'modele-directeur', 'Directeur d''ecole', true, true, 31),
  ('ahl-alquran', 'modele-adjoint', 'Adjoint a la direction', true, true, 32),
  ('ahl-alquran', 'modele-comptable', 'Comptable', true, true, 33),
  ('ahl-alquran', 'modele-secretaire', 'Secretaire', true, true, 34),
  ('ahl-alquran', 'modele-surveillant', 'Surveillant pedagogique', true, true, 35),
  ('ahl-alquran', 'modele-enseignant', 'Enseignant', true, true, 36),
  ('ahl-alquran', 'modele-enseignant-tajwid', 'Enseignant de Tajwid', true, true, 37),
  ('ahl-alquran', 'modele-assistant', 'Assistant d''enseignement', true, true, 38),
  ('ahl-alquran', 'modele-apprenant-adulte', 'Apprenant adulte', true, true, 39),
  ('ahl-alquran', 'modele-apprenant-enfant', 'Apprenant enfant', true, true, 40)
on conflict (school, role_key) do nothing;

insert into role_permissions (school, role_key, permission)
  select 'otrojah', 'modele-directeur', p
  from (values ('school.view'),('students.view'),('students.edit'),('students.archive'),('students.transfer'),('students.export'),('family.view'),('family.manage'),('family.merge'),('family.discount'),('learning.own'),('teaching.manage'),('attendance.manage'),('studio.use'),('practice.use'),('groups.view'),('groups.manage'),('attendance.justify'),('attendance.export'),('tajwid.view'),('tajwid.teach'),('tajwid.grade'),('tajwid.curriculum'),('tajwid.import'),('nourania.assign'),('nourania.review'),('games.host'),('games.create'),('games.settings'),('studio.review'),('studio.settings'),('hifz.own'),('hifz.plan'),('hifz.review'),('resources.view'),('resources.manage'),('finance.view'),('finance.payment'),('finance.edit'),('finance.followup'),('finance.reports'),('payroll.view'),('payroll.manage'),('reports.view'),('reports.export'),('school.staff'),('audit.view'),('roles.manage'),('accounts.view'),('accounts.create'),('accounts.suspend'),('accounts.reset'),('accounts.invite'),('messages.send'),('messages.templates'),('settings.view'),('settings.manage')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'otrojah', 'modele-adjoint', p
  from (values ('school.view'),('students.view'),('students.edit'),('students.archive'),('students.transfer'),('students.export'),('family.view'),('family.manage'),('family.merge'),('family.discount'),('learning.own'),('teaching.manage'),('attendance.manage'),('studio.use'),('practice.use'),('groups.view'),('groups.manage'),('attendance.justify'),('attendance.export'),('tajwid.view'),('tajwid.teach'),('tajwid.grade'),('tajwid.curriculum'),('tajwid.import'),('nourania.assign'),('nourania.review'),('games.host'),('games.create'),('games.settings'),('studio.review'),('studio.settings'),('hifz.own'),('hifz.plan'),('hifz.review'),('resources.view'),('resources.manage'),('reports.view'),('reports.export'),('school.staff'),('audit.view'),('messages.send'),('messages.templates'),('settings.view')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'otrojah', 'modele-comptable', p
  from (values ('finance.view'),('finance.payment'),('finance.edit'),('finance.followup'),('finance.reports'),('payroll.view'),('payroll.manage'),('reports.view'),('reports.export'),('students.view'),('family.view')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'otrojah', 'modele-secretaire', p
  from (values ('school.view'),('students.view'),('students.edit'),('students.export'),('family.view'),('family.manage'),('messages.send'),('finance.view'),('finance.payment'),('finance.reports')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'otrojah', 'modele-surveillant', p
  from (values ('students.view'),('teaching.manage'),('groups.view'),('groups.manage'),('attendance.manage'),('attendance.justify'),('attendance.export'),('tajwid.view'),('tajwid.grade'),('reports.view'),('reports.export')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'otrojah', 'modele-enseignant', p
  from (values ('school.view'),('students.view'),('learning.own'),('teaching.manage'),('attendance.manage'),('studio.use'),('practice.use'),('groups.view'),('attendance.justify'),('tajwid.view'),('tajwid.teach'),('tajwid.grade'),('nourania.assign'),('nourania.review'),('games.host'),('studio.review'),('hifz.review'),('resources.view')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'otrojah', 'modele-enseignant-tajwid', p
  from (values ('students.view'),('learning.own'),('tajwid.view'),('tajwid.teach'),('tajwid.grade'),('groups.view'),('attendance.manage'),('hifz.review'),('resources.view'),('practice.use'),('studio.use')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'otrojah', 'modele-assistant', p
  from (values ('students.view'),('learning.own'),('attendance.manage'),('practice.use'),('studio.use'),('resources.view')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'otrojah', 'modele-parent', p
  from (values ('family.view'),('learning.own'),('hifz.own'),('studio.use'),('practice.use')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'otrojah', 'modele-apprenant-adulte', p
  from (values ('learning.own'),('hifz.own'),('tajwid.view'),('studio.use'),('practice.use')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'otrojah', 'modele-apprenant-enfant', p
  from (values ('learning.own'),('hifz.own'),('studio.use'),('practice.use')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'ahl-alquran', 'modele-directeur', p
  from (values ('school.view'),('students.view'),('students.edit'),('students.archive'),('students.transfer'),('students.export'),('family.view'),('family.manage'),('family.merge'),('family.discount'),('learning.own'),('teaching.manage'),('attendance.manage'),('studio.use'),('practice.use'),('groups.view'),('groups.manage'),('attendance.justify'),('attendance.export'),('tajwid.view'),('tajwid.teach'),('tajwid.grade'),('tajwid.curriculum'),('tajwid.import'),('nourania.assign'),('nourania.review'),('games.host'),('games.create'),('games.settings'),('studio.review'),('studio.settings'),('hifz.own'),('hifz.plan'),('hifz.review'),('resources.view'),('resources.manage'),('finance.view'),('finance.payment'),('finance.edit'),('finance.followup'),('finance.reports'),('payroll.view'),('payroll.manage'),('reports.view'),('reports.export'),('school.staff'),('audit.view'),('roles.manage'),('accounts.view'),('accounts.create'),('accounts.suspend'),('accounts.reset'),('accounts.invite'),('messages.send'),('messages.templates'),('settings.view'),('settings.manage')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'ahl-alquran', 'modele-adjoint', p
  from (values ('school.view'),('students.view'),('students.edit'),('students.archive'),('students.transfer'),('students.export'),('family.view'),('family.manage'),('family.merge'),('family.discount'),('learning.own'),('teaching.manage'),('attendance.manage'),('studio.use'),('practice.use'),('groups.view'),('groups.manage'),('attendance.justify'),('attendance.export'),('tajwid.view'),('tajwid.teach'),('tajwid.grade'),('tajwid.curriculum'),('tajwid.import'),('nourania.assign'),('nourania.review'),('games.host'),('games.create'),('games.settings'),('studio.review'),('studio.settings'),('hifz.own'),('hifz.plan'),('hifz.review'),('resources.view'),('resources.manage'),('reports.view'),('reports.export'),('school.staff'),('audit.view'),('messages.send'),('messages.templates'),('settings.view')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'ahl-alquran', 'modele-comptable', p
  from (values ('finance.view'),('finance.payment'),('finance.edit'),('finance.followup'),('finance.reports'),('payroll.view'),('payroll.manage'),('reports.view'),('reports.export'),('students.view'),('family.view')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'ahl-alquran', 'modele-secretaire', p
  from (values ('school.view'),('students.view'),('students.edit'),('students.export'),('family.view'),('family.manage'),('messages.send'),('finance.view'),('finance.payment'),('finance.reports')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'ahl-alquran', 'modele-surveillant', p
  from (values ('students.view'),('teaching.manage'),('groups.view'),('groups.manage'),('attendance.manage'),('attendance.justify'),('attendance.export'),('tajwid.view'),('tajwid.grade'),('reports.view'),('reports.export')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'ahl-alquran', 'modele-enseignant', p
  from (values ('school.view'),('students.view'),('learning.own'),('teaching.manage'),('attendance.manage'),('studio.use'),('practice.use'),('groups.view'),('attendance.justify'),('tajwid.view'),('tajwid.teach'),('tajwid.grade'),('nourania.assign'),('nourania.review'),('games.host'),('studio.review'),('hifz.review'),('resources.view')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'ahl-alquran', 'modele-enseignant-tajwid', p
  from (values ('students.view'),('learning.own'),('tajwid.view'),('tajwid.teach'),('tajwid.grade'),('groups.view'),('attendance.manage'),('hifz.review'),('resources.view'),('practice.use'),('studio.use')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'ahl-alquran', 'modele-assistant', p
  from (values ('students.view'),('learning.own'),('attendance.manage'),('practice.use'),('studio.use'),('resources.view')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'ahl-alquran', 'modele-apprenant-adulte', p
  from (values ('learning.own'),('hifz.own'),('tajwid.view'),('studio.use'),('practice.use')) as t(p)
  on conflict do nothing;
insert into role_permissions (school, role_key, permission)
  select 'ahl-alquran', 'modele-apprenant-enfant', p
  from (values ('learning.own'),('hifz.own'),('studio.use'),('practice.use')) as t(p)
  on conflict do nothing;

commit;
