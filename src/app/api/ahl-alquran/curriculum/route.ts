import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { aqEnrollments, aqHalaqaTeachers, aqUsers } from "@/db/schema";
import { getAqUser } from "@/lib/ahl-alquran/auth";
import { progressFor, rosterFor } from "@/lib/ahl-alquran/curriculum-progress";
import { CURRICULUM } from "@/lib/tajweed-curriculum";
import { ensureTajweedCurriculum, lireNiveauAffecte, lireProgramme, placerEleve, ECOLE } from "@/lib/tajweed-curriculum-store";
import { echangerPositions, fusionnerTitre, gestesAutorises, statutValide, type Langue } from "@/lib/tajweed-programme-edit";
import { tajweedHalaqaPrograms, tajweedLevels } from "@/db/schema";
import { writeAudit } from "@/lib/school-access";

/**
 * V5-6.33 — Le programme de Tajwid, calculé depuis les vraies réponses.
 *
 * `GET /api/ahl-alquran/curriculum[?studentId=12]`
 *
 * Rien n'est stocké : la progression est recalculée à chaque appel à partir des
 * tentatives et de la banque. Un acquis n'est donc jamais un drapeau posé à la
 * main — il se vérifie en lisant la même table que le questionnaire.
 *
 * Périmètre, aligné sur celui des questionnaires :
 *  - un élève ne voit que **sa** progression ;
 *  - un enseignant voit les élèves de **ses** Halaqas ;
 *  - la direction voit tout ;
 *  - et personne d'autre n'obtient rien.
 */
export const dynamic = "force-dynamic";

/**
 * V5-6.83 — premier contact avec le programme semable.
 *
 * Le semis est idempotent, mais on ne le rejoue pas a chaque requete : une seule
 * tentative par processus, et un echec n'est pas fatal. Une application deployee
 * avant la migration 0030 doit continuer de repondre — elle lit alors simplement
 * le referentiel statique, comme avant ce lot.
 */
let semis: Promise<void> | null = null;
function garantirSemis(): Promise<void> {
  if (!semis) {
    semis = ensureTajweedCurriculum()
      .then(() => undefined)
      .catch((error: unknown) => {
        console.warn("[tajweed] semis du programme indisponible :", (error as Error)?.message ?? error);
      });
  }
  return semis;
}

export async function GET(request: Request) {
  const user = await getAqUser();
  if (!user) return Response.json({ error: "Forbidden" }, { status: 403 });

  const url = new URL(request.url);
  const requested = url.searchParams.get("studentId");

  if (requested !== null && requested !== "") {
    const studentId = Number(requested);
    if (!Number.isSafeInteger(studentId) || studentId <= 0) {
      return Response.json({ error: "Invalid student" }, { status: 400 });
    }

    if (user.role !== "admin" && user.role !== "teacher" && studentId !== user.id) {
      // Un élève qui demande la progression d'un autre n'apprend rien d'utile.
      return Response.json({ error: "Forbidden: not your progression" }, { status: 403 });
    }

    if (user.role === "teacher") {
      const mine = await db
        .select({ halaqaId: aqEnrollments.halaqaId })
        .from(aqEnrollments)
        .where(and(eq(aqEnrollments.studentId, studentId), eq(aqEnrollments.status, "active")));
      const halaqaIds = mine.map((row) => Number(row.halaqaId)).filter((id) => Number.isSafeInteger(id));
      const links = halaqaIds.length
        ? await db
            .select({ halaqaId: aqHalaqaTeachers.halaqaId })
            .from(aqHalaqaTeachers)
            .where(
              and(
                eq(aqHalaqaTeachers.teacherId, user.id),
                inArray(aqHalaqaTeachers.halaqaId, halaqaIds),
              ),
            )
        : [];
      if (!links.length) {
        return Response.json({ error: "Forbidden: this student is outside your Halaqas" }, { status: 403 });
      }
    }

    const progress = await progressFor(studentId);
    const [profile] = await db.select({ id: aqUsers.id, name: aqUsers.name }).from(aqUsers).where(eq(aqUsers.id, studentId));
    await garantirSemis();
    // Le niveau AFFECTE (une decision humaine) est rendu a part du progres
    // CALCULE (des faits). Les confondre ferait passer une decision pour une note.
    const [placement, programme] = await Promise.all([
      lireNiveauAffecte(studentId).catch(() => null),
      lireProgramme().catch(() => ({ niveaux: [] })),
    ]);
    return Response.json(
      {
        student: profile ?? { id: studentId, name: `#${studentId}` },
        curriculum: CURRICULUM,
        progress,
        placement,
        programme: programme.niveaux.length ? programme.niveaux : null,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  // Sans identifiant : l'élève voit la sienne, un enseignant doit nommer l'élève.
  if (user.role === "admin" || user.role === "teacher") {
    const roster = await rosterFor(user.id, user.role === "admin");
    await garantirSemis();
    // L'editeur du programme a besoin des niveaux en base, pas du referentiel
    // statique : c'est ce que renomme un administrateur.
    const programme = await lireProgramme().catch(() => ({ niveaux: [] }));
    return Response.json(
      { curriculum: CURRICULUM, students: roster, programme: programme.niveaux.length ? programme.niveaux : null },
      { headers: { "Cache-Control": "no-store" } },
    );
  }

  const progress = await progressFor(user.id);
  return Response.json(
    { student: { id: user.id, name: user.name }, curriculum: CURRICULUM, progress },
    { headers: { "Cache-Control": "no-store" } },
  );
}

/**
 * V5-6.84 — Édition du programme et placement (P1b).
 *
 * Quatre gestes, pas un de plus :
 *   - `level-update`    : renommer (trois langues) et changer le statut d'un niveau ;
 *   - `level-move`      : monter ou descendre un niveau d'un cran ;
 *   - `place-student`   : affecter un eleve a un niveau (ecrit une ligne d'historique) ;
 *   - `halaqa-program`  : choisir le niveau programme d'une Halaqa.
 *
 * Ce que la route ne fait jamais : toucher a une passation, a un score ou a un
 * acquis. Le placement est une decision ; la maitrise reste un fait.
 */
type CorpsEdition = Record<string, unknown>;

const nombre = (valeur: unknown): number | null => {
  const n = Number(valeur);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
};

export async function POST(request: Request) {
  const user = await getAqUser();
  if (!user) return Response.json({ error: "Forbidden" }, { status: 403 });

  let corps: CorpsEdition;
  try {
    corps = (await request.json()) as CorpsEdition;
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const action = String(corps.action ?? "");
  const gestes = gestesAutorises(user.role);

  await garantirSemis();

  if (action === "level-update" || action === "level-move") {
    if (!gestes.editerProgramme) {
      return Response.json({ error: "Only the school management can edit the curriculum" }, { status: 403 });
    }
    const levelId = nombre(corps.levelId);
    if (!levelId) return Response.json({ error: "Invalid level" }, { status: 400 });

    const [niveau] = await db.select().from(tajweedLevels).where(eq(tajweedLevels.id, levelId)).limit(1);
    if (!niveau) return Response.json({ error: "Level not found" }, { status: 404 });

    if (action === "level-update") {
      const correctif: Record<string, unknown> = { updatedAt: new Date() };
      if (corps.title !== undefined) {
        const fusion = fusionnerTitre(niveau.title, corps.title as Partial<Record<Langue, string>>);
        if (!fusion.ok) return Response.json({ error: fusion.erreur }, { status: 400 });
        correctif.title = fusion.titre;
      }
      if (corps.status !== undefined) {
        if (!statutValide(corps.status)) return Response.json({ error: "Invalid status" }, { status: 400 });
        correctif.status = corps.status;
      }
      if (corps.masteryMinAnswers !== undefined || corps.masteryRate !== undefined) {
        const min = corps.masteryMinAnswers === null ? null : Number(corps.masteryMinAnswers);
        const taux = corps.masteryRate === null ? null : Number(corps.masteryRate);
        if (min !== null && (!Number.isSafeInteger(min) || min < 1 || min > 50)) {
          return Response.json({ error: "Invalid mastery minimum" }, { status: 400 });
        }
        if (taux !== null && (!Number.isSafeInteger(taux) || taux < 1 || taux > 100)) {
          return Response.json({ error: "Invalid mastery rate" }, { status: 400 });
        }
        correctif.masteryMinAnswers = min;
        correctif.masteryRate = taux;
      }

      const [apres] = await db.update(tajweedLevels).set(correctif).where(eq(tajweedLevels.id, levelId)).returning();
      await writeAudit({
        school: "ahl-alquran",
        actorUserId: user.id,
        actorRole: user.role,
        action: "tajweed.level.update",
        entityType: "tajweed_level",
        entityId: levelId,
        before: { title: niveau.title, status: niveau.status },
        after: { title: apres.title, status: apres.status },
      });
      return Response.json({ ok: true, level: apres });
    }

    const programme = await lireProgramme();
    const echange = echangerPositions(
      programme.niveaux.map((n) => ({ ...n, variants: n.variants })),
      levelId,
      Number(corps.sens) === -1 ? -1 : 1,
    );
    if (!echange) return Response.json({ error: "Cannot move further" }, { status: 400 });

    // Deux UPDATE ciblés : un echange de positions, pas une reecriture de l'ordre.
    await db.update(tajweedLevels).set({ position: echange.voisin, updatedAt: new Date() }).where(eq(tajweedLevels.id, levelId));
    const [voisin] = await db
      .select({ id: tajweedLevels.id })
      .from(tajweedLevels)
      .where(and(eq(tajweedLevels.school, ECOLE), eq(tajweedLevels.position, echange.courant)))
      .limit(1);
    if (voisin && voisin.id !== levelId) {
      await db.update(tajweedLevels).set({ position: echange.courant, updatedAt: new Date() }).where(eq(tajweedLevels.id, voisin.id));
    }
    await writeAudit({
      school: "ahl-alquran",
      actorUserId: user.id,
      actorRole: user.role,
      action: "tajweed.level.move",
      entityType: "tajweed_level",
      entityId: levelId,
      before: { position: echange.courant },
      after: { position: echange.voisin },
    });
    return Response.json({ ok: true });
  }

  if (action === "place-student") {
    if (!gestes.placerEleve) return Response.json({ error: "Forbidden" }, { status: 403 });
    const studentId = nombre(corps.studentId);
    const levelId = nombre(corps.levelId);
    if (!studentId || !levelId) return Response.json({ error: "Invalid student or level" }, { status: 400 });

    if (user.role === "teacher") {
      // Un enseignant ne place que les eleves de ses Halaqas. Le perimetre est
      // calcule ici, jamais fourni par le client.
      const inscriptions = await db
        .select({ halaqaId: aqEnrollments.halaqaId })
        .from(aqEnrollments)
        .where(and(eq(aqEnrollments.studentId, studentId), eq(aqEnrollments.status, "active")));
      const halaqaIds = inscriptions.map((row) => Number(row.halaqaId)).filter(Number.isSafeInteger);
      if (!halaqaIds.length) return Response.json({ error: "Forbidden: student outside your Halaqas" }, { status: 403 });
      const liens = await db
        .select({ halaqaId: aqHalaqaTeachers.halaqaId })
        .from(aqHalaqaTeachers)
        .where(and(eq(aqHalaqaTeachers.teacherId, user.id), inArray(aqHalaqaTeachers.halaqaId, halaqaIds)));
      if (!liens.length) return Response.json({ error: "Forbidden: student outside your Halaqas" }, { status: 403 });
    }

    // Un motif trop long est REFUSE, pas coupe : une coupe silencieuse
    // enregistrerait une justification tronquee sans le dire a personne.
    const motifBrut = typeof corps.reason === "string" ? corps.reason.trim() : "";
    if (motifBrut.length > 400) return Response.json({ error: "Reason too long (400 characters max)" }, { status: 400 });
    const motif = motifBrut.length ? motifBrut : null;

    const placement = await placerEleve({
      studentId,
      levelId,
      source: user.role === "admin" ? "admin" : "teacher",
      reason: motif,
      assignedBy: user.id,
    });
    await writeAudit({
      school: "ahl-alquran",
      actorUserId: user.id,
      actorRole: user.role,
      action: "tajweed.student.place",
      entityType: "tajweed_student_levels",
      entityId: placement.id,
      before: null,
      after: { studentId, levelId },
      reason: motif,
    });
    return Response.json({ ok: true, placement });
  }

  if (action === "halaqa-program") {
    const halaqaId = nombre(corps.halaqaId);
    const levelId = corps.levelId === null ? null : nombre(corps.levelId);
    if (!halaqaId) return Response.json({ error: "Invalid Halaqa" }, { status: 400 });

    if (user.role === "teacher") {
      const liens = await db
        .select({ halaqaId: aqHalaqaTeachers.halaqaId })
        .from(aqHalaqaTeachers)
        .where(and(eq(aqHalaqaTeachers.teacherId, user.id), eq(aqHalaqaTeachers.halaqaId, halaqaId)));
      if (!liens.length) return Response.json({ error: "Forbidden: not your Halaqa" }, { status: 403 });
    } else if (user.role !== "admin") {
      return Response.json({ error: "Forbidden" }, { status: 403 });
    }

    const [ligne] = await db
      .insert(tajweedHalaqaPrograms)
      .values({ school: ECOLE, halaqaId, levelId, updatedBy: user.id })
      .onConflictDoUpdate({
        target: [tajweedHalaqaPrograms.school, tajweedHalaqaPrograms.halaqaId],
        set: { levelId, updatedBy: user.id, updatedAt: new Date() },
      })
      .returning();
    await writeAudit({
      school: "ahl-alquran",
      actorUserId: user.id,
      actorRole: user.role,
      action: "tajweed.halaqa.program",
      entityType: "tajweed_halaqa_programs",
      entityId: ligne.id,
      before: null,
      after: { halaqaId, levelId },
    });
    return Response.json({ ok: true, program: ligne });
  }

  return Response.json({ error: "Unknown action" }, { status: 400 });
}
