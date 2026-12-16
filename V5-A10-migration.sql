BEGIN;
CREATE TABLE IF NOT EXISTS aq_school_expenses (
 id serial PRIMARY KEY,
 category text NOT NULL,
 vendor text NOT NULL,
 amount integer NOT NULL CHECK (amount > 0),
 date text NOT NULL,
 notes text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now()
);
COMMIT;
