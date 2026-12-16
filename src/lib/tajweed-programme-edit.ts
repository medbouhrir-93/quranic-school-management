/**
 * V5-6.84 — Regles pures de l'edition du programme (P1b).
 *
 * Le composant d'edition et la route API ont besoin des memes regles. Les ecrire
 * une fois, ici, sans base ni React, permet de les tester : c'est la partie ou une
 * erreur abime le travail d'un enseignant (un niveau renomme par megarde, un ordre
 * qui saute, un placement ecrase).
 *
 * Trois principes, herites du lot 692 et jamais inverses :
 *
 *  1. **Le niveau affecte n'est pas le niveau calcule.** Placer un eleve ecrit une
 *     ligne d'historique ; cela ne touche a aucune passation et ne change aucun
 *     acquis.
 *  2. **Un deplacement echange deux positions, il n'en reecrit pas cinq.** Un
 *     `UPDATE` global sur toutes les positions est ce qui produit des trous et des
 *     doublons quand deux administrateurs cliquent en meme temps.
 *  3. **On n'efface pas : on archive.** Un niveau archive garde ses liens ; il
 *     cesse simplement d'etre propose.
 */

export type NiveauEditable = {
  id: number;
  slug: string;
  position: number;
  status: string;
  title: Record<string, string>;
  intent: Record<string, string>;
  variants: string[];
};

export const LANGUES = ["fr", "en", "ar"] as const;
export type Langue = (typeof LANGUES)[number];

/** Un titre vide n'est pas une traduction : il rendrait l'ecran muet. */
export function titreValide(valeur: unknown): valeur is string {
  return typeof valeur === "string" && valeur.trim().length > 0 && valeur.trim().length <= 120;
}

/**
 * Fusionne un titre existant avec un correctif partiel.
 *
 * L'editeur n'envoie que les langues modifiees : les autres doivent survivre. Une
 * fusion qui remplacerait l'objet entier ferait disparaitre l'arabe des qu'un
 * enseignant corrige l'anglais.
 */
export function fusionnerTitre(
  actuel: Record<string, string> | null | undefined,
  correctif: Partial<Record<string, string>>,
): { ok: true; titre: Record<string, string> } | { ok: false; erreur: string } {
  const titre: Record<string, string> = { ...(actuel ?? {}) };
  for (const langue of LANGUES) {
    const valeur = correctif[langue];
    if (valeur === undefined) continue;
    if (!titreValide(valeur)) return { ok: false, erreur: `titre ${langue} vide ou trop long` };
    titre[langue] = valeur.trim();
  }
  const manquantes = LANGUES.filter((langue) => !titreValide(titre[langue]));
  if (manquantes.length) return { ok: false, erreur: `langues manquantes : ${manquantes.join(", ")}` };
  return { ok: true, titre };
}

/**
 * Calcule les deux positions a echanger pour un deplacement d'un cran.
 *
 * `sens = -1` monte, `+1` descend. Aux extremites, on ne renvoie rien : mieux vaut
 * un bouton inerte qu'un `UPDATE` qui recule un niveau a la position zero.
 */
export function echangerPositions(
  niveaux: Array<Pick<NiveauEditable, "id" | "position">>,
  niveauId: number,
  sens: -1 | 1,
): { courant: number; voisin: number } | null {
  const ordonnes = [...niveaux].sort((a, b) => a.position - b.position);
  const index = ordonnes.findIndex((n) => n.id === niveauId);
  if (index < 0) return null;
  const cible = index + sens;
  if (cible < 0 || cible >= ordonnes.length) return null;
  return { courant: ordonnes[index].position, voisin: ordonnes[cible].position };
}

/** Un statut inconnu est refuse : la colonne a un CHECK, autant le dire avant. */
export function statutValide(valeur: unknown): valeur is "draft" | "active" | "archived" {
  return valeur === "draft" || valeur === "active" || valeur === "archived";
}

/**
 * Qui peut quoi. Les roles sont ceux de la table `aq_users` : admin | teacher |
 * student. Un enseignant ne place que dans le perimetre que la route lui calcule
 * (`teacherHalaqaIds`) ; cette fonction ne remplace pas ce controle, elle dit
 * seulement si le GESTE est ouvert a son role.
 */
export function gestesAutorises(role: string): {
  editerProgramme: boolean;
  placerEleve: boolean;
  archiverNiveau: boolean;
} {
  if (role === "admin") return { editerProgramme: true, placerEleve: true, archiverNiveau: true };
  if (role === "teacher") return { editerProgramme: false, placerEleve: true, archiverNiveau: false };
  return { editerProgramme: false, placerEleve: false, archiverNiveau: false };
}

/**
 * Recommandation de niveau a partir des faits, jamais une decision.
 *
 * Rend le premier niveau non acquis dont toutes les regles sont testees, ou le
 * premier niveau non acquis si aucun ne remplit cette condition. Un niveau dont
 * aucune regle n'a ete testee n'est jamais « recommande » : il n'y a pas de preuve.
 */
export function niveauRecommande(
  niveaux: Array<{ id: number; position: number; variants: string[] }>,
  etatRegles: Record<string, "mastered" | "learning" | "untested">,
): { levelId: number; motif: "toutes-regles-testees" | "aucune-preuve" } | null {
  const ordonnes = [...niveaux].sort((a, b) => a.position - b.position);
  for (const niveau of ordonnes) {
    if (!niveau.variants.length) continue;
    const etats = niveau.variants.map((v) => etatRegles[v] ?? "untested");
    const toutesAcquises = etats.every((e) => e === "mastered");
    if (toutesAcquises) continue;
    const toutesTestees = etats.every((e) => e !== "untested");
    return { levelId: niveau.id, motif: toutesTestees ? "toutes-regles-testees" : "aucune-preuve" };
  }
  return null;
}
