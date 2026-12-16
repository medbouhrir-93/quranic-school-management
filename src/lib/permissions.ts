/**
 * V5-6.65 — Le catalogue des droits, et les droits par défaut.
 *
 * Jusqu'ici, « qui peut quoi » était écrit en dur à trois endroits : le rôle dans
 * `users.role`, les listes `roles: [...]` de la navigation, et les `if (user.role
 * === "admin")` semés dans les écrans. Changer un droit voulait dire changer du
 * code, dans plusieurs fichiers, sans trace.
 *
 * Ce module pose le vocabulaire — quinze droits nommés — et les valeurs par
 * défaut, qui **reproduisent exactement le comportement actuel** : si personne ne
 * touche à rien, la plateforme se comporte comme avant ce lot. Vérifié par test.
 *
 * Ce module est pur : pas de React, pas de base. La lecture et l'écriture en base
 * sont dans `src/lib/roles.ts`, la route dans `/api/admin/roles`.
 */

export type PermissionGroup = "pilotage" | "eleves" | "pedagogie" | "argent" | "administration";

export type Permission = {
  /** Clé stable, utilisée en base et dans le code. Ne change jamais. */
  key: string;
  group: PermissionGroup;
  /** Libellé lisible, traduit par le dictionnaire (clé = phrase anglaise). */
  label: string;
  /** Une ligne : ce que le droit autorise vraiment. */
  hint: string;
};

/**
 * Les droits. Volontairement peu nombreux : un droit par **question**, pas un
 * droit par bouton. Au-delà, la matrice devient une seconde application à
 * maintenir, et personne ne sait plus ce qu'un rôle peut faire.
 */
export const PERMISSIONS: readonly Permission[] = [
  // Pilotage
  { key: "school.view", group: "pilotage", label: "Open school management", hint: "People, classes, attendance, audit" },
  { key: "students.view", group: "eleves", label: "See the student directory", hint: "Names, levels, profiles" },
  { key: "students.edit", group: "eleves", label: "Enrol and edit students", hint: "Create, transfer, archive" },
  { key: "family.view", group: "eleves", label: "Open the family space", hint: "Progress, feedback, rewards" },
  { key: "learning.own", group: "pedagogie", label: "Follow own learning", hint: "Daily goal, Morajaa, revision queue" },
  { key: "teaching.manage", group: "pedagogie", label: "Manage assignments & evaluations", hint: "Homework, assessments, reports" },
  { key: "attendance.manage", group: "pedagogie", label: "Take and correct attendance", hint: "Student and teacher registers" },
  { key: "studio.use", group: "pedagogie", label: "Use the Quran studio", hint: "Read, listen, record" },
  { key: "practice.use", group: "pedagogie", label: "Use games & Nourania", hint: "Interactive practice" },
  // Argent
  { key: "finance.view", group: "argent", label: "See the school finances", hint: "Tuition, payroll, expenses" },
  { key: "finance.edit", group: "argent", label: "Edit financial entries", hint: "Create, settle, correct, cancel" },
  { key: "finance.followup", group: "argent", label: "Run payment follow-up", hint: "Reminders and unpaid invoices" },
  // Administration
  { key: "school.staff", group: "administration", label: "Manage staff", hint: "Hire, edit, archive employees" },
  { key: "audit.view", group: "administration", label: "Read the audit log", hint: "Who changed what, and when" },
  { key: "roles.manage", group: "administration", label: "Manage roles and permissions", hint: "Who may do what, in this school" },
];

export const PERMISSION_KEYS: readonly string[] = PERMISSIONS.map((permission) => permission.key);

/** Les rôles connus de la plateforme. `parent` n'existe pas côté Ahl Al-Quran. */
export const OTROJAH_ROLES = ["admin", "teacher", "parent", "student"] as const;
export const AHL_ROLES = ["admin", "teacher", "student"] as const;

const ALL = PERMISSION_KEYS.slice();

/**
 * Les droits par défaut. Ce tableau **est** la règle actuelle de la plateforme :
 * la direction peut tout, un enseignant tient ses classes, une famille voit son
 * enfant. Le test `permissions.test.ts` vérifie que la navigation par défaut est
 * identique à celle du lot précédent — sinon ce lot aurait changé les droits en
 * silence.
 */
export const DEFAULT_PERMISSIONS: Readonly<Record<string, readonly string[]>> = {
  admin: ALL,
  teacher: [
    "school.view", "students.view", "teaching.manage", "attendance.manage",
    // V5-6.74 — `audit.view` a quitté les défauts de l'enseignant : l'écran
    // exigeait déjà la direction, le droit disait le contraire. Le journal se lit
    // avec ce droit, et une école qui veut l'ouvrir à un rôle l'accorde.
    "studio.use", "practice.use", "learning.own",
  ],
  parent: ["family.view", "learning.own", "studio.use", "practice.use"],
  student: ["family.view", "learning.own", "studio.use", "practice.use"],
};

/** Les droits d'un rôle : ceux enregistrés s'ils existent, sinon les défauts. */
export function permissionsFor(role: string, stored?: readonly string[] | null): string[] {
  if (Array.isArray(stored)) return parsePermissions(stored);
  return [...(DEFAULT_PERMISSIONS[role] ?? [])];
}

/**
 * Nettoie une liste de droits : clés inconnues retirées, doublons retirés, ordre
 * du catalogue conservé. Une clé inconnue vient d'une version future ou d'une
 * requête forgée : elle n'ouvre rien.
 */
export function parsePermissions(input: unknown): string[] {
  if (!Array.isArray(input)) return [];
  const vus = new Set<string>();
  for (const item of input) {
    if (typeof item !== "string") continue;
    const key = item.trim();
    if (PERMISSION_KEYS.includes(key)) vus.add(key);
  }
  return PERMISSION_KEYS.filter((key) => vus.has(key));
}

/** Le droit est-il accordé ? */
export function hasPermission(granted: readonly string[] | null | undefined, key: string): boolean {
  if (!Array.isArray(granted)) return false;
  return granted.includes(key);
}

/** Le catalogue groupé, pour l'écran de gestion. Ordre d'affichage stable. */
export function permissionGroups(): { group: PermissionGroup; items: Permission[] }[] {
  const order: PermissionGroup[] = ["pilotage", "eleves", "pedagogie", "argent", "administration"];
  return order.map((group) => ({ group, items: PERMISSIONS.filter((permission) => permission.group === group) }));
}

/** « 8 droits sur 15 » — le compteur affiché à côté d'un rôle. */
export function summarize(granted: readonly string[]): { granted: number; total: number } {
  return { granted: parsePermissions([...granted]).length, total: PERMISSION_KEYS.length };
}

/** Ce qui a changé entre deux jeux de droits, pour le journal d'audit. */
export function diffPermissions(before: readonly string[], after: readonly string[]): { added: string[]; removed: string[] } {
  const avant = new Set(parsePermissions([...before]));
  const apres = new Set(parsePermissions([...after]));
  return {
    added: PERMISSION_KEYS.filter((key) => apres.has(key) && !avant.has(key)),
    removed: PERMISSION_KEYS.filter((key) => avant.has(key) && !apres.has(key)),
  };
}

/** Vrai quand le jeu enregistré est identique aux défauts (le rôle suit la plateforme). */
export function isDefault(role: string, stored: readonly string[] | null | undefined): boolean {
  if (!Array.isArray(stored)) return true;
  const defaults = DEFAULT_PERMISSIONS[role] ?? [];
  return parsePermissions([...defaults]).join(",") === parsePermissions([...stored]).join(",");
}

/** Les rôles d'une école : `parent` n'existe pas côté Ahl Al-Quran. */
export function rolesForSchool(school: "otrojah" | "ahl-alquran"): readonly string[] {
  return school === "ahl-alquran" ? AHL_ROLES : OTROJAH_ROLES;
}

/** Nom affiché d'un rôle (clé de dictionnaire `role.<clé>`). */
export function roleLabelKey(role: string): string {
  return `role.${role}`;
}
