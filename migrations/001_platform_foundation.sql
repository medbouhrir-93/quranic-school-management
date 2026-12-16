-- V3 ADDITIVE migration. Run only after a verified PostgreSQL backup.
-- Does not drop or modify any existing Otrojah / Ahl Al-Quran table.
BEGIN;
CREATE TABLE IF NOT EXISTS platform_users (
 id BIGSERIAL PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL,
 password_hash TEXT NOT NULL, language TEXT NOT NULL DEFAULT 'en',
 status TEXT NOT NULL DEFAULT 'active', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS platform_users_email_ci ON platform_users (lower(email));
CREATE TABLE IF NOT EXISTS schools (
 id BIGSERIAL PRIMARY KEY, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL,
 arabic_name TEXT, audience TEXT, status TEXT NOT NULL DEFAULT 'active',
 created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS school_memberships (
 id BIGSERIAL PRIMARY KEY, school_id BIGINT NOT NULL REFERENCES schools(id),
 user_id BIGINT NOT NULL REFERENCES platform_users(id), role TEXT NOT NULL,
 status TEXT NOT NULL DEFAULT 'active', created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
 UNIQUE (school_id, user_id)
);
CREATE TABLE IF NOT EXISTS platform_sessions (
 token_hash TEXT PRIMARY KEY, user_id BIGINT NOT NULL REFERENCES platform_users(id) ON DELETE CASCADE,
 expires_at TIMESTAMPTZ NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS school_settings (
 school_id BIGINT PRIMARY KEY REFERENCES schools(id) ON DELETE CASCADE,
 default_language TEXT NOT NULL DEFAULT 'en', features JSONB NOT NULL DEFAULT '{}'::jsonb
);
CREATE TABLE IF NOT EXISTS migration_identity_map (
 id BIGSERIAL PRIMARY KEY, source_system TEXT NOT NULL, source_user_id BIGINT NOT NULL,
 platform_user_id BIGINT NOT NULL REFERENCES platform_users(id),
 verified_at TIMESTAMPTZ, UNIQUE (source_system, source_user_id)
);
INSERT INTO schools (slug,name,arabic_name,audience) VALUES
 ('otrojah','Otrojah','الأترجة','Jeunes et non-arabophones'),
 ('ahl-alquran','Ahl Al-Quran','أهل القرآن','Adultes arabophones')
ON CONFLICT (slug) DO NOTHING;
COMMIT;
