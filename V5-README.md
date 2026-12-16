# V5 School Management & Permissions — delivery package (lot 2)

**Current batch: `V5-BATCH-3.2`** — weekly teacher-hours board, printable monthly
statement, payroll-correction journal. It supersedes `V5-BATCH-2.0` (`v5_3_2.py`) and can
be installed directly on a machine where any previous lot was applied or not (migrations
0001–0002 are re-applied idempotently, 0003 is new).

This folder is the **complete, runnable project** with the V5 P0 module applied.
`ARENA-QURANIC-V5-PATCH.json` + `apply_v5_patch.py` reproduce the same state on
any other machine (e.g. your Windows computer) without a ZIP.

---

## 1. Apply on Windows — one command

```bat
py -3 "C:\Projects\Quranic-School-Archives\v5_3_2.py" --project "C:\Projects\Quranic-School-Management" --archive "C:\Projects\Quranic-School-Archives" --pg-bin "C:\Program Files\PostgreSQL\18\bin"
```

The installer is self-contained (sources + SQL embedded, stdlib only). It verifies
the project, backs up files **and** the database outside the project, writes only
the listed files, never touches `.env.local`, applies migrations 0001 → 0004
transactionally, then runs `tsc`, ESLint (when configured), `next build` and the
120-test suite on a throw-away database. On failure it rolls back **only the
migrations this run created** (migrations that were already applied are left
untouched, so no audit history is destroyed) and restores every file. See
`GUIDE-INSTALLATION-FR.md` (French) for details.

**3.2 fixes the teacher-directory report**: adding a teacher wrote only the `staff`
row, while hours are keyed on `users.id`, so the teacher stayed invisible in
"Teacher attendance" (payroll, keyed on `staff.id`, kept working). Teachers are now
listed whether or not they already own an account, the account is linked/created on
save, migration `0004` backfills existing rows, and class ⇄ teacher are linked in both
directions in the panel. See `docs/V5-3-2-REPERTOIRE-ENSEIGNANTS.md`.

**3.1 fixes the 3.0 field failure**: a legacy uniqueness rule on
`teacher_replacements` inherited from batch 1 (different name than the one 0002
dropped) kept rejecting a second, non-overlapping window. Migration 0003 now drops
*any* unique index/constraint on `teacher_replacements` whose columns outside
`status` are exactly `{group_id, school, substitute_user_id}`, whatever its name,
and says so in a `NOTICE`.

The manual PowerShell scripts (`01-backup`, `02-apply-migration`, `03-verify`,
`05-rollback`, `06-restore-db`) remain available for recovery only.

The patcher backs up every file it overwrites to `backups\v5-patch-<timestamp>\*.bak`,
verifies a SHA-256 per file, creates missing directories, and never deletes anything.

Rollback if needed:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\05-rollback.ps1 -DbName quranic_school
# and restore the previous code from backups\<timestamp>\code.zip
```

---

## 2. Verification actually performed (not claims)

| Check | Command | Result |
| --- | --- | --- |
| TypeScript, whole project | `npx tsc --noEmit` | **clean** |
| Production build | `npx next build` | **succeeded**, all new routes compiled (`/api/replacements`, `/api/replacements/cron`, `/api/audit`) |
| Unit + integration tests | `npx vitest run` | **129/129 passed** (11 files, PostgreSQL 17.12, Node 20.20.2) |
| Migration on a pre-V5 baseline | `tests/integration/schema.test.ts` | applied, **re-applied twice** (idempotent), constraints enforced |
| Rollback safety | `tests/integration/down-migration.test.ts` | 0001 and 0002 both roll back; legacy attendance + payroll rows intact; replacements and audit rows preserved |
| PowerShell migration script | `02-apply-migration.ps1` (real run) | applied + re-ran successfully, verification followed |
| PowerShell verification script | `03-verify.ps1` (real run) | all checks green |
| Patch round-trip | restore original 157 files → `apply_v5_patch.py` → `tsc` + `vitest` | **byte-identical files, typecheck clean, 75/75 tests** |
| PowerShell syntax | parser on all 6 scripts | valid |

Not verified automatically (please smoke-test): the React panels in a real
browser, RTL layout, and the interactive prompts of the backup/rollback scripts.
PostgreSQL 17 was used for validation; the SQL is 18-compatible (no version-specific
features), but it has not been executed on an 18 server.

---

## 3. What the module does

* **Teacher access restriction** — teachers reach only the classes/Halaqas they
  hold, on every path: resources API, student dossiers, attendance, whiteboards,
  assignments, studio takes, Quran Games and Nourania (previously staff bypassed
  student scoping). Enforced server-side; client IDs are never trusted.
* **Temporary replacements** — `teacher_replacements` with a time-boxed window;
  substitute = permanent ∪ active replacements; the holder never loses access;
  revocation is immediate; expiry needs no cron (computed per request).
* **Automatic expiration** — `[starts_at, ends_at)` checked server-side on every
  request; `/api/replacements/cron` only stamps history, protected by
  `REPLACEMENT_CRON_SECRET`.
* **Attendance duplicate prevention** — Ahl Al-Quran now has a real unique index
  on `(halaqa_id, student_id, date)` with an `ON CONFLICT` upsert (previously a
  racy find-then-write); Otrojah keeps its upsert and gains audit + replacement-aware
  authorization.
* **Teacher-hours governance** — idempotency keys (safe retries), `409` duplicate
  detection with `duplicateOf`, cancellation with reason, correction requests for
  approved hours, and a **paid-payroll guard** that blocks silent rewrites.
* **Audit history** — `school_audit_log` written inside the same transaction as
  each change, with actor, role, action, entity, before/after JSONB and reason.
  **Lot 2** extends it to students, class groups, staff, payments, payroll,
  expenses, income and Ahl Al-Quran accounts, storing changed fields only and never
  secrets; the panel gains entity/action/user/date filters, pagination and a
  before/after detail view.
* **Replacement calendar (lot 2)** — month grid of every covered day, with the
  `?from=&to=` window API so only the visible period is downloaded.
* **Teacher-hours board (lot 3)** — one `view=summary` request returns a teacher × day
  matrix (approved vs pending, correction marks); teachers only ever receive their own row.
  The monthly statement reconciles hours with the payroll status and prints through the
  browser (no PDF dependency). The correction journal adds a dedicated
  `resolve-correction` action that adjusts hours **with a written reason**, refuses to touch
  a month whose payroll is already paid, and records before/after in the audit log.
* **Overlap guards (lot 2)** — a substitute cannot cover two groups at once, a
  group cannot be covered twice, and a holder cannot substitute elsewhere at the
  same time. Checked inside the writing transaction under a PostgreSQL advisory
  lock; a `substitute_busy` conflict can only be overridden with a written reason,
  stored in `overlap_override*` (CHECK-enforced) and audited as
  `replacement.create_override`. Half-open windows keep back-to-back shifts legal.
* **CSV exports** — teacher hours, replacements and audit, for both schools:
  UTF-8 BOM, CRLF, RFC 4180 quoting, spreadsheet-formula injection neutralised.

Details, API reference and design notes: `docs/V5-SCHOOL-MANAGEMENT.md`.
Testing: `docs/V5-TESTING.md`.

---

## 4. Bug found and fixed along the way

`src/lib/ahl-alquran/auth.ts` defined `lookupAqSession()` but `getAqUser()` never
called it: it only resolved identities through the platform mapping and returned
`null` otherwise, so **legacy `aq_session` cookie logins were broken**. It now
falls back to the cookie/token lookup (and refuses to fall through to a stale
cookie when a platform identity exists but has no Ahl account).

---

## 5. Deliberately out of scope this iteration

Per-field permission overrides (not requested, high regression risk); hard deletes
(attendance is cancelled, never deleted, to keep payroll auditable); audit coverage
of every resource (currently teacher hours, student attendance in both schools, and
replacements); Ahl parents/assistants CSV **import** still `501` as before (export works).

Roadmap continues in priority order: P1 pedagogy (adult Tajwid questionnaires,
personalised Hifz/Muraja'a plans) → P2 Quran Studio improvements → hybrid delivery.

Lot 2 details: `docs/V5-2-AUDIT-CHEVAUCHEMENTS.md` · Lot 3: `docs/V5-3-FEUILLE-HEURES.md` (French).
