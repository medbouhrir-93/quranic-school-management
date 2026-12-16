/**
 * Diagnostic de connexion — lecture seule.
 *
 * Repond a une seule question : pourquoi /api/platform/login repond
 * « Connexion indisponible. » (500) au lieu de connecter ou de refuser.
 *
 * Ce script N'ECRIT RIEN : aucun INSERT, aucune migration, aucun changement de
 * mot de passe. Il lit le schema et les comptes, et affiche des prefixes de
 * empreinte — jamais un mot de passe, jamais une empreinte entiere.
 *
 * Usage, depuis le dossier du projet (celui qui contient package.json) :
 *   node scripts/Diagnostic-Connexion.mjs
 *
 * Le script lit DATABASE_URL dans .env.local, comme l'application.
 */
import { readFileSync } from "node:fs";
import { Client } from "pg";

function envLocal(nom) {
  if (process.env[nom]) return process.env[nom];
  for (const fichier of [".env.local", ".env"]) {
    try {
      const ligne = readFileSync(fichier, "utf8")
        .split(/\r?\n/)
        .find((l) => l.trim().startsWith(nom + "="));
      if (ligne) return ligne.slice(ligne.indexOf("=") + 1).trim().replace(/^["']|["']$/g, "");
    } catch {
      /* fichier absent : on continue */
    }
  }
  return null;
}

const url = envLocal("DATABASE_URL");
if (!url) {
  console.log("ARRET : DATABASE_URL absente de .env.local et de l'environnement.");
  process.exit(2);
}

const TABLES_ATTENDUES = [
  // socle de la plateforme V3 — cree par l'installateur, PAS par les migrations
  "platform_users",
  "platform_sessions",
  "schools",
  "school_memberships",
  "school_settings",
  "migration_identity_map",
  // socle applicatif
  "users",
  "sessions",
  "staff",
  "classes",
  "students",
  "aq_users",
];

const client = new Client({ connectionString: url });

try {
  await client.connect();
} catch (erreur) {
  console.log("CONNEXION IMPOSSIBLE :", erreur.message);
  console.log("");
  console.log("La base n'est pas joignable a cette adresse. C'est la premiere cause a");
  console.log("ecarter : le service PostgreSQL est-il demarre, et le port est-il le bon ?");
  process.exit(1);
}

try {
  const { rows: [info] } = await client.query(
    "select current_database() as base, current_user as utilisateur, version() as version, inet_server_port() as port",
  );
  console.log("CONNEXION OK");
  console.log("  base        :", info.base);
  console.log("  utilisateur :", info.utilisateur);
  console.log("  port        :", info.port);
  console.log("  serveur     :", String(info.version).split(",")[0]);
  console.log("");

  console.log("TABLES");
  const absentes = [];
  for (const table of TABLES_ATTENDUES) {
    try {
      const { rows: [{ n }] } = await client.query(`select count(*)::int as n from "${table}"`);
      console.log(`  presente  ${table.padEnd(22)} ${n} ligne(s)`);
    } catch {
      console.log(`  ABSENTE   ${table}`);
      absentes.push(table);
    }
  }
  console.log("");

  // L'insertion de session est l'autre endroit qui peut rendre un 500 : si la
  // table exige une colonne que le code ne remplit pas, la connexion echoue en
  // 500 alors que le mot de passe etait bon. On nomme ces colonnes.
  if (!absentes.includes("platform_sessions")) {
    const { rows: colonnes } = await client.query(
      `select column_name, is_nullable, column_default
         from information_schema.columns
        where table_schema = 'public' and table_name = 'platform_sessions'
        order by ordinal_position`,
    );
    const rempliesParLeCode = ["token_hash", "user_id", "expires_at"];
    const exigeantes = colonnes.filter(
      (c) => c.is_nullable === "NO" && c.column_default === null && !rempliesParLeCode.includes(c.column_name),
    );
    console.log("TABLE platform_sessions");
    console.log(`  ${colonnes.length} colonne(s) ; le code remplit token_hash, user_id, expires_at.`);
    if (exigeantes.length) {
      console.log("  EXIGEES MAIS NON REMPLIES (cause probable du 500) :");
      for (const c of exigeantes) console.log(`    ${c.column_name}`);
    } else {
      console.log("  aucune colonne exigee que le code ne remplit pas.");
    }
    console.log("");
  }

  if (absentes.includes("platform_users") || absentes.includes("platform_sessions")) {
    console.log("VERDICT");
    console.log("  Les tables de la plateforme manquent dans CETTE base. La connexion passe");
    console.log("  par elles : d'ou le 500 « Connexion indisponible. ».");
    console.log("  Cause la plus probable : DATABASE_URL ne pointe pas sur la base installee");
    console.log("  par l'installateur, mais sur une base construite a partir des migrations");
    console.log("  seulement (les migrations ne creent pas ces tables-la).");
    console.log("  A faire : verifier la base nommee ci-dessus, et la corriger dans .env.local.");
  } else {
    // L'empreinte n'est jamais affichee, pas meme un prefixe : scrypt ici, en
    // 32 caracteres hexadecimaux de sel, deux-points, 128 caracteres d'empreinte.
    // Un simple booleen dit si la ligne a la forme que le code sait verifier.
    const { rows: comptes } = await client.query(
      `select email, status,
              (password_hash ~ '^[0-9a-f]{32}:[0-9a-f]{128}$') as format_ok
         from platform_users order by id limit 20`,
    );
    console.log("COMPTES DE LA PLATEFORME");
    if (!comptes.length) console.log("  aucun compte : la table est vide");
    for (const c of comptes) {
      const masque = c.email.replace(/^(.{1}).*(@.*)$/, "$1***$2");
      console.log(`  ${String(c.status).padEnd(10)} ${masque.padEnd(34)} empreinte ${c.format_ok ? "au format attendu" : "D'UN AUTRE FORMAT"}`);
    }
    console.log("");
    console.log("VERDICT");
    const actifs = comptes.filter((c) => c.status === "active");
    const malFormes = actifs.filter((c) => !c.format_ok);
    if (!actifs.length) {
      console.log("  Aucun compte actif : la connexion ne peut pas aboutir. C'est la cause.");
    } else {
      console.log(`  ${actifs.length} compte(s) actif(s).`);
      if (malFormes.length) {
        console.log(`  ${malFormes.length} d'entre eux ont une empreinte que ce code ne sait pas verifier.`);
        console.log("  Un mot de passe ecrit par un autre outil qu'un compte cree par l'application");
        console.log("  ne pourra jamais passer : il faut reinitialiser ce compte, pas le retaper.");
      }
    }
    console.log("");
    console.log("  Prochaine etape : lancer l'application, tenter la connexion, et lire la");
    console.log("  ligne « Platform login failed » dans la console du serveur — c'est la");
    console.log("  seule qui donne l'erreur exacte. Le 500 affiche au navigateur est muet");
    console.log("  par construction.");
  }
} finally {
  await client.end();
}
