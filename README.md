# LeSacA_Urge

![Logo](icons/icon-192.png)

Application installable (PWA) pour téléphone : annuaire **sécurisé** des numéros courts de
l'hôpital et des contacts extérieurs, partagé et mis à jour par les utilisateurs.

©2026 LESACA Julien Tous droits réservés.

## Fonctions

- **Essentiels** : bouton rouge « 11 Incident agression », favoris (étoile), numéros de la structure des urgences.
- **Hôpital** : numéros internes classés par section (soins critiques, médecine, chirurgie, radio, labo…).
- **Extérieurs** : contacts classés par **établissement puis service**, filtres par mots-clés
  (puces générées à partir des mots-clés indexés) et par établissement.
- **Recherche** globale (sans accents, tous les mots) sur service, fonction, numéro et **mots-clés indexés**.
  Le **commentaire non indexé** est affiché mais ignoré par la recherche.
  Exemple : un service « Court séjour » avec le mot-clé « gériatrie » sort pour la recherche « geriatrie ».
- **Appel** : chaque établissement a son réglage « Autoriser l'appel depuis le téléphone », son standard
  et un **préfixe SDA** optionnel (préfixe + numéro court = numéro complet composé depuis un portable).
  Hôpital principal : préfixe 048316 (04 83 16 + numéro court à 4 chiffres). Les numéros à 2 chiffres (11, 13, 16) restent internes.
- Les fiches marquées **« à vérifier »** sont des lectures incertaines ou des numéros raturés sur les affiches source.
- **Demandes de mise à jour** : depuis une fiche, envoi d'un message aux éditeurs (liste dans Réglages).
- Import / export **CSV** (`type;etablissement;section;service;role;numeros;index;commentaire`).

## Sécurité

| Où | Protection |
|---|---|
| Sur le téléphone | Données chiffrées AES-GCM 256 ; clé dérivée du code de déverrouillage (PBKDF2-SHA256, 600 000 itérations). Verrouillage automatique (inactivité / arrière-plan), délai croissant après 5 erreurs. |
| Synchronisation | Chiffrement de bout en bout avec une clé dérivée du **code d'équipe** (20 caractères, 100 bits). Firebase ne stocke que du chiffré. |
| Code publié | L'annuaire initial (`js/seed.enc.js`) est chiffré avec le code d'équipe : lisible par personne sans ce code, même si le dépôt devient public. Aucune version en clair n'est commitée. |
| Page | CSP stricte (aucun script externe ni inline), aucun `innerHTML` avec les données, pas de référent. |

Limites connues : un code de 6 chiffres protège mal contre une attaque hors ligne d'un téléphone volé
(préférer une phrase de passe) ; toute personne qui a le code d'équipe peut modifier ou supprimer des
fiches (voir « Profils »).

## Synchronisation (Firebase Realtime Database)

1. Console Firebase → nouveau projet (recommandé : dédié) → Realtime Database (région europe-west1).
2. Onglet *Règles* : coller `database.rules.json`.
3. Coller l'adresse de la base dans `js/config.js` (`firebaseDatabaseUrl`) ou dans Réglages > Synchronisation.

Les données sont sous `lsu/<salle>` : les règles peuvent aussi être ajoutées à la base de LeSacAUrge
(bloc `lsu` à côté de `rooms`) si l'on ne veut pas de second projet.

## Profils (prévu, non activé)

`profilsActifs: false` dans `js/config.js` : tout utilisateur a tous les droits. L'interface lecture seule
(consultation, « Mettre à jour maintenant », demandes de mise à jour) est déjà en place. Avant
d'activer, il faudra une vraie authentification (Firebase Authentication + règles qui n'autorisent
l'écriture qu'aux éditeurs) : un simple masquage des boutons ne serait pas une protection.

## Mettre à jour l'annuaire initial

```
LSU_CODE=<code d'équipe> node tools/encrypt-seed.js /chemin/seed.json   # écrit js/seed.enc.js
```

## Développement

`node tests/core.test.js` (aucune dépendance). Publication : GitHub Pages via
`.github/workflows/pages.yml` à chaque push sur `main`. Penser à changer la version dans
`js/config.js`, `sw.js` et `index.html` (`?v=`).
