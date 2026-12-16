/**
 * V5-6.77B — « Quelle migration devait garantir cet objet ? »
 *
 * Le rapport de divergence doit répondre à cette question, sinon il oblige à
 * relire 27 fichiers SQL. On la lit dans les migrations elles-mêmes : chaque
 * `ALTER TABLE … ADD CONSTRAINT` et chaque `CREATE [UNIQUE] INDEX … ON` est
 * attribué au fichier qui le porte.
 *
 * C'est une attribution par NOM DE TABLE et NATURE d'objet, pas par nom de
 * contrainte : une contrainte peut être renommée sans changer de nature, et le
 * lecteur veut surtout savoir quel fichier regarder.
 */
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";

export function carteDesGaranties(dossier = resolve(process.cwd(), "drizzle")): Map<string, string> {
  const carte = new Map<string, string>();
  let fichiers: string[] = [];
  try {
    fichiers = readdirSync(dossier).filter((f) => /^\d{4}_v5_.*\.sql$/.test(f) && !f.endsWith(".down.sql")).sort();
  } catch {
    return carte;
  }

  const poser = (cle: string, fichier: string) => {
    // La dernière migration qui parle de cet objet est la plus probable.
    carte.set(cle, `drizzle/${fichier}`);
  };

  for (const fichier of fichiers) {
    const sql = readFileSync(resolve(dossier, fichier), "utf8");
    for (const trouve of sql.matchAll(/ALTER\s+TABLE\s+(?:public\.)?"?(\w+)"?[\s\S]{0,300}?ADD\s+CONSTRAINT\s+"?(\w+)"?/gi)) {
      poser(`check|${trouve[1]}`, fichier);
      poser(`unique|${trouve[1]}`, fichier);
      poser(`cle-etrangere|${trouve[1]}`, fichier);
    }
    for (const trouve of sql.matchAll(/CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?:IF\s+NOT\s+EXISTS\s+)?"?(\w+)"?\s+ON\s+(?:public\.)?"?(\w+)"?/gi)) {
      poser(`index|${trouve[2]}`, fichier);
    }
    for (const trouve of sql.matchAll(/CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?(?:public\.)?"?(\w+)"?/gi)) {
      poser(`table|${trouve[1]}`, fichier);
      poser(`colonne|${trouve[1]}`, fichier);
    }
    for (const trouve of sql.matchAll(/ALTER\s+TABLE\s+(?:public\.)?"?(\w+)"?[\s\S]{0,200}?ADD\s+COLUMN\s+(?:IF\s+NOT\s+EXISTS\s+)?"?(\w+)"?/gi)) {
      poser(`colonne|${trouve[1]}`, fichier);
    }
  }
  return carte;
}
