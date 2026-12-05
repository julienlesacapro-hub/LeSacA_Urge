/* LeSacA_Urge - configuration
   ©2026 LESACA Julien - Tous droits reserves. */
window.LSU_CONFIG = {
  version: '1.0.0',
  // Adresse de la base Firebase Realtime Database (pre-remplie sur tous les appareils).
  // Laisser vide pour fonctionner en local uniquement ; modifiable dans Reglages.
  firebaseDatabaseUrl: '',
  // Profils utilisateurs (editeur / lecture seule). Desactive : tout utilisateur a tous les droits.
  // ATTENTION : avant d'activer, mettre en place l'authentification (voir README, « Profils »),
  // sinon la restriction ne serait qu'un masquage de l'interface.
  profilsActifs: false,
  // Verrouillage automatique par defaut (minutes d'inactivite ou d'application en arriere-plan)
  autoLockMinutes: 5
};
