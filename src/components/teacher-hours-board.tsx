"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertBanner, DataTable, Panel, SectionHeading, Segmented, Td, Th } from "@/components/ui";
import { authFetch } from "@/lib/client-session";
import { aqFetch } from "@/lib/ahl-alquran/client";
import { addDays, formatHours, mondayOf } from "@/lib/teacher-hours";
import { tr } from "@/i18n";

type School = "otrojah" | "ahl-alquran";
type Lang = "en" | "fr" | "ar";

type DayCell = { date: string; approvedMinutes: number; pendingMinutes: number; corrections: number; entries: number };
type TeacherRow = {
  teacherId: number;
  teacherName: string;
  approvedMinutes: number;
  pendingMinutes: number;
  corrections: number;
  approvedHours: string;
  pendingHours: string;
  days: DayCell[];
};
type PayrollRow = { teacherId: number | null; period: string; status: string; amount: number; paidAt: string | null };
type Correction = {
  id: number;
  teacherId: number;
  teacherName: string;
  workDate: string;
  durationMinutes: number;
  correctionReason: string | null;
  correctionRequestedAt: string | null;
};
type Summary = {
  from: string;
  to: string;
  periods: string[];
  days: string[];
  teachers: TeacherRow[];
  totals: { approvedMinutes: number; pendingMinutes: number; corrections: number; approvedHours: string };
  payroll: PayrollRow[];
  corrections: Correction[];
};

const WEEKDAYS: Record<Lang, string[]> = {
  en: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"],
  fr: ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"],
  ar: ["اثن", "ثلث", "أرب", "خمي", "جمع", "سبت", "أحد"],
};

function shortDay(date: string): string {
  return date.slice(8, 10);
}

/**
 * V5-3 — teacher-hours board.
 *
 * Three views sharing ONE server payload (`/api/teacher-attendance?view=summary`) :
 *  - "week": teachers × days grid with approved/pending hours and correction marks;
 *  - "month": printable statement (hours, payroll status, corrections);
 *  - "corrections": journal of open correction requests with resolve/dismiss.
 *
 * React purity: the window is a plain string state, initialised from what the
 * server returns (never from a clock read during render).
 */
export function TeacherHoursBoard({ school, lang, admin, onSummary }: {
  school: School; lang: Lang; admin: boolean;
  /** V5-6.62 — Le tableau publie son périmètre : enseignants suivis et corrections. */
  onSummary?: (summary: { teachers: number; corrections: number }) => void;
}) {
  const send = useCallback(
    (url: string, init?: RequestInit) => (school === "otrojah" ? authFetch(url, init) : aqFetch(url, init)),
    [school],
  );

  const [view, setView] = useState<"week" | "month" | "corrections">("week");
  const [anchor, setAnchor] = useState("");
  const [period, setPeriod] = useState("");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!summary) return;
    onSummary?.({ teachers: summary.teachers.length, corrections: summary.totals.corrections });
  }, [summary, onSummary]);

  const load = useCallback(async () => {
    const params = new URLSearchParams({ school, view: "summary" });
    if (view === "month" && period) params.set("period", period);
    else if (view === "week" && anchor) params.set("anchor", anchor);
    const response = await send(`/api/teacher-attendance?${params.toString()}`);
    const data = await response.json().catch(() => null);
    if (!response.ok || !data) throw new Error(data?.error ?? `HTTP ${response.status}`);
    return data as Summary;
  }, [school, send, view, anchor, period]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const data = await load();
        if (!active) return;
        setSummary(data);
        // Anchors are aligned on what the server actually returned.
        setAnchor((current) => current || data.from);
        setPeriod((current) => current || data.from.slice(0, 7));
      } catch (e) {
        if (active) setError(String((e as Error).message));
      }
    })();
    return () => {
      active = false;
    };
  }, [load]);

  async function reload() {
    setError("");
    try {
      setSummary(await load());
    } catch (e) {
      setError(String((e as Error).message));
    }
  }

  async function resolveCorrection(correction: Correction, action: "resolve-correction" | "reject-correction") {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const hours = window.prompt(
        action === "resolve-correction"
          ? tr(lang, "Corrected hours for this session:")
          : "",
        String(Math.round((correction.durationMinutes / 60) * 100) / 100),
      );
      if (hours === null) return;
      const note = window.prompt(
        tr(lang, "Reason (kept in the audit log):"),
        "",
      );
      if (note === null) return;
      const response = await send("/api/teacher-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          school,
          action,
          recordId: correction.id,
          minutes: action === "resolve-correction" ? Math.round(Number(hours) * 60) : undefined,
          note,
        }),
      });
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error ?? `HTTP ${response.status}`);
      setNotice(
        action === "resolve-correction"
          ? tr(lang, "Correction applied.")
          : tr(lang, "Correction dismissed."),
      );
      await reload();
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy(false);
    }
  }

  async function downloadCsv() {
    const params = new URLSearchParams({ school, view: "summary", format: "csv" });
    if (summary) {
      params.set("from", summary.from);
      params.set("to", summary.to);
    }
    const response = await send(`/api/teacher-attendance?${params.toString()}`);
    if (!response.ok) {
      setError(tr(lang, "Export failed."));
      return;
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = `teacher-hours-${school}-${summary?.from ?? ""}_${summary?.to ?? ""}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const payrollFor = useMemo(() => {
    const map = new Map<string, PayrollRow>();
    for (const row of summary?.payroll ?? []) {
      if (row.teacherId !== null) map.set(`${row.teacherId}:${row.period}`, row);
    }
    return map;
  }, [summary]);

  const weekdays = lang === "ar" ? WEEKDAYS.ar : lang === "fr" ? WEEKDAYS.fr : WEEKDAYS.en;
  const monthLabel = summary ? summary.periods.join(" · ") : "";
  const title = view === "week"
    ? tr(lang, "Weekly hours board")
    : view === "month"
      ? tr(lang, "Monthly statement")
      : tr(lang, "Payroll corrections");

  return (
    <Panel dir={lang === "ar" ? "rtl" : "ltr"}>
      {/* V5-6.70 — même en-tête que les autres sections ; la bascule et les
          boutons restent à droite, dans l'ordre où ils étaient. */}
      <SectionHeading
        eyebrow={tr(lang, "Teaching load")}
        title={title}
        description={tr(lang, "Check-ins, worked hours and the monthly statement from live records.")}
        action={<div className="flex flex-wrap items-center gap-2 print:hidden">
          <Segmented
            value={view}
            onChange={setView}
            ariaLabel={tr(lang, "Period view")}
            items={[
              { value: "week" as const, label: tr(lang, "Week") },
              { value: "month" as const, label: tr(lang, "Month") },
              { value: "corrections" as const, label: `${tr(lang, "Corrections")}${summary && summary.corrections.length > 0 ? ` (${summary.corrections.length})` : ""}` },
            ]}
          />
          <button type="button" className="rounded border px-3 py-1 text-sm" onClick={() => void downloadCsv()}>
            {tr(lang, "Export CSV")}
          </button>
          {view === "month" && (
            <button type="button" className="rounded border px-3 py-1 text-sm" onClick={() => window.print()}>
              {tr(lang, "Print / PDF")}
            </button>
          )}
        </div>}
      />

      <div className="flex flex-wrap items-center gap-2 text-sm print:hidden">
        {view === "week" && summary && (
          <>
            <button type="button" className="rounded border px-2 py-1" onClick={() => setAnchor(addDays(mondayOf(summary.from), -7))}>
              ‹ {tr(lang, "Previous week")}
            </button>
            <span className="font-medium">
              {summary.from} → {summary.to}
            </span>
            <button type="button" className="rounded border px-2 py-1" onClick={() => setAnchor(addDays(mondayOf(summary.from), 7))}>
              {tr(lang, "Next week")} ›
            </button>
          </>
        )}
        {view === "month" && (
          <label>
            {tr(lang, "Period")}{" "}
            <input
              type="month"
              className="rounded border p-1"
              value={period}
              onChange={(e) => {
                setPeriod(e.target.value);
                setAnchor("");
              }}
            />
          </label>
        )}
        {view === "corrections" && (
          <span className="text-[var(--ink-muted)]">
            {tr(lang, "Open correction requests for the displayed period.")}
          </span>
        )}
      </div>

      {error && (
        <AlertBanner>{error}</AlertBanner>
      )}
      {notice && <AlertBanner tone="success">{notice}</AlertBanner>}

      {view === "month" && (
        <div className="hidden print:block">
          <p className="text-sm">
            {school === "otrojah" ? "Otrojah" : "Ahl Al-Quran"} · {monthLabel} · {tr(lang, "generated by the school system")}
          </p>
        </div>
      )}

      {view === "week" && summary && (
        <div className="overflow-x-auto">
          <DataTable>
            <thead>
              <tr>
                <Th>{tr(lang, "Teacher")}</Th>
                {summary.days.map((day, index) => (
                  <Th key={`jour-${index}`} className="p-2 text-center">
                    <span className="block text-[11px] uppercase text-[var(--ink-muted)]">{weekdays[index]}</span>
                    {shortDay(day)}
                  </Th>
                ))}
                <Th className="p-2 text-center">{tr(lang, "Week")}</Th>
              </tr>
            </thead>
            <tbody>
              {summary.teachers.map((row) => (
                <tr key={row.teacherId} className="border-t">
                  <Td className="p-2">{row.teacherName}</Td>
                  {row.days.map((cell) => (
                    <Td key={`${row.teacherId}-${cell.date}`} className="p-2 text-center">
                      {cell.approvedMinutes > 0 ? (
                        <span className="font-medium">{formatHours(cell.approvedMinutes)}</span>
                      ) : (
                        <span className="text-[var(--ink-faint)]">·</span>
                      )}
                      {cell.pendingMinutes > 0 && (
                        <span className="block text-[10px] text-[var(--warning)]">
                          {formatHours(cell.pendingMinutes)} {tr(lang, "pending")}
                        </span>
                      )}
                      {cell.corrections > 0 && <span className="block text-[10px] text-[var(--danger)]">! {cell.corrections}</span>}
                    </Td>
                  ))}
                  <Td className="p-2 text-center">
                    <strong>{row.approvedHours}</strong>
                    {row.pendingMinutes > 0 && (
                      <span className="block text-[10px] text-[var(--warning)]">
                        +{row.pendingHours} {tr(lang, "pending")}
                      </span>
                    )}
                  </Td>
                </tr>
              ))}
              {!summary.teachers.length && (
                <tr>
                  <Td colSpan={summary.days.length + 2} className="p-4 text-center text-[var(--ink-muted)]">
                    {tr(lang, "No teacher hours this week.")}
                  </Td>
                </tr>
              )}
            </tbody>
            <tfoot>
              <tr className="border-t bg-[var(--surface-2)] font-semibold">
                <Td className="p-2">{tr(lang, "Total")}</Td>
                <Td className="p-2 text-center" colSpan={summary.days.length}>
                  {summary.totals.approvedHours} h
                  {summary.totals.pendingMinutes > 0 && (
                    <span className="ms-2 text-xs font-normal text-[var(--warning)]">
                      +{formatHours(summary.totals.pendingMinutes)} h {tr(lang, "pending")}
                    </span>
                  )}
                </Td>
                <Td className="p-2 text-center">{summary.totals.approvedHours} h</Td>
              </tr>
            </tfoot>
          </DataTable>
        </div>
      )}

      {view === "month" && summary && (
        <div className="space-y-3">
          <DataTable>
            <thead>
              <tr>
                {[
                  tr(lang, "Teacher"),
                  tr(lang, "Approved hours"),
                  tr(lang, "Pending"),
                  tr(lang, "Corrections"),
                  tr(lang, "Payroll"),
                ].map((label, i) => (
                  <Th key={i} className="p-2 text-start">
                    {label}
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {summary.teachers.map((row) => (
                <tr key={row.teacherId} className="border-t">
                  <Td className="p-2">{row.teacherName}</Td>
                  <Td className="p-2">{row.approvedHours} h</Td>
                  <Td className="p-2">{row.pendingHours} h</Td>
                  <Td className="p-2">{row.corrections}</Td>
                  <Td className="p-2">
                    {summary.periods.map((periodKey) => {
                      const payroll = payrollFor.get(`${row.teacherId}:${periodKey}`);
                      if (!payroll) return <span key={periodKey} className="text-[var(--ink-faint)]">—</span>;
                      return (
                        <span
                          key={periodKey}
                          className={payroll.status === "paid" ? "ms-1 rounded bg-[var(--success)]/12 px-1 text-[var(--success)]" : "ms-1 rounded bg-[var(--warning)]/12 px-1 text-[var(--warning)]"}
                        >
                          {payroll.status === "paid"
                            ? tr(lang, "paid")
                            : tr(lang, "due")}
                        </span>
                      );
                    })}
                  </Td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t bg-[var(--surface-2)] font-semibold">
                <Td className="p-2">{tr(lang, "Total")}</Td>
                <Td className="p-2">{summary.totals.approvedHours} h</Td>
                <Td className="p-2">{formatHours(summary.totals.pendingMinutes)} h</Td>
                <Td className="p-2">{summary.totals.corrections}</Td>
                <Td className="p-2" />
              </tr>
            </tfoot>
          </DataTable>
          <p className="text-xs text-[var(--ink-muted)]">
            {tr(lang, "A month whose payroll is marked as paid freezes its hours: corrections then require an explicit regularisation.")}
          </p>
        </div>
      )}

      {view === "corrections" && summary && (
        <div className="overflow-x-auto">
          <DataTable>
            <thead>
              <tr>
                {[
                  tr(lang, "Teacher"),
                  tr(lang, "Date"),
                  tr(lang, "Declared"),
                  tr(lang, "Reason"),
                  tr(lang, "Actions"),
                ].map((label, i) => (
                  <Th key={i} className="p-2 text-start">
                    {label}
                  </Th>
                ))}
              </tr>
            </thead>
            <tbody>
              {summary.corrections.map((correction) => (
                <tr key={correction.id} className="border-t align-top">
                  <Td className="p-2">{correction.teacherName}</Td>
                  <Td className="p-2">{correction.workDate}</Td>
                  <Td className="p-2">{formatHours(correction.durationMinutes)} h</Td>
                  <Td className="p-2 text-xs">{correction.correctionReason ?? "—"}</Td>
                  <Td className="space-x-2 p-2">
                    {admin ? (
                      <>
                        <button disabled={busy} className="rounded border px-2 py-1" onClick={() => void resolveCorrection(correction, "resolve-correction")}>
                          {tr(lang, "Apply correction")}
                        </button>
                        <button disabled={busy} className="rounded border px-2 py-1" onClick={() => void resolveCorrection(correction, "reject-correction")}>
                          {tr(lang, "Dismiss")}
                        </button>
                      </>
                    ) : (
                      <span className="text-xs text-[var(--ink-muted)]">
                        {tr(lang, "Waiting for management.")}
                      </span>
                    )}
                  </Td>
                </tr>
              ))}
              {!summary.corrections.length && (
                <tr>
                  <Td colSpan={5} className="p-4 text-center text-[var(--ink-muted)]">
                    {tr(lang, "No open correction request.")}
                  </Td>
                </tr>
              )}
            </tbody>
          </DataTable>
        </div>
      )}

      {!summary && <p className="text-sm text-[var(--ink-muted)]">{tr(lang, "Loading…")}</p>}
    </Panel>
  );
}
