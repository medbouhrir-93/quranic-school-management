-- V3 identity staging. Run ONLY after backup and preflight checks.
-- Does not enable unified login or grant cross-school access.
-- Source identities are staged one-to-one; verified_at stays NULL.
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

DO $$
BEGIN
 IF (SELECT count(*) FROM schools WHERE (id=1 AND slug='otrojah') OR (id=2 AND slug='ahl-alquran')) <> 2 THEN
   RAISE EXCEPTION 'Unexpected school identifiers';
 END IF;
 IF EXISTS (SELECT 1 FROM platform_users) OR EXISTS (SELECT 1 FROM school_memberships) OR EXISTS (SELECT 1 FROM migration_identity_map) THEN
   RAISE EXCEPTION 'Platform identity tables are not empty; aborting to avoid duplicate or conflicting mappings';
 END IF;
 IF EXISTS (
  SELECT lower(trim(email)) FROM (
   SELECT email FROM users UNION ALL SELECT email FROM aq_users
  ) source_users GROUP BY lower(trim(email)) HAVING count(*) > 1
 ) THEN
   RAISE EXCEPTION 'Duplicate normalized email across source accounts; manual identity review required';
 END IF;
 IF EXISTS (SELECT 1 FROM users WHERE email IS NULL OR trim(email)='' OR password_hash IS NULL OR trim(password_hash)='')
 OR EXISTS (SELECT 1 FROM aq_users WHERE email IS NULL OR trim(email)='' OR password_hash IS NULL OR trim(password_hash)='') THEN
   RAISE EXCEPTION 'Missing source email or password hash';
 END IF;
END $$;

INSERT INTO platform_users(email,name,password_hash,language,status)
SELECT lower(trim(email)), name, password_hash, COALESCE(NULLIF(language,''),'en'), 'active'
FROM users;
INSERT INTO platform_users(email,name,password_hash,language,status)
SELECT lower(trim(email)), name, password_hash, COALESCE(NULLIF(language,''),'ar'),
       CASE WHEN status='inactive' THEN 'inactive' ELSE 'active' END
FROM aq_users;

INSERT INTO migration_identity_map(source_system,source_user_id,platform_user_id,verified_at)
SELECT 'otrojah', u.id, p.id, NULL
FROM users u JOIN platform_users p ON lower(p.email)=lower(trim(u.email));
INSERT INTO migration_identity_map(source_system,source_user_id,platform_user_id,verified_at)
SELECT 'ahl-alquran', u.id, p.id, NULL
FROM aq_users u JOIN platform_users p ON lower(p.email)=lower(trim(u.email));

INSERT INTO school_memberships(school_id,user_id,role,status)
SELECT 1, m.platform_user_id, u.role, 'active'
FROM migration_identity_map m JOIN users u ON m.source_user_id=u.id
WHERE m.source_system='otrojah';
INSERT INTO school_memberships(school_id,user_id,role,status)
SELECT 2, m.platform_user_id, u.role,
       CASE WHEN u.status='inactive' THEN 'inactive' ELSE 'active' END
FROM migration_identity_map m JOIN aq_users u ON m.source_user_id=u.id
WHERE m.source_system='ahl-alquran';

DO $$
DECLARE expected_count bigint;
BEGIN
 SELECT (SELECT count(*) FROM users)+(SELECT count(*) FROM aq_users) INTO expected_count;
 IF (SELECT count(*) FROM platform_users)<>expected_count
 OR (SELECT count(*) FROM migration_identity_map)<>expected_count
 OR (SELECT count(*) FROM school_memberships)<>expected_count THEN
   RAISE EXCEPTION 'Unexpected migration row counts';
 END IF;
END $$;
COMMIT;
SELECT 'platform_users' AS entity,count(*) FROM platform_users
UNION ALL SELECT 'school_memberships',count(*) FROM school_memberships
UNION ALL SELECT 'migration_identity_map',count(*) FROM migration_identity_map;
