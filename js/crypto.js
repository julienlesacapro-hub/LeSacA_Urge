/* LeSacA_Urge - chiffrement (WebCrypto, aucune dependance)
   - Coffre local : AES-GCM 256, cle derivee du code de deverrouillage (PBKDF2-SHA256).
   - Code d'equipe : derive la cle de chiffrement de bout en bout de l'annuaire partage
     et l'identifiant de la salle distante. Le serveur ne voit que du chiffre.
   ©2026 LESACA Julien - Tous droits reserves. */
'use strict';
(function (root) {
  const C = (root.crypto || globalThis.crypto);
  const enc = new TextEncoder();
  const dec = new TextDecoder();
  const TEAM_SALT = enc.encode('LeSacA_Urge|annuaire|v1');
  const TEAM_ITER = 150000;
  const VAULT_ITER = 600000; // recommandation OWASP 2023 pour PBKDF2-HMAC-SHA256
  const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // sans I, O, 0, 1

  function b64(buf) {
    const bytes = new Uint8Array(buf); let s = '';
    for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return btoa(s);
  }
  function unb64(str) {
    const s = atob(str); const out = new Uint8Array(s.length);
    for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
    return out;
  }

  // ---- Code d'equipe : 20 caracteres sur 32 symboles = 100 bits ----
  function normalizeCode(code) { return String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function formatCode(code) { return normalizeCode(code).replace(/(.{4})(?=.)/g, '$1-'); }
  function isValidCode(code) {
    const n = normalizeCode(code);
    return n.length === 20 && [...n].every(ch => ALPHABET.includes(ch));
  }
  function generateCode() {
    const rnd = C.getRandomValues(new Uint8Array(20)); let c = '';
    for (let i = 0; i < 20; i++) c += ALPHABET[rnd[i] % 32];
    return formatCode(c);
  }

  async function pbkdf2(secret, salt, iterations) {
    const base = await C.subtle.importKey('raw', enc.encode(secret), 'PBKDF2', false, ['deriveKey']);
    return C.subtle.deriveKey({ name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  async function teamKeys(code) {
    const n = normalizeCode(code);
    const hash = await C.subtle.digest('SHA-256', enc.encode('lsu-room|' + n));
    const room = Array.from(new Uint8Array(hash)).slice(0, 16).map(b => b.toString(16).padStart(2, '0')).join('');
    const key = await pbkdf2(n, TEAM_SALT, TEAM_ITER);
    return { room, key };
  }

  async function encryptJSON(key, value) {
    const iv = C.getRandomValues(new Uint8Array(12));
    const ct = await C.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(JSON.stringify(value)));
    return { iv: b64(iv), ct: b64(ct) };
  }
  async function decryptJSON(key, node) {
    const pt = await C.subtle.decrypt({ name: 'AES-GCM', iv: unb64(node.iv) }, key, unb64(node.ct));
    return JSON.parse(dec.decode(pt));
  }

  // ---- Coffre local ----
  async function vaultKey(secret, saltB64, iter) {
    return pbkdf2(String(secret).normalize('NFC'), unb64(saltB64), iter || VAULT_ITER);
  }
  function newSalt() { return b64(C.getRandomValues(new Uint8Array(16))); }

  /* ---- Cle de donnees (DEK) du coffre, enveloppee par le code et/ou la biometrie ---- */
  function randomBytes(n) { return C.getRandomValues(new Uint8Array(n)); }
  function importRaw(bytes) { return C.subtle.importKey('raw', bytes, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']); }
  async function encryptBytes(key, bytes) {
    const iv = randomBytes(12);
    const ct = await C.subtle.encrypt({ name: 'AES-GCM', iv }, key, bytes);
    return { iv: b64(iv), ct: b64(ct) };
  }
  async function decryptBytes(key, node) {
    return new Uint8Array(await C.subtle.decrypt({ name: 'AES-GCM', iv: unb64(node.iv) }, key, unb64(node.ct)));
  }
  // Cle d'enveloppe derivee du secret PRF de la cle d'acces (WebAuthn), via HKDF-SHA256
  async function prfWrapKey(prfOutput) {
    const base = await C.subtle.importKey('raw', prfOutput, 'HKDF', false, ['deriveKey']);
    return C.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: enc.encode('LeSacA_Urge|biometrie|v1') },
      base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  }

  const api = { randomBytes, importRaw, encryptBytes, decryptBytes, prfWrapKey, b64, unb64, normalizeCode, formatCode, isValidCode, generateCode, teamKeys,
    encryptJSON, decryptJSON, vaultKey, newSalt, VAULT_ITER };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LSUCrypto = api;
})(typeof window !== 'undefined' ? window : globalThis);
