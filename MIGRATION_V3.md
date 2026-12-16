# Quranic School Management — V3 transition foundation

## Delivered
- One public login screen (`/login`) with a transitional credential bridge (`/api/platform/login`).
- School portal (`/portal`) and guarded school entry points (`/schools/otrojah/dashboard`, `/schools/ahl-alquran/dashboard`).
- Original Otrojah and Ahl Al-Quran dashboard implementations preserved.
- Additive PostgreSQL migration: `migrations/001_platform_foundation.sql`.
- School configuration model and permission-aware transitional routing.

## NOT YET COMPLETE — do not deploy as final multi-tenant system
- Platform identity linking, `platform_users` migration, verified matching of duplicate emails, and issuance of `platform_sessions` are **not implemented**. The transitional login still issues two separate legacy cookies when credentials match both systems. A single email with different legacy passwords is not automatically merged.
- New school creation UI and generic school-specific educational data models are not implemented.
- Legacy API routes and tables are not tenant-scoped and MUST NOT be exposed to new schools. Do not treat the new school route guard as API isolation.
- Parent/student/teacher permissions, school-specific exports, audio and payments need a full server-side authorization audit.
- Seed scripts contain demonstration accounts; review/remove before production.
- Database migration is supplied as SQL only and has **not** been applied.
- Build, typecheck and end-to-end tests must be run locally. No production-ready claim is made.

## Local setup (Windows Command Prompt)
1. Extract ZIP to e.g. `C:\Projects\Quranic-School-Management`.
2. `cd /d C:\Projects\Quranic-School-Management`
3. Confirm `dir package.json`.
4. Set `DATABASE_URL` in `.env.local` for your PostgreSQL database.
5. `npm install` then `npm run typecheck` and `npm run dev`.
6. In a test database only, run `migrations/001_platform_foundation.sql` after backup. It is additive and does not migrate user records.

## Next safe steps
1. Back up live database, inspect duplicate emails and roles, confirm account ownership; build an identity reconciliation report.
2. Migrate confirmed identities to platform_users and school_memberships, with per-school legacy ID mapping.
3. Issue a single hashed platform session and retire legacy sessions after successful regression tests.
4. Enforce school membership on every API and data query, with cross-school isolation tests.
5. Add generic school creation/configuration and school-scoped educational entities.
6. Test Otrojah and Ahl Al-Quran flows before deployment.
