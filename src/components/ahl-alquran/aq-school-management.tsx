"use client";

import { useCallback, useState } from "react";
import { SectionNav } from "@/components/ui/section-nav";
import { mergeMetrics, type SectionItem } from "@/lib/section-nav";
import { TeacherAttendancePanel } from "@/components/teacher-attendance-panel";
import { TeacherHoursBoard } from "@/components/teacher-hours-board";
import { ReplacementsPanel } from "@/components/school-admin/replacements-panel";
import { AuditPanel } from "@/components/school-admin/audit-panel";
import { AqJustificationQueue } from "./aq-absence-justifications";
import { AqTuitionRegister } from "./aq-tuition-register";

/**
 * V5-6.62 — الإدارة المدرسية لأهل القرآن، repliée dans إدارة الحلقات.
 *
 * Ce que faisait l'ancien écran : **cinq** panneaux empilés — présence des
 * enseignants, feuille d'heures, remplacements, journal d'audit, justificatifs en
 * attente — et un sixième absent (le registre des frais de scolarité). Pour
 * atteindre le dernier, il fallait faire défiler tout ce qui précède, et les
 * chiffres de chaque panneau n'étaient visibles qu'une fois arrivé dessus.
 *
 * Ce qu'il fait maintenant, exactement comme les finances :
 *  - **titre + une ligne de contexte + compteur**, une seule liste verticale ;
 *  - **deux lignes de chiffres** par section, jamais trois, et **aucune date de
 *    dernière mise à jour** ;
 *  - un seul panneau ouvert à la fois, dans une zone de ~690 px qui défile court ;
 *  - les compteurs viennent des panneaux eux-mêmes (`onSummary`) : ils disent le
 *    périmètre réel, pas une estimation, et jamais un zéro inventé avant chargement.
 *
 * Les droits ne changent pas : l'écran n'est monté que pour la direction, et chaque
 * panneau garde ses propres contrôles (`admin`).
 */

type Lang = "en" | "fr" | "ar";

const TEXTE = {
  fr: {
    label: "Administration de l'école",
    tuition: "Registre des frais de scolarité",
    teacherAttendance: "Présence des enseignants",
    hours: "Feuille d'heures",
    replacements: "Remplacements",
    audit: "Journal d'audit",
    justifications: "Justificatifs en attente",
    hintTuition: "Frais, échéances, reçus",
    hintTeacher: "Pointages et validation",
    hintHours: "Heures travaillées, corrections",
    hintReplacements: "Qui couvre qui, et quand",
    hintAudit: "Qui a changé quoi, et quand",
    hintJustifications: "Décisions en attente",
    entries: "{count} écritures",
    outstanding: "{amount} restant dû",
    records: "{count} pointages",
    pending: "{count} en attente",
    teachersCount: "{count} enseignants",
    corrections: "{count} corrections",
    activeReplacements: "{count} remplacements actifs",
    onRecord: "{count} au registre",
    auditEntries: "{count} entrées d'audit",
    filters: "{count} filtres actifs",
    pendingJustifications: "{count} à traiter",
    oldest: "la plus ancienne : {date}",
    halaqas: "{count} halaqas",
    students: "{count} élèves",
    teachers: "{count} enseignants",
  },
  en: {
    label: "School administration",
    tuition: "Tuition register",
    teacherAttendance: "Teacher attendance",
    hours: "Hours & statement",
    replacements: "Replacements",
    audit: "Audit log",
    justifications: "Pending justifications",
    hintTuition: "Fees, due dates, receipts",
    hintTeacher: "Check-ins and approval",
    hintHours: "Worked hours and corrections",
    hintReplacements: "Who covers whom, and when",
    hintAudit: "Who changed what, and when",
    hintJustifications: "Decisions awaiting the school",
    entries: "{count} entries",
    outstanding: "{amount} outstanding",
    records: "{count} check-ins",
    pending: "{count} pending",
    teachersCount: "{count} teachers",
    corrections: "{count} corrections",
    activeReplacements: "{count} active replacements",
    onRecord: "{count} on record",
    auditEntries: "{count} audit entries",
    filters: "{count} active filters",
    pendingJustifications: "{count} to decide",
    oldest: "oldest: {date}",
    halaqas: "{count} halaqas",
    students: "{count} students",
    teachers: "{count} teachers",
  },
  ar: {
    label: "الإدارة المدرسية",
    tuition: "سجل الرسوم الدراسية",
    teacherAttendance: "حضور المعلمين",
    hours: "الجدول الأسبوعي",
    replacements: "الإنابة المؤقتة للمعلمين",
    audit: "سجل التدقيق",
    justifications: "تبريرات بانتظار المعالجة",
    hintTuition: "الرسوم والاستحقاقات والإيصالات",
    hintTeacher: "التسجيل والاعتماد",
    hintHours: "الساعات والعمل والتصحيحات",
    hintReplacements: "من ينوب عن من ومتى",
    hintAudit: "من غيّر ماذا ومتى",
    hintJustifications: "قرارات تنتظر الإدارة",
    entries: "{count} حركة",
    outstanding: "{amount} متبقي",
    records: "{count} تسجيلًا",
    pending: "{count} منتظر",
    teachersCount: "{count} معلمًا",
    corrections: "{count} تصحيحًا",
    activeReplacements: "{count} إنابة نشطة",
    onRecord: "{count} في السجل",
    auditEntries: "{count} مدخلًا",
    filters: "{count} مرشحًا",
    pendingJustifications: "{count} للمعالجة",
    oldest: "الأقدم: {date}",
    halaqas: "{count} حلقة",
    students: "{count} طالبًا",
    teachers: "{count} معلمًا",
  },
} as const;

const remplir = (modele: string, valeurs: Record<string, string | number>) =>
  Object.entries(valeurs).reduce((texte, [cle, valeur]) => texte.replace(`{${cle}}`, String(valeur)), modele);

export function AqSchoolManagement({
  lang,
  halaqas,
  students,
  teachers,
  formatAmount,
}: {
  lang: Lang;
  /** Périmètre de repli, affiché tant qu'un panneau n'a pas publié les siens. */
  halaqas: number;
  students: number;
  teachers: number;
  formatAmount: (cents: number) => string;
}) {
  const w = TEXTE[lang] ?? TEXTE.fr;
  const [section, setSection] = useState("tuition");
  const [resumes, setResumes] = useState<{
    tuition?: { entries: number; outstanding: number };
    teacher?: { records: number; pending: number };
    hours?: { teachers: number; corrections: number };
    replacements?: { active: number; total: number };
    audit?: { entries: number; filters: number };
    justifications?: { pending: number; oldest: string | null };
  }>({});

  const resumeTuition = useCallback((r: { entries: number; outstanding: number }) => setResumes((p) => ({ ...p, tuition: r })), []);
  const resumeTeacher = useCallback((r: { records: number; pending: number }) => setResumes((p) => ({ ...p, teacher: r })), []);
  const resumeHours = useCallback((r: { teachers: number; corrections: number }) => setResumes((p) => ({ ...p, hours: r })), []);
  const resumeReplacements = useCallback((r: { active: number; total: number }) => setResumes((p) => ({ ...p, replacements: r })), []);
  const resumeAudit = useCallback((r: { entries: number; filters: number }) => setResumes((p) => ({ ...p, audit: r })), []);
  const resumeJustifications = useCallback((r: { pending: number; oldest: string | null }) => setResumes((p) => ({ ...p, justifications: r })), []);

  const repli = [
    remplir(w.halaqas, { count: halaqas }),
    remplir(w.students, { count: students }),
  ];

  const items: SectionItem[] = [
    {
      id: "tuition",
      label: w.tuition,
      count: resumes.tuition?.entries,
      hint: w.hintTuition,
      metrics: mergeMetrics(
        [
          resumes.tuition ? remplir(w.entries, { count: resumes.tuition.entries }) : null,
          resumes.tuition ? remplir(w.outstanding, { amount: formatAmount(resumes.tuition.outstanding) }) : null,
        ],
        repli,
      ),
    },
    {
      id: "teacher-attendance",
      label: w.teacherAttendance,
      count: resumes.teacher?.records,
      hint: w.hintTeacher,
      metrics: mergeMetrics(
        [
          resumes.teacher ? remplir(w.records, { count: resumes.teacher.records }) : null,
          resumes.teacher ? remplir(w.pending, { count: resumes.teacher.pending }) : null,
        ],
        [remplir(w.teachersCount, { count: teachers }), remplir(w.halaqas, { count: halaqas })],
      ),
    },
    {
      id: "hours",
      label: w.hours,
      count: resumes.hours?.teachers,
      hint: w.hintHours,
      metrics: mergeMetrics(
        [
          resumes.hours ? remplir(w.teachersCount, { count: resumes.hours.teachers }) : null,
          resumes.hours ? remplir(w.corrections, { count: resumes.hours.corrections }) : null,
        ],
        [remplir(w.teachersCount, { count: teachers }), remplir(w.halaqas, { count: halaqas })],
      ),
    },
    {
      id: "replacements",
      label: w.replacements,
      count: resumes.replacements?.active,
      hint: w.hintReplacements,
      metrics: mergeMetrics(
        [
          resumes.replacements ? remplir(w.activeReplacements, { count: resumes.replacements.active }) : null,
          resumes.replacements ? remplir(w.onRecord, { count: resumes.replacements.total }) : null,
        ],
        [remplir(w.teachersCount, { count: teachers }), remplir(w.halaqas, { count: halaqas })],
      ),
    },
    {
      id: "audit",
      label: w.audit,
      count: resumes.audit?.entries,
      hint: w.hintAudit,
      metrics: mergeMetrics(
        [
          resumes.audit ? remplir(w.auditEntries, { count: resumes.audit.entries }) : null,
          resumes.audit ? remplir(w.filters, { count: resumes.audit.filters }) : null,
        ],
        [remplir(w.students, { count: students }), remplir(w.teachersCount, { count: teachers })],
      ),
    },
    {
      id: "justifications",
      label: w.justifications,
      count: resumes.justifications?.pending,
      hint: w.hintJustifications,
      metrics: mergeMetrics(
        [
          resumes.justifications ? remplir(w.pendingJustifications, { count: resumes.justifications.pending }) : null,
          resumes.justifications?.oldest ? remplir(w.oldest, { date: resumes.justifications.oldest }) : null,
        ],
        [remplir(w.students, { count: students }), remplir(w.halaqas, { count: halaqas })],
      ),
    },
  ];

  return (
    <section dir={lang === "ar" ? "rtl" : "ltr"} className="rounded-2xl border border-[#dfe5dd] bg-white p-4 sm:p-5">
      <div className="mb-4">
        <h2 className="font-display text-xl font-semibold text-[#11352a]">{w.label}</h2>
        <p className="mt-0.5 text-[11px] text-[#707e74]">
          {lang === "ar"
            ? "ستة سجلات — واحد مفتوح في كل مرة، بارتفاع قصير ودوران واحد."
            : lang === "fr"
              ? "Six registres — un seul ouvert à la fois, une hauteur courte et un seul défilement."
              : "Six registers — one open at a time, a short height and a single scroll."}
        </p>
      </div>
      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:items-start">
        <SectionNav items={items} value={section} onChange={setSection} label={w.label} />
        {/* ≈ 690 px : la hauteur demandée, et un seul défilement court. */}
        <div className="min-w-0 max-h-[690px] overflow-y-auto pe-1">
          {section === "tuition" && <AqTuitionRegister lang={lang} onSummary={resumeTuition} />}
          {section === "teacher-attendance" && <TeacherAttendancePanel school="ahl-alquran" admin lang={lang} onSummary={resumeTeacher} />}
          {section === "hours" && <TeacherHoursBoard school="ahl-alquran" lang={lang} admin onSummary={resumeHours} />}
          {section === "replacements" && <ReplacementsPanel school="ahl-alquran" lang={lang} admin onSummary={resumeReplacements} />}
          {section === "audit" && <AuditPanel school="ahl-alquran" lang={lang} admin onSummary={resumeAudit} />}
          {section === "justifications" && <AqJustificationQueue lang={lang} onSummary={resumeJustifications} />}
        </div>
      </div>
    </section>
  );
}
