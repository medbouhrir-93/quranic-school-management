import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";
import {
  nomBaseScratch,
  verifierNomScratch,
  withBaseScratch,
} from "./scratch-db";
import { comparerEmpreintes, empreindreSchema } from "./schema-snapshot";

/**
 * V5-6.77 — La non-régression qui compte.
 *
 * Le lot 6.76 a échoué parce qu'un fichier de test de migration a supprimé trois
 * colonnes dans la base PARTAGÉE : PostgreSQL a emporté les contraintes qui en
 * dépendaient, et deux suites ont échoué selon l'ordre d'exécution.
 *
 * Ce fichier démontre, exécution à l'appui :
 *   1. qu'une base jetable est bien isolée : on y détruit une contrainte, la base
 *      fonctionnelle garde la sienne ;
 *   2. que la convention de nommage refuse tout ce qui n'est pas `_scratch_…_test`
 *      (donc jamais la base d'une école) ;
 *   3. qu'aucun fichier de test hors du module d'isolation ne fait de DDL
 *      destructeur sur une base partagée ;
 *   4. que le nettoyage a lieu même quand le corps du test échoue.
 */
const URL_FONCTIONNELLE = process.env.DATABASE_URL;

async function instantaneFonctionnel() {
  const client = new Client({ connectionString: URL_FONCTIONNELLE });
  await client.connect();
  try {
    return await empreindreSchema(client);
  } finally {
    await client.end().catch(() => undefined);
  }
}

async function guardCount(url: string): Promise<number> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    const { rows } = await client.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM pg_constraint
        WHERE conname LIKE '%_cancellation_check' AND convalidated`,
    );
    return rows[0].n;
  } finally {
    await client.end().catch(() => undefined);
  }
}

describe("isolation des tests qui touchent au schéma", () => {
  it("un DDL destructeur dans une base jetable ne touche pas la base fonctionnelle", async () => {
    const avant = await instantaneFonctionnel();
    expect(await guardCount(URL_FONCTIONNELLE!)).toBe(6);

    await withBaseScratch("isolation-ddl", async (base) => {
      expect(base.nom).toMatch(/_scratch_/);
      expect(await guardCount(base.url)).toBe(6);
      // Le geste exact du fichier fautif du lot 6.76 : on retire les colonnes de
      // 0015. PostgreSQL emporte les garde-fous et les index partiels.
      await base.query(`ALTER TABLE expenses DROP COLUMN IF EXISTS status, DROP COLUMN IF EXISTS settled_at`);
      expect(await guardCount(base.url)).toBe(5);
    });

    // La base fonctionnelle n'a rien vu passer, et son empreinte est identique.
    expect(await guardCount(URL_FONCTIONNELLE!)).toBe(6);
    const apres = await instantaneFonctionnel();
    const divergences = comparerEmpreintes(avant, apres);
    expect(divergences).toEqual([]);
  });

  it("refuse un nom de base qui n'est pas une base jetable de test", () => {
    expect(() => verifierNomScratch("quranic_school")).toThrow(/_scratch_/);
    expect(() => verifierNomScratch("quranic_school_scratch_x")).toThrow(/test/);
    expect(() => verifierNomScratch("Quranic_School_scratch_x_test")).toThrow(/invalide/);
    expect(() => verifierNomScratch(nomBaseScratch("verification"))).not.toThrow();
    // Le nom produit respecte la convention ET la longueur maximale de PostgreSQL.
    const nom = nomBaseScratch("un-slug-beaucoup-trop-long-pour-postgresql-1234567890");
    expect(nom.length).toBeLessThanOrEqual(63);
    expect(nom).toMatch(/^[a-z][a-z0-9_]*_scratch_[a-z0-9_]+_test$/);
  });

  it("nettoie la base jetable même si le corps du test échoue", async () => {
    const nom = await (async () => {
      let vu = "";
      await expect(
        withBaseScratch("isolation-echec", async (base) => {
          vu = base.nom;
          await base.query("CREATE TABLE public._v677_ephemere (id int)");
          throw new Error("échec volontaire");
        }),
      ).rejects.toThrow("échec volontaire");
      return vu;
    })();

    const client = new Client({ connectionString: URL_FONCTIONNELLE });
    await client.connect();
    try {
      const { rows } = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [nom]);
      expect(rows).toHaveLength(0);
    } finally {
      await client.end().catch(() => undefined);
    }
  });

  it("tout fichier de test qui exécute du DDL destructeur passe par le module d'isolation", () => {
    // Le contrôle lit les APPELS, pas les commentaires : on ignore les lignes de
    // commentaire et les motifs d'expression régulière (qui contiennent « \\s »).
    const estDdl = (ligne: string): boolean => {
      const texte = ligne.trim();
      if (!texte || texte.startsWith("*") || texte.startsWith("//") || texte.startsWith("--")) return false;
      if (texte.includes("\\s") || texte.includes("expect(sql)") || texte.includes("toContain(")) return false;
      return /\b(DROP\s+(CONSTRAINT|COLUMN|TABLE|INDEX)|ADD\s+CONSTRAINT)\b/i.test(texte);
    };

    const dossier = resolve(process.cwd(), "tests");
    const sansIsolation: string[] = [];
    const parcourir = (chemin: string, relatif: string) => {
      for (const entree of readdirSync(chemin, { withFileTypes: true })) {
        const suivant = resolve(chemin, entree.name);
        const nomRelatif = relatif ? `${relatif}/${entree.name}` : entree.name;
        if (entree.isDirectory()) {
          parcourir(suivant, nomRelatif);
          continue;
        }
        if (!entree.name.endsWith(".test.ts")) continue;
        const source = readFileSync(suivant, "utf8");
        if (!source.split("\n").some(estDdl)) continue;
        const isole = /from "\.\.\/integration\/scratch-db"|from "\.\/scratch-db"/.test(source);
        const transactionnel = /withTransactionAnnulee/.test(source);
        if (!isole && !transactionnel) sansIsolation.push(nomRelatif);
      }
    };
    parcourir(dossier, "");

    expect(
      sansIsolation,
      "ces fichiers modifient le schéma sans base jetable : importer tests/integration/scratch-db.ts",
    ).toEqual([]);
  });
});
