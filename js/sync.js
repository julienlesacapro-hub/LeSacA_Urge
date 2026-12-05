/* LeSacA_Urge - synchronisation chiffree de bout en bout
   Backend : Firebase Realtime Database via son API REST + flux SSE (aucun SDK).
   Arborescence : rooms/<salle>/d/<id>/v = { t, iv, ct }   (fiche chiffree)
                  rooms/<salle>/x/<id>   = horodatage de suppression
   Strategie : la version la plus recente (t) gagne, fiche par fiche.
   ©2026 LESACA Julien - Tous droits reserves. */
'use strict';
(function () {
  const K = window.LSUCrypto;
  const ID_RE = /^[a-z]_[a-z0-9-]{1,120}$/;

  class SyncEngine {
    /* hooks : getDocs() -> {id: record avec .t}, getTombs() -> {id: t},
               apply(id, record), applyDelete(id, t), onStatus(status, detail), onChange() */
    constructor(hooks) {
      this.hooks = hooks; this.es = null; this.mirror = {}; this.key = null; this.base = null;
      this.status = 'off'; this.busy = Promise.resolve(); this.lastSync = 0;
    }
    setStatus(s, detail) { this.status = s; this.hooks.onStatus && this.hooks.onStatus(s, detail || ''); }
    get active() { return !!this.es; }

    async start(dbUrl, key, room) {
      this.stop();
      if (!dbUrl || !key || !room) { this.setStatus('off'); return; }
      let url;
      try { url = new URL(dbUrl); } catch (e) { this.setStatus('error', 'Adresse de base invalide.'); return; }
      if (url.protocol !== 'https:') { this.setStatus('error', 'La base doit être en HTTPS.'); return; }
      this.key = key;
      this.base = url.origin + '/lsu/' + room;
      this.mirror = {};
      this.setStatus('connecting');
      const es = new EventSource(this.base + '.json');
      this.es = es;
      const onData = (ev) => {
        let msg; try { msg = JSON.parse(ev.data); } catch (e) { return; }
        if (!msg || typeof msg.path !== 'string') return;
        this.applyEvent(ev.type, msg.path, msg.data);
      };
      es.addEventListener('put', onData);
      es.addEventListener('patch', onData);
      es.addEventListener('cancel', () => { this.setStatus('error', 'Accès refusé par la base (vérifier les règles).'); this.stop(true); });
      es.onerror = () => { if (this.es === es) this.setStatus(navigator.onLine ? 'connecting' : 'offline'); };
    }

    stop(keepStatus) {
      if (this.es) { this.es.close(); this.es = null; }
      if (!keepStatus) this.setStatus('off');
    }

    applyEvent(type, path, data) {
      const parts = path.split('/').filter(Boolean);
      if (type === 'put') {
        if (!parts.length) this.mirror = data || {};
        else setPath(this.mirror, parts, data);
      } else if (type === 'patch') {
        for (const k of Object.keys(data || {})) setPath(this.mirror, parts.concat(k.split('/').filter(Boolean)), data[k]);
      }
      const initial = type === 'put' && !parts.length;
      this.busy = this.busy.then(() => this.reconcile(initial)).then(() => {
        this.lastSync = Date.now();
        if (initial) this.setStatus('online');
      }).catch(() => {});
    }

    async reconcile(pushLocal) {
      if (!this.key) return;
      const rD = this.mirror.d || {};
      const rX = this.mirror.x || {};
      let changed = false;
      const docs = this.hooks.getDocs();
      // Suppressions distantes
      for (const id of Object.keys(rX)) {
        if (!ID_RE.test(id) || typeof rX[id] !== 'number') continue;
        const loc = docs[id];
        if (loc && (loc.t || 0) > rX[id]) { this.push(id); continue; } // modifiee apres suppression
        if (this.hooks.applyDelete(id, rX[id])) changed = true;
      }
      const tombs = this.hooks.getTombs();
      // Distant plus recent -> local
      for (const id of Object.keys(rD)) {
        if (!ID_RE.test(id) || rX[id]) continue;
        const node = rD[id] && rD[id].v;
        if (!node || typeof node.t !== 'number') continue;
        if (tombs[id] && tombs[id] >= node.t) { this.pushDelete(id, tombs[id]); continue; }
        const loc = this.hooks.getDocs()[id];
        if (!loc || node.t > (loc.t || 0)) {
          try {
            const rec = await K.decryptJSON(this.key, node);
            if (rec && rec.id === id) { rec.t = node.t; this.hooks.apply(id, rec); changed = true; }
          } catch (e) {
            this.setStatus('error', 'Données illisibles : code d\'équipe différent ?');
          }
        }
      }
      // Local plus recent -> distant (a la (re)connexion)
      if (pushLocal) {
        for (const id of Object.keys(tombs)) if (!rX[id]) this.pushDelete(id, tombs[id]);
        const now = this.hooks.getDocs();
        for (const id of Object.keys(now)) {
          const rt = rD[id] && rD[id].v ? rD[id].v.t : 0;
          if ((now[id].t || 0) > rt) await this.push(id);
        }
      }
      if (changed && this.hooks.onChange) this.hooks.onChange();
    }

    async push(id) {
      if (!this.base || !this.key) return false;
      const rec = this.hooks.getDocs()[id];
      if (!rec) return false;
      try {
        const node = await K.encryptJSON(this.key, rec);
        node.t = rec.t || Date.now();
        const res = await fetch(this.base + '/d/' + encodeURIComponent(id) + '/v.json',
          { method: 'PUT', body: JSON.stringify(node), headers: { 'Content-Type': 'application/json' } });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        setPath(this.mirror, ['d', id, 'v'], node);
        if (this.mirror.x && this.mirror.x[id]) {
          delete this.mirror.x[id];
          fetch(this.base + '/x/' + encodeURIComponent(id) + '.json', { method: 'DELETE' }).catch(() => {});
        }
        return true;
      } catch (e) {
        this.setStatus(navigator.onLine ? 'error' : 'offline', navigator.onLine ? 'Envoi impossible (' + e.message + ').' : '');
        return false;
      }
    }

    async pushDelete(id, when) {
      if (!this.base) return;
      try {
        await fetch(this.base + '/x/' + encodeURIComponent(id) + '.json', { method: 'PUT', body: JSON.stringify(when || Date.now()) });
        await fetch(this.base + '/d/' + encodeURIComponent(id) + '.json', { method: 'DELETE' });
      } catch (e) { /* repris a la reconnexion */ }
    }
  }

  function setPath(obj, parts, value) {
    let o = obj;
    for (let i = 0; i < parts.length - 1; i++) {
      if (o[parts[i]] == null || typeof o[parts[i]] !== 'object') o[parts[i]] = {};
      o = o[parts[i]];
    }
    const last = parts[parts.length - 1];
    if (value === null) delete o[last]; else o[last] = value;
  }

  window.LSUSync = { SyncEngine };
})();
