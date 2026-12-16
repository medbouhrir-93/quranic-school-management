/**
 * V5-6.81 — Quelle langue afficher quand deux sources se contredisent.
 *
 * L'audit du 05/12 a trouvé un défaut qui n'était pas une traduction manquante :
 * les deux écoles lisaient la langue à **deux endroits différents**.
 *
 *   · Otrojah lisait le cookie (`noor_lang`), puis un effet écrasait ce choix
 *     avec `users.language` — la langue du compte, figée au rendu serveur ;
 *   · Ahl Al-Quran ne lisait que `aq_users.language` et ignorait le cookie.
 *
 * Conséquence, telle qu'elle s'est manifestée : on choisit l'arabe, la page
 * revient en français au chargement suivant, et le choix est même réécrit dans
 * le cookie au passage. L'utilisateur ne se trompe pas : c'est nous qui
 * annulons son geste.
 *
 * La règle est désormais unique, et elle tient en une phrase : **un choix
 * explicite sur cet appareil gagne ; à défaut, la préférence du compte.** Le
 * compte n'est jamais une raison d'écraser un geste, seulement un point de
 * départ quand aucun geste n'a eu lieu.
 *
 * `resoudreLangue` est pure : elle ne lit ni cookie ni base, elle prend les deux
 * valeurs et décide. C'est ce qui permet de la tester, et de nommer le défaut
 * dans un test plutôt que dans un souvenir.
 */
import { isLocale, type Locale } from "@/i18n/locales";

export type SourceLangue = "cookie" | "compte" | "defaut";

export type DecisionLangue = {
  /** Langue à afficher. */
  langue: Locale;
  /** D'où elle vient — utile au diagnostic, jamais affiché tel quel. */
  source: SourceLangue;
  /**
   * Vrai quand le cookie et le compte disent deux choses différentes et que le
   * code doit aligner le compte sur le choix de l'appareil. On aligne le
   * compte ; on ne force jamais l'affichage.
   */
  alignerCompte: Locale | null;
};

export function resoudreLangue(input: {
  /** Valeur brute du cookie `noor_lang`, telle qu'elle arrive. */
  cookie?: string | null;
  /** Langue enregistrée sur le compte (users.language ou aq_users.language). */
  compte?: string | null;
  /** Langue de dernier recours de l'école (Ahl Al-Quran : « ar »). */
  defaut: Locale;
}): DecisionLangue {
  const cookie = input.cookie && isLocale(input.cookie) ? input.cookie : null;
  const compte = input.compte && isLocale(input.compte) ? input.compte : null;

  if (cookie) {
    return {
      langue: cookie,
      source: "cookie",
      // Le compte dit autre chose : on le met à jour, sans toucher à l'écran.
      alignerCompte: compte && compte !== cookie ? cookie : null,
    };
  }
  if (compte) return { langue: compte, source: "compte", alignerCompte: null };
  return { langue: input.defaut, source: "defaut", alignerCompte: null };
}

/** Lit `noor_lang` dans le navigateur. Côté serveur, passer par requestLocale(). */
export function lireCookieLangue(nomCookie: string): string | null {
  if (typeof document === "undefined") return null;
  const trouve = document.cookie
    .split(";")
    .map((morceau) => morceau.trim())
    .find((morceau) => morceau.startsWith(nomCookie + "="));
  return trouve ? decodeURIComponent(trouve.slice(nomCookie.length + 1)) : null;
}
