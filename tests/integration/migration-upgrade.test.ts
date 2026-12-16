import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";
import { construireBase, creerBaseScratch, migrationsV5 } from "./scratch-db";
import { comparerEmpreintes, empreindreSchema, rapportDivergences, type Empreinte } from "./schema-snapshot";
import { carteDesGaranties } from "./migration-attribution";

/**
 * V5-6.77B — Mise à niveau depuis une version existante.
 *
 * Le lot précédent ne testait que l'installation neuve. Une école déjà en 6.43
 * (migrations 0001…0019) doit pouvoir monter jusqu'ici sans perdre une ligne et
 * sans terminer sur un schéma différent. Ce fichier applique les migrations par
 * PALIERS, comme le fait un client qui installe lot après lot.
 */
const DOSSIER = resolve(process.cwd(), "drizzle");
const reference = (): Empreinte =>
  JSON.parse(readFileSync(resolve(DOSSIER, "schema-reference.json"), "utf8")) as Empreinte;

async function appliquer(client: Client, fichiers: string[]): Promise<void> {
  for (const fichier of fichiers) await client.query(readFileSync(resolve(DOSSIER, fichier), "utf8"));
}

describe("mise à niveau depuis une version antérieure", () => {
  it(
    "un palier intermédiaire (0001…0019) se poursuit jusqu'au schéma de référence sans perte",
    async () => {
      const base = await creerBaseScratch("upgrade-palier", { mode: "vide" });
      const db = base.client;
      try {
        await construireBase(db, { migrations: false });
        const etudiantsAvant = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM students`);

        const toutes = migrationsV5();
        const palier = toutes.filter((f) => f.slice(0, 4) <= "0019");
        const reste = toutes.filter((f) => f.slice(0, 4) > "0019");
        expect(palier.length).toBe(19);
        expect(reste.length).toBeGreaterThan(0);

        await appliquer(db, palier);

        // À ce palier, les six garde-fous existent déjà (0018) et sont validés.
        const garde = await db.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_constraint
            WHERE conname LIKE '%_cancellation_check' AND convalidated`,
        );
        expect(garde.rows[0].n).toBe(6);

        // …et la base porte encore des écritures en attente : 0015 n'a pas été
        // défaite, 0024 doit pouvoir valider le garde-fou dessus.
        await db.query(
          `INSERT INTO expenses (category, vendor, amount, date, notes, status)
           VALUES ('Fournitures', 'UPG En attente', 900, '2026-11-02', 'x', 'due')`,
        );

        await appliquer(db, reste);

        const final = await empreindreSchema(db);
        const divergences = comparerEmpreintes(reference(), final);
        expect(
          divergences.length,
          rapportDivergences(divergences, {
            fichier: "mise à niveau 0019 → courant",
            migrationCandidates: carteDesGaranties(),
          }),
        ).toBe(0);

        const etudiantsApres = await db.query<{ n: number }>(`SELECT count(*)::int AS n FROM students`);
        expect(etudiantsApres.rows[0].n).toBe(etudiantsAvant.rows[0].n);
        const ligne = await db.query(`SELECT status FROM expenses WHERE vendor = 'UPG En attente'`);
        expect(ligne.rows[0].status).toBe("due");

        // Le garde-fou est resté actif et validé après le palier final.
        const gardeFinal = await db.query<{ n: number }>(
          `SELECT count(*)::int AS n FROM pg_constraint
            WHERE conname LIKE '%_cancellation_check' AND convalidated`,
        );
        expect(gardeFinal.rows[0].n).toBe(6);
      } finally {
        await base.detruire();
      }
    },
    180_000,
  );

  it(
    "une base montée lot par lot finit identique à l'installation neuve",
    async () => {
      const base = await creerBaseScratch("upgrade-par-lots", { mode: "vide" });
      try {
        await construireBase(base.client, { migrations: false });
        const toutes = migrationsV5();
        // Le dernier jalon n'est pas ecrit a la main : il est LISIBLE. Une liste
        // figee sur 0029 laissait 0030 hors du dernier lot, et le test comparait
        // alors une base arretee en 0029 a une installation neuve — l'echec ne
        // parlait pas de la migration manquante, il parlait de 194 objets.
        const dernier = toutes[toutes.length - 1].slice(0, 4);
        const jalons = [...new Set(["0008", "0015", "0019", "0024", "0027", "0029", dernier])];
        expect(jalons[jalons.length - 1]).toBe(dernier);
        let depart = "";
        for (const jalon of jalons) {
          const lot = toutes.filter((f) => f.slice(0, 4) > depart && f.slice(0, 4) <= jalon);
          if (!lot.length) continue;
          await appliquer(base.client, lot);
          depart = jalon;
          // Chaque palier doit laisser la base lisible : les garde-fous présents
          // doivent être validés, jamais « posés mais inactifs ».
          const { rows } = await base.client.query<{ nom: string; valide: boolean }>(
            `SELECT conname AS nom, convalidated AS valide FROM pg_constraint
              WHERE conname LIKE '%_cancellation_check'`,
          );
          for (const ligne of rows) expect(ligne.valide, `${ligne.nom} après le palier ${jalon}`).toBe(true);
        }

        const final = await empreindreSchema(base.client);
        expect(comparerEmpreintes(reference(), final)).toEqual([]);
      } finally {
        await base.detruire();
      }
    },
    180_000,
  );
});
