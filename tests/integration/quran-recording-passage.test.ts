import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { Client } from "pg";

/**
 * V5-6.46 — Un enregistrement peut couvrir un passage.
 *
 * L'élève récite la sourate entière ou plusieurs ayahs : la ligne `recordings`
 * doit dire où le passage commence **et** où il finit (migration 0020), et la
 * comparaison mot à mot doit porter sur tout le passage, pas sur la première ayah.
 *
 * Ce que ces tests protègent :
 *  1. un appel avec `toAyah` enregistre l'étendue réelle du passage ;
 *  2. un appel **sans** `toAyah` reste ce qu'il était : une seule ayah ;
 *  3. la référence analysée est la concaténation des ayahs du passage ;
 *  4. un intervalle hors bornes est ramené dans la sourate, jamais accepté brut ;
 *  5. une sourate inconnue est refusée (400), pas remplacée par Al-Fatihah ;
 *  6. la base refuse une fin antérieure au début (garde-fou de 0020).
 */
type Identity = { id: number; role: string; name: string } | null;
const state: { user: Identity } = { user: null };

vi.mock("@/lib/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/auth")>();
  return { ...actual, getCurrentUser: async () => state.user };
});
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});

const { POST: postRecording } = await import("@/app/api/recordings/route");
const { getSurah } = await import("@/lib/quran");
const { passageText } = await import("@/lib/quran-passage");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const ADMIN = 982101;
const STUDENT_USER = 982102;
const IKHLAS = 112;

let pg: Client;
let studentId: number;

function post(body: Record<string, unknown>) {
  return postRecording(
    new Request("http://localhost/api/recordings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  await pg.query("DELETE FROM recordings WHERE student_id IN (SELECT id FROM students WHERE name LIKE 'V546 %')");
  await pg.query("DELETE FROM students WHERE name LIKE 'V546 %'");
  await pg.query("DELETE FROM users WHERE id IN ($1, $2)", [ADMIN, STUDENT_USER]);
  await pg.query(
    "INSERT INTO users (id, email, name, role, password_hash) VALUES ($1,'v546.admin@test.local','V546 Direction','admin','x'), ($2,'v546.eleve@test.local','V546 Élève','student','x')",
    [ADMIN, STUDENT_USER]
  );
  const { rows } = await pg.query(
    "INSERT INTO students (user_id, admission_no, name, age, joined_at) VALUES ($1,$2,'V546 Élève',10,now()) RETURNING id",
    [STUDENT_USER, `V546-${Date.now()}`]
  );
  studentId = rows[0].id;
});

afterAll(async () => {
  await pg.query("DELETE FROM recordings WHERE student_id = $1", [studentId]);
  await pg.query("DELETE FROM students WHERE id = $1", [studentId]);
  await pg.query("DELETE FROM users WHERE id IN ($1, $2)", [ADMIN, STUDENT_USER]);
  await pg.end();
});

describe("enregistrement d'un passage", () => {
  it("enregistre l'étendue réelle quand l'élève récite plusieurs ayahs", async () => {
    state.user = { id: STUDENT_USER, role: "student", name: "V546 Élève" };
    const surah = getSurah(IKHLAS);
    const trois = surah.ayahs.slice(1, 4).map((ayah) => ayah.arabic).join(" ");
    const response = await post({ studentId, surahNumber: IKHLAS, ayah: 2, toAyah: 4, transcript: trois, duration: 40 });
    expect(response.status).toBe(201);
    const body = await response.json();
    expect(body.row).toMatchObject({ ayah: 2, toAyah: 4 });
    const { rows } = await pg.query("SELECT ayah, to_ayah FROM recordings WHERE id = $1", [body.row.id]);
    expect(rows[0]).toMatchObject({ ayah: 2, to_ayah: 4 });
  });

  it("compare la récitation au passage entier, pas à la première ayah", async () => {
    state.user = { id: STUDENT_USER, role: "student", name: "V546 Élève" };
    const passage = { surahNumber: IKHLAS, from: 2, to: 4, total: getSurah(IKHLAS).ayahs.length };
    const reference = passageText(passage);
    const response = await post({ studentId, surahNumber: IKHLAS, ayah: 2, toAyah: 4, transcript: reference });
    const body = await response.json();
    // Une récitation parfaite du passage : tous les mots attendus sont alignés.
    expect(body.analysis.totalWords).toBe(reference.split(/\s+/).filter(Boolean).length);
    expect(body.analysis.accuracy).toBe(100);
  });

  it("garde le comportement d'avant quand aucune fin n'est envoyée", async () => {
    state.user = { id: STUDENT_USER, role: "student", name: "V546 Élève" };
    const response = await post({ studentId, surahNumber: IKHLAS, ayah: 3, transcript: getSurah(IKHLAS).ayahs[2].arabic });
    const body = await response.json();
    expect(body.row).toMatchObject({ ayah: 3, toAyah: 3 });
  });

  it("ramène un intervalle hors bornes à l'intérieur de la sourate", async () => {
    state.user = { id: STUDENT_USER, role: "student", name: "V546 Élève" };
    const total = getSurah(IKHLAS).ayahs.length;
    const response = await post({ studentId, surahNumber: IKHLAS, ayah: 3, toAyah: 999, transcript: "بسم" });
    const body = await response.json();
    expect(body.row).toMatchObject({ ayah: 3, toAyah: total });
  });

  it("refuse une sourate inconnue au lieu de retomber sur Al-Fatihah", async () => {
    state.user = { id: STUDENT_USER, role: "student", name: "V546 Élève" };
    const response = await post({ studentId, surahNumber: 200, ayah: 1, toAyah: 2, transcript: "بسم" });
    expect(response.status).toBe(400);
  });

  it("la base refuse une fin antérieure au début (garde-fou de 0020)", async () => {
    await expect(
      pg.query("INSERT INTO recordings (student_id, surah_name, ayah, to_ayah, duration) VALUES ($1,'Ikhlas',5,4,0)", [studentId])
    ).rejects.toThrow(/recordings_passage_order/);
  });
});
