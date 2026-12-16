/**
 * V5-6.79 — WhatsApp, **étape 1** : message prérempli, envoi manuel.
 *
 * Ce que cette étape fait, et ce qu'elle ne fait pas.
 *
 * `wa.me` ouvre WhatsApp avec un texte déjà écrit. L'école le relit, le corrige,
 * puis appuie sur « envoyer » elle-même. **Ouvrir WhatsApp n'est pas une
 * livraison** : aucun statut ne remonte, personne ne sait si le message est
 * parti. C'est pourquoi ce module ne renvoie jamais un objet de livraison — il
 * renvoie un lien, et rien d'autre. Les écrans qui l'utilisent doivent le dire.
 *
 * L'étape 2 (Plateforme WhatsApp Business : consentement, modèles approuvés,
 * statuts de livraison, refus, journal) demande un compte externe et une
 * validation ; elle n'est pas ici, et rien ne doit laisser croire qu'elle l'est.
 *
 * Pourquoi un module pur : un lien se teste, une conversation non. Les règles de
 * numéro, de variables et de modèles sont vérifiées par des tests unitaires, sans
 * base de données.
 */

/** Étape 1 = lien prérempli. Ne pas confondre avec une livraison suivie. */
export const WHATSAPP_STAGE = 1 as const;

/** Les cas d'envoi prévus par le contrat fonctionnel. */
export type WhatsappKind =
  | "absence"
  | "revision"
  | "hifz"
  | "homework"
  | "payment"
  | "meeting"
  | "cancellation"
  | "announcement"
  | "competition"
  | "achievement";

export type WhatsappLang = "fr" | "ar" | "en";

/**
 * Modèles par défaut, dans les trois langues. Ce sont des **valeurs de départ** :
 * une école doit pouvoir les réécrire (le contrat le demande), ce qui suppose un
 * stockage — il n'existe pas encore. Tant qu'il n'existe pas, ces textes sont
 * ceux qui s'affichent, et ils sont relus par un humain avant envoi.
 *
 * Les variables autorisées sont entre doubles accolades. Aucun modèle ne
 * contient de note, de moyenne ni de jugement : un message qui part chez un
 * parent ne doit pas contenir un chiffre que l'école n'a pas confirmé.
 *
 * La signature de l'école n'est **pas** une variable du modèle : elle est
 * ajoutée à la fin quand l'écran la connaît (voir `whatsappMessage`). Un modèle
 * qui exigerait `{{ecole}}` rendrait le message incomplet — donc le lien
 * refusé — partout où l'identité de l'école n'est pas disponible côté client,
 * ce qui est le cas aujourd'hui.
 */
export const WHATSAPP_TEMPLATES: Record<WhatsappKind, Record<WhatsappLang, string>> = {
  absence: {
    fr: "السلام عليكم، نود إعلامكم بغياب {{eleve}} اليوم. المرجو إخبارنا بالسبب.",
    ar: "السلام عليكم، نود إعلامكم بغياب {{eleve}} اليوم. المرجو إخبارنا بالسبب.",
    en: "Assalamu alaykum, we would like to let you know that {{eleve}} is absent today. Kindly tell us the reason.",
  },
  revision: {
    fr: "السلام عليكم، {{eleve}} لم يُنجز مراجعة {{date}}. نرجو تذكيره بمراجعته قبل الحصة القادمة.",
    ar: "السلام عليكم، {{eleve}} لم يُنجز مراجعة {{date}}. نرجو تذكيره بمراجعته قبل الحصة القادمة.",
    en: "Assalamu alaykum, {{eleve}} has not completed the revision of {{date}}. Please remind him before the next session.",
  },
  hifz: {
    fr: "السلام عليكم، حفظ {{eleve}} لِـ {{date}} جاهز للمراجعة. نرجو المتابعة في البيت.",
    ar: "السلام عليكم، حفظ {{eleve}} لِـ {{date}} جاهز للمراجعة. نرجو المتابعة في البيت.",
    en: "Assalamu alaykum, {{eleve}}'s memorisation of {{date}} is ready for review. Please follow up at home.",
  },
  homework: {
    fr: "السلام عليكم، تذكير بواجب {{eleve}} المُسلَّم يوم {{date}}. شكراً لكم.",
    ar: "السلام عليكم، تذكير بواجب {{eleve}} المُسلَّم يوم {{date}}. شكراً لكم.",
    en: "Assalamu alaykum, a reminder that {{eleve}}'s homework is due on {{date}}. Thank you.",
  },
  payment: {
    fr: "السلام عليكم، تذكير بخصوص {{type}} الخاص بـ {{eleve}} بمبلغ {{montant}}. المرجو التواصل مع الإدارة إن كان هناك ما يعيق الأداء.",
    ar: "السلام عليكم، تذكير بخصوص {{type}} الخاص بـ {{eleve}} بمبلغ {{montant}}. المرجو التواصل مع الإدارة إن كان هناك ما يعيق الأداء.",
    en: "Assalamu alaykum, a reminder about {{eleve}}'s {{type}} of {{montant}}. Please contact the office if anything is holding up payment.",
  },
  meeting: {
    fr: "السلام عليكم، نرجو تحديد موعد لقاء بخصوص {{eleve}}. المرجو إخبارنا بالوقت المناسب.",
    ar: "السلام عليكم، نرجو تحديد موعد لقاء بخصوص {{eleve}}. المرجو إخبارنا بالوقت المناسب.",
    en: "Assalamu alaykum, we would like to arrange a meeting about {{eleve}}. Please let us know a suitable time.",
  },
  cancellation: {
    fr: "السلام عليكم، نعتذر عن إلغاء حصة {{date}}. سيتم التعويض في أقرب وقت.",
    ar: "السلام عليكم، نعتذر عن إلغاء حصة {{date}}. سيتم التعويض في أقرب وقت.",
    en: "Assalamu alaykum, we are sorry to cancel the session of {{date}}. A replacement will be arranged soon.",
  },
  announcement: {
    fr: "السلام عليكم، {{texte}}",
    ar: "السلام عليكم، {{texte}}",
    en: "Assalamu alaykum, {{texte}}",
  },
  competition: {
    fr: "السلام عليكم، نشارككم خبر مشاركة {{eleve}} في مسابقة {{texte}}.",
    ar: "السلام عليكم، نشارككم خبر مشاركة {{eleve}} في مسابقة {{texte}}.",
    en: "Assalamu alaykum, we are glad to share that {{eleve}} took part in {{texte}}.",
  },
  achievement: {
    fr: "السلام عليكم، نتقدم بالتهاني لـ {{eleve}} على {{texte}}.",
    ar: "السلام عليكم، نتقدم بالتهاني لـ {{eleve}} على {{texte}}.",
    en: "Assalamu alaykum, congratulations to {{eleve}} on {{texte}}.",
  },
};

/**
 * Netttoie un numéro pour `wa.me`.
 *
 * `wa.me` veut un numéro international en chiffres, sans `+` ni espaces. Ce
 * module ne devine **jamais** l'indicatif pays tout seul : un « 514 555 0101 »
 * peut être canadien, français ou belge. Un numéro national n'est donc accepté
 * que si l'appelant fournit l'indicatif de l'école (`defaultCountryCode`), qui
 * vient d'un réglage et non d'une supposition.
 *
 * Règles : 8 à 15 chiffres (limite E.164), un `+` ou `00` initial vaut
 * international, 11 chiffres commençant par 1 aussi. Les zéros de tête d'un
 * numéro national sont retirés avant d'ajouter l'indicatif.
 */
export function normalizeWhatsappNumber(
  raw: string | null | undefined,
  options?: { defaultCountryCode?: string | null },
): string | null {
  if (typeof raw !== "string") return null;
  const net = raw.trim().replace(/[\s.\-()/]/g, "");
  if (!net) return null;

  let chiffres = net.replace(/\D/g, "");
  const international = net.startsWith("+") || net.startsWith("00") || (chiffres.length === 11 && chiffres.startsWith("1"));
  if (net.startsWith("00")) chiffres = chiffres.slice(2);

  if (!international) {
    const indicatif = (options?.defaultCountryCode ?? "").replace(/\D/g, "");
    if (!indicatif) return null;
    chiffres = indicatif + chiffres.replace(/^0+/, "");
  }

  if (chiffres.length < 8 || chiffres.length > 15) return null;
  return chiffres;
}

/**
 * Lien `wa.me`, ou `null` si le numéro est inutilisable.
 *
 * Un texte vide n'a pas de sens : on renvoie `null` plutôt qu'un lien qui
 * ouvrirait WhatsApp sans rien dedans.
 */
export function whatsappLink(input: {
  phone: string | null | undefined;
  text: string;
  defaultCountryCode?: string | null;
}): string | null {
  const numero = normalizeWhatsappNumber(input.phone, { defaultCountryCode: input.defaultCountryCode });
  const texte = (input.text ?? "").trim();
  if (!numero || !texte) return null;
  return `https://wa.me/${numero}?text=${encodeURIComponent(texte)}`;
}

/** Les variables `{{nom}}` réellement présentes dans un modèle, sans doublon. */
export function templateVariables(template: string): string[] {
  const vues = new Set<string>();
  for (const trouve of template.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)) vues.add(trouve[1]);
  return [...vues];
}

export type RenderResult = {
  /** Vrai seulement si toutes les variables du modèle ont une valeur non vide. */
  ok: boolean;
  /** Le texte, variables remplacées ; celles qui manquent restent visibles. */
  text: string;
  /** Les variables sans valeur — à montrer, jamais à masquer. */
  missing: string[];
};

/**
 * Remplace les variables d'un modèle.
 *
 * Une variable sans valeur **reste affichée** et le résultat est déclaré
 * incomplet. Le lien doit alors être refusé : un parent ne doit jamais recevoir
 * « bonjour , votre enfant a » avec un trou. Ce module ne remplit rien par
 * défaut, pas même un espace.
 */
export function renderWhatsappTemplate(
  template: string,
  values: Readonly<Record<string, string | number | null | undefined>>,
): RenderResult {
  const manquantes: string[] = [];
  const texte = template.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_entier, nom: string) => {
    const brut = values[nom];
    const valeur = brut === null || brut === undefined ? "" : String(brut).trim();
    if (!valeur) {
      if (!manquantes.includes(nom)) manquantes.push(nom);
      return `{{${nom}}}`;
    }
    return valeur;
  });
  return { ok: manquantes.length === 0, text: texte, missing: manquantes };
}

/**
 * Le message complet pour un cas, une langue, des valeurs.
 *
 * Une langue inconnue retombe sur le français plutôt que de renvoyer un vide :
 * un message dans la mauvaise langue reste lisible, un message vide non.
 */
export function whatsappMessage(input: {
  kind: WhatsappKind;
  lang: WhatsappLang | string;
  values: Readonly<Record<string, string | number | null | undefined>>;
}): RenderResult {
  const langues = WHATSAPP_TEMPLATES[input.kind];
  if (!langues) return { ok: false, text: "", missing: [] };
  const langue: WhatsappLang = input.lang === "ar" || input.lang === "en" ? input.lang : "fr";
  const rendu = renderWhatsappTemplate(langues[langue], input.values);
  const ecole = input.values.ecole === null || input.values.ecole === undefined ? "" : String(input.values.ecole).trim();
  if (!ecole) return rendu;
  return { ...rendu, text: `${rendu.text}\n— ${ecole}` };
}

/**
 * Le raccourci utilisé par les écrans : un lien seulement si le message est
 * complet **et** le numéro utilisable. Sinon, on explique pourquoi.
 */
export function whatsappReady(input: {
  kind: WhatsappKind;
  lang: WhatsappLang | string;
  values: Readonly<Record<string, string | number | null | undefined>>;
  phone: string | null | undefined;
  text?: string;
  defaultCountryCode?: string | null;
}): { link: string | null; text: string; reason: "ok" | "missing_variables" | "no_phone" | "bad_phone" } {
  const rendu = input.text !== undefined && input.text.trim()
    ? renderWhatsappTemplate(input.text, input.values)
    : whatsappMessage({ kind: input.kind, lang: input.lang, values: input.values });
  if (!rendu.ok) return { link: null, text: rendu.text, reason: "missing_variables" };
  if (!input.phone) return { link: null, text: rendu.text, reason: "no_phone" };
  const lien = whatsappLink({ phone: input.phone, text: rendu.text, defaultCountryCode: input.defaultCountryCode });
  if (!lien) return { link: null, text: rendu.text, reason: "bad_phone" };
  return { link: lien, text: rendu.text, reason: "ok" };
}
