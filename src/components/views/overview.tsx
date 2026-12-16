"use client";

/**
 * V5-6.63 — La vue d'ensemble répond à **une** question par rôle.
 *
 * Avant : un même écran pour tout le monde, plus un « Centre de contrôle »
 * séparé qui montrait la même école autrement. La direction devait ouvrir trois
 * diapositives pour savoir où en était l'école (élèves, personnel, argent), et un
 * enseignant n'y trouvait ni ses classes ni son pointage.
 *
 * Après : la première diapositive parle la langue de celui qui la regarde.
 *
 *  - **direction** — l'école entière : élèves, présence du jour, équipe (heures,
 *    corrections), argent (encaissé, en attente, dépenses du mois) ;
 *  - **enseignant** — sa journée : ses classes, ses élèves, son pointage, ses
 *    heures à valider, ce qui reste à corriger ;
 *  - **parent / élève** — l'enfant : objectif du jour, présence, devoirs, dernier
 *    retour de l'enseignant.
 *
 * Les chiffres viennent de `lib/overview-sheet.ts` (pur, testé) et des données
 * déjà chargées. Ce qui n'est pas encore mesuré s'affiche « — », jamais « 0 ».
 * Le centre de contrôle reste accessible par son lien — il n'a plus sa propre
 * entrée dans la navigation, c'est tout.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight, ArrowUpRight, BookCheck, CalendarDays, CheckCircle2, ClipboardCheck,
  Clock3, Coins, Flame, Gauge, GraduationCap, Sparkles, Users, Video, Wallet,
} from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { useSchool } from "@/components/school-context";
import { authFetch } from "@/lib/client-session";
import { Avatar, Badge, Button, EmptyState, Progress, SectionHeading, StatusBadge } from "@/components/ui";
import { localDate } from "@/lib/planner";
import { cn, formatDate, formatNumber, money } from "@/lib/utils";
import { adminSheet, familySheet, teacherSheet, type TeachingSummaryPayload } from "@/lib/overview-sheet";
import { EMPTY_FILTER, filterLabel, filterableTeachers, isFilterActive, scopeData, type DashboardFilter } from "@/lib/dashboard-filters";

const card = "card p-5 sm:p-6";

/** Une tuile de chiffre : libellé, valeur, note, icône. */
function Tile({ label, value, note, icon: Icon, tone }: { label: string; value: string | number; note?: string; icon: typeof Users; tone: string }) {
  return (
    <div className="card p-5">
      <div className="flex items-start justify-between">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-medium text-[var(--ink-muted)]">{label}</p>
          <p className="mt-2 font-display text-[29px] leading-none tracking-[-.03em] text-forest-950">{value}</p>
        </div>
        <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", tone)}><Icon size={18} /></span>
      </div>
      {note && <p className="mt-2 truncate text-[10px] text-[var(--ink-faint)]">{note}</p>}
    </div>
  );
}

/** L'en-tête de la vue d'ensemble : un mot d'accueil, un résumé, deux actions. */
function Hero({ eyebrow, title, accent, line, primary, secondary }: {
  eyebrow: string; title: string; accent: string; line: string;
  primary: { label: string; onClick: () => void }; secondary: { label: string; onClick: () => void };
}) {
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="relative overflow-hidden rounded-[24px] bg-forest-950 px-6 py-7 text-white shadow-[0_20px_55px_rgba(16,46,37,.12)] sm:px-8">
      <div className="absolute inset-0 opacity-40" style={{ background: "radial-gradient(circle at 82% 25%, color-mix(in srgb, var(--tone-green) 33%, transparent), transparent 32%), radial-gradient(circle at 20% 120%, color-mix(in srgb, var(--tone-gold) 20%, transparent), transparent 45%)" }} />
      <div className="relative z-10">
        <p className="mb-4 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.18em] text-[var(--tone-gold-light)]"><span className="h-px w-7 bg-[var(--tone-gold-light)]" />{eyebrow}</p>
        <h2 className="font-display text-[clamp(26px,3.4vw,40px)] leading-[1.12] tracking-[-.03em] text-balance">
          {title}<br /><em className="font-normal text-[var(--tone-gold-light)]">{accent}</em>
        </h2>
        <p className="mt-4 max-w-2xl text-[13px] leading-6 text-white/55">{line}</p>
        <div className="mt-6 flex flex-wrap gap-2.5">
          <Button variant="gold" onClick={primary.onClick}>{primary.label}<ArrowRight size={15}  className="rtl:rotate-180" /></Button>
          <Button onClick={secondary.onClick} className="border border-white/15 bg-white/[.06] text-white shadow-none hover:bg-white/10">{secondary.label}</Button>
        </div>
      </div>
    </motion.div>
  );
}

/** Le lien vers le centre de contrôle — il n'a plus d'entrée de navigation. */
function ControlCenterLink({ label, hint }: { label: string; hint: string }) {
  const { t } = useI18n();
  return (
    <Link href="/admin/overview" className="flex items-center gap-4 rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-4 transition hover:border-[var(--line-strong)] hover:bg-white">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--surface-3)] text-forest-700"><Gauge size={18} /></span>
      <span className="min-w-0 flex-1">
        <span className="block text-xs font-semibold text-forest-950">{label}</span>
        <span className="mt-1 block text-[10px] leading-4 text-[var(--ink-muted)]">{hint}</span>
      </span>
      <span className="hidden text-[10px] font-semibold text-forest-700 sm:flex sm:items-center sm:gap-1">{t("Open")}<ArrowUpRight size={13} /></span>
    </Link>
  );
}

export function OverviewView() {
  const { user, data, activeStudent, navigate } = useSchool();
  const date = localDate();
  const isAdmin = user.role === "admin";
  const isTeacher = user.role === "teacher";
  const myStaffId = data.staff.find((member) => member.userId === user.id)?.id ?? null;
  const [summary, setSummary] = useState<TeachingSummaryPayload | null>(null);

  // Les heures enseignantes ne sont pas dans les données de l'école : une seule
  // requête, la même route que la feuille d'heures, et seulement pour qui en a
  // l'usage. Un échec réseau laisse les tuiles concernées à « — ».
  useEffect(() => {
    if (!isAdmin && !(isTeacher && myStaffId !== null)) return;
    let alive = true;
    authFetch(`/api/teacher-attendance?school=otrojah&view=summary&period=${date.slice(0, 7)}`)
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => { if (alive && payload) setSummary(payload as TeachingSummaryPayload); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [isAdmin, isTeacher, myStaffId, date]);

  if (isAdmin) return <AdminHome summary={summary} date={date} />;
  if (isTeacher) return <TeacherHome summary={summary} staffId={myStaffId} date={date} />;
  return <FamilyHome studentId={activeStudent?.id ?? data.students[0]?.id ?? 0} date={date} navigate={navigate} />;
}

// ---------------------------------------------------------------------------
// Direction
// ---------------------------------------------------------------------------

function AdminHome({ summary, date }: { summary: TeachingSummaryPayload | null; date: string }) {
  const { t } = useI18n();
  const { user, data, navigate } = useSchool();
  /**
   * V5-6.79 — Filtres halaqa et enseignant.
   *
   * Le calcul n'est pas dupliqué : on réduit les données, puis on appelle le
   * même `adminSheet`. Deux arithmétiques parallèles finiraient par diverger.
   */
  const [filtreHalaqa, setFiltreHalaqa] = useState<number | null>(null);
  const [filtreEnseignant, setFiltreEnseignant] = useState<number | null>(null);
  const filtre: DashboardFilter = { classId: filtreHalaqa, staffId: filtreEnseignant };
  const scoped = scopeData(data, isFilterActive(filtre) ? filtre : EMPTY_FILTER);
  const numbers = adminSheet(scoped, date, summary);
  const struggling = scoped.students
    .map((student) => {
      const own = scoped.memorizations.filter((item) => item.studentId === student.id);
      const mastery = own.length ? own.reduce((sum, item) => sum + item.mastery, 0) / own.length : 100;
      const overdue = scoped.revisions.filter((item) => item.studentId === student.id && !item.completedAt && item.scheduledFor < date).length;
      const risk = Math.round((100 - mastery) + overdue * 9 + Math.max(0, 4 - student.streak) * 5);
      return { student, mastery: Math.round(mastery), overdue, risk };
    })
    .sort((a, b) => b.risk - a.risk)
    .slice(0, 3);
  const hours = summary?.totals?.approvedMinutes;

  return (
    <div className="space-y-6">
      <Hero
        eyebrow={t("Your school at a glance")}
        title={t("Good morning, {name}.", { name: user.name.split(" ")[0] })}
        accent={t("The whole school, on one screen.")}
        line={t("{learners} active learners in {classes} circles, {teachers} teachers. {attendance} recorded today, {amount} still to collect.", {
          learners: numbers.learners.active, classes: numbers.learners.classes, teachers: numbers.staff.teachers,
          attendance: numbers.attendanceToday.registered === 0 ? t("no attendance") : t("{n} present", { n: numbers.attendanceToday.present }),
          amount: money(numbers.finance.pending),
        })}
        primary={{ label: t("Open school management"), onClick: () => navigate("school") }}
        secondary={{ label: t("School finances"), onClick: () => navigate("finance") }}
      />

      <div className="flex flex-wrap items-end gap-3 rounded-2xl border border-[var(--line)] bg-white p-3">
        <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-faint)]">{t("Filter by Halaqa")}
          <select className="input mt-1 block" value={filtreHalaqa ?? ""} onChange={(event) => setFiltreHalaqa(event.target.value ? Number(event.target.value) : null)}>
            <option value="">{t("All Halaqas")}</option>
            {data.classes.map((group) => <option key={group.id} value={group.id}>{group.name}</option>)}
          </select>
        </label>
        <label className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-faint)]">{t("Filter by teacher")}
          <select className="input mt-1 block" value={filtreEnseignant ?? ""} onChange={(event) => setFiltreEnseignant(event.target.value ? Number(event.target.value) : null)}>
            <option value="">{t("All teachers")}</option>
            {filterableTeachers(data).map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select>
        </label>
        {isFilterActive(filtre) && <><span className="text-[11px] text-[var(--ink-muted)]">{t("Filtered view: {label}", { label: filterLabel(data, filtre) })}</span><Button size="sm" variant="ghost" onClick={() => { setFiltreHalaqa(null); setFiltreEnseignant(null); }}>{t("Clear filter")}</Button></>}
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile icon={Users} tone="bg-[var(--tone-green-soft)] text-[var(--tone-green)]" label={t("Active learners")} value={formatNumber(numbers.learners.active)} note={t("{n} class groups", { n: numbers.learners.classes })} />
        <Tile icon={CheckCircle2} tone="bg-[var(--tone-sea-soft)] text-[var(--tone-sea)]" label={t("Present today")} value={numbers.attendanceToday.rate === null ? "—" : `${numbers.attendanceToday.rate}%`} note={numbers.attendanceToday.registered === 0 ? t("No register yet") : t("{present} present · {absent} absent", { present: numbers.attendanceToday.present, absent: numbers.attendanceToday.absent })} />
        <Tile icon={GraduationCap} tone="bg-[var(--tone-gold-soft)] text-[var(--tone-gold)]" label={t("Teaching team")} value={formatNumber(numbers.staff.teachers)} note={typeof hours === "number" ? t("{h} h approved this month", { h: (Math.round(hours) / 60).toFixed(1) }) : t("Hours loading…")} />
        <Tile icon={Coins} tone="bg-[var(--tone-plum-soft)] text-[var(--tone-plum)]" label={t("Tuition received")} value={money(numbers.finance.received)} note={t("{amount} outstanding", { amount: money(numbers.finance.pending) })} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.05fr_.95fr]">
        <section className={card}>
          <SectionHeading
            eyebrow={t("Money")}
            title={t("School finances")}
            description={t("What came in, what is still owed, what went out this month.")}
            action={<Button size="sm" variant="ghost" onClick={() => navigate("finance")}>{t("Open finance")}<ArrowRight size={13}  className="rtl:rotate-180" /></Button>}
          />
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl bg-[var(--tone-green-soft)] p-3.5"><p className="text-[10px] text-[var(--ink-muted)]">{t("Received")}</p><strong className="mt-1 block font-display text-lg text-forest-950">{money(numbers.finance.received)}</strong></div>
            <div className="rounded-xl bg-[var(--tone-gold-soft)] p-3.5"><p className="text-[10px] text-[var(--tone-gold)]">{t("Outstanding")}</p><strong className="mt-1 block font-display text-lg text-[var(--tone-gold)]">{money(numbers.finance.pending)}</strong></div>
            <div className="rounded-xl bg-[var(--tone-plum-soft)] p-3.5"><p className="text-[10px] text-[var(--tone-plum)]">{t("Expenses this month")}</p><strong className="mt-1 block font-display text-lg text-[var(--tone-plum)]">{money(numbers.finance.expensesThisMonth)}</strong></div>
          </div>
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-3.5 py-2.5">
            <span className="text-[11px] font-semibold text-[var(--ink-muted)]">{t("Balance this month")}</span>
            <span className="font-display text-base text-forest-950">{money(numbers.finance.received - numbers.finance.expensesThisMonth)}</span>
          </div>
        </section>

        <section className={card}>
          <SectionHeading
            eyebrow={t("People")}
            title={t("Your team today")}
            description={t("Who is teaching, how many hours are approved, what still needs a signature.")}
            action={<Button size="sm" variant="ghost" onClick={() => navigate("school")}>{t("Manage staff")}<ArrowRight size={13}  className="rtl:rotate-180" /></Button>}
          />
          <div className="grid gap-2.5 sm:grid-cols-3">
            <div className="rounded-xl bg-[var(--surface-3)] p-3.5"><p className="text-[10px] text-[var(--ink-muted)]">{t("Teachers")}</p><strong className="mt-1 block font-display text-lg">{formatNumber(numbers.staff.teachers)}</strong></div>
            <div className="rounded-xl bg-[var(--tone-sea-soft)] p-3.5"><p className="text-[10px] text-[var(--tone-sea)]">{t("Active staff")}</p><strong className="mt-1 block font-display text-lg">{formatNumber(numbers.staff.activeStaff)}</strong></div>
            <div className="rounded-xl bg-[var(--tone-gold-soft)] p-3.5"><p className="text-[10px] text-[var(--tone-gold)]">{t("Corrections to review")}</p><strong className="mt-1 block font-display text-lg">{numbers.staff.corrections === null ? "—" : formatNumber(numbers.staff.corrections)}</strong></div>
          </div>
          <div className="mt-3 space-y-2">
            {[
              { label: t("Evaluations scheduled"), value: numbers.work.evaluationsPending, go: "teaching" },
              { label: t("Revision sessions due"), value: numbers.work.revisionsDue, go: "learning" },
              { label: t("Assignments in progress"), value: numbers.work.assignmentsOpen, go: "teaching" },
            ].map((row) => (
              <button key={row.label} type="button" onClick={() => navigate(row.go)} className="flex w-full items-center justify-between gap-2 rounded-xl border border-[var(--line)] px-3.5 py-2.5 text-start transition hover:border-[var(--line-strong)] hover:bg-[var(--surface-2)]">
                <span className="text-[11px] text-[var(--ink-muted)]">{row.label}</span>
                <span className="flex items-center gap-2"><strong className="text-[11px] text-forest-950">{formatNumber(row.value)}</strong><ArrowRight size={12} className="rtl:rotate-180 text-[var(--ink-faint)]" /></span>
              </button>
            ))}
          </div>
        </section>
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.25fr_.75fr]">
        <section className={card}>
          <SectionHeading
            eyebrow={t("Early support")}
            title={t("Learners who need a closer look")}
            description={t("Risk combines low retention, overdue Morajaa and broken consistency — never memorisation speed alone.")}
            action={<Button size="sm" variant="ghost" onClick={() => navigate("students")}>{t("All students")}<ArrowRight size={13}  className="rtl:rotate-180" /></Button>}
          />
          {struggling.length ? (
            <div className="space-y-2">
              {struggling.map(({ student, mastery, overdue }) => (
                <button key={student.id} type="button" onClick={() => navigate("students")} className="flex w-full items-center gap-3 rounded-xl border border-transparent p-3 text-start transition hover:border-[var(--line)] hover:bg-[var(--surface-2)]">
                  <Avatar name={student.name} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold text-forest-950">{student.name}</span>
                    <span className="mt-1 block text-[10px] text-[var(--ink-muted)]">{t("{m}% mastery · {n} overdue revisions · {s}-day streak", { m: mastery, n: overdue, s: student.streak })}</span>
                  </span>
                  <span className="hidden w-20 sm:block"><Progress value={mastery} color={mastery < 60 ? "var(--tone-clay)" : "var(--tone-gold)"} /></span>
                  <ArrowRight size={14} className="rtl:rotate-180 text-[var(--ink-faint)]" />
                </button>
              ))}
            </div>
          ) : <EmptyState icon={Users} title={t("Every learner looks steady")} description={t("No one is showing a retention or consistency signal today.")} />}
        </section>

        <div className="space-y-3">
          <ControlCenterLink label={t("School control center")} hint={t("Compare a month, a term or a year — the same numbers, period by period.")} />
          <section className={card}>
            <SectionHeading eyebrow={t("This week")} title={t("What is coming")} action={<Button size="sm" variant="ghost" onClick={() => navigate("calendar")}>{t("Calendar")}<ArrowRight size={12}  className="rtl:rotate-180" /></Button>} />
            {data.events.filter((event) => event.startDate >= date).sort((a, b) => a.startDate.localeCompare(b.startDate)).slice(0, 3).map((event) => (
              <div key={event.id} className="flex items-center gap-3 border-b border-[var(--line)] py-2.5 last:border-0">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--surface-3)] text-center">
                  <span><span className="block font-display text-base leading-none">{new Date(`${event.startDate}T12:00:00`).getDate()}</span><span className="mt-0.5 block text-[8px] uppercase text-[var(--ink-muted)]">{formatDate(event.startDate, { month: "short" })}</span></span>
                </span>
                <span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-semibold">{event.title}</span><span className="mt-0.5 block truncate text-[9px] text-[var(--ink-faint)]">{event.location} · {event.type}</span></span>
              </div>
            ))}
            {!data.events.filter((event) => event.startDate >= date).length && <p className="py-3 text-[11px] text-[var(--ink-muted)]">{t("Nothing scheduled yet.")}</p>}
          </section>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Enseignant
// ---------------------------------------------------------------------------

function TeacherHome({ summary, staffId, date }: { summary: TeachingSummaryPayload | null; staffId: number | null; date: string }) {
  const { t } = useI18n();
  const { user, data, navigate } = useSchool();
  const numbers = teacherSheet(data, staffId, date, summary);
  const myLearnerIds = new Set(data.students.filter((student) => student.teacherId === staffId || numbers.classes.some((group) => group.id === student.classId)).map((student) => student.id));
  const watching = data.students
    .filter((student) => myLearnerIds.has(student.id))
    .map((student) => {
      const own = data.memorizations.filter((item) => item.studentId === student.id);
      const mastery = own.length ? own.reduce((sum, item) => sum + item.mastery, 0) / own.length : 100;
      const overdue = data.revisions.filter((item) => item.studentId === student.id && !item.completedAt && item.scheduledFor < date).length;
      return { student, mastery: Math.round(mastery), overdue };
    })
    .filter((row) => row.mastery < 70 || row.overdue > 0)
    .sort((a, b) => a.mastery - b.mastery)
    .slice(0, 3);

  return (
    <div className="space-y-6">
      <Hero
        eyebrow={t("Your day at a glance")}
        title={t("Good morning, {name}.", { name: user.name.split(" ")[0] })}
        accent={t("Your circles, your hours, your corrections.")}
        line={t("{learners} learners across {classes} circles. {attendance} recorded with you today, {hours} approved this month.", {
          learners: numbers.learners, classes: numbers.classes.length,
          attendance: numbers.attendanceToday.registered === 0 ? t("no attendance") : t("{n} present", { n: numbers.attendanceToday.present }),
          hours: numbers.hoursMinutes === null ? t("hours loading") : t("{h} h", { h: (numbers.hoursMinutes / 60).toFixed(1) }),
        })}
        primary={{ label: t("My classes"), onClick: () => navigate("school") }}
        secondary={{ label: t("Teaching tools"), onClick: () => navigate("teaching") }}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile icon={Users} tone="bg-[var(--tone-green-soft)] text-[var(--tone-green)]" label={t("My learners")} value={formatNumber(numbers.learners)} note={t("{n} class groups", { n: numbers.classes.length })} />
        <Tile icon={CheckCircle2} tone="bg-[var(--tone-sea-soft)] text-[var(--tone-sea)]" label={t("Present today")} value={numbers.attendanceToday.rate === null ? "—" : `${numbers.attendanceToday.rate}%`} note={numbers.attendanceToday.registered === 0 ? t("No register yet") : t("{present} of {total} recorded", { present: numbers.attendanceToday.present, total: numbers.attendanceToday.registered })} />
        <Tile icon={Clock3} tone="bg-[var(--tone-gold-soft)] text-[var(--tone-gold)]" label={t("Approved hours")} value={numbers.hoursMinutes === null ? "—" : (numbers.hoursMinutes / 60).toFixed(1)} note={t("This month, signed by management")} />
        <Tile icon={ClipboardCheck} tone="bg-[var(--tone-plum-soft)] text-[var(--tone-plum)]" label={t("To grade")} value={formatNumber(numbers.toGrade)} note={t("{n} evaluations scheduled", { n: numbers.evaluationsPending })} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.15fr_.85fr]">
        <section className={card}>
          <SectionHeading eyebrow={t("Today")} title={t("My classes")} description={t("Room, schedule and the meeting link of each circle you hold.")} action={<Button size="sm" variant="ghost" onClick={() => navigate("school")}>{t("Open management")}<ArrowRight size={13}  className="rtl:rotate-180" /></Button>} />
          {numbers.classes.length ? numbers.classes.map((group) => (
            <div key={group.id} className="flex flex-wrap items-center gap-3 border-b border-[var(--line)] py-3 last:border-0">
              <span className="min-w-0 flex-1">
                <span className="block text-xs font-semibold text-forest-950">{group.name}</span>
                <span className="mt-1 block text-[10px] text-[var(--ink-muted)]">{group.schedule} · {group.room}</span>
              </span>
              <Badge tone="green">{t("{n} learners", { n: group.learners })}</Badge>
              {group.meetingUrl && <a href={group.meetingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--line-strong)] px-2.5 py-1.5 text-[10px] font-semibold text-[var(--tone-green)] hover:bg-[var(--surface-2)]"><Video size={12} />{t("Join")}</a>}
            </div>
          )) : <EmptyState icon={GraduationCap} title={t("No class assigned yet")} description={t("Management assigns circles; yours will appear here.")} />}
        </section>

        <div className="space-y-3">
          <section className={card}>
            <SectionHeading eyebrow={t("Waiting for you")} title={t("What still needs you")} />
            {[
              { icon: ClipboardCheck, label: t("Assignments to grade"), value: numbers.toGrade, go: "teaching" },
              { icon: CalendarDays, label: t("Evaluations scheduled"), value: numbers.evaluationsPending, go: "teaching" },
              { icon: Clock3, label: t("Corrections to justify"), value: numbers.corrections === null ? null : numbers.corrections, go: "school" },
            ].map((row) => (
              <button key={row.label} type="button" onClick={() => navigate(row.go)} className="flex w-full items-center gap-3 rounded-xl border border-[var(--line)] px-3.5 py-2.5 text-start transition hover:border-[var(--line-strong)] hover:bg-[var(--surface-2)]">
                <row.icon size={15} className="text-[var(--tone-gold)]" />
                <span className="flex-1 text-[11px] text-[var(--ink-muted)]">{row.label}</span>
                <strong className="text-[11px] text-forest-950">{row.value === null ? "—" : formatNumber(row.value)}</strong>
                <ArrowRight size={12} className="rtl:rotate-180 text-[var(--ink-faint)]" />
              </button>
            ))}
          </section>
          <section className={card}>
            <SectionHeading eyebrow={t("Early support")} title={t("Learners to check")} action={<Button size="sm" variant="ghost" onClick={() => navigate("students")}>{t("All")}<ArrowRight size={12}  className="rtl:rotate-180" /></Button>} />
            {watching.length ? watching.map(({ student, mastery, overdue }) => (
              <div key={student.id} className="flex items-center gap-3 border-b border-[var(--line)] py-2.5 last:border-0">
                <Avatar name={student.name} size="sm" />
                <span className="min-w-0 flex-1"><span className="block truncate text-[11px] font-semibold">{student.name}</span><span className="block text-[9px] text-[var(--ink-faint)]">{t("{m}% mastery · {n} overdue", { m: mastery, n: overdue })}</span></span>
              </div>
            )) : <p className="py-2 text-[11px] text-[var(--ink-muted)]">{t("Nothing flagged in your circles.")}</p>}
          </section>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Parent / élève
// ---------------------------------------------------------------------------

function FamilyHome({ studentId, date, navigate }: { studentId: number; date: string; navigate: (view: string) => void }) {
  const { t } = useI18n();
  const { user, data } = useSchool();
  const student = data.students.find((item) => item.id === studentId);
  const numbers = familySheet(data, studentId, date);
  const achievements = data.achievements.filter((item) => item.studentId === studentId).sort((a, b) => b.id - a.id).slice(0, 3);
  const memories = data.memorizations.filter((item) => item.studentId === studentId).slice(0, 4);
  const isParent = user.role === "parent";

  if (!student) return <EmptyState icon={Users} title={t("No learner linked to this account")} description={t("Ask the school office to link your file.")} />;

  return (
    <div className="space-y-6">
      <Hero
        eyebrow={isParent ? t("{name}’s Quran journey", { name: student.name.split(" ")[0] }) : t("Your Quran journey, {name}", { name: student.name.split(" ")[0] })}
        title={isParent ? t("Here is {name}’s day.", { name: student.name.split(" ")[0] }) : t("A little Quran today,")}
        accent={t("a lasting connection tomorrow.")}
        line={numbers.goalCompletion === null
          ? t("No daily goal has been set yet. Your teacher’s plan will appear here.")
          : t("Today’s plan is {done}% complete — {a} of {b} new Ayahs and {c} of {d} revised.", {
              done: numbers.goalCompletion,
              a: numbers.goal?.memorizedCompleted ?? 0, b: numbers.goal?.memorizationTarget ?? 0,
              c: numbers.goal?.revisedCompleted ?? 0, d: numbers.goal?.revisionTarget ?? 0,
            })}
        primary={{ label: t("Begin today’s practice"), onClick: () => navigate("learning") }}
        secondary={{ label: t("See the journey"), onClick: () => navigate("family") }}
      />

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Tile icon={BookCheck} tone="bg-[var(--tone-green-soft)] text-[var(--tone-green)]" label={t("Today’s goal")} value={numbers.goalCompletion === null ? "—" : `${numbers.goalCompletion}%`} note={numbers.goal ? t("{a} new · {b} revised", { a: numbers.goal.memorizationTarget, b: numbers.goal.revisionTarget }) : t("Not set yet")} />
        <Tile icon={CheckCircle2} tone="bg-[var(--tone-sea-soft)] text-[var(--tone-sea)]" label={t("Attendance")} value={numbers.attendanceRate === null ? "—" : `${numbers.attendanceRate}%`} note={t("{n} sessions recorded", { n: numbers.sessions })} />
        <Tile icon={ClipboardCheck} tone="bg-[var(--tone-gold-soft)] text-[var(--tone-gold)]" label={t("Homework open")} value={formatNumber(numbers.openAssignments)} note={t("{n} revisions ready", { n: numbers.revisionsDue })} />
        <Tile icon={Sparkles} tone="bg-[var(--tone-plum-soft)] text-[var(--tone-plum)]" label={t("Noor points")} value={formatNumber(student.points)} note={t("Level {n} learner", { n: Math.floor(student.points / 500) + 1 })} />
      </div>

      <div className="grid gap-6 xl:grid-cols-[1.15fr_.85fr]">
        <section className={card}>
          <SectionHeading eyebrow={t("Memorisation library")} title={t("Surahs & passages at home")} action={<Button size="sm" variant="ghost" onClick={() => navigate("learning")}>{t("Full tracker")}<ArrowRight size={12}  className="rtl:rotate-180" /></Button>} />
          {memories.length ? memories.map((memory) => (
            <div key={memory.id} className="flex items-center gap-3 border-b border-[var(--line)] py-2.5 last:border-0">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--tone-green-soft)] text-forest-700"><BookCheck size={15} /></span>
              <div className="min-w-0 flex-1">
                <div className="flex justify-between text-[11px]"><p className="truncate font-semibold">{memory.surahName} <span className="font-normal text-[var(--ink-faint)]">{memory.fromAyah}–{memory.toAyah}</span></p><span className="font-semibold">{memory.mastery}%</span></div>
                <Progress value={memory.mastery} className="mt-1.5" />
              </div>
            </div>
          )) : <EmptyState icon={BookCheck} title={t("No passages tracked yet")} description={t("Your first memorised Surah appears here after a teaching session.")} />}
        </section>

        <div className="space-y-3">
          <section className={card}>
            <SectionHeading eyebrow={t("From the teaching circle")} title={t("Teacher feedback")} />
            {numbers.latestFeedback ? (
              <article className="rounded-xl border border-[var(--line)] p-4">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold">{numbers.latestFeedback.surahName}</p>
                  {numbers.latestFeedback.score !== null && <span className="font-display text-2xl text-forest-700">{numbers.latestFeedback.score}%</span>}
                </div>
                <p className="mt-1 text-[9px] text-[var(--ink-faint)]">{formatDate(numbers.latestFeedback.scheduledFor)}</p>
                {numbers.latestFeedback.comments && <p className="mt-2 text-[10px] leading-5 text-[var(--ink-muted)]">{numbers.latestFeedback.comments}</p>}
              </article>
            ) : <p className="py-2 text-[11px] text-[var(--ink-muted)]">{t("No written feedback yet.")}</p>}
            {numbers.nextEvaluation && (
              <div className="mt-3 flex items-center gap-2 rounded-xl bg-[var(--tone-gold-soft)] px-3 py-2.5 text-[10px] text-[var(--tone-gold)]">
                <CalendarDays size={13} />{t("Next evaluation: {surah} on {date}", { surah: numbers.nextEvaluation.surahName, date: formatDate(numbers.nextEvaluation.scheduledFor) })}
              </div>
            )}
          </section>

          <section className={card}>
            <SectionHeading eyebrow={t("Recent celebrations")} title={t("Achievements")} action={<Button size="sm" variant="ghost" onClick={() => navigate("family")}>{t("Journey")}<ArrowRight size={12}  className="rtl:rotate-180" /></Button>} />
            {achievements.length ? achievements.map((item) => (
              <div key={item.id} className="flex gap-3 border-b border-[var(--line)] py-2.5 last:border-0">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[var(--tone-gold-soft)] text-[var(--tone-gold)]"><Flame size={15} /></span>
                <span className="min-w-0"><span className="block truncate text-[11px] font-semibold">{item.title}</span><span className="block text-[9px] text-[var(--tone-gold)]">+{item.points} · {formatDate(item.earnedAt)}</span></span>
              </div>
            )) : <p className="py-2 text-[11px] text-[var(--ink-muted)]">{t("Milestones ahead.")}</p>}
          </section>

          <section className={card}>
            <SectionHeading eyebrow={t("School news")} title={t("Announcements")} action={<Button size="sm" variant="ghost" onClick={() => navigate("calendar")}>{t("All")}<ArrowRight size={12}  className="rtl:rotate-180" /></Button>} />
            {data.announcements.slice(0, 2).map((item) => (
              <div key={item.id} className="border-b border-[var(--line)] py-2.5 last:border-0">
                <p className="truncate text-[11px] font-semibold">{item.title}</p>
                <p className="mt-1 line-clamp-2 text-[10px] leading-4 text-[var(--ink-muted)]">{item.body}</p>
              </div>
            ))}
            {!data.announcements.length && <p className="py-2 text-[11px] text-[var(--ink-muted)]">{t("No school news yet.")}</p>}
          </section>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-white px-5 py-4">
        <div className="flex items-center gap-3">
          <Wallet size={17} className="text-[var(--tone-gold)]" />
          <p className="text-[11px] text-[var(--ink-muted)]">{t("{name} · {level} · teacher {teacher}", { name: student.name, level: student.level, teacher: data.staff.find((member) => member.id === student.teacherId)?.name ?? t("not assigned") })}</p>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={student.status} />
          <Button size="sm" variant="ghost" onClick={() => navigate("calendar")}>{t("Calendar")}<ArrowRight size={12}  className="rtl:rotate-180" /></Button>
        </div>
      </div>
    </div>
  );
}
