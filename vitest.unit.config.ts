import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/**
 * V5-6.78 — Configuration des tests UNITAIRES, sans base de données.
 *
 * `vitest.config.ts` prépare une base jetable à chaque exécution (`globalSetup`).
 * C'est indispensable aux tests d'intégration, mais cela interdit deux choses :
 *
 *   1. lancer un test qui ne touche pas la base quand `DATABASE_URL` désigne la
 *      base de l'école — le harnais refuse (à juste titre) et Vitest rapporte
 *      alors « No test files found », ce qui fait croire à un fichier manquant ;
 *   2. exécuter des tests de lecture de fichiers sur une machine sans PostgreSQL.
 *
 * Cette configuration ne change RIEN aux tests d'intégration : `npm test`
 * continue d'utiliser `vitest.config.ts` avec son harnais complet.
 *
 *   npx vitest run --config vitest.unit.config.ts entetes-uniques
 */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["tests/unit/**/*.test.ts"],
    environment: "node",
    fileParallelism: false,
    /**
     * Deux fichiers rangés dans `tests/unit` ouvrent réellement PostgreSQL
     * (`pool.query("delete from role_permissions")`) : ce sont des tests
     * d'intégration mal rangés, pas des tests unitaires. Ils restent exécutés par
     * `npm test` ; les exclure ici ne les supprime pas, cela évite seulement de
     * faire échouer la suite unitaire sur une machine sans base.
     */
    exclude: ["tests/unit/roles.test.ts", "tests/unit/server-permissions.test.ts"],
    /**
     * Cinq tests unitaires importent `@/db` en chemin (rôles, permissions,
     * accès scolaire) : le module lève à l'import si `DATABASE_URL` manque, alors
     * qu'aucun d'eux n'ouvre de connexion. On leur donne une valeur inerte plutôt
     * qu'une vraie base : un test qui interroge vraiment la base échouera, ce qui
     * est le comportement voulu — c'est un test d'intégration, pas un test unitaire.
     */
    env: { DATABASE_URL: "postgres://unit-tests:unit-tests@127.0.0.1:5432/unit_tests_test" },
  },
});
