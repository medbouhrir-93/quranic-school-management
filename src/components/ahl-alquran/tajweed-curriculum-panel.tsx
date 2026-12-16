"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, ChevronRight, Lock, Sparkles } from "lucide-react";
import { RULE_LABELS, type CurriculumProgress, type LevelStatus, type RuleStatus } from "@/lib/tajweed-curriculum";
import { useI18n } from "@/i18n/provider";

/**
 * V5-6.33 — Onglet « Programme » : la progression de Tajwid, élève par élève.
 *
 * Le composant ne calcule rien : il affiche ce que `assessCurriculum()` renvoie
 * (`/api/ahl-alquran/curriculum`). Une seule définition du progrès, côté serveur,
 * exactement celle qui note les questionnaires.
 */

type Student = { id: number; name: string };

type Loaded = {
  students?: Student[];
  progress?: CurriculumProgress;
  student?: Student;
};

const STATUS_TEXT: Record<RuleStatus, string> = {
  mastered: "mastered",
  learning: "in progress",
  untested: "not tested",
};

const STATUS_CLASS: Record<RuleStatus, string> = {
  mastered: "bg-[#e3efe4] text-[#1c5c3a]",
  learning: "bg-[#fdf0d8] text-[#8a5a12]",
  untested: "bg-[#eef1ee] text-[#637268]",
};

const LEVEL_CLASS: Record<LevelStatus, string> = {
  mastered: "border-[#1c5c3a] bg-[#f4f8f2]",
  in_progress: "border-[#bfa15a] bg-[#fffdf6]",
  untested: "border-[#e4e9e2] bg-white",
  locked: "border-dashed border-[#d6dcd4] bg-[#f7f8f6]",
};

export function TajweedCurriculumPanel({ students }: { students: Student[] }) {
  const { t, locale } = useI18n();
  const [roster, setRoster] = useState<Student[]>(students);
  const [selected, setSelected] = useState<number | null>(students[0]?.id ?? null);
  const [progress, setProgress] = useState<CurriculumProgress | null>(null);
  const [studentName, setStudentName] = useState<string>("");
  const [error, setError] = useState<string | null>(null);
  /** L'élève dont la progression est réellement affichée : témoin de chargement. */
  const [loadedFor, setLoadedFor] = useState<number | null | undefined>(undefined);
  const busy = selected !== loadedFor;

  useEffect(() => {
    let alive = true;
    void (async () => {
      const query = selected === null ? "" : `?studentId=${selected}`;
      let payload: Loaded = {};
      let failure: string | null = null;
      try {
        const response = await fetch(`/api/ahl-alquran/curriculum${query}`, { cache: "no-store" });
        const json = await response.json().catch(() => ({}));
        if (response.ok) payload = json as Loaded;
        else failure = json.error ?? "Erreur";
      } catch (err) {
        failure = err instanceof Error ? err.message : "Erreur";
      }
      if (!alive) return;

      setLoadedFor(selected);
      setError(failure);
      if (failure) {
        setProgress(null);
        return;
      }
      if (Array.isArray(payload.students)) {
        setRoster(payload.students);
        // Aucun élève nommé : on prend le premier de la liste, l'effet relance la requête.
        if (selected === null && payload.students.length > 0) setSelected(payload.students[0].id);
      }
      if (payload.progress) {
        setProgress(payload.progress);
        setStudentName(payload.student?.name ?? "");
      }
    })();
    return () => {
      alive = false;
    };
  }, [selected]);

  const totals = useMemo(() => {
    const rules = progress ? progress.levels.flatMap((level) => level.rules) : [];
    return {
      mastered: rules.filter((rule) => rule.status === "mastered").length,
      rules: rules.length,
    };
  }, [progress]);

  return (
    <section className="rounded-3xl bg-white p-6 shadow-sm ring-1 ring-[#e1e6de]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-display text-xl">{t("Programme")}</h2>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-[#637268]">
            {t("Four levels followed in listening order. A level opens only once the previous one is acquired, and a rule is acquired only after 5 different questions passed at 80% or more.")}
          </p>
        </div>
        {roster.length > 0 && (
          <label className="text-xs font-semibold text-[#637268]">
            {t("Student")}
            <select
              value={selected ?? ""}
              onChange={(event) => setSelected(event.target.value ? Number(event.target.value) : null)}
              className="mt-1 block rounded-xl border border-[#dfe5dc] bg-white px-3 py-2 text-sm font-semibold text-[#11352a]"
            >
              {roster.map((student) => (
                <option key={student.id} value={student.id}>
                  {student.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {error && <p className="mt-4 rounded-2xl bg-[#fef2f2] px-4 py-2.5 text-sm text-[#991b1b]">{error}</p>}

      {!error && roster.length === 0 && (
        <p className="mt-4 text-sm text-[#637268]">{t("No student attached to your Halaqas yet.")}</p>
      )}

      {progress && (
        <>
          <div className="mt-5 flex flex-wrap items-center gap-2 text-xs font-semibold text-[#11352a]">
            <span className="rounded-full bg-[#11352a] px-3 py-1 text-white">
              {studentName || t("Student")} · {progress.masteredLevels}/4 {t("levels")}
            </span>
            <span className="rounded-full bg-[#eef1ee] px-3 py-1">
              {totals.mastered}/{totals.rules} {t("rules acquired")}
            </span>
            <span className="rounded-full bg-[#eef1ee] px-3 py-1">{progress.answered} {t("answer(s) analysed")}</span>
          </div>

          <div className="mt-3 h-2 overflow-hidden rounded-full bg-[#eef1ee]">
            <div
              className="h-full rounded-full bg-[#1c5c3a] transition-all"
              style={{ width: `${totals.rules ? Math.round((totals.mastered / totals.rules) * 100) : 0}%` }}
            />
          </div>

          {progress.next ? (
            <div className="mt-4 flex items-start gap-3 rounded-2xl bg-[#fdf6e6] px-4 py-3">
              <Sparkles size={16} className="mt-0.5 shrink-0 text-[#8a5a12]" />
              <p className="text-sm text-[#5c4a1c]">
                <span className="font-semibold">{t("Next step:")}</span> {RULE_LABELS[progress.next.rule][locale]} — {t("Level {n}", { n: progress.next.level })}
                {progress.next.level}.
              </p>
            </div>
          ) : (
            <div className="mt-4 flex items-start gap-3 rounded-2xl bg-[#eef7ef] px-4 py-3">
              <Check size={16} className="mt-0.5 shrink-0 text-[#1c5c3a]" />
              <p className="text-sm font-semibold text-[#1c5c3a]">{t("All four levels are acquired.")}</p>
            </div>
          )}

          <ol className="mt-4 grid gap-3">
            {progress.levels.map((level) => {
              const locked = level.status === "locked";
              return (
                <li key={level.key} className={`rounded-2xl border px-4 py-3 ${LEVEL_CLASS[level.status]}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-[#8a948c]">{level.level}</span>
                    <h3 className="font-semibold text-[#11352a]">{level.title[locale]}</h3>
                    {level.status === "mastered" && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#1c5c3a] px-2 py-0.5 text-[10px] font-bold text-white">
                        <Check size={10} /> {t("mastered")}
                      </span>
                    )}
                    {locked && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#e6e9e5] px-2 py-0.5 text-[10px] font-bold text-[#637268]">
                        <Lock size={10} /> {t("locked")}
                      </span>
                    )}
                    <span className="ms-auto text-[11px] text-[#637268]">
                      {level.masteredRules}/{level.totalRules} {t("rules")}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-[#637268]">{level.intent[locale]}</p>

                  {locked ? (
                    <p className="mt-2 text-xs italic text-[#8a948c]">
                      {t("Opens after the previous level is acquired.")}
                    </p>
                  ) : (
                    <ul className="mt-2 grid gap-1.5">
                      {level.rules.map((rule) => (
                        <li key={rule.rule} className="flex flex-wrap items-center gap-2 text-xs">
                          <ChevronRight size={12} className="rtl:rotate-180 text-[#b6bfb4]" />
                          <span className="font-semibold text-[#11352a]">{RULE_LABELS[rule.rule][locale]}</span>
                          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${STATUS_CLASS[rule.status]}`}>
                            {t(STATUS_TEXT[rule.status])}
                          </span>
                          <span className="text-[#8a948c]">
                            {rule.answered === 0
                              ? t("no answer")
                              : `${rule.correct}/${rule.answered} ${t("correct")} · ${rule.distinct} ${t("different question(s)")}${
                                  rule.rate === null ? "" : ` · ${rule.rate}%`
                                }`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            })}
          </ol>
        </>
      )}

      {busy && !progress && <p className="mt-4 text-sm text-[#637268]">{t("Loading progress…")}</p>}
      {!busy && progress === null && roster.length > 0 && !error && (
        <p className="mt-4 text-sm text-[#637268]">{t("No progress recorded for this student.")}</p>
      )}
    </section>
  );
}
