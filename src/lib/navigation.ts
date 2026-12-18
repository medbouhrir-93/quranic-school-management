/**
 * V5-6.63 — La navigation, ramenée de quatorze entrées à dix.
 *
 * Le constat, tel qu'il a été formulé : « il y a beaucoup de diapositives qui
 * montrent la même chose ». C'était vrai, et de trois façons :
 *
 *  1. **deux tableaux de bord** — « Vue d'ensemble » et « Centre de contrôle »
 *     répondaient à la même question (« où en est l'école ? ») avec deux écrans ;
 *  2. **deux écrans pour l'argent** — « Finances » et « Relances de paiement »,
 *     alors que les relances ne concernent que les impayés du même registre ;
 *  3. **deux écrans pour l'enfant** — « Cercle familial » et « Parcours et
 *     récompenses » affichaient les mêmes souvenirs, les mêmes retours et les
 *     mêmes badges, l'un en liste et l'autre en carte.
 *
 * La règle retenue ici : **une entrée = une question**. Quand deux écrans
 * répondent à la même question, ils deviennent deux *sections* d'une même
 * entrée — la liste verticale du 6.48, un seul panneau ouvert à la fois — et non
 * deux diapositives concurrentes. Rien n'est supprimé du produit : tout ce qui
 * était atteignable le reste, par la section ou par le lien direct.
 *
 * Ce module est pur : pas de React, pas d'icône, pas de dictionnaire. Il décrit
 * la carte, et `dashboard-app.tsx` la dessine. C'est ce qui permet de vérifier
 * par un test qu'aucune entrée ne dépasse dix, qu'aucune section n'est en
 * double, et que chaque ancienne adresse (`#journey`, `#reminders`,
 * `#quran-games`) mène encore quelque part.
 */

import { permissionsFor } from "@/lib/permissions";

export type NavRole = "admin" | "teacher" | "parent" | "student";

export type NavSection = {
  /** Identifiant de section, unique dans toute la carte. */
  id: string;
  /** Clé de traduction du titre de la section. */
  labelKey: string;
  /** Rôles autorisés ; absent = tous les rôles de l'entrée. */
  roles?: NavRole[];
};

export type NavGroup = {
  /** Identifiant de l'entrée — c'est aussi l'identifiant de la vue. */
  id: string;
  labelKey: string;
  roles: NavRole[];
  /**
   * V5-6.66 — Le droit qui ouvre l'entrée, quand il y en a un.
   *
   * `roles` dit à qui l'entrée appartient **par défaut** ; `permission` dit ce
   * qu'il faut détenir quand l'école a configuré ses rôles. Les deux sont
   * volontairement conservés : le rôle reste la règle de repli si la table des
   * rôles n'est pas encore appliquée (base d'un client qui n'a pas migré).
   */
  permission?: string;
  /**
   * Sections de l'entrée. Absent = l'entrée ouvre un écran unique (pas de
   * sous-navigation).
   */
  sections?: NavSection[];
  /** Entrée qui quitte l'application (page serveur) au lieu de changer de vue. */
  href?: string;
};

const ALL: NavRole[] = ["admin", "teacher", "parent", "student"];
const STAFF: NavRole[] = ["admin", "teacher"];

/**
 * La carte. L'ordre est celui de la lecture : d'abord ce que tout le monde
 * regarde le matin, ensuite le travail quotidien, puis l'administration.
 */
export const NAV_GROUPS: readonly NavGroup[] = [
  { id: "overview", labelKey: "nav.overview", roles: ALL },
  { id: "learning", labelKey: "nav.learning", roles: ALL, permission: "learning.own" },
  { id: "quran", labelKey: "nav.studio", roles: ALL, permission: "studio.use" },
  {
    id: "practice",
    labelKey: "nav.practice",
    roles: ALL,
    permission: "practice.use",
    sections: [
      { id: "quran-games", labelKey: "nav.games" },
      { id: "nourania", labelKey: "nav.nourania" },
    ],
  },
  // V5-6.72 — « Élèves » et « Outils pédagogiques » ne sont plus des diapositives :
  // ce sont deux **sections** de Gestion de l'école depuis le 6.68, et elles y
  // ouvrent exactement les mêmes composants. Deux portes pour un même écran,
  // c'était un doublon ; il n'en reste qu'une, et les adresses `#students` et
  // `#teaching` continuent d'ouvrir la bonne section (voir LEGACY_TARGETS).
  { id: "school", labelKey: "nav.school", roles: STAFF, permission: "school.view" },
  {
    id: "family",
    labelKey: "nav.family",
    roles: ["admin", "parent", "student"],
    permission: "family.view",
    sections: [
      { id: "circle", labelKey: "nav.familyCircle" },
      { id: "journey", labelKey: "nav.journey" },
    ],
  },
  {
    id: "finance",
    labelKey: "nav.finance",
    roles: ["admin"],
    permission: "finance.view",
    sections: [
      { id: "registers", labelKey: "nav.financeRegisters" },
      { id: "reminders", labelKey: "nav.reminders" },
    ],
  },
  { id: "calendar", labelKey: "nav.calendar", roles: ALL },
];

/**
 * Les anciennes adresses. Chacune reste valable : un lien partagé, un favori ou
 * un `#hash` laissé dans un navigateur ne doit pas ouvrir le vide. La valeur est
 * la cible (entrée + section) qui la remplace.
 */
export const LEGACY_TARGETS: Readonly<Record<string, { view: string; section: string | null }>> = {
  // Deux écrans pour l'argent → une entrée, deux sections.
  reminders: { view: "finance", section: "reminders" },
  // Deux écrans pour l'enfant → une entrée, deux sections.
  journey: { view: "family", section: "journey" },
  // Deux écrans pour la pratique → une entrée, deux sections.
  "quran-games": { view: "practice", section: "quran-games" },
  nourania: { view: "practice", section: "nourania" },
  // Deux tableaux de bord → un seul. Le centre de contrôle reste une page, mais
  // il n'a plus sa propre diapositive : il est ouvert depuis la vue d'ensemble.
  "control-center": { view: "overview", section: null },
  // V5-6.72 — Les deux diapositives retirées deviennent des sections. Un favori,
  // un lien partagé ou un `#hash` laissé dans un navigateur ouvre toujours le
  // même contenu, au même endroit.
  students: { view: "school", section: "students" },
  teaching: { view: "school", section: "teaching" },
};

/**
 * Les rôles que la carte nomme. Un rôle hors de cette liste est un rôle
 * **personnalisé**, créé par une école depuis la migration 0031 : il n'a pas sa
 * place dans une liste écrite avant lui, et c'est son droit qui doit l'ouvrir.
 */
const KNOWN_ROLES = new Set<string>(["admin", "teacher", "parent", "student"]);

/** Le rôle peut-il ouvrir l'entrée ? (liste de la carte) */
export function canSeeGroup(group: NavGroup, role: string): boolean {
  return group.roles.includes(role as NavRole);
}

/**
 * L'entrée est-elle ouverte, compte tenu des droits **réellement détenus** ?
 *
 * `granted` absent ⇒ on applique les défauts du rôle (`permissionsFor`), ce qui
 * reproduit exactement la navigation du lot 6.63. Dès que l'école a configuré ses
 * rôles, c'est le tableau reçu du serveur qui décide — et lui seul.
 */
export function canOpenGroup(group: NavGroup, role: string, granted?: readonly string[] | null): boolean {
  const personnalise = !KNOWN_ROLES.has(role);
  if (group.permission) {
    // V5-7.03 — Quand le serveur a envoyé les droits réels, **ce sont eux qui
    // décident**, pour tous les rôles. Un rôle personnalisé n'est pas dans les
    // listes de la carte : le nom du rôle ne peut donc plus être la règle.
    if (granted) return granted.includes(group.permission);
    if (personnalise) return false;
    return canSeeGroup(group, role) && permissionsFor(role, null).includes(group.permission);
  }
  // Entrée sans droit dédié : elle reste réservée aux rôles que la carte nomme.
  return !personnalise && canSeeGroup(group, role);
}

/** L'entrée, par identifiant. `null` si elle n'existe pas. */
export function groupById(id: string): NavGroup | null {
  return NAV_GROUPS.find((group) => group.id === id) ?? null;
}

/** Les entrées visibles pour un rôle, dans l'ordre de la carte. */
export function groupsForRole(role: string, granted?: readonly string[] | null): NavGroup[] {
  return NAV_GROUPS.filter((group) => canOpenGroup(group, role, granted));
}

/** Les sections d'une entrée visibles pour un rôle (toutes si l'entrée n'en a pas). */
export function sectionsForRole(group: NavGroup, role: string): NavSection[] {
  const sections = group.sections ?? [];
  // Un rôle personnalisé n'a pas de section à son nom : s'il peut ouvrir
  // l'entrée, il en voit les sections. L'inverse — ouvrir une entrée vide —
  // serait un écran sans contenu, donc un défaut déguisé en succès.
  if (!KNOWN_ROLES.has(role)) return sections;
  return sections.filter((section) => (section.roles ?? group.roles).includes(role as NavRole));
}

/** Première section accessible — la section par défaut d'une entrée. */
export function defaultSectionId(group: NavGroup, role: string): string | null {
  return sectionsForRole(group, role)[0]?.id ?? null;
}

/**
 * Résout une cible de navigation (identifiant d'entrée, identifiant de section,
 * ou ancienne adresse) en `{ view, section }` accessibles au rôle.
 *
 * Une cible inconnue, ou interdite au rôle, retombe sur la vue d'ensemble : une
 * navigation qui laisse un écran blanc n'est pas une navigation.
 */
export function resolveNavTarget(target: string, role: NavRole, granted?: readonly string[] | null): { view: string; section: string | null } {
  const clean = typeof target === "string" ? target.trim().replace(/^#/, "") : "";
  const fallback = { view: groupsForRole(role, granted)[0]?.id ?? "overview", section: null };

  const legacy = LEGACY_TARGETS[clean];
  if (legacy) {
    const group = groupById(legacy.view);
    if (!group || !canOpenGroup(group, role, granted)) return fallback;
    const sections = sectionsForRole(group, role);
    // V5-6.72 — Une entrée peut porter ses sections **dans son écran** (c'est le
    // cas de Gestion de l'école, onze sections dessinées par `school-admin.tsx`)
    // et non dans la carte. Dans ce cas la section demandée est transmise telle
    // quelle : c'est l'écran qui sait si elle existe et si le rôle y a droit.
    if (!group.sections?.length) return { view: group.id, section: legacy.section ?? null };
    const wanted = legacy.section && sections.some((section) => section.id === legacy.section)
      ? legacy.section
      : defaultSectionId(group, role);
    return { view: group.id, section: wanted };
  }

  const direct = groupById(clean);
  if (direct && canOpenGroup(direct, role, granted)) {
    return { view: direct.id, section: defaultSectionId(direct, role) };
  }

  // Une section nommée directement (`#journey` est déjà couvert, mais une section
  // future peut être adressée sans passer par son entrée).
  for (const group of groupsForRole(role, granted)) {
    const section = sectionsForRole(group, role).find((item) => item.id === clean);
    if (section) return { view: group.id, section: section.id };
  }

  return fallback;
}

/** La section réellement affichée : celle demandée si elle est permise, sinon la première. */
export function activeSection(group: NavGroup, role: NavRole, requested: string | null | undefined): string | null {
  const sections = sectionsForRole(group, role);
  if (!sections.length) return null;
  return sections.some((section) => section.id === requested) ? String(requested) : sections[0].id;
}

/** Nombre d'entrées visibles — sert au test « la navigation tient en dix lignes ». */
export function navSize(role: NavRole, granted?: readonly string[] | null): number {
  return groupsForRole(role, granted).length;
}

/** Toutes les sections de la carte, à plat (contrôle des doublons). */
export function allSections(): { group: string; section: NavSection }[] {
  return NAV_GROUPS.flatMap((group) => (group.sections ?? []).map((section) => ({ group: group.id, section })));
}
