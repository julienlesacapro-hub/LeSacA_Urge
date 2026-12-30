/* LeSacA_Urge - fonctions pures (recherche, numeros, import/export)
   Utilisable dans le navigateur (window.LSUCore) et sous Node (tests).
   ©2026 LESACA Julien - Tous droits reserves. */
'use strict';
(function (root) {
  const ROLES = {
    MED: 'Médecin', INT: 'Interne', SDS: 'Salle de soins', AST: 'Astreinte', SEC: 'Secrétariat',
    IDE: 'Infirmier', IADE: 'IADE', FAX: 'Fax', 'GARDE WE': 'Garde week-end', AS: 'Aide-soignant',
    IPA: 'IPA', IAO: 'IAO', IBODE: 'IBODE', 'MED AST': 'Médecin d\'astreinte'
  };

  /* Categories de numeros (couleur des pastilles) */
  const CATS = {
    medecin: 'Médecin', infirmier: 'Infirmier / salle de soins', assec: 'Aide-soignant / secrétariat', autre: 'Autre'
  };
  const CAT_ORDER = ['medecin', 'infirmier', 'assec', 'autre'];
  const ROLE_CAT = {
    MED: 'medecin', INT: 'medecin', AST: 'medecin', 'MED AST': 'medecin', 'GARDE WE': 'medecin',
    IDE: 'infirmier', IADE: 'infirmier', IBODE: 'infirmier', SDS: 'infirmier', IAO: 'infirmier', IPA: 'infirmier',
    AS: 'assec', SEC: 'assec'
  };
  // Categorie explicite de la fiche, sinon deduite de la fonction
  function catOf(c) {
    if (c && CATS[c.categorie]) return c.categorie;
    return ROLE_CAT[String((c && c.role) || '').trim().toUpperCase()] || 'autre';
  }
  function splitSpecs(spec) {
    return String(spec || '').split(/[,;]+/).map(s => s.trim()).filter(Boolean);
  }

  function norm(s) {
    return String(s == null ? '' : s).toLowerCase()
      .replace(/œ/g, 'oe').replace(/æ/g, 'ae')
      .normalize('NFD').replace(/[̀-ͯ]/g, '')
      .replace(/[^a-z0-9]+/g, ' ').trim();
  }
  function digits(s) { return String(s == null ? '' : s).replace(/[^\d]/g, ''); }

  function splitKeywords(index) {
    return String(index || '').split(/[,;\n]+/).map(s => s.trim()).filter(Boolean);
  }

  // Texte indexe : tout sauf le commentaire libre (non indexe)
  function haystack(c, etab) {
    const nums = (c.numeros || []).map(x => digits(x.n) + ' ' + (x.note || '')).join(' ');
    return norm([c.section, c.specialite, c.service, c.role, ROLES[c.role] || '', c.index, nums,
      etab ? etab.nom : '', etab ? etab.index : ''].join(' '));
  }

  // Tous les mots de la requete doivent etre trouves (ET logique)
  function matches(c, etab, query) {
    const q = norm(query);
    if (!q) return true;
    const h = haystack(c, etab);
    const compact = h.replace(/ /g, '');
    return q.split(' ').every(tok => h.includes(tok) || (/^\d+$/.test(tok) && compact.includes(tok)));
  }

  function hasKeyword(c, etab, kw) {
    const k = norm(kw);
    const all = splitKeywords(c.index).concat(etab ? splitKeywords(etab.index) : []).map(norm);
    return all.includes(k);
  }

  function isFullNumber(n) {
    const d = digits(n);
    return /^\+/.test(String(n).trim()) || d.length >= 10;
  }

  function formatNumber(n) {
    const s = String(n || '').trim();
    const d = digits(s);
    if (/^\+/.test(s)) return s;
    if (d.length === 10) return d.replace(/(\d{2})(?=\d)/g, '$1 ');
    return d || s;
  }

  /* Numero a composer depuis le telephone personnel.
     - numero complet (10 chiffres ou +...) : compose tel quel ;
     - numero court : prefixe SDA de l'etablissement + numero court, seulement si
       le resultat fait 10 chiffres ;
     - appel interdit si l'etablissement l'a desactive, si la fiche est marquee
       « non joignable depuis l'exterieur », ou si le numero court commence par un
       chiffre exclu de la SDA (etab.sdaExclus, ex. « 3, 6 »).
     Retourne { tel, via } ou null. */
  function dialPlan(n, etab, contact) {
    const raw = String(n || '').trim();
    const d = digits(raw);
    if (!d) return null;
    if (etab && etab.appelMobile === false) return null;
    if (contact && contact.interneSeul) return null;
    if (isFullNumber(raw)) return { tel: /^\+/.test(raw) ? '+' + d : d, via: 'direct' };
    if (sdaExcluded(d, etab)) return null;
    const p = etab ? digits(etab.prefixeSDA) : '';
    if (p && (p + d).length === 10) return { tel: p + d, via: 'sda' };
    return null;
  }
  function sdaExcluded(n, etab) {
    const d = digits(n);
    if (!d || isFullNumber(n)) return false;
    return String((etab && etab.sdaExclus) || '').split(/[^\d]+/).filter(Boolean).some(x => d.startsWith(x));
  }

  // Lignes "numero note" -> [{n, note}]
  function parseNumbers(text) {
    return String(text || '').split(/\n|\s\/\s|;/).map(l => l.trim()).filter(Boolean).map(l => {
      const m = l.match(/^(\+?[\d][\d .]*\d|\d)\s*[-–—:]?\s*(.*)$/);
      if (!m) return { n: l, note: '' };
      return { n: m[1].trim(), note: m[2].replace(/^\((.*)\)$/, '$1').trim() };
    });
  }
  function numbersToText(list) {
    return (list || []).map(x => x.n + (x.note ? ' — ' + x.note : '')).join('\n');
  }

  // ---------- CSV ----------
  const CSV_COLS = ['type', 'etablissement', 'section', 'specialite', 'service', 'role', 'categorie', 'numeros', 'index', 'commentaire', 'accueil'];

  function parseCSV(text) {
    text = String(text || '').replace(/^﻿/, '');
    const first = text.split(/\r?\n/)[0] || '';
    const sep = (first.match(/;/g) || []).length >= (first.match(/,/g) || []).length ? ';' : ',';
    const rows = []; let row = []; let cur = ''; let q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) {
        if (ch === '"' && text[i + 1] === '"') { cur += '"'; i++; }
        else if (ch === '"') q = false;
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === sep) { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cur); rows.push(row); row = []; cur = '';
      } else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    const clean = rows.filter(r => r.some(c => c.trim() !== ''));
    if (!clean.length) return [];
    const head = clean[0].map(h => norm(h).replace(/ /g, ''));
    const idx = {};
    CSV_COLS.forEach(c => { idx[c] = head.indexOf(c); });
    if (idx.service < 0 || idx.numeros < 0) throw new Error('Colonnes « service » et « numeros » obligatoires.');
    return clean.slice(1).map(r => {
      const o = {};
      CSV_COLS.forEach(c => { o[c] = idx[c] >= 0 ? (r[idx[c]] || '').trim() : ''; });
      return o;
    });
  }

  function csvCell(v) {
    const s = String(v == null ? '' : v);
    return /[;"\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function toCSV(contacts, etabs) {
    const lines = [CSV_COLS.join(';')];
    contacts.forEach(c => {
      const e = etabs[c.etab] || {};
      lines.push([e.interne ? 'interne' : 'externe', e.nom || '', c.section, c.specialite || '', c.service, c.role, c.categorie || '',
        (c.numeros || []).map(x => x.n + (x.note ? ' (' + x.note + ')' : '')).join(' / '),
        c.index, c.commentaire, c.accueil ? 'oui' : ''].map(csvCell).join(';'));
    });
    return '﻿' + lines.join('\r\n');
  }

  function uid(prefix) {
    const b = new Uint8Array(8);
    (root.crypto || globalThis.crypto).getRandomValues(b);
    return prefix + Array.from(b, x => x.toString(16).padStart(2, '0')).join('');
  }

  const api = { ROLES, CATS, CAT_ORDER, catOf, splitSpecs, sdaExcluded, norm, digits, splitKeywords, haystack, matches, hasKeyword, isFullNumber,
    formatNumber, dialPlan, parseNumbers, numbersToText, parseCSV, toCSV, CSV_COLS, uid };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.LSUCore = api;
})(typeof window !== 'undefined' ? window : globalThis);
