AWALÉ V5 — by twagirumukiza

AMÉLIORATIONS ERGONOMIQUES
- Joueur 1 : cercle vert sur la dernière case atteinte.
- Joueur 2 : cercle rouge sur la dernière case atteinte.
- En multijoueur, chaque joueur voit toujours SON camp en bas du plateau.
- Bouton "Partager l’invitation" : feuille de partage native sur mobile/iPad, sinon copie du lien.
- Un invité qui ouvre le lien voit directement : code du salon + champ nom + "Rejoindre le salon".
- Interface épurée : mode, niveau IA, vitesse, noms, son, règles, nouvelle partie et quitter sont rangés dans le menu ☰.
- Persistance locale : F5 restaure une partie solo/local.
- Persistance en ligne : le salon et la place du joueur sont mémorisés ; F5 tente de reconnecter automatiquement le joueur au même salon.
- Les coups adverses reçus en ligne sont rejoués avec l’animation quand la position locale permet de les reconstituer.

FIREBASE
Projet déjà configuré dans firebase-init.js : focus-game-1c7ee

IMPORTANT POUR LE MULTIJOUEUR
1. Firebase Authentication > Anonymous doit être activé.
2. Realtime Database doit être active.
3. Remplacer les règles RTDB actuelles par le contenu de firebase-rules.json puis Publier.
   La lecture authentifiée du salon est nécessaire pour qu’un invité puisse ouvrir un lien et rejoindre le salon.

DÉPLOIEMENT
Déposer tous les fichiers à la racine du dépôt GitHub Pages.
