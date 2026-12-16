import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * V5-6.95 — Corrections du lot 693 (edition du programme et placement).
 *
 * Chaque test protege un defaut releve a la relecture :
 *   - un deplacement de niveau laissait deux niveaux a la meme position ;
 *   - le niveau affecte rendu a l'ecran etait le PREMIER placement, pas le dernier ;
 *   - `halaqa-program` sans `levelId` effacait le programme de la Halaqa ;
 *   - un niveau archive ou un eleve inconnu n'etait pas refuse proprement ;
 *   - modifier un seul seuil de maitrise echouait (l'autre devenait NaN) ;
 *   - un titre `null` faisait planter la route.
 *
 * Les noms de colonnes SQL utilises ici (id, position, school, halaqa_id, level_id)
 * sont ceux de la migration 0030 : un premier echec nomme la colonne fautive.
 */
type Identity = { id: number; role: string; name: string } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", () => ({ getCurrentUser: async () => state.user }));
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});

const { GET, POST } = await import("@/app/api/ahl-alquran/curriculum/route");
const { ensureTajweedCurriculum } = await import("@/lib/tajweed-curriculum-store");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const ADMIN = 981101;
const TEACHER = 981102;
const TEACHER_OUTSIDE = 981103;
const STUDENT = 981104;
const URL_ROUTE = "http://test/api/ahl-alquran/curriculum";

type Ligne = { id: number; position: number; status: string };

let pg: Client;
let halaqaId: number;
let otherHalaqaId: number;
let etatInitial: Ligne[] = [];

const admin = (): Identity => ({ id: ADMIN, role: "admin", name: "C695 Admin" });
const enseignant = (): Identity => ({ id: TEACHER, role: "teacher", name: "C695 Prof" });
const enseignantExterieur = (): Identity => ({ id: TEACHER_OUTSIDE, role: "teacher", name: "C695 Prof Ext" });

function post(body: unknown) {
  return POST(
    new Request(URL_ROUTE, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

async function niveaux(): Promise<Ligne[]> {
  const result = await pg.query(`SELECT id, position, status FROM tajweed_levels WHERE school = 'ahl-alquran' ORDER BY position, id`);
  return result.rows as Ligne[];
}

const ids = (lignes: Ligne[]) => lignes.map((ligne) => ligne.id);
const positionsTriees = (lignes: Ligne[]) => lignes.map((ligne) => ligne.position).sort((a, b) => a - b);

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();

  await pg.query(`DELETE FROM aq_users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, TEACHER_OUTSIDE, STUDENT]]);
  await pg.query(
    `INSERT INTO aq_users (id, name, email, password_hash, role, status) VALUES
      ($1,'C695 Admin','c695.admin@example.test','x','admin','active'),
      ($2,'C695 Prof','c695.teacher@example.test','x','teacher','active'),
      ($3,'C695 Prof Ext','c695.teacher2@example.test','x','teacher','active'),
      ($4,'C695 Eleve','c695.student@example.test','x','student','active')`,
    [ADMIN, TEACHER, TEACHER_OUTSIDE, STUDENT],
  );

  halaqaId = (await pg.query(`INSERT INTO aq_halaqas (name, schedule) VALUES ('C695 Halaqa','samedi') RETURNING id`)).rows[0].id;
  otherHalaqaId = (await pg.query(`INSERT INTO aq_halaqas (name, schedule) VALUES ('C695 Halaqa 2','mardi') RETURNING id`)).rows[0].id;
  await pg.query(`INSERT INTO aq_halaqa_teachers (halaqa_id, teacher_id) VALUES ($1,$2), ($3,$4)`, [
    halaqaId,
    TEACHER,
    otherHalaqaId,
    TEACHER_OUTSIDE,
  ]);
  await pg.query(`INSERT INTO aq_enrollments (halaqa_id, halaqa_name, student_id, status) VALUES ($1,'C695 Halaqa',$2,'active')`, [
    halaqaId,
    STUDENT,
  ]);

  await ensureTajweedCurriculum();
  etatInitial = await niveaux();
  expect(etatInitial.length).toBeGreaterThanOrEqual(4);

  // Tous les niveaux actifs, sauf le dernier : archive, pour tester le refus.
  await pg.query(`UPDATE tajweed_levels SET status = 'active' WHERE school = 'ahl-alquran'`);
  const dernier = etatInitial[etatInitial.length - 1];
  await pg.query(`UPDATE tajweed_levels SET status = 'archived' WHERE id = $1`, [dernier.id]);
});

afterAll(async () => {
  await pg.query(`DELETE FROM tajweed_halaqa_programs WHERE halaqa_id = ANY($1::int[])`, [[halaqaId, otherHalaqaId]]);
  await pg.query(`DELETE FROM tajweed_student_levels WHERE student_id = $1`, [STUDENT]);
  // Remise en etat en deux temps : un index unique sur (ecole, position) refuserait
  // un doublon, meme passager, si on remettait les positions une a une.
  await pg.query(`UPDATE tajweed_levels SET position = position + 100000 WHERE school = 'ahl-alquran'`);
  for (const ligne of etatInitial) {
    await pg.query(`UPDATE tajweed_levels SET position = $2, status = $3 WHERE id = $1`, [ligne.id, ligne.position, ligne.status]);
  }
  await pg.query(`DELETE FROM aq_enrollments WHERE student_id = $1`, [STUDENT]);
  await pg.query(`DELETE FROM aq_halaqa_teachers WHERE teacher_id = ANY($1::int[])`, [[TEACHER, TEACHER_OUTSIDE]]);
  await pg.query(`DELETE FROM aq_halaqas WHERE id = ANY($1::int[])`, [[halaqaId, otherHalaqaId]]);
  await pg.query(`DELETE FROM aq_users WHERE id = ANY($1::int[])`, [[ADMIN, TEACHER, TEACHER_OUTSIDE, STUDENT]]);
  await pg.end();
});

beforeEach(() => {
  state.user = admin();
});

describe("deplacement d'un niveau", () => {
  it("echange deux positions, sans doublon ni trou", async () => {
    const avant = await niveaux();
    const reponse = await post({ action: "level-move", levelId: avant[0].id, sens: 1 });
    expect(reponse.status).toBe(200);

    const apres = await niveaux();
    expect(ids(apres).slice(0, 2)).toEqual([avant[1].id, avant[0].id]);
    expect(ids(apres).slice(2)).toEqual(ids(avant).slice(2));
    expect(new Set(apres.map((ligne) => ligne.position)).size).toBe(avant.length);
    expect(positionsTriees(apres)).toEqual(positionsTriees(avant));
  });

  it("remet l'ordre d'origine en remontant le meme niveau", async () => {
    const avant = await niveaux();
    const reponse = await post({ action: "level-move", levelId: avant[1].id, sens: -1 });
    expect(reponse.status).toBe(200);
    const apres = await niveaux();
    expect(ids(apres).slice(0, 2)).toEqual([avant[1].id, avant[0].id]);
    expect(new Set(apres.map((ligne) => ligne.position)).size).toBe(avant.length);
  });

  it("refuse de reculer au-dela de la premiere position", async () => {
    const avant = await niveaux();
    const reponse = await post({ action: "level-move", levelId: avant[0].id, sens: -1 });
    expect(reponse.status).toBe(400);
    expect(await niveaux()).toEqual(avant);
  });

  it("refuse un niveau inconnu", async () => {
    expect((await post({ action: "level-move", levelId: 987654321, sens: 1 })).status).toBe(404);
  });

  it("deux deplacements simultanes ne creent ni doublon ni trou", async () => {
    const avant = await niveaux();
    const [a, b] = await Promise.all([
      post({ action: "level-move", levelId: avant[0].id, sens: 1 }),
      post({ action: "level-move", levelId: avant[2].id, sens: 1 }),
    ]);
    expect([a.status, b.status]).toEqual([200, 200]);
    const apres = await niveaux();
    expect(new Set(apres.map((ligne) => ligne.position)).size).toBe(avant.length);
    expect(positionsTriees(apres)).toEqual(positionsTriees(avant));
  });

  it("reste reserve a la direction", async () => {
    state.user = enseignant();
    const avant = await niveaux();
    expect((await post({ action: "level-move", levelId: avant[0].id, sens: 1 })).status).toBe(403);
    expect(await niveaux()).toEqual(avant);
  });
});

describe("placement d'un eleve", () => {
  it("rend le placement le plus recent, pas le premier", async () => {
    const [premier, second] = await niveaux();
    expect((await post({ action: "place-student", studentId: STUDENT, levelId: premier.id, reason: "depart" })).status).toBe(200);
    expect((await post({ action: "place-student", studentId: STUDENT, levelId: second.id, reason: "progres" })).status).toBe(200);

    const reponse = await GET(new Request(`${URL_ROUTE}?studentId=${STUDENT}`));
    expect(reponse.status).toBe(200);
    const corps = await reponse.json();
    expect(corps.placement.levelId).toBe(second.id);
    expect(corps.placement.reason).toBe("progres");
  });

  it("refuse un niveau archive", async () => {
    const lignes = await niveaux();
    const archive = lignes.find((ligne) => ligne.status === "archived");
    expect(archive).toBeDefined();
    const reponse = await post({ action: "place-student", studentId: STUDENT, levelId: archive!.id });
    expect(reponse.status).toBe(400);
  });

  it("refuse un identifiant qui n'est pas un eleve", async () => {
    const [premier] = await niveaux();
    expect((await post({ action: "place-student", studentId: 987654321, levelId: premier.id })).status).toBe(404);
    expect((await post({ action: "place-student", studentId: TEACHER, levelId: premier.id })).status).toBe(404);
  });

  it("garde le perimetre de l'enseignant, sans lui reveler qui existe", async () => {
    const [premier] = await niveaux();
    state.user = enseignantExterieur();
    expect((await post({ action: "place-student", studentId: STUDENT, levelId: premier.id })).status).toBe(403);
    expect((await post({ action: "place-student", studentId: 987654321, levelId: premier.id })).status).toBe(403);

    state.user = enseignant();
    expect((await post({ action: "place-student", studentId: STUDENT, levelId: premier.id })).status).toBe(200);
  });

  it("refuse un motif trop long au lieu de le couper", async () => {
    const [premier] = await niveaux();
    const reponse = await post({ action: "place-student", studentId: STUDENT, levelId: premier.id, reason: "x".repeat(401) });
    expect(reponse.status).toBe(400);
  });
});

describe("niveau programme d'une Halaqa", () => {
  async function niveauDeLaHalaqa(): Promise<number | null> {
    const result = await pg.query(`SELECT level_id FROM tajweed_halaqa_programs WHERE school = 'ahl-alquran' AND halaqa_id = $1`, [halaqaId]);
    return result.rows.length ? result.rows[0].level_id : null;
  }

  it("ne retire le niveau que sur un null explicite", async () => {
    const [premier] = await niveaux();
    expect((await post({ action: "halaqa-program", halaqaId, levelId: premier.id })).status).toBe(200);
    expect(await niveauDeLaHalaqa()).toBe(premier.id);

    // Absent, illisible, nul ou negatif : refuse, et le programme reste en place.
    for (const levelId of [undefined, "abc", 0, -4]) {
      const reponse = await post({ action: "halaqa-program", halaqaId, levelId });
      expect(reponse.status).toBe(400);
      expect(await niveauDeLaHalaqa()).toBe(premier.id);
    }

    expect((await post({ action: "halaqa-program", halaqaId, levelId: null })).status).toBe(200);
    expect(await niveauDeLaHalaqa()).toBeNull();
  });

  it("refuse un niveau archive et une Halaqa inconnue", async () => {
    const lignes = await niveaux();
    const archive = lignes.find((ligne) => ligne.status === "archived");
    expect((await post({ action: "halaqa-program", halaqaId, levelId: archive!.id })).status).toBe(400);
    expect((await post({ action: "halaqa-program", halaqaId: 987654321, levelId: lignes[0].id })).status).toBe(404);
  });

  it("garde l'enseignant dans ses Halaqas", async () => {
    const [premier] = await niveaux();
    state.user = enseignantExterieur();
    expect((await post({ action: "halaqa-program", halaqaId, levelId: premier.id })).status).toBe(403);
  });
});

describe("modification d'un niveau", () => {
  it("accepte un seul seuil de maitrise et garde l'autre", async () => {
    const [premier] = await niveaux();
    const complet = await post({ action: "level-update", levelId: premier.id, masteryMinAnswers: 5, masteryRate: 80 });
    expect(complet.status).toBe(200);

    const partiel = await post({ action: "level-update", levelId: premier.id, masteryRate: 70 });
    expect(partiel.status).toBe(200);
    const corps = await partiel.json();
    expect(corps.level.masteryRate).toBe(70);
    expect(corps.level.masteryMinAnswers).toBe(5);
  });

  it("refuse des seuils hors limites ou illisibles", async () => {
    const [premier] = await niveaux();
    expect((await post({ action: "level-update", levelId: premier.id, masteryRate: 101 })).status).toBe(400);
    expect((await post({ action: "level-update", levelId: premier.id, masteryMinAnswers: 0 })).status).toBe(400);
    expect((await post({ action: "level-update", levelId: premier.id, masteryMinAnswers: "" })).status).toBe(400);
    expect((await post({ action: "level-update", levelId: premier.id, masteryRate: true })).status).toBe(400);
  });

  it("refuse un titre null ou qui n'est pas un objet, sans planter", async () => {
    const [premier] = await niveaux();
    for (const title of [null, "texte", ["fr"], 12]) {
      const reponse = await post({ action: "level-update", levelId: premier.id, title });
      expect(reponse.status).toBe(400);
    }
  });

  it("ne remplace que la langue modifiee", async () => {
    const [premier] = await niveaux();
    const avant = await (await post({ action: "level-update", levelId: premier.id, status: "active" })).json();
    const reponse = await post({ action: "level-update", levelId: premier.id, title: { en: "Level renamed" } });
    expect(reponse.status).toBe(200);
    const corps = await reponse.json();
    expect(corps.level.title.en).toBe("Level renamed");
    expect(corps.level.title.fr).toBe(avant.level.title.fr);
    expect(corps.level.title.ar).toBe(avant.level.title.ar);
  });
});
