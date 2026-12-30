/* LeSacA_Urge - application
   Annuaire telephonique securise : numeros courts de l'hopital et contacts exterieurs.
   ©2026 LESACA Julien - Tous droits reserves. */
'use strict';
(function () {
  const CFG = window.LSU_CONFIG || {};
  const Core = window.LSUCore;
  const K = window.LSUCrypto;
  const VAULT = 'lsu.vault.v1';
  const FAILS = 'lsu.fails';
  const NUMPAD = 'lsu.numpad';

  let S = null;          // etat dechiffre (en memoire seulement quand deverrouille)
  let vault = null;      // { key, salt, iter }
  let team = null;       // { key, room }
  let sync = null;
  let ui = { tab: 'accueil', spec: '', q: '', chips: [], etabFilter: '', open: {} };
  let lastActivity = Date.now();
  let hiddenAt = 0;
  let saveTimer = null;

  const $ = (sel, el) => (el || document).querySelector(sel);

  /* ---------- Construction DOM sure (jamais d'innerHTML avec des donnees) ---------- */
  function h(tag, attrs, ...kids) {
    const el = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v == null || v === false) continue;
      if (k === 'class') el.className = v;
      else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
      else if (k === 'value') el.value = v;
      else if (k === 'checked') el.checked = !!v;
      else el.setAttribute(k, v === true ? '' : v);
    }
    for (const kid of kids.flat(Infinity)) {
      if (kid == null || kid === false) continue;
      el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)));
    }
    return el;
  }
  const ICONS = {
    phone: 'M6.6 10.8c1.4 2.8 3.8 5.1 6.6 6.6l2.2-2.2c.3-.3.7-.4 1-.2 1.1.4 2.3.6 3.6.6.6 0 1 .4 1 1V20c0 .6-.4 1-1 1C10.6 21 3 13.4 3 4c0-.6.4-1 1-1h3.5c.6 0 1 .4 1 1 0 1.3.2 2.5.6 3.6.1.3 0 .7-.2 1z',
    star: 'M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z',
    book: 'M5 4h10a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h10',
    globe: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z',
    gear: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM19.4 13.5l1.6 1.2-1.8 3.1-1.9-.7a7 7 0 0 1-1.8 1l-.3 2h-3.6l-.3-2a7 7 0 0 1-1.8-1l-1.9.7-1.8-3.1 1.6-1.2a7 7 0 0 1 0-2.1L3.8 10l1.8-3.1 1.9.7a7 7 0 0 1 1.8-1l.3-2h3.6l.3 2a7 7 0 0 1 1.8 1l1.9-.7 1.8 3.1-1.6 1.3a7 7 0 0 1 0 2.1z',
    lock: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3',
    plus: 'M12 5v14M5 12h14',
    search: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20',
    copy: 'M8 8h11v13H8zM5 16H4V3h11v1',
    edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4',
    x: 'M6 6l12 12M18 6 6 18',
    refresh: 'M20 11a8 8 0 0 0-14.3-4.6L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.6L20 16M20 20v-4h-4',
    msg: 'M4 5h16v11H9l-5 4z',
    alert: 'M12 3 2 20h20zM12 10v5M12 17.5v.5',
    finger: 'M7.5 4.5A8 8 0 0 1 20 11v2M4 9a8 8 0 0 1 1.2-2.6M4 13v-2M8 20c1-1.7 1.5-3.8 1.5-6v-3a2.5 2.5 0 0 1 5 0v1M12 11v3c0 2.7-.7 5.2-2 7.3M17 14c0 2.4-.4 4.6-1.2 6.6M14.5 14v.5'
  };
  function icon(name, cls) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24'); svg.setAttribute('aria-hidden', 'true');
    if (cls) svg.setAttribute('class', cls);
    const p = document.createElementNS(ns, 'path'); p.setAttribute('d', ICONS[name]);
    svg.append(p); return svg;
  }

  function toast(msg, ms) {
    const t = $('#toast'); t.textContent = msg; t.hidden = false;
    clearTimeout(toast.tm); toast.tm = setTimeout(() => { t.hidden = true; }, ms || 2200);
  }
  async function copy(text) {
    try { await navigator.clipboard.writeText(text); toast('Copié : ' + text); }
    catch (e) { toast('Copie impossible'); }
  }
  function fmtDate(t) {
    if (!t) return '';
    return new Date(t).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' });
  }

  /* ---------- Coffre local chiffre ---------- */
  function readVault() { try { return JSON.parse(localStorage.getItem(VAULT) || 'null'); } catch (e) { return null; } }
  async function saveNow() {
    if (!S || !vault) return;
    const node = await K.encryptJSON(vault.key, S);
    localStorage.setItem(VAULT, JSON.stringify({ v: 2, salt: vault.salt, iter: vault.iter, wp: vault.wp, bio: vault.bio || null, iv: node.iv, ct: node.ct }));
  }
  /* Coffre v2 : donnees chiffrees par une cle aleatoire (DEK), elle-meme enveloppee
     par la cle du code (wp) et, si l'utilisateur l'a autorise, par la biometrie (bio). */
  async function newVault(pin) {
    const raw = K.randomBytes(32);
    const salt = K.newSalt();
    const pinKey = await K.vaultKey(pin, salt, K.VAULT_ITER);
    const v = { key: await K.importRaw(raw), salt, iter: K.VAULT_ITER, wp: await K.encryptBytes(pinKey, raw), bio: null };
    raw.fill(0);
    return v;
  }
  // Ouvre le coffre stocke avec le code ; migre un coffre v1 (cle = code) vers v2
  async function openWithPin(pin, v) {
    const pinKey = await K.vaultKey(pin, v.salt, v.iter);
    if (v.wp) {
      const raw = await K.decryptBytes(pinKey, v.wp);
      const key = await K.importRaw(raw); raw.fill(0);
      return { state: await K.decryptJSON(key, v), vault: { key, salt: v.salt, iter: v.iter, wp: v.wp, bio: v.bio || null }, migrated: false };
    }
    const state = await K.decryptJSON(pinKey, v);
    const raw = K.randomBytes(32);
    const nv = { key: await K.importRaw(raw), salt: v.salt, iter: v.iter, wp: await K.encryptBytes(pinKey, raw), bio: null };
    raw.fill(0);
    return { state, vault: nv, migrated: true };
  }
  async function finishUnlock(migrated) {
    localStorage.removeItem(FAILS);
    team = await K.teamKeys(S.teamCode);
    const added = await mergeSeed();
    if (migrated) await saveNow(); else if (added) persist();
    startApp();
  }

  /* ---------- Biometrie (WebAuthn + extension PRF) ----------
     La cle d'acces (passkey) creee sur le telephone fournit, apres verification
     biometrique par le systeme, un secret (PRF) qui deverrouille la cle des donnees.
     Rien de biometrique n'est lu ni stocke par l'application. */
  const BIO_OK = CFG.biometrie !== false && typeof window.PublicKeyCredential === 'function' && window.isSecureContext;
  async function bioAvailable() {
    if (!BIO_OK) return false;
    try { return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable(); } catch (e) { return false; }
  }
  async function bioSecret(bio) {
    const cred = await navigator.credentials.get({ publicKey: {
      challenge: K.randomBytes(32), timeout: 60000, userVerification: 'required',
      allowCredentials: [{ type: 'public-key', id: K.unb64(bio.id) }],
      extensions: { prf: { eval: { first: K.unb64(bio.prfSalt) } } } } });
    const r = cred && cred.getClientExtensionResults().prf;
    if (!r || !r.results || !r.results.first) throw new Error('PRF');
    return new Uint8Array(r.results.first);
  }
  async function enableBio(pin) {
    const v = readVault();
    const pinKey = await K.vaultKey(pin, v.salt, v.iter);
    let raw;
    try { raw = await K.decryptBytes(pinKey, v.wp); } catch (e) { throw new Error('Code incorrect.'); }
    const prfSalt = K.randomBytes(32);
    const cred = await navigator.credentials.create({ publicKey: {
      rp: { name: 'LeSacA_Urge' },
      user: { id: K.randomBytes(16), name: 'LeSacA_Urge', displayName: 'LeSacA_Urge (déverrouillage)' },
      challenge: K.randomBytes(32), timeout: 60000,
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'preferred', userVerification: 'required' },
      extensions: { prf: { eval: { first: prfSalt } } } } });
    const ext = cred.getClientExtensionResults().prf;
    if (!ext || ext.enabled === false) throw new Error('Ce téléphone ou ce navigateur ne permet pas encore le déverrouillage biométrique sécurisé (extension PRF).');
    const bio = { id: K.b64(cred.rawId), prfSalt: K.b64(prfSalt), t: Date.now() };
    // Certains systemes ne renvoient le secret qu'a l'authentification : seconde demande dans ce cas
    const out = ext.results && ext.results.first ? new Uint8Array(ext.results.first) : await bioSecret(bio);
    Object.assign(bio, await K.encryptBytes(await K.prfWrapKey(out), raw));
    raw.fill(0); out.fill(0);
    vault.bio = bio;
    await saveNow();
  }
  async function unlockWithBio(err) {
    const v = readVault();
    if (!v || !v.bio) return;
    err.textContent = 'Vérification biométrique…';
    try {
      const out = await bioSecret(v.bio);
      const raw = await K.decryptBytes(await K.prfWrapKey(out), v.bio);
      out.fill(0);
      const key = await K.importRaw(raw); raw.fill(0);
      S = await K.decryptJSON(key, v);
      vault = { key, salt: v.salt, iter: v.iter, wp: v.wp, bio: v.bio };
      await finishUnlock(false);
    } catch (e) {
      err.textContent = e && e.name === 'NotAllowedError' ? 'Biométrie annulée ou refusée : utilisez votre code.' : 'Biométrie indisponible : utilisez votre code.';
    }
  }
  function persist() { clearTimeout(saveTimer); saveTimer = setTimeout(() => saveNow().catch(() => toast('Enregistrement impossible')), 250); }

  function emptyState(code) {
    return {
      v: 1, teamCode: K.formatCode(code), dbUrl: CFG.firebaseDatabaseUrl || '', seedT: 0,
      contacts: {}, etabs: {}, requests: {}, tomb: {},
      prefs: { nom: '', autoLock: CFG.autoLockMinutes || 5, favoris: [], specialites: (CFG.specialitesAccueil || []).slice() }, role: 'editeur'
    };
  }

  async function mergeSeed() {
    const seed = window.LSU_SEED;
    if (!seed || !team) return 0;
    let data;
    try { data = await K.decryptJSON(team.key, seed); } catch (e) { return 0; }
    if (!data || S.seedT >= data.t) return 0;
    let n = 0;
    for (const [map, src] of [['etabs', data.etabs], ['contacts', data.contacts]]) {
      for (const id of Object.keys(src || {})) {
        // La fiche integree ne remplace qu'une version locale plus ancienne (jamais une modification plus recente)
        const loc = S[map][id];
        if ((S.tomb[id] || 0) >= (src[id].t || 0) || (loc && (loc.t || 0) >= (src[id].t || 0))) continue;
        S[map][id] = src[id]; n++;
      }
    }
    S.seedT = data.t;
    return n;
  }
  async function seedReadable(key) {
    if (!window.LSU_SEED) return false;
    try { await K.decryptJSON(key, window.LSU_SEED); return true; } catch (e) { return false; }
  }

  /* ---------- Ecran de verrouillage ---------- */
  function lockShell(...content) {
    const lock = $('#lock');
    lock.replaceChildren(h('div', { class: 'head lock-head' }, emergencyBar()), h('div', { class: 'lock-card' },
      h('img', { src: 'icons/icon-192.png', alt: '', width: 96, height: 96, class: 'lock-logo' }),
      h('h1', { class: 'lock-title' }, 'LeSacA', h('span', {}, '_Urge')),
      h('p', { class: 'lock-sub' }, 'Annuaire des urgences'),
      ...content,
      h('p', { class: 'copyright' }, '©2026 LESACA Julien · Tous droits réservés')));
    lock.hidden = false; $('#app').hidden = true;
    const f = lock.querySelector('.btn.bio') || lock.querySelector('input'); if (f) setTimeout(() => f.focus(), 50);
  }

  function secretInput(id, label, auto) {
    const numeric = localStorage.getItem(NUMPAD) === '1';
    return h('label', { class: 'field' }, h('span', {}, label),
      h('input', { id, type: 'password', autocomplete: auto || 'current-password', inputmode: numeric ? 'numeric' : 'text', required: true }));
  }
  function numpadToggle() {
    const on = localStorage.getItem(NUMPAD) === '1';
    return h('button', { type: 'button', class: 'link', onclick: () => {
      localStorage.setItem(NUMPAD, on ? '0' : '1');
      document.querySelectorAll('#lock input[type=password]').forEach(i => { i.inputMode = on ? 'text' : 'numeric'; });
      toast(on ? 'Clavier complet' : 'Clavier numérique');
    } }, 'Clavier numérique / complet');
  }

  function showSetup() {
    const err = h('p', { class: 'err', role: 'alert' });
    const codeIn = h('input', { id: 'teamCode', autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: 'XXXX-XXXX-XXXX-XXXX-XXXX' });
    lockShell(
      h('p', {}, 'Première ouverture sur cet appareil. Saisissez le ', h('b', {}, 'code d\'équipe'), ' transmis par l\'administrateur de l\'annuaire.'),
      h('label', { class: 'field' }, h('span', {}, 'Code d\'équipe'), codeIn),
      err,
      h('button', { class: 'btn primary block', onclick: async (e) => {
        const code = codeIn.value;
        if (!K.isValidCode(code)) { err.textContent = 'Code invalide : 20 caractères (lettres et chiffres).'; return; }
        e.target.disabled = true; err.textContent = 'Vérification…';
        const t = await K.teamKeys(code);
        if (window.LSU_SEED && !(await seedReadable(t.key))) {
          err.textContent = 'Ce code ne correspond pas à l\'annuaire de cette application.';
          e.target.disabled = false; return;
        }
        err.textContent = '';
        showChoosePin(code);
      } }, 'Continuer'),
      h('details', { class: 'admin' }, h('summary', {}, 'Administrateur : créer un nouvel annuaire vide'),
        h('p', {}, 'Génère un nouveau code d\'équipe. L\'annuaire initial intégré ne sera pas lisible avec ce code.'),
        h('button', { class: 'btn', onclick: () => {
          const c = K.generateCode();
          if (confirm('Nouveau code d\'équipe :\n\n' + c + '\n\nNotez-le en lieu sûr : il sera nécessaire sur chaque appareil. Continuer ?')) showChoosePin(c);
        } }, 'Générer un code d\'équipe')));
  }

  function showChoosePin(code) {
    const err = h('p', { class: 'err', role: 'alert' });
    lockShell(
      h('p', {}, 'Choisissez le code de déverrouillage de l\'application sur cet appareil (6 caractères minimum). Une phrase de passe est plus sûre qu\'un code chiffré.'),
      secretInput('pin1', 'Code de déverrouillage', 'new-password'),
      secretInput('pin2', 'Confirmer', 'new-password'),
      numpadToggle(),
      err,
      h('button', { class: 'btn primary block', onclick: async (e) => {
        const a = $('#pin1').value, b = $('#pin2').value;
        if (a.length < 6) { err.textContent = '6 caractères minimum.'; return; }
        if (a !== b) { err.textContent = 'Les deux saisies diffèrent.'; return; }
        e.target.disabled = true; err.textContent = 'Chiffrement…';
        vault = await newVault(a);
        S = emptyState(code);
        team = await K.teamKeys(S.teamCode);
        await mergeSeed();
        await saveNow();
        startApp();
        if (await bioAvailable()) setTimeout(() => bioSheet(true), 400);
      } }, 'Créer et ouvrir'));
  }

  function showUnlock(msg) {
    const err = h('p', { class: 'err', role: 'alert' }, msg || '');
    const go = async (btn) => {
      const f = JSON.parse(localStorage.getItem(FAILS) || '{"n":0,"until":0}');
      if (Date.now() < f.until) { err.textContent = 'Trop d\'essais. Réessayez dans ' + Math.ceil((f.until - Date.now()) / 1000) + ' s.'; return; }
      const v = readVault();
      btn.disabled = true; err.textContent = 'Déverrouillage…';
      let opened;
      try { opened = await openWithPin($('#pin').value, v); } catch (e) { opened = null; }
      if (opened) {
        S = opened.state; vault = opened.vault;
        await finishUnlock(opened.migrated);
      } else {
        f.n++; if (f.n >= 5) f.until = Date.now() + 30000 * Math.pow(2, f.n - 5);
        localStorage.setItem(FAILS, JSON.stringify(f));
        err.textContent = 'Code incorrect' + (f.n >= 5 ? ' — attente imposée.' : '.');
        btn.disabled = false; $('#pin').value = ''; $('#pin').focus();
      }
    };
    const btn = h('button', { class: 'btn primary block', type: 'submit' }, 'Déverrouiller');
    const v0 = readVault();
    const bioBtn = v0 && v0.bio && BIO_OK
      ? h('button', { type: 'button', class: 'btn bio block', onclick: () => unlockWithBio(err) }, icon('finger'), 'Déverrouiller par biométrie')
      : null;
    lockShell(
      bioBtn,
      bioBtn ? h('p', { class: 'or' }, 'ou avec votre code') : null,
      h('form', { onsubmit: (e) => { e.preventDefault(); go(btn); } }, secretInput('pin', 'Code de déverrouillage'), err, btn),
      numpadToggle(),
      h('button', { type: 'button', class: 'link danger', onclick: () => {
        if (confirm('Effacer toutes les données de LeSacA_Urge sur cet appareil ?\nLe code d\'équipe sera nécessaire pour les récupérer (si la synchronisation est configurée).')) {
          localStorage.removeItem(VAULT); localStorage.removeItem(FAILS); showSetup();
        }
      } }, 'Code oublié : réinitialiser cet appareil'));
  }

  function lock(reason) {
    if (!S) return;
    saveNow().finally(() => {
      if (sync) sync.stop();
      S = null; vault = null; team = null;
      $('#app').replaceChildren(); $('#app').hidden = true;
      showUnlock(reason);
    });
  }

  /* ---------- Donnees ---------- */
  const canEdit = () => !CFG.profilsActifs || (S && S.role === 'editeur');
  const etabOf = (c) => S.etabs[c.etab] || null;
  const contactsList = () => Object.values(S.contacts);
  const internalIds = () => Object.values(S.etabs).filter(e => e.interne).map(e => e.id);
  function allDocs() { return Object.assign({}, S.contacts, S.etabs, S.requests); }
  function mapFor(id) { return id[0] === 'c' ? S.contacts : id[0] === 'e' ? S.etabs : id[0] === 'r' ? S.requests : null; }

  function saveRecord(rec, quiet) {
    rec.t = Date.now();
    rec.auteur = S.prefs.nom || rec.auteur || '';
    mapFor(rec.id)[rec.id] = rec;
    delete S.tomb[rec.id];
    persist(); if (sync) sync.push(rec.id);
    if (!quiet) render();
  }
  function deleteRecord(id) {
    const m = mapFor(id); if (!m) return;
    delete m[id]; S.tomb[id] = Date.now();
    persist(); if (sync) sync.pushDelete(id, S.tomb[id]);
    render();
  }

  /* ---------- Synchronisation ---------- */
  function startSync() {
    if (!sync) {
      sync = new window.LSUSync.SyncEngine({
        getDocs: () => S ? allDocs() : {},
        getTombs: () => S ? S.tomb : {},
        apply: (id, rec) => { const m = mapFor(id); if (m && S) { m[id] = rec; } },
        applyDelete: (id, t) => {
          const m = S && mapFor(id); if (!m || !m[id]) { if (S) S.tomb[id] = Math.max(S.tomb[id] || 0, t); return false; }
          delete m[id]; S.tomb[id] = t; return true;
        },
        onStatus: () => updateSyncPill(),
        onChange: () => { persist(); render(); }
      });
    }
    if (S.dbUrl && navigator.onLine) sync.start(S.dbUrl, team.key, team.room);
    else { sync.stop(); updateSyncPill(); }
  }
  function updateSyncPill() {
    const pill = $('#syncPill'); if (!pill) return;
    const st = !S || !S.dbUrl ? 'local' : (!navigator.onLine ? 'offline' : sync ? sync.status : 'off');
    const label = { local: 'Local', off: 'Local', connecting: 'Connexion…', online: 'À jour', offline: 'Hors ligne', error: 'Erreur' }[st] || st;
    pill.dataset.state = st;
    pill.querySelector('.label').textContent = label;
    const st2 = $('#syncState'); if (st2) st2.textContent = label + (sync && sync.lastSync ? ' · dernière mise à jour ' + fmtDate(sync.lastSync) : '');
  }
  function updateNow() {
    if (!S.dbUrl) { toast('Synchronisation non configurée (Réglages).'); return; }
    if (!navigator.onLine) { toast('Pas de connexion Internet.'); return; }
    sync.start(S.dbUrl, team.key, team.room); toast('Mise à jour…');
  }

  /* ---------- Application ---------- */
  /* ---------- Numeros d'urgence internes (toujours visibles, en anglais) ---------- */
  const EMERGENCY = CFG.urgences || [];
  function emergencyBar() {
    return h('div', { class: 'emerg', role: 'region', 'aria-label': 'Emergency numbers' },
      EMERGENCY.map(u => h('button', { type: 'button', class: 'emerg-btn', onclick: () => emergencySheet(u) },
        h('span', { class: 'emerg-num' }, u.n), h('span', { class: 'emerg-label' }, u.label))));
  }
  function emergencySheet(u) {
    sheet(u.label,
      h('div', { class: 'big-num emerg-big' }, u.n),
      h('p', { class: 'note' }, u.fr || ''),
      h('p', { class: 'internal-only' }, 'Internal number — dial from a hospital phone only.', h('br'), 'Numéro interne : non joignable depuis un téléphone extérieur.'),
      h('button', { class: 'btn block', type: 'button', onclick: () => copy(u.n) }, icon('copy'), 'Copier'));
  }

  function startApp() {
    $('#lock').hidden = true; $('#lock').replaceChildren();
    const app = $('#app'); app.hidden = false;
    app.replaceChildren(
      h('div', { class: 'head' },
        h('header', { class: 'topbar' },
          h('div', { class: 'brand' }, h('img', { src: 'icons/icon-64.png', alt: '', width: 34, height: 34 }),
            h('div', {}, h('div', { class: 'brand-name' }, 'LeSacA', h('b', {}, '_Urge')), h('div', { class: 'brand-sub' }, 'Annuaire des urgences'))),
          h('button', { id: 'syncPill', class: 'sync-pill', type: 'button', title: 'Mettre à jour', onclick: updateNow },
            h('span', { class: 'dot' }), h('span', { class: 'label' }, 'Local')),
          h('button', { class: 'icon-btn', type: 'button', title: 'Verrouiller', 'aria-label': 'Verrouiller', onclick: () => lock() }, icon('lock'))),
        emergencyBar(),
        h('div', { class: 'searchbar' }, icon('search'),
          h('input', { id: 'q', type: 'search', placeholder: 'Spécialité, service, numéro, mot-clé…', autocomplete: 'off', 'aria-label': 'Rechercher', value: ui.q,
            oninput: (e) => { ui.q = e.target.value; ui.spec = ''; renderView(); } }))),
      h('div', { id: 'view', class: 'view' }),
      h('nav', { class: 'tabbar', 'aria-label': 'Sections' },
        tabBtn('accueil', 'star', 'Accueil'), tabBtn('annuaire', 'book', 'Hôpital'),
        tabBtn('exterieurs', 'globe', 'Extérieurs'), tabBtn('reglages', 'gear', 'Réglages')));
    startSync();
    render();
  }
  function tabBtn(id, ic, label) {
    return h('button', { type: 'button', class: 'tab', 'data-tab': id, onclick: () => { ui.tab = id; ui.spec = ''; render(); window.scrollTo(0, 0); } }, icon(ic), h('span', {}, label));
  }

  function render() {
    if (!S || $('#app').hidden) return;
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.tab === ui.tab));
    const sb = $('.searchbar'); if (sb) sb.hidden = ui.tab === 'reglages';
    renderView(); updateSyncPill();
  }

  function renderView() {
    const v = $('#view'); if (!v) return;
    let content;
    if (ui.tab === 'reglages') content = viewSettings();
    else if (ui.tab === 'exterieurs') content = viewExternal();
    else if (ui.q.trim()) content = viewSearch();
    else if (ui.spec) content = viewSpecialty(ui.spec);
    else if (ui.tab === 'annuaire') content = viewInternal();
    else content = viewHome();
    v.replaceChildren(...[].concat(content).flat(Infinity).filter(x => x != null && x !== false));
  }

  function sortContacts(list) {
    return list.sort((a, b) => (a.ordre ?? 1e9) - (b.ordre ?? 1e9) || Core.norm(a.service).localeCompare(Core.norm(b.service)));
  }
  function byCat(list) {
    return sortContacts(list).sort((a, b) => Core.CAT_ORDER.indexOf(Core.catOf(a)) - Core.CAT_ORDER.indexOf(Core.catOf(b)));
  }
  function groupBy(list, keyFn) {
    const m = new Map();
    for (const c of list) { const k = keyFn(c); if (!m.has(k)) m.set(k, []); m.get(k).push(c); }
    return m;
  }

  /* ---------- Specialites ---------- */
  const specsOf = (c) => { const l = Core.splitSpecs(c.specialite); return l.length ? l : ['Autres']; };
  function internalContacts() { const ints = internalIds(); return contactsList().filter(c => ints.includes(c.etab)); }
  function allSpecialties() {
    const m = new Map();
    internalContacts().forEach(c => specsOf(c).forEach(s => { const k = Core.norm(s); if (!m.has(k)) m.set(k, { name: s, n: 0 }); m.get(k).n++; }));
    return [...m.values()].sort((a, b) => (a.name === 'Autres') - (b.name === 'Autres') || Core.norm(a.name).localeCompare(Core.norm(b.name)));
  }
  function contactsOfSpec(name) {
    const k = Core.norm(name);
    return internalContacts().filter(c => specsOf(c).some(s => Core.norm(s) === k));
  }
  function homeSpecs() {
    const all = allSpecialties();
    const want = (S.prefs.specialites || CFG.specialitesAccueil || []).map(Core.norm);
    const chosen = want.map(k => all.find(s => Core.norm(s.name) === k)).filter(Boolean);
    return { chosen, others: all.filter(s => !chosen.includes(s)) };
  }
  function openSpec(name) { ui.spec = name; ui.q = ''; const q = $('#q'); if (q) q.value = ''; renderView(); window.scrollTo(0, 0); }

  function legend() {
    return h('div', { class: 'legend' }, Core.CAT_ORDER.map(k => h('span', { class: 'lg cat-' + k }, k === 'infirmier' ? 'Infirmier' : k === 'assec' ? 'AS / secrétariat' : Core.CATS[k])));
  }

  // Pastille compacte : numero + libelle court (accueil)
  function quickNum(c, n, label) {
    return h('button', { type: 'button', class: 'qnum cat-' + Core.catOf(c), onclick: () => numberSheet(c, n) },
      h('span', { class: 'qn' }, Core.formatNumber(n.n)), h('span', { class: 'ql' }, label));
  }
  function shortLabel(c, specName) {
    const role = Core.ROLES[c.role] || c.role || '';
    const svc = Core.norm(c.service).startsWith(Core.norm(specName)) ? '' : c.service;
    const r = role && !Core.norm(svc).includes(Core.norm(role).split(' ')[0]) ? role : '';
    return [svc, r].filter(Boolean).join(' · ') || role || c.service;
  }

  /* ---------- Vues ---------- */
  function viewHome() {
    const { chosen, others } = homeSpecs();
    const favs = S.prefs.favoris.map(id => S.contacts[id]).filter(Boolean);
    const cards = chosen.map(sp => {
      const list = byCat(contactsOfSpec(sp.name));
      // Numeros epingles (gardes) s'il y en a, sinon tous les medecins de la specialite
      const pinned = list.filter(c => c.accueil);
      const docs = pinned.length ? pinned : list.filter(c => Core.catOf(c) === 'medecin');
      return h('section', { class: 'spec-card' },
        h('button', { type: 'button', class: 'spec-head', onclick: () => openSpec(sp.name) },
          h('span', {}, sp.name), h('span', { class: 'more' }, 'Service', h('span', { class: 'n' }, list.length), '›')),
        h('div', { class: 'qnums' }, docs.length
          ? docs.flatMap(c => (c.numeros || []).map(n => quickNum(c, n, shortLabel(c, sp.name))))
          : h('span', { class: 'hint' }, 'Pas de numéro médecin enregistré — voir le service.')));
    });
    return [
      legend(),
      cards.length ? cards : h('p', { class: 'hint' }, 'Choisissez vos spécialités d\'accueil dans Réglages.'),
      others.length ? section('Autres spécialités', h('div', { class: 'chips spec-chips' }, others.map(s => h('button', { type: 'button', class: 'chip', onclick: () => openSpec(s.name) }, s.name, h('span', { class: 'n' }, s.n))))) : null,
      favs.length ? section('Favoris', favs.map(c => contactRow(c, true))) : h('p', { class: 'hint' }, 'Astuce : touchez l\'étoile d\'un contact pour l\'ajouter aux favoris.'),
      canEdit() ? fab() : null
    ];
  }

  function catGroups(list) {
    const g = groupBy(byCat(list), c => Core.catOf(c));
    return Core.CAT_ORDER.filter(k => g.has(k)).map(k => [h('h4', { class: 'cat-title cat-' + k }, Core.CATS[k]), g.get(k).map(c => contactRow(c, true))]);
  }

  function viewSpecialty(name) {
    const list = contactsOfSpec(name);
    return [
      h('button', { type: 'button', class: 'back', onclick: () => { ui.spec = ''; renderView(); } }, '‹ Retour'),
      h('h2', { class: 'spec-title' }, name),
      legend(),
      list.length ? h('section', { class: 'block' }, catGroups(list)) : empty('Aucun numéro pour cette spécialité.'),
      canEdit() ? fab(name) : null
    ];
  }

  function viewInternal() {
    const specs = allSpecialties();
    if (!specs.length) return [empty('Aucun numéro interne. Ajoutez-en avec le bouton +, ou importez un fichier (Réglages).'), canEdit() ? fab() : null];
    return [legend(), ...specs.map(sp => collapsible('spec:' + sp.name, sp.name, sp.n, catGroups(contactsOfSpec(sp.name)))), canEdit() ? fab() : null];
  }

  function viewSearch() {
    const res = sortContacts(contactsList().filter(c => Core.matches(c, etabOf(c), ui.q)));
    if (!res.length) return [empty('Aucun résultat pour « ' + ui.q + ' ».')];
    const ints = internalIds();
    const a = res.filter(c => ints.includes(c.etab)), b = res.filter(c => !ints.includes(c.etab));
    return [
      h('p', { class: 'count' }, res.length + ' résultat' + (res.length > 1 ? 's' : '')),
      a.length ? section('Hôpital', a.map(c => contactRow(c, true))) : null,
      b.length ? section('Extérieurs', b.map(c => contactRow(c, true))) : null
    ];
  }

  function viewExternal() {
    const exts = Object.values(S.etabs).filter(e => !e.interne).sort((a, b) => Core.norm(a.nom).localeCompare(Core.norm(b.nom)));
    const extIds = exts.map(e => e.id);
    const all = contactsList().filter(c => extIds.includes(c.etab));
    // Filtres proposes : mots-cles indexes des contacts et des etablissements exterieurs
    const freq = new Map();
    const addKw = (kw) => { const k = Core.norm(kw); if (!k) return; const f = freq.get(k) || { label: kw, n: 0 }; f.n++; freq.set(k, f); };
    all.forEach(c => Core.splitKeywords(c.index).forEach(addKw));
    exts.forEach(e => Core.splitKeywords(e.index).forEach(addKw));
    const chips = [...freq.entries()].sort((a, b) => b[1].n - a[1].n || a[0].localeCompare(b[0]));
    ui.chips = ui.chips.filter(k => freq.has(k));
    if (ui.etabFilter && !S.etabs[ui.etabFilter]) ui.etabFilter = '';

    const list = all.filter(c => (!ui.etabFilter || c.etab === ui.etabFilter)
      && ui.chips.every(k => Core.hasKeyword(c, etabOf(c), k))
      && Core.matches(c, etabOf(c), ui.q));
    const shownEtabs = exts.filter(e => (!ui.etabFilter || e.id === ui.etabFilter)
      && (list.some(c => c.etab === e.id) || (!ui.chips.length && !ui.q.trim() && (!ui.etabFilter || e.id === ui.etabFilter)) || (ui.chips.length && ui.chips.every(k => Core.splitKeywords(e.index).map(Core.norm).includes(k)))));

    const filters = h('div', { class: 'filters' },
      h('select', { class: 'etab-select', 'aria-label': 'Établissement', onchange: (e) => { ui.etabFilter = e.target.value; renderView(); } },
        h('option', { value: '' }, 'Tous les établissements (' + exts.length + ')'),
        exts.map(e => h('option', { value: e.id, selected: ui.etabFilter === e.id }, e.nom))),
      chips.length ? h('div', { class: 'chips' }, chips.map(([k, f]) => h('button', { type: 'button', class: 'chip' + (ui.chips.includes(k) ? ' on' : ''),
        onclick: () => { ui.chips = ui.chips.includes(k) ? ui.chips.filter(x => x !== k) : ui.chips.concat(k); renderView(); } }, f.label, h('span', { class: 'n' }, f.n)))) : null,
      ui.chips.length ? h('button', { type: 'button', class: 'link', onclick: () => { ui.chips = []; renderView(); } }, 'Effacer les filtres') : null);

    const body = shownEtabs.length ? shownEtabs.map(e => {
      const items = sortContacts(list.filter(c => c.etab === e.id));
      const groups = groupBy(items, c => c.service || '—');
      return h('section', { class: 'etab' }, etabHeader(e),
        items.length ? [...groups].map(([svc, cs]) => h('div', { class: 'svc' }, h('h4', {}, svc), cs.map(c => contactRow(c, false, true))))
          : h('p', { class: 'hint' }, 'Aucun service enregistré pour cet établissement.'));
    }) : [empty(exts.length ? 'Aucun contact ne correspond aux filtres.' : 'Aucun contact extérieur pour l\'instant. Ajoutez un établissement (bouton ci-dessous), puis ses services avec des mots-clés indexés (ex. « gériatrie »).')];

    return [filters, ...body,
      canEdit() ? h('div', { class: 'row-actions' },
        h('button', { class: 'btn', type: 'button', onclick: () => etabForm(null, false) }, icon('plus'), 'Établissement'),
        exts.length ? h('button', { class: 'btn primary', type: 'button', onclick: () => contactForm(null, ui.etabFilter || exts[0].id) }, icon('plus'), 'Contact') : null) : null];
  }

  function etabHeader(e) {
    const std = e.standard ? Core.parseNumbers(e.standard)[0] : null;
    return h('div', { class: 'etab-head' },
      h('div', { class: 'etab-title' }, h('h3', {}, e.nom),
        canEdit() ? h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Modifier l\'établissement', onclick: () => etabForm(e) }, icon('edit')) : null),
      std ? h('div', { class: 'etab-std' }, 'Standard ', numBtn({ id: e.id, etab: e.id, service: e.nom + ' (standard)', role: '', numeros: [std] }, std)) : null,
      h('div', { class: 'etab-policy' + (e.appelMobile === false ? ' no' : '') }, e.appelMobile === false ? 'Appel depuis le téléphone désactivé' : 'Appel depuis le téléphone autorisé'),
      e.commentaire ? h('p', { class: 'comment' }, e.commentaire) : null,
      e.index ? h('p', { class: 'kw' }, Core.splitKeywords(e.index).join(' · ')) : null);
  }

  function section(title, ...kids) { return h('section', { class: 'block' }, h('h2', {}, title), kids); }
  function collapsible(key, title, n, kids) {
    const d = h('details', { class: 'block', open: !!ui.open[key] }, h('summary', {}, h('span', {}, title), h('span', { class: 'n' }, n)), kids);
    d.addEventListener('toggle', () => { ui.open[key] = d.open; });
    return d;
  }
  function empty(msg) { return h('p', { class: 'empty' }, msg); }
  function fab(spec) {
    return h('button', { class: 'fab', type: 'button', 'aria-label': 'Ajouter un contact', onclick: () => contactForm(null, internalIds()[0], spec) }, icon('plus'));
  }

  function contactRow(c, showWhere, inEtab) {
    const fav = S.prefs.favoris.includes(c.id);
    const e = etabOf(c);
    const roleLabel = Core.ROLES[c.role] || c.role;
    const title = inEtab ? (roleLabel || 'Numéro') : c.service;
    const sub = inEtab ? '' : [roleLabel, showWhere ? (e && !e.interne ? e.nom : c.section) : ''].filter(Boolean).join(' · ');
    return h('div', { class: 'contact' },
      h('button', { class: 'star' + (fav ? ' on' : ''), type: 'button', 'aria-label': fav ? 'Retirer des favoris' : 'Ajouter aux favoris', 'aria-pressed': String(fav),
        onclick: () => { S.prefs.favoris = fav ? S.prefs.favoris.filter(x => x !== c.id) : S.prefs.favoris.concat(c.id); persist(); renderView(); } }, icon('star')),
      h('button', { class: 'who', type: 'button', onclick: () => detailSheet(c) },
        h('span', { class: 'svc-name' }, title,
          c.aVerifier ? h('span', { class: 'badge warn', title: 'Lecture incertaine ou numéro raturé sur la source' }, 'à vérifier') : null),
        sub ? h('span', { class: 'sub' }, sub) : null,
        c.commentaire ? h('span', { class: 'sub comment' }, c.commentaire) : null),
      h('div', { class: 'nums' }, (c.numeros || []).map(n => numBtn(c, n))));
  }

  function numBtn(c, n) {
    const full = Core.isFullNumber(n.n);
    return h('button', { class: 'num cat-' + Core.catOf(c) + (full ? ' full' : ''), type: 'button', title: n.note || '', onclick: (ev) => { ev.stopPropagation(); numberSheet(c, n); } },
      Core.formatNumber(n.n), n.note ? h('small', {}, n.note) : null);
  }

  /* ---------- Feuilles d'action ---------- */
  function sheet(title, ...content) {
    closeSheet();
    const close = () => closeSheet();
    const back = h('div', { class: 'sheet-back', onclick: (e) => { if (e.target === back) close(); } },
      h('div', { class: 'sheet', role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
        h('div', { class: 'sheet-head' }, h('h3', {}, title), h('button', { class: 'icon-btn sm', type: 'button', 'aria-label': 'Fermer', onclick: close }, icon('x'))),
        h('div', { class: 'sheet-body' }, ...content)));
    document.body.append(back);
    document.body.classList.add('modal-open');
    const f = back.querySelector('input, textarea, select, .btn'); if (f) setTimeout(() => f.focus(), 30);
    return back;
  }
  function closeSheet() { document.querySelectorAll('.sheet-back').forEach(x => x.remove()); document.body.classList.remove('modal-open'); }

  function numberSheet(c, n) {
    if (!n) return;
    const e = etabOf(c) || S.etabs[c.etab];
    const plan = Core.dialPlan(n.n, e, c);
    const internal = e && e.interne;
    const mainEtab = Object.values(S.etabs).find(x => x.interne);
    const deskPrefix = !internal && mainEtab && mainEtab.prefixeExterieur ? Core.digits(mainEtab.prefixeExterieur) : '';
    let info;
    if (plan) info = plan.via === 'sda' ? 'Composé depuis le téléphone : ' + Core.formatNumber(plan.tel) : null;
    else if (c.interneSeul) info = 'Numéro interne : non joignable depuis un téléphone extérieur. À composer depuis un poste de l\'hôpital.';
    else if (Core.sdaExcluded(n.n, e)) info = 'Ce poste n\'est pas joignable depuis l\'extérieur : à composer depuis un poste de l\'hôpital.';
    else if (e && e.appelMobile === false) info = 'Appel depuis le téléphone désactivé pour cet établissement.';
    else if (!Core.isFullNumber(n.n)) info = 'Numéro court : à composer depuis un poste de l\'établissement. Pour l\'appeler depuis votre téléphone, renseignez la règle d\'appel de l\'établissement (Réglages > Établissements).';
 const std = e && e.standard && !plan && !c.interneSeul ? Core.parseNumbers(e.standard)[0] : null;
    const stdPlan = std ? Core.dialPlan(std.n, Object.assign({}, e, { appelMobile: true })) : null;
    sheet(c.service + (c.role ? ' — ' + (Core.ROLES[c.role] || c.role) : ''),
      h('div', { class: 'big-num' }, Core.formatNumber(n.n)),
      h('p', { class: 'cat-line' }, h('span', { class: 'lg cat-' + Core.catOf(c) }, Core.CATS[Core.catOf(c)])),
      n.note ? h('p', { class: 'note' }, n.note) : null,
      plan ? h('a', { class: 'btn call block', href: 'tel:' + plan.tel }, icon('phone'), 'Appeler') : null,
      info ? h('p', { class: 'hint' }, info) : null,
      stdPlan ? h('a', { class: 'btn block', href: 'tel:' + stdPlan.tel }, icon('phone'), 'Appeler le standard (' + Core.formatNumber(std.n) + ') et demander le ' + Core.formatNumber(n.n)) : null,
      deskPrefix && Core.isFullNumber(n.n) ? h('p', { class: 'hint' }, 'Depuis un poste fixe de l\'hôpital : composer ' + deskPrefix + ' puis ' + Core.formatNumber(n.n) + '.') : null,
      h('button', { class: 'btn block', type: 'button', onclick: () => copy(Core.digits(n.n)) }, icon('copy'), 'Copier le numéro'),
      S.contacts[c.id] ? h('button', { class: 'btn ghost block', type: 'button', onclick: () => detailSheet(c) }, 'Détails de la fiche') : null);
  }

  function detailSheet(c) {
    const e = etabOf(c);
    sheet(c.service,
      h('dl', { class: 'detail' },
        h('dt', {}, 'Établissement'), h('dd', {}, e ? e.nom : '—'),
        c.specialite ? [h('dt', {}, 'Spécialité'), h('dd', {}, Core.splitSpecs(c.specialite).join(' · '))] : null,
        c.section ? [h('dt', {}, 'Section'), h('dd', {}, c.section)] : null,
        h('dt', {}, 'Catégorie'), h('dd', {}, Core.CATS[Core.catOf(c)] + (c.categorie ? '' : ' (déduite de la fonction)')),
        c.interneSeul ? [h('dt', {}, 'Appel'), h('dd', {}, 'Non joignable depuis l\'extérieur')] : null,
        c.role ? [h('dt', {}, 'Fonction'), h('dd', {}, Core.ROLES[c.role] ? Core.ROLES[c.role] + ' (' + c.role + ')' : c.role)] : null,
        h('dt', {}, 'Numéros'), h('dd', { class: 'nums' }, (c.numeros || []).map(n => numBtn(c, n))),
        c.index ? [h('dt', {}, 'Mots-clés (indexés)'), h('dd', {}, Core.splitKeywords(c.index).join(' · '))] : null,
        c.commentaire ? [h('dt', {}, 'Commentaire (non indexé)'), h('dd', {}, c.commentaire)] : null,
        c.aVerifier ? [h('dt', {}, 'Statut'), h('dd', {}, h('span', { class: 'badge warn' }, 'à vérifier'))] : null,
        h('dt', {}, 'Mise à jour'), h('dd', {}, fmtDate(c.t) + (c.auteur ? ' · ' + c.auteur : ''))),
      canEdit()
        ? h('button', { class: 'btn primary block', type: 'button', onclick: () => contactForm(c) }, icon('edit'), 'Modifier')
        : null,
      h('button', { class: 'btn block', type: 'button', onclick: () => requestForm(c) }, icon('msg'), canEdit() ? 'Ajouter une remarque / demande' : 'Demander une mise à jour'));
  }

  /* ---------- Formulaires ---------- */
  function field(label, input, help) {
    return h('label', { class: 'field' }, h('span', {}, label), input, help ? h('small', {}, help) : null);
  }
  function datalist(id, values) { return h('datalist', { id }, [...new Set(values.filter(Boolean))].sort().map(v => h('option', { value: v }))); }

  function contactForm(c, etabId, spec) {
    if (!canEdit()) return;
    const isNew = !c;
    c = c ? JSON.parse(JSON.stringify(c)) : { id: Core.uid('c_'), etab: etabId || internalIds()[0] || '', section: '', specialite: spec || '', categorie: '', service: spec || '', role: '', numeros: [], index: '', commentaire: '', aVerifier: false, interneSeul: false, accueil: false, ordre: Date.now() };
    const etabs = Object.values(S.etabs).sort((a, b) => (b.interne - a.interne) || a.nom.localeCompare(b.nom));
    if (!etabs.length) { toast('Créez d\'abord un établissement.'); etabForm(null, true); return; }
    const f = {
      etab: h('select', {}, etabs.map(e => h('option', { value: e.id, selected: e.id === c.etab }, e.nom + (e.interne ? ' (mon hôpital)' : '')))),
      section: h('input', { value: c.section, list: 'dl-sec', placeholder: 'ex. Chirurgie (+2)' }),
      spec: h('input', { value: c.specialite || '', list: 'dl-spec', placeholder: 'ex. Cardiologie (plusieurs : séparer par des virgules)' }),
      cat: h('select', {}, h('option', { value: '' }, 'Automatique (selon la fonction)'),
        Core.CAT_ORDER.map(k => h('option', { value: k, selected: c.categorie === k }, Core.CATS[k]))),
      service: h('input', { value: c.service, required: true, placeholder: 'ex. Orthopédie, Gériatrie…' }),
      role: h('input', { value: c.role, list: 'dl-role', placeholder: 'MED, INT, SDS, AST, SEC…' }),
      nums: h('textarea', { rows: 3, placeholder: '2086\n04 94 14 56 00 — astreinte nuit' }, Core.numbersToText(c.numeros)),
      index: h('input', { value: c.index, placeholder: 'gériatrie, EHPAD, court séjour' }),
      com: h('textarea', { rows: 2 }, c.commentaire),
      verif: h('input', { type: 'checkbox', checked: c.aVerifier }),
      interne: h('input', { type: 'checkbox', checked: c.interneSeul }),
      accueil: h('input', { type: 'checkbox', checked: !!c.accueil })
    };
    const err = h('p', { class: 'err' });
    sheet(isNew ? 'Nouveau contact' : 'Modifier le contact',
      datalist('dl-sec', contactsList().map(x => x.section)), datalist('dl-role', Object.keys(Core.ROLES)),
      datalist('dl-spec', contactsList().flatMap(x => Core.splitSpecs(x.specialite))),
      field('Établissement', f.etab), field('Spécialité', f.spec, 'Regroupe les numéros sur l\'accueil et dans l\'onglet Hôpital.'),
      field('Service *', f.service), field('Fonction', f.role),
      field('Catégorie (couleur)', f.cat, 'Bordeaux : médecin (dont interne, astreinte) · bleu : infirmier / salle de soins · vert : aide-soignant / secrétariat.'),
      field('Section / pôle', f.section),
      field('Numéros *', f.nums, 'Un numéro par ligne, suivi éventuellement d\'une note (« 2086 — nuit »).'),
      field('Mots-clés indexés', f.index, 'Séparés par des virgules. Servent à la recherche et aux filtres, même s\'ils ne figurent pas dans le nom du service.'),
      field('Commentaire non indexé', f.com, 'Affiché sur la fiche, ignoré par la recherche.'),
      h('label', { class: 'check' }, f.verif, ' Numéro à vérifier'),
      h('label', { class: 'check' }, f.interne, ' Non joignable depuis un téléphone extérieur'),
      h('label', { class: 'check' }, f.accueil, ' Épingler sur l\'accueil (numéro de garde / accès rapide)'),
      err,
      h('div', { class: 'row-actions' },
        !isNew ? h('button', { class: 'btn danger', type: 'button', onclick: () => {
          if (confirm('Supprimer « ' + c.service + ' » pour tous les utilisateurs ?')) { closeSheet(); deleteRecord(c.id); toast('Supprimé'); }
        } }, 'Supprimer') : null,
        h('button', { class: 'btn primary', type: 'button', onclick: () => {
          const numeros = Core.parseNumbers(f.nums.value);
          if (!f.service.value.trim()) { err.textContent = 'Le service est obligatoire.'; return; }
          if (!numeros.length || numeros.some(n => !Core.digits(n.n))) { err.textContent = 'Saisissez au moins un numéro valide (un par ligne).'; return; }
          Object.assign(c, { etab: f.etab.value, section: f.section.value.trim(), specialite: Core.splitSpecs(f.spec.value).join(', '), categorie: f.cat.value, service: f.service.value.trim(), role: f.role.value.trim().toUpperCase(),
            numeros, index: f.index.value.trim(), commentaire: f.com.value.trim(), aVerifier: f.verif.checked, interneSeul: f.interne.checked, accueil: f.accueil.checked });
          delete c.alerte;
          closeSheet(); saveRecord(c); toast('Enregistré' + (S.dbUrl ? ' et partagé' : ''));
        } }, 'Enregistrer')));
  }

  function etabForm(e, interne) {
    if (!canEdit()) return;
    const isNew = !e;
    e = e ? JSON.parse(JSON.stringify(e)) : { id: Core.uid('e_'), nom: '', interne: !!interne, appelMobile: true, prefixeSDA: '', standard: '', prefixeExterieur: '', index: '', commentaire: '', ordre: Date.now() };
    const f = {
      nom: h('input', { value: e.nom, required: true }),
      interne: h('input', { type: 'checkbox', checked: e.interne }),
      standard: h('input', { value: e.standard, inputmode: 'tel', placeholder: '04 xx xx xx xx' }),
      mobile: h('input', { type: 'checkbox', checked: e.appelMobile !== false }),
      sda: h('input', { value: e.prefixeSDA, inputmode: 'numeric', placeholder: 'ex. 048316' }),
      excl: h('input', { value: e.sdaExclus || '', inputmode: 'numeric', placeholder: 'ex. 3, 6' }),
      ext: h('input', { value: e.prefixeExterieur, inputmode: 'numeric', placeholder: 'ex. 0' }),
      index: h('input', { value: e.index, placeholder: 'gériatrie, SSR, Toulon…' }),
      com: h('textarea', { rows: 2 }, e.commentaire)
    };
    const err = h('p', { class: 'err' });
    const n = contactsList().filter(c => c.etab === e.id).length;
    sheet(isNew ? 'Nouvel établissement' : 'Établissement',
      field('Nom *', f.nom),
      h('label', { class: 'check' }, f.interne, ' Mon hôpital (numéros affichés dans l\'onglet Hôpital)'),
      field('Standard', f.standard),
      h('label', { class: 'check' }, f.mobile, ' Autoriser l\'appel depuis le téléphone'),
      field('Préfixe d\'appel direct (SDA)', f.sda, 'Chiffres ajoutés devant un numéro court pour obtenir le numéro complet (10 chiffres) composé depuis un portable. À confirmer auprès du standard : tous les postes ne sont pas forcément joignables en direct.'),
      field('Postes non joignables de l\'extérieur (commençant par)', f.excl, 'Premiers chiffres des numéros courts exclus de l\'appel direct, séparés par des virgules (ex. 3, 6).'),
      f.interne.checked || e.interne ? field('Préfixe de ligne extérieure (postes fixes)', f.ext, 'Affiché comme rappel pour appeler un numéro extérieur depuis un poste de l\'hôpital.') : null,
      field('Mots-clés indexés', f.index, 'Appliqués à tous les services de l\'établissement pour la recherche et les filtres.'),
      field('Commentaire non indexé', f.com),
      err,
      h('div', { class: 'row-actions' },
        !isNew ? h('button', { class: 'btn danger', type: 'button', onclick: () => {
          if (!confirm('Supprimer « ' + e.nom + ' »' + (n ? ' et ses ' + n + ' contact(s)' : '') + ' pour tous les utilisateurs ?')) return;
          closeSheet(); contactsList().filter(c => c.etab === e.id).forEach(c => deleteRecord(c.id)); deleteRecord(e.id); toast('Supprimé');
        } }, 'Supprimer') : null,
        h('button', { class: 'btn primary', type: 'button', onclick: () => {
          if (!f.nom.value.trim()) { err.textContent = 'Le nom est obligatoire.'; return; }
          const sda = Core.digits(f.sda.value);
          if (sda && (sda.length < 4 || sda.length > 8)) { err.textContent = 'Préfixe SDA : 4 à 8 chiffres.'; return; }
          Object.assign(e, { nom: f.nom.value.trim(), interne: f.interne.checked, standard: f.standard.value.trim(), appelMobile: f.mobile.checked,
            prefixeSDA: sda, sdaExclus: (f.excl.value.match(/\d+/g) || []).join(', '), prefixeExterieur: Core.digits(f.ext.value), index: f.index.value.trim(), commentaire: f.com.value.trim() });
          closeSheet(); saveRecord(e); toast('Établissement enregistré');
        } }, 'Enregistrer')));
  }

  function requestForm(c) {
    const ta = h('textarea', { rows: 4, placeholder: 'ex. Le numéro de l\'interne d\'ortho a changé : 2456' });
    sheet('Demande de mise à jour',
      h('p', { class: 'hint' }, 'Concerne : ' + (c ? c.service + (c.role ? ' — ' + c.role : '') : 'annuaire')),
      field('Votre message', ta),
      h('button', { class: 'btn primary block', type: 'button', onclick: () => {
        if (!ta.value.trim()) return;
        closeSheet();
        saveRecord({ id: Core.uid('r_'), contactId: c ? c.id : '', resume: c ? c.service + (c.role ? ' — ' + c.role : '') : '', texte: ta.value.trim(), statut: 'ouverte' });
        toast(S.dbUrl ? 'Demande envoyée aux éditeurs' : 'Demande enregistrée (synchronisation non configurée)');
      } }, 'Envoyer'));
  }

  /* ---------- Reglages ---------- */
  function viewSettings() {
    const reqs = Object.values(S.requests).sort((a, b) => b.t - a.t);
    const etabs = Object.values(S.etabs).sort((a, b) => (b.interne - a.interne) || a.nom.localeCompare(b.nom));
    const dbIn = h('input', { value: S.dbUrl, placeholder: 'https://xxxx-default-rtdb.europe-west1.firebasedatabase.app', inputmode: 'url', autocomplete: 'off', spellcheck: 'false' });
    const codeOut = h('code', { class: 'code' }, '••••-••••-••••-••••-••••');
    return [
      section('Mon profil',
        field('Nom affiché', h('input', { value: S.prefs.nom, placeholder: 'ex. Dr Dupont', onchange: (e) => { S.prefs.nom = e.target.value.trim(); persist(); toast('Enregistré'); } }),
          'Associé aux modifications et aux demandes que vous envoyez.'),
        h('p', { class: 'hint' }, 'Droits : ' + (CFG.profilsActifs ? (S.role === 'editeur' ? 'éditeur' : 'lecture seule') : 'tous les droits (profils non activés)'))),

      section('Spécialités de l\'accueil',
        h('p', { class: 'hint' }, 'Cochées : affichées sur l\'accueil avec les numéros des médecins, dans l\'ordre de sélection.'),
        h('div', { class: 'spec-pick' }, allSpecialties().filter(sp => sp.name !== 'Autres').map(sp => {
          const sel = (S.prefs.specialites || []).map(Core.norm);
          return h('label', { class: 'check' }, h('input', { type: 'checkbox', checked: sel.includes(Core.norm(sp.name)), onchange: (ev) => {
            const cur = (S.prefs.specialites || []).filter(x => Core.norm(x) !== Core.norm(sp.name));
            S.prefs.specialites = ev.target.checked ? cur.concat(sp.name) : cur; persist();
          } }), ' ' + sp.name);
        }))),

      section('Sécurité',
        field('Verrouillage automatique', h('select', { onchange: (e) => { S.prefs.autoLock = +e.target.value; persist(); } },
          [1, 2, 5, 15, 30, 60, 240].map(m => h('option', { value: m, selected: S.prefs.autoLock === m }, m < 60 ? m + ' min' : (m / 60) + ' h')))),
        bioSettings(),
        h('div', { class: 'row-actions' },
          h('button', { class: 'btn', type: 'button', onclick: changePin }, 'Changer le code'),
          h('button', { class: 'btn', type: 'button', onclick: () => lock() }, icon('lock'), 'Verrouiller'))),

      section('Synchronisation',
        h('p', {}, 'État : ', h('b', { id: 'syncState' }, '')),
        h('button', { class: 'btn primary block', type: 'button', onclick: updateNow }, icon('refresh'), 'Mettre à jour maintenant'),
        canEdit() ? [
          field('Base Firebase (Realtime Database)', dbIn, 'Les fiches y sont stockées chiffrées (AES-256) : le serveur ne peut pas les lire.'),
          h('button', { class: 'btn block', type: 'button', onclick: () => {
            const v = dbIn.value.trim().replace(/\/+$/, '');
            if (v && !/^https:\/\/[a-z0-9.-]+\.(firebasedatabase\.app|firebaseio\.com)$/i.test(v)) { toast('Adresse Firebase invalide'); return; }
            S.dbUrl = v; persist(); startSync(); toast(v ? 'Synchronisation activée' : 'Synchronisation désactivée');
          } }, 'Enregistrer l\'adresse'),
          h('div', { class: 'code-row' }, h('span', {}, 'Code d\'équipe : '), codeOut,
            h('button', { class: 'link', type: 'button', onclick: (e) => { const shown = codeOut.textContent.includes('•'); codeOut.textContent = shown ? S.teamCode : '••••-••••-••••-••••-••••'; e.target.textContent = shown ? 'Masquer' : 'Afficher'; } }, 'Afficher'),
            h('button', { class: 'link', type: 'button', onclick: () => copy(S.teamCode) }, 'Copier')),
          h('p', { class: 'hint' }, 'Ce code donne accès à l\'annuaire : ne le transmettez qu\'aux personnes autorisées, de vive voix ou par messagerie sécurisée.')
        ] : null),

      canEdit() ? section('Établissements',
        etabs.map(e => h('button', { class: 'list-btn', type: 'button', onclick: () => etabForm(e) },
          h('span', {}, e.nom), h('small', {}, (e.interne ? 'Mon hôpital · ' : '') + (e.appelMobile === false ? 'appel téléphone désactivé' : e.prefixeSDA ? 'SDA ' + e.prefixeSDA + (e.sdaExclus ? ' (sauf ' + e.sdaExclus + ')' : '') : 'pas de règle SDA')))),
        h('button', { class: 'btn', type: 'button', onclick: () => etabForm(null, false) }, icon('plus'), 'Ajouter un établissement')) : null,

      section('Demandes de mise à jour' + (reqs.length ? ' (' + reqs.length + ')' : ''),
        reqs.length ? reqs.map(r => h('div', { class: 'req' },
          h('div', { class: 'req-head' }, h('b', {}, r.resume || 'Général'), h('small', {}, fmtDate(r.t) + (r.auteur ? ' · ' + r.auteur : ''))),
          h('p', {}, r.texte),
          h('div', { class: 'row-actions' },
            canEdit() && r.contactId && S.contacts[r.contactId] ? h('button', { class: 'btn sm', type: 'button', onclick: () => contactForm(S.contacts[r.contactId]) }, 'Ouvrir la fiche') : null,
            canEdit() ? h('button', { class: 'btn sm', type: 'button', onclick: () => { deleteRecord(r.id); toast('Demande clôturée'); } }, 'Traitée') : null)))
          : h('p', { class: 'hint' }, 'Aucune demande.'),
        h('button', { class: 'btn', type: 'button', onclick: () => requestForm(null) }, icon('msg'), 'Nouvelle demande')),

      canEdit() ? section('Import / export',
        h('p', { class: 'hint' }, 'CSV (séparateur ; ou ,) avec les colonnes : ' + Core.CSV_COLS.join(' ; ') + '. « type » = interne ou externe ; plusieurs numéros séparés par « / ».'),
        h('div', { class: 'row-actions' },
          h('label', { class: 'btn' }, 'Importer CSV', h('input', { type: 'file', accept: '.csv,text/csv', class: 'sr-only', onchange: (e) => importCSV(e.target) })),
          h('button', { class: 'btn', type: 'button', onclick: exportCSV }, 'Exporter CSV'),
          h('button', { class: 'btn', type: 'button', onclick: exportModel }, 'Modèle CSV')),
        h('p', { class: 'hint warn-text' }, 'Les fichiers exportés ne sont pas chiffrés : supprimez-les après usage.')) : null,

      section('Profils utilisateurs',
        h('p', {}, 'Deux profils sont prévus : ', h('b', {}, 'éditeur'), ' (modifie l\'annuaire) et ', h('b', {}, 'lecture seule'),
          ' (consulte, met à jour sa copie locale et envoie des demandes de mise à jour).'),
        h('p', { class: 'hint' }, CFG.profilsActifs ? 'Profils activés.' : 'Non activés pour le moment : vous disposez de tous les droits.')),

      section('À propos',
        h('p', {}, 'LeSacA_Urge v' + (CFG.version || '') + ' · ' + contactsList().length + ' contacts · ' + etabs.length + ' établissement(s)'),
        h('p', { class: 'hint' }, 'Données chiffrées sur l\'appareil (AES-256, code de déverrouillage) et pendant la synchronisation (code d\'équipe). Fonctionne hors ligne.'),
        h('p', { class: 'copyright' }, '©2026 LESACA Julien · Tous droits réservés'),
        h('button', { class: 'btn danger', type: 'button', onclick: () => {
          if (confirm('Effacer toutes les données de LeSacA_Urge sur cet appareil ?')) {
            if (sync) sync.stop(); localStorage.removeItem(VAULT); S = null; vault = null; team = null; $('#app').replaceChildren(); showSetup();
          }
        } }, 'Effacer cet appareil'))
    ];
  }

  function bioSettings() {
    const box = h('div', { class: 'bio-box' }, h('b', {}, 'Déverrouillage biométrique'), h('p', { class: 'hint' }, 'Vérification…'));
    bioAvailable().then(ok => {
      const on = !!(vault && vault.bio);
      box.replaceChildren(
        h('b', {}, 'Déverrouillage biométrique (visage / empreinte)'),
        h('p', { class: 'hint' }, on ? 'Activé sur ce téléphone.' : ok ? 'Désactivé. Le code reste toujours utilisable.' : 'Non disponible sur ce téléphone ou ce navigateur.'),
        on ? h('button', { class: 'btn', type: 'button', onclick: async () => {
          if (!confirm('Désactiver le déverrouillage biométrique sur ce téléphone ?')) return;
          vault.bio = null; await saveNow(); renderView();
          toast('Désactivé. Vous pouvez supprimer la clé d\'accès « LeSacA_Urge » dans les réglages du téléphone.', 5000);
        } }, 'Désactiver') : ok ? h('button', { class: 'btn primary', type: 'button', onclick: () => bioSheet(false) }, icon('finger'), 'Activer') : null);
    });
    return box;
  }

  function bioSheet(firstRun) {
    const err = h('p', { class: 'err', role: 'alert' });
    sheet('Déverrouillage biométrique',
      h('p', {}, 'Autorisez LeSacA_Urge à utiliser la reconnaissance du visage ou l\'empreinte enregistrée sur ce téléphone pour ouvrir l\'application.'),
      h('ul', { class: 'hint' },
        h('li', {}, 'La vérification est faite par le téléphone : l\'application ne reçoit ni ne stocke aucune donnée biométrique.'),
        h('li', {}, 'Toute personne dont le visage ou l\'empreinte est enregistré sur ce téléphone pourra ouvrir l\'application.'),
        h('li', {}, 'Votre code reste valable, et sera demandé si la biométrie échoue.')),
      secretInput('pinBio', 'Confirmez avec votre code'),
      err,
      h('button', { class: 'btn primary block', type: 'button', onclick: async (ev) => {
        ev.target.disabled = true; err.textContent = 'Suivez les instructions du téléphone…';
        try {
          await enableBio($('#pinBio').value);
          closeSheet(); toast('Déverrouillage biométrique activé'); renderView();
        } catch (e) {
          err.textContent = e && e.name === 'NotAllowedError' ? 'Autorisation refusée ou annulée.' : (e && e.message) || 'Activation impossible.';
          ev.target.disabled = false;
        }
      } }, icon('finger'), 'Autoriser la biométrie'),
      firstRun ? h('button', { class: 'btn ghost block', type: 'button', onclick: closeSheet }, 'Plus tard (Réglages > Sécurité)') : null);
  }

  function changePin() {
    const err = h('p', { class: 'err' });
    sheet('Changer le code de déverrouillage',
      secretInput('pinOld', 'Code actuel'), secretInput('pinNew1', 'Nouveau code', 'new-password'), secretInput('pinNew2', 'Confirmer', 'new-password'), err,
      h('button', { class: 'btn primary block', type: 'button', onclick: async (ev) => {
        const v = readVault();
        let raw;
        try { raw = await K.decryptBytes(await K.vaultKey($('#pinOld').value, v.salt, v.iter), v.wp); }
        catch (e) { err.textContent = 'Code actuel incorrect.'; return; }
        const a = $('#pinNew1').value;
        if (a.length < 6) { err.textContent = '6 caractères minimum.'; return; }
        if (a !== $('#pinNew2').value) { err.textContent = 'Les deux saisies diffèrent.'; return; }
        ev.target.disabled = true;
        const salt = K.newSalt();
        const wp = await K.encryptBytes(await K.vaultKey(a, salt, K.VAULT_ITER), raw); raw.fill(0);
        Object.assign(vault, { salt, iter: K.VAULT_ITER, wp });
        await saveNow(); closeSheet(); toast('Code modifié');
      } }, 'Modifier'));
  }

  function download(name, text, type) {
    const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  function exportCSV() { download('LeSacA_Urge-annuaire.csv', Core.toCSV(sortContacts(contactsList()), S.etabs), 'text/csv;charset=utf-8'); }
  function exportModel() {
    download('LeSacA_Urge-modele.csv', '﻿' + Core.CSV_COLS.join(';') + '\r\nexterne;Centre hospitalier X;;Court séjour gériatrique;MED;04 00 00 00 00 / 04 00 00 00 01 (nuit);gériatrie, personne âgée;Exemple à remplacer\r\n', 'text/csv;charset=utf-8');
  }
  async function importCSV(input) {
    const file = input.files && input.files[0]; input.value = '';
    if (!file) return;
    let rows;
    try { rows = Core.parseCSV(await file.text()); } catch (e) { toast(e.message, 4000); return; }
    if (!rows.length) { toast('Fichier vide.'); return; }
    if (!confirm(rows.length + ' ligne(s) à importer. Les contacts identiques (même établissement, service, fonction) seront mis à jour. Continuer ?')) return;
    let added = 0, updated = 0;
    const byName = new Map(Object.values(S.etabs).map(e => [Core.norm(e.nom), e]));
    for (const r of rows) {
      if (!r.service || !Core.digits(r.numeros)) continue;
      const interne = Core.norm(r.type).startsWith('int');
      let e = r.etablissement ? byName.get(Core.norm(r.etablissement)) : (interne ? Object.values(S.etabs).find(x => x.interne) : null);
      if (!e) {
        e = { id: Core.uid('e_'), nom: r.etablissement || (interne ? 'Mon hôpital' : 'Établissement'), interne, appelMobile: true, prefixeSDA: '', standard: '', prefixeExterieur: '', index: '', commentaire: '', ordre: Date.now() };
        saveRecord(e, true); byName.set(Core.norm(e.nom), e);
      }
      const numeros = Core.parseNumbers(r.numeros);
      const same = contactsList().find(c => c.etab === e.id && Core.norm(c.service) === Core.norm(r.service) && Core.norm(c.role) === Core.norm(r.role));
      const rec = Object.assign(same ? JSON.parse(JSON.stringify(same)) : { id: Core.uid('c_'), ordre: Date.now() + added, aVerifier: false, interneSeul: false },
        { etab: e.id, section: r.section, specialite: Core.splitSpecs(r.specialite).join(', '), categorie: Core.CATS[Core.norm(r.categorie)] ? Core.norm(r.categorie) : '', service: r.service, role: r.role.toUpperCase(), numeros, index: r.index, commentaire: r.commentaire, accueil: /^(oui|o|x|1|true|vrai)$/i.test(r.accueil || '') });
      saveRecord(rec, true); same ? updated++ : added++;
    }
    render(); toast(added + ' ajouté(s), ' + updated + ' mis à jour', 3500);
  }

  /* ---------- Verrouillage automatique ---------- */
  ['pointerdown', 'keydown', 'scroll'].forEach(ev => document.addEventListener(ev, () => { lastActivity = Date.now(); }, { passive: true }));
  setInterval(() => { if (S && Date.now() - lastActivity > S.prefs.autoLock * 60000) lock('Verrouillé après inactivité.'); }, 15000);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); if (S) saveNow(); }
    else if (S && hiddenAt && Date.now() - hiddenAt > S.prefs.autoLock * 60000) lock('Verrouillé.');
    else if (S && sync && S.dbUrl && navigator.onLine && !sync.active) startSync();
  });
  window.addEventListener('online', () => { if (S) startSync(); });
  window.addEventListener('offline', () => updateSyncPill());
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeSheet(); });

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});

  if (readVault()) showUnlock(); else showSetup();
})();
