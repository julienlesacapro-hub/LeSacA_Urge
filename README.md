# LeSacA_Urge

![Logo](icons/icon-192.png)

Application installable (PWA) pour téléphone : annuaire **sécurisé** des numéros courts de
l'hôpital et des contacts extérieurs, partagé et mis à jour par les utilisateurs.

©2026 LESACA Julien Tous droits réservés.

## Fonctions

- **Numéros d'urgence internes en anglais**, toujours visibles en haut de l'écran (même verrouillé) :
  **2222 Medical emergency**, **11 Aggression**, **14 Fire**. Non joignables depuis un téléphone extérieur
  (`urgences` dans `js/config.js`).
- **Accueil** : une carte par spécialité d'intérêt (choix dans Réglages) avec les **numéros des médecins
  visibles immédiatement** ; un toucher sur la carte ouvre tout le service (médecins, salle de soins,
  secrétariat des consultations…).
- **Couleurs** : bordeaux = médecin (dont interne, astreinte), bleu = infirmier / salle de soins,
  vert = aide-soignant / secrétariat, fond normal = autre. Catégorie déduite de la fonction ou forcée sur la fiche.
- **Hôpital** : tous les numéros internes regroupés par spécialité (une fiche peut appartenir à plusieurs).
- **Extérieurs** : contacts classés par **établissement puis service**, filtres par mots-clés
  (puces générées à partir des mots-clés indexés) et par établissement.
- **Recherche** globale (sans accents, tous les mots) sur service, fonction, numéro et **mots-clés indexés**.
  Le **commentaire non indexé** est affiché mais ignoré par la recherche.
  Exemple : un service « Court séjour » avec le mot-clé « gériatrie » sort pour la recherche « geriatrie ».
- **Appel** : chaque établissement a son réglage « Autoriser l'appel depuis le téléphone », son standard
  et un **préfixe SDA** optionnel (préfixe + numéro court = numéro complet composé depuis un portable).
  Hôpital principal : préfixe 048316 (04 83 16 + numéro court à 4 chiffres), uniquement pour les postes commençant par 2 (annuaire fonctionnel du 12/11/2026 ; réglage « Postes exclus » = 1, 3, 4, 5, 6, 7, 8, 9). Les numéros à 2 chiffres (11, 13, 16) et les fiches « non joignable depuis l'extérieur » restent internes.
- Les fiches marquées **« à vérifier »** sont des lectures incertaines ou des numéros raturés sur les affiches source.
- **Demandes de mise à jour** : depuis une fiche, envoi d'un message aux éditeurs (liste dans Réglages).
- Import / export **CSV** (`type;etablissement;section;specialite;service;role;categorie;numeros;index;commentaire`).

- Annuaire intégré (v1.3) : affiches de la structure des urgences + annuaire fonctionnel de l'hôpital (édition du 12/11/2026), soit environ 1 000 fiches réparties par spécialité. Chaque fiche indique sa source (page du PDF) dans la section.
- Accueil : seuls les numéros « épinglés » (gardes, astreintes) apparaissent sur les cartes ; à défaut, tous les numéros médecin de la spécialité. Case « Épingler sur l'accueil » dans la fiche, colonne `accueil` (oui/vide) dans l'import/export CSV.

## Sécurité

| Où | Protection |
|---|---|
| Sur le téléphone | Données chiffrées AES-GCM 256 par une clé aléatoire, elle-même chiffrée par le code de déverrouillage (PBKDF2-SHA256, 600 000 itérations) et, si l'utilisateur l'autorise, par la biométrie. Verrouillage automatique (inactivité / arrière-plan), délai croissant après 5 erreurs. |
| Biométrie (optionnelle) | Activée seulement après autorisation explicite et saisie du code (Réglages > Sécurité). Une clé d'accès (passkey) WebAuthn est créée sur le téléphone ; après reconnaissance du visage ou de l'empreinte par le système, son extension PRF fournit le secret qui ouvre la clé des données. L'application ne reçoit aucune donnée biométrique. Le code reste toujours utilisable. |
| Synchronisation | Chiffrement de bout en bout avec une clé dérivée du **code d'équipe** (20 caractères, 100 bits). Firebase ne stocke que du chiffré. |
| Code publié | L'annuaire initial (`js/seed.enc.js`) est chiffré avec le code d'équipe : lisible par personne sans ce code, même si le dépôt devient public. Aucune version en clair n'est commitée. |
| Page | CSP stricte (aucun script externe ni inline), aucun `innerHTML` avec les données, pas de référent. |

Limites connues : toute personne dont la biométrie est enregistrée sur le téléphone peut ouvrir l'application si la biométrie est activée ; la biométrie exige un navigateur qui gère l'extension PRF (récent sur iPhone et Android) ; un code de 6 chiffres protège mal contre une attaque hors ligne d'un téléphone volé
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
