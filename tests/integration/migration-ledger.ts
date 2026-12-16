import type { Client } from "pg";

/**
 * V5-6.80 (P0-03) — écrire dans le journal des migrations.
 *
 * La migration `0029_v5_migrations_ledger.sql` crée la table et y consigne ce
 * qu'elle peut constater : les fichiers dont le témoin est présent (`preuve =
 * 'objet'`), et ceux qui n'ont rien à constater (`preuve = 'declaration'`).
 *
 * Ce module fait l'autre moitié du travail : quand un moteur (le harnais des
 * tests, `schema-cycle`, l'installateur) exécute vraiment un fichier, il le dit
 * — et la ligne passe à `preuve = 'execution'`, `verifie = true`, avec la date
 * réelle. C'est la seule force de preuve qui vaut « on l'a vu s'exécuter ».
 *
 * La table peut manquer : une base construite par un lot antérieur à 0029 n'a
 * pas de registre. Dans ce cas on n'échoue pas — on n'a rien à enregistrer, et
 * le harnais continue de faire son travail. Le test `migrations-ledger` est là
 * pour vérifier que, sur une base complète, le registre est bien rempli.
 */

export const TABLE_JOURNAL = "schema_migrations";

export async function journalDisponible(client: Client): Promise<boolean> {
  const { rows } = await client.query<{ t: string | null }>(
    `select to_regclass('public.${TABLE_JOURNAL}')::text as t`,
  );
  return Boolean(rows[0]?.t);
}

/**
 * Enregistre les fichiers réellement exécutés, dans une seule instruction :
 * une ligne déjà présente est promue en `execution` si elle n'en venait pas
 * (rattrapage ou déclaration). Rejouer ne crée donc jamais de doublon.
 */
export async function enregistrerMigrations(
  client: Client,
  fichiers: readonly string[],
): Promise<number> {
  if (!fichiers.length) return 0;
  if (!(await journalDisponible(client))) return 0;

  const { rowCount } = await client.query(
    `insert into ${TABLE_JOURNAL} (version, nom, source, preuve, verifie, applique_le)
     select f, f, 'executeur', 'execution', true, now() from unnest($1::text[]) as f
     on conflict (version) do update
        set source = 'executeur',
            preuve = 'execution',
            verifie = true,
            applique_le = now()
      where ${TABLE_JOURNAL}.preuve <> 'execution'`,
    [fichiers],
  );
  return rowCount ?? 0;
}

export type LigneJournal = {
  version: string;
  numero: number;
  nom: string;
  source: string;
  preuve: string;
  verifie: boolean;
  applique_le: Date;
};

/** Le registre, tel qu'il est — pour les tests et pour un rapport lisible. */
export async function lireJournal(client: Client): Promise<LigneJournal[]> {
  if (!(await journalDisponible(client))) return [];
  const { rows } = await client.query<LigneJournal>(
    `select version, numero, nom, source, preuve, verifie, applique_le
       from ${TABLE_JOURNAL} order by numero`,
  );
  return rows;
}
