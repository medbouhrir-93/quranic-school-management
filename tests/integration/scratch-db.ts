/**
 * V5-6.77 — Isolation réelle des tests qui touchent au schéma.
 *
 * Le défaut constaté chez le client
 * ---------------------------------
 * `tests/integration/finance-migration-guard.test.ts` simule « une base qui n'a
 * pas reçu 0015 » en supprimant `status` et `settled_at` de trois tables, puis en
 * les recréant. PostgreSQL supprime avec une colonne les contraintes et index qui
 * en dépendent ; les recréer ne les ressuscite pas. Le test rendait donc la base
 * de test AMPUTÉE de trois garde-fous d'annulation, et les suites suivantes
 * échouaient selon l'ordre d'exécution.
 *
 * `payroll-paid-date.test.ts` faisait la même chose avec
 * `teacher_payroll_paid_date`.
 *
 * Le remède n'est pas de réparer après coup : c'est que ces fichiers ne touchent
 * JAMAIS la base utilisée par les autres. Chaque test de migration reçoit donc sa
 * propre base PostgreSQL, créée pour lui, détruite après lui — y compris s'il
 * échoue.
 *
 * Règles de nommage (vérifiées, pas supposées)
 * --------------------------------------------
 *   1. la base de travail doit finir par `_test` ;
 *   2. une base de travail ne peut pas être `postgres`, `template0`,
 *      `template1`, ni la base applicative ;
 *   3. une base jetable doit contenir `_scratch_` et finir par `_test` ;
 *   4. tout nom est en minuscules, chiffres et soulignés uniquement.
 * Toute infraction lève, avant toute connexion : on ne découvre pas après coup
 * qu'on a supprimé la mauvaise base.
 */

import { Client } from "pg";
import { enregistrerMigrations } from "./migration-ledger";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { resolve } from "node:path";

export type InfosBase = {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
};

const BASES_INTERDITES = new Set(["postgres", "template0", "template1"]);

export function infosBaseTest(): InfosBase {
  const url = process.env.DATABASE_URL;
  if (!url) {
    throw new Error("DATABASE_URL est requis pour les tests d'intégration.");
  }
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 5432),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.replace(/^\//, ""),
  };
}

/** Refuse toute base qui n'est pas une base de test. Utilisé partout. */
export function verifierBaseDeTravail(nom: string): void {
  if (!/^[a-z][a-z0-9_]*_test$/.test(nom)) {
    throw new Error(
      `Base refusée : « ${nom} ». Le nom doit être en minuscules et finir par « _test ». ` +
        "Aucune opération destructive n'est permise sur une base applicative.",
    );
  }
  if (BASES_INTERDITES.has(nom)) {
    throw new Error(`Base refusée : « ${nom} » est une base système.`);
  }
}

/** Refuse toute base jetable qui ne suit pas la convention `_scratch_…_test`. */
export function verifierNomScratch(nom: string): void {
  if (!/^[a-z][a-z0-9_]*_scratch_[a-z0-9][a-z0-9_]*_test$/.test(nom)) {
    throw new Error(
      `Nom de base jetable invalide : « ${nom} ». Forme attendue : <base>_scratch_<slug>_<suffixe>_test.`,
    );
  }
  if (nom.length > 63) {
    throw new Error(`Nom de base jetable trop long (${nom.length} > 63) : « ${nom} ».`);
  }
}

export function urlDe(nom: string): string {
  const infos = infosBaseTest();
  const auth = infos.password
    ? `${encodeURIComponent(infos.user)}:${encodeURIComponent(infos.password)}`
    : encodeURIComponent(infos.user);
  return `postgres://${auth}@${infos.host}:${infos.port}/${nom}`;
}

export type ModeBase = "schema" | "baseline" | "vide";

export type BaseScratch = {
  nom: string;
  url: string;
  client: Client;
  query: Client["query"];
  empreinte: () => Promise<import("./schema-snapshot").Empreinte>;
  /** Détruit la base. Sans effet si elle l'est déjà. Idempotent. */
  detruire: () => Promise<void>;
};

function suffixeAleatoire(): string {
  return Math.random().toString(16).slice(2, 8).padEnd(6, "0");
}

/**
 * Nom d'une base jetable, conforme à la convention et à la limite de 63 octets de
 * PostgreSQL.
 *
 * La racine est celle de la base FONCTIONNELLE, pas d'une base jetable déjà
 * active : un fichier de test vit lui-même dans une base jetable (isolation par
 * fichier), ses propres bases ne doivent pas empiler les préfixes.
 */
export function nomBaseScratch(slug: string, base = infosBaseTest().database): string {
  const suffixe = suffixeAleatoire();
  const racine = base.split("_scratch_")[0].replace(/_test$/, "").slice(0, 24);
  const propre = slug
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 18);
  const nom = `${racine}_scratch_${propre || "test"}_${suffixe}_test`;
  if (nom.length <= 63) return nom;
  // Dernier recours : on raccourcit le slug, jamais la racine ni le suffixe.
  const marge = 63 - `${racine}_scratch__${suffixe}_test`.length;
  return `${racine}_scratch_${propre.slice(0, Math.max(1, marge))}_${suffixe}_test`;
}

async function clientAdmin(): Promise<Client> {
  const client = new Client({ ...infosBaseTest(), database: "postgres" });
  await client.connect();
  return client;
}

async function terminerConnexions(admin: Client, nom: string): Promise<void> {
  await admin.query(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
      WHERE datname = $1 AND pid <> pg_backend_pid()`,
    [nom],
  );
}

export async function supprimerBase(nom: string): Promise<void> {
  verifierBaseDeTravail(nom);
  const admin = await clientAdmin();
  try {
    await terminerConnexions(admin, nom);
    await admin.query(`DROP DATABASE IF EXISTS "${nom}" WITH (FORCE)`);
  } finally {
    await admin.end().catch(() => undefined);
  }
}

/** Applique le socle pré-V5 (dump du client) puis, si demandé, les migrations V5. */
export async function construireBase(
  client: Client,
  options: { migrations: boolean; baseline?: string },
): Promise<void> {
  const baselinePath = options.baseline
    ? resolve(options.baseline)
    : process.env.BASELINE_SQL
      ? resolve(process.env.BASELINE_SQL)
      : resolve(process.cwd(), "../baseline/drizzle/0000_baseline.sql");
  if (!existsSync(baselinePath)) {
    throw new Error(
      `Socle pré-V5 introuvable : ${baselinePath}. Indiquer BASELINE_SQL (voir docs/V5-TESTING.md).`,
    );
  }
  await client.query(readFileSync(baselinePath, "utf8"));
  // `pg_dump` fige `search_path` sur vide dans la session qui rejoue le socle.
  await client.query("SET search_path TO public");
  if (!options.migrations) return;
  const fichiers = migrationsV5();
  for (const fichier of fichiers) {
    await client.query(readFileSync(resolve(process.cwd(), "drizzle", fichier), "utf8"));
  }
  // V5-6.80 (P0-03) — les bases jetables portent le même journal qu'une base
  // réelle : un test qui vérifie le registre peut donc s'exécuter sur elles.
  await enregistrerMigrations(client, fichiers);
}

export function migrationsV5(): string[] {
  const fichiers = readdirSync(resolve(process.cwd(), "drizzle"))
    .filter((f) => /^\d{4}_v5_.*\.sql$/.test(f) && !f.endsWith(".down.sql"))
    .sort();
  if (!fichiers.length) throw new Error("Aucune migration V5 trouvée dans drizzle/.");
  return fichiers;
}

/** Nom du modèle préparé une fois par le harnais (base complète ou socle seul). */
export function nomModele(mode: Exclude<ModeBase, "vide">): string {
  const base = infosBaseTest().database.replace(/_test$/, "");
  return mode === "schema"
    ? `${base}_scratch_template_test`
    : `${base}_scratch_template_baseline_test`;
}

/**
 * Prépare les deux modèles. Appelé par le `globalSetup` : construire une base
 * depuis 28 fichiers SQL prend plusieurs secondes, le faire pour chaque test
 * serait intenable ; cloner un modèle prend quelques dizaines de millisecondes.
 */
export async function preparerModeles(): Promise<void> {
  for (const mode of ["schema", "baseline"] as const) {
    const nom = nomModele(mode);
    verifierNomScratch(nom);
    const admin = await clientAdmin();
    try {
      await terminerConnexions(admin, nom);
      await admin.query(`DROP DATABASE IF EXISTS "${nom}" WITH (FORCE)`);
      await admin.query(`CREATE DATABASE "${nom}"`);
    } finally {
      await admin.end();
    }
    const client = new Client({ ...infosBaseTest(), database: nom });
    await client.connect();
    await client.query("SET search_path TO public");
    try {
      await construireBase(client, { migrations: mode === "schema" });
    } finally {
      await client.end().catch(() => undefined);
    }
  }
}

/**
 * Crée une base jetable isolée, déjà connectée.
 *
 * `mode: "schema"`   → schéma final (socle + toutes les migrations) : c'est ce
 *                       qu'un test fonctionnel doit voir.
 * `mode: "baseline"` → socle pré-V5 seul : pour rejouer une migration à la main.
 * `mode: "vide"`     → base vide : pour les tests qui construisent tout eux-mêmes.
 */
export async function creerBaseScratch(
  slug: string,
  options: { mode?: ModeBase } = {},
): Promise<BaseScratch> {
  const mode = options.mode ?? "schema";
  const nom = nomBaseScratch(slug);
  verifierNomScratch(nom);
  verifierBaseDeTravail(nom);

  const admin = await clientAdmin();
  try {
    if (mode === "vide") {
      await admin.query(`CREATE DATABASE "${nom}"`);
    } else {
      const modele = nomModele(mode);
      const existe = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [modele]);
      if (existe.rowCount === 1) {
        try {
          await terminerConnexions(admin, modele);
          await admin.query(`CREATE DATABASE "${nom}" WITH TEMPLATE "${modele}"`);
        } catch {
          await admin.query(`CREATE DATABASE "${nom}"`);
        }
      } else {
        await admin.query(`CREATE DATABASE "${nom}"`);
      }
    }
  } finally {
    await admin.end().catch(() => undefined);
  }

  const client = new Client({ ...infosBaseTest(), database: nom });
  await client.connect();
  await client.query("SET search_path TO public");

  if (mode !== "vide") {
    const modele = nomModele(mode);
    const vide = await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE n.nspname = 'public' AND c.relkind = 'r'`,
    );
    if (!vide.rows[0]?.n) {
      // Le clonage a échoué sans erreur visible : on reconstruit pour de vrai.
      await construireBase(client, { migrations: mode === "schema" });
    } else if (mode === "schema") {
      const garde = await client.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM pg_constraint WHERE conname LIKE '%_cancellation_check'`,
      );
      if ((garde.rows[0]?.n ?? 0) < 3) {
        throw new Error(
          `La base jetable « ${nom} » a été clonée depuis « ${modele} » sans ses garde-fous : ` +
            "le modèle est incomplet. Relancer la campagne (globalSetup reconstruit les modèles).",
        );
      }
    }
  }

  let detruite = false;
  return {
    nom,
    url: urlDe(nom),
    client,
    query: client.query.bind(client) as Client["query"],
    empreinte: async () => {
      const { empreindreSchema } = await import("./schema-snapshot");
      return empreindreSchema(client);
    },
    detruire: async () => {
      if (detruite) return;
      detruite = true;
      await client.end().catch(() => undefined);
      await supprimerBase(nom);
    },
  };
}

/**
 * Enveloppe sûre : la base est détruite même si le corps lève.
 *
 * `withBaseScratch("finance", async (base) => { … })` ne laisse jamais de base
 * derrière lui ; si le processus meurt, le balayage du prochain démarrage s'en
 * charge (`balayerBasesScratch`).
 */
export async function withBaseScratch<T>(
  slug: string,
  corps: (base: BaseScratch) => Promise<T>,
  options: { mode?: ModeBase } = {},
): Promise<T> {
  const base = await creerBaseScratch(slug, options);
  try {
    return await corps(base);
  } finally {
    await base.detruire();
  }
}

/**
 * Fait pointer l'application (routes, `src/db`) vers la base jetable.
 *
 * `src/db/index.ts` lit `DATABASE_URL` à l'import et met le pool en cache sur
 * `globalThis` : les deux doivent être traités, sinon la route continuerait
 * d'écrire dans la base de test partagée.
 */
type PoolApplicatif = { end?: () => Promise<void> } | undefined;

function poolApplicatif(): PoolApplicatif {
  const globalForDb = globalThis as typeof globalThis & { __arenaNextJsPostgresqlPool?: PoolApplicatif };
  return globalForDb.__arenaNextJsPostgresqlPool;
}

export function pointerApplication(url: string): void {
  const globalForDb = globalThis as typeof globalThis & { __arenaNextJsPostgresqlPool?: PoolApplicatif };
  delete globalForDb.__arenaNextJsPostgresqlPool;
  process.env.DATABASE_URL = url;
}

/**
 * Rend la base partagée à nouveau visible pour l'application.
 *
 * Le pool est FERMÉ avant de rendre la main : sans cela, il garderait une
 * connexion ouverte sur la base jetable, et sa destruction (`DROP DATABASE …
 * WITH (FORCE)`) provoquerait une erreur 57P01 dans le fichier de test suivant —
 * un bruit qui n'a rien à voir avec le test.
 */
export async function restaurerApplication(url: string | undefined): Promise<void> {
  const globalForDb = globalThis as typeof globalThis & { __arenaNextJsPostgresqlPool?: PoolApplicatif };
  const pool = poolApplicatif();
  delete globalForDb.__arenaNextJsPostgresqlPool;
  if (pool?.end) await pool.end().catch(() => undefined);
  if (url) process.env.DATABASE_URL = url;
}

/** Liste des bases jetables présentes sur le serveur. */
export async function basesScratchExistantes(): Promise<string[]> {
  const admin = await clientAdmin();
  try {
    const { rows } = await admin.query<{ datname: string }>(
      `SELECT datname FROM pg_database WHERE datname LIKE '%\\_scratch\\_%' ESCAPE '\\'`,
    );
    return rows.map((r) => r.datname).sort();
  } finally {
    await admin.end().catch(() => undefined);
  }
}

/**
 * Isolation par transaction, pour les fichiers qui rejouent un retour arrière sur
 * des données réelles : `BEGIN` … `ROLLBACK` autour du script, délai borné, et
 * `ROLLBACK` garanti même si le corps lève.
 *
 * Vérifié à l'audit 6.77 : le DDL de PostgreSQL est transactionnel, donc rien de
 * ce qui est fait ici ne survit ; si le processus meurt, la connexion tombe et
 * PostgreSQL annule de lui-même. Ce n'est pas aussi fort qu'une base jetable
 * (une séquence avancée par un INSERT n'est pas rendue), d'où son usage limité
 * aux scripts `*.down.sql`, qui ne font que du DDL et des SELECT.
 */
export async function withTransactionAnnulee<T>(
  client: Client,
  corps: (client: Client) => Promise<T>,
): Promise<T> {
  await client.query("BEGIN");
  await client.query("SET LOCAL statement_timeout = '30s'");
  try {
    const resultat = await corps(client);
    await client.query("ROLLBACK");
    return resultat;
  } catch (erreur) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw erreur;
  }
}

/**
 * Filet de sécurité : supprime les bases jetables restées d'une exécution
 * interrompue. Appelé au démarrage et à la fin de la campagne — jamais pendant
 * qu'un test tourne (à ce moment-là, c'est `detruire()` qui parle).
 */
export async function balayerBasesScratch(options: { modeles?: boolean } = {}): Promise<string[]> {
  const modeles = [nomModele("schema"), nomModele("baseline")];
  const restantes = (await basesScratchExistantes()).filter(
    (nom) => options.modeles === true || (nom !== modeles[0] && nom !== modeles[1]),
  );
  for (const nom of restantes) {
    try {
      await supprimerBase(nom);
    } catch (erreur) {
      console.warn(`[scratch] base jetable non supprimée : ${nom} (${(erreur as Error).message})`);
    }
  }
  return restantes;
}
