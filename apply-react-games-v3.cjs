const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const cp = require('node:child_process');
const root = process.cwd();
const files = [
  { name: 'core-games.tsx', original: '23fd0e79bad40d75f33555775f1bff4766b37487b475f1391d62f9ccc191e5a1', patched: '6f440380c968433671c616cf14ccb34b72d7f9d6c60a713a735d0f6db201232e' },
  { name: 'arcade-games.tsx', original: '211bfa14f285c1db1e5d26c838958515a291bd1fd1c3934df3dfc174b8474e4e', patched: '0dc34bdb34aa7614297862f854f13dda16855134eb1cafb65637f8acb420c792' },
];
const hash = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const dest = (f) => path.join(root, 'src', 'components', 'quran-games', f.name);
const src = (f) => path.join(__dirname, 'patch', f.name);
if (!fs.existsSync(path.join(root, 'package.json'))) throw Error('Lancer depuis la racine du projet.');
for (const f of files) {
  if (!fs.existsSync(dest(f)) || !fs.existsSync(src(f))) throw Error('Fichier absent: ' + f.name);
  if (hash(dest(f)) !== f.original) throw Error('Fichier local modifie ou version differente: ' + f.name + '. Aucun changement effectue.');
  if (hash(src(f)) !== f.patched) throw Error('Fichier du correctif invalide: ' + f.name + '. Aucun changement effectue.');
}
const backup = path.join(root, 'audit-reports', 'backups', 'react-games-v3-' + new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(backup, { recursive: true });
for (const f of files) {
  fs.copyFileSync(dest(f), path.join(backup, f.name), fs.constants.COPYFILE_EXCL);
  if (hash(path.join(backup, f.name)) !== f.original) throw Error('Sauvegarde non conforme. Aucun changement effectue.');
}
console.log('Sauvegardes verifiees: ' + backup);
let installed = false;
try {
  installed = true;
  for (const f of files) fs.copyFileSync(src(f), dest(f));
  const tests = [
    { label: 'TypeScript', args: ['node_modules/typescript/bin/tsc', '--noEmit'] },
    { label: 'ESLint deux fichiers', args: ['node_modules/eslint/bin/eslint.js', ...files.map((f) => path.relative(root, dest(f)))] },
  ];
  for (const test of tests) {
    console.log('Verification: ' + test.label);
    const r = cp.spawnSync(process.execPath, test.args, { cwd: root, encoding: 'utf8', timeout: 180000, maxBuffer: 20 * 1024 * 1024 });
    if (r.stdout) console.log(r.stdout.slice(-16000));
    if (r.stderr) console.error(r.stderr.slice(-16000));
    if (r.error || r.status !== 0) throw Error(test.label + ' a echoue: ' + (r.error?.message || 'code ' + r.status));
    console.log(test.label + ': OK');
  }
  console.log('CORRECTIF INSTALLE ET VERIFIE. Les autres fichiers du projet sont inchanges.');
} catch (e) {
  if (installed) for (const f of files) fs.copyFileSync(path.join(backup, f.name), dest(f));
  console.error('RESTAURATION DES DEUX FICHIERS: ' + (files.every((f) => hash(dest(f)) === f.original) ? 'CONFIRMEE' : 'A VERIFIER'));
  console.error(e.message);
  process.exitCode = 1;
}
