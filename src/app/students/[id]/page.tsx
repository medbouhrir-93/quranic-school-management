import { BackButton } from "@/components/ui/back-button";
import { getCurrentUser } from "@/lib/auth";
import { canAccessStudent } from "@/lib/student-access";
import { tr } from "@/i18n";
import { requestLocale } from "@/i18n/server";
import { todayInSchoolTimezone } from "@/lib/school-access";
import { dossierAccess, formatCents } from "@/lib/student-dossier";
import { loadStudentDossier } from "@/lib/student-dossier-data";

export const dynamic = "force-dynamic";

/**
 * V5-6.40 — Le dossier d'un élève, en une page.
 *
 * Une seule question, une seule réponse : « où en est cet élève ? » — identité,
 * présences et justifications, frais et preuves, progression, historique
 * administratif. Les cinq écrans qu'il fallait ouvrir auparavant restent, mais on
 * n'a plus besoin d'eux pour répondre au téléphone.
 *
 * Choix de mise en œuvre : **page serveur**. Les droits sont vérifiés avant qu'un
 * octet ne parte, il n'y a aucun appel d'API depuis le navigateur ni état de
 * chargement ; un visiteur hors périmètre reçoit une page qui le dit, pas une
 * page vide. Les chiffres viennent de `lib/student-dossier`, testé sans base, et
 * les données de `lib/student-dossier-data`, testé sur la vraie base.
 */
export default async function StudentDossierPage({ params }: { params: Promise<{ id: string }> }) {
  const locale = await requestLocale();
  const t = (key: string) => tr(locale, key);
  const { id } = await params;
  const studentId = Number(id);
  const user = await getCurrentUser();

  if (!Number.isSafeInteger(studentId) || studentId <= 0) {
    return <Shell title={t("Record not found")}><p className="text-sm text-[#7b887e]">Identifiant d’élève invalide.</p></Shell>;
  }

  const dossier = await loadStudentDossier(studentId, { since: shiftDays(todayInSchoolTimezone(), -90) });
  if (!dossier) {
    return <Shell title={t("Record not found")}><p className="text-sm text-[#7b887e]">Aucun élève ne porte ce numéro.</p></Shell>;
  }

  const inTeachingScope = user ? await canAccessStudent(user, studentId) : false;
  const access = dossierAccess({
    role: user?.role ?? null,
    isSelf: Boolean(user && dossier.student.userId === user.id),
    isParent: Boolean(user && dossier.student.parentId === user.id),
    inTeachingScope,
  });
  if (!access.canView) {
    return (
      <Shell title={t("Record not accessible")}>
        <p className="text-sm text-[#7b887e]">{access.reason}</p>
        <p className="mt-2 text-xs text-[#9aa59c]">Connectez-vous avec le compte de la direction, du parent ou de l’enseignant en charge.</p>
      </Shell>
    );
  }

  const { student, attendance, tuition, justifications, progress, documentCount } = dossier;

  return (
    <Shell
      title={student.name}
      subtitle={`${student.admissionNo} · ${student.level} · ${student.status === "active" ? t("enrolled") : student.status} — ${t("seen by:")} ${access.reason}`}
    >
      {/* V5-6.72 — Même retour que partout ailleurs, flèche miroir en arabe. */}
      <BackButton href="/dashboard" label={t("Back")} />

      <Section title={t("Identity")}>
        <Grid>
          <Field label={t("Name")} value={student.name} />
          <Field label={t("Admission no.")} value={student.admissionNo} />
          <Field label={t("Age")} value={`${student.age} ans`} />
          <Field label={t("Gender")} value={student.gender === "female" ? "Féminin" : "Masculin"} />
          <Field label={t("Date of birth")} value={student.birthDate ?? "non renseignée"} />
          <Field label={t("Guardian")} value={student.guardianName ?? "non renseigné"} />
          <Field label={t("Guardian phone")} value={student.guardianPhone ?? "non renseigné"} />
          <Field label={t("Class")} value={dossier.classRow[0] ? `${dossier.classRow[0].name} · ${dossier.classRow[0].level}` : "non affectée"} />
          <Field label={t("Teacher")} value={dossier.teacherRow[0]?.name ?? "non affecté"} />
          <Field label={t("Enrolment")} value={student.joinedAt} />
          <Field label={t("Memorized pages")} value={String(student.memorizedPages)} />
          <Field label={t("Level")} value={student.level} />
        </Grid>
      </Section>

      <Section title={t("Attendance (last 90 days)")}>
        <Metrics>
          <Metric label={t("Attendance rate")} value={attendance.rate === null ? "—" : `${attendance.rate} %`} />
          <Metric label={t("Days in the register")} value={String(attendance.total)} />
          <Metric label={t("Late arrivals")} value={String(attendance.late)} />
          <Metric label={t("Unjustified absences")} value={String(attendance.unjustified)} />
          <Metric label={t("Justified absences")} value={String(attendance.excused)} />
        </Metrics>
        <p className="mt-3 text-xs text-[#7b887e]">
          Justifications : {justifications.pending} en attente · {justifications.accepted} reconnue(s) · {justifications.rejected} non retenue(s).
        </p>
        <Table
          head={["Date", "Statut", "Note"]}
          rows={dossier.attendanceRows.slice(0, 12).map((row) => [row.date, statusLabel(row.status), row.notes ?? "—"])}
          empty="Aucune ligne de registre sur la période."
        />
      </Section>

      <Section title={t("Tuition fees")}>
        <Metrics>
          <Metric label={t("Receipt")} value={`${formatCents(tuition.received)} $`} />
          <Metric label={t("Outstanding")} value={`${formatCents(tuition.outstanding)} $`} />
          <Metric label={t("Cancelled")} value={`${formatCents(tuition.cancelledAmount)} $ (${tuition.cancelledCount})`} />
          <Metric label={t("Attached documents")} value={countDocuments(documentCount)} />
          <Metric label={t("Entries")} value={String(tuition.entries)} />
        </Metrics>
        <Table
          head={["Reçu", "Échéance", "Montant", "Statut", "Preuves"]}
          rows={dossier.tuitionRows.map((row) => [
            row.receiptNo,
            row.dueDate,
            `${formatCents(row.amount)} $`,
            statusLabel(row.status),
            String(documentCount.get(row.id) ?? 0),
          ])}
          empty="Aucun frais enregistré."
        />
      </Section>

      <Section title={t("Progress")}>
        <Metrics>
          <Metric label={t("Tracked ranges")} value={String(progress.ranges)} />
          <Metric label={t("Cumulative pages")} value={String(progress.pages)} />
          <Metric label={t("Average mastery")} value={progress.averageMastery === null ? "—" : `${progress.averageMastery} %`} />
        </Metrics>
        <Table
          head={["Évaluation", "Date", "Résultat", "Commentaire"]}
          rows={dossier.evaluationRows.map((row) => [
            row.surahName,
            row.scheduledFor,
            row.score === null ? statusLabel(row.status) : `${row.score} %`,
            row.comments ?? "—",
          ])}
          empty="Aucune évaluation enregistrée."
        />
      </Section>

      <Section title={t("Administrative history")}>
        <Table
          head={["Action", "Objet", "Quand", "Motif"]}
          rows={dossier.auditRows.map((row) => [
            row.action,
            `${row.entityType} #${row.entityId ?? "—"}`,
            new Date(row.createdAt).toISOString().slice(0, 16).replace("T", " "),
            row.reason ?? "—",
          ])}
          empty="Aucun événement administratif pour cet élève."
        />
      </Section>
    </Shell>
  );
}

const STATUS_LABELS: Record<string, string> = {
  present: "Présent",
  late: "Retard",
  absent: "Absent",
  excused: "Justifié",
  paid: "Payé",
  pending: "En attente",
  overdue: "En retard",
  waived: "Exonéré",
  cancelled: "Annulé",
  scheduled: "Planifiée",
  completed: "Terminée",
};

function statusLabel(status: string): string {
  return STATUS_LABELS[status] ?? status;
}

function countDocuments(documentCount: Map<number, number>): string {
  let total = 0;
  for (const value of documentCount.values()) total += value;
  return String(total);
}

/** Décale une date `YYYY-MM-DD` de `days` jours (négatif pour reculer). */
function shiftDays(date: string, days: number): string {
  const base = new Date(`${date}T12:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

async function Shell({ title, subtitle, children }: { title: string; subtitle?: string; children: React.ReactNode }) {
  const locale = await requestLocale();
  return (
    <main className="mx-auto max-w-[1100px] space-y-5 px-4 py-8 sm:px-8">
      <header>
        <p className="text-[11px] font-semibold uppercase tracking-[.16em] text-[#b3955d]">{tr(locale, "Student record")}</p>
        <h1 className="mt-1 font-display text-2xl font-semibold text-[#173729]">{title}</h1>
        {subtitle && <p className="mt-1 text-xs text-[#7b887e]">{subtitle}</p>}
      </header>
      {children}
    </main>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#e4e8e0] bg-white p-5 shadow-sm sm:p-6">
      <h2 className="mb-4 font-display text-lg font-semibold text-[#173729]">{title}</h2>
      {children}
    </section>
  );
}

function Grid({ children }: { children: React.ReactNode }) {
  return <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{children}</dl>;
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#eef1ec] bg-[#faf9f5] px-3 py-2">
      <dt className="text-[10px] uppercase tracking-wide text-[#8d988f]">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-[#173729]">{value}</dd>
    </div>
  );
}

function Metrics({ children }: { children: React.ReactNode }) {
  return <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5">{children}</div>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-[#f1f4ef] px-3 py-3">
      <p className="text-[10px] text-[#78857c]">{label}</p>
      <p className="mt-1 font-display text-lg font-semibold text-[#173729]" dir="ltr">{value}</p>
    </div>
  );
}

function Table({ head, rows, empty }: { head: string[]; rows: string[][]; empty: string }) {
  if (!rows.length) return <p className="mt-4 text-xs text-[#8a958c]">{empty}</p>;
  return (
    <div className="mt-4 overflow-x-auto">
      <table className="w-full min-w-[560px] text-sm">
        <thead className="border-b border-[#e4e8e0] text-[11px] text-[#829087]">
          <tr>{head.map((label, i) => <th key={i} className="px-3 py-2 text-start font-medium">{label}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={`${row[0]}-${index}`} className="border-b border-[#f0f2ed] last:border-0">
              {row.map((cell, cellIndex) => (
                <td key={`${cellIndex}-${cell.slice(0, 8)}`} className="px-3 py-2">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
