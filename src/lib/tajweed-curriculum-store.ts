/**
 * V5-6.83 — Lecture et semis du programme de Tajwid en base (P1).
 *
 * Deux responsabilites, et rien d'autre :
 *
 *   1. `ensureTajweedCurriculum()` place les donnees de `tajweed-curriculum-seed`
 *      si elles manquent. Idempotent : rejouer ne cree aucun doublon, parce que
 *      chaque insertion s'appuie sur les index uniques poses par la migration 0030.
 *   2. `lireNiveauDeRegle()` rend le rattachement regle -> niveau **tel qu'il est
 *      en base**, et retombe sur le referentiel statique si la base n'a pas encore
 *      ete semee. C'est ce repli qui garantit qu'une base existante continue de
 *      fonctionner a l'identique entre l'application du lot et le premier semis.
 *
 * Ce que ce fichier ne fait pas : aucun calcul d'acquis. La maitrise reste celle
 * de `assessCurriculum`, calculee a partir des passations. Le niveau AFFECTE
 * (`tajweed_student_levels`) est une autre colonne du probleme : il ne remplace
 * jamais le niveau calcule.
 */

import { and, asc, desc, eq } from "drizzle-orm";

import { db } from "@/db";
import {
  aqTajweedSettings,
  aqUsers,
  tajweedCategories,
  tajweedLevelRules,
  tajweedLevels,
  tajweedRulePrerequisites,
  tajweedRules,
  tajweedStudentLevels,
} from "@/db/schema";
import { CURRICULUM, levelOfRule } from "@/lib/tajweed-curriculum";
import { echangerPositions } from "@/lib/tajweed-programme-edit";
import {
  CATEGORIES,
  MAITRISE_DEFAUT,
  NIVEAUX,
  NIVEAU_REGLES,
  PREREQUIS,
  REGLES,
} from "@/lib/tajweed-curriculum-seed";

export const ECOLE = "ahl-alquran";

export type SemisResume = {
  settings: number;
  categories: number;
  levels: number;
  rules: number;
  levelRules: number;
  prerequisites: number;
};

/**
 * Place le programme si — et seulement si — il manque.
 *
 * Aucune mise a jour, aucun ecrasement : une categorie renommee par un
 * administrateur ne doit pas etre ramenee a sa valeur de semis au prochain
 * demarrage. `onConflictDoNothing` sur les index uniques (school, slug) et
 * (school, variant) fait exactement cela.
 */
export async function ensureTajweedCurriculum(): Promise<SemisResume> {
  const resume: SemisResume = { settings: 0, categories: 0, levels: 0, rules: 0, levelRules: 0, prerequisites: 0 };

  const reglages = await db
    .insert(aqTajweedSettings)
    .values({
      id: 1,
      school: ECOLE,
      masteryMinAnswers: MAITRISE_DEFAUT.minAnswers,
      masteryRate: MAITRISE_DEFAUT.rate,
    })
    .onConflictDoNothing()
    .returning({ id: aqTajweedSettings.id });
  resume.settings = reglages.length;

  const categoriesCreees = await db
    .insert(tajweedCategories)
    .values(
      CATEGORIES.map((c) => ({
        school: ECOLE,
        slug: c.slug,
        title: c.title,
        summary: c.summary,
        position: c.position,
        status: c.status,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: tajweedCategories.id });
  resume.categories = categoriesCreees.length;

  const niveauxCrees = await db
    .insert(tajweedLevels)
    .values(
      NIVEAUX.map((n) => ({
        school: ECOLE,
        slug: n.slug,
        title: n.title,
        intent: n.intent,
        position: n.position,
        status: n.status,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: tajweedLevels.id });
  resume.levels = niveauxCrees.length;

  // Les regles ont besoin de l'identifiant de leur categorie : on relit la table
  // apres semis, ce qui fonctionne aussi bien au premier passage qu'au suivant.
  const categories = await db
    .select({ id: tajweedCategories.id, slug: tajweedCategories.slug })
    .from(tajweedCategories)
    .where(eq(tajweedCategories.school, ECOLE));
  const idCategorie = new Map(categories.map((c) => [c.slug, c.id]));

  const reglesCreees = await db
    .insert(tajweedRules)
    .values(
      REGLES.map((r) => ({
        school: ECOLE,
        categoryId: idCategorie.get(r.categorie) ?? null,
        variant: r.variant,
        title: r.title,
        position: r.position,
        status: r.status,
      })),
    )
    .onConflictDoNothing()
    .returning({ id: tajweedRules.id });
  resume.rules = reglesCreees.length;

  const niveaux = await db
    .select({ id: tajweedLevels.id, slug: tajweedLevels.slug })
    .from(tajweedLevels)
    .where(eq(tajweedLevels.school, ECOLE));
  const idNiveau = new Map(niveaux.map((n) => [n.slug, n.id]));

  const regles = await db
    .select({ id: tajweedRules.id, variant: tajweedRules.variant })
    .from(tajweedRules)
    .where(eq(tajweedRules.school, ECOLE));
  const idRegle = new Map(regles.map((r) => [r.variant, r.id]));

  const liens = Object.entries(NIVEAU_REGLES).flatMap(([slugNiveau, variants]) => {
    const niveauId = idNiveau.get(slugNiveau);
    if (!niveauId) return [];
    return variants.flatMap((variant, index) => {
      const ruleId = idRegle.get(variant);
      if (!ruleId) return [];
      return [{ levelId: niveauId, ruleId, position: index + 1 }];
    });
  });
  if (liens.length) {
    const crees = await db.insert(tajweedLevelRules).values(liens).onConflictDoNothing().returning({ ruleId: tajweedLevelRules.ruleId });
    resume.levelRules = crees.length;
  }

  const prerequis = PREREQUIS.flatMap(([variant, avant]) => {
    const ruleId = idRegle.get(variant);
    const prerequisiteRuleId = idRegle.get(avant);
    if (!ruleId || !prerequisiteRuleId) return [];
    return [{ ruleId, prerequisiteRuleId }];
  });
  if (prerequis.length) {
    const crees = await db
      .insert(tajweedRulePrerequisites)
      .values(prerequis)
      .onConflictDoNothing()
      .returning({ ruleId: tajweedRulePrerequisites.ruleId });
    resume.prerequisites = crees.length;
  }

  return resume;
}

export type ProgrammeLu = {
  niveaux: Array<{
    id: number;
    slug: string;
    position: number;
    title: Record<string, string>;
    intent: Record<string, string>;
    status: string;
    variants: string[];
  }>;
};

/**
 * Le programme tel qu'il est en base, niveaux ordonnes et regles rattachees.
 * Sert au P1b (ecrans d'edition) et au calcul du niveau recommande.
 */
export async function lireProgramme(): Promise<ProgrammeLu> {
  const niveaux = await db
    .select()
    .from(tajweedLevels)
    .where(eq(tajweedLevels.school, ECOLE))
    .orderBy(asc(tajweedLevels.position));

  const liens = await db
    .select({ levelId: tajweedLevelRules.levelId, variant: tajweedRules.variant, position: tajweedLevelRules.position })
    .from(tajweedLevelRules)
    .innerJoin(tajweedRules, eq(tajweedRules.id, tajweedLevelRules.ruleId))
    .orderBy(asc(tajweedLevelRules.position));

  const parNiveau = new Map<number, string[]>();
  for (const lien of liens) {
    const liste = parNiveau.get(lien.levelId) ?? [];
    liste.push(lien.variant);
    parNiveau.set(lien.levelId, liste);
  }

  return {
    niveaux: niveaux.map((n) => ({
      id: n.id,
      slug: n.slug,
      position: n.position,
      title: n.title,
      intent: n.intent,
      status: n.status,
      variants: parNiveau.get(n.id) ?? [],
    })),
  };
}

/**
 * Rattachement regle -> numero de niveau, lu en base.
 *
 * Repli assume : si la base n'est pas semee (table vide), on rend le rattachement
 * du referentiel statique. Sans ce repli, appliquer le lot 692 sur une base
 * existante ferait disparaitre la progression des eleves jusqu'au premier semis.
 */
export async function lireNiveauDeRegle(): Promise<Map<string, number>> {
  const programme = await lireProgramme();
  const map = new Map<string, number>();
  for (const niveau of programme.niveaux) {
    if (niveau.status !== "active") continue;
    for (const variant of niveau.variants) map.set(variant, niveau.position);
  }
  if (map.size) return map;

  const statique = new Map<string, number>();
  for (const niveau of CURRICULUM) {
    for (const variant of niveau.rules) statique.set(variant, niveau.level);
  }
  return statique;
}

/**
 * Le niveau qu'un eleve suit aujourd'hui, s'il a ete place explicitement.
 *
 * V5-6.95 — c'est le placement le PLUS RECENT qui fait foi. `placerEleve` ajoute
 * une ligne a chaque decision ; l'ancien tri croissant rendait donc toujours la
 * toute premiere, et un deuxieme placement restait invisible a l'ecran.
 */
export async function lireNiveauAffecte(studentId: number) {
  const [ligne] = await db
    .select({
      levelId: tajweedStudentLevels.levelId,
      position: tajweedLevels.position,
      slug: tajweedLevels.slug,
      title: tajweedLevels.title,
      source: tajweedStudentLevels.source,
      reason: tajweedStudentLevels.reason,
      createdAt: tajweedStudentLevels.createdAt,
    })
    .from(tajweedStudentLevels)
    .innerJoin(tajweedLevels, eq(tajweedLevels.id, tajweedStudentLevels.levelId))
    .where(and(eq(tajweedStudentLevels.school, ECOLE), eq(tajweedStudentLevels.studentId, studentId)))
    .orderBy(desc(tajweedStudentLevels.createdAt), desc(tajweedStudentLevels.id))
    .limit(1);
  return ligne ?? null;
}

/**
 * Place un eleve. On AJOUTE une ligne : l'historique des changements est la seule
 * trace de qui a decide quoi, et pourquoi. Aucune mise a jour, aucune suppression.
 */
export async function placerEleve(params: {
  studentId: number;
  levelId: number;
  source: "placement" | "teacher" | "admin" | "migration";
  reason?: string | null;
  assignedBy?: number | null;
}) {
  const [ligne] = await db
    .insert(tajweedStudentLevels)
    .values({
      school: ECOLE,
      studentId: params.studentId,
      levelId: params.levelId,
      source: params.source,
      reason: params.reason ?? null,
      assignedBy: params.assignedBy ?? null,
    })
    .returning();
  return ligne;
}

export type ResultatDeplacement =
  | { ok: true; courant: number; voisin: number }
  | { ok: false; raison: "introuvable" | "extremite" | "incoherent" };

/**
 * V5-6.95 — Echange la position d'un niveau avec celle de son voisin, d'un cran.
 *
 * Tout se passe dans UNE transaction, apres avoir verrouille les niveaux de
 * l'ecole : deux administrateurs qui cliquent en meme temps s'attendent au lieu
 * de s'ecraser. Le voisin est identifie par sa position dans les lignes
 * verrouillees, jamais par une relecture faite apres le premier UPDATE (c'est
 * ainsi que l'ancienne route ne retrouvait plus le voisin, et laissait deux
 * niveaux a la meme position).
 *
 * L'echange passe par une position provisoire (maximum + 1) : un index unique
 * sur (ecole, position) ne tolererait pas deux lignes identiques, meme un
 * instant au milieu d'une instruction.
 *
 * Si les positions sont deja incoherentes (doublon), on refuse de deviner :
 * "incoherent" plutot qu'un echange qui aggraverait le desordre.
 */
export async function deplacerNiveau(levelId: number, sens: -1 | 1): Promise<ResultatDeplacement> {
  return db.transaction(async (tx): Promise<ResultatDeplacement> => {
    const lignes = await tx
      .select({ id: tajweedLevels.id, position: tajweedLevels.position })
      .from(tajweedLevels)
      .where(eq(tajweedLevels.school, ECOLE))
      .orderBy(asc(tajweedLevels.id))
      .for("update");

    if (!lignes.some((ligne) => ligne.id === levelId)) return { ok: false, raison: "introuvable" };

    const echange = echangerPositions(lignes, levelId, sens);
    if (!echange) return { ok: false, raison: "extremite" };

    const voisins = lignes.filter((ligne) => ligne.position === echange.voisin && ligne.id !== levelId);
    if (voisins.length !== 1) return { ok: false, raison: "incoherent" };
    const voisin = voisins[0];

    const provisoire = Math.max(...lignes.map((ligne) => ligne.position)) + 1;
    const maintenant = new Date();
    await tx.update(tajweedLevels).set({ position: provisoire, updatedAt: maintenant }).where(eq(tajweedLevels.id, levelId));
    await tx.update(tajweedLevels).set({ position: echange.courant, updatedAt: maintenant }).where(eq(tajweedLevels.id, voisin.id));
    await tx.update(tajweedLevels).set({ position: echange.voisin, updatedAt: maintenant }).where(eq(tajweedLevels.id, levelId));
    return { ok: true, courant: echange.courant, voisin: echange.voisin };
  });
}

/** Politique de maitrise en vigueur, avec le defaut du code si la ligne manque. */
export async function lirePolitiqueMaitrise() {
  const [ligne] = await db.select().from(aqTajweedSettings).where(eq(aqTajweedSettings.id, 1)).limit(1);
  return {
    minAnswers: ligne?.masteryMinAnswers ?? MAITRISE_DEFAUT.minAnswers,
    rate: ligne?.masteryRate ?? MAITRISE_DEFAUT.rate,
    riwayah: ligne?.riwayah ?? null,
    riwayahStatus: ligne?.riwayahStatus ?? "non-decidee",
  };
}

/** Vrai si la Riwayah est tranchee ET validee : condition pour servir un contenu propre. */
export async function riwayahValidee(): Promise<boolean> {
  const politique = await lirePolitiqueMaitrise();
  return politique.riwayahStatus === "validee" && politique.riwayah !== null;
}

/** Utilise par les tests d'integration : qui a place qui, dans quel ordre. */
export async function historiquePlacements(studentId: number) {
  return db
    .select({
      id: tajweedStudentLevels.id,
      levelId: tajweedStudentLevels.levelId,
      source: tajweedStudentLevels.source,
      reason: tajweedStudentLevels.reason,
      assignedBy: tajweedStudentLevels.assignedBy,
      createdAt: tajweedStudentLevels.createdAt,
      auteur: aqUsers.name,
    })
    .from(tajweedStudentLevels)
    .leftJoin(aqUsers, eq(aqUsers.id, tajweedStudentLevels.assignedBy))
    .where(and(eq(tajweedStudentLevels.school, ECOLE), eq(tajweedStudentLevels.studentId, studentId)))
    .orderBy(asc(tajweedStudentLevels.createdAt));
}

/** Nombre de niveaux actifs : sert au libelle « x/4 » de l'ecran Programme. */
export async function compterNiveauxActifs(): Promise<number> {
  const programme = await lireProgramme();
  return programme.niveaux.filter((n) => n.status === "active").length;
}

export { levelOfRule };
