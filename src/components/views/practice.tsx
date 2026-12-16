"use client";

/**
 * V5-6.63 — « Jeux du Coran » et « Nourania » étaient deux diapositives voisines
 * qui répondaient à la même question : « où en est la pratique interactive ? ».
 * Même enfant, même enseignant, même séance de dix minutes. Une seule entrée,
 * deux sections — et les deux écrans restent entiers, rien n'est retiré.
 */

import { useI18n } from "@/i18n/provider";
import { useSchool } from "@/components/school-context";
import { Tabs } from "@/components/ui";
import { QuranGamesView } from "@/components/views/quran-games";
import { NouraniaView } from "@/components/views/nourania";

export function PracticeView({ section = "quran-games", onSection }: { section?: string; onSection?: (id: string) => void }) {
  const { t } = useI18n();
  const { data, activeStudent } = useSchool();
  const games = data.qgSessions.filter((row) => row.studentId === activeStudent?.id).length;
  const lessons = data.nouraniaProgress.filter((row) => row.studentId === activeStudent?.id).length;

  return (
    <div className="space-y-4">
      <Tabs
        value={section}
        onChange={(id) => onSection?.(id)}
        items={[
          { id: "quran-games", label: t("nav.games"), count: games || undefined },
          { id: "nourania", label: t("nav.nourania"), count: lessons || undefined },
        ]}
      />
      {section === "nourania" ? <NouraniaView /> : <QuranGamesView />}
    </div>
  );
}
