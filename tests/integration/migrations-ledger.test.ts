import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";
import { construireBase, creerBaseScratch } from "./scratch-db";
import { enregistrerMigrations, journalDisponible, lireJournal } from "./migration-ledger";

/**
 * V5-6.80 (P0-03) — Le journal des migrations dit la vérité, même quand elle
 * dérange.
 *
 * Le constat de départ : `information_schema.tables` ne rendait **aucune** ligne
 * pour `schema_migrations`, `migrations`, `__drizzle_migrations` ni
 * `drizzle_migrations`. La base ne se souvenait pas de ce qu'on lui avait
 * appliqué, et c'est ainsi que Ahl Al-Quran est tombé en panne sur une colonne
 * absente.
 *
 * Le danger d'un registre, c'est qu'il MENTE : une table remplie de lignes
 * optimistes est pire que pas de table du tout, parce qu'elle fait cesser la
 * recherche. Ces tests vérifient donc quatre choses, dans cet ordre :
 *
 *   1. le registre existe et porte une ligne par fichier — pas une de moins ;
 *   2. une exécution réelle s'y inscrit avec la preuve maximale, et une
 *      déclaration ne peut pas se faire passer pour une exécution (contrainte) ;
 *   3. sur une base ARRÊTÉE en 0024 — la situation réelle du 6.76 — le registre
 *      montre le trou au lieu de le combler : `0025`, `0026` et `0027` n'ont pas
 *      de ligne ;
 *   4. les fichiers qui ne créent aucun objet constatable restent marqués
 *      « déclaration », donc non vérifiés.
 */
const DOSSIER = resolve(process.cwd(), "drizzle");

function fichiers(): string[] {
  return readdirSync(DOSSIER)
    .filter((f) => /^\d{4}_v5_.*\.sql$/.test(f) && !f.endsWith(".down.sql"))
    .sort();
}

async function appliquer(client: Client, liste: string[]): Promise<void> {
  for (const fichier of liste) await client.query(readFileSync(resolve(DOSSIER, fichier), "utf8"));
}

describe("journal des migrations", () => {
  it("existe dans une base complète, avec une ligne par fichier du dépôt", async () => {
    const base = await creerBaseScratch("journal-complet", { mode: "vide" });
    try {
      await construireBase(base.client, { migrations: false });
      // Sur le socle seul, le registre n'existe pas encore : c'est 0029 qui le
      // crée, et c'est ce que le test vérifie dans l'ordre de la migration.
      expect(await journalDisponible(base.client), "avant 0029").toBe(false);

      const liste = fichiers();
      await appliquer(base.client, liste);
      expect(await journalDisponible(base.client), "après 0029").toBe(true);
      await enregistrerMigrations(base.client, liste);

      const journal = await lireJournal(base.client);
      const versions = journal.map((l) => l.version);
      expect(new Set(versions).size, "aucun doublon").toBe(versions.length);
      expect(versions.sort()).toEqual(liste.sort());

      // Le numéro est calculé depuis le nom : il ne peut pas le contredire.
      for (const ligne of journal) {
        expect(ligne.numero).toBe(Number(ligne.version.slice(0, 4)));
      }
    } finally {
      await base.detruire();
    }
  }, 120_000);

  it("distingue une exécution constatée d'une simple déclaration", async () => {
    const base = await creerBaseScratch("journal-preuves", { mode: "vide" });
    try {
      await construireBase(base.client, { migrations: false });
      const liste = fichiers();
      await appliquer(base.client, liste);
      const enregistrees = await enregistrerMigrations(base.client, liste);
      expect(enregistrees, "les fichiers exécutés sont consignés").toBeGreaterThan(0);

      const parVersion = new Map((await lireJournal(base.client)).map((l) => [l.version, l]));
      for (const version of liste) {
        const ligne = parVersion.get(version);
        expect(ligne, `${version} doit être au journal`).toBeTruthy();
        expect(ligne!.preuve, `${version}`).toBe("execution");
        expect(ligne!.source, `${version}`).toBe("executeur");
        expect(ligne!.verifie, `${version}`).toBe(true);
      }

      // La contrainte du schéma refuse une déclaration qui se dirait vérifiée.
      await expect(
        base.client.query(
          `INSERT INTO schema_migrations (version, nom, source, preuve, verifie)
           VALUES ('0099_v5_mensonge.sql', '0099', 'rattrapage-0029', 'declaration', true)`,
        ),
      ).rejects.toThrow(/schema_migrations_verifie_check/);
    } finally {
      await base.detruire();
    }
  }, 120_000);

  it("montre le trou d'une base arrêtée en 0024 au lieu de le combler", async () => {
    const base = await creerBaseScratch("journal-0024", { mode: "vide" });
    try {
      await construireBase(base.client, { migrations: false });
      const liste = fichiers();
      // Une base réelle du 6.76 : tout jusqu'à 0024, puis le registre. 0025,
      // 0026 et 0027 n'ont jamais été appliquées.
      await appliquer(base.client, liste.filter((f) => f.slice(0, 4) <= "0024"));
      await appliquer(base.client, liste.filter((f) => f.slice(0, 4) === "0029"));

      const versions = (await lireJournal(base.client)).map((l) => l.version);
      expect(versions, "le registre existe").toContain("0029_v5_migrations_ledger.sql");
      expect(versions, "0001 est constatée par sa table").toContain("0001_v5_school_management.sql");
      expect(versions, "0015 est constatée par sa colonne").toContain("0015_v5_finance_entry_status.sql");

      // Le cœur du lot : les tables `family*` n'existent pas, donc leurs
      // migrations ne sont PAS inscrites. Une ligne « déclaration » ne suffit
      // pas à les faire paraître appliquées : elles créent des objets, et ces
      // objets sont absents.
      expect(versions, "0025 ne doit pas apparaître").not.toContain("0025_v5_identity_state.sql");
      expect(versions, "0026 ne doit pas apparaître").not.toContain("0026_v5_families.sql");
      expect(versions, "0027 ne doit pas apparaître").not.toContain("0027_v5_family_billing.sql");

      // Et la base dit elle-même ce qui manque : `families` est absente.
      const { rows } = await base.client.query<{ t: string | null }>(
        `select to_regclass('public.families')::text as t`,
      );
      expect(rows[0].t).toBeNull();

      // Rejouer 0029 ne change rien : le registre est un constat, pas un compteur.
      const avant = (await lireJournal(base.client)).length;
      await appliquer(base.client, liste.filter((f) => f.slice(0, 4) === "0029"));
      expect((await lireJournal(base.client)).length, "idempotence du rattrapage").toBe(avant);
    } finally {
      await base.detruire();
    }
  }, 120_000);

  it("laisse « déclarés » les fichiers qui ne créent aucun objet constatable", async () => {
    const base = await creerBaseScratch("journal-declarations", { mode: "vide" });
    try {
      await construireBase(base.client, { migrations: false });
      const liste = fichiers();
      // Uniquement le registre, sur une base au socle : les migrations de
      // reprise de contraintes n'ont alors aucun témoin — elles ne peuvent être
      // que déclarées, et le registre doit le dire.
      await appliquer(base.client, liste.filter((f) => f.slice(0, 4) === "0029"));

      const journal = await lireJournal(base.client);
      const parVersion = new Map(journal.map((l) => [l.version, l]));

      for (const version of ["0018_v5_finance_cancellation.sql", "0021_v5_cancellation_guard_strict.sql"]) {
        const ligne = parVersion.get(version);
        expect(ligne, `${version} est déclarée`).toBeTruthy();
        expect(ligne!.preuve, `${version}`).toBe("declaration");
        expect(ligne!.verifie, `${version} n'est pas vérifiée`).toBe(false);
      }

      // Les migrations dont le témoin est absent, elles, ne sont PAS inscrites :
      // sur le socle, `teacher_replacements` n'existe pas, donc 0001 n'a rien à
      // déclarer — le registre n'est pas timide, il est précis.
      expect(parVersion.get("0001_v5_school_management.sql"), "0001 sans témoin → aucune ligne").toBeUndefined();
      // Et il n'a jamais promu en « vérifié » ce qu'il n'a pu que déclarer :
      // toute ligne vérifiée s'appuie sur une preuve nommée.
      for (const ligne of journal.filter((l) => l.verifie)) {
        expect(["execution", "objet"], `${ligne.version}`).toContain(ligne.preuve);
      }
    } finally {
      await base.detruire();
    }
  }, 120_000);
});
