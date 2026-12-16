import { describe, expect, it } from "vitest";
import {
  addMetrics, aqMetrics, emptyMetrics, fillRate, inRange, netCash, otrojahMetrics,
  periodRange, retentionRate, share, type OtrojahSource, type AqSource,
} from "@/lib/control-center";

/**
 * V5-6.60 / 6.61 — Le centre de contrôle ne calcule pas à l'écran.
 *
 * Chaque chiffre affiché à la direction vient d'ici, et chaque règle a son test :
 * périodes (y compris février bissextile et décembre), pourcentages sans division
 * par zéro, trésorerie négative autorisée, annulations exclues des totaux, retards
 * calculés à la date du jour.
 */

const RANGE_MOIS = periodRange("month", "2026-03-15");

describe("les périodes", () => {
  it("le mois en cours va du 1er au dernier jour", () => {
    expect(periodRange("month", "2026-03-15")).toEqual({ from: "2026-03-01", to: "2026-03-31" });
    expect(periodRange("month", "2026-04-02")).toEqual({ from: "2026-04-01", to: "2026-04-30" });
  });

  it("février bissextile et décembre ne débordent pas", () => {
    expect(periodRange("month", "2028-02-10")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
    expect(periodRange("month", "2026-02-10")).toEqual({ from: "2026-02-01", to: "2026-02-28" });
    expect(periodRange("month", "2026-12-31")).toEqual({ from: "2026-12-01", to: "2026-12-31" });
  });

  it("le trimestre suit le calendrier réel", () => {
    expect(periodRange("quarter", "2026-02-10")).toEqual({ from: "2026-01-01", to: "2026-03-31" });
    expect(periodRange("quarter", "2026-11-10")).toEqual({ from: "2026-10-01", to: "2026-12-31" });
  });

  it("l'année entière et « tout » sont explicites", () => {
    expect(periodRange("year", "2026-06-01")).toEqual({ from: "2026-01-01", to: "2026-12-31" });
    expect(periodRange("all", "2026-06-01")).toEqual({ from: null, to: null });
  });

  it("une date tombe dans la période, une date absente non", () => {
    expect(inRange("2026-03-01", RANGE_MOIS)).toBe(true);
    expect(inRange("2026-03-31T18:00:00Z", RANGE_MOIS)).toBe(true);
    expect(inRange("2026-02-28", RANGE_MOIS)).toBe(false);
    expect(inRange("2026-04-01", RANGE_MOIS)).toBe(false);
    expect(inRange(null, RANGE_MOIS)).toBe(false);
    expect(inRange(null, { from: null, to: null })).toBe(true);
  });
});

describe("les pourcentages et la trésorerie", () => {
  it("jamais de division par zéro", () => {
    expect(share(5, 0)).toBe(0);
    expect(retentionRate(0, 0)).toBe(0);
    expect(fillRate(10, 0)).toBe(0);
    expect(share(Number.NaN, 10)).toBe(0);
  });

  it("s'arrondissent au pourcentage entier", () => {
    expect(share(1, 3)).toBe(33);
    expect(share(2, 3)).toBe(67);
    expect(retentionRate(18, 20)).toBe(90);
    expect(fillRate(9, 12)).toBe(75);
  });

  it("la trésorerie peut être négative et ignore les valeurs douteuses", () => {
    expect(netCash(100_000, 40_000, 30_000)).toBe(30_000);
    expect(netCash(10_000, 25_000, 0)).toBe(-15_000);
    expect(netCash(Number.NaN, 1, 1)).toBe(-2);
  });
});

// ---------------------------------------------------------------------------

const base: OtrojahSource = {
  students: [
    { status: "active", joinedAt: "2026-03-02", parentId: 1, memorizedPages: 40, classId: 10 },
    { status: "active", joinedAt: "2025-09-01", parentId: 1, memorizedPages: 60, classId: 10 },
    { status: "paused", joinedAt: "2025-09-01", parentId: 2, memorizedPages: 10, classId: null },
    { status: "graduated", joinedAt: "2024-09-01", parentId: 3, memorizedPages: 604, classId: 11 },
  ],
  classes: [
    { id: 10, capacity: 12, status: "active" },
    { id: 11, capacity: 8, status: "active" },
    { id: 12, capacity: 10, status: "archived" },
  ],
  staff: [
    { role: "teacher", jobTitle: "Quran Teacher", status: "active" },
    { role: "teacher", jobTitle: "Teaching assistant", status: "active" },
    { role: "admin", jobTitle: "Director", status: "active" },
    { role: "teacher", jobTitle: "Quran Teacher", status: "inactive" },
  ],
  payments: [
    { amount: 12_000, status: "paid", dueDate: "2026-03-05", paidAt: "2026-03-04", cancelledAt: null },
    { amount: 12_000, status: "pending", dueDate: "2026-03-10", paidAt: null, cancelledAt: null },
    { amount: 9_000, status: "pending", dueDate: "2026-02-10", paidAt: null, cancelledAt: null },
    { amount: 50_000, status: "paid", dueDate: "2026-03-01", paidAt: "2026-03-01", cancelledAt: "2026-03-02" },
    { amount: 7_000, status: "paid", dueDate: "2026-02-01", paidAt: "2026-02-02", cancelledAt: null },
  ],
  expenses: [
    { amount: 4_000, date: "2026-03-03", status: "settled", cancelledAt: null },
    { amount: 1_000, date: "2026-03-04", status: "settled", cancelledAt: "2026-03-05" },
    { amount: 6_000, date: "2026-01-15", status: "settled", cancelledAt: null },
  ],
  payroll: [
    { amount: 30_000, status: "paid", period: "2026-03", paidAt: "2026-03-28", cancelledAt: null },
    { amount: 30_000, status: "due", period: "2026-02", paidAt: null, cancelledAt: null },
  ],
  attendance: [
    { date: "2026-03-15", status: "present" },
    { date: "2026-03-15", status: "absent" },
    { date: "2026-03-14", status: "present" },
  ],
  teacherAttendance: [{ workDate: "2026-03-15", status: "approved" }],
  replacements: [{ status: "active" }, { status: "revoked" }],
  evaluations: [{ status: "pending" }, { status: "completed" }],
  recordings: [{ createdAt: "2026-03-10T10:00:00Z" }, { createdAt: "2026-01-10T10:00:00Z" }],
  gameSessions: [{ createdAt: "2026-03-11T10:00:00Z" }],
  nourania: [{ createdAt: "2026-03-12T10:00:00Z" }],
};

const chiffres = otrojahMetrics(base, RANGE_MOIS, "2026-03-15");

describe("les chiffres d'Otrojah", () => {
  it("compte les élèves, les familles et la rétention", () => {
    expect(chiffres.students.total).toBe(4);
    expect(chiffres.students.active).toBe(2);
    expect(chiffres.students.inactive).toBe(2);
    expect(chiffres.students.families).toBe(3);
    expect(chiffres.students.retention).toBe(75); // 3 élèves non sortis sur 4
    expect(chiffres.students.newInPeriod).toBe(1);
  });

  it("distingue enseignants, assistants et effectif total", () => {
    expect(chiffres.students.teachers).toBe(3);
    expect(chiffres.students.assistants).toBe(1);
    expect(chiffres.students.staff).toBe(3); // l'inactif ne compte pas
  });

  it("ne compte pas une classe archivée dans les places offertes", () => {
    expect(chiffres.classes.total).toBe(2);
    expect(chiffres.classes.capacity).toBe(20);
    expect(chiffres.classes.enrolled).toBe(2);
    expect(chiffres.classes.fill).toBe(10);
  });

  it("exclut les écritures annulées et applique la période", () => {
    expect(chiffres.finance.expected).toBe(24_000); // échéances de mars : 12000 + 12000
    expect(chiffres.finance.received).toBe(12_000); // payé en mars seulement
    expect(chiffres.finance.outstanding).toBe(21_000);
    // Au 15 mars, les deux impayés sont échus : 9 000 (10 février) + 12 000 (10 mars).
    expect(chiffres.finance.overdue).toBe(21_000);
    expect(chiffres.finance.expenses).toBe(4_000); // celle annulée est exclue, janvier hors période
    expect(chiffres.finance.payrollPaid).toBe(30_000);
    expect(chiffres.finance.payrollDue).toBe(30_000);
    expect(chiffres.finance.net).toBe(-22_000); // 12000 encaissé − 4000 dépensé − 30000 de paie
    expect(chiffres.today.overduePayroll).toBe(1);
  });

  it("compte le jour même, pas la veille", () => {
    expect(chiffres.today.attendanceRecorded).toBe(2);
    expect(chiffres.today.absent).toBe(1);
    expect(chiffres.today.teacherAttendance).toBe(1);
    expect(chiffres.today.replacements).toBe(1);
    expect(chiffres.today.pendingEvaluations).toBe(1);
  });

  it("compte l'apprentissage dans la période", () => {
    expect(chiffres.learning.pages).toBe(714); // 40 + 60 + 10 + 604
    expect(chiffres.learning.recitations).toBe(1); // celle de janvier est hors période
    expect(chiffres.learning.gameSessions).toBe(1);
    expect(chiffres.learning.nourania).toBe(1);
  });
});

const aqSource: AqSource = {
  users: [
    { role: "student", status: "active" },
    { role: "student", status: "active" },
    { role: "student", status: "inactive" },
    { role: "teacher", status: "active" },
    { role: "admin", status: "active" },
  ],
  halaqas: [{ status: "active" }, { status: "archived" }],
  enrollments: [
    { status: "active", enrolledAt: "2026-03-01" },
    { status: "active", enrolledAt: "2025-10-01" },
    { status: "ended", enrolledAt: "2026-02-20" },
  ],
  attendance: [{ date: "2026-03-15", status: "absent" }],
  tuition: [
    { amount: 20_000, status: "paid", dueDate: "2026-03-01", paidAt: "2026-03-02", cancelledAt: null },
    { amount: 20_000, status: "pending", dueDate: "2026-02-01", paidAt: null, cancelledAt: null },
  ],
  payroll: [{ amount: 15_000, status: "due", period: "2026-02", paidAt: null, cancelledAt: null }],
  evaluations: [{ date: "2026-03-08" }],
  progress: [{ date: "2026-03-09" }, { date: "2026-01-09" }],
  gameSessions: [{ createdAt: "2026-03-10T10:00:00Z" }],
  nourania: [],
};

describe("les chiffres d'Ahl Al-Quran", () => {
  const aq = aqMetrics(aqSource, RANGE_MOIS, "2026-03-15");

  it("sépare élèves et enseignants, et ne parle pas de familles", () => {
    expect(aq.students.total).toBe(3);
    expect(aq.students.active).toBe(2);
    expect(aq.students.families).toBe(0);
    expect(aq.students.teachers).toBe(1);
    expect(aq.students.retention).toBe(67);
  });

  it("compte les halaqas actives et les inscriptions actives", () => {
    expect(aq.classes.total).toBe(1);
    expect(aq.classes.enrolled).toBe(2);
    expect(aq.classes.fill).toBe(0); // les halaqas n'ont pas de places déclarées
  });

  it("applique la même règle financière que l'autre école", () => {
    expect(aq.finance.expected).toBe(20_000); // seule l'échéance de mars compte
    expect(aq.finance.received).toBe(20_000);
    expect(aq.finance.outstanding).toBe(20_000);
    expect(aq.finance.overdue).toBe(20_000);
    expect(aq.finance.net).toBe(20_000); // pas de dépenses suivies côté AQ
    expect(aq.today.overduePayroll).toBe(1);
  });

  it("compte les progressions de la période seulement", () => {
    expect(aq.learning.progressEntries).toBe(1);
    expect(aq.learning.pendingEvaluations).toBe(1);
  });
});

describe("la vue « les deux écoles »", () => {
  const deux = addMetrics(chiffres, aqMetrics(aqSource, RANGE_MOIS, "2026-03-15"));

  it("additionne les montants et recalcule les pourcentages", () => {
    expect(deux.finance.received).toBe(32_000);
    expect(deux.finance.net).toBe(-2_000);
    expect(deux.students.total).toBe(7);
    expect(deux.students.active).toBe(4);
    expect(deux.students.retention).toBe(57); // 4 actifs sur 7, recalculé
    expect(deux.classes.fill).toBe(20); // 4 occupées sur 20 places
  });

  it("part de zéro proprement", () => {
    expect(addMetrics(emptyMetrics(), emptyMetrics())).toEqual(emptyMetrics());
  });
});
