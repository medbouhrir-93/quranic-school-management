# V5 — Testing guide

The suite runs on a **throw-away database** and never touches production. Any
database whose name does not end in `_test` is refused by the harness.

## What is covered (75 tests, all passing on PostgreSQL 17 + Node 20)

| Suite | Tests | What it proves |
| --- | --- | --- |
| `tests/unit/school-access.test.ts` | 20 | date/duration/key validation, replacement window state machine (`[start, end)`), timezone handling, CSV/Excel-injection hardening, Arabic preservation |
| `tests/integration/schema.test.ts` | 15 | migration applies on a **pre-V5 baseline**, is idempotent, adds columns without breaking legacy ones, and all CHECK/unique guarantees hold (inverted window, self-replacement, unknown school, one active replacement per triple, idempotency key uniqueness, Aq attendance duplicates, audit defaults) |
| `tests/integration/access.test.ts` | 18 | effective groups = permanent ∪ active replacements; expiry, not-started and revoked replacements grant nothing; holder never loses access; payroll guard per month/teacher/school; audit rows carry before/after and are only appended |
| `tests/integration/api-attendance.test.ts` | 21 | real HTTP handlers: declaration/audit, forged `teacherId` ignored, idempotent retry, `409 duplicateOf`, `allowDuplicate`, future date/duration rejection, unauthenticated rejection, teacher edit of pending vs approved, correction request, paid-payroll 409, cancel requires a reason, double-approval 409, teacher GET scoping, CSV BOM + neutralised formula, replacements create/duplicate 409/revoke/validation/CSV/privacy |
| `tests/integration/down-migration.test.ts` | 1 | rollback drops **only** V5 objects and preserves legacy attendance + payroll rows |

Not covered automatically (please smoke-test in a browser): the React panels
(`replacements-panel`, `audit-panel`, teacher-hours UI), RTL rendering, and the
PowerShell scripts' interactive prompts.

## Running

```powershell
$env:DATABASE_URL = "postgres://postgres@localhost:5432/arena_v5_test"
$env:BASELINE_SQL = ".\tests\baseline\pre-v5-baseline.sql"   # pre-V5 schema dump
npm test                       # everything
npm run test:unit              # no database needed
npm run test:integration       # rebuilds arena_v5_test, then runs
```

`npm run test:unit` only needs `DATABASE_URL` to be *set* (the module graph
imports the pool), it never opens a connection.

## Creating the pre-V5 baseline

The integration harness rebuilds the test database from a schema dump that must
**not** contain the V5 objects. `scripts\windows\04-install-and-test.ps1`
generates it for you from an existing database:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\04-install-and-test.ps1 -BaselineFrom quranic_school
```

Manually:

```powershell
pg_dump -U postgres -d quranic_school --schema-only --no-owner --no-privileges -f tests\baseline\pre-v5-baseline.sql
# then remove the CREATE TABLE blocks for teacher_replacements / school_audit_log
# and the V5 columns of teacher_attendance if the source database already has them
```

## Reproducing the results reported here

```bash
# sandbox used for validation: PostgreSQL 17.11, Node 20.20.2, npm 10.8.2
cp <pre-V5 baseline> ../baseline/drizzle/0000_baseline.sql
DATABASE_URL=postgres://postgres@127.0.0.1:5433/arena_v5_test npx vitest run
# 5 files, 75 tests passed
npx tsc --noEmit          # clean
npx next build            # production build succeeded, all new routes compiled
```
