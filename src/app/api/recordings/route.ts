import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { memorizations, recordings, revisions } from "@/db/schema";
import { getCurrentUser } from "@/lib/auth";
import { canAccessStudent } from "@/lib/student-access";
import { getSurah } from "@/lib/quran";
import { normalizePassage, passageText, passageLabel } from "@/lib/quran-passage";
import { analyzeRecitation } from "@/lib/recitation";
import { rejectionStatus, validateAudioDataUrl } from "@/lib/studio/audio-signature";
import { localDate } from "@/lib/planner";

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const body = await request.json() as { studentId: number; surahNumber: number; ayah: number; toAyah?: number | null; audioData?: string; transcript?: string; duration?: number };
    // V5-6.46 — un enregistrement peut couvrir la sourate entière ou plusieurs
    // ayahs. Le passage est borné à ce que la sourate contient réellement, et
    // `to` absent vaut « une seule ayah » : les anciens appels ne changent pas.
    const passage = normalizePassage(Number(body.surahNumber), Number(body.ayah), Number(body.toAyah ?? body.ayah));
    const surah = getSurah(Number(body.surahNumber));
    const ayah = passage ? surah.ayahs.find((item) => item.number === passage.from) : undefined;
    if (!passage || !ayah || !body.studentId) return Response.json({ error: "Choose a valid student and Ayah." }, { status: 400 });
    const studentId = Number(body.studentId);
    if (!(await canAccessStudent(user, studentId, "learning"))) return Response.json({ error: "Forbidden" }, { status: 403 });
    const transcript = body.transcript?.trim() ?? "";
    if (!transcript) return Response.json({ error: "No transcript was captured. Add a transcript before saving the analysis." }, { status: 400 });
    // V5-6.79 — le type est vérifié sur les octets, pas sur le préfixe annoncé :
    // un PDF renommé « sourate.mp3 » est refusé ici, avant toute écriture.
    if (body.audioData) {
      const verdict = validateAudioDataUrl(body.audioData);
      if (!verdict.ok) {
        return Response.json({ error: `Recording rejected: ${verdict.detail}`, code: verdict.code }, { status: rejectionStatus(verdict.code) });
      }
    }
    // La référence est le texte du passage entier : le moteur compare mot à mot,
    // il n'a jamais eu besoin qu'on lui donne une seule ayah.
    const analysis = analyzeRecitation(passageText(passage), transcript);
    const recording = (await db.insert(recordings).values({
      studentId: Number(body.studentId), surahName: surah.name, ayah: passage.from, toAyah: passage.to,
      audioData: body.audioData || null, transcript, analysis, duration: Math.round(Number(body.duration) || 0),
    }).returning())[0];
    let memory = null;
    let revision = null;
    if (analysis.accuracy < 70) {
      memory = (await db.select().from(memorizations).where(and(
        eq(memorizations.studentId, Number(body.studentId)), eq(memorizations.surahNumber, surah.number),
      )).limit(1)).find((item) => item.fromAyah <= passage.to && item.toAyah >= passage.from) ?? null;
      if (memory) {
        memory = (await db.update(memorizations).set({
          mastery: Math.min(memory.mastery, analysis.accuracy), lapses: sql`${memorizations.lapses} + 1`, nextReview: localDate(),
        }).where(eq(memorizations.id, memory.id)).returning())[0];
        const issueSummary = analysis.issues.slice(0, 3).map((issue) => `${issue.type} “${issue.expected || issue.received}”`).join("; ");
        const pending = (await db.select().from(revisions).where(and(eq(revisions.memorizationId, memory.id), isNull(revisions.completedAt))).limit(1))[0];
        if (pending) revision = (await db.update(revisions).set({ priority: "urgent", scheduledFor: localDate(), notes: `Recording flagged ${passageLabel(passage)}: ${issueSummary || "low word accuracy"}.` }).where(eq(revisions.id, pending.id)).returning())[0];
        else revision = (await db.insert(revisions).values({ studentId: Number(body.studentId), memorizationId: memory.id, title: `${surah.name} ${memory.fromAyah}–${memory.toAyah}`, scheduledFor: localDate(), priority: "urgent", source: "recitation", notes: `Recording flagged ${passageLabel(passage)}: ${issueSummary || "low word accuracy"}.` }).returning())[0];
      }
    }
    return Response.json({ row: recording, analysis, memory, revision }, { status: 201 });
  } catch (error) {
    console.error("Recording save failed", error);
    return Response.json({ error: "The recording could not be saved." }, { status: 500 });
  }
}
