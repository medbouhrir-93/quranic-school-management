import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { Client } from "pg";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { verifierBaseDeTravail } from "./scratch-db";

/**
 * V1 comptes — la création de comptes par l'admin, et le premier changement
 * de mot de passe, testés pour de vrai.
 *
 * L'authentification est simulée (les cookies sont hors sujet ici) ; tout le
 * reste — validation, anti-escalade, transaction aux quatre tables, audit,
 * révocation de sessions, contraintes de base — s'exécute pour de vrai contre
 * la base de travail jetable du fichier.
 *
 * Le pont d'identité (`platform_users`, `schools`, `school_memberships`,
 * `migration_identity_map`) ne vient pas des migrations : il vient de
 * l'installateur du portail. Ce fichier le pose (`scripts/arena-socle-dev.sql`)
 * et le retire avant la fin : le contrôle de schéma ne doit voir que le schéma
 * de référence.
 */

type Identity = { id: number; role: string } | null;
type PlatformIdentity = { id: string; email: string; name: string } | null;

const state: { user: Identity; platformIdentity: PlatformIdentity; keepHash: string | null } = {
  user: null,
  platformIdentity: null,
  keepHash: null,
};

vi.mock("@/lib/auth", () => ({
  getCurrentUser: async () => state.user,
}));
vi.mock("@/lib/ahl-alquran/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ahl-alquran/auth")>();
  return { ...actual, getAqUser: async () => state.user };
});
vi.mock("@/lib/platform/session", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/platform/session")>();
  return {
    ...actual,
    getPlatformIdentity: async () => state.platformIdentity,
    currentTokenHash: async () => state.keepHash,
    createPlatformSession: async () => {},
  };
});

const { POST: identityPost, GET: identityGet } = await import("@/app/api/admin/identity/route");
const { POST: changePasswordPost } = await import("@/app/api/platform/change-password/route");
const { POST: loginPost } = await import("@/app/api/platform/login/route");
const { verifySchoolPassword } = await import("@/lib/school-auth-common");
const { TEMP_PASSWORD_ALPHABET, TEMP_PASSWORD_LENGTH } = await import("@/lib/temp-password");
const roles = await import("@/lib/roles");

const parsed = new URL(process.env.DATABASE_URL!);
const conn = {
  host: parsed.hostname,
  port: Number(parsed.port || 5432),
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ""),
};

let pg: Client;

const ACTEUR = { id: 930001, role: "directeur" };
const SURVEILLANT = { id: 930002, role: "surveillant" };

function jsonRequest(url: string, body: unknown, method = "POST") {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

async function compter(sql: string, params: unknown[] = []): Promise<number> {
  const { rows } = await pg.query<{ n: string }>(sql, params);
  return Number(rows[0]?.n ?? 0);
}

/** Le socle du portail : posé pour le fichier, retiré avant la fin. */
async function poserPontIdentite() {
  await pg.query(readFileSync(resolve(process.cwd(), "scripts/arena-socle-dev.sql"), "utf8"));
}
async function retirerPontIdentite() {
  await pg.query(
    `drop table if exists migration_identity_map, school_memberships, school_settings,
       platform_sessions, platform_users, schools cascade`,
  );
}

/** Un rôle d'école qui détient exactement ces droits. */
async function semerRole(roleKey: string, permissions: string[], options?: { template?: boolean; archived?: boolean }) {
  await pg.query(
    `insert into roles (school, role_key, display_name, configured, is_template, status)
     values ('otrojah', $1, $1, true, $2, $3)
     on conflict (school, role_key) do nothing`,
    [roleKey, options?.template === true, options?.archived === true ? "archived" : "active"],
  );
  for (const permission of permissions) {
    await pg.query(
      `insert into role_permissions (school, role_key, permission) values ('otrojah', $1, $2)
       on conflict do nothing`,
      [roleKey, permission],
    );
  }
}

beforeAll(async () => {
  // Ce fichier exécute du DDL (le pont d'identité se pose et se retire) : il
  // n'a le droit de le faire que sur une base jetable.
  verifierBaseDeTravail(conn.database);
  pg = new Client(conn);
  await pg.connect();
  await poserPontIdentite();
  // Le directeur tient la porte des comptes et la caisse ; le comptable, un
  // sous-ensemble ; le surveillant, la seule porte ; le trésorier, la caisse
  // que le surveillant n'a pas — c'est l'escalade que le test cherche.
  await semerRole("directeur", ["school.staff", "finance.payment", "finance.edit"]);
  await semerRole("comptable", ["school.staff", "finance.payment"]);
  await semerRole("surveillant", ["school.staff"]);
  await semerRole("tresorier", ["school.staff", "finance.edit"]);
  await semerRole("modele-compta", ["finance.payment"], { template: true });
  await semerRole("ancien-role", ["finance.payment"], { archived: true });
  roles.resetRolesCache();
});

afterAll(async () => {
  await retirerPontIdentite();
  await pg.end().catch(() => undefined);
});

beforeEach(() => {
  state.user = null;
  state.platformIdentity = null;
  state.keepHash = null;
});

describe("V1 comptes — créer un compte", () => {
  it("pose les quatre tables, refuse le secret au journal, et ne le rend qu'une fois", async () => {
    state.user = ACTEUR;
    const email = "comptable-creation@ecole.test";
    const response = await identityPost(
      jsonRequest("http://test/api/admin/identity", {
        school: "otrojah",
        action: "create",
        name: "Salima Comptable",
        email,
        phone: "+1 514 555 0101",
        language: "fr",
        role: "comptable",
      }),
    );
    expect(response.status).toBe(201);
    const payload = await response.json();
    expect(payload.ok).toBe(true);
    const temp: string = payload.tempPassword;
    expect(temp).toHaveLength(TEMP_PASSWORD_LENGTH);
    for (const caractère of temp) expect(TEMP_PASSWORD_ALPHABET).toContain(caractère);

    // 1. le compte d'école : invité, clé à tourner, rôle choisi.
    const { rows: usersRows } = await pg.query<{
      id: number; status: string; must_change_password: boolean; role: string; language: string; password_hash: string;
    }>(`select id, status, must_change_password, role, language, password_hash from users where email = $1`, [email]);
    expect(usersRows).toHaveLength(1);
    const compte = usersRows[0];
    expect(compte.status).toBe("invited");
    expect(compte.must_change_password).toBe(true);
    expect(compte.role).toBe("comptable");
    expect(compte.language).toBe("fr");

    // 2. le compte canonique, 3. son école, 4. le pont d'identité.
    const { rows: platformRows } = await pg.query<{ id: number; status: string; password_hash: string }>(
      `select id, status, password_hash from platform_users where lower(email) = lower($1)`, [email],
    );
    expect(platformRows).toHaveLength(1);
    const canon = platformRows[0];
    expect(canon.status).toBe("active");

    expect(
      await compter(
        `select count(*) as n from school_memberships sm
           join schools s on s.id = sm.school_id
          where s.slug = 'otrojah' and sm.user_id = $1 and sm.status = 'active'`,
        [canon.id],
      ),
    ).toBe(1);
    expect(
      await compter(
        `select count(*) as n from migration_identity_map
          where platform_user_id = $1 and source_system = 'otrojah' and source_user_id = $2`,
        [canon.id, compte.id],
      ),
    ).toBe(1);

    // La même clé ouvre les deux comptes — et elle est bien temporaire.
    expect(verifySchoolPassword(temp, compte.password_hash)).toBe(true);
    expect(verifySchoolPassword(temp, canon.password_hash)).toBe(true);

    // Le journal dit le geste, jamais le secret.
    const { rows: audits } = await pg.query<{ after_text: string }>(
      `select after::text as after_text from school_audit_log where action = 'identity.create_account'`,
    );
    expect(audits.length).toBeGreaterThanOrEqual(1);
    expect(audits[0].after_text).toContain(email);
    expect(audits[0].after_text).not.toContain(temp);

    // La liste rafraîchie repart vers l'écran — et GET identity la confirme,
    // avec le catalogue de rôles allégé qui alimente le formulaire.
    expect(Array.isArray(payload.accounts)).toBe(true);
    const liste = await identityGet(new Request("http://test/api/admin/identity?school=otrojah"));
    expect(liste.status).toBe(200);
    const catalogue = await liste.json();
    expect(catalogue.accounts.some((a: { email: string }) => a.email === email)).toBe(true);
    const roleComptable = catalogue.roles.find((r: { roleKey: string }) => r.roleKey === "comptable");
    expect(roleComptable).toBeTruthy();
    expect(roleComptable.isTemplate).toBe(false);
    // Volontairement sans le détail des droits : assez pour choisir, pas assez
    // pour copier la configuration.
    expect(roleComptable.permissions).toBeUndefined();
  });

  it("refuse une adresse déjà prise, en une phrase humaine", async () => {
    state.user = ACTEUR;
    const email = "unique@ecole.test";
    const premier = await identityPost(jsonRequest("http://test/api/admin/identity", {
      school: "otrojah", action: "create", name: "Premier", email, role: "comptable",
    }));
    expect(premier.status).toBe(201);

    const second = await identityPost(jsonRequest("http://test/api/admin/identity", {
      school: "otrojah", action: "create", name: "Second", email, role: "comptable",
    }));
    expect(second.status).toBe(409);
    const payload = await second.json();
    expect(payload.reason).toBe("emailTaken");

    // Le formulaire le sait aussi en quittant le champ.
    const check = await identityPost(jsonRequest("http://test/api/admin/identity", {
      school: "otrojah", action: "check-email", email,
    }));
    expect((await check.json()).taken).toBe(true);
  });

  it("refuse l'escalade : on n'offre jamais un droit que l'on ne détient pas", async () => {
    state.user = SURVEILLANT;
    const response = await identityPost(jsonRequest("http://test/api/admin/identity", {
      school: "otrojah", action: "create", name: "Trop Puissant", email: "escalade@ecole.test", role: "tresorier",
    }));
    expect(response.status).toBe(403);
    const payload = await response.json();
    expect(payload.reason).toBe("escalation");
    expect(payload.missing).toContain("finance.edit");
    expect(await compter(`select count(*) as n from users where email = 'escalade@ecole.test'`)).toBe(0);
  });

  it("refuse un modèle, un rôle archivé et un rôle inconnu", async () => {
    state.user = ACTEUR;
    for (const [role, message] of [
      ["modele-compta", "A template is cloned, never assigned."],
      ["ancien-role", "An archived role can no longer be assigned."],
      ["role-qui-nexiste-pas", "Unknown role."],
    ] as const) {
      const response = await identityPost(jsonRequest("http://test/api/admin/identity", {
        school: "otrojah", action: "create", name: "Refusé", email: `refuse-${role}@ecole.test`, role,
      }));
      expect(response.status).toBe(400);
      expect((await response.json()).error).toBe(message);
    }
    expect(await compter(`select count(*) as n from users where email like 'refuse-%@ecole.test'`)).toBe(0);
  });
});

describe("V1 comptes — le premier changement de mot de passe", () => {
  it("tourne la clé sur les deux comptes et fait tomber les autres sessions", async () => {
    state.user = ACTEUR;
    const email = "premier-passage@ecole.test";
    const created = await identityPost(jsonRequest("http://test/api/admin/identity", {
      school: "otrojah", action: "create", name: "Premier Passage", email, role: "comptable", language: "ar",
    }));
    const { tempPassword: temp } = await created.json();

    const { rows: [{ id: userId, session_version: versionInitiale }] } = await pg.query<{ id: number; session_version: number }>(
      `select id, session_version from users where email = $1`, [email],
    );
    const { rows: [{ id: platformId }] } = await pg.query<{ id: number }>(
      `select id from platform_users where lower(email) = lower($1)`, [email],
    );

    // Deux sessions plateforme (dont la courante) et une session d'école traînante.
    await pg.query(`insert into platform_sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 day')`, ["keep-hash-1", platformId]);
    await pg.query(`insert into platform_sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 day')`, ["vieille-hash-2", platformId]);
    await pg.query(`insert into sessions (token, user_id, expires_at) values ($1, $2, now() + interval '1 day')`, ["session-legacy", userId]);

    state.platformIdentity = { id: String(platformId), email, name: "Premier Passage" };
    state.keepHash = "keep-hash-1";

    const nouvelleCle = "MaVraieCle2026!Soleil";
    const response = await changePasswordPost(
      jsonRequest("http://test/api/platform/change-password", { currentPassword: temp, newPassword: nouvelleCle }),
    );
    expect(response.status).toBe(200);
    const payload = await response.json();
    expect(payload.ok).toBe(true);
    expect(payload.revokedSessions).toBe(1);

    // Les deux comptes portent la nouvelle clé ; l'ancienne ne passe plus.
    const { rows: comptes } = await pg.query<{ password_hash: string; must_change_password: boolean; status: string; session_version: number }>(
      `select password_hash, must_change_password, status, session_version from users where id = $1`, [userId],
    );
    const { rows: canonRows } = await pg.query<{ password_hash: string }>(
      `select password_hash from platform_users where id = $1`, [platformId],
    );
    expect(verifySchoolPassword(nouvelleCle, comptes[0].password_hash)).toBe(true);
    expect(verifySchoolPassword(nouvelleCle, canonRows[0].password_hash)).toBe(true);
    expect(verifySchoolPassword(temp, comptes[0].password_hash)).toBe(false);
    expect(comptes[0].must_change_password).toBe(false);
    expect(comptes[0].status).toBe("active");
    expect(comptes[0].session_version).toBe(versionInitiale + 1);

    // Les portes derrière soi sont fermées : la courante survit seule.
    const { rows: sessions } = await pg.query<{ token_hash: string }>(
      `select token_hash from platform_sessions where user_id = $1`, [platformId],
    );
    expect(sessions.map((s) => s.token_hash)).toEqual(["keep-hash-1"]);
    expect(await compter(`select count(*) as n from sessions where user_id = $1`, [userId])).toBe(0);

    // Le journal dit le geste, jamais la clé.
    const { rows: audits } = await pg.query<{ after_text: string }>(
      `select after::text as after_text from school_audit_log where action = 'identity.password_changed'`,
    );
    expect(audits.length).toBeGreaterThanOrEqual(1);
    expect(audits[0].after_text).not.toContain(nouvelleCle);
    expect(audits[0].after_text).not.toContain(temp);

    // L'ancienne clé est refusée, une clé trop courte aussi.
    const vieux = await changePasswordPost(
      jsonRequest("http://test/api/platform/change-password", { currentPassword: temp, newPassword: "EncoreUneBonneCle2026!" }),
    );
    expect(vieux.status).toBe(403);
    expect((await vieux.json()).reason).toBe("wrongPassword");

    const court = await changePasswordPost(
      jsonRequest("http://test/api/platform/change-password", { currentPassword: nouvelleCle, newPassword: "court" }),
    );
    expect(court.status).toBe(400);
    expect((await court.json()).reason).toBe("weakPassword");
  });

  it("la connexion dit où aller : clé temporaire → /changer-mot-de-passe, clé tournée → /portal", async () => {
    state.user = ACTEUR;
    const email = "deuxieme-passage@ecole.test";
    const created = await identityPost(jsonRequest("http://test/api/admin/identity", {
      school: "otrojah", action: "create", name: "Deuxième Passage", email, role: "comptable",
    }));
    const { tempPassword: temp } = await created.json();

    const premiereConnexion = await loginPost(jsonRequest("http://test/api/platform/login", { email, password: temp }));
    expect(premiereConnexion.status).toBe(200);
    const ouverture = await premiereConnexion.json();
    expect(ouverture.mustChangePassword).toBe(true);
    expect(ouverture.redirect).toBe("/changer-mot-de-passe");

    // Il tourne la clé — et la connexion suivante ouvre le portail.
    const { rows: [{ id: platformId }] } = await pg.query<{ id: number }>(
      `select id from platform_users where lower(email) = lower($1)`, [email],
    );
    state.platformIdentity = { id: String(platformId), email, name: "Deuxième Passage" };
    state.keepHash = "keep-hash-2";
    await pg.query(`insert into platform_sessions (token_hash, user_id, expires_at) values ($1, $2, now() + interval '1 day')`, ["keep-hash-2", platformId]);
    const nouvelleCle = "UneAutreBonneCle2026!";
    const change = await changePasswordPost(
      jsonRequest("http://test/api/platform/change-password", { currentPassword: temp, newPassword: nouvelleCle }),
    );
    expect(change.status).toBe(200);

    state.platformIdentity = null;
    const secondeConnexion = await loginPost(jsonRequest("http://test/api/platform/login", { email, password: nouvelleCle }));
    expect(secondeConnexion.status).toBe(200);
    const suite = await secondeConnexion.json();
    expect(suite.mustChangePassword).toBe(false);
    expect(suite.redirect).toBe("/portal");

    // Et l'ancien secret ne passe plus.
    const refuse = await loginPost(jsonRequest("http://test/api/platform/login", { email, password: temp }));
    expect(refuse.status).toBe(401);
  });
});
