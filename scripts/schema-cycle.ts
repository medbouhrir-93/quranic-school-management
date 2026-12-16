/**
 * V5-6.77 — Cycle de vie complet du schéma, en ligne de commande.
 *
 *   npx tsx scripts/schema-cycle.ts [--rapport chemin.txt] [--base nom_test]
 *
 * Enchaîne, dans une base jetable :
 *   1. socle pré-V5 ........................ empreinte A
 *   2. toutes les migrations ............... empreinte B  (comparée à la référence)
 *   3. tous les `*.down.sql`, à l'envers ... empreinte C  (comparée à A)
 *   4. réinstallation des migrations ....... empreinte D  (comparée à B)
 *
 * Un code de sortie 0 ne veut pas dire « tout va bien » : c'est le RAPPORT qui le
 * dit. Il nomme les objets que le retour arrière laisse en place (migrations DOWN
 * volontairement sans effet), les objets historiques qu'il aurait détruits, et
 * les écarts entre l'installation neuve et la réinstallation.
 */
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { Client } from "pg";
import { comparerEmpreintes, empreindreSchema, rapportDivergences, resumeDivergences, type Empreinte } from "../tests/integration/schema-snapshot";
import { construireBase, creerBaseScratch, migrationsV5 } from "../tests/integration/scratch-db";
import { enregistrerMigrations } from "../tests/integration/migration-ledger";

const DOSSIER = resolve(process.cwd(), "drizzle");

function lireReference(): Empreinte | null {
  try {
    return JSON.parse(readFileSync(resolve(DOSSIER, "schema-reference.json"), "utf8")) as Empreinte;
  } catch {
    return null;
  }
}

async function appliquerTout(client: Client): Promise<void> {
  const fichiers = migrationsV5();
  for (const fichier of fichiers) await client.query(readFileSync(resolve(DOSSIER, fichier), "utf8"));
  // V5-6.80 (P0-03) — le cycle de vie écrit dans le journal, comme le harnais.
  await enregistrerMigrations(client, fichiers);
}

async function retourArriere(client: Client): Promise<string[]> {
  const fichiers = readdirSync(DOSSIER)
    .filter((f) => /^\d{4}_v5_.*\.down\.sql$/.test(f))
    .sort()
    .reverse();
  const faits: string[] = [];
  for (const fichier of fichiers) {
    const sql = readFileSync(resolve(DOSSIER, fichier), "utf8");
    await client.query("BEGIN");
    try {
      await client.query("SET LOCAL my.allow_data_loss = '1'");
      await client.query("SET LOCAL v5.force_down = 'oui'");
      await client.query(sql);
      await client.query("COMMIT");
      faits.push(fichier);
    } catch (erreur) {
      await client.query("ROLLBACK").catch(() => undefined);
      faits.push(`${fichier} — REFUS : ${(erreur as Error).message.split("\n")[0]}`);
    }
  }
  return faits;
}

async function main(): Promise<number> {
  const base = await creerBaseScratch("cycle-cli", { mode: "vide" });
  const lignes: string[] = [];
  const dire = (texte = "") => {
    lignes.push(texte);
    console.log(texte);
  };

  try {
    await construireBase(base.client, { migrations: false });
    const A = await empreindreSchema(base.client);
    dire(`1. socle pré-V5 : ${A.objets.length} objets`);

    await appliquerTout(base.client);
    const B = await empreindreSchema(base.client);
    dire(`2. après migrations : ${B.objets.length} objets (+${B.objets.length - A.objets.length})`);

    const reference = lireReference();
    if (reference) {
      const ecarts = comparerEmpreintes(reference, B);
      dire(
        ecarts.length
          ? `   ⚠ installation neuve ≠ référence (${resumeDivergences(ecarts)})\n${rapportDivergences(ecarts)}`
          : "   ✓ installation neuve conforme à drizzle/schema-reference.json",
      );
    } else {
      dire("   (aucune référence enregistrée)");
    }

    const faits = await retourArriere(base.client);
    const C = await empreindreSchema(base.client);
    dire(`3. après retour arrière complet (${faits.length} scripts) : ${C.objets.length} objets`);
    for (const ligne of faits.filter((f) => f.includes("REFUS"))) dire(`   ⚠ ${ligne}`);

    const restants = comparerEmpreintes(A, C);
    const perdus = restants.filter((d) => d.sens === "manquant-apres");
    const laisses = restants.filter((d) => d.sens === "apparu-apres");
    dire(`   objets historiques perdus : ${perdus.length}`);
    if (perdus.length) dire(rapportDivergences(perdus));
    dire(`   objets V5 encore présents (retours arrière volontairement sans effet) : ${laisses.length}`);
    if (laisses.length) {
      const parNature = new Map<string, number>();
      for (const l of laisses) parNature.set(l.nature, (parNature.get(l.nature) ?? 0) + 1);
      dire(`   ${[...parNature.entries()].map(([n, c]) => `${c} ${n}`).join(", ")}`);
      for (const l of laisses.slice(0, 40)) dire(`     · ${l.nature} ${l.table}${l.nom ? ` « ${l.nom} »` : ""}`);
      if (laisses.length > 40) dire(`     … et ${laisses.length - 40} autres.`);
    }

    await appliquerTout(base.client);
    const D = await empreindreSchema(base.client);
    const ecartsReinstallation = comparerEmpreintes(B, D);
    dire(`4. réinstallation : ${D.objets.length} objets`);
    dire(
      ecartsReinstallation.length
        ? `   ⚠ réinstallation ≠ installation neuve (${resumeDivergences(ecartsReinstallation)})\n${rapportDivergences(ecartsReinstallation)}`
        : "   ✓ réinstallation identique à l'installation neuve",
    );

    const chemin = process.argv.indexOf("--rapport");
    if (chemin >= 0 && process.argv[chemin + 1]) {
      writeFileSync(resolve(process.argv[chemin + 1]), `${lignes.join("\n")}\n`);
    }
    return perdus.length || ecartsReinstallation.length ? 1 : 0;
  } finally {
    await base.detruire();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((erreur) => {
    console.error(erreur);
    process.exit(2);
  });
