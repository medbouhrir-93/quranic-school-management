/* eslint-disable @typescript-eslint/no-require-imports -- CLI CommonJS execute par node, pas un module du bundle client */
// V5-6.76 — schema réel : constat, rattrapage, retour arrière. Sans psql.
//  MODE : "check" (lecture seule) | "repair" | "down"
const fs = require("fs");
const path = require("path");
const dotenv = require("dotenv");
const { Client } = require("pg");

const MODE = "check";
const PROJET = process.cwd();
const ARCHIVES = process.env.ARCHIVES || "C:\\Projects\\Quranic-School-Archives";
const ENV_FILE = process.env.ENV_FILE || path.join(PROJET, ".env.local");

dotenv.config({ path: ENV_FILE, override: true });

const ATTENDUS = {
  users: ["status", "session_version", "last_login_at", "suspended_at", "suspended_reason"],
  aq_users: ["session_version", "last_login_at", "suspended_at"],
};
const TABLES = ["families", "family_guardians", "family_guardian_students", "family_discount_rules", "family_adjustments", "family_merges"];
const REQUETE = `select "id","name","email","password_hash","role","phone","notes","can_manage_halaqas","status","language","session_version","last_login_at","suspended_at","created_at" from "aq_users" limit 1`;
const MIGRATIONS = ["0025_v5_identity_state.sql", "0026_v5_families.sql", "0027_v5_family_billing.sql"];
const DOWNS = ["0027_v5_family_billing.down.sql", "0026_v5_families.down.sql", "0025_v5_identity_state.down.sql"];

async function colonnes(client, table) {
  const { rows } = await client.query(
    "select column_name from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position",
    [table],
  );
  return rows.map((r) => r.column_name);
}
async function tableExiste(client, table) {
  const { rows } = await client.query(
    "select count(*)::int as n from information_schema.tables where table_schema='public' and table_name=$1",
    [table],
  );
  return rows[0].n === 1;
}

async function etat(client, titre) {
  console.log(`\n=== ${titre} ===`);
  const id = await client.query(
    "select current_database() as base, current_user as utilisateur, coalesce(host(inet_server_addr()),'local') as hote, coalesce(inet_server_port()::text,'?') as port",
  );
  console.log(`  base : ${id.rows[0].base} sur ${id.rows[0].hote}:${id.rows[0].port} (${id.rows[0].utilisateur})`);

  let manque = 0;
  let sansTable = 0;
  for (const [table, attendues] of Object.entries(ATTENDUS)) {
    const presentes = await colonnes(client, table);
    for (const c of attendues) {
      if (presentes.includes(c)) console.log(`  OK      ${table}.${c}`);
      else { console.log(`  MANQUE  ${table}.${c}`); manque += 1; }
    }
  }
  for (const t of TABLES) {
    if (await tableExiste(client, t)) console.log(`  OK      table ${t}`);
    else { console.log(`  MANQUE  table ${t}`); sansTable += 1; }
  }
  if ((await colonnes(client, "students")).includes("family_id")) console.log("  OK      students.family_id");
  else { console.log("  MANQUE  students.family_id"); sansTable += 1; }

  const garde = await client.query("select count(*)::int as n from pg_constraint where conname like '%_cancellation_check' and convalidated");
  console.log(`  garde-fous financiers validés : ${garde.rows[0].n} (attendu 6)`);

  let requeteOk = true;
  try { await client.query(REQUETE); console.log("  OK      lecture complète de aq_users"); }
  catch (e) { requeteOk = false; console.log(`  KO      lecture complète de aq_users : ${e.message}`); }

  return { manque, sansTable, requeteOk, garde: garde.rows[0].n };
}

async function sauvegarde(client) {
  const horodatage = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
  const dossier = path.join(ARCHIVES, `backup-676-${horodatage}`);
  fs.mkdirSync(dossier, { recursive: true });

  const { rows: tables } = await client.query(
    "select t.table_name, pg_total_relation_size(('public.' || quote_ident(t.table_name))::regclass) as octets " +
      "from information_schema.tables t where t.table_schema='public' and t.table_type='BASE TABLE' order by t.table_name",
  );
  const LIMITE = 50 * 1024 * 1024; // au-delà, la table est signalée mais non copiée
  let lignes = 0;
  const schema = {};
  const ignorees = [];
  for (const { table_name, octets } of tables) {
    if (Number(octets) > LIMITE) { ignorees.push(`${table_name} (${Math.round(Number(octets) / 1048576)} Mo)`); continue; }
    const cols = await colonnes(client, table_name);
    schema[table_name] = cols;
    const { rows } = await client.query(`select * from "${table_name}"`);
    fs.writeFileSync(path.join(dossier, `${table_name}.json`), JSON.stringify(rows));
    lignes += rows.length;
  }
  fs.writeFileSync(path.join(dossier, "_schema.json"), JSON.stringify(schema, null, 2));
  const contraintes = await client.query(
    "select conrelid::regclass::text as table, conname, pg_get_constraintdef(oid) as definition from pg_constraint where connamespace='public'::regnamespace order by 1,2",
  );
  fs.writeFileSync(path.join(dossier, "_contraintes.json"), JSON.stringify(contraintes.rows, null, 2));
  fs.writeFileSync(path.join(dossier, "_avertissements.txt"), ignorees.length ? ignorees.join("\n") : "aucune");
  console.log(`  ${tables.length - ignorees.length} table(s), ${lignes} ligne(s) sauvegardées dans ${dossier}`);
  if (ignorees.length) console.log(`  non copiées (volumineuses, hors périmètre 0025-0027) : ${ignorees.join(", ")}`);
  return dossier;
}

function lireMigration(nom) {
  const fichier = path.join(PROJET, "drizzle", nom);
  if (!fs.existsSync(fichier)) throw new Error(`fichier introuvable : ${fichier}`);
  const brut = fs.readFileSync(fichier, "utf8");
  if (/^\s*\\[a-z]/im.test(brut)) throw new Error(`${nom} contient une méta-commande psql : exécution par node impossible.`);
  return brut;
}

async function main() {
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  client.on("notice", (n) => { if (n.message) console.log(`  · ${n.message}`); });

  try {
    const avant = await etat(client, "ÉTAT AVANT");

    if (MODE === "check") {
      const aFaire = [];
      if (avant.manque > 0) aFaire.push(MIGRATIONS[0]);
      if (avant.sansTable > 0) aFaire.push(MIGRATIONS[1], MIGRATIONS[2]);
      console.log(`\n=== VERDICT ===`);
      if (!aFaire.length && avant.requeteOk) { console.log("  schéma à jour : rien à faire"); return 0; }
      console.log(`  migrations à appliquer : ${aFaire.join(", ") || "(aucune : voir la requête)"}`);
      console.log(`  lecture seule. Pour appliquer : MODE = "repair" en haut du script, puis relancer.`);
      return avant.garde === 6 ? 0 : 1;
    }

    if (MODE === "down") {
      console.log(`\n=== SAUVEGARDE AVANT RETOUR ARRIÈRE ===`);
      await sauvegarde(client);
      await client.query("begin");
      try {
        for (const nom of DOWNS) {
          await client.query(lireMigration(nom));
          console.log(`  OK ${nom}`);
        }
        await client.query("commit");
      } catch (e) {
        await client.query("rollback");
        console.log(`  ÉCHEC : ${e.message} — rien n'a été changé (transaction annulée)`);
        return 1;
      }
      await etat(client, "ÉTAT APRÈS RETOUR ARRIÈRE");
      return 0;
    }

    console.log(`\n=== SAUVEGARDE ===`);
    const dossier = await sauvegarde(client);

    console.log(`\n=== MIGRATIONS (une seule transaction) ===`);
    const aAppliquer = [];
    if (avant.manque > 0) aAppliquer.push(MIGRATIONS[0]);
    if (avant.sansTable > 0) aAppliquer.push(MIGRATIONS[1], MIGRATIONS[2]);
    if (!aAppliquer.length) { console.log("  rien à appliquer"); return 0; }

    await client.query("begin");
    try {
      for (const nom of aAppliquer) {
        await client.query(lireMigration(nom));
        console.log(`  OK ${nom}`);
      }
      await client.query("commit");
      console.log("  transaction validée");
    } catch (e) {
      await client.query("rollback");
      console.log(`  ÉCHEC ${e.message}`);
      console.log(`  La base est intacte : tout a été annulé. Sauvegarde : ${dossier}`);
      return 1;
    }

    const apres = await etat(client, "ÉTAT APRÈS");
    const bon = apres.manque === 0 && apres.sansTable === 0 && apres.requeteOk && apres.garde === 6;
    console.log(`\n=== VERDICT ===`);
    console.log(bon ? "  schéma rattrapé. Redémarrer l'application (npm run build ; npm run start)." : "  rattrapage incomplet : ne pas continuer, envoyer cette sortie.");
    return bon ? 0 : 1;
  } finally {
    await client.end();
  }
}

main()
  .then((code) => { process.exitCode = code; })
  .catch((e) => { console.error(`\nERREUR : ${e.message}`); process.exitCode = 1; });
