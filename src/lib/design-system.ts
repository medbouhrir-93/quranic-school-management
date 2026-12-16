/**
 * V5-6.80 — Le système de design, en un seul endroit.
 *
 * Le constat, mesuré et non deviné : `globals.css` déclare bien des jetons
 * sémantiques (`--ink-muted`, `--line`, `--surface-2`…), mais **4 156 couleurs
 * écrites en dur** vivent dans `src/`, avec cinq gris pour la même intention et
 * quatre filets pour la même ligne :
 *
 *      gris « secondaire »  : #879189 · #7f8a82 · #9aa29b · #7c877f · #637268
 *      filet                : #e4e8e0 · #e3e8df · #dfe5dc · #dfe5dd
 *      fond de zone posée   : #f4f6f1 · #f7f8f3 · #fafbf7
 *
 * Deux écrans écrits à trois mois d'intervalle ne pouvaient pas tomber juste :
 * c'est exactement ce que produit une plateforme « collection de modules ».
 *
 * Ce module ne remplace pas les jetons CSS — il leur donne **un nom utilisable
 * depuis le JSX**. Une classe comme `text-[var(--ink-muted)]` suit le thème et le
 * mode sombre si un jour il existe ; `text-[#879189]` ne suit rien.
 *
 * Ce qui est ici est **mesuré par un test** : les cinq écrans de la direction
 * (pointage, heures et relevé, remplacements, calendrier des remplacements,
 * journal d'audit) ne doivent plus contenir **aucune** couleur en dur, et le
 * reste du dépôt ne peut pas en ajouter (budget par fichier qui ne peut que
 * diminuer).
 */

/** Couleurs de texte. Une intention = une classe. */
export const TEXT = {
  strong: "text-[var(--ink-strong)]",
  base: "text-[var(--ink)]",
  muted: "text-[var(--ink-muted)]",
  faint: "text-[var(--ink-faint)]",
  accent: "text-[var(--accent)]",
  danger: "text-[var(--danger)]",
  success: "text-[var(--success)]",
  warning: "text-[var(--warning)]",
} as const;

/** Fonds. */
export const SURFACE = {
  card: "bg-[var(--surface)]",
  well: "bg-[var(--surface-2)]",
  hover: "bg-[var(--surface-3)]",
  page: "bg-[var(--paper)]",
} as const;

/** Filets. */
export const LINE = {
  base: "border-[var(--line)]",
  strong: "border-[var(--line-strong)]",
} as const;

/**
 * Échelle typographique. Cinq tailles, pas douze.
 *
 * Les valeurs reprennent celles qui dominaient déjà l'interface : on aligne le
 * produit sur ce qu'il faisait le mieux, on n'invente pas une sixième échelle.
 */
export const TYPE = {
  pageTitle: "font-display text-[25px] leading-tight tracking-[-.025em]",
  panelTitle: "font-display text-[18px] leading-tight",
  sectionTitle: "text-sm font-semibold",
  body: "text-[13px] leading-5",
  small: "text-[11px] leading-4",
  micro: "text-[10px] font-semibold uppercase tracking-[.12em]",
  tableHead: "p-2 text-start text-[10px] font-semibold uppercase tracking-[.1em]",
  tableCell: "p-2 align-top text-[12px]",
} as const;

/** Rayons : trois, et pas un quatrième. */
export const RADIUS = { sm: "rounded-lg", md: "rounded-xl", lg: "rounded-2xl" } as const;

/** Espacements verticaux et horizontaux des blocs. */
export const SPACE = { xs: "gap-1", sm: "gap-2", md: "gap-3", lg: "gap-5" } as const;

/** Tailles d'icônes, alignées sur la grille des textes. */
export const ICON = { xs: 11, sm: 12, md: 14, lg: 16, xl: 20 } as const;

/** États d'un bandeau. */
export const ALERT_TONE = {
  error: "border-[var(--danger)]/30 bg-[var(--danger)]/8 text-[var(--danger)]",
  warning: "border-[var(--warning)]/30 bg-[var(--warning)]/8 text-[var(--warning)]",
  info: "border-[var(--line-strong)] bg-[var(--surface-2)] text-[var(--ink)]",
  success: "border-[var(--success)]/30 bg-[var(--success)]/8 text-[var(--success)]",
} as const;

/**
 * Lit un jeton de couleur **au moment de l'appel**, dans le document courant.
 *
 * Sert aux rares endroits qui écrivent du CSS dans un document *étranger* — la
 * fenêtre d'impression ouverte par `window.open`, par exemple. Là-bas, une
 * déclaration `var(--ink)` ne se résoudrait jamais : la variable appartient à la
 * page qui l'a déclarée. On résout donc ici, où `globals.css` est chargé, et on
 * passe une couleur concrète à l'autre document.
 *
 * L'intérêt par rapport à des constantes recopiées : il n'y a **qu'une seule
 * source**, `globals.css`. Changer une teinte là-bas change aussi le rapport
 * imprimé, sans que personne ait à y penser ni qu'un test ait à surveiller une
 * duplication.
 *
 * Rend `""` s'il n'y a pas de document (rendu serveur) ou si le jeton est
 * inconnu : la déclaration CSS est alors simplement ignorée, le rapport reste
 * lisible avec le style par défaut du navigateur.
 */
export function cssToken(nom: string): string {
  if (typeof document === "undefined") return "";
  const variable = nom.startsWith("--") ? nom : `--${nom}`;
  return getComputedStyle(document.documentElement).getPropertyValue(variable).trim();
}

/**
 * Les écrans qui doivent être exemplaires : ceux que la direction utilise tous
 * les jours pour le temps de travail, les remplacements et la traçabilité.
 * Le test exige **zéro couleur en dur** dans ces fichiers.
 */
export const DESIGN_PROTECTED_FILES = [
  "src/components/teacher-attendance-panel.tsx",
  "src/components/teacher-hours-board.tsx",
  "src/components/school-admin/replacements-panel.tsx",
  "src/components/school-admin/replacements-calendar.tsx",
  "src/components/school-admin/audit-panel.tsx",
] as const;

/** Compte les couleurs hexadécimales d'un source. */
export function countRawHex(source: string): number {
  return (source.match(/#[0-9a-fA-F]{3,8}\b/g) ?? []).length;
}

/** Extrait les couleurs distinctes d'un source, triées. */
export function hexColors(source: string): string[] {
  return [...new Set((source.match(/#[0-9a-fA-F]{6}\b/g) ?? []).map((hex) => hex.toLowerCase()))].sort();
}

/**
 * Budget de couleurs en dur par fichier, hors écrans protégés.
 *
 * C'est un **cliquet** : le test refuse toute augmentation. Le convertir en zéro
 * partout est un chantier de plusieurs jours, écran par écran ; l'interdire
 * fichier par fichier dès aujourd'hui coûte une ligne et empêche la dette de
 * grossir pendant qu'on la résorbe.
 */
export const RAW_HEX_BUDGET: Readonly<Record<string, number>> = {
  "src/app/admin/finance/page.tsx": 65,
  "src/app/admin/overview/page.tsx": 29,
  "src/app/admin/quran-games/page.tsx": 5,
  "src/app/ahl-alquran/tajweed/page.tsx": 22,
  "src/app/api/nourania/route.ts": 1,
  "src/app/api/quran-games/live/route.ts": 3,
  "src/app/portal/page.tsx": 7,
  "src/app/students/[id]/page.tsx": 21,
  "src/components/ahl-alquran/aq-absence-justifications.tsx": 51,
  "src/components/ahl-alquran/aq-dashboard.tsx": 209,
  "src/components/ahl-alquran/aq-overview.tsx": 50,
  "src/components/ahl-alquran/aq-school-management.tsx": 3,
  "src/components/ahl-alquran/aq-tuition-register.tsx": 22,
  "src/components/ahl-alquran/halaqa-whiteboard.tsx": 14,
  "src/components/ahl-alquran/halaqa-workspace.tsx": 164,
  "src/components/ahl-alquran/modals.tsx": 132,
  "src/components/ahl-alquran/tajweed-curriculum-panel.tsx": 46,
  "src/components/ahl-alquran/tajweed-quiz-player.tsx": 65,
  "src/components/ahl-alquran/tajweed-teacher-console.tsx": 100,
  "src/components/attendance/attendance-stats-panel.tsx": 0,
  "src/components/attendance/student-attendance-panel.tsx": 0,
  "src/components/brand.tsx": 4,
  "src/components/dashboard-app.tsx": 31,
  "src/components/families/family-billing-panel.tsx": 36,
  "src/components/families/family-panel.tsx": 55,
  "src/components/finance/finance-documents.tsx": 19,
  "src/components/finance/finance-entry-dialog.tsx": 34,
  "src/components/finance/person-finance.tsx": 16,
  "src/components/finance/receipt-modal.tsx": 12,
  "src/components/finance/school-finance-management.tsx": 0,
  "src/components/identity/account-access-panel.tsx": 45,
  "src/components/learning/sunday-overview-panel.tsx": 37,
  "src/components/learning/weekly-hifz-panel.tsx": 25,
  "src/components/nourania/compete.tsx": 38,
  "src/components/nourania/games.tsx": 132,
  "src/components/nourania/learn.tsx": 59,
  "src/components/nourania/shared.tsx": 5,
  "src/components/nourania/studio.tsx": 41,
  "src/components/nourania/teach.tsx": 80,
  "src/components/nourania/tutor.tsx": 43,
  "src/components/platform-login.tsx": 6,
  "src/components/quran-games/arcade-games.tsx": 152,
  "src/components/quran-games/art.tsx": 28,
  "src/components/quran-games/core-games.tsx": 273,
  "src/components/quran-games/game-engine.tsx": 29,
  "src/components/quran-games/live-arena.tsx": 102,
  "src/components/quran-games/pending-questions.tsx": 14,
  "src/components/quran-games/studio-and-admin.tsx": 210,
  "src/components/quran-games/world-and-hifz.tsx": 101,
  "src/components/recording-history.tsx": 9,
  "src/components/reports/monthly-report-panel.tsx": 33,
  "src/components/school-admin/academic-year-panel.tsx": 45,
  "src/components/school-admin/role-manager.tsx": 19,
  "src/components/show-more.tsx": 4,
  "src/components/studio/assessment-panel.tsx": 66,
  "src/components/studio/recitation-studio.tsx": 211,
  "src/components/ui.tsx": 51,
  "src/components/ui/back-button.tsx": 2,
  "src/components/ui/section-nav.tsx": 8,
  "src/components/views/calendar.tsx": 33,
  "src/components/views/family.tsx": 52,
  "src/components/views/journey.tsx": 60,
  "src/components/views/learning.tsx": 72,
  "src/components/views/nourania.tsx": 10,
  "src/components/views/overview.tsx": 0,
  "src/components/views/payment-follow-up.tsx": 59,
  "src/components/views/quran-games.tsx": 129,
  "src/components/views/quran-studio.tsx": 107,
  "src/components/views/school-admin.tsx": 1,
  "src/components/views/students.tsx": 41,
  "src/components/views/teaching.tsx": 22,
  "src/db/schema.ts": 1,
  "src/db/seed.ts": 5,
  "src/lib/design-system.ts": 13,
  "src/lib/payment-reminders.ts": 2,
  "src/lib/qg-curriculum.ts": 57,
  "src/lib/qg-seed.ts": 3,
};

/**
 * Somme des budgets ci-dessus : le total ne peut pas non plus augmenter, même
 * si un fichier baisse et qu'un autre monte du même montant.
 */
export const RAW_HEX_TOTAL_BUDGET = 3751;

/** Vrai quand le fichier est l'un des écrans exemplaires. */
export function isProtectedFile(path: string): boolean {
  return (DESIGN_PROTECTED_FILES as readonly string[]).includes(path.replace(/\\/g, "/"));
}
