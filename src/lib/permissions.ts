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
 * Les droits. Un droit par **geste qu'on peut refuser**, pas un droit par bouton.
 *
 * V5-7.00 (migration 0031) — le catalogue passe de 15 à 56 droits.
 *
 * Trois regles ont guide l'elargissement, et il faut les dire parce qu'elles
 * expliquent ce qui n'a PAS ete fait :
 *
 *  1. **Les 15 cles d'origine restent valides.** Aucune n'est renommee, aucune
 *     n'est retiree : une configuration enregistree avant 0031 continue de
 *     s'appliquer a l'identique, sans table de traduction. Chez le client, les
 *     sept roles sont a zero droit, mais une autre ecole pourrait avoir
 *     personnalise — et une migration qui traduit est une migration qui peut
 *     se tromper.
 *  2. **On ajoute un droit quand il ouvre un geste que le droit voisin n'ouvre
 *     pas.** `students.edit` inscrit et modifie ; `students.archive` archive et
 *     ne modifie rien. Deux gestes, deux droits.
 *  3. **On n'ajoute pas de doublon.** `tajwid.grade` n'existe pas en double de
 *     `tajwid.teach` : corriger une passation est un geste distinct de
 *     l'enseigner.
 */
export const PERMISSIONS: readonly Permission[] = [
  // Pilotage
  { key: "school.view", group: "pilotage", label: "Open school management", hint: "People, classes, attendance, audit" },
  { key: "students.view", group: "eleves", label: "See the student directory", hint: "Names, levels, profiles" },
  { key: "students.edit", group: "eleves", label: "Enrol and edit students", hint: "Create, transfer, archive" },
  { key: "students.archive", group: "eleves", label: "Archive or restore a student", hint: "Leaves the register, keeps the history" },
  { key: "students.transfer", group: "eleves", label: "Transfer a student between halaqas", hint: "Move without losing the record" },
  { key: "students.export", group: "eleves", label: "Export the student directory", hint: "CSV, per program and halaqa" },
  { key: "family.view", group: "eleves", label: "Open the family space", hint: "Progress, feedback, rewards" },
  { key: "family.manage", group: "eleves", label: "Manage families and guardians", hint: "Create a family, add a guardian, set the scope" },
  { key: "family.merge", group: "eleves", label: "Merge two families", hint: "Siblings registered twice, one household" },
  { key: "family.discount", group: "eleves", label: "Grant a family discount", hint: "Sibling rule, scholarship, credit" },
  { key: "learning.own", group: "pedagogie", label: "Follow own learning", hint: "Daily goal, Morajaa, revision queue" },
  { key: "teaching.manage", group: "pedagogie", label: "Manage assignments & evaluations", hint: "Homework, assessments, reports" },
  { key: "attendance.manage", group: "pedagogie", label: "Take and correct attendance", hint: "Student and teacher registers" },
  { key: "studio.use", group: "pedagogie", label: "Use the Quran studio", hint: "Read, listen, record" },
  { key: "practice.use", group: "pedagogie", label: "Use games & Nourania", hint: "Interactive practice" },
  { key: "groups.view", group: "pedagogie", label: "See halaqas and groups", hint: "Schedule, teacher, roster" },
  { key: "groups.manage", group: "pedagogie", label: "Create and edit halaqas", hint: "Open a group, assign its teacher" },
  { key: "attendance.justify", group: "pedagogie", label: "Rule on an absence justification", hint: "Accept or refuse a document" },
  { key: "attendance.export", group: "pedagogie", label: "Export attendance", hint: "Per period, per halaqa" },
  { key: "tajwid.view", group: "pedagogie", label: "See the Tajwid programme", hint: "Levels, rules, lessons" },
  { key: "tajwid.teach", group: "pedagogie", label: "Teach and place in Tajwid", hint: "Assign a level, open a lesson" },
  { key: "tajwid.grade", group: "pedagogie", label: "Grade a Tajwid recitation", hint: "Correct a passation, record mastery" },
  { key: "tajwid.curriculum", group: "pedagogie", label: "Edit the Tajwid curriculum", hint: "Categories, levels, rules, lessons" },
  { key: "tajwid.import", group: "pedagogie", label: "Import the Tajwid curriculum", hint: "CSV import, drafts first" },
  { key: "nourania.assign", group: "pedagogie", label: "Assign Nourania lessons", hint: "Unlock the next lesson" },
  { key: "nourania.review", group: "pedagogie", label: "Review Nourania work", hint: "Look at attempts and stars" },
  { key: "games.host", group: "pedagogie", label: "Host a live Quran game", hint: "Open a room, run the session" },
  { key: "games.create", group: "pedagogie", label: "Create a Quran game", hint: "Build a custom game from the bank" },
  { key: "games.settings", group: "pedagogie", label: "Configure the Quran games", hint: "Topics, difficulty, scoring" },
  { key: "studio.review", group: "pedagogie", label: "Review a studio recording", hint: "Listen, mark findings" },
  { key: "studio.settings", group: "pedagogie", label: "Configure the Quran studio", hint: "Reciter, storage, retention" },
  { key: "hifz.own", group: "pedagogie", label: "Follow own memorisation", hint: "Weekly plan, revision queue" },
  { key: "hifz.plan", group: "pedagogie", label: "Plan the weekly hifz", hint: "Set the surah range for a halaqa" },
  { key: "hifz.review", group: "pedagogie", label: "Review memorisation", hint: "Correct a revision session" },
  { key: "resources.view", group: "pedagogie", label: "Open the resource library", hint: "Sheets, audio, documents" },
  { key: "resources.manage", group: "pedagogie", label: "Add and organise resources", hint: "Upload, describe, retire" },
  // Argent
  { key: "finance.view", group: "argent", label: "See the school finances", hint: "Tuition, payroll, expenses" },
  // V5-7.03 -- Encaisser n'est pas corriger. La personne au guichet prend l'argent
  // et remet un recu ; elle n'annule pas un encaissement, ne corrige pas un solde
  // et ne depense pas. Ce droit etait noye dans `finance.edit`, ce qui obligeait a
  // donner le droit d'effacer pour donner celui de recevoir.
  { key: "finance.payment", group: "argent", label: "Take a payment at the desk", hint: "Record a fee payment and issue the receipt" },
  { key: "finance.edit", group: "argent", label: "Edit financial entries", hint: "Create, settle, correct, cancel" },
  { key: "finance.followup", group: "argent", label: "Run payment follow-up", hint: "Reminders and unpaid invoices" },
  { key: "finance.reports", group: "argent", label: "Open the financial reports", hint: "Monthly state, per period" },
  { key: "payroll.view", group: "argent", label: "See teacher payroll", hint: "Hours, rates, payslips" },
  { key: "payroll.manage", group: "argent", label: "Edit teacher payroll", hint: "Correct hours, issue a payslip" },
  { key: "reports.view", group: "argent", label: "Open the school reports", hint: "Attendance, results, attendance rate" },
  { key: "reports.export", group: "argent", label: "Export the school reports", hint: "CSV and printable sheets" },
  // Administration
  { key: "school.staff", group: "administration", label: "Manage staff", hint: "Hire, edit, archive employees" },
  { key: "audit.view", group: "administration", label: "Read the audit log", hint: "Who changed what, and when" },
  { key: "roles.manage", group: "administration", label: "Manage roles and permissions", hint: "Who may do what, in this school" },
  { key: "accounts.view", group: "administration", label: "See the accounts", hint: "Status, roles, last sign-in" },
  { key: "accounts.create", group: "administration", label: "Create an account", hint: "Suggested username, temporary password" },
  { key: "accounts.suspend", group: "administration", label: "Suspend or reactivate an account", hint: "Closes the sessions at once" },
  { key: "accounts.reset", group: "administration", label: "Reset an account access", hint: "New temporary password, single display" },
  { key: "accounts.invite", group: "administration", label: "Issue an activation link", hint: "Hashed token, single use, expires" },
  { key: "messages.send", group: "administration", label: "Send a message", hint: "Announcements, WhatsApp, e-mail" },
  { key: "messages.templates", group: "administration", label: "Edit message templates", hint: "Trilingual wording, reusable" },
  { key: "settings.view", group: "administration", label: "See the school settings", hint: "Year, reciter, enabled modules" },
  { key: "settings.manage", group: "administration", label: "Change the school settings", hint: "Year, reciter, enabled modules" },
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
    "school.view", "students.view", "learning.own", "teaching.manage",
    "attendance.manage", "studio.use", "practice.use",
    // V5-7.00 — les gestes qu'un enseignant exerce deja aujourd'hui dans les
    // routes Tajwid, Nourania, Jeux, Studio et Hifz. Les omettre ici, c'est lui
    // retirer des ecrans le jour ou les routes passeront a requirePermission.
    "groups.view", "attendance.justify", "tajwid.view", "tajwid.teach",
    "tajwid.grade", "nourania.assign", "nourania.review", "games.host",
    "studio.review", "hifz.review", "resources.view",
  ],
  parent: ["family.view", "learning.own", "studio.use", "practice.use", "hifz.own"],
  student: ["family.view", "learning.own", "studio.use", "practice.use", "hifz.own"],
};

/**
 * Les droits d'un rôle : ceux enregistrés s'ils existent, sinon les défauts.
 *
 * V5-7.01 — les défauts passent eux aussi par `parsePermissions`. Ce n'est pas
 * une coquetterie : sans cela, un rôle « non configuré » rendait ses droits dans
 * l'ordre de la liste écrite à la main, et le même rôle « configuré » les rendait
 * dans l'ordre du catalogue. Deux ordres pour la même chose, c'est une case qui
 * saute de colonne quand on enregistre, et un journal qui annonce des
 * changements qui n'en sont pas.
 */
export function permissionsFor(role: string, stored?: readonly string[] | null): string[] {
  if (Array.isArray(stored)) return parsePermissions(stored);
  return parsePermissions([...(DEFAULT_PERMISSIONS[role] ?? [])]);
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
