"use client";

import { useCallback, useEffect, useState } from "react";
import { authFetch } from "@/lib/client-session";
import { aqFetch } from "@/lib/ahl-alquran/client";
import { AlertBanner, Button, DataTable, Panel, SectionHeading, Td, Th } from "@/components/ui";
import { pick, tr } from "@/i18n";

type School = "otrojah" | "ahl-alquran";
type Lang = "en" | "fr" | "ar";

type AuditRow = {
  id: number;
  actorUserId: number | null;
  actorRole: string | null;
  action: string;
  entityType: string;
  entityId: number | null;
  groupId: number | null;
  reason: string | null;
  before: unknown;
  after: unknown;
  metadata: unknown;
  createdAt: string;
};

/** Entity types written by V5 / V5-2, grouped the way an administrator thinks. */
const ENTITY_TYPES: { value: string; en: string; fr: string; ar: string }[] = [
  { value: "student", en: "Students", fr: "Élèves", ar: "الطلاب" },
  { value: "class_group", en: "Class groups", fr: "Classes", ar: "الأقسام" },
  { value: "staff", en: "Employees & teachers", fr: "Personnel & enseignants", ar: "الموظفون والمعلمون" },
  { value: "payment", en: "Payments", fr: "Paiements", ar: "المدفوعات" },
  { value: "payroll", en: "Payroll", fr: "Salaires", ar: "الرواتب" },
  { value: "expense", en: "Expenses", fr: "Dépenses", ar: "المصروفات" },
  { value: "other_income", en: "Other income", fr: "Autres recettes", ar: "إيرادات أخرى" },
  { value: "teacher_attendance", en: "Teacher attendance", fr: "Présence des enseignants", ar: "حضور المعلمين" },
  { value: "attendance", en: "Student attendance", fr: "Présence des élèves", ar: "حضور الطلاب" },
  { value: "teacher_replacement", en: "Replacements", fr: "Remplacements", ar: "الإنابة" },
  { value: "aq_student", en: "AQ students", fr: "Élèves AQ", ar: "طلاب القرآن" },
  { value: "aq_teacher", en: "AQ teachers", fr: "Enseignants AQ", ar: "معلمو القرآن" },
  { value: "aq_attendance", en: "AQ attendance", fr: "Présence AQ", ar: "حضور القرآن" },
];

const PAGE_SIZE = 100;

/**
 * V5-2 audit history.
 * Read-only by design: rows are written server-side inside the same transaction
 * as the change they describe (or right after it), so the log cannot drift from
 * the data. Management only.
 *
 * React purity: no Date.now()/new Date() in render or state initialisers, and no
 * setState before the first await inside the effect (react-hooks 7 rules).
 */
export function AuditPanel({ school, lang, admin, onSummary }: { school: School; lang: Lang; admin: boolean; onSummary?: (summary: { entries: number; filters: number }) => void }) {
  const send = useCallback(
    (url: string, init?: RequestInit) => (school === "otrojah" ? authFetch(url, init) : aqFetch(url, init)),
    [school],
  );

  const [rows, setRows] = useState<AuditRow[] | null>(null);
  // V5-6.52 — l'écran publie son périmètre réel dans la liste de gauche.
  const [entityType, setEntityType] = useState("");
  const [action, setAction] = useState("");
  const [actorUserId, setActorUserId] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [hasMore, setHasMore] = useState(false);
  // V5-6.57 — Le total exact renvoyé par la route, et non le nombre de lignes chargées.
  const [total, setTotal] = useState<number | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [expanded, setExpanded] = useState<number | null>(null);
  useEffect(() => {
    const actifs = [entityType, action, actorUserId, from, to].filter(Boolean).length;
    onSummary?.({ entries: total ?? rows?.length ?? 0, filters: actifs });
  }, [rows, total, entityType, action, actorUserId, from, to, onSummary]);
  const [error, setError] = useState("");

  const buildQuery = useCallback(
    (format?: string, offset = 0) => {
      const params = new URLSearchParams({ school, limit: String(PAGE_SIZE), offset: String(offset) });
      if (entityType) params.set("entityType", entityType);
      if (action) params.set("action", action);
      if (actorUserId.trim()) params.set("actorUserId", actorUserId.trim());
      if (from) params.set("from", new Date(`${from}T00:00:00`).toISOString());
      if (to) params.set("to", new Date(`${to}T23:59:59`).toISOString());
      if (format) params.set("format", format);
      return `/api/audit?${params.toString()}`;
    },
    [school, entityType, action, actorUserId, from, to],
  );

  const fetchPage = useCallback(
    async (offset: number) => {
      const response = await send(buildQuery(undefined, offset));
      const data = await response.json().catch(() => null);
      if (!response.ok) throw new Error(data?.error ?? `HTTP ${response.status}`);
      return {
        rows: (data.audit ?? []) as AuditRow[],
        hasMore: Boolean(data.hasMore),
        total: typeof data.total === "number" ? data.total : null,
      };
    },
    [buildQuery, send],
  );

  useEffect(() => {
    if (!admin) return;
    let active = true;
    (async () => {
      try {
        const page = await fetchPage(0);
        if (active) {
          setRows(page.rows);
          setHasMore(page.hasMore);
          setTotal(page.total);
        }
      } catch (e) {
        if (active) setError(String((e as Error).message));
      }
    })();
    return () => {
      active = false;
    };
  }, [admin, fetchPage]);

  async function reload() {
    setError("");
    try {
      const page = await fetchPage(0);
      setRows(page.rows);
      setHasMore(page.hasMore);
      setTotal(page.total);
      setExpanded(null);
    } catch (e) {
      setError(String((e as Error).message));
    }
  }

  async function loadMore() {
    if (!rows) return;
    setLoadingMore(true);
    setError("");
    try {
      const page = await fetchPage(rows.length);
      setRows([...rows, ...page.rows]);
      setHasMore(page.hasMore);
      if (page.total !== null) setTotal(page.total);
    } catch (e) {
      setError(String((e as Error).message));
    } finally {
      setLoadingMore(false);
    }
  }

  async function download() {
    const response = await send(buildQuery("csv"));
    if (!response.ok) {
      setError(tr(lang, "Export failed."));
      return;
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = `audit-${school}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (!admin) {
    return (
      <Panel>
        <p>{tr(lang, "Management only.")}</p>
      </Panel>
    );
  }

  const json = (value: unknown) => {
    if (value == null) return "—";
    const text = typeof value === "string" ? value : JSON.stringify(value, null, 1);
    return text.length > 600 ? `${text.slice(0, 600)}…` : text;
  };
  const loading = rows === null;

  return (
    <Panel dir={lang === "ar" ? "rtl" : "ltr"}>
      {/* V5-6.70 — même en-tête que les huit autres sections d'إدارة المدرسة :
          sur-titre, titre d'affichage, une ligne d'explication, action à droite. */}
      <SectionHeading
        eyebrow={tr(lang, "Traceability")}
        title={tr(lang, "Audit history")}
        description={tr(lang, "Who changed what, and when — filter, read, export.")}
        action={<>
          <span className="text-[11px] text-[var(--ink-muted)]">
            {total !== null ? total.toLocaleString() : rows ? rows.length : "…"} {tr(lang, "entries")}
          </span>
          <Button size="sm" variant="secondary" type="button" onClick={() => void download()}>
            {tr(lang, "Export CSV")}
          </Button>
        </>}
      />

      <form
        className="flex flex-wrap items-end gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          void reload();
        }}
      >
        <label className="text-sm">
          {tr(lang, "Entity")}
          <select className="block rounded border p-2" value={entityType} onChange={(e) => setEntityType(e.target.value)}>
            <option value="">{tr(lang, "All")}</option>
            {ENTITY_TYPES.map((type) => (
              <option key={type.value} value={type.value}>
                {pick(lang, type.en, type.fr, type.ar)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          {tr(lang, "Action")}
          <select className="block rounded border p-2" value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="">{tr(lang, "All")}</option>
            {["create", "update", "delete", "settle", "create_override", "cancel", "approve", "reject", "revoke", "extend"].map((verb) => (
              <option key={verb} value={verb}>
                {verb}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          {tr(lang, "User id")}
          <input
            className="block w-28 rounded border p-2"
            inputMode="numeric"
            value={actorUserId}
            onChange={(e) => setActorUserId(e.target.value.replace(/[^0-9]/g, ""))}
          />
        </label>
        <label className="text-sm">
          {tr(lang, "From")}
          <input type="date" className="block rounded border p-2" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="text-sm">
          {tr(lang, "To")}
          <input type="date" className="block rounded border p-2" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <Button>{tr(lang, "Refresh")}</Button>
      </form>

      {action && (
        <p className="text-xs text-[var(--ink-muted)]">
          {tr(lang, "A bare verb such as \"create\" lists every *.create entry; \"payment.settle\" is exact.")}
        </p>
      )}

      {error && (
        <AlertBanner>{error}</AlertBanner>
      )}

      <div className="overflow-x-auto">
        <DataTable>
          <thead>
            <tr>
              {[
                tr(lang, "When"),
                tr(lang, "Actor"),
                tr(lang, "Action"),
                tr(lang, "Entity"),
                tr(lang, "What changed"),
                tr(lang, "Reason"),
              ].map((label, index) => (
                <Th key={index} className="p-2 text-start">
                  {label}
                </Th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((row) => (
              <tr key={row.id} className="border-t align-top">
                <Td className="whitespace-nowrap p-2">{new Date(row.createdAt).toLocaleString()}</Td>
                <Td className="p-2">
                  {row.actorUserId ?? "—"}
                  <span className="block text-xs text-[var(--ink-muted)]">{row.actorRole ?? ""}</span>
                </Td>
                <Td className="p-2 font-mono text-xs">{row.action}</Td>
                <Td className="p-2 text-xs">
                  {row.entityType}
                  {row.entityId ? ` #${row.entityId}` : ""}
                  {row.groupId ? <span className="block text-[var(--ink-muted)]">group #{row.groupId}</span> : null}
                </Td>
                <Td className="p-2">
                  <button
                    type="button"
                    className="text-start text-xs underline decoration-dotted"
                    onClick={() => setExpanded(expanded === row.id ? null : row.id)}
                  >
                    {row.before == null && row.after == null
                      ? tr(lang, "no payload")
                      : expanded === row.id
                        ? tr(lang, "hide details")
                        : tr(lang, "show details")}
                  </button>
                  {expanded === row.id && (
                    <div className="mt-1 grid gap-2 md:grid-cols-2">
                      <pre className="max-h-56 overflow-auto rounded bg-[var(--surface-2)] p-2 text-[10px] leading-4">
                        {tr(lang, "Before")}: {json(row.before)}
                      </pre>
                      <pre className="max-h-56 overflow-auto rounded bg-[var(--surface-2)] p-2 text-[10px] leading-4">
                        {tr(lang, "After")}: {json(row.after)}
                      </pre>
                    </div>
                  )}
                </Td>
                <Td className="p-2 text-xs">{row.reason ?? "—"}</Td>
              </tr>
            ))}
            {!rows?.length && !loading && (
              <tr>
                <Td colSpan={6} className="p-4 text-center text-[var(--ink-muted)]">
                  {tr(lang, "No audit entry for this filter.")}
                </Td>
              </tr>
            )}
            {loading && (
              <tr>
                <Td colSpan={6} className="p-4 text-center text-[var(--ink-muted)]">
                  {tr(lang, "Loading…")}
                </Td>
              </tr>
            )}
          </tbody>
        </DataTable>
      </div>

      {hasMore && (
        <button
          type="button"
          disabled={loadingMore}
          className="rounded border px-4 py-2 text-sm"
          onClick={() => void loadMore()}
        >
          {loadingMore ? tr(lang, "Loading…") : tr(lang, "Load more")}
        </button>
      )}
    </Panel>
  );
}
