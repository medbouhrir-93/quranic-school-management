/**
 * V5-6.77 — Empreinte normalisée du schéma PostgreSQL, et comparaison.
 *
 * Pourquoi ce fichier existe
 * --------------------------
 * Les lots 6.18, 6.21, 6.22 et 6.24 ont chacun « réparé » le garde-fou
 * d'annulation parce qu'un test le constatait absent. Aucun n'a pu dire QUI
 * l'avait supprimé : la suite de tests ne mesurait pas le schéma, elle mesurait
 * des effets. Ce module mesure le schéma lui-même.
 *
 * Ce qui est comparé : tables, colonnes (type, NOT NULL, défaut, identité,
 * colonne générée), contraintes CHECK / UNIQUE / PK / FK (avec leur état de
 * validation), index (simples, uniques, partiels, invalides), triggers,
 * activation de RLS et politiques.
 *
 * Ce qui n'est PAS comparé : les identifiants internes (oid, xmin, numéro
 * d'attribut, nom du fichier de table), les statistiques, les droits, la
 * propriété. Deux bases issues des mêmes migrations doivent produire la même
 * empreinte ; c'est exactement le test que les lots précédents ne faisaient pas.
 *
 * Les définitions sont normalisées (espaces, `public.`, suffixe `NOT VALID`
 * sorti de la définition pour devenir un drapeau) et les objets sont
 * identifiés par leur DÉFINITION, pas par leur nom : une contrainte renommée
 * mais identique n'est pas une divergence, une contrainte au bon nom mais à la
 * mauvaise règle en est une.
 */

import type { Client } from "pg";

export const SCHEMAS_IGNORES = ["pg_catalog", "information_schema", "pg_toast"];

export type NatureObjet =
  | "table"
  | "colonne"
  | "check"
  | "unique"
  | "cle-primaire"
  | "cle-etrangere"
  | "exclusion"
  | "index"
  | "trigger"
  | "rls"
  | "politique";

export type ObjetSchema = {
  /** Identité stable : nature + table + définition normalisée. */
  cle: string;
  nature: NatureObjet;
  table: string;
  /** Nom tel que PostgreSQL le donne (utile au rapport, pas à la comparaison). */
  nom: string | null;
  definition: string;
};

export type Empreinte = {
  version: 1;
  genere_le: string;
  objets: ObjetSchema[];
};

export type Divergence = {
  nature: NatureObjet;
  table: string;
  nom: string | null;
  /** Ce qui a changé : objet disparu, apparu, ou définition remplacée. */
  sens: "manquant-apres" | "apparu-apres" | "modifie";
  avant: string | null;
  apres: string | null;
  cle: string;
};

/** Réduit une définition SQL à sa forme comparable. */
export function normaliser(definition: string): string {
  let texte = definition
    .replace(/::(text|character varying|bpchar|integer|bigint|date|timestamp(?: with time zone)?|numeric)\b/gi, "")
    .replace(/\bpublic\./g, "")
    .replace(/\s+NOT VALID\s*$/i, "")
    .replace(/\s+/g, " ")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .replace(/;\s*$/, "")
    .trim();
  // Les parenthèses de la forme `((a) AND (b))` ajoutées par le déparseur
  // varient selon la façon dont la contrainte a été écrite à l'origine.
  texte = simplifierParentheses(texte);
  return texte;
}

/** Retire les parenthèses redondantes, sans toucher à celles qui portent un sens. */
function simplifierParentheses(texte: string): string {
  const utile = (s: string) => {
    if (!s.startsWith("(") || !s.endsWith(")")) return false;
    let profondeur = 0;
    for (let i = 0; i < s.length; i += 1) {
      if (s[i] === "(") profondeur += 1;
      else if (s[i] === ")") {
        profondeur -= 1;
        if (profondeur === 0 && i < s.length - 1) return false;
      }
    }
    return profondeur === 0;
  };
  let courant = texte;
  // Une seule couche à la fois : `((a) AND (b))` -> `(a) AND (b)`, et ainsi de suite.
  if (utile(courant)) courant = courant.slice(1, -1).trim();
  return courant;
}

/** Retire le nom d'index de `CREATE [UNIQUE] INDEX nom ON table ...`. */
function normaliserIndex(definition: string): string {
  const sansNom = definition.replace(/^CREATE\s+(UNIQUE\s+)?INDEX\s+\S+\s+ON\s+/i, (m, unique: string | undefined) =>
    `CREATE ${unique ? "UNIQUE " : ""}INDEX ON `,
  );
  return normaliser(sansNom.replace(/^CREATE\s+INDEX\s+/i, "CREATE INDEX ON ").replace(/\sON\sON\s/, " ON "));
}

function ajouter(
  objets: ObjetSchema[],
  nature: NatureObjet,
  table: string,
  nom: string | null,
  definition: string,
  drapeaux = "",
): void {
  const corps = normaliser(definition) + (drapeaux ? ` [${drapeaux}]` : "");
  objets.push({ cle: `${nature}|${table}|${corps}`, nature, table, nom, definition: corps });
}

/** Lit le schéma et le rend sous forme normalisée, triée et stable. */
export async function empreindreSchema(client: Client): Promise<Empreinte> {
  const objets: ObjetSchema[] = [];
  const filtresSchemas = SCHEMAS_IGNORES.map((s) => `'${s}'`).join(", ");

  // ── Tables ────────────────────────────────────────────────────────────────
  const tables = await client.query<{ relname: string; relkind: string }>(
    `SELECT c.relname, c.relkind
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m')
      ORDER BY c.relname`,
  );
  for (const t of tables.rows) ajouter(objets, "table", t.relname, null, `relkind=${t.relkind}`);

  // ── Colonnes : type, NOT NULL, défaut, identité, génération ────────────────
  const colonnes = await client.query<{
    relname: string;
    attname: string;
    type: string;
    attnotnull: boolean;
    defaut: string | null;
    attidentity: string;
    attgenerated: string;
  }>(
    `SELECT c.relname, a.attname, format_type(a.atttypid, a.atttypmod) AS type,
            a.attnotnull, pg_get_expr(d.adbin, d.adrelid) AS defaut,
            a.attidentity, a.attgenerated
       FROM pg_attribute a
       JOIN pg_class c ON c.oid = a.attrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
       LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
      WHERE n.nspname = 'public' AND c.relkind IN ('r','p')
        AND a.attnum > 0 AND NOT a.attisdropped
      ORDER BY c.relname, a.attnum`,
  );
  for (const c of colonnes.rows) {
    const defaut = c.defaut ? normaliser(c.defaut) : "";
    const drapeaux = [
      c.attnotnull ? "not null" : "",
      c.defaut ? `default ${defaut}` : "",
      c.attidentity ? `identity=${c.attidentity}` : "",
      c.attgenerated ? `generated=${c.attgenerated}` : "",
    ]
      .filter(Boolean)
      .join(", ");
    ajouter(objets, "colonne", c.relname, c.attname, `${c.attname} ${c.type}`, drapeaux);
  }

  // ── Contraintes : CHECK, UNIQUE, PK, FK, EXCLUSION ────────────────────────
  const contraintes = await client.query<{
    relname: string;
    conname: string;
    contype: string;
    convalidated: boolean;
    def: string;
  }>(
    `SELECT c.relname, con.conname, con.contype, con.convalidated,
            pg_get_constraintdef(con.oid) AS def
       FROM pg_constraint con
       JOIN pg_class c ON c.oid = con.conrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname NOT IN (${filtresSchemas})
        AND c.relnamespace = (SELECT oid FROM pg_namespace WHERE nspname = 'public')
      ORDER BY c.relname, con.conname`,
  );
  for (const k of contraintes.rows) {
    const nature: NatureObjet =
      k.contype === "c"
        ? "check"
        : k.contype === "u"
          ? "unique"
          : k.contype === "p"
            ? "cle-primaire"
            : k.contype === "f"
              ? "cle-etrangere"
              : "exclusion";
    ajouter(objets, nature, k.relname, k.conname, k.def, k.convalidated ? "" : "non validée");
  }

  // ── Index : simples, uniques, partiels, invalides ─────────────────────────
  const index = await client.query<{
    relname: string;
    indexname: string;
    def: string;
    indisunique: boolean;
    indisvalid: boolean;
    partiel: boolean;
  }>(
    `SELECT t.relname, i.relname AS indexname, pg_get_indexdef(x.indexrelid) AS def,
            x.indisunique, x.indisvalid, (x.indpred IS NOT NULL) AS partiel
       FROM pg_index x
       JOIN pg_class i ON i.oid = x.indexrelid
       JOIN pg_class t ON t.oid = x.indrelid
       JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE n.nspname = 'public'
        AND NOT EXISTS (SELECT 1 FROM pg_constraint con WHERE con.conindid = x.indexrelid)
      ORDER BY t.relname, i.relname`,
  );
  for (const i of index.rows) {
    const drapeaux = [
      i.indisunique ? "unique" : "",
      i.partiel ? "partiel" : "",
      i.indisvalid ? "" : "invalide",
    ]
      .filter(Boolean)
      .join(", ");
    ajouter(objets, "index", i.relname, i.indexname, normaliserIndex(i.def), drapeaux);
  }

  // ── Triggers ──────────────────────────────────────────────────────────────
  const triggers = await client.query<{ relname: string; tgname: string; def: string; actif: string }>(
    `SELECT c.relname, t.tgname, pg_get_triggerdef(t.oid) AS def, t.tgenabled::text AS actif
       FROM pg_trigger t
       JOIN pg_class c ON c.oid = t.tgrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND NOT t.tgisinternal
      ORDER BY c.relname, t.tgname`,
  );
  for (const t of triggers.rows) {
    ajouter(objets, "trigger", t.relname, t.tgname, t.def, `actif=${t.actif}`);
  }

  // ── RLS et politiques ─────────────────────────────────────────────────────
  const rls = await client.query<{ relname: string; active: boolean; forcee: boolean }>(
    `SELECT c.relname, c.relrowsecurity AS active, c.relforcerowsecurity AS forcee
       FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relkind IN ('r','p')
      ORDER BY c.relname`,
  );
  for (const r of rls.rows) {
    if (!r.active && !r.forcee) continue;
    ajouter(objets, "rls", r.relname, null, `rowsecurity=${r.active}`, `forcee=${r.forcee}`);
  }

  const politiques = await client.query<{
    relname: string;
    polname: string;
    commande: string;
    permissive: boolean;
    roles: string[] | null;
    qual: string | null;
    withcheck: string | null;
  }>(
    `SELECT c.relname, p.polname,
            CASE p.polcmd WHEN 'r' THEN 'select' WHEN 'a' THEN 'insert'
                          WHEN 'w' THEN 'update' WHEN 'd' THEN 'delete' ELSE 'all' END AS commande,
            p.polpermissive, p.polroles::regrole[]::text[] AS roles,
            pg_get_expr(p.polqual, p.polrelid) AS qual,
            pg_get_expr(p.polwithcheck, p.polrelid) AS withcheck
       FROM pg_policy p
       JOIN pg_class c ON c.oid = p.polrelid
       JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public'
      ORDER BY c.relname, p.polname`,
  );
  for (const p of politiques.rows) {
    const definition = [
      `commande=${p.commande}`,
      `permissive=${p.permissive}`,
      `roles=${(p.roles ?? []).join(",")}`,
      p.qual ? `using=${normaliser(p.qual)}` : "",
      p.withcheck ? `withcheck=${normaliser(p.withcheck)}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    ajouter(objets, "politique", p.relname, p.polname, definition);
  }

  objets.sort((a, b) => (a.cle < b.cle ? -1 : a.cle > b.cle ? 1 : 0));
  return { version: 1, genere_le: new Date().toISOString(), objets };
}

/** Table d'index pour comparer deux empreintes sans dépendre de l'ordre. */
function parCle(empreinte: Empreinte): Map<string, ObjetSchema> {
  return new Map(empreinte.objets.map((o) => [o.cle, o]));
}

/**
 * Compare deux empreintes.
 *
 * Une contrainte au bon nom mais à la définition modifiée apparaît deux fois
 * (l'ancienne manquante, la nouvelle apparue) — c'est volontaire : c'est cette
 * paire qui rend le changement lisible dans le rapport.
 */
export function comparerEmpreintes(avant: Empreinte, apres: Empreinte): Divergence[] {
  const a = parCle(avant);
  const b = parCle(apres);
  const divergences: Divergence[] = [];
  for (const [cle, objet] of a) {
    if (!b.has(cle)) {
      divergences.push({
        nature: objet.nature,
        table: objet.table,
        nom: objet.nom,
        sens: "manquant-apres",
        avant: objet.definition,
        apres: null,
        cle,
      });
    }
  }
  for (const [cle, objet] of b) {
    if (!a.has(cle)) {
      divergences.push({
        nature: objet.nature,
        table: objet.table,
        nom: objet.nom,
        sens: "apparu-apres",
        avant: null,
        apres: objet.definition,
        cle,
      });
    }
  }
  return divergences.sort((x, y) =>
    x.table === y.table ? (x.nature < y.nature ? -1 : 1) : x.table < y.table ? -1 : 1,
  );
}

const ORDRE_NATURE: NatureObjet[] = [
  "table",
  "colonne",
  "cle-primaire",
  "unique",
  "check",
  "cle-etrangere",
  "exclusion",
  "index",
  "trigger",
  "rls",
  "politique",
];

/** Regroupe les divergences par table, dans un ordre lisible pour un humain pressé. */
export function regrouperParTable(divergences: Divergence[]): Map<string, Divergence[]> {
  const groupes = new Map<string, Divergence[]>();
  for (const d of divergences) {
    const liste = groupes.get(d.table) ?? [];
    liste.push(d);
    groupes.set(d.table, liste);
  }
  for (const liste of groupes.values()) {
    liste.sort((x, y) => ORDRE_NATURE.indexOf(x.nature) - ORDRE_NATURE.indexOf(y.nature));
  }
  return new Map([...groupes.entries()].sort(([a], [b]) => (a < b ? -1 : 1)));
}

/**
 * Rapport lisible. `fichier` est renseigné par l'appelant : c'est le fichier de
 * test jugé responsable, ou le nom de la migration.
 */
export function rapportDivergences(
  divergences: Divergence[],
  contexte: { fichier?: string; migrationCandidates?: Map<string, string> } = {},
): string {
  if (!divergences.length) return "Aucune divergence de schéma.";
  const lignes: string[] = [];
  lignes.push(
    `Schéma modifié${contexte.fichier ? ` par ${contexte.fichier}` : ""} : ${divergences.length} objet(s).`,
  );
  for (const [table, liste] of regrouperParTable(divergences)) {
    lignes.push("");
    lignes.push(`── ${table}`);
    for (const d of liste) {
      const nom = d.nom ? ` « ${d.nom} »` : "";
      if (d.sens === "modifie") {
        lignes.push(`  ~ ${d.nature}${nom}`);
        lignes.push(`      avant : ${d.avant}`);
        lignes.push(`      après : ${d.apres}`);
      } else if (d.sens === "manquant-apres") {
        const migration = contexte.migrationCandidates?.get(`${d.nature}|${table}`);
        lignes.push(`  − ${d.nature}${nom} SUPPRIMÉ`);
        lignes.push(`      définition attendue : ${d.avant}`);
        if (migration) lignes.push(`      garanti par : ${migration}`);
      } else {
        lignes.push(`  + ${d.nature}${nom} AJOUTÉ`);
        lignes.push(`      définition : ${d.apres}`);
      }
    }
  }
  return lignes.join("\n");
}

/** Résumé court, pour les journaux de test. */
export function resumeDivergences(divergences: Divergence[]): string {
  const compte = new Map<NatureObjet, number>();
  for (const d of divergences) compte.set(d.nature, (compte.get(d.nature) ?? 0) + 1);
  return [...compte.entries()].map(([nature, n]) => `${n} ${nature}${n > 1 ? "s" : ""}`).join(", ");
}
