import Link from "next/link";
import { db } from "@/db";
import { getCurrentUser } from "@/lib/auth";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import {
  aqAttendance, aqEnrollments, aqEvaluations, aqHalaqas, aqProgress, aqTuitionPayments,
  aqUsers, attendance, classes, evaluations, expenses, nouraniaResults, payments, qgSessions,
  recordings, staff, students, teacherAttendance, teacherPayroll, teacherReplacements,
} from "@/db/schema";
import { eq } from "drizzle-orm";
import { requestLocale } from "@/i18n/server";
import { BackButton } from "@/components/ui/back-button";
import { money as moneyCAD } from "@/lib/utils";
import {
  addMetrics, aqMetrics, emptyMetrics, otrojahMetrics, periodRange, share,
  type Metrics, type PeriodKey,
} from "@/lib/control-center";

export const dynamic = "force-dynamic";

/**
 * V5-6.60 / 6.61 — مركز إدارة المدرسة (centre de contrôle).
 *
 * Un seul écran, trois écoles possibles (Otrojah, Ahl Al-Quran, et les deux), quatre
 * blocs : statistiques, opérations du jour, finances, apprentissage. Chaque chiffre
 * mène à l'écran qui le détaille — un indicateur qui ne mène nulle part est une
 * décoration.
 *
 * Règle tenue ici : **aucun chiffre inventé**. Une école dont on n'a pas la charge
 * n'est pas affichée (et pas comptée dans « les deux ») ; un total sans données
 * s'affiche à 0 avec la mention de période, jamais comme s'il était mesuré.
 */

type Lang = "ar" | "fr" | "en";
type SchoolKey = "otrojah" | "ahl-alquran" | "all";

const T = {
  ar: {
    title: "مركز إدارة المدرسة",
    subtitle: "أرقام حقيقية من قاعدة البيانات — للقراءة فقط، لا يُعدَّل أي سجل.",
    schools: "المدرسة", all: "المدرستان", otrojah: "الأترجة", aq: "أهل القرآن",
    periods: "الفترة", month: "هذا الشهر", quarter: "هذا الفصل", year: "هذه السنة", allTime: "كل الفترات",
    stats: "إحصائيات المدرسة", daily: "عمليات اليوم", finance: "النظرة المالية", learning: "نظرة التعلم",
    students: "التلاميذ المسجلون", active: "النشطون", inactive: "غير النشطين", families: "الأسر",
    newIn: "تسجيلات جديدة", withdrawn: "انسحابات", retention: "نسبة البقاء",
    teachers: "المعلمون", assistants: "المساعدون", staffAll: "مجموع الطاقم",
    classes: "الأقسام والحلقات", capacity: "المقاعد", enrolled: "المسجلون", fill: "نسبة الامتلاء",
    attendanceToday: "حضور مسجل اليوم", absentToday: "غياب اليوم", teacherToday: "حضور المعلمين اليوم",
    replacements: "الإنابات النشطة", pendingEval: "تقييمات معلقة", overduePayroll: "رواتب متأخرة",
    expected: "الرسوم المتوقعة", received: "المقبوض", outstanding: "المتبقي", overdue: "متأخر",
    expenses: "المصروفات", payrollPaid: "رواتب مصروفة", payrollDue: "رواتب مستحقة", net: "الرصيد الصافي",
    pages: "صفحات محفوظة", recitations: "تلاوات مرفوعة", games: "جلسات الألعاب",
    nourania: "نتائج النورانية", progress: "تقدم مسجل",
    open: "فتح", empty: "لا بيانات لهذه المدرسة في هذه الفترة.",
    noaccess: "هذا العرض مخصص لإدارة المدرسة.", back: "رجوع",
    eyebrow: "نظرة شاملة",
  },
  fr: {
    title: "Centre de contrôle de l'école",
    subtitle: "Chiffres réels lus dans la base — lecture seule, aucun enregistrement modifié.",
    schools: "École", all: "Les deux écoles", otrojah: "Otrojah", aq: "Ahl Al-Quran",
    periods: "Période", month: "Ce mois", quarter: "Ce trimestre", year: "Cette année", allTime: "Tout",
    stats: "Statistiques de l'école", daily: "Opérations du jour", finance: "Vue financière", learning: "Vue apprentissage",
    students: "Élèves inscrits", active: "Actifs", inactive: "Inactifs", families: "Familles",
    newIn: "Nouvelles inscriptions", withdrawn: "Retraits", retention: "Rétention",
    teachers: "Enseignants", assistants: "Assistants", staffAll: "Effectif total",
    classes: "Classes et halaqas", capacity: "Places", enrolled: "Places occupées", fill: "Remplissage",
    attendanceToday: "Présences saisies aujourd'hui", absentToday: "Absences du jour", teacherToday: "Présences enseignants",
    replacements: "Remplacements actifs", pendingEval: "Évaluations en attente", overduePayroll: "Paies en retard",
    expected: "Scolarité attendue", received: "Encaissé", outstanding: "Restant dû", overdue: "En retard",
    expenses: "Dépenses", payrollPaid: "Paie versée", payrollDue: "Paie due", net: "Trésorerie nette",
    pages: "Pages mémorisées", recitations: "Récitations déposées", games: "Parties jouées",
    nourania: "Résultats Nourania", progress: "Progressions enregistrées",
    open: "Ouvrir", empty: "Aucune donnée pour cette école sur cette période.",
    noaccess: "Cet écran est réservé à la direction.", back: "Retour",
    eyebrow: "Vue d'ensemble",
  },
  en: {
    title: "School control center",
    subtitle: "Real figures read from the database — read-only, no record is modified.",
    schools: "School", all: "Both schools", otrojah: "Otrojah", aq: "Ahl Al-Quran",
    periods: "Period", month: "This month", quarter: "This quarter", year: "This year", allTime: "All time",
    stats: "School statistics", daily: "Today's operations", finance: "Financial view", learning: "Learning view",
    students: "Enrolled students", active: "Active", inactive: "Inactive", families: "Families",
    newIn: "New registrations", withdrawn: "Withdrawals", retention: "Retention",
    teachers: "Teachers", assistants: "Assistants", staffAll: "Total staff",
    classes: "Classes and halaqas", capacity: "Places", enrolled: "Places taken", fill: "Fill rate",
    attendanceToday: "Attendance recorded today", absentToday: "Absences today", teacherToday: "Teacher attendance",
    replacements: "Active replacements", pendingEval: "Pending evaluations", overduePayroll: "Overdue payroll",
    expected: "Expected tuition", received: "Received", outstanding: "Outstanding", overdue: "Overdue",
    expenses: "Expenses", payrollPaid: "Payroll paid", payrollDue: "Payroll due", net: "Net cash flow",
    pages: "Memorised pages", recitations: "Recitations submitted", games: "Games played",
    nourania: "Nourania results", progress: "Progress entries",
    open: "Open", empty: "No data for this school in this period.",
    noaccess: "This screen is for school management only.", back: "Back",
    eyebrow: "Overview",
  },
} as const;

// V5-6.70 — La monnaie de l'école est le dollar canadien : un seul format,
// celui de `utils.money`, pour que le centre de contrôle et les registres
// affichent exactement le même nombre.
const money = (cents: number) => moneyCAD(cents);

function Kpi({ label, value, href, note }: { label: string; value: string | number; href?: string; note?: string }) {
  const corps = (
    <div className="rounded-xl border border-[#e0e6dd] bg-white px-4 py-3 transition hover:border-[#c3d3c0]">
      <p className="text-[10px] uppercase tracking-[0.1em] text-[#8b968d]">{label}</p>
      <p className="mt-1 font-display text-xl text-[#12352a]">{value}</p>
      {note && <p className="mt-0.5 text-[10px] text-[#9aa29b]">{note}</p>}
    </div>
  );
  return href ? <Link href={href} className="block no-underline">{corps}</Link> : corps;
}

function Bloc({ titre, children }: { titre: string; children: React.ReactNode }) {
  return (
    <section className="mb-6">
      <h2 className="mb-3 text-sm font-bold uppercase tracking-[0.12em] text-[#5c6d62]">{titre}</h2>
      <div className="grid gap-2 sm:grid-cols-3 xl:grid-cols-4">{children}</div>
    </section>
  );
}

/** Les écrans qui détaillent chaque chiffre — un lien mort serait pire que pas de lien. */
const LIENS = {
  otrojah: { students: "/dashboard", attendance: "/dashboard", finance: "/admin/finance", payroll: "/admin/finance", evaluations: "/dashboard", games: "/admin/quran-games", recitations: "/dashboard" },
  "ahl-alquran": { students: "/ahl-alquran", attendance: "/ahl-alquran", finance: "/admin/finance", payroll: "/admin/finance", evaluations: "/ahl-alquran/tajweed", games: "/admin/quran-games", recitations: "/ahl-alquran" },
} as const;

export default async function ControlCenterPage({
  searchParams,
}: {
  searchParams: Promise<{ school?: string; period?: string; lang?: string }>;
}) {
  const params = await searchParams;
  const [otrojah, adultes] = await Promise.all([getCurrentUser(), getAqUser()]);
  // V5-6.70 — La langue suit celle de la plateforme, sans réglage à refaire :
  //  1. `?lang=` quand on a cliqué sur un sélecteur ici même ;
  //  2. la préférence enregistrée du compte (users.language / aq users) ;
  //  3. le cookie d'interface (`noor_lang`), posé par le sélecteur du tableau de bord ;
  //  4. le français.
  const preferee = (otrojah?.language ?? adultes?.language ?? null) as Lang | null;
  const navigateur = await requestLocale();
  const lang: Lang = params.lang === "ar" || params.lang === "en" || params.lang === "fr"
    ? params.lang
    : preferee === "ar" || preferee === "en" || preferee === "fr"
      ? preferee
      : (navigateur === "ar" || navigateur === "en" ? navigateur : "fr");
  const w = T[lang];
  const periode: PeriodKey = (["month", "quarter", "year", "all"] as const).includes((params.period ?? "") as PeriodKey)
    ? (params.period as PeriodKey)
    : "month";

  const otAdmin = otrojah?.role === "admin";
  const aqAdmin = adultes?.role === "admin";
  if (!otAdmin && !aqAdmin) {
    return (
      <main dir={lang === "ar" ? "rtl" : "ltr"} className="mx-auto max-w-3xl px-5 py-16">
        <h1 className="font-display text-2xl text-[#12352a]">{w.title}</h1>
        <p className="mt-3 text-sm text-[#5c6d62]">{w.noaccess}</p>
        <Link href="/portal" className="mt-6 inline-block text-sm text-[#2d6148] underline">{w.back}</Link>
      </main>
    );
  }

  const demande: SchoolKey = params.school === "otrojah" || params.school === "ahl-alquran" ? params.school : "all";
  const ecole: SchoolKey = demande === "all" ? (otAdmin && aqAdmin ? "all" : otAdmin ? "otrojah" : "ahl-alquran") : demande;
  const voitOtrojah = otAdmin && (ecole === "otrojah" || ecole === "all");
  const voitAq = aqAdmin && (ecole === "ahl-alquran" || ecole === "all");

  // La date du jour vient de la base : le serveur et la base ne peuvent pas être
  // en désaccord sur « aujourd'hui », ce qui compte pour les échéances.
  const [{ jour }] = await db.execute<{ jour: string }>("select to_char(current_date, 'YYYY-MM-DD') as jour").then((r) => (r as unknown as { rows: { jour: string }[] }).rows ?? (r as unknown as { jour: string }[]));
  const range = periodRange(periode, jour);

  let chiffres: Metrics = emptyMetrics();
  if (voitOtrojah) {
    const [st, cl, stf, pay, exp, pr, att, tatt, repl, ev, rec, qg, no] = await Promise.all([
      db.select({ status: students.status, joinedAt: students.joinedAt, parentId: students.parentId, memorizedPages: students.memorizedPages, classId: students.classId }).from(students),
      db.select({ id: classes.id, capacity: classes.capacity, status: classes.status }).from(classes),
      db.select({ role: staff.role, jobTitle: staff.jobTitle, status: staff.status }).from(staff),
      db.select({ amount: payments.amount, status: payments.status, dueDate: payments.dueDate, paidAt: payments.paidAt, cancelledAt: payments.cancelledAt }).from(payments),
      db.select({ amount: expenses.amount, date: expenses.date, status: expenses.status, cancelledAt: expenses.cancelledAt }).from(expenses),
      db.select({ amount: teacherPayroll.amount, status: teacherPayroll.status, period: teacherPayroll.period, paidAt: teacherPayroll.paidAt, cancelledAt: teacherPayroll.cancelledAt }).from(teacherPayroll).where(eq(teacherPayroll.school, "otrojah")),
      db.select({ date: attendance.date, status: attendance.status }).from(attendance),
      db.select({ workDate: teacherAttendance.workDate, status: teacherAttendance.status }).from(teacherAttendance).where(eq(teacherAttendance.school, "otrojah")),
      db.select({ status: teacherReplacements.status }).from(teacherReplacements).where(eq(teacherReplacements.school, "otrojah")),
      db.select({ status: evaluations.status }).from(evaluations),
      db.select({ createdAt: recordings.createdAt }).from(recordings),
      db.select({ createdAt: qgSessions.createdAt }).from(qgSessions),
      db.select({ createdAt: nouraniaResults.createdAt }).from(nouraniaResults),
    ]);
    chiffres = otrojahMetrics({
      students: st, classes: cl, staff: stf, payments: pay, expenses: exp, payroll: pr,
      attendance: att, teacherAttendance: tatt, replacements: repl, evaluations: ev,
      recordings: rec.map((r) => ({ createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt })),
      gameSessions: qg.map((r) => ({ createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt })),
      nourania: no.map((r) => ({ createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt })),
    }, range, jour);
  }
  if (voitAq) {
    const [us, hl, en, att, tui, pr, ev, pg, qg, no] = await Promise.all([
      db.select({ role: aqUsers.role, status: aqUsers.status }).from(aqUsers),
      db.select({ status: aqHalaqas.status }).from(aqHalaqas),
      db.select({ status: aqEnrollments.status, enrolledAt: aqEnrollments.enrolledAt }).from(aqEnrollments),
      db.select({ date: aqAttendance.date, status: aqAttendance.status }).from(aqAttendance),
      db.select({ amount: aqTuitionPayments.amount, status: aqTuitionPayments.status, dueDate: aqTuitionPayments.dueDate, paidAt: aqTuitionPayments.paidAt, cancelledAt: aqTuitionPayments.cancelledAt }).from(aqTuitionPayments),
      db.select({ amount: teacherPayroll.amount, status: teacherPayroll.status, period: teacherPayroll.period, paidAt: teacherPayroll.paidAt, cancelledAt: teacherPayroll.cancelledAt }).from(teacherPayroll).where(eq(teacherPayroll.school, "ahl-alquran")),
      db.select({ date: aqEvaluations.date }).from(aqEvaluations),
      db.select({ date: aqProgress.date }).from(aqProgress),
      db.select({ createdAt: qgSessions.createdAt }).from(qgSessions),
      db.select({ createdAt: nouraniaResults.createdAt }).from(nouraniaResults),
    ]);
    const aq = aqMetrics({
      users: us, halaqas: hl, attendance: att, tuition: tui, payroll: pr,
      enrollments: en.map((e) => ({ status: e.status, enrolledAt: e.enrolledAt instanceof Date ? e.enrolledAt.toISOString() : e.enrolledAt })),
      evaluations: ev, progress: pg,
      gameSessions: qg.map((r) => ({ createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt })),
      nourania: no.map((r) => ({ createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : r.createdAt })),
    }, range, jour);
    chiffres = ecole === "all" ? addMetrics(chiffres, aq) : aq;
  }

  const lien = ecole === "otrojah" ? LIENS.otrojah : LIENS["ahl-alquran"];
  const url = (s: SchoolKey, p: PeriodKey) => `/admin/overview?school=${s}&period=${p}&lang=${lang}`;
  const ecoleLabel = ecole === "all" ? w.all : ecole === "otrojah" ? w.otrojah : w.aq;
  const periodeLabel = { month: w.month, quarter: w.quarter, year: w.year, all: w.allTime }[periode];

  return (
    <main dir={lang === "ar" ? "rtl" : "ltr"} className="mx-auto min-h-screen max-w-6xl bg-[#f6f5ef] px-4 py-8 sm:px-6">
      {/* V5-6.70 — Un retour visible, en haut.
          V5-6.72 — Le même composant que toutes les autres pages. */}
      <BackButton href={voitOtrojah ? "/dashboard" : "/ahl-alquran"} label={w.back} />
      <header className="mb-6">
        <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[.17em] text-[#9a7b43]">{w.eyebrow}</p>
        <h1 className="font-display text-[25px] leading-tight tracking-[-.025em] text-forest-950">{w.title}</h1>
        <p className="mt-1.5 max-w-2xl text-[12px] leading-5 text-[#7c877f]">{w.subtitle}</p>
      </header>

      <div className="mb-6 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
        <span className="font-semibold text-[#5c6d62]">{w.schools}</span>
        {(otAdmin && aqAdmin ? (["all", "otrojah", "ahl-alquran"] as SchoolKey[]) : ["otrojah" as SchoolKey, "ahl-alquran" as SchoolKey].filter((s) => (s === "otrojah" ? otAdmin : aqAdmin))).map((s) => (
          <Link key={s} href={url(s, periode)} className={`rounded-lg border px-3 py-1 ${ecole === s ? "border-[#2d6148] bg-[#eef4ea] font-semibold text-[#12352a]" : "border-[#e0e6dd] text-[#5c6d62]"}`}>
            {s === "all" ? w.all : s === "otrojah" ? w.otrojah : w.aq}
          </Link>
        ))}
        <span className="ms-4 font-semibold text-[#5c6d62]">{w.periods}</span>
        {(["month", "quarter", "year", "all"] as PeriodKey[]).map((p) => (
          <Link key={p} href={url(ecole, p)} className={`rounded-lg border px-3 py-1 ${periode === p ? "border-[#2d6148] bg-[#eef4ea] font-semibold text-[#12352a]" : "border-[#e0e6dd] text-[#5c6d62]"}`}>
            {{ month: w.month, quarter: w.quarter, year: w.year, all: w.allTime }[p]}
          </Link>
        ))}
        <span className="ms-4 text-[#9aa29b]">{ecoleLabel} · {periodeLabel} · {jour}</span>
      </div>

      {chiffres.students.total === 0 && chiffres.classes.total === 0 ? (
        <p className="rounded-xl border border-[#e0e6dd] bg-white p-5 text-sm text-[#7b887e]">{w.empty}</p>
      ) : (
        <>
          <Bloc titre={w.stats}>
            <Kpi label={w.students} value={chiffres.students.total} href={lien.students} />
            <Kpi label={w.active} value={chiffres.students.active} href={lien.students} />
            <Kpi label={w.inactive} value={chiffres.students.inactive} href={lien.students} />
            <Kpi label={w.retention} value={`${chiffres.students.retention} %`} />
            <Kpi label={w.families} value={chiffres.students.families} />
            <Kpi label={w.newIn} value={chiffres.students.newInPeriod} note={periodeLabel} href={lien.students} />
            <Kpi label={w.withdrawn} value={chiffres.students.withdrawnInPeriod} note={periodeLabel} />
            <Kpi label={w.teachers} value={chiffres.students.teachers} />
            <Kpi label={w.assistants} value={chiffres.students.assistants} />
            <Kpi label={w.staffAll} value={chiffres.students.staff} />
            <Kpi label={w.classes} value={chiffres.classes.total} href={lien.students} />
            <Kpi label={w.fill} value={chiffres.classes.capacity ? `${chiffres.classes.fill} %` : "—"} note={chiffres.classes.capacity ? `${chiffres.classes.enrolled} / ${chiffres.classes.capacity} ${w.enrolled}` : undefined} />
          </Bloc>

          <Bloc titre={w.daily}>
            <Kpi label={w.attendanceToday} value={chiffres.today.attendanceRecorded} href={lien.attendance} />
            <Kpi label={w.absentToday} value={chiffres.today.absent} href={lien.attendance} />
            <Kpi label={w.teacherToday} value={chiffres.today.teacherAttendance} href={lien.attendance} />
            <Kpi label={w.replacements} value={chiffres.today.replacements} />
            <Kpi label={w.pendingEval} value={chiffres.today.pendingEvaluations} href={lien.evaluations} />
            <Kpi label={w.overduePayroll} value={chiffres.today.overduePayroll} href={lien.payroll} />
          </Bloc>

          <Bloc titre={w.finance}>
            <Kpi label={w.expected} value={money(chiffres.finance.expected)} note={periodeLabel} href={lien.finance} />
            <Kpi label={w.received} value={money(chiffres.finance.received)} note={periodeLabel} href={lien.finance} />
            <Kpi label={w.outstanding} value={money(chiffres.finance.outstanding)} href={lien.finance} />
            <Kpi label={w.overdue} value={money(chiffres.finance.overdue)} href={lien.finance} />
            <Kpi label={w.expenses} value={money(chiffres.finance.expenses)} note={periodeLabel} href={lien.finance} />
            <Kpi label={w.payrollPaid} value={money(chiffres.finance.payrollPaid)} note={periodeLabel} href={lien.payroll} />
            <Kpi label={w.payrollDue} value={money(chiffres.finance.payrollDue)} href={lien.payroll} />
            <Kpi label={w.net} value={money(chiffres.finance.net)} note={`${share(chiffres.finance.received, chiffres.finance.expected)} %`} href={lien.finance} />
          </Bloc>

          <Bloc titre={w.learning}>
            <Kpi label={w.pages} value={chiffres.learning.pages} href={lien.students} />
            <Kpi label={w.recitations} value={chiffres.learning.recitations} note={periodeLabel} href={lien.recitations} />
            <Kpi label={w.progress} value={chiffres.learning.progressEntries} note={periodeLabel} />
            <Kpi label={w.games} value={chiffres.learning.gameSessions} note={periodeLabel} href={lien.games} />
            <Kpi label={w.nourania} value={chiffres.learning.nourania} note={periodeLabel} />
            <Kpi label={w.pendingEval} value={chiffres.learning.pendingEvaluations} href={lien.evaluations} />
          </Bloc>
        </>
      )}

      <footer className="mt-8 flex flex-wrap gap-4 text-xs text-[#5c6d62]">
        <Link href={voitOtrojah ? "/dashboard" : "/ahl-alquran"} className="underline">{w.back}</Link>
        <span className="text-[#9aa29b]">·</span>
        <Link href={`/admin/overview?school=${ecole}&period=${periode}&lang=${lang === "ar" ? "fr" : "ar"}`} className="underline">
          {lang === "ar" ? "Français" : "العربية"}
        </Link>
        <Link href={`/admin/overview?school=${ecole}&period=${periode}&lang=${lang === "en" ? "fr" : "en"}`} className="underline">
          {lang === "en" ? "Français" : "English"}
        </Link>
      </footer>
    </main>
  );
}
