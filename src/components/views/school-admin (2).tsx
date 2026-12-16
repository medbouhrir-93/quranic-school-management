"use client";

import { TeacherAttendancePanel } from "@/components/teacher-attendance-panel";
import { TeacherHoursBoard } from "@/components/teacher-hours-board";
import { ReplacementsPanel } from "@/components/school-admin/replacements-panel";
import { AuditPanel } from "@/components/school-admin/audit-panel";
import { useCallback, useState } from "react";
import { HalaqaWhiteboard } from "@/components/ahl-alquran/halaqa-whiteboard";
import { useI18n } from "@/i18n/provider";
import { CalendarDays, Check, Clock3, Mail, Plus, Save, UserCheck, Users, Video, Wallet } from "lucide-react";
import { useSchool } from "@/components/school-context";
import { PersonFinance } from "@/components/finance/person-finance";
import { authFetch } from "@/lib/client-session";
import { Avatar, Badge, Button, DeleteButton, EmptyState, Modal, ResourceFormModal, SectionHeading, StatusBadge, Tabs } from "@/components/ui";
import { SectionNav } from "@/components/ui/section-nav";
import { mergeMetrics } from "@/lib/section-nav";
import { changedFrom, markAll, resetEntries, summarize, summaryLabel } from "@/lib/attendance-bulk";
import { cn, formatDate, money } from "@/lib/utils";
import { localDate } from "@/lib/planner";
import type { Attendance, ClassGroup, Staff } from "@/lib/types";
import { AcademicYearPanel } from "@/components/school-admin/academic-year-panel";
import { AttendanceStatsPanel } from "@/components/attendance/attendance-stats-panel";
import { MonthlyReportPanel } from "@/components/reports/monthly-report-panel";
import { deliveryModeLabel, isDeliveryMode, joinLinkLabel } from "@/lib/class-link";
import { StudentsView } from "@/components/views/students";
import { TeachingView } from "@/components/views/teaching";
import { useGrantedPermissions } from "@/lib/use-granted-permissions";
import { RoleManager } from "@/components/school-admin/role-manager";
import { AssignmentPanel } from "@/components/school-admin/assignment-panel";
import { AccountAccessPanel } from "@/components/identity/account-access-panel";
import { PERMISSIONS, rolesForSchool } from "@/lib/permissions";

export function SchoolAdminView({ section, onSection }: { section?: string; onSection?: (id: string) => void } = {}) {
  const { t, locale } = useI18n();
  const { user, data } = useSchool();
  // V5-6.72 — L'écran accepte une section demandée de l'extérieur (`#students`,
  // `#teaching`) : c'est ce qui permet aux anciennes diapositives de rester des
  // adresses valables sans redevenir des entrées de navigation.
  const [tabInterne, setTabInterne] = useState("staff");
  const tab = section ?? tabInterne;
  const setTab = useCallback((next: string) => { setTabInterne(next); onSection?.(next); }, [onSection]);
  const [staffMember, setStaffMember] = useState<Staff | null>(null);
  const [classGroup, setClassGroup] = useState<ClassGroup | null>(null);
  const [boardClassId, setBoardClassId] = useState<number | null>(null);
  // V5-6.42 — un enseignant ouvre le lien de SA classe, sans le reste de la fiche.
  const [classLinkGroup, setClassLinkGroup] = useState<ClassGroup | null>(null);
  const [payrollTeacher, setPayrollTeacher] = useState<Staff | null>(null);
  const isAdmin = user.role === "admin";
  // V5-6.68 — Les deux sections reprises de la carte (« Élèves », « Outils
  // pédagogiques ») gardent leur clé : dans une école qui les retire à un rôle,
  // la section disparaît ici aussi. Repli sur les défauts du rôle tant que la
  // réponse n'est pas là — donc aucune différence visible à l'installation.
  const { allows } = useGrantedPermissions(user.role, "otrojah");
  /** La fiche enseignant derrière le compte connecté (un admin n'en a pas besoin). */
  const myStaffId = data.staff.find((member) => member.userId === user.id)?.id ?? null;
  /** Qui peut écrire le lien d'une classe : la direction, ou l'enseignant qui la tient. */
  const canEditClassLink = (group: ClassGroup) => isAdmin || (myStaffId !== null && group.teacherId === myStaffId);
  const staffFields = [
    { name: "name", label: t("Full name"), required: true },{ name: "email", label: t("Work email"), type: "email" as const, required: true },
    { name: "role", label: t("System role"), type: "select" as const, options: [{value:"teacher",label: t("Teacher")},{value:"staff",label: t("Staff")}], required: true },
    { name: "jobTitle", label: t("Job title & specialism"), required: true },{ name: "phone", label: t("Phone"), type: "text" as const },
    { name: "status", label: t("Employment status"), type: "select" as const, options: [{value:"active",label: t("Active")},{value:"on-leave",label: t("On leave")},{value:"archived",label: t("Archived")}], required: true },
    { name: "hiredAt", label: t("Hire date"), type: "date" as const, required: true },{ name: "salary", label: t("Monthly salary (cents)"), type: "number" as const, min: 0, help: "Stored as cents for precise financial reporting." },
  ];
  const classFields = [
    { name: "name", label: t("Class name"), required: true },{ name: "level", label: t("Level & age band"), required: true, placeholder: t("Intermediate \u00b7 Ages 10\u201312") },
    { name: "teacherId", label: t("Lead teacher"), type: "select" as const, options: data.staff.filter((item) => item.role === "teacher").map((item) => ({ value: item.id, label: item.name })) },
    { name: "room", label: t("Room / location"), required: true },
    // V5-6.42 — juste à côté de la salle : comment on entre quand la séance est à distance.
    { name: "deliveryMode", label: locale === "ar" ? "طريقة الدراسة" : locale === "fr" ? "Mode de la séance" : "Class format", type: "select" as const, options: [{ value: "onsite", label: deliveryModeLabel("onsite", locale) }, { value: "online", label: deliveryModeLabel("online", locale) }, { value: "hybrid", label: deliveryModeLabel("hybrid", locale) }] },
    { name: "meetingUrl", label: t("Meeting link"), type: "text" as const, wide: true, placeholder: "https://meet.google.com/...", help: locale === "ar" ? "اتركه فارغًا للحصص الحضورية. يظهر للطلاب وأولياء الأمور." : locale === "fr" ? "Laissez vide pour une séance sur place. Les élèves et leurs parents voient ce lien." : "Leave empty for an on-site class. Learners and parents can see this link." },
    { name: "schedule", label: t("Weekly timetable"), required: true, wide: true, placeholder: t("Mon, Wed, Fri \u00b7 16:00\u201317:15") },
    { name: "capacity", label: t("Student capacity"), type: "number" as const, min: 1, max: 40, required: true },{ name: "color", label: t("Circle colour"), type: "color" as const },
    { name: "status", label: t("Status"), type: "select" as const, options: [{value:"active",label: t("Active")},{value:"archived",label: t("Archived")}], required: true },
  ];
  const classLinkFields = [
    { name: "deliveryMode", label: locale === "ar" ? "طريقة الدراسة" : locale === "fr" ? "Mode de la séance" : "Class format", type: "select" as const, options: [{ value: "onsite", label: deliveryModeLabel("onsite", locale) }, { value: "online", label: deliveryModeLabel("online", locale) }, { value: "hybrid", label: deliveryModeLabel("hybrid", locale) }] },
    { name: "meetingUrl", label: t("Meeting link"), wide: true, placeholder: "https://meet.google.com/...", help: locale === "ar" ? "اتركه فارغًا لحذف الرابط." : locale === "fr" ? "Videz le champ pour supprimer le lien." : "Clear the field to remove the link." },
  ];
  // V5-6.48 — Onze entrées sur une seule ligne horizontale : la dernière était
  // presque inatteignable. Une liste verticale de titres, et le détail à côté.
  // V5-6.50 — Chaque section dit ce qu'elle contient (une ligne) et son périmètre
  // réel (deux lignes de chiffres). Les chiffres sont calculés ici, à partir des
  // données que l'écran possède déjà : aucun n'est inventé, et il n'y a pas de
  // « dernière mise à jour » — une date qui vieillit sans prévenir n'aide personne.
  // V5-6.52 — Trois sections ne connaissent leurs chiffres qu'une fois ouvertes :
  // leur panneau publie ses compteurs ici, la liste les affiche aussitôt.
  const [resumes, setResumes] = useState<{ remplacements?: { active: number; total: number }; annee?: { years: number; pending: number }; audit?: { entries: number; filters: number } }>({});
  const resumeRemplacements = useCallback((r: { active: number; total: number }) => setResumes((p) => ({ ...p, remplacements: r })), []);
  const resumeAnnee = useCallback((r: { years: number; pending: number }) => setResumes((p) => ({ ...p, annee: r })), []);
  const resumeAudit = useCallback((r: { entries: number; filters: number }) => setResumes((p) => ({ ...p, audit: r })), []);
  const aujourdhui = localDate();
  const pointeDuJour = data.attendance.filter((ligne) => ligne.date === aujourdhui);
  const presentsDuJour = pointeDuJour.filter((ligne) => ligne.status === "present" || ligne.status === "late").length;
  const absentsDuJour = pointeDuJour.filter((ligne) => ligne.status === "absent").length;
  const enseignants = data.staff.filter((membre) => membre.role === "teacher").length;
  const placesTotal = data.classes.reduce((somme, groupe) => somme + groupe.capacity, 0);
  const placesPrises = data.classes.reduce((somme, groupe) => somme + data.students.filter((eleve) => eleve.classId === groupe.id).length, 0);
  const elevesActifs = data.students.filter((eleve) => eleve.status === "active").length;
  const elevesSuivis = data.students.filter((eleve) => eleve.teacherId !== null).length;
  // V5-6.63 — Onze sections, dont trois qui montraient la même chose sous deux
  // titres : le registre du jour et les statistiques du mois, le pointage et la
  // feuille d'heures, les classes et leur emploi du temps. Huit sections, et
  // trois d'entre elles portent deux onglets — l'information n'a pas bougé, les
  // doublons si.
  const [classTab, setClassTab] = useState("classes");
  const [attendanceTab, setAttendanceTab] = useState("register");
  const [teacherTab, setTeacherTab] = useState("checkin");
  const adminSections = [
    {
      id: "staff", label: t("Teachers & employees"), count: data.staff.length,
      hint: t("Fiches, specialisms, pay"),
      metrics: [t("{count} staff & employees", { count: data.staff.length }), t("{count} learners followed", { count: elevesSuivis })],
    },
    // V5-6.68 — Deux diapositives de la carte se retrouvent ici, à leur place
    // logique : l'annuaire des élèves juste après le personnel, les outils
    // pédagogiques juste après. Elles RESTENT dans la carte (demande explicite) :
    // le même contenu, deux portes, une seule source — les deux rendent les
    // mêmes composants, il n'y a pas de copie.
    ...(allows("students.view") ? [{
      id: "students", label: t("nav.students"), count: data.students.length,
      hint: t("Profiles, classes, attendance"),
      metrics: [t("{count} learners", { count: data.students.length }), t("{count} active learners", { count: elevesActifs })],
    }] : []),
    ...(allows("teaching.manage") ? [{
      id: "teaching", label: t("nav.teaching"),
      hint: t("Homework, assessments, progress reports"),
      metrics: [t("{count} homework tasks", { count: data.assignments.length }), t("{count} assessments scheduled", { count: data.evaluations.filter((item) => item.status === "scheduled").length })],
    }] : []),
    {
      id: "classes", label: t("Class groups"), count: data.classes.length,
      hint: t("Learners, class teacher, room, timetable"),
      metrics: [t("{count} class groups", { count: data.classes.length }), t("{used}/{total} seats filled", { used: placesPrises, total: placesTotal })],
    },
    {
      id: "attendance", label: t("Attendance"), count: presentsDuJour + absentsDuJour,
      hint: t("Daily register, absences, monthly statistics"),
      metrics: [t("{count} present today", { count: presentsDuJour }), t("{count} absent today", { count: absentsDuJour })],
    },
    {
      id: "teachers", label: locale === "ar" ? "المعلمون: الحضور والساعات" : locale === "fr" ? "Enseignants : pointage & heures" : "Teachers: check-in & hours",
      hint: t("Check-in, check-out, worked hours, monthly statement"),
      metrics: [t("{count} teachers", { count: enseignants }), t("{count} learners followed", { count: elevesSuivis })],
    },
    {
      id: "replacements", label: locale === "ar" ? "الإنابة المؤقتة" : locale === "fr" ? "Remplacements" : "Replacements",
      hint: t("Who covers whom, and when"),
      metrics: mergeMetrics(
        [
          resumes.remplacements ? t("{count} active replacements", { count: resumes.remplacements.active }) : null,
          resumes.remplacements ? t("{count} on record", { count: resumes.remplacements.total }) : null,
        ],
        [t("{count} teachers", { count: enseignants }), t("{count} groups to cover", { count: data.classes.length })],
      ),
    },
    {
      id: "academic-year", label: locale === "ar" ? "السنة الدراسية وإعادة التسجيل" : locale === "fr" ? "Année scolaire & réinscriptions" : "Academic year & re-enrolment",
      hint: t("Years, progression, re-enrolment"),
      metrics: mergeMetrics(
        [
          resumes.annee ? t("{count} academic years", { count: resumes.annee.years }) : null,
          resumes.annee ? t("{count} pending enrolments", { count: resumes.annee.pending }) : null,
        ],
        [t("{count} active learners", { count: elevesActifs }), t("{count} class groups", { count: data.classes.length })],
      ),
    },
    {
      id: "monthly-report", label: locale === "ar" ? "التقرير الشهري" : locale === "fr" ? "Rapport mensuel" : "Monthly report",
      hint: t("Summary of the month just closed"),
      metrics: [t("{count} class groups", { count: data.classes.length }), t("{count} teachers", { count: enseignants })],
    },
    {
      id: "audit", label: locale === "ar" ? "سجل التدقيق" : locale === "fr" ? "Journal d'audit" : "Audit log",
      hint: t("Who changed what, and when"),
      metrics: mergeMetrics(
        [
          resumes.audit ? t("{count} audit entries", { count: resumes.audit.entries }) : null,
          resumes.audit ? t("{count} active filters", { count: resumes.audit.filters }) : null,
        ],
        [t("{count} accounts", { count: data.staff.length + data.students.length }), t("{count} learners", { count: elevesActifs })],
      ),
    },
    // V5-6.66 — La matrice des rôles ferme la liste : c'est elle qui décide de
    // l'accès à toutes les autres. Elle n'apparaît qu'à la direction — un
    // enseignant n'a rien à y faire, et la route refuserait son écriture.
    ...(isAdmin ? [{
      id: "roles", label: locale === "ar" ? "الأدوار والصلاحيات" : locale === "fr" ? "Rôles et permissions" : "Roles & permissions",
      hint: t("Who may do what, in this school"),
      metrics: [t("{count} roles", { count: rolesForSchool("otrojah").length }), t("{count} rights", { count: PERMISSIONS.length })],
    }] : []),
  ];
  return <div className="space-y-5">
    <div className="grid gap-5 lg:grid-cols-[320px_minmax(0,1fr)] lg:items-start">
      <SectionNav items={adminSections} value={tab} onChange={setTab} label={t("School administration")} />
      <div className="min-w-0 space-y-5">
    {/* V5-6.63 — Pointage et feuille d'heures : deux onglets d'une même section. */}
    {tab === "teachers" && <div className="space-y-4">
      <Tabs value={teacherTab} onChange={setTeacherTab} items={[{ id: "checkin", label: locale === "ar" ? "تسجيل الحضور" : locale === "fr" ? "Pointage" : "Check-in" }, { id: "hours", label: locale === "ar" ? "الساعات والكشف" : locale === "fr" ? "Heures & relevé" : "Hours & statement" }]} />
      {teacherTab === "checkin" ? <TeacherAttendancePanel school="otrojah" admin={isAdmin} lang={locale} /> : <TeacherHoursBoard school="otrojah" lang={locale} admin={isAdmin} />}
    </div>}
    {tab === "replacements" && <ReplacementsPanel school="otrojah" lang={locale} admin={isAdmin} onSummary={resumeRemplacements} />}
    {tab === "academic-year" && <AcademicYearPanel onSummary={resumeAnnee} />}
    {/* V5-6.26 — les présences d'un mois, à l'écran : mêmes chiffres que le CSV. */}

    {/* V5-6.29 — le mois entier, sur une page : présence + évaluations + révisions. */}
    {tab === "monthly-report" && <MonthlyReportPanel classes={data.classes} locale={locale} />}
    {/* V5-6.74 — Le journal se lit avec le droit `audit.view`, comme l'API. */}
      {tab === "audit" && <AuditPanel school="otrojah" lang={locale} admin={allows("audit.view")} onSummary={resumeAudit} />}
    {/* V5-6.68 — L'annuaire des élèves et les outils pédagogiques, rendus ici
        comme ils le sont sur leur propre diapositive : un seul composant, deux
        portes. Rien n'est dupliqué, donc rien ne peut diverger. */}
    {tab === "students" && allows("students.view") && <StudentsView />}
    {tab === "teaching" && allows("teaching.manage") && <TeachingView />}
    {tab === "roles" && <section className="card p-5 sm:p-6"><SectionHeading eyebrow={t("Roles and permissions of the school")} title={t("Roles and permissions")} description={t("Everyone keeps their current rights until a role is changed here.")} /><div className="mt-4"><RoleManager school="otrojah" readOnly={!isAdmin} /></div>
        {/* V5-6.74 — « Qui peut entrer » se posait au même endroit que « qui a le
            droit de quoi » : le panneau vit ici, pas dans un nouvel écran. */}
        {allows("school.staff") && <AccountAccessPanel school="otrojah" />}
        {/* V5-7.05 — « Qui travaille où. » Troisième question du même endroit :
            les rôles disent ce qu'un rôle permet, les affectations disent qui le
            porte, et dans quel programme. Aucune entrée de navigation en plus. */}
        {isAdmin && <div className="mt-6 border-t border-[var(--line)] pt-5">
          <SectionHeading eyebrow={t("Assignments")} title={t("Who works where")} description={t("A role is granted per program. One person may hold both programs.")} />
          <div className="mt-4"><AssignmentPanel school="otrojah" /></div>
        </div>}</section>}
    {tab === "staff" && <section className="card p-5 sm:p-6"><SectionHeading eyebrow={t("People & expertise")} title={t("Teacher and employee management")} description={t("Contact details, specialisms, employment status and compensation in one staff directory.")} action={isAdmin && <Button size="sm" onClick={() => setStaffMember({name:"",email:"",role:"teacher",jobTitle:"Quran Teacher",phone:"",status:"active",hiredAt:localDate(),salary:350000} as Staff)}><Plus size={14}/>{t("Add employee")}</Button>}/><div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{data.staff.map((member) => <article key={member.id} className="rounded-2xl border border-[var(--line)] p-5"><div className="flex items-start justify-between"><Avatar name={member.name} size="lg"/><StatusBadge status={member.status}/></div><h3 className="mt-4 font-display text-xl">{member.name}</h3><p className="mt-1 text-[10px] leading-5 text-[var(--ink-muted)]">{member.jobTitle}</p><div className="mt-4 space-y-2 text-[10px] text-[var(--ink-faint)]"><p className="flex items-center gap-2"><Mail size={12}/>{member.email}</p><p className="flex items-center gap-2"><Users size={12}/>{data.students.filter((item) => item.teacherId === member.id).length} assigned learners</p><p className="flex items-center gap-2"><CalendarDays size={12}/>Joined {formatDate(member.hiredAt,{month:"short",year:"numeric"})}</p>{isAdmin && <p className="flex items-center gap-2"><Wallet size={12}/>{money(member.salary)} monthly</p>}</div>{isAdmin && <div className="mt-4 flex justify-end border-t border-[var(--surface-3)] pt-3">{member.role === "teacher" && <Button size="sm" variant="secondary" onClick={() => setPayrollTeacher(member)}>{t("Payroll")}</Button>}<Button size="sm" variant="ghost" onClick={() => setStaffMember(member)}>{t("Edit employee")}</Button><DeleteButton resource="staff" id={member.id} name={member.name}/></div>}</article>)}</div></section>}
    {/* V5-6.63 — Les classes et leur emploi du temps : une section, deux onglets. */}
    {tab === "classes" && <Tabs value={classTab} onChange={setClassTab} items={[{ id: "classes", label: locale === "ar" ? "الأقسام" : locale === "fr" ? "Classes" : "Classes", count: data.classes.length }, { id: "timetable", label: locale === "ar" ? "الجدول الأسبوعي" : locale === "fr" ? "Emploi du temps" : "Weekly timetable" }]} />}
    {tab === "classes" && classTab === "classes" && <section className="card p-5 sm:p-6"><SectionHeading eyebrow={t("Level-based circles")} title={t("Class group management")} description={t("Group learners by readiness and age rather than speed, with clear teacher ownership and capacity.")} action={isAdmin && <Button size="sm" onClick={() => setClassGroup({name:"",level:"Foundation · Ages 6–9",teacherId:data.staff[0]?.id,room:"",schedule:"",capacity:12,/* couleur de cercle : une DONNÉE enregistrée en base, pas une teinte
       d'interface — elle reste un littéral, un `var()` ne survivrait pas au
       voyage vers le serveur ni vers l'aperçu d'une autre page. */
     color:"#317963",status:"active"} as ClassGroup)}><Plus size={14}/>{t("Create class")}</Button>}/><div className="grid gap-4 lg:grid-cols-2">{data.classes.map((group) => { const members = data.students.filter((item) =>item.classId === group.id); return<article key={group.id} className="overflow-hidden rounded-2xl border border-[var(--line)]"><div className="h-1.5" style={{background:group.color}}/><div className="p-5"><div className="flex items-start justify-between"><div><Badge tone="green">{t(group.level)}</Badge><h3 className="mt-3 font-display text-2xl">{group.name}</h3></div><span className="rounded-xl bg-[var(--line)] px-3 py-2 text-center"><span className="block font-display text-xl">{members.length}/{group.capacity}</span><span className="text-[8px] uppercase text-[var(--ink-faint)]">{t("learners")}</span></span></div><div className="mt-4 grid gap-3 text-[10px] text-[var(--ink-muted)] sm:grid-cols-2"><p><strong className="mb-1 block text-[var(--ink-muted)]">{t("Lead teacher")}</strong>{data.staff.find((item) => item.id === group.teacherId)?.name ?? "Unassigned"}</p><p><strong className="mb-1 block text-[var(--ink-muted)]">{t("Room")}</strong>{t(group.room)}{isDeliveryMode(group.deliveryMode) && group.deliveryMode !== "onsite" ? ` · ${deliveryModeLabel(group.deliveryMode, locale)}` : ""}</p>
<p className="sm:col-span-2"><strong className="mb-1 block text-[var(--ink-muted)]">{t("Meeting link")}</strong>{group.meetingUrl ? <a href={group.meetingUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-[var(--success)] underline decoration-[var(--line-strong)] underline-offset-2"><Video size={12}/>{joinLinkLabel(group.meetingUrl, locale)}</a> : <span className="text-[var(--ink-faint)]">{locale === "ar" ? "لا يوجد رابط (حصة حضورية)" : locale === "fr" ? "Aucun lien (séance sur place)" : "No link (on-site class)"}</span>}</p><p className="sm:col-span-2"><strong className="mb-1 block text-[var(--ink-muted)]">{t("Schedule")}</strong>{t(group.schedule)}</p></div><div className="mt-4 flex -space-x-2">{members.slice(0,7).map((student) => <Avatar key={student.id} name={student.name} size="sm" className="ring-2 ring-white"/>)}{members.length>7 && <span className="grid h-8 w-8 place-items-center rounded-full bg-[var(--surface-3)] text-[9px] ring-2 ring-white">+{members.length-7}</span>}</div><div className="mt-4 flex flex-wrap justify-end gap-2"><Button size="sm" variant="secondary" onClick={() => setBoardClassId(group.id)}>{t("Whiteboard")}</Button>{/* V5-6.42 — le lien de la réunion : la direction, ou l'enseignant de la classe. */}{canEditClassLink(group) && <Button size="sm" variant="ghost" onClick={() => setClassLinkGroup(group)}><Video size={13}/>{locale === "ar" ? "رابط الاجتماع" : locale === "fr" ? "Lien de la réunion" : "Meeting link"}</Button>}{isAdmin && <><Button size="sm" variant="ghost" onClick={() => setClassGroup(group)}>{t("Edit class")}</Button><DeleteButton resource="classes" id={group.id} name={group.name}/></>}</div></div></article>;})}</div></section>}
    {/* V5-6.63 — Registre du jour et statistiques du mois : une section, deux onglets. */}
    {tab === "attendance" && <div className="space-y-4">
      <Tabs value={attendanceTab} onChange={setAttendanceTab} items={[{ id: "register", label: locale === "ar" ? "سجل اليوم" : locale === "fr" ? "Registre du jour" : "Daily register" }, { id: "stats", label: locale === "ar" ? "إحصاءات الشهر" : locale === "fr" ? "Statistiques du mois" : "Monthly statistics" }]} />
      {attendanceTab === "register" ? <AttendanceRegister /> : <AttendanceStatsPanel classes={data.classes} />}
    </div>}
    {tab === "classes" && classTab === "timetable" && <section className="card p-5 sm:p-6"><SectionHeading eyebrow={t("Weekly rhythm")} title={t("Class timetable")} description={t("Live schedules come directly from class records; edit a class to update every view.")}/>{data.classes.length ? <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{data.classes.map((group,index) => <article key={group.id} className="relative overflow-hidden rounded-2xl bg-forest-950 p-5 text-white"><span className="absolute -end-5 -top-5 font-display text-[90px] leading-none text-white/[.035]">0{index+1}</span><Clock3 size={19} style={{color:group.color}}/><h3 className="mt-5 font-display text-xl">{group.name}</h3><p className="mt-2 text-[11px] leading-5 text-white/60">{t(group.schedule)}</p><div className="mt-5 border-t border-white/10 pt-4 text-[10px] text-white/40"><p>{t(group.room)}</p><p className="mt-1">{data.staff.find((item) => item.id === group.teacherId)?.name}</p>{group.meetingUrl && <a href={group.meetingUrl} target="_blank" rel="noopener noreferrer" className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-[10px] font-semibold text-white hover:bg-white/20"><Video size={12}/>{joinLinkLabel(group.meetingUrl, locale)}</a>}</div></article>)}</div> : <EmptyState icon={CalendarDays} title={t("No timetable yet")} description={t("Create a class with a weekly schedule to populate this view.")}/>}{/* V5-6.63 — Les événements à venir vivaient ici **et** dans le calendrier : une seule porte, le calendrier. */}
<div className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-2)] p-4"><p className="text-[11px] text-[var(--ink-muted)]">{t("Assessments, holidays and family evenings live in the school calendar.")}</p><a href="#calendar" className="shrink-0 text-[11px] font-semibold text-forest-700">{t("Open the calendar")}</a></div>
</section>}
    {/* V5-6.42 — un enseignant n'ouvre que le lien : ni le nom, ni le niveau, ni la suppression. */}
    <ResourceFormModal
      resource="classes"
      open={classLinkGroup !== null}
      onClose={() => setClassLinkGroup(null)}
      title={locale === "ar" ? "رابط الاجتماع" : locale === "fr" ? "Lien de la réunion" : "Meeting link"}
      description={classLinkGroup?.name}
      fields={classLinkFields}
      initial={classLinkGroup ? { id: classLinkGroup.id, deliveryMode: classLinkGroup.deliveryMode ?? "onsite", meetingUrl: classLinkGroup.meetingUrl ?? "" } : null}
    />
      </div>
    </div>
    <Modal open={boardClassId !== null} onClose={() => setBoardClassId(null)} title={t("Class whiteboard")}>
      {boardClassId !== null && <HalaqaWhiteboard lang="fr" school="otrojah" halaqaId={boardClassId} />}
    </Modal>
    <Modal open={!!payrollTeacher} onClose={() => setPayrollTeacher(null)} title={payrollTeacher?.name ?? ""}>{payrollTeacher && <PersonFinance school="otrojah" kind="payroll" personId={payrollTeacher.id} />}</Modal>
    <ResourceFormModal open={!!staffMember} onClose={() => setStaffMember(null)} resource="staff" title={staffMember?.id ? "Edit employee" : "Add teacher or employee"} initial={staffMember as unknown as Record<string,unknown>} fields={staffFields}/>
    <ResourceFormModal open={!!classGroup} onClose={() => setClassGroup(null)} resource="classes" title={classGroup?.id ? "Edit class group" : "Create class group"} initial={classGroup as unknown as Record<string,unknown>} fields={classFields}/>
  </div>;
}

// V5.4 — le registre ne servait qu'à SAISIR. Le lien « Export month (CSV) » ci-dessous
// donne le mois et la classe affichés ; le droit est vérifié par la route, jamais ici.
function AttendanceRegister() {
  const { t } = useI18n();
  const { data, setData, toast } = useSchool();
  const [classId, setClassId] = useState(data.classes[0]?.id ?? 0);
  const [date, setDate] = useState(localDate());
  // Current attendance is derived from server data; edits belong to one class/date.
  type Register = Record<number, { status: string; notes: string }>;
  const registerKey = `${classId}:${date}`;
  const [registerEdits, setRegisterEdits] = useState<{ key: string; values: Register }>({ key: "", values: {} });
  const [saving, setSaving] = useState(false);
  const learners = data.students.filter((item) => item.classId === classId && item.status === "active");
  const defaults: Register = {};
  for (const student of learners) {
    const existing = data.attendance.find((item) => item.studentId === student.id && item.date === date);
    defaults[student.id] = { status: existing?.status ?? "present", notes: existing?.notes ?? "" };
  }
  const records: Register = registerEdits.key === registerKey
    ? { ...defaults, ...registerEdits.values }
    : defaults;
  const setRecords = (next: Register | ((current: Register) => Register)) => {
    setRegisterEdits((previous) => {
      const current = previous.key === registerKey ? { ...defaults, ...previous.values } : defaults;
      return { key: registerKey, values: typeof next === "function" ? next(current) : next };
    });
  };
  async function save() { setSaving(true); try { const response = await authFetch("/api/attendance",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({classId,date,records:learners.map((student) => ({studentId:student.id,...records[student.id]}))})}); const result = await response.json(); if(!response.ok) throw new Error(result.error||"Save failed"); const saved = result.rows as Attendance[]; setData((current) => ({...current,attendance:[...current.attendance.filter((item) => !saved.some((row) => row.studentId===item.studentId&&row.date===item.date)),...saved]})); toast(t("Attendance saved"),`${learners.length} learners registered for ${formatDate(date)}.`); } catch(error) { toast(t("Could not save attendance"),error instanceof Error?error.message:"Try again","error"); } finally { setSaving(false); } }
  const present = learners.filter((student) =>["present","late"].includes(records[student.id]?.status)).length;
  // V5-6.79 — actions en masse : la liste des identifiants est stable pour ce
  // rendu, le resume separe toujours « non saisi » des autres statuts.
  const learnerIds = learners.map((student) => student.id);
  const summary = summarize(learnerIds, records);
  const unsaved = changedFrom(learnerIds, records, defaults);
  return<section className="card p-5 sm:p-6"><SectionHeading eyebrow={t("Daily register")} title={t("Attendance tracking")} description={t("Saving upserts one record per learner and date, so corrections never create duplicates.")} action={<div className="flex flex-wrap items-center gap-2"><a className="btn btn-ghost text-[11px] uppercase tracking-[0.12em]" href={`/api/attendance/export?period=${date.slice(0, 7)}&classId=${classId}`}>{t("Export month (CSV)")}</a><Button size="sm" loading={saving} onClick={save} disabled={!learners.length}><Save size={13}/>{t("Save register")}</Button></div>}/><div className="mb-5 grid gap-3 sm:grid-cols-3"><select className="input" value={classId} onChange={(event) => setClassId(Number(event.target.value))}>{data.classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select><input className="input" type="date" value={date} onChange={(event) => setDate(event.target.value)}/><div className="flex items-center justify-between rounded-xl bg-[var(--tone-green-soft)] px-4"><span className="text-[10px] text-[var(--ink-muted)]">{t("Present / late")}</span><span className="font-display text-xl">{present}/{learners.length}</span></div></div><div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--line)] p-2"><span className="text-[10px] font-semibold uppercase tracking-wider text-[var(--ink-faint)]">{t("Mark everyone")}</span><Button size="sm" variant="secondary" onClick={()=>setRecords(markAll(learnerIds,records,"present"))}><Check size={12}/>{t("All present")}</Button><Button size="sm" variant="ghost" onClick={()=>setRecords(markAll(learnerIds,records,"absent"))}>{t("All absent")}</Button><Button size="sm" variant="ghost" onClick={()=>setRecords(resetEntries(learnerIds,defaults))} disabled={!unsaved.length}>{t("Undo my changes")}</Button><span className="ms-auto text-[10px] text-[var(--ink-muted)]">{unsaved.length?t("{count} unsaved changes",{count:unsaved.length}):summaryLabel(summary)}</span></div>{learners.length ? <div className="space-y-2">{learners.map((student) => <div key={student.id} className="flex flex-col gap-3 rounded-xl border border-[var(--line)] p-3 lg:flex-row lg:items-center"><div className="flex min-w-0 flex-1 items-center gap-3"><Avatar name={student.name} size="sm"/><div><p className="text-xs font-semibold">{student.name}</p><p className="mt-1 text-[9px] text-[var(--ink-faint)]">{student.admissionNo}</p></div></div><div className="flex flex-wrap gap-1.5">{["present","late","absent","excused"].map((status) => <button key={status} onClick={() => setRecords({...records,[student.id]:{...records[student.id],status}})} className={cn("rounded-lg border px-3 py-2 text-[10px] font-semibold capitalize",records[student.id]?.status===status ? status==="absent"?"border-red-200 bg-red-50 text-red-700":"border-[var(--line-strong)] bg-[var(--tone-green-soft)] text-forest-700" : "border-[var(--line)] text-[var(--ink-faint)]")}>{records[student.id]?.status===status&&<Check size={11} className="me-1 inline"/>}{status}</button>)}</div><input className="input lg:max-w-[240px]" placeholder={t("Optional note…")} value={records[student.id]?.notes??""} onChange={(event) => setRecords({...records,[student.id]:{...records[student.id],notes:event.target.value}})}/></div>)}</div> : <EmptyState icon={UserCheck} title={t("No active learners in this class")} description={t("Assign students to this class from the student directory before taking attendance.")}/>}</section>;
}
