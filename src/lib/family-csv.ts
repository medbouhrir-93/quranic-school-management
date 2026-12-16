import { FAMILY_COLUMNS, type FamilyColumn, type FamilyRow } from "@/lib/families";

/**
 * V5-6.75 — Lire un fichier de familles, sans dépendance ni surprise.
 *
 * Le format est celui que l'école écrit dans un tableur : une ligne d'en-tête
 * (`family,guardian,role,phone,email,children`), puis un tuteur par ligne, les
 * numéros d'admission des enfants séparés par `;`.
 *
 * Trois tolérances, apprises des fichiers réels :
 *  · le séparateur est `,`, `;` ou une tabulation — un tableur français écrit
 *    des points-virgules ;
 *  · un en-tête absent est accepté : les colonnes sont alors prises dans
 *    l'ordre du modèle ;
 *  · les guillemets et les retours de ligne Windows sont retirés.
 */

const SEPARATEURS = [",", ";", "\t"] as const;

function separer(ligne: string): string[] {
  // Le séparateur est celui qui découpe le plus la ligne d'en-tête.
  const candidat = SEPARATEURS.map((sep) => ({ sep, n: ligne.split(sep).length })).sort((a, b) => b.n - a.n)[0];
  const sep = candidat.n > 1 ? candidat.sep : ",";
  const cellules: string[] = [];
  let courant = "";
  let entreGuillemets = false;
  for (let i = 0; i < ligne.length; i += 1) {
    const caractere = ligne[i];
    if (caractere === '"') {
      if (entreGuillemets && ligne[i + 1] === '"') {
        courant += '"';
        i += 1;
      } else {
        entreGuillemets = !entreGuillemets;
      }
      continue;
    }
    if (caractere === sep && !entreGuillemets) {
      cellules.push(courant);
      courant = "";
      continue;
    }
    courant += caractere;
  }
  cellules.push(courant);
  return cellules.map((cellule) => cellule.trim());
}

const estEnTete = (cellules: string[]): boolean => {
  const connues = new Set<string>(FAMILY_COLUMNS);
  return cellules.some((cellule) => connues.has(cellule.trim().toLowerCase()));
};

/**
 * Rend les lignes numérotées **comme dans le fichier** (l'en-tête compte pour
 * la ligne 1) : c'est ce numéro que l'école retrouve dans son tableur quand un
 * refus est annoncé.
 */
export function csvToRows(text: string): FamilyRow[] {
  const lignes = String(text ?? "").split(/\r\n|\n|\r/);
  const utiles = lignes.map((ligne, index) => ({ ligne, num: index + 1 })).filter(({ ligne }) => ligne.trim() !== "");
  if (!utiles.length) return [];

  const premiere = separer(utiles[0].ligne);
  const avecEnTete = estEnTete(premiere);
  const ordre: FamilyColumn[] = avecEnTete
    ? premiere.map((cellule) => cellule.trim().toLowerCase()).map((cellule) => (FAMILY_COLUMNS as readonly string[]).includes(cellule) ? (cellule as FamilyColumn) : null).filter((valeur): valeur is FamilyColumn => valeur !== null)
    : [...FAMILY_COLUMNS];

  const corps = avecEnTete ? utiles.slice(1) : utiles;
  const rows: FamilyRow[] = [];
  for (const { ligne, num } of corps) {
    const cellules = separer(ligne);
    const row: FamilyRow = { line: num };
    ordre.forEach((colonne, index) => {
      const valeur = cellules[index];
      if (valeur !== undefined) row[colonne] = valeur;
    });
    rows.push(row);
  }
  return rows;
}

/** Le modèle à télécharger : en-tête + deux exemples, avec le séparateur `,`. */
export function familyTemplateCsv(rows: readonly string[][]): string {
  return rows.map((cells) => cells.map((cell) => (/[",;\n]/.test(cell) ? `"${cell.replaceAll('"', '""')}"` : cell)).join(",")).join("\n");
}
