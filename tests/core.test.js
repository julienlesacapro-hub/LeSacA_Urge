/* Tests sans dependance : node tests/core.test.js */
'use strict';
const assert = require('assert');
const C = require('../js/core.js');
const K = require('../js/crypto.js');
let n = 0; const t = (name, fn) => Promise.resolve().then(fn).then(() => { n++; }, e => { console.error('ECHEC', name, e); process.exitCode = 1; });

(async () => {
  await t('norm retire accents et casse', () => assert.strictEqual(C.norm('Gériatrie / SSR'), 'geriatrie ssr'));
  const etab = { nom: 'CH Exemple', index: 'Toulon' };
  const c = { service: 'Court séjour', role: 'MED', section: '', index: 'gériatrie, personne âgée', commentaire: 'secret non indexé', numeros: [{ n: '04 94 00 00 00', note: '' }] };
  await t('recherche par mot-clé indexé', () => assert.ok(C.matches(c, etab, 'geriatrie')));
  await t('recherche par mot-clé de l\'établissement', () => assert.ok(C.matches(c, etab, 'toulon')));
  await t('commentaire non indexé ignoré', () => assert.ok(!C.matches(c, etab, 'secret')));
  await t('recherche par numéro partiel', () => assert.ok(C.matches(c, etab, '0494')));
  await t('recherche ET', () => { assert.ok(C.matches(c, etab, 'ger medecin')); assert.ok(!C.matches(c, etab, 'ger pediatrie')); });
  await t('filtre mot-clé exact', () => { assert.ok(C.hasKeyword(c, etab, 'Geriatrie')); assert.ok(!C.hasKeyword(c, etab, 'geri')); });

  await t('numéro complet appelable', () => assert.deepStrictEqual(C.dialPlan('04 94 14 56 00', { appelMobile: true }), { tel: '0494145600', via: 'direct' }));
  await t('numéro court sans règle : non appelable', () => assert.strictEqual(C.dialPlan('2086', { appelMobile: true, prefixeSDA: '' }), null));
  await t('numéro court + SDA', () => assert.deepStrictEqual(C.dialPlan('2724', { appelMobile: true, prefixeSDA: '048316' }), { tel: '0483162724', via: 'sda' }));
  await t('SDA de longueur incohérente refusé', () => assert.strictEqual(C.dialPlan('11', { appelMobile: true, prefixeSDA: '048316' }), null));
  await t('appel désactivé', () => assert.strictEqual(C.dialPlan('0494145600', { appelMobile: false }), null));

  const H = { appelMobile: true, prefixeSDA: '048316', sdaExclus: '3, 6' };
  await t('postes 3xxx et 6xxx non joignables de l\'extérieur', () => {
    assert.strictEqual(C.dialPlan('3673', H), null);
    assert.strictEqual(C.dialPlan('6062', H), null);
    assert.deepStrictEqual(C.dialPlan('2016', H), { tel: '0483162016', via: 'sda' });
    assert.ok(C.sdaExcluded('3540', H) && !C.sdaExcluded('2054', H));
  });
  await t('fiche « interne seulement » jamais appelable', () => assert.strictEqual(C.dialPlan('2222', H, { interneSeul: true }), null));
  await t('catégories', () => {
    assert.strictEqual(C.catOf({ role: 'INT' }), 'medecin');
    assert.strictEqual(C.catOf({ role: 'SDS' }), 'infirmier');
    assert.strictEqual(C.catOf({ role: 'SEC' }), 'assec');
    assert.strictEqual(C.catOf({ role: '' }), 'autre');
    assert.strictEqual(C.catOf({ role: '', categorie: 'medecin' }), 'medecin');
  });
  await t('recherche par spécialité', () => assert.ok(C.matches({ service: 'USIC', specialite: 'Cardiologie', numeros: [] }, null, 'cardio')));
  await t('parseNumbers', () => assert.deepStrictEqual(C.parseNumbers('2086\n04 94 14 56 00 — GHT\n3711 / 06 22 91 65 39'),
    [{ n: '2086', note: '' }, { n: '04 94 14 56 00', note: 'GHT' }, { n: '3711', note: '' }, { n: '06 22 91 65 39', note: '' }]));
  await t('CSV aller-retour', () => {
    const csv = C.toCSV([Object.assign({ etab: 'e1' }, c)], { e1: { nom: 'CH; "X"', interne: false } });
    const rows = C.parseCSV(csv);
    assert.strictEqual(rows[0].etablissement, 'CH; "X"');
    assert.strictEqual(rows[0].type, 'externe');
    assert.strictEqual(rows[0].index, 'gériatrie, personne âgée');
  });
  await t('CSV : épinglage accueil conservé', () => {
    const csv = C.toCSV([{ etab: 'e1', service: 'Garde', numeros: [{ n: '2259', note: '' }], accueil: true }], { e1: { nom: 'H', interne: true } });
    assert.strictEqual(C.parseCSV(csv)[0].accueil, 'oui');
  });
  await t('SDA : seuls les postes commençant par 2 (annuaire HIA)', () => {
    const E = { appelMobile: true, prefixeSDA: '048316', sdaExclus: '1, 3, 4, 5, 6, 7, 8, 9' };
    assert.deepStrictEqual(C.dialPlan('2483', E), { tel: '0483162483', via: 'sda' });
    ['3540', '6050', '1580', '4626', '7933', '13'].forEach(n => assert.strictEqual(C.dialPlan(n, E), null, n));
    assert.strictEqual(C.dialPlan('06 11 13 17 16', E).tel, '0611131716');
  });
  await t('CSV séparateur virgule', () => assert.strictEqual(C.parseCSV('service,numeros\nOrtho,2180')[0].numeros, '2180'));

  await t('chiffrement aller-retour et mauvais code refusé', async () => {
    const code = K.generateCode();
    assert.ok(K.isValidCode(code));
    const a = await K.teamKeys(code);
    const node = await K.encryptJSON(a.key, { x: 1 });
    assert.deepStrictEqual(await K.decryptJSON(a.key, node), { x: 1 });
    const b = await K.teamKeys(K.generateCode());
    await assert.rejects(K.decryptJSON(b.key, node));
    assert.match(a.room, /^[0-9a-f]{32}$/);
  });
  await t('clé des données enveloppée (code puis secret biométrique PRF)', async () => {
    const raw = K.randomBytes(32);
    const salt = K.newSalt();
    const pinKey = await K.vaultKey('123456', salt, 1000);
    const wp = await K.encryptBytes(pinKey, raw);
    const prf = K.randomBytes(32);
    const bio = await K.encryptBytes(await K.prfWrapKey(prf), raw);
    assert.deepStrictEqual(await K.decryptBytes(await K.vaultKey('123456', salt, 1000), wp), raw);
    assert.deepStrictEqual(await K.decryptBytes(await K.prfWrapKey(prf), bio), raw);
    await assert.rejects(K.decryptBytes(await K.prfWrapKey(K.randomBytes(32)), bio));
    await assert.rejects(K.decryptBytes(await K.vaultKey('654321', salt, 1000), wp));
  });
  await t('annuaire intégré lisible avec le code d\'équipe (si LSU_CODE fourni)', async () => {
    if (!process.env.LSU_CODE) return;
    global.window = {}; require('../js/seed.enc.js');
    const { key } = await K.teamKeys(process.env.LSU_CODE);
    const seed = await K.decryptJSON(key, global.window.LSU_SEED);
    assert.ok(Object.keys(seed.contacts).length > 900);
    const cs = Object.values(seed.contacts);
    assert.ok(cs.some(c => c.numeros.some(x => x.n === '2483') && /Cardiologie/.test(c.specialite)));
    assert.strictEqual(seed.etabs.e_principal.sdaExclus, '1, 3, 4, 5, 6, 7, 8, 9');
    cs.forEach(c => assert.match(c.id, /^[a-z]_[a-z0-9-]{1,120}$/));
  });
  console.log(n + ' tests réussis');
})();
