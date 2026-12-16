/**
 * Verifier-Connexion.js -- dit d'ou vient la connexion et si elle aboutit.
 *
 * N'affiche JAMAIS le mot de passe : seulement sa longueur et une empreinte
 * courte, qui suffit a comparer avec ce qu'on croit avoir ecrit.
 *
 *   node Verifier-Connexion.js
 */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

function empreinte(s) {
  return crypto.createHash("sha256").update(s).digest("hex").slice(0, 8).toUpperCase();
}
function decrire(url) {
  if (!url) return "(absente)";
  const { parse } = require("pg-connection-string");
  try {
    const c = parse(url);
    const pw = c.password || "";
    return `hote=${c.host} port=${c.port} base=${c.database} utilisateur=${c.user} `
      + `| mot de passe : ${pw.length} caracteres, empreinte ${empreinte(pw)}`;
  } catch (e) {
    return "URL ILLISIBLE : " + e.message;
  }
}

(async () => {
  const racine = process.cwd();
  console.log("=== 1. Le fichier .env.local");
  const chemin = path.join(racine, ".env.local");
  if (!fs.existsSync(chemin)) {
    console.log("  ABSENT : " + chemin);
  } else {
    const brut = fs.readFileSync(chemin);
    console.log("  present : " + brut.length + " octets");
    console.log("  BOM     : " + (brut[0] === 0xEF ? "oui" : "non"));
    const ligne = brut.toString("utf8").split(/\r?\n/).find((l) => l.startsWith("DATABASE_URL="));
    console.log("  ligne   : " + (ligne ? "trouvee" : "ABSENTE"));
    if (ligne) console.log("  valeurs : " + decrire(ligne.slice("DATABASE_URL=".length).trim()));
  }

  console.log("");
  console.log("=== 2. La variable d'environnement de la fenetre");
  const envUrl = process.env.DATABASE_URL;
  if (!envUrl) {
    console.log("  absente : .env.local sera utilise");
  } else {
    console.log("  PRESENTE : elle prime sur .env.local");
    console.log("  valeurs  : " + decrire(envUrl));
  }

  console.log("");
  console.log("=== 3. Les autres fichiers .env du projet");
  for (const f of [".env", ".env.production", ".env.development", ".env.test"]) {
    if (fs.existsSync(path.join(racine, f))) {
      const txt = fs.readFileSync(path.join(racine, f), "utf8");
      const l = txt.split(/\r?\n/).find((x) => x.startsWith("DATABASE_URL="));
      console.log("  " + f.padEnd(20) + (l ? decrire(l.slice("DATABASE_URL=".length).trim()) : "sans DATABASE_URL"));
    }
  }

  console.log("");
  console.log("=== 4. La connexion reelle, telle que l'application la fait");
  require("dotenv") ;
  const { loadEnvConfig } = require("@next/env");
  delete process.env.DATABASE_URL;
  loadEnvConfig(racine, false, { info() {}, error() {}, warn() {} }, true);
  const utilisee = process.env.DATABASE_URL;
  console.log("  URL retenue : " + decrire(utilisee));
  if (!utilisee) { console.log("  -> aucune URL : l'application s'arreterait sur 'DATABASE_URL is required'"); return; }

  const { Client } = require("pg");
  const client = new Client({ connectionString: utilisee });
  try {
    await client.connect();
    const r = await client.query("select version() as v, current_database() as b");
    console.log("  CONNEXION OK : " + r.rows[0].b + " -- " + String(r.rows[0].v).split(",")[0]);
  } catch (e) {
    console.log("  ECHEC : " + e.code + " " + e.message);
    if (e.code === "28P01") {
      console.log("  -> mot de passe refuse. Le fichier .env.local contient donc autre chose");
      console.log("     que le mot de passe reel, ou un autre fichier prime.");
    }
  } finally {
    await client.end().catch(() => {});
  }
})();
