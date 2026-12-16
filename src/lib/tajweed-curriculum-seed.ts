/**
 * V5-6.83 — Le programme de Tajwid, en donnees semables (P1).
 *
 * Ce fichier ne parle pas a la base : il decrit ce qui doit y entrer la premiere
 * fois. C'est volontaire, pour trois raisons.
 *
 *  1. **La migration ne seme rien.** Une migration qui insere des lignes est une
 *     migration qu'on ne peut pas rejouer sans doublon ; celle-ci ne cree que des
 *     tables. Le semis se fait par `ensureTajweedCurriculum()`, idempotent, comme
 *     celui de la banque de questions (`ensureQuizBank`).
 *  2. **Ce qui est semable est testable sans PostgreSQL.** Les invariants qui
 *     protegent les acquis des eleves sont verifies en test unitaire : dix
 *     identifiants de regle conserves, meme rattachement aux niveaux que le
 *     referentiel statique, aucun cycle de prerequis.
 *  3. **Le referentiel statique reste la reference de comparaison.** Tant que le
 *     semis n'a pas eu lieu, l'application continue de lire
 *     `src/lib/tajweed-curriculum.ts`. Le passage a la base ne doit rien changer
 *     pour un eleve : c'est ce que verifie `tests/unit/tajweed-curriculum-seed.test.ts`.
 *
 * RIWAYAH — L'ecole suit Hafs ʿan ʿAsim (Tayyibat al-Nashr). Aucune regle semeе
 * ne porte pourtant de `riwayah` : tant qu'un enseignant qualifie n'a pas valide
 * le contenu propre a la tradition, une regle reste commune a toutes. Le champ
 * existe, il n'est pas rempli.
 */

export type Localised = { fr: string; en: string; ar: string };

export type NiveauSeed = {
  slug: string;
  position: number;
  title: Localised;
  intent: Localised;
  status: "draft" | "active" | "archived";
};

export type CategorieSeed = {
  slug: string;
  position: number;
  title: Localised;
  summary: Localised;
  status: "draft" | "active" | "archived";
};

export type RegleSeed = {
  variant: string;
  categorie: string;
  position: number;
  title: Localised;
  status: "draft" | "active" | "archived";
};

/**
 * Cinq niveaux, dans l'ordre propose par le client.
 *
 * Les quatre premiers reprennent **exactement** le rattachement de regles du
 * referentiel statique : un eleve dont la regle `muttasil` est acquise reste au
 * meme endroit de la progression apres le semis. Le cinquieme (الإتقان) est neuf
 * et volontairement vide : il n'accueille rien tant qu'un enseignant n'y place
 * pas des regles. Un niveau vide n'est pas un niveau « acquis ».
 */
export const NIVEAUX: NiveauSeed[] = [
  {
    slug: "fondations",
    position: 1,
    title: { fr: "Fondations", en: "Foundation", ar: "المستوى التمهيدي" },
    intent: {
      fr: "Les deux temps qu’on entend dans chaque mot : le madd naturel, et la ghunnah renforcée.",
      en: "The two counts heard in every word: natural madd and doubled ghunnah.",
      ar: "المدان اللذان يُسمعان في كل كلمة: المد الطبيعي والغنة المشددة.",
    },
    status: "active",
  },
  {
    slug: "rencontres",
    position: 2,
    title: { fr: "Rencontres de lettres", en: "Beginner", ar: "المستوى المبتدئ" },
    intent: {
      fr: "Quand une lettre en rencontre une autre : la ghunnah se cache, s’assimile ou se change.",
      en: "When one letter meets another: ghunnah concealed, merged or converted.",
      ar: "عند لقاء الحروف: الغنة تُخفى أو تُدغم أو تُقلب.",
    },
    status: "active",
  },
  {
    slug: "allongements",
    position: 3,
    title: { fr: "Allongements", en: "Intermediate", ar: "المستوى المتوسط" },
    intent: {
      fr: "Le madd qui se prolonge dans le mot (connecté) ou à travers deux mots (séparé).",
      en: "Madd extended within a word (connected) or across two words (separated).",
      ar: "المد المتصل والمنفصل.",
    },
    status: "active",
  },
  {
    slug: "maitrise",
    position: 4,
    title: { fr: "Cas de maîtrise", en: "Advanced", ar: "المستوى المتقدم" },
    intent: {
      fr: "Compter jusqu’à six temps, et les lettres qui rebondissent — deux gestes qui demandent de l’oreille.",
      en: "Counting to six, and the letters that bounce — two gestures that need a trained ear.",
      ar: "العد إلى ست حركات وحروف القلقلة.",
    },
    status: "active",
  },
  {
    slug: "itqan",
    position: 5,
    title: { fr: "Itqân", en: "Mastery", ar: "مستوى الإتقان" },
    intent: {
      fr: "Règles combinées, récitation appliquée et évaluations complètes. Niveau vide au départ : rien n’y est déclaré acquis.",
      en: "Combined rules, applied recitation and comprehensive assessment. Empty at first: nothing is declared mastered there.",
      ar: "قواعد مجتمعة وتلاوة تطبيقية واختبارات شاملة. فارغ في البداية: لا يُحتسب فيه شيء محققًا.",
    },
    status: "active",
  },
];

/**
 * Les quinze categories du programme propose par le client.
 *
 * Quatre portent deja des regles et sortent `active` ; les onze autres sortent
 * `draft` : elles existent comme structure a remplir, elles ne sont pas servies
 * aux eleves tant qu'un enseignant n'a pas approuve leur contenu. Une categorie
 * vide affichee comme disponible serait une promesse que le systeme ne tient pas.
 */
export const CATEGORIES: CategorieSeed[] = [
  { slug: "mabadi", position: 1, status: "draft",
    title: { fr: "Principes du Tajwid", en: "Introduction to Tajweed", ar: "مبادئ علم التجويد" },
    summary: { fr: "Définition, objectifs, erreur manifeste et erreur cachée.", en: "Definition, objectives, manifest and hidden errors.", ar: "تعريف التجويد وأهدافه واللحن الجلي والخفي." } },
  { slug: "makharij", position: 2, status: "draft",
    title: { fr: "Points d’articulation", en: "Articulation points", ar: "مخارج الحروف" },
    summary: { fr: "Les cinq zones : gorge, langue, lèvres, cavité, nez.", en: "The five zones: throat, tongue, lips, cavity, nose.", ar: "الجوف والحلق واللسان والشفتان والخيشوم." } },
  { slug: "sifat", position: 3, status: "draft",
    title: { fr: "Caractéristiques des lettres", en: "Letter characteristics", ar: "صفات الحروف" },
    summary: { fr: "Hams et jahr, chidda et rakhâwa, istiʿlâʾ et istifâl, et les autres.", en: "Hams and jahr, chidda and rakhawa, isti'la and istifal, and the rest.", ar: "الهمس والجهر والشدة والرخاوة والاستعلاء والاستفال وغيرها." } },
  { slug: "noon-tanween", position: 4, status: "active",
    title: { fr: "Nûn sâkina et tanwîn", en: "Noon Sakinah and Tanween", ar: "أحكام النون الساكنة والتنوين" },
    summary: { fr: "Izhâr, idghâm, iqlâb, ikhfâʾ — et les cas propres à la transmission.", en: "Izhar, idgham, iqlab, ikhfa — and transmission-specific cases.", ar: "الإظهار والإدغام والإقلاب والإخفاء." } },
  { slug: "meem-sakinah", position: 5, status: "draft",
    title: { fr: "Mîm sâkina", en: "Meem Sakinah", ar: "أحكام الميم الساكنة" },
    summary: { fr: "Ikhfâʾ et idghâm labiaux, izhâr labial.", en: "Labial ikhfa and idgham, labial izhar.", ar: "الإخفاء الشفوي والإدغام الشفوي والإظهار الشفوي." } },
  { slug: "ghunnah", position: 6, status: "active",
    title: { fr: "Ghunnah des lettres doublées", en: "Ghunnah", ar: "أحكام النون والميم المشددتين" },
    summary: { fr: "La ghunnah et ses degrés.", en: "Ghunnah and its degrees.", ar: "الغنة ومراتبها." } },
  { slug: "madd", position: 7, status: "active",
    title: { fr: "Règles du madd", en: "Madd rules", ar: "أحكام المدود" },
    summary: { fr: "Naturel, connecté, séparé, obligatoire, et les madd propres à la transmission.", en: "Natural, connected, separated, obligatory, and transmission-specific madd.", ar: "المد الطبيعي والمتصل والمنفصل واللازم." } },
  { slug: "qalqalah", position: 8, status: "active",
    title: { fr: "Qalqalah", en: "Qalqalah", ar: "القلقلة" },
    summary: { fr: "Lettres de la qalqalah et ses deux degrés, à l’arrêt et en liaison.", en: "Qalqalah letters and its two degrees, in pause and in liaison.", ar: "حروف القلقلة ومراتبها عند الوصل والوقف." } },
  { slug: "tafkheem", position: 9, status: "draft",
    title: { fr: "Emphase et allègement", en: "Heavy and light pronunciation", ar: "التفخيم والترقيق" },
    summary: { fr: "Lettres d’istiʿlâʾ, règles du râ et du lâm, sort de l’alif.", en: "Isti'la letters, rules of ra and lam, the alif.", ar: "حروف الاستعلاء وأحكام الراء واللام والألف." } },
  { slug: "lamat", position: 10, status: "draft",
    title: { fr: "Règles du lâm", en: "Lam rules", ar: "أحكام اللامات" },
    summary: { fr: "Lâm solaire et lunaire, du nom, du verbe, de la lettre, de l’impératif.", en: "Solar and lunar lam, of the noun, verb, letter and imperative.", ar: "اللام الشمسية والقمرية ولام الفعل والاسم والحرف والأمر." } },
  { slug: "relations", position: 11, status: "draft",
    title: { fr: "Relations entre lettres", en: "Letter relationships", ar: "العلاقات بين الحروف" },
    summary: { fr: "Mutamâthil, mutajânis, mutaqârib, mutabâʿid.", en: "Identical, homogeneous, close and distant letters.", ar: "المتماثلان والمتجانسان والمتقاربان والمتباعدان." } },
  { slug: "hamzat", position: 12, status: "draft",
    title: { fr: "Hamza de liaison et de coupe", en: "Hamzah rules", ar: "همزتا الوصل والقطع" },
    summary: { fr: "Commencer et lier : ce qui se prononce, ce qui tombe.", en: "Starting and joining: what is pronounced, what drops.", ar: "أحكام الابتداء وأحكام الوصل." } },
  { slug: "waqf", position: 13, status: "draft",
    title: { fr: "Arrêt et reprise", en: "Stopping and starting", ar: "الوقف والابتداء" },
    summary: { fr: "Arrêt complet, suffisant, bon, mauvais, et les signes du mushaf.", en: "Complete, sufficient, good and bad stops, and the mushaf marks.", ar: "الوقف التام والكافي والحسن والقبيح وعلاماته." } },
  { slug: "riwayah", position: 14, status: "draft",
    title: { fr: "Propre à la transmission", en: "Riwayah-specific rules", ar: "أحكام خاصة بالرواية" },
    summary: { fr: "Ce qui ne vaut que pour la transmission adoptée. Contenu non publiable sans validation.", en: "What applies only to the adopted transmission. Not publishable without validation.", ar: "ما يخص الرواية المعتمدة. لا يُنشر دون تحقق." } },
  { slug: "application", position: 15, status: "draft",
    title: { fr: "Application complète", en: "Comprehensive practice", ar: "التطبيق الشامل" },
    summary: { fr: "Extraction des règles, récitation appliquée, examens complets.", en: "Rule extraction, applied recitation, comprehensive exams.", ar: "استخراج الأحكام والتلاوة التطبيقية والاختبارات الشاملة." } },
];

/**
 * Les dix regles du moteur. `variant` est l'identifiant historique : il ne bouge
 * jamais, c'est lui qui relie une regle a des milliers de reponses deja notees.
 *
 * Note de correction : `sughra` et `kubra` sont les DEGRES DE LA QALQALAH pour le
 * moteur (`FAMILY` dans `tajweed-quiz.ts` : `qalqalah: ["sughra", "kubra"]`),
 * alors que `RULE_LABELS` les intitule « Ghunnah sughra / kubra ». Les titres
 * semes ici suivent le moteur. L'ecart dans `RULE_LABELS` est signale au client,
 * pas corrige d'office : ce libelle s'affiche deja a des eleves.
 */
export const REGLES: RegleSeed[] = [
  { variant: "tabeei", categorie: "madd", position: 1, status: "active",
    title: { fr: "Madd tabeei", en: "Natural madd", ar: "المد الطبيعي" } },
  { variant: "mushaddadah", categorie: "ghunnah", position: 2, status: "active",
    title: { fr: "Ghunnah mushaddadah", en: "Doubled ghunnah", ar: "الغنة المشددة" } },
  { variant: "ikhfa", categorie: "noon-tanween", position: 3, status: "active",
    title: { fr: "Ikhfâʾ", en: "Ikhfa", ar: "الإخفاء" } },
  { variant: "idgham", categorie: "noon-tanween", position: 4, status: "active",
    title: { fr: "Idghâm", en: "Idgham", ar: "الإدغام" } },
  { variant: "iqlab", categorie: "noon-tanween", position: 5, status: "active",
    title: { fr: "Iqlâb", en: "Iqlab", ar: "الإقلاب" } },
  { variant: "muttasil", categorie: "madd", position: 6, status: "active",
    title: { fr: "Madd muttasil", en: "Connected madd", ar: "المد المتصل" } },
  { variant: "munfasil", categorie: "madd", position: 7, status: "active",
    title: { fr: "Madd munfasil", en: "Separated madd", ar: "المد المنفصل" } },
  { variant: "lazim", categorie: "madd", position: 8, status: "active",
    title: { fr: "Madd lâzim", en: "Obligatory madd", ar: "المد اللازم" } },
  { variant: "sughra", categorie: "qalqalah", position: 9, status: "active",
    title: { fr: "Qalqalah sughrâ", en: "Minor qalqalah", ar: "القلقلة الصغرى" } },
  { variant: "kubra", categorie: "qalqalah", position: 10, status: "active",
    title: { fr: "Qalqalah kubrâ", en: "Major qalqalah", ar: "القلقلة الكبرى" } },
];

/**
 * Rattachement niveau <-> regle. Identique, au nom pres des niveaux, a ce que
 * declare le referentiel statique — c'est la condition pour qu'aucun acquis ne
 * change de place apres le semis.
 */
export const NIVEAU_REGLES: Record<string, string[]> = {
  fondations: ["tabeei", "mushaddadah"],
  rencontres: ["ikhfa", "idgham", "iqlab"],
  allongements: ["muttasil", "munfasil"],
  maitrise: ["lazim", "sughra", "kubra"],
  itqan: [],
};

/**
 * Prerequis entre regles. Ils ne sont **pas encore appliques** (aucun ecran ne
 * verrouille sur cette base) : ils sont semes pour que le P1b les utilise sans
 * nouvelle migration. Le test verifie l'absence de cycle.
 */
export const PREREQUIS: Array<[string, string]> = [
  ["mushaddadah", "tabeei"],
  ["ikhfa", "mushaddadah"],
  ["idgham", "mushaddadah"],
  ["iqlab", "mushaddadah"],
  ["muttasil", "tabeei"],
  ["munfasil", "tabeei"],
  ["lazim", "muttasil"],
  ["sughra", "tabeei"],
  ["kubra", "sughra"],
];

/** La Riwayah choisie par l'ecole — ecrite seulement apres validation enseignante. */
export const RIWAYAH_ECHELLE = "hafs" as const;
export const TARIQ_ECHELLE = null;

/** Politique de maitrise par defaut : celle qui etait codee en dur avant ce lot. */
export const MAITRISE_DEFAUT = { minAnswers: 5, rate: 80 } as const;
