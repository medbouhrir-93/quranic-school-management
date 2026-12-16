-- V5-A3 additive migration. Backup database first. Execute once using psql.
BEGIN;
CREATE TABLE IF NOT EXISTS aq_tuition_payments (
 id serial PRIMARY KEY, student_id integer NOT NULL REFERENCES aq_users(id) ON DELETE RESTRICT,
 amount integer NOT NULL CHECK (amount > 0), due_date text NOT NULL,
 status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid')),
 paid_at text, method text, receipt_no text NOT NULL UNIQUE, notes text,
 created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT aq_tuition_paid_date CHECK (status <> 'paid' OR paid_at IS NOT NULL)
);
CREATE TABLE IF NOT EXISTS teacher_payroll (
 id serial PRIMARY KEY, school text NOT NULL CHECK (school IN ('otrojah','ahl-alquran')),
 otrojah_staff_id integer REFERENCES staff(id) ON DELETE RESTRICT,
 aq_teacher_id integer REFERENCES aq_users(id) ON DELETE RESTRICT,
 period text NOT NULL, amount integer NOT NULL CHECK (amount > 0),
 status text NOT NULL DEFAULT 'due' CHECK (status IN ('due','paid')),
 paid_at text, method text, notes text, created_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT teacher_payroll_school_ref CHECK ((school='otrojah' AND otrojah_staff_id IS NOT NULL AND aq_teacher_id IS NULL) OR (school='ahl-alquran' AND aq_teacher_id IS NOT NULL AND otrojah_staff_id IS NULL)),
 CONSTRAINT teacher_payroll_paid_date CHECK (status <> 'paid' OR paid_at IS NOT NULL)
);
CREATE INDEX IF NOT EXISTS teacher_payroll_school_period_idx ON teacher_payroll(school,period);
CREATE INDEX IF NOT EXISTS aq_tuition_student_idx ON aq_tuition_payments(student_id);
COMMIT;
