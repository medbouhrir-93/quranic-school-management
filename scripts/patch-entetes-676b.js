// V5-6.76b — corrige les collisions de clef et les en-têtes désalignés.
// Idempotent : relancer ne change rien. Refuse si un motif est introuvable.
const fs = require("fs");
const path = require("path");

const RACINE = process.cwd();

const remplacements = [
  { fichier: "src/components/finance/school-finance-management.tsx",
    avant: "[w.receipt,w.student,w.due,w.amount,w.status,w.docColumn,w.document,w.actions].map(h=><th key={h}",
    apres: "[w.receipt,w.student,w.due,w.amount,w.status,w.document,w.actions].map((h,i)=><th key={i}" },
  { fichier: "src/components/finance/school-finance-management.tsx",
    avant: '[locale==="fr"?"Date":"Date",locale==="fr"?"Nature":"Category",locale==="fr"?"Fournisseur":"Vendor",w.amount,w.status,w.notes,w.docColumn,w.actions].map(h=><th key={h}',
    apres: '[locale==="fr"?"Date":locale==="ar"?"التاريخ":"Date",locale==="fr"?"Nature":locale==="ar"?"النوع":"Category",locale==="fr"?"Fournisseur":locale==="ar"?"المورّد":"Vendor",w.amount,w.status,w.notes,w.docColumn,w.actions].map((h,i)=><th key={i}' },
  { fichier: "src/components/finance/school-finance-management.tsx",
    avant: '[locale==="fr"?"Date":"Date",locale==="fr"?"Nature":"Category",locale==="fr"?"Provenance":"Source",w.amount,w.status,locale==="fr"?"Référence":"Reference",w.docColumn,w.actions].map(h=><th key={h}',
    apres: '[locale==="fr"?"Date":locale==="ar"?"التاريخ":"Date",locale==="fr"?"Nature":locale==="ar"?"النوع":"Category",locale==="fr"?"Provenance":locale==="ar"?"المصدر":"Source",w.amount,w.status,locale==="fr"?"Référence":locale==="ar"?"المرجع":"Reference",w.docColumn,w.actions].map((h,i)=><th key={i}' },
  { fichier: "src/components/finance/school-finance-management.tsx",
    avant: "[w.teacher,w.period,w.amount,w.status,w.paymentDate,w.docColumn,w.actions].map(h=><th key={h}",
    apres: "[w.teacher,w.period,w.amount,w.status,w.paymentDate,w.docColumn,w.actions].map((h,i)=><th key={i}" },
  { fichier: "src/app/admin/finance/page.tsx",
    avant: "[w.receipt,w.student,w.due,w.amount,w.status,w.document].map(h=><th key={h}",
    apres: "[w.receipt,w.student,w.due,w.amount,w.status,w.document].map((h,i)=><th key={i}" },
  { fichier: "src/app/admin/finance/page.tsx",
    avant: "[w.teacher,w.period,w.amount,w.status,w.paymentDate].map(h=><th key={h}",
    apres: "[w.teacher,w.period,w.amount,w.status,w.paymentDate].map((h,i)=><th key={i}" },
  { fichier: "src/app/students/[id]/page.tsx",
    avant: "<tr>{head.map((label) => <th key={label}",
    apres: "<tr>{head.map((label, i) => <th key={i}" },
  { fichier: "src/components/teacher-hours-board.tsx",
    avant: ".map((label) => (\n                  <th key={label}",
    apres: ".map((label, i) => (\n                  <th key={i}" },
  { fichier: "src/components/teacher-hours-board.tsx",
    avant: '<th key={day} className="p-2 text-center">',
    apres: '<th key={`jour-${index}`} className="p-2 text-center">' },
  { fichier: "src/components/pedagogy-dashboard.tsx",
    avant: '].map(h=><th key={h} className="p-3 whitespace-nowrap text-start">{h}</th>)',
    apres: '].map((h,i)=><th key={i} className="p-3 whitespace-nowrap text-start">{h}</th>)' },
];

const parFichier = new Map();
for (const r of remplacements) {
  if (!parFichier.has(r.fichier)) parFichier.set(r.fichier, []);
  parFichier.get(r.fichier).push(r);
}

let appliques = 0, deja = 0, problemes = 0;

for (const [fichier, liste] of parFichier) {
  const chemin = path.join(RACINE, fichier);
  if (!fs.existsSync(chemin)) { console.log(`  ABSENT   ${fichier}`); problemes += 1; continue; }
  const brut = fs.readFileSync(chemin, "utf8");
  const crlf = brut.includes("\r\n");
  let texte = crlf ? brut.replace(/\r\n/g, "\n") : brut;
  let touches = 0;
  for (const { avant, apres } of liste) {
    if (texte.includes(apres)) { deja += 1; continue; }
    if (!texte.includes(avant)) { console.log(`  INTROUVABLE  ${fichier} :: ${avant.slice(0, 60)}…`); problemes += 1; continue; }
    texte = texte.split(avant).join(apres);
    touches += 1; appliques += 1;
  }
  if (touches > 0) {
    fs.writeFileSync(chemin, crlf ? texte.replace(/\n/g, "\r\n") : texte, "utf8");
    console.log(`  MODIFIE  ${fichier} — ${touches} remplacement(s)${crlf ? " (CRLF conservé)" : ""}`);
  } else console.log(`  INCHANGE ${fichier}`);
}

const composants = [
  "src/components/finance/school-finance-management.tsx",
  "src/app/admin/finance/page.tsx",
  "src/app/students/[id]/page.tsx",
  "src/components/pedagogy-dashboard.tsx",
  "src/components/teacher-hours-board.tsx",
];
let restants = 0;
for (const fichier of composants) {
  const chemin = path.join(RACINE, fichier);
  if (!fs.existsSync(chemin)) continue;
  for (const m of fs.readFileSync(chemin, "utf8").matchAll(/<th key=\{(h|label|day|col|header)\}/g)) {
    console.log(`  RESTE    ${fichier} :: ${m[0]}`); restants += 1;
  }
}

const source = fs.readFileSync(path.join(RACINE, "src/components/finance/school-finance-management.tsx"), "utf8");
const ligne = source.split("\n").find((l) => l.includes('registre==="tuition"&&'));
const entetes = ligne ? (ligne.slice(ligne.indexOf("{[w.receipt"), ligne.indexOf("].map")).match(/w\.[a-zA-Z]+/g) ?? []) : [];
const cellules = ligne ? (ligne.match(/<\/td>/g) ?? []) : [];
const aligne = entetes.length === 7 && cellules.length === 7;

console.log("");
console.log(`  remplacements appliqués : ${appliques} ; déjà en place : ${deja} ; problèmes : ${problemes}`);
console.log(`  tableau des frais : ${entetes.length} en-tête(s) pour ${cellules.length} cellule(s) ${aligne ? "— aligné" : "— DESALIGNE"}`);
console.log(`  en-têtes à clef de libellé restants : ${restants}`);
const bon = problemes === 0 && restants === 0 && aligne;
console.log(bon ? "\n  Correction complète. Lancer : npx tsc --noEmit ; npx vitest run tests/unit/entetes-uniques.test.ts" : "\n  Correction incomplète : envoyer cette sortie.");
process.exitCode = bon ? 0 : 1;
