# Reprise du chantier : Deniz Voyages Gestion

État au 22 décembre 2026. Branche `claude/blissful-cannon-valmog` du dépôt `bazizchams/deniz-voyage`, dossier `deniz-app/`.

## Ce qui est fait (version 2.0.0)

Application Windows (Electron 33, React 18, Vite 6), serveur Node sans framework, données dans un fichier JSON sur le PC principal.
Les autres postes s'y connectent par le réseau de l'agence. Refonte complète depuis la 1.4, design « Visa », dégradés jaune et bleu, pas de violet.

| Écran | Contenu |
|---|---|
| Connexion | Comptes, code PIN, blocage après 5 erreurs |
| Fenêtres partagées, palette Ctrl+K | Client, procédure, versement, fournisseur, voyageur, visa, candidature, tâche ; recherche et commandes |
| Ma journée | Annulations, billets, fournisseurs, rendez-vous, documents, passeports, départs, impayés |
| Dossiers | Voyage, documents, argent, études, fiche |
| Caisse | Clôture du jour, mois, dépenses |
| Liste d'attente | Offres, rang, rappels, passage en client |
| Fournisseurs | À payer par fournisseur, règlements |
| Devis | Catalogue, PDF, ajout au dossier |
| Services | Catalogue, fiche, documents à fournir |
| Chiffres | Mois, année, dossiers, équipe |
| Paramètres | Agence, équipe, statuts, messages, postes et mise à jour, sauvegardes, journal, mon compte |

Après les écrans : version 2.0.0, écran de secours si l'application plante, correction de l'écran vide au premier lancement après la 1.4.

## Existe déjà : ne pas refaire
- Pièces jointes au dossier (10 Mo par fichier) : `server/pieces.cjs`.
- Lecture d'un scan de passeport sur le PC, sans internet : `src/lib/passportScan.js`.
- Champs de vol : PNR, compagnie, vol, numéro de billet, limite d'émission, dates, destination.
- Contrôle du passeport à 6 mois, accompagnants compris : `src/lib/calc.js`.
- Mise à jour des postes depuis le PC principal : `server/maj.cjs`, `electron/main.cjs`.
- Le serveur sert aussi l'interface à un navigateur du réseau.

## Pas vérifié ou incomplet
- Aucun essai de la 2.0 sous Windows n'est connu de l'auteur de cette note : installation par-dessus la 1.4, rangement des PDF, format des dates, clé USB.
- Installateur non signé : Windows affiche un avertissement. Icône en une seule taille.
- Un test échoue sous Linux à cause des lettres de lecteur ; à confirmer sous Windows.
- Aucune règle CSS sous 1180 px : inutilisable sur téléphone en l'état.
- Aucun champ propre à l'hôtel (nom, arrivée, départ, numéro de réservation).
- Le serveur parle en HTTP simple sur le réseau, et la fiche client contient le mot de passe email du client (`mdpEmail`) et ses comptes. Le mot de passe est enregistré sans chiffrement et sort dans l'export Excel (`server/export.cjs`). Point de sécurité prioritaire.

## À lire avant de coder
`CLAUDE.md` (racine), `docs/v2/SOCLE-VISA.md`, `docs/v2/CAHIER-TECHNIQUE.md`, `docs/v2/BRIEF-DESIGN.md`. La 1.4 est dans `archives/v1.4.0/`.
Pour les couleurs, le code fait foi (jaune et bleu, sans violet).

## Prompt à donner au nouveau compte

```
Tu reprends Deniz Voyages Gestion, l'application Windows d'une agence de voyages et de visas à Béjaïa (4 personnes, 3 PC). Elle est en version 2.0.0, dans le dossier deniz-app du dépôt bazizchams/deniz-voyage, branche claude/blissful-cannon-valmog. Réponds en français, va droit au but, dis quand tu ne sais pas.

But : que les agents fassent leur travail plus vite et avec moins d'erreurs, sans jamais perdre une donnée. Une amélioration qui ne fait pas gagner de temps au comptoir n'est pas prioritaire.

Commence par lire deniz-app/docs/v2/REPRISE.md, puis les documents qu'il cite. Il liste ce qui existe déjà : vérifie dans le code avant de proposer une fonction.

Étape 1, audit, sans rien modifier. Lance l'application avec des données fictives et joue les gestes réels en admin et en agent : nouveau client, procédure, versement, reçu, devis, règlement fournisseur, clôture de caisse, sauvegarde et restauration. Cherche les bugs, les pertes de données possibles, les erreurs de calcul, les failles de sécurité (mots de passe email des clients enregistrés en clair et exportés en Excel, HTTP sur le réseau, droits des agents), les lenteurs avec 1 000 clients et les clics inutiles. Donne-moi une liste classée par gravité, avec pour chaque point la preuve, l'effet pour l'agence et l'effort. Attends mon choix.

Étape 2, version 2.0.1 : les corrections que j'ai validées, et rien d'autre.

Étape 3, version 2.1, à me proposer en détail avant de coder :
- déposer un billet ou un bon d'hôtel en PDF : l'application remplit les champs, l'agent relit et valide avant l'enregistrement. Étudie d'abord une lecture sur le PC, sans internet. Tout envoi de données de clients à un service extérieur demande mon accord ;
- les champs de l'hôtel, qui manquent ;
- une version téléphone sur le Wi-Fi de l'agence : chercher un client, voir son dossier, encaisser, voir Ma journée.

Limites :
- Ne touche jamais à l'application installée, au port 5170 ni à %APPDATA%\Deniz Voyages Gestion : ce sont les vraies données. Tests sur les ports 5193 à 5197, avec DENIZ_SANS_DECOUVERTE=1 et un dossier jetable.
- Une base 1.4 ou 2.0 doit toujours s'ouvrir sans perte. Teste chaque changement de format sur une copie fictive.
- Dinars et euros ne s'additionnent jamais. Un versement s'annule, il ne s'efface pas.
- Garde le design Visa en jaune et bleu, sans violet. Aucun logo d'ambassade, de Campus France ou d'organisme public.
- Pas de nouvelle dépendance npm sans mon accord. Aucun mot de passe, scan ou donnée de client dans le dépôt.

Pour chaque version : joue les actions modifiées en vrai, regarde les écrans en clair, en sombre et en 1100 x 700, lance les tests de scripts/, puis fais un commit et construis l'installateur .exe. Termine en me disant ce qui a changé, ce que tu as vérifié et ce que je dois tester moi-même sur Windows.
```
