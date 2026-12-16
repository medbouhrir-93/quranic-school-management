/**
 * V5-6.60 / 6.61 — Le centre de contrôle (مركز إدارة المدرسة).
 *
 * Tout le calcul est ici, pur et testable : les écrans ne font que lire des
 * nombres. Deux raisons :
 *
 *  - un indicateur faux est plus dangereux qu'un indicateur absent, donc chaque
 *    règle (rétention, remplissage, trésorerie, période) est vérifiée par un test ;
 *  - les deux écoles n'ont pas les mêmes tables (Otrojah : `students`, `payments` ;
 *    Ahl Al-Quran : `aq_users`, `aq_tuition_payments`), mais elles doivent produire
 *    **la même forme de chiffres** pour que la direction puisse comparer.
 */

export type PeriodKey = "month" | "quarter" | "year" | "all";

export type Range = { from: string | null; to: string | null };

/** Bornes ISO (AAAA-MM-JJ) d'une période, calculées sur une date de référence. */
export function periodRange(key: PeriodKey, today: string): Range {
  const jour = today.slice(0, 10);
  if (key === "all") return { from: null, to: null };
  const [annee, mois] = jour.split("-").map(Number);
  if (key === "month") return { from: `${annee}-${pad(mois)}-01`, to: finDeMois(annee, mois) };
  if (key === "quarter") {
    const debutTrimestre = Math.floor((mois - 1) / 3) * 3 + 1;
    const finTrimestre = debutTrimestre + 2;
    return { from: `${annee}-${pad(debutTrimestre)}-01`, to: finDeMois(annee, finTrimestre) };
  }
  return { from: `${annee}-01-01`, to: `${annee}-12-31` };
}

const pad = (n: number) => String(n).padStart(2, "0");

function finDeMois(annee: number, mois: number): string {
  const dernier = new Date(Date.UTC(annee, mois, 0)).getUTCDate();
  return `${annee}-${pad(mois)}-${pad(dernier)}`;
}

/** Une date ISO tombe-t-elle dans la période ? Une période « tout » accepte tout. */
export function inRange(date: string | null | undefined, range: Range): boolean {
  if (!range.from && !range.to) return true;
  if (!date) return false;
  const jour = String(date).slice(0, 10);
  if (range.from && jour < range.from) return false;
  if (range.to && jour > range.to) return false;
  return true;
}

/** Part en pourcentage, arrondie ; 0 quand le total est nul (jamais de NaN). */
export function share(part: number, total: number): number {
  if (!Number.isFinite(part) || !Number.isFinite(total) || total <= 0) return 0;
  return Math.round((part / total) * 100);
}

/** Rétention = part des élèves encore actifs, parmi ceux qui ont un statut connu. */
export function retentionRate(active: number, total: number): number {
  return share(active, total);
}

/** Remplissage = inscrits / places offertes. */
export function fillRate(enrolled: number, capacity: number): number {
  return share(enrolled, capacity);
}

/** Trésorerie nette = encaissé − dépenses − paie versée. Peut être négative. */
export function netCash(received: number, expenses: number, payrollPaid: number): number {
  const reste = (n: number) => (Number.isFinite(n) ? n : 0);
  return reste(received) - reste(expenses) - reste(payrollPaid);
}

// ---------------------------------------------------------------------------
// Forme commune des chiffres, pour les deux écoles
// ---------------------------------------------------------------------------

export type Metrics = {
  students: {
    total: number; active: number; inactive: number; families: number;
    newInPeriod: number; withdrawnInPeriod: number; retention: number;
    teachers: number; assistants: number; staff: number;
  };
  classes: { total: number; capacity: number; enrolled: number; fill: number };
  today: {
    attendanceRecorded: number; absent: number; teacherAttendance: number;
    replacements: number; pendingEvaluations: number; overduePayroll: number;
  };
  finance: {
    expected: number; received: number; outstanding: number; overdue: number;
    expenses: number; payrollPaid: number; payrollDue: number; net: number;
  };
  learning: {
    pages: number; recitations: number; gameSessions: number; nourania: number;
    pendingEvaluations: number; progressEntries: number;
  };
};

export const emptyMetrics = (): Metrics => ({
  students: { total: 0, active: 0, inactive: 0, families: 0, newInPeriod: 0, withdrawnInPeriod: 0, retention: 0, teachers: 0, assistants: 0, staff: 0 },
  classes: { total: 0, capacity: 0, enrolled: 0, fill: 0 },
  today: { attendanceRecorded: 0, absent: 0, teacherAttendance: 0, replacements: 0, pendingEvaluations: 0, overduePayroll: 0 },
  finance: { expected: 0, received: 0, outstanding: 0, overdue: 0, expenses: 0, payrollPaid: 0, payrollDue: 0, net: 0 },
  learning: { pages: 0, recitations: 0, gameSessions: 0, nourania: 0, pendingEvaluations: 0, progressEntries: 0 },
});

const ACTIFS = new Set(["active", "actif", "enrolled"]);
const SORTIS = new Set(["graduated", "withdrawn", "archived", "inactive", "retired"]);
const ANNULE = new Set(["cancelled", "canceled", "annulé", "annule"]);
const PAYE = new Set(["paid", "settled", "payé", "paye"]);

const cents = (n: number | null | undefined) => (Number.isFinite(Number(n)) ? Number(n) : 0);
const maintenant = (date: string | null | undefined, jour: string) => Boolean(date) && String(date).slice(0, 10) === jour;

// ---------------------------------------------------------------------------
// Otrojah (enfants) — à partir des tables `students`, `payments`, `expenses`…
// ---------------------------------------------------------------------------

export type OtrojahSource = {
  students: { status: string | null; joinedAt: string | null; parentId: number | null; memorizedPages: number | null; classId: number | null }[];
  classes: { id: number; capacity: number | null; status: string | null }[];
  staff: { role: string | null; jobTitle: string | null; status: string | null }[];
  payments: { amount: number; status: string | null; dueDate: string | null; paidAt: string | null; cancelledAt: string | null }[];
  expenses: { amount: number; date: string | null; status: string | null; cancelledAt: string | null }[];
  payroll: { amount: number; status: string | null; period: string | null; paidAt: string | null; cancelledAt: string | null }[];
  attendance: { date: string | null; status: string | null }[];
  teacherAttendance: { workDate: string | null; status: string | null }[];
  replacements: { status: string | null }[];
  evaluations: { status: string | null }[];
  recordings: { createdAt: string | null }[];
  gameSessions: { createdAt: string | null }[];
  nourania: { createdAt: string | null }[];
};

export function otrojahMetrics(source: OtrojahSource, range: Range, today: string): Metrics {
  const jour = today.slice(0, 10);
  const m = emptyMetrics();
  const vivants = source.students.filter((s) => !SORTIS.has(String(s.status ?? "").toLowerCase()));
  const actifs = source.students.filter((s) => ACTIFS.has(String(s.status ?? "").toLowerCase()));
  m.students.total = source.students.length;
  m.students.active = actifs.length;
  m.students.inactive = source.students.length - actifs.length;
  m.students.families = new Set(source.students.map((s) => s.parentId).filter((id): id is number => typeof id === "number")).size;
  m.students.newInPeriod = source.students.filter((s) => inRange(s.joinedAt, range)).length;
  m.students.withdrawnInPeriod = source.students.filter((s) => SORTIS.has(String(s.status ?? "").toLowerCase()) && inRange(s.joinedAt, range)).length;
  m.students.retention = retentionRate(vivants.length, source.students.length);
  m.students.teachers = source.staff.filter((s) => /teacher|enseignant|معلم/i.test(`${s.role ?? ""} ${s.jobTitle ?? ""}`)).length;
  m.students.assistants = source.staff.filter((s) => /assistant|assistante|مساعد/i.test(`${s.role ?? ""} ${s.jobTitle ?? ""}`)).length;
  m.students.staff = source.staff.filter((s) => String(s.status ?? "active").toLowerCase() !== "inactive").length;

  m.classes.total = source.classes.filter((c) => String(c.status ?? "active").toLowerCase() !== "archived").length;
  // Une classe archivée n'offre plus de places : la compter gonflerait le
  // dénominateur et ferait croire à des places libres qui n'existent pas.
  m.classes.capacity = source.classes
    .filter((c) => String(c.status ?? "active").toLowerCase() !== "archived")
    .reduce((n, c) => n + cents(c.capacity), 0);
  m.classes.enrolled = actifs.filter((s) => s.classId !== null).length;
  m.classes.fill = fillRate(m.classes.enrolled, m.classes.capacity);

  m.today.attendanceRecorded = source.attendance.filter((a) => maintenant(a.date, jour)).length;
  m.today.absent = source.attendance.filter((a) => maintenant(a.date, jour) && /absent/i.test(String(a.status ?? ""))).length;
  m.today.teacherAttendance = source.teacherAttendance.filter((a) => maintenant(a.workDate, jour)).length;
  m.today.replacements = source.replacements.filter((r) => String(r.status ?? "").toLowerCase() === "active").length;
  m.learning.pendingEvaluations = source.evaluations.filter((e) => /pending|scheduled|planned/i.test(String(e.status ?? ""))).length;
  m.today.pendingEvaluations = m.learning.pendingEvaluations;

  const utiles = source.payments.filter((p) => !p.cancelledAt && !ANNULE.has(String(p.status ?? "").toLowerCase()));
  // « Attendue » = les échéances de la période, pas un cumul historique : c'est la
  // question que pose un directeur (« ce mois rapporte-t-il ce qu'il devait ? »).
  m.finance.expected = utiles.filter((p) => inRange(p.dueDate, range)).reduce((n, p) => n + cents(p.amount), 0);
  m.finance.received = utiles.filter((p) => PAYE.has(String(p.status ?? "").toLowerCase()) && inRange(p.paidAt, range)).reduce((n, p) => n + cents(p.amount), 0);
  m.finance.outstanding = utiles.filter((p) => !PAYE.has(String(p.status ?? "").toLowerCase())).reduce((n, p) => n + cents(p.amount), 0);
  m.finance.overdue = utiles.filter((p) => !PAYE.has(String(p.status ?? "").toLowerCase()) && Boolean(p.dueDate) && String(p.dueDate).slice(0, 10) < jour).reduce((n, p) => n + cents(p.amount), 0);
  m.finance.expenses = source.expenses.filter((e) => !e.cancelledAt && inRange(e.date, range)).reduce((n, e) => n + cents(e.amount), 0);
  m.finance.payrollPaid = source.payroll.filter((p) => !p.cancelledAt && PAYE.has(String(p.status ?? "").toLowerCase()) && inRange(p.paidAt, range)).reduce((n, p) => n + cents(p.amount), 0);
  m.finance.payrollDue = source.payroll.filter((p) => !p.cancelledAt && !PAYE.has(String(p.status ?? "").toLowerCase())).reduce((n, p) => n + cents(p.amount), 0);
  m.finance.net = netCash(m.finance.received, m.finance.expenses, m.finance.payrollPaid);
  m.today.overduePayroll = source.payroll.filter((p) => !p.cancelledAt && !PAYE.has(String(p.status ?? "").toLowerCase()) && Boolean(p.period) && String(p.period) < jour.slice(0, 7)).length;

  m.learning.pages = source.students.reduce((n, s) => n + cents(s.memorizedPages), 0);
  m.learning.recitations = source.recordings.filter((r) => inRange(r.createdAt, range)).length;
  m.learning.gameSessions = source.gameSessions.filter((g) => inRange(g.createdAt, range)).length;
  m.learning.nourania = source.nourania.filter((n) => inRange(n.createdAt, range)).length;
  m.learning.progressEntries = m.learning.recitations;
  return m;
}

// ---------------------------------------------------------------------------
// Ahl Al-Quran (adultes) — tables `aq_*`
// ---------------------------------------------------------------------------

export type AqSource = {
  users: { role: string | null; status: string | null }[];
  halaqas: { status: string | null }[];
  enrollments: { status: string | null; enrolledAt: string | null }[];
  attendance: { date: string | null; status: string | null }[];
  tuition: { amount: number; status: string | null; dueDate: string | null; paidAt: string | null; cancelledAt: string | null }[];
  payroll: { amount: number; status: string | null; period: string | null; paidAt: string | null; cancelledAt: string | null }[];
  evaluations: { date: string | null }[];
  progress: { date: string | null }[];
  gameSessions: { createdAt: string | null }[];
  nourania: { createdAt: string | null }[];
};

export function aqMetrics(source: AqSource, range: Range, today: string): Metrics {
  const jour = today.slice(0, 10);
  const m = emptyMetrics();
  const eleves = source.users.filter((u) => String(u.role ?? "").toLowerCase() === "student");
  const actifs = eleves.filter((u) => String(u.status ?? "active").toLowerCase() === "active");
  m.students.total = eleves.length;
  m.students.active = actifs.length;
  m.students.inactive = eleves.length - actifs.length;
  m.students.families = 0; // les adultes ne sont pas rattachés à une famille
  m.students.newInPeriod = source.enrollments.filter((e) => inRange(e.enrolledAt, range)).length;
  m.students.withdrawnInPeriod = source.enrollments.filter((e) => /ended|withdrawn|left/i.test(String(e.status ?? "")) && inRange(e.enrolledAt, range)).length;
  m.students.retention = retentionRate(actifs.length, eleves.length);
  m.students.teachers = source.users.filter((u) => String(u.role ?? "").toLowerCase() === "teacher").length;
  m.students.assistants = 0;
  m.students.staff = m.students.teachers;

  m.classes.total = source.halaqas.filter((h) => String(h.status ?? "active").toLowerCase() === "active").length;
  m.classes.capacity = 0;
  m.classes.enrolled = source.enrollments.filter((e) => String(e.status ?? "active").toLowerCase() === "active").length;
  m.classes.fill = 0;

  m.today.attendanceRecorded = source.attendance.filter((a) => maintenant(a.date, jour)).length;
  m.today.absent = source.attendance.filter((a) => maintenant(a.date, jour) && /absent/i.test(String(a.status ?? ""))).length;
  m.learning.pendingEvaluations = source.evaluations.filter((e) => inRange(e.date, range)).length;
  m.today.pendingEvaluations = m.learning.pendingEvaluations;

  const utiles = source.tuition.filter((t) => !t.cancelledAt && !ANNULE.has(String(t.status ?? "").toLowerCase()));
  m.finance.expected = utiles.filter((t) => inRange(t.dueDate, range)).reduce((n, t) => n + cents(t.amount), 0);
  m.finance.received = utiles.filter((t) => PAYE.has(String(t.status ?? "").toLowerCase()) && inRange(t.paidAt, range)).reduce((n, t) => n + cents(t.amount), 0);
  m.finance.outstanding = utiles.filter((t) => !PAYE.has(String(t.status ?? "").toLowerCase())).reduce((n, t) => n + cents(t.amount), 0);
  m.finance.overdue = utiles.filter((t) => !PAYE.has(String(t.status ?? "").toLowerCase()) && Boolean(t.dueDate) && String(t.dueDate).slice(0, 10) < jour).reduce((n, t) => n + cents(t.amount), 0);
  m.finance.payrollPaid = source.payroll.filter((p) => !p.cancelledAt && PAYE.has(String(p.status ?? "").toLowerCase()) && inRange(p.paidAt, range)).reduce((n, p) => n + cents(p.amount), 0);
  m.finance.payrollDue = source.payroll.filter((p) => !p.cancelledAt && !PAYE.has(String(p.status ?? "").toLowerCase())).reduce((n, p) => n + cents(p.amount), 0);
  m.finance.net = netCash(m.finance.received, 0, m.finance.payrollPaid);
  m.today.overduePayroll = source.payroll.filter((p) => !p.cancelledAt && !PAYE.has(String(p.status ?? "").toLowerCase()) && Boolean(p.period) && String(p.period) < jour.slice(0, 7)).length;

  m.learning.progressEntries = source.progress.filter((p) => inRange(p.date, range)).length;
  m.learning.recitations = m.learning.progressEntries;
  m.learning.gameSessions = source.gameSessions.filter((g) => inRange(g.createdAt, range)).length;
  m.learning.nourania = source.nourania.filter((n) => inRange(n.createdAt, range)).length;

  return m;
}

/** Additionne deux jeux de chiffres — sert à la vue « toutes les écoles ». */
export function addMetrics(a: Metrics, b: Metrics): Metrics {
  const somme = (x: number, y: number) => (Number.isFinite(x) ? x : 0) + (Number.isFinite(y) ? y : 0);
  const fusion: Metrics = {
    students: { total: a.students.total + b.students.total, active: a.students.active + b.students.active, inactive: a.students.inactive + b.students.inactive, families: Math.max(a.students.families, b.students.families), newInPeriod: a.students.newInPeriod + b.students.newInPeriod, withdrawnInPeriod: a.students.withdrawnInPeriod + b.students.withdrawnInPeriod, retention: 0, teachers: a.students.teachers + b.students.teachers, assistants: a.students.assistants + b.students.assistants, staff: a.students.staff + b.students.staff },
    classes: { total: a.classes.total + b.classes.total, capacity: a.classes.capacity + b.classes.capacity, enrolled: a.classes.enrolled + b.classes.enrolled, fill: 0 },
    today: { attendanceRecorded: somme(a.today.attendanceRecorded, b.today.attendanceRecorded), absent: somme(a.today.absent, b.today.absent), teacherAttendance: somme(a.today.teacherAttendance, b.today.teacherAttendance), replacements: somme(a.today.replacements, b.today.replacements), pendingEvaluations: somme(a.today.pendingEvaluations, b.today.pendingEvaluations), overduePayroll: somme(a.today.overduePayroll, b.today.overduePayroll) },
    finance: { expected: somme(a.finance.expected, b.finance.expected), received: somme(a.finance.received, b.finance.received), outstanding: somme(a.finance.outstanding, b.finance.outstanding), overdue: somme(a.finance.overdue, b.finance.overdue), expenses: somme(a.finance.expenses, b.finance.expenses), payrollPaid: somme(a.finance.payrollPaid, b.finance.payrollPaid), payrollDue: somme(a.finance.payrollDue, b.finance.payrollDue), net: somme(a.finance.net, b.finance.net) },
    learning: { pages: somme(a.learning.pages, b.learning.pages), recitations: somme(a.learning.recitations, b.learning.recitations), gameSessions: somme(a.learning.gameSessions, b.learning.gameSessions), nourania: somme(a.learning.nourania, b.learning.nourania), pendingEvaluations: somme(a.learning.pendingEvaluations, b.learning.pendingEvaluations), progressEntries: somme(a.learning.progressEntries, b.learning.progressEntries) },
  };
  fusion.students.retention = retentionRate(a.students.active + b.students.active, a.students.total + b.students.total);
  fusion.classes.fill = fillRate(fusion.classes.enrolled, fusion.classes.capacity);
  return fusion;
}
