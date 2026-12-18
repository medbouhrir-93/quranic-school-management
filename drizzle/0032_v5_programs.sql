-- V5-7.00 (M1, 0032) -- LES PROGRAMMES PEDAGOGIQUES
--
-- Otrojah et Ahl Al-Quran ne sont pas deux ecoles : ce sont deux programmes
-- d'une meme ecole. Cette migration cree la table qui porte ce vocabulaire.
--
-- CE QU'ELLE FAIT -- et seulement cela :
--   * une table `programs` (cle stable, nom trilingue, public, modules, position) ;
--   * deux lignes : otrojah et ahl-alquran.
--
-- CE QU'ELLE NE FAIT PAS, volontairement :
--   * aucune colonne ajoutee a une table existante ;
--   * aucune donnee deplacee, aucun compte touche ;
--   * `classes`, `aq_halaqas`, `student_enrollments` et `aq_enrollments` portent
--     toujours leurs propres cles. Les colonnes `program_id` y arriveront en 0035,
--     APRES la fusion des groupes et des inscriptions : les ajouter maintenant
--     obligerait a les ajouter deux fois, une par table, et a refaire le travail
--     que cette unification supprime.
--
-- La cle `key` est immuable : les droits, les modules et les migrations futures
-- s'y referent. Le nom affiche, lui, se change sans rien casser.
--
-- Encodage : ce fichier contient de l'arabe. Il doit etre joue avec
-- PGCLIENTENCODING=UTF8, sinon les libelles sont remplaces par des points
-- d'interrogation sans qu'aucune erreur ne soit levee.
--
-- Retour arriere : voir 0032_v5_programs.down.sql (supprime la table, rien d'autre).

begin;

create table if not exists programs (
  id serial primary key,
  -- Cle stable, en minuscules : otrojah, ahl-alquran, ramadan, feminin...
  key text not null unique,
  -- Nom affiche, trilingue : {"fr": "...", "en": "...", "ar": "..."}
  name jsonb not null,
  -- Public vise, trilingue. Facultatif : un programme peut se decrire autrement.
  audience jsonb,
  -- Nature du programme : pedagogique par defaut.
  kind text not null default 'pedagogique',
  -- Modules actives pour ce programme : ["tajwid", "nourania", "jeux", ...].
  -- Un module absent de la liste n'est pas propose dans ce programme.
  modules jsonb not null default '[]'::jsonb,
  -- Ordre d'affichage dans le portail.
  position integer not null default 0,
  status text not null default 'active',
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint programs_key_format check (key ~ '^[a-z0-9-]{2,40}$'),
  constraint programs_status_check check (status in ('active', 'inactive', 'archived'))
);

comment on table programs is
  'Programmes pedagogiques d''une meme ecole (V5-7.00, 0032). Otrojah et Ahl Al-Quran sont des programmes, pas des ecoles.';
comment on column programs.key is
  'Cle immuable : droits, modules et migrations s''y referent. Ne se renomme jamais.';
comment on column programs.modules is
  'Liste des modules actives : tajwid, nourania, jeux, studio, hifz... Un module absent n''est pas propose.';

-- Les deux programmes existants. `on conflict do nothing` : rejouable sans degat.
insert into programs (key, name, audience, modules, position, status)
values
  (
    'otrojah',
    '{"fr": "Otrojah", "en": "Otrojah", "ar": "الأترجة"}'::jsonb,
    '{"fr": "Enfants et adolescents, souvent non arabophones", "en": "Children and teenagers, often non-Arabic speakers", "ar": "الأطفال والمراهقون"}'::jsonb,
    '["nourania", "jeux", "studio", "hifz"]'::jsonb,
    1,
    'active'
  ),
  (
    'ahl-alquran',
    '{"fr": "Ahl Al-Quran", "en": "Ahl Al-Quran", "ar": "أهل القرآن"}'::jsonb,
    '{"fr": "Adultes arabophones : recitation, memorisation, tajwid", "en": "Adult Arabic speakers: recitation, memorisation, tajwid", "ar": "البالغون الناطقون بالعربية"}'::jsonb,
    '["tajwid", "hifz", "studio"]'::jsonb,
    2,
    'active'
  )
on conflict (key) do nothing;

commit;
