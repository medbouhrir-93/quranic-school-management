-- Retour arrière de 0026 — les trois tables disparaissent, la colonne aussi.
-- `students.parent_id` n'a jamais été touché : les écrans d'avant le lot
-- continuent de fonctionner exactement comme avant.

drop index if exists students_family_idx;
alter table students drop column if exists family_id;

drop index if exists family_guardian_students_student_idx;
drop table if exists family_guardian_students;

drop index if exists family_guardians_aq_idx;
drop index if exists family_guardians_user_idx;
drop index if exists family_guardians_family_idx;
drop table if exists family_guardians;

drop index if exists families_primary_user_idx;
drop index if exists families_school_name_idx;
drop index if exists families_school_code_unique;
drop table if exists families;
