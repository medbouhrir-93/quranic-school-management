"use client";

/**
 * V5-6.63 — « Finances » et « Relances de paiement ».
 *
 * Les relances ne parlent que des impayés du registre des frais : c'était une
 * deuxième diapositive pour la même question. Elles deviennent la seconde
 * section de l'entrée « Finances ». Le bouton `إضافة سجل جديد`, les filtres, la
 * recherche et la pagination de la gestion financière ne changent pas d'un pixel.
 */

import { useI18n } from "@/i18n/provider";
import { Tabs } from "@/components/ui";
import { SchoolFinanceManagement } from "@/components/finance/school-finance-management";
import { PaymentFollowUp } from "@/components/views/payment-follow-up";

export function FinanceGroupView({ section = "registers", onSection }: { section?: string; onSection?: (id: string) => void }) {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <Tabs
        value={section}
        onChange={(id) => onSection?.(id)}
        items={[
          { id: "registers", label: t("nav.financeRegisters") },
          { id: "reminders", label: t("nav.reminders") },
        ]}
      />
      {section === "reminders" ? <PaymentFollowUp /> : <SchoolFinanceManagement fixedSchool="otrojah" />}
    </div>
  );
}
