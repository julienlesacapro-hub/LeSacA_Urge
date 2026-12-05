/* LeSacA_Urge - configuration
   ©2026 LESACA Julien - Tous droits reserves. */
window.LSU_CONFIG = {
  version: '1.2.0',
  // Adresse de la base Firebase Realtime Database (pre-remplie sur tous les appareils).
  // Laisser vide pour fonctionner en local uniquement ; modifiable dans Reglages.
  firebaseDatabaseUrl: '',
  // Profils utilisateurs (editeur / lecture seule). Desactive : tout utilisateur a tous les droits.
  // ATTENTION : avant d'activer, mettre en place l'authentification (voir README, « Profils »),
  // sinon la restriction ne serait qu'un masquage de l'interface.
  profilsActifs: false,
  // Verrouillage automatique par defaut (minutes d'inactivite ou d'application en arriere-plan)
  autoLockMinutes: 5,
  // Deverrouillage biometrique (visage / empreinte du telephone, via une cle d'acces WebAuthn + PRF).
  // Propose a l'utilisateur, active seulement apres son autorisation explicite et la saisie de son code.
  biometrie: true,
  // Numeros d'urgence internes, affiches en anglais en haut de tous les ecrans (y compris verrouille).
  // Non joignables depuis un telephone exterieur.
  urgences: [
    { n: '2222', label: 'Medical emergency', fr: 'Urgence vitale intra-hospitalière' },
    { n: '11', label: 'Aggression', fr: 'Incident agression' },
    { n: '14', label: 'Fire', fr: 'Incendie' }
  ],
  // Specialites affichees par defaut sur l'accueil (modifiable dans Reglages)
  specialitesAccueil: ['Urgences', 'Cardiologie', 'Neurologie', 'Réanimation', 'Anesthésie', 'Neurochirurgie',
    'Chirurgie viscérale', 'Orthopédie', 'Pneumologie', 'Gastro-entérologie', 'Radiologie']
};
