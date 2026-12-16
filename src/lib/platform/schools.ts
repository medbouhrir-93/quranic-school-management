/** Initial schools; future schools are stored in the schools table. */
export const INITIAL_SCHOOLS = [
  // V5-6.77 — L'audience est une clé du dictionnaire commun, plus une phrase
  // française en dur : la carte s'affiche maintenant dans la langue choisie.
  { slug: "otrojah", name: "Otrojah", arabicName: "الأترجة", audience: "Young learners and non-Arabic speakers", legacyPath: "/dashboard" },
  { slug: "ahl-alquran", name: "Ahl Al-Quran", arabicName: "أهل القرآن", audience: "Adult Arabic speakers", legacyPath: "/ahl-alquran" },
] as const;
export type InitialSchoolSlug = (typeof INITIAL_SCHOOLS)[number]["slug"];
export function initialSchool(slug: string) { return INITIAL_SCHOOLS.find(s => s.slug === slug); }
