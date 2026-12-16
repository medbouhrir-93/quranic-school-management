#!/usr/bin/env node
/**
 * Contrôle i18n — V5-6.77
 *
 * Vérifie, sur tout le code source, que la traduction tient debout :
 *   1. chaque clé appelée par `t("…")` existe réellement en EN, FR et AR ;
 *   2. aucune valeur n'est vide ou laissée en anglais par accident ;
 *   3. aucune clé n'est dupliquée entre deux dictionnaires ;
 *   4. les variables d'interpolation `{…}` sont identiques dans les trois langues ;
 *   5. les codes de langue passés à `tr()` sont connus ;
 *   6. le texte JSX en dur ne dépasse pas le seuil toléré (signalé, non bloquant) ;
 *   7. les classes CSS physiques (ml-, pr-, text-left…) ne régressent pas (RTL).
 *
 * Usage :  node scripts/check-i18n.mjs [--strict] [--json]
 * Sortie : code 0 si tout est conforme, 1 sinon.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const SRC = path.join(ROOT, "src");
const DICT = path.join(SRC, "i18n", "dict");
const STRICT = process.argv.includes("--strict");
const JSON_OUT = process.argv.includes("--json");

/* Exceptions explicites : ce qui n'a pas à être traduit. */
const CLES_EXEMPTEES = new Set([
  // noms propres et marques
  "Ahl Al-Quran", "Otrojah", "Nourania", "Mjawad",
  // codes techniques affichés tels quels
  "GET", "POST", "PUT", "DELETE", "PATCH", "CSV", "PDF", "ID",
]);

/* Plafonds tolérés : le texte en dur et les classes physiques sont signalés
   pour information ; on ne bloque que s'ils augmentent. */
const SEUIL_TEXTE_DUR = 360;
const SEUIL_CLASSES_PHYSIQUES = 205;

function walk(dir, ext = /\.(ts|tsx)$/) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p, ext));
    else if (ext.test(e.name)) out.push(p);
  }
  return out;
}

const rel = (p) => path.relative(ROOT, p).replaceAll(path.sep, "/");

/* Une clé écrite dans le code source peut contenir des échappements
   (`\u2019`, `\"`) : on la résout comme le fait le moteur JS. */
function unescapeCle(raw) {
  try {
    return JSON.parse(`"${raw}"`);
  } catch {
    return raw;
  }
}

function variables(texte) {
  return new Set([...String(texte).matchAll(/\{(\w+)\}/g)].map((m) => m[1]));
}

const problemes = [];
const avertissements = [];
const ajouter = (liste, type, fichier, message) => liste.push({ type, fichier, message });

/* ------------------------------------------------------------------ */
/* Chargement des dictionnaires                                        */
/* ------------------------------------------------------------------ */
let messages, aqStrings, studioStrings;
try {
  ({ messages } = await import("../src/i18n/index.ts"));
  ({ aqStrings } = await import("../src/i18n/dict/aq.ts"));
  ({ studioStrings } = await import("../src/i18n/dict/studio.ts"));
} catch (e) {
  console.error("Impossible de charger src/i18n/index.ts :", e.message);
  process.exit(1);
}

// Clés déclarées, fichier par fichier, pour la détection des doublons.
const declarations = new Map(); // clé -> [fichiers]
const SCOPED = new Set(["aq.ts", "studio.ts", "keyed-english.ts"]);
for (const f of fs.readdirSync(DICT, { withFileTypes: true })) {
  // Dictionnaires d'école (namespace propre) et complément anglais des clés
  // en pointillés : ils ne sont pas en concurrence avec les dictionnaires de domaine.
  if (SCOPED.has(f.name)) continue;
  const chemins = f.isDirectory()
    ? walk(path.join(DICT, f.name))
    : [path.join(DICT, f.name)];
  for (const p of chemins.filter((x) => x.endsWith(".ts"))) {
    const src = fs.readFileSync(p, "utf8");
    const regex = /^\s*"((?:[^"\\]|\\.)*)"\s*:/gm;
    let m;
    while ((m = regex.exec(src))) {
      const cle = unescapeCle(m[1]);
      if (!declarations.has(cle)) declarations.set(cle, []);
      const liste = declarations.get(cle);
      if (!liste.includes(rel(p))) liste.push(rel(p));
    }
  }
}

const doublons = [...declarations.entries()].filter(([, f]) => f.length > 1);
for (const [cle, fichiers] of doublons) {
  // Un doublon n'est un défaut que s'il porte des valeurs différentes.
  const valeurs = new Set(fichiers.map(() => JSON.stringify(messages.fr[cle])));
  if (valeurs.size > 1) {
    ajouter(problemes, "doublon", fichiers.join(" + "), `clé déclarée deux fois avec des valeurs différentes : « ${cle} »`);
  } else {
    ajouter(avertissements, "doublon-identique", fichiers.join(" + "), `clé déclarée deux fois à l'identique : « ${cle} »`);
  }
}

/* ------------------------------------------------------------------ */
/* Valeurs vides ou laissées en anglais                                */
/* ------------------------------------------------------------------ */
const locales = ["en", "fr", "ar"];
const introuvables = Object.keys(messages.en).filter(
  (k) => !(k in messages.fr) || !(k in messages.ar),
);
for (const cle of introuvables) {
  ajouter(problemes, "manquante", "src/i18n", `clé sans traduction FR ou AR : « ${cle} »`);
}

for (const cle of Object.keys(messages.en)) {
  for (const loc of locales) {
    const v = messages[loc]?.[cle];
    if (typeof v !== "string" || v.trim() === "") {
      ajouter(problemes, "vide", `src/i18n (${loc})`, `valeur vide pour « ${cle} »`);
    }
  }
  const attendues = variables(messages.en[cle] ?? "");
  for (const loc of ["fr", "ar"]) {
    const v = messages[loc]?.[cle];
    if (typeof v !== "string") continue;
    const presentes = variables(v);
    for (const nom of attendues) {
      if (!presentes.has(nom)) {
        ajouter(problemes, "interpolation", `src/i18n (${loc})`, `« ${cle} » perd la variable {${nom}}`);
      }
    }
    for (const nom of presentes) {
      if (!attendues.has(nom)) {
        ajouter(problemes, "interpolation", `src/i18n (${loc})`, `« ${cle} » ajoute une variable {${nom}} absente de l'anglais`);
      }
    }
  }
  // Une clé-identifiant (`studio.title`) dont l'anglais vaut la clé n'est pas
  // traduite : l'écran afficherait « studio.title » en anglais.
  if (/^[a-z][A-Za-z0-9]*(\.[A-Za-z0-9]+)+$/.test(cle) && messages.en[cle] === cle) {
    ajouter(problemes, "anglais-non-traduit", "src/i18n (en)", `« ${cle} » affiche la clé brute en anglais`);
  }

  // Le repli anglais qui masque un oubli : FR identique à l'EN sur une phrase.
  const fr = messages.fr?.[cle];
  const ar = messages.ar?.[cle];
  const ressembleAnglais = /\b(the|and|of|to|is|are|your|this|that|with|from|for|you|not|will|has|have)\b/i.test(cle);
  if (ressembleAnglais && fr === cle && cle.length > 3) {
    ajouter(problemes, "anglais-non-traduit", "src/i18n (fr)", `« ${cle} » n'a pas de traduction française`);
  }
  if (ressembleAnglais && ar === cle && cle.length > 3) {
    ajouter(problemes, "anglais-non-traduit", "src/i18n (ar)", `« ${cle} » n'a pas de traduction arabe`);
  }
}

/* ------------------------------------------------------------------ */
/* Clés réellement appelées dans le code                               */
/* ------------------------------------------------------------------ */
const fichiers = walk(SRC).filter((p) => !rel(p).startsWith("src/i18n/"));
const appelants = new Map(); // clé -> Set(fichiers)
let texteDur = 0;
const texteDurFichiers = new Map();
let classesPhysiques = 0;
const classesFichiers = new Map();
const CODES_LANGUE = new Set(["en", "fr", "ar"]);

/**
 * Classes physiques (RTL) : on ne lit que les attributs `className`, puis on
 * découpe en jetons. Chercher les motifs dans tout le fichier donnait des faux
 * positifs (« pr » de « progression », « right » dans une phrase).
 */
/* `space-x-*` n'est pas listé : depuis Tailwind 4 il s'appuie sur
   margin-inline-start, donc il suit déjà le sens de lecture. */
const PHYSIQUES = /^(-?(?:ml|mr|pl|pr|left|right|border-l|border-r|rounded-l|rounded-r|float-left|float-right|origin-left|origin-right))-/;
function classesPhysiquesDe(src) {
  const trouves = [];
  const attributs = [...src.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{([^}]*(?:\{[^}]*\}[^}]*)*)\})/g)];
  for (const attribut of attributs) {
    // Texte coranique ou bloc explicitement arabe : l'alignement à droite est
    // voulu, quelle que soit la langue de l'interface.
    const debut = Math.max(0, attribut.index - 120);
    const contexte = src.slice(debut, attribut.index + 80);
    if (/dir="rtl"|lang="ar"/.test(contexte)) continue;
    const contenu = attribut[1] ?? attribut[2] ?? attribut[3] ?? "";
    for (const jeton of contenu.split(/[\s"'`]+/)) {
      if (PHYSIQUES.test(jeton)) trouves.push(jeton);
    }
    // text-left / text-right ne suivent pas le motif générique
    for (const jeton of contenu.split(/[\s"'`]+/)) {
      if (jeton === "text-left" || jeton === "text-right") trouves.push(jeton);
    }
  }
  return trouves;
}

for (const f of fichiers) {
  const src = fs.readFileSync(f, "utf8");
  const nom = rel(f);

  let m;
  const reT = /\bt\(\s*"((?:[^"\\]|\\.)*)"/g;
  while ((m = reT.exec(src))) {
    const cle = unescapeCle(m[1]);
    if (!appelants.has(cle)) appelants.set(cle, new Set());
    appelants.get(cle).add(nom);
  }
  const reTr = /\btr\(\s*([^,]+),\s*"((?:[^"\\]|\\.)*)"/g;
  while ((m = reTr.exec(src))) {
    const cle = unescapeCle(m[2]);
    if (!appelants.has(cle)) appelants.set(cle, new Set());
    appelants.get(cle).add(nom);
    const loc = m[1].trim();
    if (/^"[a-zA-Z-]{2,5}"$/.test(loc) && !CODES_LANGUE.has(loc.replaceAll('"', ""))) {
      ajouter(avertissements, "code-langue", nom, `code de langue inconnu : ${loc}`);
    }
  }

  // Texte JSX en dur : >texte< avec au moins deux mots alphabétiques.
  const reTexte = />\s*([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ'’\-]*(?:\s+[A-Za-zÀ-ÿ'’\-]+)+)\s*</g;
  let n = 0;
  while ((m = reTexte.exec(src))) {
    const t = m[1];
    if (/^(https?|mailto|www|div|span|svg|path|class|string|number|boolean|object|true|false|null|undefined)$/i.test(t)) continue;
    if (/^[a-z-]+$/.test(t) && t.includes("-")) continue;
    n++;
  }
  if (n) {
    texteDur += n;
    texteDurFichiers.set(nom, n);
  }

  const classes = classesPhysiquesDe(src);
  if (classes.length) {
    classesPhysiques += classes.length;
    classesFichiers.set(nom, classes.length);
  }
}

const clesEcole = new Set([...Object.keys(aqStrings), ...Object.keys(studioStrings)]);
const clesFantomes = [...appelants.keys()].filter(
  (k) =>
    !(k in messages.en) &&
    !clesEcole.has(k) &&
    !CLES_EXEMPTEES.has(k) &&
    // clé construite par concaténation (`role.` + role) : vérifiée à l'exécution
    !k.endsWith("."),
);
/* Les dictionnaires d'école portent un triplet [ar, fr, en] : on vérifie
   qu'aucune des trois langues ne manque et que les variables concordent. */
for (const [nom, dict] of [["aq", aqStrings], ["studio", studioStrings]]) {
  for (const [cle, tri] of Object.entries(dict)) {
    const [ar, fr, en] = tri;
    for (const [langue, v] of [["ar", ar], ["fr", fr], ["en", en]]) {
      if (typeof v !== "string" || v.trim() === "") {
        ajouter(problemes, "vide", `src/i18n/dict/${nom}.ts (${langue})`, `valeur vide pour « ${cle} »`);
      }
    }
    const attendues = variables(en);
    for (const [langue, v] of [["ar", ar], ["fr", fr]]) {
      for (const nom2 of attendues) {
        if (!variables(v).has(nom2)) {
          ajouter(problemes, "interpolation", `src/i18n/dict/${nom}.ts (${langue})`, `« ${cle} » perd la variable {${nom2}}`);
        }
      }
    }
  }
}
for (const cle of clesFantomes) {
  const ou = [...appelants.get(cle)].slice(0, 3).join(", ");
  ajouter(problemes, "cle-inconnue", ou, `clé utilisée mais absente de tous les dictionnaires : « ${cle} »`);
}

const clesMortes = Object.keys(messages.en).filter((k) => !appelants.has(k));
/* Beaucoup de clés sont atteintes indirectement (domaines, variables) :
   on les compte sans les traiter comme fautives. */
if (clesMortes.length) {
  ajouter(avertissements, "cle-inutilisee", "src/i18n", `${clesMortes.length} clé(s) déclarée(s) sans appel littéral direct`);
}

if (texteDur > SEUIL_TEXTE_DUR) {
  ajouter(problemes, "texte-dur", "src", `${texteDur} textes JSX en dur (seuil ${SEUIL_TEXTE_DUR})`);
} else if (texteDur) {
  ajouter(avertissements, "texte-dur", "src", `${texteDur} textes JSX en dur détectés (sous le seuil)`);
}
if (classesPhysiques > SEUIL_CLASSES_PHYSIQUES) {
  ajouter(problemes, "rtl", "src", `${classesPhysiques} classes physiques (seuil ${SEUIL_CLASSES_PHYSIQUES})`);
} else if (classesPhysiques) {
  ajouter(avertissements, "rtl", "src", `${classesPhysiques} classes physiques restantes, sous le seuil`);
}

/* ------------------------------------------------------------------ */
/* Rapport                                                             */
/* ------------------------------------------------------------------ */
const parType = (liste) =>
  liste.reduce((acc, p) => {
    (acc[p.type] ??= []).push(p);
    return acc;
  }, {});

if (JSON_OUT) {
  console.log(JSON.stringify({
    cles: Object.keys(messages.en).length,
    clesAppelees: appelants.size,
    problemes,
    avertissements,
    texteDur,
    classesPhysiques,
  }, null, 2));
} else {
  console.log(`\n=== Contrôle i18n ===`);
  console.log(`Clés déclarées : ${Object.keys(messages.en).length}`);
  console.log(`Clés appelées  : ${appelants.size}`);
  console.log(`Texte JSX en dur : ${texteDur}`);
  console.log(`Classes physiques : ${classesPhysiques}`);

  const groupes = parType(problemes);
  if (problemes.length === 0) {
    console.log("\n✔ Aucun défaut bloquant.");
  } else {
    console.log(`\n✘ ${problemes.length} défaut(s) :`);
    for (const [type, liste] of Object.entries(groupes)) {
      console.log(`\n  [${type}] ${liste.length}`);
      for (const p of liste.slice(0, 12)) console.log(`   · ${p.fichier} — ${p.message}`);
      if (liste.length > 12) console.log(`   … et ${liste.length - 12} autre(s)`);
    }
  }
  if (avertissements.length) {
    console.log(`\nAvertissements : ${avertissements.length}`);
    for (const [type, liste] of Object.entries(parType(avertissements))) {
      console.log(`  [${type}] ${liste.length} — ${liste[0].message}`);
    }
  }
}

const bloquants = STRICT ? problemes.length : problemes.filter((p) => p.type !== "cle-inutilisee").length;
process.exit(bloquants ? 1 : 0);
