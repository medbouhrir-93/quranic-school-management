# Refactorisation ciblée — 17 novembre 2026

## Réalisé
- Studio coranique : composant `RecitationStudio` partagé conservé pour les deux écoles, sans suppression des capacités de récitation, d'enregistrement et de correction. Les expériences restent distinctes.
- Traductions : registre commun des langues AR/FR/EN, interpolation et formatage des dates dans `school-locale.ts`. Les dictionnaires spécifiques restent séparés.
- Utilisateurs : validation partagée de nom, email et mot de passe pour la création et la modification des comptes Ahl Al-Quran.
- Jeux/progression : fonction de calcul de pourcentage partagée utilisée dans le moteur des jeux et dans les tableaux de bord / présences.
- Sécurité : suppression du mot de passe `demo123` implicite à la création des comptes adultes ; nouveau mot de passe d'au moins 12 caractères. Sessions HttpOnly SameSite et Secure en production ; aucun jeton de session dans les URL, le stockage navigateur ou les réponses de connexion.

## Limites et vérifications nécessaires
- Les comptes de démonstration préconfigurés et leur mot de passe `demo123` existent toujours : ils doivent être désactivés ou remplacés avant tout déploiement public.
- L'authentification nécessite désormais des cookies : les aperçus intégrés qui bloquent les cookies peuvent demander une ouverture dans un onglet normal.
- Une refonte exhaustive des jeux, formulaires et studios n'a pas été faite : leurs logiques spécifiques sont conservées pour éviter des régressions.
- La compilation et les tests de bout en bout n'ont pas pu être exécutés : dépendances absentes et installation non terminée dans cet environnement.
- Vérifier les parcours login/logout, le changement de langue, les rôles, les enregistrements audio et la sauvegarde des jeux sur un environnement de développement avec PostgreSQL.
