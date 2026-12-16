"use client";

import { useSchool } from "@/components/school-context";
import { useI18n } from "@/i18n/provider";
import { Button, Modal } from "@/components/ui";
import { Printer, ReceiptText } from "lucide-react";
import { formatDate, money } from "@/lib/utils";
import type { Payment } from "@/lib/types";

/**
 * V5-6.55 — Le reçu, extrait de `views/finance.tsx`.
 *
 * Ce fichier ne contenait plus qu'un composant vivant : ce reçu, importé par la
 * fiche élève. Le reste (`FinanceView`) n'était rendu par personne depuis que le
 * tableau de bord des finances est `components/finance/school-finance-management`.
 * Le code mort part, le reçu reste — à sa place, dans son propre fichier.
 */
export function ReceiptModal({payment,onClose}:{payment:Payment|null;onClose:()=>void}) {
  const { t } = useI18n();
  const {data}=useSchool(); if(!payment)return null; const student=data.students.find((item)=>item.id===payment.studentId);
  return<Modal open={!!payment} onClose={onClose} title={t("Payment receipt")} description={t("A printable receipt generated from the settled tuition record.")}><div className="print-area certificate rounded-xl border border-[#dfd4b9] p-7"><div className="flex items-start justify-between border-b border-[#ddd2b9] pb-5"><div><p className="font-display text-2xl">{t("Noor Quran School")}</p><p className="mt-1 text-[9px] uppercase tracking-[.18em] text-[#9a875f]">{t("Official payment receipt")}</p></div><ReceiptText size={28} className="text-[#a3844b]"/></div><div className="mt-6 grid grid-cols-2 gap-5 text-[11px]"><div><p className="text-[9px] uppercase text-[#9a8f77]">{t("Received from")}</p><p className="mt-1 font-semibold">Family of {student?.name}</p><p className="mt-1 text-[#8b816e]">{student?.admissionNo}</p></div><div className="text-end"><p className="text-[9px] uppercase text-[#9a8f77]">{t("Receipt number")}</p><p className="mt-1 font-semibold">{payment.receiptNo}</p><p className="mt-1 text-[#8b816e]">{formatDate(payment.paidAt)}</p></div></div><div className="mt-7 rounded-xl bg-[#f3ecdc] p-5"><div className="flex justify-between text-[11px]"><span>{payment.kind}</span><span className="font-semibold">{money(payment.amount)}</span></div><div className="mt-4 flex justify-between border-t border-[#d9ccb0] pt-4"><span className="font-semibold">{t("Total received")}</span><span className="font-display text-2xl">{money(payment.amount)}</span></div></div><div className="mt-5 flex justify-between text-[10px] text-[#817762]"><span>Payment method: {payment.method}</span><span>{t("Status: Paid in full")}</span></div><p className="mt-8 text-center text-[9px] leading-5 text-[#a09278]">{t("Thank you for supporting your child’s Quran education.")}<br/>{t("This receipt was generated automatically by Noor School.")}</p></div><div className="no-print mt-5 flex justify-end"><Button onClick={()=>window.print()}><Printer size={14}/>{t("Print / save as PDF")}</Button></div></Modal>;
}
