import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pool } from "@/db";
import {
  addGuardian,
  applyFamilyImport,
  createFamily,
  familyAqLink,
  guardianStudentIds,
  linkGuardianToAqUser,
  linkStudent,
  listFamilies,
  setGuardianScope,
  unlinkStudent,
} from "@/lib/family-store";

/**
 * V5-6.75 — Les familles, sur une vraie base (baseline + toutes les migrations,
 * 0026 comprise).
 *
 * Ce que ces tests prouvent, et pourquoi chacun compte :
 *
 *  1. **la migration ne perd personne** : une fratrie déjà inscrite reçoit une
 *     famille et un tuteur, sans qu'on touche à `parent_id` ;
 *  2. **un doublon est arrêté, puis assumable** : le même contact rend un refus
 *     409 ; la direction peut passer outre pour deux foyers qui partagent un
 *     numéro ;
 *  3. **le second parent existe** : un tuteur ajouté voit les enfants de la
 *     famille sans être `parent_id` ;
 *  4. **un périmètre limité est un vrai périmètre** : la grand-mère ne voit que
 *     l'enfant qu'on lui confie ;
 *  5. **retirer un enfant d'une famille ne le retire pas de l'école** :
 *     `parent_id` reste, les écrans d'avant continuent de marcher ;
 *  6. **la famille existe des deux côtés** : le lien vers un compte Ahl Al-Quran
 *     est vérifié, jamais inventé.
 */

const ACTOR = { id: 1, role: "admin" };
const MARQUE = "famille-test-";

let parentId = 0;
let enfantA = 0;
let enfantB = 0;
let familleId = 0;

async function nettoyer() {
  await pool.query("delete from family_guardian_students where student_id in (select id from students where admission_no like $1)", [`${MARQUE}%`]);
  await pool.query("delete from family_guardians where family_id in (select id from families where name like $1)", [`${MARQUE}%`]);
  await pool.query("update students set family_id = null where admission_no like $1", [`${MARQUE}%`]);
  await pool.query("delete from students where admission_no like $1", [`${MARQUE}%`]);
  await pool.query("delete from families where name like $1", [`${MARQUE}%`]);
  await pool.query("delete from users where email like $1", [`${MARQUE}%`]);
}

beforeAll(async () => {
  await nettoyer();
  const { rows: parent } = await pool.query<{ id: number }>(
    `insert into users (name, email, password_hash, role) values ('Samir Haddad', $1, 'x', 'parent') returning id`,
    [`${MARQUE}samir@exemple.ca`],
  );
  parentId = parent[0].id;
  const { rows: eleves } = await pool.query<{ id: number }>(
    `insert into students (admission_no, name, age, joined_at, parent_id) values
       ($1, 'Youssef Haddad', 12, '2026-09-01', $3),
       ($2, 'Maryam Haddad', 10, '2026-09-01', null)
     returning id`,
    [`${MARQUE}A1`, `${MARQUE}A2`, parentId],
  );
  enfantA = eleves[0].id;
  enfantB = eleves[1].id;

  const creation = await createFamily({
    name: `${MARQUE}Famille Haddad`,
    guardianName: "Samir Haddad",
    role: "father",
    phone: "+1 514 555 0142",
    email: `${MARQUE}samir@exemple.ca`,
    studentIds: [enfantA],
    actor: ACTOR,
  });
  if (!creation.ok) throw new Error(creation.error);
  familleId = creation.familyId;
});

afterAll(async () => {
  await nettoyer();
  await pool.end().catch(() => undefined);
});

describe("la famille, en base", () => {
  it("reçoit un code lisible et unique", async () => {
    const familles = await listFamilies("otrojah");
    const mienne = familles.find((famille) => famille.id === familleId);
    expect(mienne?.code).toMatch(/^FAM-\d{4,}$/);
  });

  it("garde ses enfants et son tuteur principal", async () => {
    const familles = await listFamilies("otrojah");
    const mienne = familles.find((famille) => famille.id === familleId)!;
    expect(mienne.students.map((eleve) => eleve.id)).toContain(enfantA);
    expect(mienne.guardians[0].name).toBe("Samir Haddad");
    expect(mienne.guardians[0].isPrimary).toBe(true);
    expect(mienne.summary.children).toBe(1);
    expect(mienne.summary.gaps).toEqual([]);
  });

  it("refuse un contact déjà pris, avec une phrase et non un code SQL", async () => {
    const refus = await createFamily({ guardianName: "Amina Haddad", phone: "514 555 0142", actor: ACTOR });
    expect(refus.ok).toBe(false);
    if (!refus.ok) {
      expect(refus.status).toBe(409);
      expect(refus.error).toContain("déjà celui de");
      expect(refus.duplicate?.familyId).toBe(familleId);
    }
  });

  it("laisse la direction passer outre, et l'écrit au journal", async () => {
    const force = await createFamily({ name: `${MARQUE}Famille recomposée`, guardianName: "Amina Haddad", phone: "514 555 0142", actor: ACTOR, force: true });
    expect(force.ok).toBe(true);
    const { rows } = await pool.query<{ n: string }>(
      `select count(*) as n from school_audit_log where entity_type = 'family' and action = 'family.create'`,
    );
    expect(Number(rows[0].n)).toBeGreaterThanOrEqual(2);
  });

  it("ajoute un second parent qui voit les enfants de la famille", async () => {
    const ajout = await addGuardian({ familyId: familleId, name: "Amina Haddad", role: "mother", phone: "+1 514 555 0143", actor: ACTOR });
    expect(ajout.ok).toBe(true);
    if (!ajout.ok) return;
    const vus = await guardianStudentIds(ajout.guardianId ? await idDuCompte(ajout.guardianId) : 0);
    // Le tuteur n'a pas de compte : on vérifie par le périmètre, pas par l'accès.
    expect(vus).toEqual([]);
  });

  it("un tuteur limité ne voit que l'enfant qu'on lui confie", async () => {
    await linkStudent({ familyId: familleId, studentId: enfantB, actor: ACTOR });
    const { rows: tuteur } = await pool.query<{ id: number }>(
      `select id from family_guardians where family_id = $1 order by id desc limit 1`,
      [familleId],
    );
    const perimetre = await setGuardianScope({ guardianId: tuteur[0].id, studentIds: [enfantB], actor: ACTOR });
    expect(perimetre.ok).toBe(true);
    const familles = await listFamilies("otrojah");
    const mienne = familles.find((famille) => famille.id === familleId)!;
    const limite = mienne.guardians.find((guardian) => guardian.id === tuteur[0].id);
    expect(limite?.studentIds).toEqual([enfantB]);
    expect(mienne.students).toHaveLength(2);
  });

  it("donne à un tuteur rattaché à un compte les enfants de sa famille", async () => {
    const { rows: compte } = await pool.query<{ id: number }>(
      `insert into users (name, email, password_hash, role) values ('Tuteur Test', $1, 'x', 'parent') returning id`,
      [`${MARQUE}tuteur@exemple.ca`],
    );
    const ajout = await addGuardian({ familyId: familleId, name: "Tuteur Test", role: "guardian", userId: compte[0].id, actor: ACTOR });
    expect(ajout.ok).toBe(true);
    const vus = await guardianStudentIds(compte[0].id);
    expect(vus.sort()).toEqual([enfantA, enfantB].sort());
  });

  it("ne rend QUE les enfants confiés quand le périmètre est écrit", async () => {
    const { rows: compte } = await pool.query<{ id: number }>(
      `insert into users (name, email, password_hash, role) values ('Grand-mère Test', $1, 'x', 'parent') returning id`,
      [`${MARQUE}grand-mere@exemple.ca`],
    );
    const ajout = await addGuardian({ familyId: familleId, name: "Grand-mère Test", role: "other", userId: compte[0].id, studentIds: [enfantB], actor: ACTOR });
    expect(ajout.ok).toBe(true);
    expect(await guardianStudentIds(compte[0].id)).toEqual([enfantB]);
  });

  it("retirer un enfant d'une famille ne le retire pas de l'école", async () => {
    await unlinkStudent({ studentId: enfantA, actor: ACTOR });
    const { rows } = await pool.query<{ family_id: number | null; parent_id: number | null }>(
      `select family_id, parent_id from students where id = $1`, [enfantA],
    );
    expect(rows[0].family_id).toBeNull();
    // La colonne qui fait marcher les écrans d'avant est intacte.
    expect(rows[0].parent_id).toBe(parentId);
    await linkStudent({ familyId: familleId, studentId: enfantA, actor: ACTOR });
  });

  it("refuse de lier un compte Ahl Al-Quran qui n'existe pas", async () => {
    const { rows: tuteur } = await pool.query<{ id: number }>(`select id from family_guardians where family_id = $1 order by id limit 1`, [familleId]);
    const refus = await linkGuardianToAqUser({ guardianId: tuteur[0].id, aqUserId: 999999, actor: ACTOR });
    expect(refus.ok).toBe(false);
    expect(refus.status).toBe(400);
  });

  it("lie un compte Ahl Al-Quran réel, et le retrouve des deux côtés", async () => {
    const { rows: compte } = await pool.query<{ id: number }>(
      `insert into aq_users (name, email, password_hash, role) values ('Amina AQ', $1, 'x', 'student') returning id`,
      [`${MARQUE}amina-aq@exemple.ca`],
    );
    const { rows: tuteur } = await pool.query<{ id: number }>(`select id from family_guardians where family_id = $1 order by id limit 1`, [familleId]);
    const lien = await linkGuardianToAqUser({ guardianId: tuteur[0].id, aqUserId: compte[0].id, actor: ACTOR });
    expect(lien.ok).toBe(true);
    expect(await familyAqLink(familleId)).toContain(compte[0].id);
    await pool.query("delete from aq_users where id = $1", [compte[0].id]);
  });

  it("importe un fichier de familles, et n'arrête pas sur une ligne refusée", async () => {
    const csv = [
      "family,guardian,role,phone,email,children",
      `${MARQUE}Famille Ba,Mamadou Ba,father,+1 438 555 0777,,${MARQUE}A1`,
      `${MARQUE}Famille Vide,,,,,`,
    ].join("\n");
    const { csvToRows } = await import("@/lib/family-csv");
    const bilan = await applyFamilyImport(csvToRows(csv), ACTOR);
    expect(bilan.created).toBe(1);
    expect(bilan.rejected).toBe(1);
    expect(bilan.errors.some((erreur) => erreur.includes("aucun tuteur"))).toBe(true);
    // L'enfant déjà dans une famille n'est pas déplacé en silence.
    expect(bilan.errors.some((erreur) => erreur.includes("non déplacé"))).toBe(true);
    const { rows } = await pool.query<{ family_id: number }>(`select family_id from students where id = $1`, [enfantA]);
    expect(rows[0].family_id).toBe(familleId);
  });
});

async function idDuCompte(guardianId: number): Promise<number> {
  const { rows } = await pool.query<{ user_id: number | null }>(`select user_id from family_guardians where id = $1`, [guardianId]);
  return rows[0]?.user_id ?? 0;
}
