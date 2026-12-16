"use client";
import { useCallback, useEffect, useState } from "react";
import { AlertBanner, Button, DataTable, Panel, SectionHeading, Td, Th } from "@/components/ui";
import { authFetch } from "@/lib/client-session";
import { aqFetch } from "@/lib/ahl-alquran/client";
import { tr } from "@/i18n";
type School = "otrojah" | "ahl-alquran";
type Entry = {
  id: number;
  teacherId: number;
  teacherName: string;
  groupId: number;
  groupName: string;
  checkIn: string;
  checkOut: string | null;
  workDate: string | null;
  durationMinutes: number | null;
  status: string;
  cancelReason: string | null;
  correctionPending: boolean;
  correctionReason: string | null;
  reviewNote: string | null;
};
/** A class / Halaqa, with the teacher(s) attached to it (V5-3.2). */
type Group = { id: number; name: string; teacherIds?: number[] };
/** A teaching employee; `groupIds` lets the two selects drive each other. */
type Teacher = { id: number; name: string; groupIds?: number[]; active?: boolean; staffId?: number | null };
type Unlinked = { staffId: number | null; name: string; email: string | null };
async function readResponse(r: Response) {
  const d = await r.json().catch(() => null);
  if (!r.ok || !d) throw new Error(d?.error ?? `HTTP ${r.status}: invalid server response`);
  return d;
}
const dateOf = (r: Entry) => r.workDate ?? r.checkIn.slice(0, 10);
const minutesOf = (r: Entry) => r.durationMinutes ?? (r.checkOut ? Math.max(0, Math.round((Date.parse(r.checkOut) - Date.parse(r.checkIn)) / 60000)) : 0);

/**
 * Teacher hours: declaration, review, cancellation and the V5 correction flow.
 * - Teachers declare and may edit their own PENDING hours.
 * - Approved hours are locked: changing them requires a correction request that
 *   management resolves (never a silent overwrite).
 * - Hours in a month whose payroll is already paid are frozen server-side.
 */
export function TeacherAttendancePanel({ school, admin, lang, onSummary }: {
  school: School; admin: boolean; lang: "en" | "fr" | "ar";
  /** V5-6.62 — Le panneau publie son périmètre dans la liste des sections. */
  onSummary?: (summary: { records: number; pending: number }) => void;
}) {
  const [data, setData] = useState<{ groups: Group[]; teachers: Teacher[]; unlinked?: Unlinked[]; records: Entry[] }>({
    groups: [],
    teachers: [],
    unlinked: [],
    records: [],
  });
  // V5-6.62 — Périmètre réel publié à la liste : nombre de pointages et combien
  // attendent une validation. Aucun chiffre n'est inventé avant le chargement.
  useEffect(() => {
    onSummary?.({
      records: data.records.length,
      pending: data.records.filter((row) => String(row.status ?? "").toLowerCase() === "pending").length,
    });
  }, [data.records, onSummary]);

  const [teacherId, setTeacher] = useState(0),
    [groupId, setGroup] = useState(0),
    [date, setDate] = useState(""),
    [hours, setHours] = useState("2"),
    [edit, setEdit] = useState<number | null>(null),
    [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [busy, setBusy] = useState(false),
    [month, setMonth] = useState("");
  const send = useCallback((url: string, init?: RequestInit) => (school === "otrojah" ? authFetch(url, init) : aqFetch(url, init)), [school]);
  const load = useCallback(async () => {
    const r = await send(`/api/teacher-attendance?school=${school}`);
    const d = await readResponse(r);
    return d;
  }, [school, send]);
  useEffect(() => {
    let active = true;
    void load()
      .then((d) => {
        if (active) setData(d);
      })
      .catch((e: unknown) => {
        if (active) setError(String(e));
      });
    return () => {
      active = false;
    };
  }, [load]);

  async function action(action: string, recordId?: number, extra?: Record<string, unknown>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = await send("/api/teacher-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ school, action, recordId, teacherId, groupId, workDate: date, minutes: Math.round(Number(hours) * 60), ...extra }),
      });
      await readResponse(r);
      setData(await load());
      setEdit(null);
      if (action === "request-correction") setNotice(tr(lang, "Correction requested."));
      if (action === "cancel") setNotice(tr(lang, "Session cancelled."));
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setBusy(false);
    }
  }

  async function downloadCsv() {
    try {
      const response = await send(`/api/teacher-attendance?school=${school}&format=csv`);
      if (!response.ok) throw new Error(tr(lang, "Export failed."));
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = `teacher-attendance-${school}.csv`;
      link.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(String((e as Error).message));
    }
  }

  const rows = data.records.filter((r) => !month || dateOf(r).startsWith(month));
  const totals = new Map<string, number>();
  for (const r of rows) {
    if (r.status === "approved") {
      const key = `${r.teacherName} / ${dateOf(r).slice(0, 7)}`;
      totals.set(key, (totals.get(key) ?? 0) + minutesOf(r));
    }
  }
  // ── Class ⇄ teacher linkage ────────────────────────────────────────────────
  // Otrojah: one teacher per class. Ahl Al-Quran: several teachers per Halaqa.
  const groupsOfTeacher = (id: number) => data.groups.filter((g) => (g.teacherIds ?? []).includes(id));
  const teachersOfGroup = (id: number) => data.teachers.filter((t) => (data.groups.find((g) => g.id === id)?.teacherIds ?? []).includes(t.id));
  const groupNamesOf = (ids: number[] | undefined) =>
    (ids ?? []).map((id) => data.groups.find((g) => g.id === id)?.name ?? `#${id}`);
  const selectedGroupTeachers = groupId ? teachersOfGroup(groupId) : [];
  const selectedTeacherGroups = teacherId ? groupsOfTeacher(teacherId) : [];
  // Narrow the class list to the chosen teacher, unless that would hide the
  // current selection or the teacher has no class at all.
  const groupOptions = teacherId && selectedTeacherGroups.length > 0 ? selectedTeacherGroups : data.groups;

  const statusLabel = (status: string) =>
    status === "approved"
      ? tr(lang, "Approved")
      : status === "rejected"
        ? tr(lang, "Rejected")
        : status === "cancelled"
          ? tr(lang, "Cancelled")
          : tr(lang, "Pending");

  return (
    <Panel dir={lang === "ar" ? "rtl" : "ltr"}>
      <SectionHeading
        eyebrow={tr(lang, "Payroll trace")}
        title={tr(lang, "Teacher attendance")}
        description={tr(lang, "Check-in, check-out and worked hours, day by day.")}
        action={<Button size="sm" variant="secondary" type="button" onClick={() => void downloadCsv()}>
          {tr(lang, "Export CSV")}
        </Button>}
      />
      {error && (
        <AlertBanner>{error}</AlertBanner>
      )}
      {notice && <AlertBanner tone="success">{notice}</AlertBanner>}
      {admin && (data.unlinked ?? []).length > 0 && (
        <div className="rounded border border-amber-300 bg-[var(--warning)]/8 p-3 text-sm text-amber-900">
          <p>
            {tr(
              lang,
              "{n} teaching employee(s) still have no login account, so their hours cannot be recorded yet:",
              { n: data.unlinked?.length ?? 0 },
            )}
          </p>
          <ul className="my-1 list-inside list-disc">
            {(data.unlinked ?? []).map((row) => (
              <li key={`${row.staffId}-${row.email}`}>
                {row.name}
                {row.email ? ` · ${row.email}` : tr(lang, " · e-mail missing")}
              </li>
            ))}
          </ul>
          <button type="button" disabled={busy} className="rounded border border-amber-700 px-3 py-1" onClick={() => void action("repair-teacher-accounts")}>
            {tr(lang, "Link accounts now")}
          </button>
        </div>
      )}
      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void action(edit === null ? "declare" : "edit", edit ?? undefined);
        }}
      >
        {admin && (
          <label>
            {tr(lang, "Teacher")}
            <select
              required
              className="block rounded border p-2"
              value={teacherId || ""}
              onChange={(e) => {
                const next = Number(e.target.value);
                setTeacher(next);
                // Choosing a teacher reveals their class directly (and only it).
                const classes = next ? groupsOfTeacher(next) : [];
                if (classes.length === 1) setGroup(classes[0].id);
                else if (classes.length > 1) setGroup(0);
              }}
            >
              <option value="">—</option>
              {data.teachers.map((t) => {
                const classes = groupNamesOf(t.groupIds);
                const label = school === "otrojah" ? tr(lang, "class") : tr(lang, "Halaqa");
                return (
                  <option key={t.id} value={t.id}>
                    {classes.length ? `${t.name} — ${label} ${classes.join(", ")}` : `${t.name} — ${tr(lang, "no class yet")}`}
                  </option>
                );
              })}
            </select>
          </label>
        )}
        <label>
          {school === "otrojah" ? tr(lang, "Class") : tr(lang, "Halaqa")}
          <select
            required
            className="block rounded border p-2"
            value={groupId || ""}
            onChange={(e) => {
              const next = Number(e.target.value);
              setGroup(next);
              // Choosing a class reveals its teacher in the next column.
              const teachers = next ? teachersOfGroup(next) : [];
              if (teachers.length === 1) setTeacher(teachers[0].id);
            }}
          >
            <option value="">—</option>
            {groupOptions.map((g) => {
              const names = (g.teacherIds ?? []).map((id) => data.teachers.find((t) => t.id === id)?.name).filter(Boolean);
              return (
                <option key={g.id} value={g.id}>
                  {names.length ? `${g.name} — ${names.join(", ")}` : `${g.name} — ${tr(lang, "no teacher yet")}`}
                </option>
              );
            })}
          </select>
        </label>
        {admin && (selectedGroupTeachers.length > 0 || selectedTeacherGroups.length > 0) && (
          <p className="w-full text-xs text-[var(--ink-muted)]">
            {selectedGroupTeachers.length > 0 && (
              <span>
                {tr(lang, "Teacher of this group:")}{" "}
                <strong>{selectedGroupTeachers.map((t) => t.name).join(", ")}</strong>
              </span>
            )}
            {selectedGroupTeachers.length > 0 && selectedTeacherGroups.length > 0 && " · "}
            {selectedTeacherGroups.length > 0 && (
              <span>
                {tr(lang, "Groups of this teacher:")}{" "}
                <strong>{selectedTeacherGroups.map((g) => g.name).join(", ")}</strong>
              </span>
            )}
          </p>
        )}
        <label>
          {tr(lang, "Date")}
          <input
            required
            type="date"
            max={new Intl.DateTimeFormat("en-CA", { timeZone: "America/Toronto", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())}
            className="block rounded border p-2"
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label>
          {tr(lang, "Hours worked")}
          <input required type="number" min="0.01" max="24" step="any" className="block w-28 rounded border p-2" value={hours} onChange={(e) => setHours(e.target.value)} />
        </label>
        <Button loading={busy}>
          
          {edit !== null ? tr(lang, "Save changes") : tr(lang, "Add hours")}
        </Button>
        {edit !== null && (
          <button type="button" onClick={() => setEdit(null)}>
            {tr(lang, "Cancel")}
          </button>
        )}
      </form>
      <label>
        {tr(lang, "Month")} <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} />
      </label>
      {admin && (
        <div>
          <h3 className="font-semibold">{tr(lang, "Approved monthly hours")}</h3>
          {[...totals].map(([key, m]) => (
            <p key={key}>
              {key}: {(m / 60).toFixed(2)} h
            </p>
          ))}
        </div>
      )}
      <div className="overflow-x-auto">
        <DataTable>
          <thead>
            <tr>
              {[
                tr(lang, "Teacher"),
                tr(lang, "Group"),
                tr(lang, "Date"),
                tr(lang, "Hours"),
                tr(lang, "Status"),
                tr(lang, "Actions"),
              ].map((label, index) => (
                <Th key={index} className="p-2 text-start">
                  {label}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className="border-t">
                <Td>{r.teacherName}</Td>
                <Td>{r.groupName}</Td>
                <Td>{dateOf(r)}</Td>
                <Td>{minutesOf(r) ? (minutesOf(r) / 60).toFixed(2) : "—"}</Td>
                <Td>
                  {statusLabel(r.status)}
                  {r.correctionPending && (
                    <span className="ms-2 rounded bg-amber-100 px-2 py-0.5 text-xs text-amber-900">
                      {tr(lang, "Correction requested")}
                    </span>
                  )}
                  {r.cancelReason && <span className="block text-xs text-[var(--ink-muted)]">{r.cancelReason}</span>}
                </Td>
                <Td className="space-x-2">
                  <button
                    disabled={busy || r.status === "cancelled" || r.status === "rejected" || (!admin && r.status !== "pending")}
                    onClick={() => {
                      setEdit(r.id);
                      setTeacher(r.teacherId);
                      setGroup(r.groupId);
                      setDate(dateOf(r));
                      setHours(String(minutesOf(r) / 60));
                    }}
                  >
                    {tr(lang, "Edit")}
                  </button>
                  {admin && r.status === "pending" && minutesOf(r) > 0 && (
                    <>
                      <button disabled={busy} onClick={() => void action("approve", r.id)}>
                        {tr(lang, "Approve")}
                      </button>
                      <button disabled={busy} onClick={() => void action("reject", r.id)}>
                        {tr(lang, "Reject")}
                      </button>
                    </>
                  )}
                  {!admin && r.status === "approved" && !r.correctionPending && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        const reason = window.prompt(tr(lang, "Explain the correction needed:"), "");
                        if (reason) void action("request-correction", r.id, { note: reason });
                      }}
                    >
                      {tr(lang, "Request correction")}
                    </button>
                  )}
                  {admin && r.correctionPending && (
                    <>
                      <button
                        disabled={busy}
                        onClick={() => {
                          setEdit(r.id);
                          setTeacher(r.teacherId);
                          setGroup(r.groupId);
                          setDate(dateOf(r));
                          setHours(String(minutesOf(r) / 60));
                          setNotice(tr(lang, "Adjust the values above, then save."));
                        }}
                      >
                        {tr(lang, "Apply correction")}
                      </button>
                      <button disabled={busy} onClick={() => void action("reject-correction", r.id, { note: "Refusée" })}>
                        {tr(lang, "Dismiss")}
                      </button>
                    </>
                  )}
                  {admin && r.status !== "cancelled" && r.status !== "rejected" && (
                    <button
                      disabled={busy}
                      onClick={() => {
                        const reason = window.prompt(tr(lang, "Cancellation reason:"), "");
                        if (reason) void action("cancel", r.id, { note: reason, reason });
                      }}
                    >
                      {tr(lang, "Cancel")}
                    </button>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </DataTable>
      </div>
    </Panel>
  );
}
