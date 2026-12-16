"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertCircle, CalendarRange, Download, TrendingDown, UserCheck } from "lucide-react";
import { useI18n } from "@/i18n/provider";
import { Avatar, Badge, EmptyState, Progress, SectionHeading } from "@/components/ui";
import { LimitedRows } from "@/components/show-more";

/**
 * V5-6.26 — Les présences d'un mois, à l'écran.
 *
 * Le CSV existait déjà ; il fallait ouvrir un tableur pour répondre à « combien
 * d'absences en novembre, et qui ? ». Cet écran lit la même donnée (`GET
 * /api/attendance/report`), classe par classe, et garde le lien d'export à côté :
 * on regarde ici, on imprime là.
 *
 * Conventions reprises du rapport, sans les réinventer :
 *  - un **retard** compte comme une présence dans le taux, mais reste affiché à part ;
 *  - une absence **justifiée** reste une absence, distinguée de l'injustifiée ;
 *  - un jour **sans enregistrement** ne compte ni comme présence ni comme absence.
 *    Inventer des absences à partir d'un oubli de saisie serait faux.
 */

type StudentLine = {
  studentId: number;
  studentName: string;
  className: string;
  present: number;
  late: number;
  absent: number;
  excused: number;
  recorded: number;
  rate: number | null;
};

type ClassLine = {
  classId: number | null;
  className: string;
  students: number;
  present: number;
  late: number;
  absent: number;
  excused: number;
  recorded: number;
  rate: number | null;
};

type Payload = {
  period: string;
  from: string;
  to: string;
  classes: ClassLine[];
  students: StudentLine[];
  totals: { present: number; late: number; absent: number; excused: number; recorded: number; rate: number | null };
};

function currentPeriod(): string {
  return new Date().toISOString().slice(0, 7);
}

function periodLabel(period: string): string {
  const [year, month] = period.split("-").map(Number);
  const names = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const name = names[(month ?? 1) - 1] ?? "";
  return `${name} ${year}`;
}

export function AttendanceStatsPanel({ classes, initialClassId }: { classes: { id: number; name: string }[]; initialClassId?: number }) {
  const { t, locale } = useI18n();
  const [period, setPeriod] = useState(currentPeriod());
  const [classId, setClassId] = useState<number | "all">(initialClassId ?? "all");
  const [payload, setPayload] = useState<Payload | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (): Promise<Payload> => {
    const query = new URLSearchParams({ period });
    if (classId !== "all") query.set("classId", String(classId));
    const response = await fetch(`/api/attendance/report?${query.toString()}`);
    const json = await response.json();
    if (!response.ok) throw new Error(json.error ?? "Erreur");
    return json as Payload;
  }, [period, classId]);

  useEffect(() => {
    let alive = true;
    void (async () => {
      setBusy(true);
      try {
        const data = await load();
        if (!alive) return;
        setPayload(data);
        setError(null);
      } catch (caught) {
        if (!alive) return;
        setPayload(null);
        setError(caught instanceof Error ? caught.message : t("Unable to read the attendance report."));
      } finally {
        if (alive) setBusy(false);
      }
    })();
    return () => {
      alive = false;
    };
  }, [load, t]);

  // Les élèves sont triés du plus absent au moins absent : c'est l'ordre dans
  // lequel on veut les voir, pas l'ordre alphabétique.
  const students = useMemo(() => {
    const rows = payload?.students ?? [];
    return [...rows].sort((a, b) => b.absent - a.absent || a.studentName.localeCompare(b.studentName, "fr"));
  }, [payload]);

  // V5-6.71 — Avant : `.slice(0, 12)` puis `.slice(0, 5)` à l'affichage, sans un
  // mot. Une école de 180 élèves en voyait cinq et croyait que c'était la liste.
  // On garde la liste entière : c'est le rendu qui choisit d'en montrer cinq, et
  // il dit combien il en reste.
  const worst = students.filter((row) => row.recorded > 0 && (row.absent > 0 || (row.rate !== null && row.rate < 100)));

  return (
    <section className="card p-5 sm:p-6">
      <SectionHeading
        eyebrow={t("Attendance statistics")}
        title={t("Who was absent, and how often")}
        description={t("Same figures as the monthly CSV: a late arrival counts as attendance, an excused absence stays an absence, and a day with no record counts as neither.")}
        action={
          <a
            className="btn btn-ghost inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.12em]"
            href={`/api/attendance/export?period=${period}${classId === "all" ? "" : `&classId=${classId}`}`}
          >
            <Download size={13} /> {t("Export month (CSV)")}
          </a>
        }
      />

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <label className="flex items-center gap-2 text-[11px] font-semibold text-[var(--ink-muted)]">
          <CalendarRange size={13} className="text-[var(--tone-gold)]" />
          {t("Month")}
          <input className="input h-9 py-0 text-[11px]" type="month" value={period} onChange={(event) => setPeriod(event.target.value || currentPeriod())} />
        </label>
        <select
          className="input h-9 py-0 text-[11px]"
          value={classId}
          onChange={(event) => setClassId(event.target.value === "all" ? "all" : Number(event.target.value))}
        >
          <option value="all">{t("All my classes")}</option>
          {classes.map((entry) => (
            <option key={entry.id} value={entry.id}>
              {entry.name}
            </option>
          ))}
        </select>
        {busy && <span className="text-[10px] text-[var(--ink-faint)]">{t("Reading the register…")}</span>}
      </div>

      {error && (
        <p className="mt-4 flex items-center gap-2 rounded-xl bg-[color-mix(in srgb, var(--danger) 8%, var(--surface))] px-3 py-2 text-[11px] font-semibold text-[var(--danger)]">
          <AlertCircle size={14} /> {error}
        </p>
      )}

      {payload && (
        <>
          <p className="mt-3 text-[10px] text-[var(--ink-faint)]">
            {periodLabel(payload.period)} · {t("from")} {payload.from} {t("to")} {payload.to}
          </p>

          <div className="mt-3 grid gap-2 sm:grid-cols-4">
            <Tile label={t("Attendance rate")} value={payload.totals.rate === null ? "—" : `${payload.totals.rate} %`} tone="green" />
            <Tile label={t("Absences")} value={String(payload.totals.absent)} tone={payload.totals.absent ? "red" : "neutral"} />
            <Tile label={t("Excused")} value={String(payload.totals.excused)} tone="gold" />
            <Tile label={t("Late arrivals")} value={String(payload.totals.late)} tone="neutral" />
          </div>

          {payload.classes.length > 1 && (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[560px] text-start text-[11px]">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[9px] font-bold uppercase tracking-[.12em] text-[var(--ink-faint)]">
                    <th className="pb-2 pe-3 text-start">{t("Class")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Learners")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Days recorded")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Absences")}</th>
                    <th className="pb-2 text-start">{t("Rate")}</th>
                  </tr>
                </thead>
                <tbody>
                  {payload.classes.map((entry) => (
                    <tr key={`${entry.classId ?? "none"}-${entry.className}`} className="border-b border-[var(--line)] last:border-0">
                      <td className="py-2 pe-3 font-semibold text-[var(--ink)]">{entry.className}</td>
                      <td className="py-2 pe-3">{entry.students}</td>
                      <td className="py-2 pe-3">{entry.recorded}</td>
                      <td className="py-2 pe-3">{entry.absent + entry.excused}</td>
                      <td className="py-2">
                        <div className="flex items-center gap-2">
                          <Progress value={entry.rate ?? 0} className="h-1.5 w-24" />
                          <span className="text-[10px] text-[var(--ink-muted)]">{entry.rate === null ? "—" : `${entry.rate} %`}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="scroll-thin mt-4 max-h-[420px] overflow-auto">
            {students.length === 0 ? (
              <EmptyState icon={UserCheck} title={t("No learner in these classes")} description={t("Enrol learners and record a register: the month will appear here.")} />
            ) : (
              <table className="w-full min-w-[640px] text-start text-[11px]">
                <thead>
                  <tr className="border-b border-[var(--line)] text-[9px] font-bold uppercase tracking-[.12em] text-[var(--ink-faint)]">
                    <th className="pb-2 pe-3 text-start">{t("Learner")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Present")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Late")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Absent")}</th>
                    <th className="pb-2 pe-3 text-start">{t("Excused")}</th>
                    <th className="pb-2 text-start">{t("Rate")}</th>
                  </tr>
                </thead>
                <tbody>
                  {students.map((row) => (
                    <tr key={row.studentId} className="border-b border-[var(--line)] last:border-0">
                      <td className="py-2 pe-3">
                        <div className="flex items-center gap-2">
                          <Avatar name={row.studentName} size="sm" />
                          <div>
                            <p className="font-semibold text-[var(--ink)]">{row.studentName}</p>
                            <p className="text-[9px] text-[var(--ink-faint)]">{row.className}</p>
                          </div>
                        </div>
                      </td>
                      <td className="py-2 pe-3">{row.present}</td>
                      <td className="py-2 pe-3">{row.late}</td>
                      <td className="py-2 pe-3">
                        {row.absent > 0 ? <Badge tone="red">{row.absent}</Badge> : <span className="text-[10px] text-[var(--ink-faint)]">—</span>}
                      </td>
                      <td className="py-2 pe-3">{row.excused}</td>
                      <td className="py-2">
                        <div className="flex items-center gap-2">
                          <Progress value={row.rate ?? 0} className="h-1.5 w-20" />
                          <span className="text-[10px] text-[var(--ink-muted)]">{row.rate === null ? "—" : `${row.rate} %`}</span>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {worst.length > 0 && (
            <div className="mt-4 rounded-xl bg-[var(--tone-gold-soft)] px-3 py-2 text-[11px] leading-5 text-[var(--tone-gold)]">
              <p className="flex items-center gap-2 font-semibold">
                <TrendingDown size={14} /> {t("To watch this month")}
              </p>
              <LimitedRows rows={worst} limit={5} lang={locale}>
                {(lignes) => (
                  <p className="mt-1">
                    {lignes
                      .map((row) => `${row.studentName} (${row.absent + row.excused} ${t("absence(s)")})`)
                      .join(" · ")}
                  </p>
                )}
              </LimitedRows>
            </div>
          )}

          <p className="mt-3 text-[10px] leading-4 text-[var(--ink-faint)]">
            {t("A day with no register entry counts in neither column: the rate covers recorded days only.")}
          </p>
        </>
      )}
    </section>
  );
}

function Tile({ label, value, tone }: { label: string; value: string; tone: "neutral" | "green" | "gold" | "red" }) {
  const tones = {
    neutral: "bg-[var(--surface-3)] text-[var(--ink-muted)]",
    green: "bg-[var(--tone-green-soft)] text-forest-800",
    gold: "bg-[var(--tone-gold-soft)] text-[var(--tone-gold)]",
    red: "bg-[color-mix(in srgb, var(--danger) 8%, var(--surface))] text-[var(--danger)]",
  } as const;
  return (
    <div className={`rounded-2xl px-3 py-2.5 ${tones[tone]}`}>
      <p className="text-[10px] font-bold uppercase tracking-[.1em] opacity-80">{label}</p>
      <p className="mt-1 font-display text-[22px] leading-none">{value}</p>
    </div>
  );
}
