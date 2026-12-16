"use client";

/**
 * V5-6.64 — Première diapositive d'Ahl Al-Quran, par rôle.
 *
 * Direction : halaqas, monde (élèves / enseignants), assiduité du jour, argent.
 * Enseignant : ses halaqas, ses élèves, l'assiduité de ses halaqas, ce qui attend
 * une correction. Élève : ses tâches, son assiduité, ses dernières séances.
 *
 * Rien qui ne soit mesuré : une tuile sans donnée affiche « — ». La finance est
 * lue sur la **même route** que le registre des frais (`/api/admin/finance`) —
 * une vérité, deux portes.
 *
 * Le centre de contrôle n'a plus d'entrée dans le menu (6.60 → 6.64) : il reste
 * cette porte, et l'adresse directe.
 */

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight, BookOpen, CalendarCheck, CheckCircle2, ClipboardList, GraduationCap,
  LayoutGrid, Users, Wallet,
} from "lucide-react";
import { aqFetch } from "@/lib/ahl-alquran/client";
import { aqToday, aqt } from "@/lib/ahl-alquran/i18n";
import type { AqData, AqLang, AqUser } from "@/lib/ahl-alquran/types";
import { aqAdminSheet, aqStudentSheet, aqTeacherSheet, upcomingTasks, type AqNumbers } from "@/lib/aq-overview";
import { cn, formatNumber, money as formatMoney } from "@/lib/utils";

type Finance = { entries: number; received: number; outstanding: number };

// V5-6.70 — même monnaie et même format que le reste de la plateforme.
const money = (cents: number) => formatMoney(cents);

function Tile({ icon: Icon, label, value, note }: { icon: typeof Users; label: string; value: string; note?: string }) {
  return (
    <div className="rounded-2xl border border-[#e1e6de] bg-white p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-xs text-[#6f7c73]">{label}</p>
          <p className="mt-2 font-display text-3xl font-semibold text-[#11352a]">{value}</p>
        </div>
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#eef3ea] text-[#2d6a4f]"><Icon size={17} /></span>
      </div>
      {note && <p className="mt-1.5 truncate text-[11px] text-[#849087]">{note}</p>}
    </div>
  );
}

function Panel({ title, hint, action, children }: { title: string; hint?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#dfe5dd] bg-white p-5 sm:p-6">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-xl font-semibold text-[#11352a]">{title}</h2>
          {hint && <p className="mt-0.5 text-xs text-[#6d7a71]">{hint}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function AqOverview({
  user, data, lang, onNavigate,
}: {
  user: AqUser;
  data: AqData;
  lang: AqLang;
  onNavigate: (section: string) => void;
}) {
  const t = (key: string, vars?: Record<string, string | number>) => aqt(lang, key, vars);
  const today = aqToday();
  const [finance, setFinance] = useState<Finance | null>(null);
  const isAdmin = user.role === "admin";

  // Une seule lecture, la route du registre des frais. Tant qu'elle n'a pas
  // répondu, les deux montants valent « — » : pas de zéro trompeur.
  useEffect(() => {
    if (!isAdmin) return;
    let alive = true;
    aqFetch("/api/admin/finance?school=ahl-alquran")
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (!alive || !payload || !Array.isArray(payload.tuition)) return;
        const rows = payload.tuition as { amount: number; status: string }[];
        const received = rows.filter((row) => row.status === "paid").reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
        const outstanding = rows.filter((row) => row.status !== "paid" && row.status !== "waived").reduce((sum, row) => sum + (Number(row.amount) || 0), 0);
        setFinance({ entries: rows.length, received, outstanding });
      })
      .catch(() => undefined);
    return () => { alive = false; };
  }, [isAdmin]);

  const numbers: AqNumbers = isAdmin
    ? aqAdminSheet(data, today)
    : user.role === "teacher"
      ? aqTeacherSheet(data, user.id, today)
      : aqStudentSheet(data, user.id, today);
  const rate = numbers.attendance.rate;

  const hero = isAdmin
    ? { title: t("ov.adminHero"), line: t("ov.adminLine", { h: numbers.halaqas.active, s: numbers.people.students, t: numbers.people.teachers, a: numbers.attendance.records }), primary: { label: t("ov.openHalaqas"), go: "halaqas" }, secondary: { label: t("ov.openFinance"), go: "finance" } }
    : user.role === "teacher"
      ? { title: t("ov.teacherHero"), line: t("ov.teacherLine", { h: numbers.halaqas.active, s: numbers.people.students, p: numbers.attendance.present }), primary: { label: t("ov.openHalaqas"), go: "halaqas" }, secondary: { label: t("nav.studio"), go: "studio" } }
      : { title: t("ov.studentHero"), line: t("ov.studentLine", { p: numbers.work.pendingTasks, r: rate === null ? "—" : `${rate}%`, d: numbers.progress.last7 }), primary: { label: t("ov.openLearning"), go: "learning" }, secondary: { label: t("nav.studio"), go: "studio" } };

  return (
    <div className="space-y-5">
      <section className="relative overflow-hidden rounded-2xl bg-[#11352a] px-6 py-7 text-white sm:px-8">
        <div className="absolute inset-0 opacity-40" style={{ background: "radial-gradient(circle at 85% 20%, #6f8a5c55, transparent 34%), radial-gradient(circle at 15% 120%, #c69a4d33, transparent 46%)" }} />
        <div className="relative">
          <p className="text-[11px] font-semibold uppercase tracking-[.18em] text-[#e7d3a0]">{t("ov.hello", { name: user.name.split(" ")[0] })}</p>
          <h1 className="mt-3 font-display text-[clamp(24px,3.2vw,36px)] leading-tight text-white">{hero.title}</h1>
          <p className="mt-3 max-w-2xl text-[12px] leading-6 text-white/55">{hero.line}</p>
          <div className="mt-5 flex flex-wrap gap-2">
            <button type="button" onClick={() => onNavigate(hero.primary.go)} className="inline-flex h-10 items-center gap-2 rounded-xl bg-[#e7d3a0] px-4 text-xs font-semibold text-[#11352a] transition hover:bg-[#efe0bb]">{hero.primary.label}<ArrowUpRight size={14} /></button>
            <button type="button" onClick={() => onNavigate(hero.secondary.go)} className="inline-flex h-10 items-center gap-2 rounded-xl border border-white/15 bg-white/[.07] px-4 text-xs font-semibold text-white transition hover:bg-white/15">{hero.secondary.label}</button>
          </div>
        </div>
      </section>

      <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
        {isAdmin ? <>
          <Tile icon={LayoutGrid} label={t("ov.kpi.halaqas")} value={formatNumber(numbers.halaqas.active)} note={t("kpi.archivedCount", { n: numbers.halaqas.archived })} />
          <Tile icon={Users} label={t("ov.kpi.students")} value={formatNumber(numbers.people.students)} note={t("ov.kpi.unassigned", { n: numbers.people.unassigned })} />
          <Tile icon={GraduationCap} label={t("ov.kpi.teachers")} value={formatNumber(numbers.people.teachers)} />
          <Tile icon={CalendarCheck} label={t("ov.kpi.attendance")} value={rate === null ? "—" : `${rate}%`} note={numbers.attendance.records === 0 ? t("ov.noRecord") : t("ov.today")} />
        </> : user.role === "teacher" ? <>
          <Tile icon={LayoutGrid} label={t("ov.kpi.halaqas")} value={formatNumber(numbers.halaqas.active)} />
          <Tile icon={Users} label={t("kpi.students")} value={formatNumber(numbers.people.students)} />
          <Tile icon={CalendarCheck} label={t("ov.kpi.attendance")} value={rate === null ? "—" : `${rate}%`} note={numbers.attendance.records === 0 ? t("ov.noRecord") : t("ov.today")} />
          <Tile icon={ClipboardList} label={t("ov.kpi.pendingTasks")} value={formatNumber(numbers.work.pendingTasks)} note={t("kpi.completedTasks", { n: numbers.work.completedTasks })} />
        </> : <>
          <Tile icon={ClipboardList} label={t("ov.kpi.pendingTasks")} value={formatNumber(numbers.work.pendingTasks)} note={t("kpi.completedTasks", { n: numbers.work.completedTasks })} />
          <Tile icon={CalendarCheck} label={t("ov.kpi.rate")} value={rate === null ? "—" : `${rate}%`} note={numbers.attendance.records === 0 ? t("ov.noRecord") : t("ov.today")} />
          <Tile icon={BookOpen} label={t("ov.kpi.progress")} value={formatNumber(numbers.progress.total)} note={t("ov.lastProgress")} />
          <Tile icon={CheckCircle2} label={t("ov.kpi.evaluations")} value={formatNumber(numbers.work.evaluations)} note={numbers.work.averageScore === null ? "—" : `${numbers.work.averageScore}%`} />
        </>}
      </div>

      <div className={cn("grid gap-5", isAdmin ? "xl:grid-cols-[1fr_.8fr]" : "xl:grid-cols-[1.1fr_.9fr]")}>
        {isAdmin && (
          <Panel
            title={t("ov.money")}
            hint={t("ov.moneyHint")}
            action={<button type="button" onClick={() => onNavigate("finance")} className="text-[11px] font-semibold text-[#2d6a4f]">{t("ov.openFinance")}</button>}
          >
            <div className="grid gap-2.5 sm:grid-cols-2">
              <div className="rounded-xl bg-[#eef3ea] p-3.5">
                <p className="text-[11px] text-[#6f7c73]">{t("ov.received")}</p>
                <p className="mt-1 font-display text-xl text-[#11352a]">{finance ? money(finance.received) : "—"}</p>
              </div>
              <div className="rounded-xl bg-[#f8f1e3] p-3.5">
                <p className="text-[11px] text-[#87775a]">{t("ov.outstanding")}</p>
                <p className="mt-1 font-display text-xl text-[#8a6a2c]">{finance ? money(finance.outstanding) : "—"}</p>
              </div>
            </div>
            <p className="mt-3 text-[11px] text-[#849087]">{finance ? `${formatNumber(finance.entries)} · ${t("ov.moneyHint")}` : t("ov.loading")}</p>
          </Panel>
        )}

        {isAdmin && (
          <Panel title={t("ov.controlCenter")} hint={t("ov.controlCenterHint")}>
            <Link href="/admin/overview?school=ahl-alquran" className="flex items-center gap-3 rounded-xl border border-[#e1e6de] bg-[#fafbf6] px-4 py-3 transition hover:border-[#b9c9bc] hover:bg-white">
              <span className="grid h-9 w-9 place-items-center rounded-lg bg-[#eef3ea] text-[#2d6a4f]"><Wallet size={16} /></span>
              <span className="min-w-0 flex-1 text-xs font-semibold text-[#11352a]">{t("brand.name")}</span>
              <span className="flex items-center gap-1 text-[11px] font-semibold text-[#2d6a4f]">{t("ov.open")}<ArrowUpRight size={13} /></span>
            </Link>
          </Panel>
        )}

        {user.role === "teacher" && (
          <Panel title={t("ov.myHalaqas")} action={<button type="button" onClick={() => onNavigate("halaqas")} className="text-[11px] font-semibold text-[#2d6a4f]">{t("ov.openHalaqas")}</button>}>
            <div className="space-y-2">
              {data.halaqas.filter((halaqa) => data.halaqaTeachers.some((row) => row.halaqaId === halaqa.id && row.teacherId === user.id)).map((halaqa) => (
                <div key={halaqa.id} className="flex items-center justify-between gap-2 rounded-xl border border-[#e8ece5] px-3.5 py-2.5">
                  <span className="min-w-0"><span className="block truncate text-xs font-semibold text-[#11352a]">{halaqa.name}</span><span className="block text-[10px] text-[#849087]">{halaqa.schedule}</span></span>
                  <span className="shrink-0 rounded-full bg-[#eef3ea] px-2 py-0.5 text-[10px] font-semibold text-[#2d6a4f]">{formatNumber(data.enrollments.filter((row) => row.halaqaId === halaqa.id && row.status === "active").length)}</span>
                </div>
              ))}
              {!data.halaqas.some((halaqa) => data.halaqaTeachers.some((row) => row.halaqaId === halaqa.id && row.teacherId === user.id)) && <p className="text-xs text-[#849087]">{t("halaqa.emptyTitle")}</p>}
            </div>
          </Panel>
        )}

        {user.role === "student" && (
          <Panel title={t("ov.myTasks")} action={<button type="button" onClick={() => onNavigate("learning")} className="text-[11px] font-semibold text-[#2d6a4f]">{t("ov.openLearning")}</button>}>
            <div className="space-y-2">
              {upcomingTasks(data, user.id, 4).map((task) => (
                <div key={task.id} className="rounded-xl border border-[#e8ece5] px-3.5 py-2.5">
                  <p className="text-xs font-semibold text-[#11352a]">{task.title}</p>
                  <p className="mt-0.5 text-[10px] text-[#849087]">{task.passage}{task.dueDate ? ` · ${task.dueDate}` : ""}</p>
                </div>
              ))}
              {!upcomingTasks(data, user.id, 1).length && <p className="text-xs text-[#849087]">{t("ov.noTasks")}</p>}
            </div>
          </Panel>
        )}

        <Panel
          title={user.role === "student" ? t("ov.lastProgress") : t("kpi.progressLogs")}
          hint={numbers.progress.last7 ? `${formatNumber(numbers.progress.last7)} · ${t("ov.today")}` : undefined}
        >
          <div className="space-y-2">
            {data.progress
              .filter((row) => (user.role === "student" ? row.studentId === user.id : user.role === "teacher" ? data.halaqaTeachers.some((link) => link.halaqaId === row.halaqaId && link.teacherId === user.id) : true))
              .slice()
              .sort((a, b) => String(b.date).localeCompare(String(a.date)))
              .slice(0, 4)
              .map((row) => (
                <div key={row.id} className="flex items-center justify-between gap-3 border-b border-[#eef1eb] pb-2 last:border-0 last:pb-0">
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-[#11352a]">{row.surah} {row.fromAyah}–{row.toAyah}</span>
                    <span className="block text-[10px] text-[#849087]">{row.halaqaName} · {row.date}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-[#f4f0e3] px-2 py-0.5 text-[10px] font-semibold text-[#8a6a2c]">{row.rating}</span>
                </div>
              ))}
            {!data.progress.length && <p className="text-xs text-[#849087]">{t("ov.noRecord")}</p>}
          </div>
        </Panel>
      </div>

      {isAdmin && (
        <p className="text-center text-[11px] text-[#7c887f]">
          {t("kpi.enrollments", { n: numbers.people.enrolled })} · {t("ov.kpi.evaluations")}: {formatNumber(numbers.work.evaluations)}
          {numbers.work.averageScore !== null ? ` · ${numbers.work.averageScore}%` : ""}
        </p>
      )}
    </div>
  );
}
