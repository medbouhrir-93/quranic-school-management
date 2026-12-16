// Exécuté avant chaque fichier de test (setupFiles) et après (afterAll).
//
// V5-6.77 — deux responsabilités, dans cet ordre :
//
//  1. ISOLATION. Chaque fichier de test d'intégration reçoit sa PROPRE base
//     PostgreSQL, clonée du schéma final (socle pré-V5 + toutes les migrations),
//     détruite ensuite — même si le fichier échoue. Plus aucun fichier ne peut
//     laisser une ligne, une contrainte ou une colonne derrière lui.
//
//     Ce n'est pas du zèle : l'installation V5-6.76 a échoué parce que
//     `finance-migration-guard.test.ts` supprimait des colonnes dans la base
//     PARTAGÉE, emportant six garde-fous financiers ; et plusieurs fichiers se
//     marchent dessus par leurs données (le lien de réunion d'une classe, une
//     famille, un compte suspendu) dès que l'ordre d'exécution change.
//
//  2. CONTRÔLE. Après le fichier, le schéma de sa base est comparé à la référence
//     `drizzle/schema-reference.json`. Une divergence fait échouer le fichier en
//     le nommant, avec la table, l'objet et sa définition. Rien n'est réparé en
//     silence : le lot précédent « réparait » la base avant chaque fichier, ce qui
//     masquait exactement le défaut qu'il fallait voir.
//
// `TEST_ISOLATION=0` rétablit la base partagée (dépannage uniquement) ; dans ce
// mode, le contrôle compare la base partagée à elle-même avant/après le fichier.
import { afterAll } from "vitest";
import { readFileSync, existsSync } from "node:fs";
import { basename, resolve } from "node:path";
import { Client } from "pg";
import {
  comparerEmpreintes,
  empreindreSchema,
  rapportDivergences,
  resumeDivergences,
  type Empreinte,
} from "./integration/schema-snapshot";
import { carteDesGaranties } from "./integration/migration-attribution";

type Worker = { __vitest_worker__?: { filepath?: string } };

const CHEMIN_FICHIER = (globalThis as Worker).__vitest_worker__?.filepath ?? "";
const RELATIF = CHEMIN_FICHIER ? CHEMIN_FICHIER.replace(process.cwd(), "").replace(/^[\\/]/, "") : "(fichier inconnu)";
const EST_INTEGRATION = /(^|[\\/])tests[\\/](integration|benchmark)[\\/]/.test(RELATIF);

const URL_INITIALE = process.env.DATABASE_URL;
const SURVEILLE = !!URL_INITIALE && /_test\b/.test(new URL(URL_INITIALE!).pathname);
const ISOLE = SURVEILLE && EST_INTEGRATION && process.env.TEST_ISOLATION !== "0";

let urlDuFichier: string | null = null;
let nomBase: string | null = null;
let detruireBase: (() => Promise<void>) | null = null;
let empreinteAvant: Empreinte | null = null;

function cheminReference(): string {
  return resolve(process.cwd(), "drizzle", "schema-reference.json");
}

async function empreinteDe(url: string): Promise<Empreinte | null> {
  const client = new Client({ connectionString: url });
  try {
    await client.connect();
  } catch {
    return null;
  }
  try {
    return await empreindreSchema(client);
  } finally {
    await client.end().catch(() => undefined);
  }
}

/** Ferme le pool applicatif éventuellement laissé par un autre fichier. */
async function fermerPoolApplicatif(): Promise<void> {
  const globalForDb = globalThis as typeof globalThis & { __arenaNextJsPostgresqlPool?: { end?: () => Promise<void> } };
  const pool = globalForDb.__arenaNextJsPostgresqlPool;
  delete globalForDb.__arenaNextJsPostgresqlPool;
  if (pool?.end) await pool.end().catch(() => undefined);
}

if (SURVEILLE) {
  if (ISOLE) {
    const slug = basename(CHEMIN_FICHIER || "fichier").replace(/\.test\.ts$/, "").slice(0, 18) || "fichier";
    try {
      const { creerBaseScratch } = await import("./integration/scratch-db");
      await fermerPoolApplicatif();
      const base = await creerBaseScratch(slug);
      urlDuFichier = base.url;
      nomBase = base.nom;
      detruireBase = base.detruire;
      empreinteAvant = await empreinteDe(base.url);
      process.env.DATABASE_URL = base.url;
    } catch (erreur) {
      // Une base jetable impossible à créer ne doit pas empêcher la campagne de
      // tourner : on retombe sur la base partagée, et on le DIT.
      console.warn(
        `[harnais] base jetable indisponible pour ${RELATIF} : ${(erreur as Error).message} — base partagée utilisée.`,
      );
      urlDuFichier = URL_INITIALE!;
      empreinteAvant = await empreinteDe(urlDuFichier);
    }
  } else if (EST_INTEGRATION) {
    empreinteAvant = await empreinteDe(URL_INITIALE!);
  }
}

afterAll(async () => {
  if (!SURVEILLE || !empreinteAvant) return;
  const url = urlDuFichier ?? URL_INITIALE!;
  const apres = await empreinteDe(url);

  let erreur: Error | null = null;
  if (apres) {
    const reference = existsSync(cheminReference())
      ? (JSON.parse(readFileSync(cheminReference(), "utf8")) as Empreinte)
      : null;
    const divergences = reference ? comparerEmpreintes(reference, apres) : comparerEmpreintes(empreinteAvant, apres);
    if (divergences.length) {
      erreur = new Error(
        [
          `[harnais] ${RELATIF} a laissé un schéma différent de celui attendu.`,
          "Un fichier de test qui touche au schéma doit travailler dans une base jetable",
          '(tests/integration/scratch-db.ts) ; la base du fichier, elle, doit rester le',
          "schéma produit par les migrations.",
          "",
          rapportDivergences(divergences, {
            fichier: RELATIF,
            // « garanti par : drizzle/0018_….sql » — lu dans les migrations, pas deviné.
            migrationCandidates: carteDesGaranties(),
          }),
          "",
          `Résumé : ${resumeDivergences(divergences)}.`,
        ].join("\n"),
      );
    }
  }

  if (detruireBase) {
    await fermerPoolApplicatif();
    await detruireBase().catch((probleme) => {
      console.warn(`[harnais] base jetable ${nomBase} non supprimée : ${(probleme as Error).message}`);
    });
  }

  if (erreur) throw erreur;
});
