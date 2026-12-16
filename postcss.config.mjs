/**
 * V5-6.77 — Le chaînon manquant de la feuille de style.
 *
 * `globals.css` commence par `@import "tailwindcss";` et `@theme { … }`, et
 * `@tailwindcss/postcss` était bien installé — mais aucun `postcss.config` ne
 * branchait le plugin. Résultat : le navigateur recevait le CSS brut, sans
 * Tailwind, donc **aucune des classes du projet ne s'appliquait**. Les écrans
 * étaient lisibles mais nus : pas de carte, pas de grille, pas de couleur.
 *
 * Ce fichier branche le plugin. Il n'ajoute aucune classe : il rend visibles
 * celles qui étaient déjà écrites.
 */
const config = {
  plugins: {
    "@tailwindcss/postcss": {},
  },
};

export default config;
