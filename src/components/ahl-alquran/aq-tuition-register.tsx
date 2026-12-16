"use client";

import { useEffect, useMemo, useState } from "react";
import { aqFetch } from "@/lib/ahl-alquran/client";
import { clampPage, filterRows, pageCount, pageSlice } from "@/lib/table-page";
import { money as formatMoney } from "@/lib/utils";

/**
 * V5-6.62 — سجل الرسوم الدراسية لأهل القرآن.
 *
 * Ahl Al-Quran n'avait pas de registre des frais de scolarité : les montants
 * n'apparaissaient qu'au cas par cas, dans la fiche d'un adulte
 * (`PersonFinance`). Un directeur ne pouvait donc pas répondre à « combien nous
 * doit-on ? » sans ouvrir les fiches une par une.
 *
 * Ce registre lit la même source que la fiche individuelle
 * (`/api/admin/finance?school=ahl-alquran`) : une seule vérité, deux portes.
 * Il publie son périmètre (`onSummary`) pour que la liste des sections affiche
 * un compteur réel, et non une estimation.
 */

type Lang = "en" | "fr" | "ar";

type Entry = {
  id: number;
  studentId: number;
  amount: number;
  status: string;
  dueDate: string | null;
  receiptNo: string | null;
  paidAt: string | null;
};

const LABELS = {
  fr: {
    title: "Registre des frais de scolarité",
    hint: "Frais, échéances et reçus",
    search: "Rechercher un reçu, une échéance, un statut…",
    results: "résultats",
    previous: "Précédent",
    next: "Suivant",
    pageOf: "Page {page} sur {pages}",
    empty: "Aucun frais enregistré pour Ahl Al-Quran.",
    noMatch: "Aucun résultat pour cette recherche",
    loading: "Chargement…",
    error: "Le registre n'a pas pu être chargé.",
    paid: "Payé",
    due: "À payer",
    amount: "Montant",
    dueDate: "Échéance",
    receipt: "Reçu",
    status: "Statut",
  },
  en: {
    title: "Tuition register",
    hint: "Fees, due dates and receipts",
    search: "Search a receipt, a due date, a status…",
    results: "results",
    previous: "Previous",
    next: "Next",
    pageOf: "Page {page} of {pages}",
    empty: "No tuition recorded for Ahl Al-Quran.",
    noMatch: "No match for this search",
    loading: "Loading…",
    error: "The register could not be loaded.",
    paid: "Paid",
    due: "Due",
    amount: "Amount",
    dueDate: "Due date",
    receipt: "Receipt",
    status: "Status",
  },
  ar: {
    title: "سجل الرسوم الدراسية",
    hint: "الرسوم والاستحقاقات والإيصالات",
    search: "ابحث عن إيصال أو تاريخ استحقاق أو حالة…",
    results: "نتيجة",
    previous: "السابق",
    next: "التالي",
    pageOf: "صفحة {page} من {pages}",
    empty: "لا توجد رسوم مسجلة لأهل القرآن.",
    noMatch: "لا نتيجة لهذا البحث",
    loading: "جار التحميل…",
    error: "تعذر تحميل السجل.",
    paid: "مدفوع",
    due: "مستحق",
    amount: "المبلغ",
    dueDate: "تاريخ الاستحقاق",
    receipt: "الإيصال",
    status: "الحالة",
  },
} as const;

const estPaye = (status: string) => ["paid", "settled"].includes(status.toLowerCase());

export function AqTuitionRegister({
  lang,
  onSummary,
}: {
  lang: Lang;
  onSummary?: (summary: { entries: number; outstanding: number }) => void;
}) {
  const w = LABELS[lang] ?? LABELS.fr;
  const [rows, setRows] = useState<Entry[] | null>(null);
  const [error, setError] = useState("");
  const [recherche, setRecherche] = useState("");
  const [page, setPage] = useState(1);

  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const response = await aqFetch("/api/admin/finance?school=ahl-alquran");
        const json = await response.json().catch(() => ({}));
        if (!alive) return;
        if (!response.ok || !Array.isArray(json.tuition)) throw new Error(json.error ?? w.error);
        setRows(json.tuition as Entry[]);
      } catch (e) {
        if (!alive) return;
        setRows([]);
        setError(e instanceof Error && e.message ? e.message : w.error);
      }
    })();
    return () => {
      alive = false;
    };
  }, [w.error]);

  const impayes = useMemo(
    () => (rows ?? []).filter((row) => !estPaye(row.status)).reduce((total, row) => total + row.amount, 0),
    [rows],
  );

  // Le périmètre est publié dès que les données arrivent : la liste des sections
  // peut alors remplacer ses chiffres de repli par les vrais.
  useEffect(() => {
    if (!rows) return;
    onSummary?.({ entries: rows.length, outstanding: impayes });
  }, [rows, impayes, onSummary]);

  const filtres = filterRows(rows ?? [], recherche, (row) =>
    `${row.receiptNo ?? ""} ${row.status} ${row.dueDate ?? ""} ${row.paidAt ?? ""} ${(row.amount / 100).toFixed(2)}`,
  );
  const pages = pageCount(filtres.length);
  const pageCourante = clampPage(page, pages);
  const visibles = pageSlice(filtres, pageCourante);

  // V5-6.70 — dollars canadiens, même format que les autres registres.
  const montant = (cents: number) => formatMoney(cents);

  return (
    <section dir={lang === "ar" ? "rtl" : "ltr"} className="rounded-2xl border border-[#dfe5dd] bg-white p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#11352a]">{w.title}</h2>
          <p className="mt-0.5 text-[11px] text-[#707e74]">{w.hint}</p>
        </div>
        <span className="rounded-xl bg-[#eef4ea] px-3 py-1.5 text-[11px] font-semibold text-[#11352a]">
          {rows ? `${filtres.length} ${w.results}` : "…"}
        </span>
      </div>

      {error && <p role="alert" className="mb-3 rounded-xl bg-[#fdf1ee] px-3 py-2 text-[11px] text-[#a74c3e]">{error}</p>}

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input
          className="input max-w-[280px]"
          placeholder={w.search}
          value={recherche}
          onChange={(event) => {
            setRecherche(event.target.value);
            setPage(1);
          }}
        />
        {pages > 1 && (
          <>
            <button type="button" className="rounded-lg border border-[#cbdccc] px-2 py-1 text-[10px] disabled:opacity-40" disabled={pageCourante <= 1} onClick={() => setPage(pageCourante - 1)}>
              {w.previous}
            </button>
            <span className="text-[10px] text-[#7c897e]">{w.pageOf.replace("{page}", String(pageCourante)).replace("{pages}", String(pages))}</span>
            <button type="button" className="rounded-lg border border-[#cbdccc] px-2 py-1 text-[10px] disabled:opacity-40" disabled={pageCourante >= pages} onClick={() => setPage(pageCourante + 1)}>
              {w.next}
            </button>
          </>
        )}
      </div>

      {!rows ? (
        <p className="text-xs text-[#7c897e]">{w.loading}</p>
      ) : !rows.length ? (
        <p className="text-xs text-[#7c897e]">{w.empty}</p>
      ) : !filtres.length ? (
        <p className="text-xs text-[#7c897e]">{w.noMatch}</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-start text-xs">
            <thead>
              <tr className="border-b border-[#e4e8e0] text-[9px] uppercase tracking-[0.1em] text-[#929b93]">
                <th className="p-2 text-start">{w.receipt}</th>
                <th className="p-2 text-start">{w.amount}</th>
                <th className="p-2 text-start">{w.dueDate}</th>
                <th className="p-2 text-start">{w.status}</th>
              </tr>
            </thead>
            <tbody>
              {visibles.map((row) => (
                <tr key={row.id} className="border-b border-[#edf0e9] last:border-0">
                  <td className="p-2 font-semibold text-[#11352a]">{row.receiptNo ?? `PAY-${row.id}`}</td>
                  <td className="p-2">{montant(row.amount)}</td>
                  <td className="p-2 text-[#7c897e]">{row.dueDate ?? "—"}</td>
                  <td className="p-2">
                    <span className={`rounded-lg px-2 py-0.5 text-[10px] font-semibold ${estPaye(row.status) ? "bg-[#e7f0e4] text-[#2d6148]" : "bg-[#f7edda] text-[#a57831]"}`}>
                      {estPaye(row.status) ? w.paid : w.due}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
