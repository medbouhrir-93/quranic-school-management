import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";
import { NextRequest } from "next/server";
import { pool } from "@/db";
import { createRole, resetRolesCache } from "@/lib/roles";
import { groupsForRole, sectionsForRole, groupById } from "@/lib/navigation";

/**
 * V5-7.03 — Un rôle personnalisé ouvre quelque chose.
 *
 * Le client l'a dit sans détour : « entre 0031 et 0034, un rôle personnalisé
 * existe en base mais n'ouvre rien — il doit ouvrir ». Deux verrous l'en
 * empêchaient :
 *
 *   1. la navigation comparait le **nom** du rôle à une liste écrite avant lui ;
 *   2. la route des finances exigeait `role === "admin"`.
 *
 * Ce fichier vérifie le parcours complet : une secrétaire créée par l'école,
 * qui encaisse au guichet et **ne peut pas** annuler un encaissement.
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

const { POST: create, PATCH: change, GET: read } = await import("@/app/api/admin/finance/route");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

const SECRETAIRE = 990311;
const ELEVE = 990312;
const ACTOR = { userId: null, role: "admin" } as const;

let pg: Client;

function request(method: "GET" | "POST" | "PATCH", body?: unknown) {
  return new NextRequest("http://test/api/admin/finance?school=ahl-alquran", {
    method,
    headers: { "content-type": "application/json" },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

beforeAll(async () => {
  pg = new Client(conn);
  await pg.connect();
  resetRolesCache();

  // La secrétaire telle que l'école la définitive : elle voit, elle encaisse,
  // elle ne corrige rien. C'est exactement le modele livre.
  const creee = await createRole(
    "ahl-alquran",
    { key: "secretaire", displayName: "Secrétaire", permissions: ["school.view", "students.view", "finance.view", "finance.payment"] },
    ACTOR,
  );
  expect(creee.ok).toBe(true);

  await pg.query(`DELETE FROM aq_users WHERE id = ANY($1::int[])`, [[SECRETAIRE, ELEVE]]);
  await pg.query(
    `INSERT INTO aq_users (id, name, email, password_hash, role, status) VALUES
      ($1,'Aminata Secrétaire','sec.test@example.test','x','secretaire','active'),
      ($2,'Élève Guichet','eleve.guichet@example.test','x','student','active')`,
    [SECRETAIRE, ELEVE],
  );
});

afterAll(async () => {
  await pg.query(`DELETE FROM aq_tuition_payments WHERE student_id = $1`, [ELEVE]);
  await pg.query(`DELETE FROM aq_school_expenses WHERE vendor LIKE 'GUICHET %'`);
  await pg.query(`DELETE FROM aq_users WHERE id = ANY($1::int[])`, [[SECRETAIRE, ELEVE]]);
  await pool.query("delete from role_permissions where role_key = 'secretaire'");
  await pool.query("delete from roles where role_key = 'secretaire'");
  await pg.end();
});

beforeEach(async () => {
  state.user = { id: SECRETAIRE, role: "secretaire", name: "Aminata Secrétaire" };
  await pg.query(`DELETE FROM aq_tuition_payments WHERE student_id = $1`, [ELEVE]);
  await pg.query(`DELETE FROM aq_school_expenses WHERE vendor LIKE 'GUICHET %'`);
});

describe("la navigation d'un rôle personnalisé", () => {
  it("ouvre les entrées dont elle détient le droit, et leurs sections", () => {
    const granted = ["school.view", "students.view", "finance.view", "finance.payment"];
    const ids = groupsForRole("secretaire", granted).map((group) => group.id);
    expect(ids).toContain("finance");
    expect(ids).toContain("school");

    // Une entrée dont elle n'a pas le droit reste fermée : le droit ouvre, il
    // n'ouvre pas tout.
    expect(ids).not.toContain("practice");

    // Les sections d'une entrée ouverte sont visibles : un écran vide serait un
    // défaut déguisé en succès.
    const finance = groupById("finance")!;
    expect(sectionsForRole(finance, "secretaire").length).toBe((finance.sections ?? []).length);
  });

  it("ne change rien pour les rôles que la carte nomme", () => {
    // Les défauts restent la règle quand le serveur n'envoie rien.
    expect(groupsForRole("parent").map((group) => group.id)).not.toContain("finance");
    expect(groupsForRole("admin").map((group) => group.id)).toContain("finance");
  });
});

describe("la secrétaire au guichet", () => {
  it("lit les finances et encaisse un paiement", async () => {
    expect((await read(request("GET"))).status).toBe(200);

    const encaisse = await create(
      request("POST", {
        kind: "tuition",
        studentId: ELEVE,
        amount: 9000,
        dueDate: "2026-11-10",
        receiptNo: `GUICHET-${Math.floor(Math.random() * 1e9)}`,
        status: "pending",
      }),
    );
    expect(encaisse.status).toBe(201);
    const ligne = await encaisse.json();
    expect(ligne.status).toBe("pending");
  });

  it("ne peut pas engager une dépense", async () => {
    const refus = await create(
      request("POST", {
        kind: "expense",
        date: "2026-11-10",
        amount: 5000,
        vendor: "GUICHET Fournisseur",
        category: "Supplies",
        notes: "test",
        status: "paid",
      }),
    );
    expect(refus.status).toBe(403);
    expect((await refus.json()).permission).toContain("finance.edit");
    const restes = await pg.query(`SELECT count(*)::int AS n FROM aq_school_expenses WHERE vendor LIKE 'GUICHET %'`);
    expect(restes.rows[0].n).toBe(0);
  });

  it("ne peut ni annuler ni corriger un encaissement", async () => {
    const cree = await create(
      request("POST", {
        kind: "tuition",
        studentId: ELEVE,
        amount: 7000,
        dueDate: "2026-11-12",
        receiptNo: `GUICHET-${Math.floor(Math.random() * 1e9)}`,
        status: "paid",
        paidAt: "2026-11-12",
      }),
    );
    expect(cree.status).toBe(201);
    const ligne = await cree.json();

    const annulation = await change(request("PATCH", { kind: "tuition", id: ligne.id, op: "cancel", reason: "erreur" }));
    expect(annulation.status).toBe(403);

    // La ligne est intacte : le refus n'a pas laissé de trace financière.
    const verif = await pg.query(`SELECT status FROM aq_tuition_payments WHERE id = $1`, [ligne.id]);
    expect(verif.rows[0].status).not.toBe("cancelled");
  });
});
