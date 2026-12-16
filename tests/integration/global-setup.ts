import { readFileSync, existsSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";
import { comparerEmpreintes, empreindreSchema, rapportDivergences, resumeDivergences } from "./schema-snapshot";
import { balayerBasesScratch, infosBaseTest, preparerModeles, verifierBaseDeTravail } from "./scratch-db";
import { enregistrerMigrations } from "./migration-ledger";

/**
 * Integration harness: rebuilds a throw-away database from
 *   1. a pre-V5 baseline dump (BASELINE_SQL, produced from the real database),
 *   2. every drizzle/000*_v5_*.sql migration, in order (the code under test).
 *
 * Never points at the production database: the name must end with "_test".
 */
export const TEST_DATABASE = "arena_v5_test";

function split(url: string) {
  const parsed = new URL(url);
  return {
    host: parsed.hostname,
    port: Number(parsed.port || 5432),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.replace(/^\//, ""),
  };
}

export default async function setup() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is required for integration tests");
  const conn = split(url);
  if (!/_test$/.test(conn.database)) {
    throw new Error(`Refusing to run destructive integration setup against "${conn.database}" (must end with _test)`);
  }

  const admin = new Client({ ...conn, database: "postgres" });
  await admin.connect();
  await admin.query(`DROP DATABASE IF EXISTS "${conn.database}" WITH (FORCE)`);
  await admin.query(`CREATE DATABASE "${conn.database}"`);
  await admin.end();

  const db = new Client({ ...conn, database: conn.database });
  await db.connect();

  const baselinePath = process.env.BASELINE_SQL
    ? resolve(process.env.BASELINE_SQL)
    : resolve(process.cwd(), "../baseline/drizzle/0000_baseline.sql");
  if (!existsSync(baselinePath)) {
    throw new Error(
      `Pre-V5 baseline not found at ${baselinePath}. Generate it from your own database with ` +
        `"pg_dump --schema-only" and point BASELINE_SQL at it (see docs/V5-TESTING.md).`,
    );
  }
  await db.query(readFileSync(baselinePath, "utf8"));

  // Apply every V5 migration in order, exactly like the installer does.
  // `_up` files only: *.down.sql is the rollback and must never run here.
  const migrations = readdirSync(resolve(process.cwd(), "drizzle"))
    .filter((file) => /^\d{4}_v5_.*\.sql$/.test(file) && !file.endsWith(".down.sql"))
    .sort();
  if (!migrations.length) throw new Error("No V5 migration found in drizzle/");

  // La règle héritée « un remplacement actif par groupe et par remplaçant »
  // n'a pas sa place dans la base de test : le modèle est celui des fenêtres,
  // et 0008 la supprime. On vérifie donc APRÈS CHAQUE migration, pour pouvoir
  // nommer le fichier fautif au lieu de laisser un test échouer sans cause.
  let previous: string[] = await legacyUniqueNames(db);
  let introducedBy = "";
  for (const file of migrations) {
    await db.query(readFileSync(resolve(process.cwd(), "drizzle", file), "utf8"));
    const now = await legacyUniqueNames(db);
    if (now.some((name) => !previous.includes(name))) introducedBy = file;
    previous = now;
  }

  // V5-6.80 (P0-03) — ce que le harnais vient d'exécuter est consigné dans le
  // journal (`schema_migrations`, créé par 0029). C'est la seule preuve de force
  // `execution` : le registre n'a pas besoin qu'on lui fasse confiance, il a été
  // écrit par le moteur lui-même, fichier par fichier.
  const consignees = await enregistrerMigrations(db, migrations);
  if (consignees) console.info(`[harness] journal des migrations : ${consignees} ligne(s) enregistrée(s).`);

  // V5-6.77 — plus de réparation silencieuse.
  //
  // Avant ce lot, le harnais retirait ici la règle héritée et se déclarait propre.
  // Cela masquait un vrai défaut : une migration qui n'enlève pas la règle qu'elle
  // devait enlever doit être vue, pas contournée. Si une règle héritée survit à
  // toutes les migrations, la campagne s'arrête en nommant le fichier fautif.
  if (previous.length) {
    await db.end();
    throw new Error(
      `[harness] règle(s) d'unicité héritée(s) survivante(s) après toutes les migrations : ${previous.join(", ")}. ` +
        (introducedBy
          ? `Réintroduite(s) par drizzle/${introducedBy}.`
          : "Présente(s) dans le socle pré-V5 : vérifier le dump (BASELINE_SQL)."),
    );
  }

  // ── Référence du schéma attendu ───────────────────────────────────────────
  // L'empreinte de la base fraîchement migrée EST la définition du schéma déployé.
  // Elle est enregistrée dans `drizzle/schema-reference.json` et comparée à chaque
  // campagne : une migration qui ajoute, retire ou modifie un objet sans que la
  // référence soit mise à jour fait échouer la campagne, en nommant l'objet.
  const empreinte = await empreindreSchema(db);
  const referencePath = resolve(process.cwd(), "drizzle", "schema-reference.json");
  const reference = existsSync(referencePath)
    ? (JSON.parse(readFileSync(referencePath, "utf8")) as typeof empreinte)
    : null;

  if (process.env.UPDATE_SCHEMA_REFERENCE === "1" || !reference) {
    writeFileSync(referencePath, `${JSON.stringify(empreinte, null, 2)}\n`);
    console.warn(
      `[harness] référence de schéma ${reference ? "mise à jour" : "créée"} : ` +
        `drizzle/schema-reference.json (${empreinte.objets.length} objets).`,
    );
  } else {
    const divergences = comparerEmpreintes(reference, empreinte);
    if (divergences.length) {
      await db.end();
      throw new Error(
        [
          "[harness] le schéma produit par les migrations diffère de drizzle/schema-reference.json.",
          "La référence est la définition du schéma déployé : une divergence est soit une",
          "migration incomplète, soit une référence périmée (UPDATE_SCHEMA_REFERENCE=1 pour",
          "l'accepter sciemment).",
          rapportDivergences(divergences, { fichier: "drizzle/schema-reference.json" }),
          `Résumé : ${resumeDivergences(divergences)}.`,
        ].join("\n"),
      );
    }
  }

  await db.end();

  // ── Bases jetables ────────────────────────────────────────────────────────
  // Le balayage supprime ce qu'une campagne interrompue a laissé (le nettoyage
  // doit fonctionner même quand un test échoue). Les modèles sont reconstruits à
  // partir des mêmes fichiers : les bases jetables des tests ont donc le schéma
  // final attendu, pas un schéma approximatif.
  const restantes = await balayerBasesScratch();
  if (restantes.length) {
    console.warn(`[harness] ${restantes.length} base(s) jetable(s) d'une exécution précédente supprimée(s).`);
  }
  await preparerModeles();
  const infos = infosBaseTest();
  verifierBaseDeTravail(infos.database);
}

/**
 * Objets UNIQUE sur `teacher_replacements` qui portent sur (groupe, remplaçant)
 * SANS borne temporelle : ce sont eux qui interdisent une deuxième fenêtre
 * légitime. On les trouve quel que soit leur nom, leur schéma, leurs colonnes
 * supplémentaires ou leur forme (index autonome ou contrainte).
 */
async function legacyUniqueNames(db: Client): Promise<string[]> {
  const { rows } = await db.query(
    `SELECT c.relname AS name
       FROM pg_index i
       JOIN pg_class c ON c.oid = i.indexrelid
       JOIN pg_class t ON t.oid = i.indrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE t.relname = 'teacher_replacements'
        AND t.relkind IN ('r', 'p')
        AND n.nspname NOT IN ('pg_catalog', 'information_schema')
        AND i.indisunique
        AND i.indisprimary = false
        AND (SELECT array_agg(a.attname::text)
               FROM unnest(i.indkey::int2[]) WITH ORDINALITY AS k(attnum, ord)
               JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
              WHERE k.attnum > 0 AND k.ord <= i.indnkeyatts) @> ARRAY['group_id', 'substitute_user_id']::text[]
        AND NOT ((SELECT array_agg(a.attname::text)
                    FROM unnest(i.indkey::int2[]) WITH ORDINALITY AS k(attnum, ord)
                    JOIN pg_attribute a ON a.attrelid = i.indrelid AND a.attnum = k.attnum
                   WHERE k.attnum > 0 AND k.ord <= i.indnkeyatts) @> ARRAY['starts_at', 'ends_at']::text[])`,
  );
  return rows.map((row: { name: string }) => row.name);
}
