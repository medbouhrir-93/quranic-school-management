-- V5-6.83 — Retour arriere du programme de Tajwid configurable.
--
-- Ce que ce fichier detruit : les huit tables creees par 0030, et rien d'autre.
-- Ce qu'il ne touche pas : `tajweed_quiz_items`, `tajweed_quizzes`,
-- `tajweed_quiz_items_link`, `tajweed_quiz_assignments`, `aq_quiz_attempts`,
-- `aq_quiz_sessions`, `aq_users`, `aq_halaqas`. Les passations et les acquis des
-- eleves survivent donc a un retour arriere : ils ne dependent pas de 0030.
--
-- Ordre : les dependances d'abord (enfants), les parents ensuite.

DROP TABLE IF EXISTS public.tajweed_halaqa_programs;
DROP TABLE IF EXISTS public.tajweed_student_levels;
DROP TABLE IF EXISTS public.tajweed_lessons;
DROP TABLE IF EXISTS public.tajweed_rule_prerequisites;
DROP TABLE IF EXISTS public.tajweed_level_rules;
DROP TABLE IF EXISTS public.tajweed_rules;
DROP TABLE IF EXISTS public.tajweed_levels;
DROP TABLE IF EXISTS public.tajweed_categories;
DROP TABLE IF EXISTS public.aq_tajweed_settings;
