/**
 * Captures avant/après — lot V5-6.77 (traduction & RTL).
 *
 * Deux serveurs : l'état livré au 6.76 (avant, port 3200) et l'état du lot
 * (après, port 3100). Mêmes pages, même compte, mêmes langues.
 */
import { chromium } from "playwright-core";
import fs from "node:fs";
import path from "node:path";

const SORTIE = "/home/user/captures";
const CIBLES = { avant: "http://127.0.0.1:3200", apres: "http://127.0.0.1:3100" };
const LANGUES = (process.env.LANGUES ?? "en,fr,ar").split(",");
const PAGES = [
  { cle: "dashboard", url: "/dashboard" },
  { cle: "eleve", url: "/students/1" },
  { cle: "progress", url: "/otrojah/progress" },
  { cle: "ahl", url: "/ahl-alquran" },
  { cle: "tajweed", url: "/ahl-alquran/tajweed" },
  { cle: "qg-admin", url: "/admin/quran-games" },
];

fs.mkdirSync(SORTIE, { recursive: true });
const navigateur = await chromium.launch({ args: ["--no-sandbox"] });

async function capturer(base, etat, langue, largeur, hauteur, suffixe) {
  const contexte = await navigateur.newContext({ viewport: { width: largeur, height: hauteur } });
  await contexte.addCookies([
    { name: "noor_lang", value: langue, url: base },
    { name: "noor_session", value: "capture-admin-token", url: base },
    { name: "aq_session", value: "capture-aq-token", url: base },
    { name: "platform_session", value: "capture-platform-token", url: base },
  ]);
  const page = await contexte.newPage();
  const ctxPublic = await navigateur.newContext({ viewport: { width: largeur, height: hauteur } });
  await ctxPublic.addCookies([{ name: "noor_lang", value: langue, url: base }]);
  const pagePublique = await ctxPublic.newPage();
  await pagePublique.goto(`${base}/login`, { waitUntil: "networkidle" });
  await pagePublique.screenshot({ path: path.join(SORTIE, `${etat}-login-${langue}${suffixe}.png`) });
  await ctxPublic.close();
  for (const cible of PAGES) {
    try {
      await page.goto(`${base}${cible.url}`, { waitUntil: "networkidle", timeout: 30000 });
      await page.waitForTimeout(600);
      await page.screenshot({ path: path.join(SORTIE, `${etat}-${cible.cle}-${langue}${suffixe}.png`) });
    } catch (erreur) {
      console.error(`échec ${etat}/${cible.cle}/${langue} : ${erreur.message.split("\n")[0]}`);
    }
  }
  await contexte.close();
}

for (const [etat, base] of Object.entries(CIBLES)) {
  for (const langue of LANGUES) {
    await capturer(base, etat, langue, 1280, 900, "");
  }
  for (const langue of LANGUES.filter((l) => l !== "en")) {
    await capturer(base, etat, langue, 390, 844, "-mobile");
  }
}
await navigateur.close();
console.log("captures :", fs.readdirSync(SORTIE).length);
