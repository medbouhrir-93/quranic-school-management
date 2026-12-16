/**
 * V5-6.97 — Import de questions de Tajwid depuis un fichier CSV.
 *
 * Pourquoi ce module existe : la banque ne savait pas grandir autrement que par
 * le semis du moteur (141 items générés). Un enseignant qui veut ajouter ses
 * propres questions n'avait aucun chemin — ni écran, ni colonne, ni route. Ce
 * fichier est le seul endroit où le CSV est lu et validé, côté serveur, pour que
 * l'ecran n'ait jamais à faire confiance à ce que le navigateur lui envoie.
 *
 * Trois choix de conception, à ne pas défaire :
 *
 *   1. **Aucune dépendance** : pas de papaparse. Le format CSV tient en cent
 *      lignes, et la lecture doit rester la même sur tous les postes du client.
 *      On accepte la virgule, le point-virgule et la tabulation (Excel français
 *      exporte en point-virgule), les guillemets, les guillemets doublés, et un
 *      contenu multiligne entre guillemets.
 *
 *   2. **Les trois langues, avec repli** : l'application affiche chaque champ en
 *      fr, en et ar. Un CSV qui ne remplit que l'arabe produirait trois écrans
 *      dont deux vides. On recopie donc l'arabe en fr et en, et on le DIT dans
 *      les avertissements — jamais en silence.
 *
 *   3. **Une signature stable** : réimporter le même fichier ne crée aucun
 *      doublon, et corriger un brouillon déjà importé met son TEXTE à jour sans
 *      toucher à son statut. C'est la même règle que le semis du moteur.
 */

import { createHash } from "node:crypto";

export type Localised = { fr: string; en: string; ar: string };

/** Une ligne refusée, toujours avec son numéro de ligne d'origine. */
export type CsvProbleme = { ligne: number; message: string };

export type CsvImportItem = {
  signature: string;
  code: string | null;
  rule: string;
  variant: string | null;
  difficulty: number;
  prompt: Localised;
  options: Localised[];
  correctIndex: number;
  explanation: Localised;
};

export type CsvImportPlan = {
  /** Items prêts à écrire. */
  items: CsvImportItem[];
  /** Lignes refusées : rien de ces lignes n'est écrit. */
  erreurs: CsvProbleme[];
  /** Ce qui a été accepté mais mérite d'être dit (repli de langue, catégorie nouvelle). */
  avertissements: CsvProbleme[];
  /** Lignes de données lues, en-tête exclu, lignes vides exclues. */
  lignes: number;
  separateur: string;
  colonnesReconnues: string[];
  colonnesIgnorees: string[];
};

export const CSV_MAX_OCTETS = 2_000_000;
export const CSV_MAX_LIGNES = 2000;
export const CSV_MAX_OPTIONS = 6;
export const CSV_TAILLE_CELLULE_MAX = 2000;

/**
 * Vocabulaire connu des catégories. Volontairement large : il sert à
 * AVERTIR, pas à refuser. Une catégorie nouvelle est acceptée et affichée telle
 * quelle — c'est la demande (« je veux ajouter des catégories »).
 */
export const CATEGORIES_CONNUES: readonly string[] = [
  "madd",
  "ghunnah",
  "qalqalah",
  "shaddah",
  "continuity",
  "tabeei",
  "mushaddadah",
  "ikhfa",
  "idgham",
  "iqlab",
  "muttasil",
  "munfasil",
  "lazim",
  "sughra",
  "kubra",
  "waqf",
  "tafkheem",
  "tarqeeq",
  "meem",
  "lam",
  "raa",
];

// ─────────────────────────────────────────────────────────────── lecture du CSV

/**
 * Découpe un CSV en lignes de cellules. Renvoie aussi la ligne physique de
 * départ de chaque ligne logique : un contenu entre guillemets peut occuper
 * plusieurs lignes, et un message d'erreur qui pointe la mauvaise ligne ne sert
 * à rien.
 */
function decouper(texte: string, separateur: string): {
  lignes: { ligne: number; cellules: string[] }[];
  guillemetOuvert: boolean;
} {
  const sortie: { ligne: number; cellules: string[] }[] = [];
  let cellules: string[] = [];
  let cellule = "";
  let dansGuillemets = false;
  let physique = 1;
  let debut = 1;

  for (let i = 0; i < texte.length; i += 1) {
    const c = texte[i];
    if (dansGuillemets) {
      if (c === '"') {
        if (texte[i + 1] === '"') {
          cellule += '"';
          i += 1;
        } else {
          dansGuillemets = false;
        }
      } else {
        if (c === "\n") physique += 1;
        cellule += c;
      }
      continue;
    }
    if (c === '"') {
      dansGuillemets = true;
    } else if (c === separateur) {
      cellules.push(cellule);
      cellule = "";
    } else if (c === "\n") {
      cellules.push(cellule);
      sortie.push({ ligne: debut, cellules });
      cellules = [];
      cellule = "";
      physique += 1;
      debut = physique;
    } else {
      cellule += c;
    }
  }
  cellules.push(cellule);
  sortie.push({ ligne: debut, cellules });
  return { lignes: sortie, guillemetOuvert: dansGuillemets };
}

/** Choisit le séparateur le plus probable : virgule, point-virgule ou tabulation. */
export function detecterSeparateur(texte: string): string {
  const premiere = texte.split("\n")[0] ?? "";
  const candidats = [",", ";", "\t"];
  let meilleur = ",";
  let meilleurScore = -1;
  for (const candidat of candidats) {
    // On ne compte que hors guillemets : un titre peut contenir une virgule.
    let score = 0;
    let dansGuillemets = false;
    for (let i = 0; i < premiere.length; i += 1) {
      const c = premiere[i];
      if (c === '"') dansGuillemets = !dansGuillemets;
      else if (c === candidat && !dansGuillemets) score += 1;
    }
    if (score > meilleurScore) {
      meilleur = candidat;
      meilleurScore = score;
    }
  }
  return meilleur;
}

const NOM_SEPARATEUR: Record<string, string> = { ",": "virgule", ";": "point-virgule", "\t": "tabulation" };

export function nomSeparateur(separateur: string): string {
  return NOM_SEPARATEUR[separateur] ?? separateur;
}

/** Minuscules, sans accents, espaces et tirets en soulignés, parenthèses retirées. */
export function normaliserEntete(brut: string): string {
  return brut
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[()[\]{}]/g, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Nettoyage d'une cellule : espaces multiples écrasés, pas de diacritique touché. */
function nettoyer(valeur: string | undefined): string {
  return (valeur ?? "").replace(/\s+/g, " ").trim();
}

type Langue = "ar" | "fr" | "en";

/** « option2_fr » → { famille: "option2", langue: "fr" }. */
function lireEntete(normalise: string): { famille: string; langue: Langue } | null {
  let famille = normalise;
  let langue: Langue = "ar";
  const suffixe = /_(ar|fr|en)$/.exec(normalise);
  if (suffixe) {
    langue = suffixe[1] as Langue;
    famille = normalise.slice(0, -suffixe[0].length);
  }
  return { famille: mapperFamille(famille), langue };
}

const ALIAS: Record<string, string> = {
  // question
  question: "question",
  questions: "question",
  enonce: "question",
  prompt: "question",
  texte: "question",
  // bonne réponse
  bonne_reponse: "bonne_reponse",
  bonnereponse: "bonne_reponse",
  bonne_reponse_index: "bonne_reponse",
  reponse_correcte: "bonne_reponse",
  reponse: "bonne_reponse",
  correct: "bonne_reponse",
  correcte: "bonne_reponse",
  correct_index: "bonne_reponse",
  answer: "bonne_reponse",
  solution: "bonne_reponse",
  // explication
  explication: "explication",
  explanation: "explication",
  justification: "explication",
  commentaire: "explication",
  // catégorie
  categorie: "categorie",
  categories: "categorie",
  category: "categorie",
  rule: "categorie",
  regle: "categorie",
  theme: "categorie",
  topic: "categorie",
  // divers
  difficulte: "difficulte",
  difficulty: "difficulte",
  niveau: "difficulte",
  variante: "variante",
  variant: "variante",
  code: "code",
  id: "code",
  reference: "code",
  ref: "code",
  cle: "code",
};

function mapperFamille(famille: string): string {
  if (ALIAS[famille]) return ALIAS[famille];
  const option = /^(?:option|choix|proposition|answer|reponse)_?([1-9])$/.exec(famille);
  if (option) return `option${option[1]}`;
  return famille;
}

/** Index de colonne par famille et par langue. */
type Colonnes = Map<string, Partial<Record<Langue, number>>>;

function lireColonnes(entetes: string[]): {
  colonnes: Colonnes;
  reconnues: string[];
  ignorees: string[];
} {
  const colonnes: Colonnes = new Map();
  const reconnues: string[] = [];
  const ignorees: string[] = [];
  entetes.forEach((brut, index) => {
    const normalise = normaliserEntete(brut);
    if (!normalise) return;
    const lu = lireEntete(normalise);
    if (!lu) {
      ignorees.push(brut);
      return;
    }
    const famille =
      lu.famille === "question" ||
      lu.famille === "bonne_reponse" ||
      lu.famille === "explication" ||
      lu.famille === "categorie" ||
      lu.famille === "difficulte" ||
      lu.famille === "variante" ||
      lu.famille === "code" ||
      /^option[1-9]$/.test(lu.famille)
        ? lu.famille
        : null;
    if (!famille) {
      ignorees.push(brut);
      return;
    }
    const existant = colonnes.get(famille) ?? {};
    // Une colonne déjà renseignée pour cette langue reste prioritaire : on ne
    // laisse pas deux en-têtes identiques se voler la place dans l'ordre du fichier.
    if (existant[lu.langue] === undefined) existant[lu.langue] = index;
    colonnes.set(famille, existant);
    reconnues.push(brut);
  });
  return { colonnes, reconnues, ignorees };
}

function champ(cellules: string[], colonnes: Colonnes, famille: string, langue: Langue): string {
  const parLangue = colonnes.get(famille);
  if (!parLangue) return "";
  const index = parLangue[langue];
  if (index === undefined) return "";
  return nettoyer(cellules[index]);
}

/**
 * Lit une cellule dans les trois langues, avec repli documenté : si fr ou en est
 * vide, la valeur arabe est recopiée. Le repli est signalé par l'appelant.
 */
function trilangue(
  cellules: string[],
  colonnes: Colonnes,
  famille: string,
): { valeur: Localised; repli: boolean } {
  const ar = champ(cellules, colonnes, famille, "ar");
  const fr = champ(cellules, colonnes, famille, "fr");
  const en = champ(cellules, colonnes, famille, "en");
  const source = ar || fr || en;
  return {
    valeur: { ar: ar || source, fr: fr || source, en: en || source },
    repli: Boolean(source) && (fr === "" || en === ""),
  };
}

/** Signature stable : un code explicite, ou l'empreinte du texte de la question. */
export function signatureItem(donnees: {
  code?: string | null;
  prompt: Localised;
  options: Localised[];
}): string {
  if (donnees.code) return `csv:code:${normaliserEntete(donnees.code)}`;
  const base = [donnees.prompt.ar, ...donnees.options.map((option) => option.ar)].join("|");
  return `csv:${createHash("sha256").update(base).digest("hex").slice(0, 32)}`;
}

/** Slug de catégorie : minuscules, tirets, ASCII. */
function slugCategorie(brut: string): { slug: string; normalise: boolean } | null {
  const minuscule = brut.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
  if (!minuscule) return null;
  // Les caractères arabes ne peuvent pas devenir un slug sans décision humaine :
  // on refuse plutôt que d'inventer une romanisation.
  if (!/^[a-z0-9][a-z0-9 _-]*$/.test(minuscule)) return null;
  const slug = minuscule.replace(/[ _]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
  if (!slug) return null;
  return { slug, normalise: slug !== brut.trim() };
}

function resoudreBonneReponse(
  brut: string,
  options: Localised[],
): { index: number } | { erreur: string } {
  if (!brut) return { erreur: "colonne « bonne_reponse » vide" };
  if (/^\d+$/.test(brut)) {
    const index = Number(brut) - 1;
    if (index < 0 || index >= options.length) {
      return { erreur: `bonne_reponse = ${brut} alors que la ligne a ${options.length} proposition(s)` };
    }
    return { index };
  }
  const cible = brut.toLowerCase();
  const index = options.findIndex((option) =>
    [option.ar, option.fr, option.en].some((texte) => texte && texte.toLowerCase() === cible),
  );
  if (index < 0) {
    return {
      erreur: `bonne_reponse « ${brut} » ne correspond ni à un numéro ni au texte d'une proposition`,
    };
  }
  return { index };
}

export function buildCsvImport(texte: string): CsvImportPlan {
  const plan: CsvImportPlan = {
    items: [],
    erreurs: [],
    avertissements: [],
    lignes: 0,
    separateur: ",",
    colonnesReconnues: [],
    colonnesIgnorees: [],
  };

  if (!texte.trim()) {
    plan.erreurs.push({ ligne: 0, message: "fichier vide" });
    return plan;
  }
  if (Buffer.byteLength(texte, "utf8") > CSV_MAX_OCTETS) {
    plan.erreurs.push({
      ligne: 0,
      message: `fichier trop gros (limite ${Math.round(CSV_MAX_OCTETS / 1000)} ko)`,
    });
    return plan;
  }

  // BOM (Excel) et fins de ligne : on normalise une fois, tout le reste suppose "\n".
  const propre = texte.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const separateur = detecterSeparateur(propre);
  plan.separateur = separateur;

  const { lignes, guillemetOuvert } = decouper(propre, separateur);
  if (guillemetOuvert) {
    plan.erreurs.push({ ligne: 0, message: "guillemet non fermé dans le fichier" });
    return plan;
  }

  const utiles = lignes.filter((l) => l.cellules.some((cellule) => cellule.trim() !== ""));
  if (!utiles.length) {
    plan.erreurs.push({ ligne: 0, message: "fichier vide" });
    return plan;
  }

  const entetes = utiles[0].cellules.map((cellule) => cellule.replace(/^\uFEFF/, ""));
  const { colonnes, reconnues, ignorees } = lireColonnes(entetes);
  plan.colonnesReconnues = reconnues;
  plan.colonnesIgnorees = ignorees;

  if (!colonnes.has("question")) {
    plan.erreurs.push({
      ligne: utiles[0].ligne,
      message: "aucune colonne de question reconnue (attendu : question_ar, question_fr ou question_en)",
    });
    return plan;
  }
  const auMoinsUneOption = [...colonnes.keys()].some((famille) => /^option[1-9]$/.test(famille));
  if (!auMoinsUneOption) {
    plan.erreurs.push({
      ligne: utiles[0].ligne,
      message: "aucune colonne de proposition reconnue (attendu : option1_ar, option2_ar, ...)",
    });
    return plan;
  }
  if (!colonnes.has("bonne_reponse")) {
    plan.erreurs.push({
      ligne: utiles[0].ligne,
      message: "colonne « bonne_reponse » absente",
    });
    return plan;
  }

  const donnees = utiles.slice(1);
  if (!donnees.length) {
    plan.erreurs.push({ ligne: utiles[0].ligne, message: "aucune ligne de données sous l'en-tête" });
    return plan;
  }
  if (donnees.length > CSV_MAX_LIGNES) {
    plan.erreurs.push({
      ligne: donnees[CSV_MAX_LIGNES].ligne,
      message: `trop de lignes (${donnees.length}, limite ${CSV_MAX_LIGNES} par import)`,
    });
    return plan;
  }

  const signatures = new Set<string>();
  let replis = 0;
  const categoriesNouvelles = new Set<string>();

  for (const ligne of donnees) {
    plan.lignes += 1;
    const numero = ligne.ligne;
    const cellules = ligne.cellules;

    const tropLongue = cellules.find((cellule) => cellule.length > CSV_TAILLE_CELLULE_MAX);
    if (tropLongue) {
      plan.erreurs.push({ ligne: numero, message: `cellule de ${tropLongue.length} caractères (limite ${CSV_TAILLE_CELLULE_MAX})` });
      continue;
    }

    const question = trilangue(cellules, colonnes, "question");
    if (!question.valeur.ar) {
      plan.erreurs.push({ ligne: numero, message: "question vide" });
      continue;
    }

    // Propositions : on relève les emplacements remplis, dans l'ordre 1..6.
    const options: Localised[] = [];
    let trou = false;
    for (let rang = 1; rang <= CSV_MAX_OPTIONS; rang += 1) {
      const option = trilangue(cellules, colonnes, `option${rang}`);
      const remplie = Boolean(option.valeur.ar);
      if (!remplie) {
        // Un trou suivi d'une proposition remplie serait un décalage silencieux
        // de la bonne réponse : on refuse la ligne plutôt que de la renuméroter.
        const suivantes = [];
        for (let suivant = rang + 1; suivant <= CSV_MAX_OPTIONS; suivant += 1) {
          if (trilangue(cellules, colonnes, `option${suivant}`).valeur.ar) suivantes.push(suivant);
        }
        if (suivantes.length) trou = true;
        continue;
      }
      if (option.repli) replis += 1;
      options.push(option.valeur);
    }
    if (trou) {
      plan.erreurs.push({
        ligne: numero,
        message: "proposition vide au milieu de la liste (option 1, 2, 3... doivent se suivre)",
      });
      continue;
    }
    if (options.length < 2) {
      plan.erreurs.push({ ligne: numero, message: `une seule proposition (${options.length}) : il en faut au moins deux` });
      continue;
    }
    const doublon = options.find((option, index) =>
      options.findIndex((autre) => autre.ar === option.ar) !== index,
    );
    if (doublon) {
      plan.erreurs.push({ ligne: numero, message: `proposition répétée : « ${doublon.ar} »` });
      continue;
    }

    const reponse = resoudreBonneReponse(champ(cellules, colonnes, "bonne_reponse", "ar"), options);
    if ("erreur" in reponse) {
      plan.erreurs.push({ ligne: numero, message: reponse.erreur });
      continue;
    }

    const categorieBrute = champ(cellules, colonnes, "categorie", "ar");
    const categorie = categorieBrute ? slugCategorie(categorieBrute) : null;
    if (categorieBrute && !categorie) {
      plan.erreurs.push({
        ligne: numero,
        message: `catégorie « ${categorieBrute} » : utiliser un identifiant latin (ex. madd, ghunnah, ikhfa)`,
      });
      continue;
    }
    if (categorie?.normalise) {
      plan.avertissements.push({ ligne: numero, message: `catégorie « ${categorieBrute} » enregistrée comme « ${categorie.slug} »` });
    }
    const rule = categorie?.slug ?? "tajweed";
    if (rule !== "tajweed" && !CATEGORIES_CONNUES.includes(rule)) categoriesNouvelles.add(rule);

    const difficulteBrute = champ(cellules, colonnes, "difficulte", "ar");
    let difficulty = 1;
    if (difficulteBrute) {
      if (!/^[0-9]+$/.test(difficulteBrute)) {
        plan.erreurs.push({ ligne: numero, message: `difficulté « ${difficulteBrute} » : attendu 1, 2 ou 3` });
        continue;
      }
      difficulty = Number(difficulteBrute);
      if (difficulty < 1 || difficulty > 3) {
        plan.avertissements.push({ ligne: numero, message: `difficulté ${difficulty} ramenée à l'intervalle 1-3` });
        difficulty = Math.min(3, Math.max(1, difficulty));
      }
    }

    const explication = trilangue(cellules, colonnes, "explication");
    if (explication.repli) replis += 1;
    if (question.repli) replis += 1;

    const variante = champ(cellules, colonnes, "variante", "ar");
    const code = champ(cellules, colonnes, "code", "ar");

    const signature = signatureItem({ code, prompt: question.valeur, options });
    if (signatures.has(signature)) {
      plan.erreurs.push({ ligne: numero, message: "question en double dans ce même fichier" });
      continue;
    }
    signatures.add(signature);

    plan.items.push({
      signature,
      code: code || null,
      rule,
      variant: variante || null,
      difficulty,
      prompt: question.valeur,
      options,
      correctIndex: reponse.index,
      explanation: explication.valeur,
    });
  }

  if (replis) {
    plan.avertissements.push({
      ligne: 0,
      message: `${replis} champ(s) sans traduction fr/en : l'arabe y sera recopié pour que l'écran ne montre pas de vide`,
    });
  }
  if (categoriesNouvelles.size) {
    plan.avertissements.push({
      ligne: 0,
      message: `catégorie(s) nouvelle(s) : ${[...categoriesNouvelles].sort().join(", ")}`,
    });
  }

  return plan;
}

/** En-tête du modèle téléchargeable depuis l'écran. */
export const COLONNES_MODELE: readonly string[] = [
  "code",
  "categorie",
  "difficulte",
  "question_ar",
  "question_fr",
  "question_en",
  "option1_ar",
  "option2_ar",
  "option3_ar",
  "option4_ar",
  "option1_fr",
  "option2_fr",
  "option3_fr",
  "option4_fr",
  "option1_en",
  "option2_en",
  "option3_en",
  "option4_en",
  "bonne_reponse",
  "explication_ar",
  "explication_fr",
  "explication_en",
];

function celluleModele(valeur: string): string {
  return /[",;\n]/.test(valeur) ? `"${valeur.replace(/"/g, '""')}"` : valeur;
}

/**
 * Modèle CSV, prêt à ouvrir dans Excel.
 *
 * Le BOM est indispensable : sans lui, Excel en locale arabe lit l'UTF-8 comme
 * du Windows-125x et la première colonne devient illisible.
 */
export function modeleCsv(): string {
  const exemple = {
    code: "ex-1",
    categorie: "madd",
    difficulte: "1",
    question_ar: "كم حركة يمتد فيها المد الطبيعي؟",
    question_fr: "Sur combien de temps s'étend le madd naturel ?",
    question_en: "How many counts does natural madd last?",
    option1_ar: "حركتان",
    option2_ar: "أربع حركات",
    option3_ar: "ست حركات",
    option4_ar: "حركة واحدة",
    option1_fr: "Deux temps",
    option2_fr: "Quatre temps",
    option3_fr: "Six temps",
    option4_fr: "Un temps",
    option1_en: "Two counts",
    option2_en: "Four counts",
    option3_en: "Six counts",
    option4_en: "One count",
    bonne_reponse: "1",
    explication_ar: "المد الطبيعي حركتان.",
    explication_fr: "Le madd naturel vaut deux temps.",
    explication_en: "Natural madd lasts two counts.",
  } as const;
  const entete = COLONNES_MODELE.map(celluleModele).join(",");
  const valeurs = COLONNES_MODELE.map((colonne) => celluleModele(exemple[colonne as keyof typeof exemple] ?? "")).join(",");
  return `\uFEFF${entete}\n${valeurs}\n`;
}
