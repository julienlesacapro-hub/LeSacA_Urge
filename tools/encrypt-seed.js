/* Chiffre l'annuaire initial avec le code d'equipe -> js/seed.enc.js
   Usage : LSU_CODE=XXXX-XXXX-XXXX-XXXX-XXXX node tools/encrypt-seed.js chemin/seed.json
   Le fichier en clair ne doit JAMAIS etre commite. */
'use strict';
const fs = require('fs');
const path = require('path');
const K = require('../js/crypto.js');
(async () => {
  const code = process.env.LSU_CODE;
  const src = process.argv[2];
  if (!K.isValidCode(code) || !src) {
    console.error('Usage : LSU_CODE=<code d\'equipe> node tools/encrypt-seed.js seed.json');
    process.exit(1);
  }
  const seed = JSON.parse(fs.readFileSync(src, 'utf8'));
  const { key } = await K.teamKeys(code);
  const node = await K.encryptJSON(key, seed);
  const out = '/* Annuaire initial chiffre (AES-GCM 256, cle derivee du code d\'equipe). Genere par tools/encrypt-seed.js */\n'
    + 'window.LSU_SEED = ' + JSON.stringify({ v: 1, iv: node.iv, ct: node.ct }) + ';\n';
  fs.writeFileSync(path.join(__dirname, '..', 'js', 'seed.enc.js'), out);
  console.log('js/seed.enc.js ecrit (' + Object.keys(seed.contacts || {}).length + ' contacts).');
})();
