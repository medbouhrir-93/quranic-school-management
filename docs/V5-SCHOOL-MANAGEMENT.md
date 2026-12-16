# V5 — School Management & Permissions (P0)

Status date: 2026-11-24. Scope: Otrojah **and** Ahl Al-Quran.
This document states precisely what is implemented, what is tested, what is **not** tested, and what is still missing.

---

## 1. What this module adds

| Requirement | State |
| --- | --- |
| Teachers restricted to the groups/Halaqas they actually hold (search, dossiers, API reads *and* writes, progression, exercises, attendance, audio, games, whiteboards) | **Implemented + tested** (unit + DB integration) |
| Temporary teacher replacements, server-side expiry, immediate revocation | **Implemented + tested** |
| Automatic permission expiration (no cron dependency) | **Implemented + tested** |
| Attendance duplicate prevention (Ahl Al-Quran DB-level; Otrojah already upserted) | **Implemented + tested** |
| Teacher-hours idempotency (retry-safe declarations) | **Implemented + tested** |
| Audit history with before/after (transactional, append-only) | **Implemented + tested** |
| CSV exports (teacher hours, replacements, audit) for both schools | **Implemented + tested** |
| Paid-payroll guard (approved hours cannot be silently rewritten) | **Implemented + tested** |
| Correction request flow for approved hours | **Implemented + tested** |
| FR/EN/AR + RTL in the new UI | **Implemented**, manually untested in a browser |
| Windows install / backup / rollback scripts | **Implemented**, `03-verify` and `02-apply` executed successfully against PostgreSQL 17 in a Linux sandbox; the rest are parser-validated only |

---

## 2. Files

### New

```
drizzle/0001_v5_school_management.sql          up migration (idempotent, transactional)
drizzle/0001_v5_school_management.down.sql     rollback (drops ONLY V5 objects)
src/lib/school-access.ts                       authorization, expiry, payroll guard, audit, CSV
src/app/api/replacements/route.ts              replacements CRUD + CSV
src/app/api/replacements/cron/route.ts         optional expiry stamping (never access-critical)
src/app/api/audit/route.ts                     audit history + CSV
src/components/school-admin/replacements-panel.tsx
src/components/school-admin/audit-panel.tsx
scripts/windows/01-backup.ps1 … 06-restore-db.ps1
tests/…                                        vitest suites (75 tests)
docs/V5-SCHOOL-MANAGEMENT.md, docs/V5-TESTING.md
```

### Modified

```
src/db/schema.ts                    V5 columns/tables, aq uniqueness index
src/lib/student-access.ts           replacement-aware canAccessStudent + getScopedStudentIds
src/lib/ahl-alquran/auth.ts         getAqUser legacy-session bug fix, replacement-aware teacher check
src/lib/ahl-alquran/data.ts         Halaqa visibility includes active replacements
src/app/api/teacher-attendance/route.ts   idempotency, 409 duplicates, cancel, correction, payroll guard, audit, CSV
src/app/api/attendance/route.ts     replacement-aware authorization + audit + doc
src/app/api/ahl-alquran/records/route.ts  ON CONFLICT upsert + audit
src/app/api/resources/[resource]/route.ts replacement-aware reads/writes
src/app/api/otrojah/whiteboard/route.ts   replacement-aware
src/app/api/otrojah/assignments/route.ts  replacement-aware
src/app/api/quran-games/route.ts    teachers no longer bypass student scoping
src/app/api/nourania/route.ts       teachers no longer bypass student scoping
src/app/api/studio/route.ts         teacher take scoping + save-take authorization
src/components/teacher-attendance-panel.tsx  CSV, correction, cancellation UI
src/components/views/school-admin.tsx        Replacements + Audit tabs
src/components/ahl-alquran/aq-dashboard.tsx  Replacements + Audit panels
package.json                        test scripts + vitest
```

---

## 3. Security model

Every read and write is authorized **server-side** with three dimensions: school + role + relation.

* `getCurrentUser()` (Otrojah) / `getAqUser()` (Ahl Al-Quran) establish identity. Client-supplied `teacherId`, `studentId`, `classId` are never trusted: a teacher's own id replaces any submitted one, and every referenced entity is re-checked against the database.
* `getEffectiveGroupIds(school, userId)` = permanent groups ∪ groups covered by an **active** replacement where `status='active'` **and** `starts_at <= now() < ends_at`.
* `canTeachGroup(school, user, groupId)` is the single decision point used by attendance, whiteboards, assignments, resources, studio and Ahl records.
* `canAccessStudent(user, studentId)` (Otrojah) resolves direct assignment, class ownership and active replacements; `getScopedStudentIds()` provides the list-scoped equivalent for read filters (studio takes, exports).
* Replacements are **additive**: a substitute gains access, the holder never loses theirs.
* Revocation is immediate (status check on every request). Expiry needs no job; the endpoint under `/api/replacements/cron` merely stamps `expired` for reporting and is protected by `REPLACEMENT_CRON_SECRET` (≥32 chars, constant-time comparison).
* Errors are structured JSON `{ "error": ... }` with correct HTTP status (400 validation, 403 authorization, 404 missing, 409 conflict, 500 unexpected). No SQL, stack traces or secrets reach the client.

### Payroll guard

Approved hours in a month whose `teacher_payroll.status = 'paid'` cannot be edited or cancelled silently — the API answers `409` and points to the correction/regularisation flow. This protects closed payroll periods without touching the finance module.

---

## 4. API

### `POST /api/teacher-attendance`

`declare` (teacher or admin-for-teacher), `edit`, `approve`, `reject`, `cancel`, `request-correction`, `reject-correction`.

| Case | Response |
| --- | --- |
| New declaration | `201 { record }` |
| Same `idempotencyKey` replayed | `200 { record, deduplicated: true }` |
| Identical teacher/group/date/duration already pending or approved | `409 { error, duplicateOf }` |
| Genuinely separate identical session (`allowDuplicate: true`) | `201` |
| Teacher edits approved hours | `409` (correction flow required) |
| Approved hours in a paid month | `409` |
| Future date, bad duration, bad date, bad key | `400` |
| Teacher not holding the group | `403` |

`GET /api/teacher-attendance?school=otrojah|ahl-alquran[&from=&to=&teacherId=&format=csv]`
Teachers see only their own rows; admins see all and get the teacher directory.

### `GET|POST /api/replacements?school=…`

`create` (admin), `revoke` (admin), `extend` (admin, end date only — never the start). `GET …&format=csv`.

### `GET /api/audit?school=…[&entityType=&entityId=&from=&to=&format=csv]` — admin only.

---

## 5. Database changes

Migration `drizzle/0001_v5_school_management.sql`:

1. `teacher_replacements` — school CHECK, `ends_at > starts_at`, `holder <> substitute`, status enum, partial unique index `teacher_replacement_active_unique (school, group_id, substitute_user_id) WHERE status='active'`, lookup indexes.
2. `school_audit_log` — append-only log: actor, role, action, entity, group, `before`/`after` JSONB, reason, metadata, timestamp.
3. `teacher_attendance` — `idempotency_key`, `declared_by`, `cancelled_at/by`, `cancel_reason`, `correction_pending`, `correction_requested_by/at`, `correction_reason`; partial unique `teacher_attendance_idempotency_unique (school, teacher_id, idempotency_key) WHERE idempotency_key IS NOT NULL`; range and status CHECKs added **only if existing rows already conform** (never rewrites data).
4. `aq_attendance` — unique index `aq_attendance_halaqa_student_date_unique (halaqa_id, student_id, date)`, created only when no duplicates exist (otherwise a `NOTICE` asks you to deduplicate first).

Properties: idempotent, single transaction, additive only. It does **not** recreate `teacher_attendance_one_open` (dropped after the 23505 incident) and does not touch platform V3 tables. Backfill: `declared_by = teacher_id` for legacy rows.

> **Design note.** The Aq index is deliberately **not** partial: PostgreSQL can only infer `ON CONFLICT (halaqa_id, student_id, date)` targets from a non-partial unique index. Legacy rows with `halaqa_id IS NULL` stay valid because NULLs are distinct.

---

## 6. Deployment (Windows)

```powershell
# 0. Set the password once per session
$env:PGPASSWORD = "…"

# 1. Back up code + database (mandatory)
powershell -ExecutionPolicy Bypass -File scripts\windows\01-backup.ps1 -DbName quranic_school

# 2. Inspect what will run, then apply
powershell -ExecutionPolicy Bypass -File scripts\windows\02-apply-migration.ps1 -DbName quranic_school -DryRun
powershell -ExecutionPolicy Bypass -File scripts\windows\02-apply-migration.ps1 -DbName quranic_school

# 3. Verify (read-only)
powershell -ExecutionPolicy Bypass -File scripts\windows\03-verify.ps1 -DbName quranic_school

# 4. Install, typecheck, test, build
powershell -ExecutionPolicy Bypass -File scripts\windows\04-install-and-test.ps1 -BaselineFrom quranic_school

# Emergency: undo schema, then restore code from backups\<timestamp>\code.zip
powershell -ExecutionPolicy Bypass -File scripts\windows\05-rollback.ps1 -DbName quranic_school
# Full restore from a dump
powershell -ExecutionPolicy Bypass -File scripts\windows\06-restore-db.ps1 -Dump backups\<timestamp>\quranic_school.dump
```

New environment variable:

```
REPLACEMENT_CRON_SECRET=<random 32+ chars>   # only for /api/replacements/cron
```

---

## 7. Deliberately not done in this iteration

* **No eighth "V5 permissions editor" screen** beyond replacements/audit: per-field permission overrides were not requested and would risk regressions in the existing role model.
* **No hard delete anywhere.** Attendance rows are cancelled (`status='cancelled'` + reason) so history and payroll stays auditable. A "purge" feature was intentionally omitted.
* **Audit coverage** is complete for teacher hours, student attendance (both schools) and replacements. Other resources (students, classes, payments) are not yet audited — see roadmap below.
* The Ahl Al-Quran parents/assistants CSV **import** still returns `501` (unchanged, pending secure invitations), while **export** already works.

---

## 8. Next steps (P1/P2 roadmap, unchanged priority)

1. Extend audit coverage to student/class/payment mutations using the same `writeAudit` helper inside existing transactions.
2. Replacements: calendar view, overlap warnings across Halaqas, and a teacher-facing "my delegations" summary.
3. P1 pedagogy: revision queue tuning and the remaining handover items.
4. P2 hybrid in-person/online delivery.
