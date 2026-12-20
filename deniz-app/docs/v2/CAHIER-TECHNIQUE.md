# Deniz Voyages Gestion 2.0 : cahier technique

Contrat commun entre le serveur, la partie Electron et l'interface. Les noms de champs et de routes
ci-dessous font foi. Textes visibles par l'utilisateur : en français, simples, avec ce qu'il faut faire.

## Règles de sécurité du chantier (toutes les équipes)
- Ne jamais toucher à l'application installée, au port 5170, ni à `%APPDATA%\Deniz Voyages Gestion` (vraies données).
- `electron .` utilise par défaut ce même dossier : toujours passer `--user-data-dir=<dossier jetable>`.
- Serveurs de test : données jetables dans `%TEMP%`, ports 5193 à 5197, variable `DENIZ_SANS_DECOUVERTE=1`
  (sinon un vrai poste de l'agence pourrait trouver le serveur de test en cherchant le PC principal).
- N'arrêter que les processus qu'on a lancés soi-même, par leur identifiant.
- Données fictives uniquement. Pas de logo d'organisme public ou d'ambassade.
- Encodage : UTF-8 sans BOM. Ne pas écrire de fichiers accentués avec `Set-Content` de PowerShell.

## Règles générales du serveur
- Pas de nouvelle dépendance npm. On garde le JSON, `transact()`, les rôles et `viewFor()`.
- Toute donnée liée à un client suit la règle actuelle : l'agent propriétaire et l'admin, personne d'autre (404 sinon).
- Chaque écriture est notée dans le Journal. Jamais de mot de passe ni de contenu de fichier dans le Journal.
- Une base 1.4 doit se charger sans perte : `migrate()` ajoute ce qui manque, schéma 3, idempotent.
  Avant la première migration 1.4 → 2.0, copier `donnees.json` en `sauvegardes/avant-2.0-<date>.json`.

## Données

### `procedures` : nouveaux champs
- `destination` : texte, 80 caractères.
- `voyageurs` : liste (40 max) de `{ id, nom, prenom, lien, dateNaissance, nationalite, passeport, passeportDelivrance, passeportExpiration, documents: [{ label, fait, le }] }`.
  Ce sont les accompagnants ; le client lui-même n'y figure pas. `nom` en majuscules, dates validées comme celles du client.
  `nbVoyageurs` reste saisissable, mais ne peut pas être inférieur à 1 + nombre d'accompagnants.
- `visa` : `null` ou `{ centre, numero, dates: { rdv, biometrie, depot, decision, rendu }, resultat }`.
  `resultat` : `''`, `'accepte'`, `'refuse'`. `rdv` est la date à laquelle le rendez-vous a été obtenu ; le jour du
  rendez-vous reste `dateRdv`. L'étape en cours se déduit des dates. `resultat` ne change pas le statut tout seul.

### `paiements` : annulation et remboursement
- Un versement ne s'efface plus. `POST /api/paiements/:id/annuler { motif }` (motif obligatoire) pose
  `annule: { le, par, motif }`. `DELETE /api/paiements/:id` répond 400 en expliquant d'annuler le reçu.
- Remboursement : `POST /api/paiements/:id/rembourser { montant, date, mode, note }` crée un paiement
  `type: 'remboursement'`, `remboursementDe: <id>`, même procédure et même devise, montant positif, numéro `RB-AAAA-0001`
  (compteur à part). Le total remboursé ne dépasse jamais le montant d'origine. Impossible sur un reçu annulé ; un reçu
  déjà remboursé ne peut pas être annulé ; un remboursement peut être annulé.
- Un reçu annulé n'est plus modifiable. Le montant d'un reçu remboursé ne descend pas sous le total remboursé.
- Règle de calcul unique : annulé = 0, remboursement = négatif, sinon positif. À appliquer PARTOUT (totaux, dernier
  versement, caisse, graphiques, contrôles, export).
- La règle des 24 h pour les agents s'applique à annuler, comme à modifier.
- Ajouter `createdById` à tout nouvel élément, toutes collections.

### Suppression et archivage
- Client ou procédure avec au moins un versement (même annulé) : suppression refusée à tout le monde. Message : archiver le
  client, ou passer la procédure en « Annulé ».
- `clients.archive` : booléen. Un client archivé garde ses chiffres mais sort des listes de travail (relances, journée).

### Nouvelles collections
| Collection | Champs | Qui voit et écrit |
|---|---|---|
| `candidatures` | `clientId, procedureId, ecole, formation, pays, ville, dateLimite, statut, dateReponse, note` | règle du client |
| `taches` | `titre, date, heure, clientId, procedureId, userId, fait, note` + `faitLe, faitPar` posés par le serveur | la personne chargée (`userId`), son auteur, l'admin. Un agent ne se donne des tâches qu'à lui-même et sur ses clients ; l'admin en donne à tous |
| `depenses` | `libelle, categorie, montant, devise, date, mode, note, userId, recurrenteId` | l'agent : les siennes ; l'admin : toutes. Règle des 24 h comme les retraits |
| `recurrentes` | `libelle, categorie, montant, devise, jour (1-31), mode, actif` | admin seul. Le serveur ne crée jamais la dépense tout seul : l'interface propose de confirmer |
| `clotures` | voir plus bas | l'agent : les siennes ; l'admin : toutes |
| `pieces` | `clientId, procedureId, nom, type, taille, fichier` | règle du client |

Statuts de candidature : `À préparer`, `Envoyée`, `Admis`, `Liste d'attente`, `Refusé`, `Acompte payé`.
Catégories de dépense : `Loyer`, `Salaires`, `Publicité`, `Internet et téléphone`, `Électricité et eau`, `Fournitures`, `Transport`, `Impôts et taxes`, `Autre`.
Supprimer un client ou une procédure supprime aussi ses candidatures, tâches et pièces (fichiers compris).

### Liste d'attente (demande de l'utilisateur du 2026-12-19)
Un service pas encore disponible (« Omra organisée après le Ramadan ») : on inscrit les personnes intéressées, et on les
rappelle toutes quand il ouvre. Deux collections.
- `offres` : `{ nom, description, periode, dateEstimee, serviceId, prix, devise, places, etat }` + `disponibleLe, disponiblePar` posés par le serveur.
  `nom` obligatoire. `periode` : texte libre (« après le Ramadan ») ; `dateEstimee` facultative, `AAAA-MM-JJ`. `prix` et `places` facultatifs (vides ou positifs).
  `etat` : `'attente'` (par défaut), `'disponible'`, `'fermee'`. Toute l'équipe voit les offres et peut en créer ; seuls l'auteur et l'admin les modifient,
  changent l'état ou les suppriment. Suppression refusée s'il reste des inscrits : fermer l'offre.
- `inscriptions` : `{ offreId, clientId, nom, prenom, telephone, personnes, date, note, reponse, rappelerLe }` + `userId` (l'agent), `rappels: [{ le, par, reponse }]`, `procedureId`.
  Soit `clientId` (règle du client), soit une personne pas encore cliente : nom et téléphone obligatoires. `personnes` ≥ 1.
  Un agent voit et modifie ses inscriptions, l'admin toutes ; l'admin peut inscrire pour un autre agent. Même personne deux fois sur une offre
  (même client, ou mêmes 9 derniers chiffres du téléphone) : 409 avec un message clair, sans révéler le nom si elle est inscrite par un autre agent.
  Offre fermée : plus d'inscription.
- `POST /api/inscriptions/:id/rappel { reponse, rappelerLe }` : `reponse` parmi `'interesse'`, `'injoignable'`, `'refuse'`. Ajoute une ligne à `rappels`.
  `injoignable` : la personne revient dans la liste à `rappelerLe` (demain par défaut).
- `POST /api/inscriptions/:id/convertir { serviceId, prix, devise, ownerId }` : crée le client si besoin (ou reprend celui qui existe déjà chez cet agent avec ce téléphone)
  puis la procédure, en une seule transaction, et pose `procedureId`. Une inscription ne se convertit qu'une fois.
- `all` renvoie `offres` avec `inscrits` et `personnes` (totaux de toute l'agence, sans aucun nom) et `inscriptions` filtrées. L'ordre d'inscription fait foi (premier inscrit, premier servi).
- À rappeler = offre `disponible`, inscription sans `procedureId`, sans `interesse` ni `refuse`, et `rappelerLe` vide ou arrivé.
- `journee.js` : type `attente`, un élément par offre (« Omra après le Ramadan est ouverte : 12 personnes à rappeler »), urgence `aujourdhui` ; et un élément pour l'auteur et l'admin
  quand `dateEstimee` est arrivée alors que l'offre est encore en attente (« vérifier si elle est disponible »).
  `listeAttente(data, offreId)` renvoie les inscrits dans l'ordre, avec leur rang et les places cumulées (dans les places, ou au-delà).
- Message WhatsApp `disponible`, variables `{offre}`, `{prix_offre}`, `{periode}` : « Bonjour {prenom}, ici {agence}. Bonne nouvelle : {offre} est maintenant disponible. Êtes-vous toujours intéressé(e) ? Répondez-nous vite, les places sont limitées. »
  `migrate()` l'ajoute une seule fois aux bases existantes, sans toucher aux modèles déjà modifiés ni le remettre s'il a été supprimé ensuite.
- Supprimer un client retire ses inscriptions. Export Excel : feuille « Liste d'attente ».

### Pièces jointes
- `POST /api/pieces` : corps binaire brut, en-têtes `X-Client`, `X-Procedure` (facultatif), `X-Nom` (encodeURIComponent).
  10 Mo maximum. Types : pdf, jpg, png, webp, doc, docx, xls, xlsx. Vérifier l'extension ET les premiers octets.
- `GET /api/pieces/:id/fichier` (jeton aussi accepté en `?t=`, comme les scans), `PUT /api/pieces/:id { nom, procedureId }`, `DELETE`.
- Fichiers dans `<dataDir>/pieces/`, nom tiré au hasard, jamais le nom fourni. Réponse avec `nosniff`, `inline` pour pdf et
  images, `attachment` sinon. Pas d'orphelin si l'écriture de la base échoue.

### Clôture de caisse
- Les espèces DA et € sont séparées par le couple (mode `Espèces`, devise). Pas de nouveau mode stocké.
  Modes : `Espèces`, `BaridiMob / CCP`, `Virement bancaire`, `Chèque`, `Carte`, `Autre`.
- `GET /api/cloture?date=AAAA-MM-JJ&userId=` : calcule pour un compte et un jour `{ date, userId, lignes: [{ mode, devise, encaisse, rembourse, fournisseurs, retraits, depenses, attendu }], fondPropose: { DA, '€' }, cloture }`.
  `attendu` = encaissé − remboursé − fournisseurs − retraits − dépenses, hors fond de caisse. Les deux lignes Espèces sont toujours présentes.
  Encaissements et fournisseurs : clients de ce compte. Retraits et dépenses : `userId` de ce compte.
  `fondPropose` : espèces comptées à la dernière clôture précédente de ce compte, sinon 0.
- `POST /api/clotures { date, userId, fond: { DA, '€' }, lignes: [{ mode, devise, compte }], note }` : le serveur recalcule
  `attendu`, enregistre la photo du jour, `ecart` par ligne (`compte − attendu`, fond ajouté à l'attendu des espèces).
  Une seule clôture par jour et par compte : refaire la clôture la remplace. Pas de date future.
- La journée n'est PAS verrouillée après la clôture (choix de l'utilisateur). Si les chiffres changent ensuite,
  `GET /api/cloture` ajoute `modifieDepuis: true`.

### Deux personnes sur la même fiche
- `PUT` accepte `_base: { champ: ancienneValeur }`. Si la valeur actuelle d'un champ envoyé diffère de `_base`, et diffère aussi
  de la nouvelle valeur, répondre 409 `{ error, conflit: { par, le, champs } }` sans rien écrire. Sans `_base`, comme avant.

### Sauvegardes
- La sauvegarde du jour copie aussi `scans/` et `pieces/` (seulement les nouveaux fichiers) à côté des `.json`.
  Aujourd'hui les scans ne sont pas sauvegardés du tout.
- Clé USB : `GET /api/disques` (admin) liste les lecteurs autres que celui des données. `POST /api/cle-usb { lecteur }` crée
  `X:\Deniz Voyages Sauvegarde\` avec un fichier repère portant un identifiant ; la clé est ensuite retrouvée par ce repère, même si sa
  lettre change. Copie automatique une fois par jour quand elle est branchée, et `POST /api/cle-usb/copier`. `DELETE /api/cle-usb` l'oublie.
  `server-info` ajoute `cleUsb: { configuree, branchee, derniere, joursDepuis }`. Écriture d'abord en fichier temporaire, puis renommage.
- Restauration : `GET /api/sauvegardes` (locales et clé, avec date, taille, nombre de clients et de versements) et
  `POST /api/restaurer { source: 'locale'|'cle', fichier, pin }`. PIN de l'admin exigé, avec le même blocage après 5 essais que la
  connexion. Vérifier le fichier, faire une copie `avant-restauration-<date-heure>.json` de l'état actuel, restaurer, migrer, remettre les fichiers manquants,
  garder la session de l'admin, noter au Journal. Nom de fichier pris dans la liste, jamais un chemin libre.

### Mise à jour des postes
- `startServer({ ..., version, installateurDir, decouverte })`.
- `GET /api/mise-a-jour` (sans connexion) : `{ version, disponible, taille, sha256 }`.
  `GET /api/mise-a-jour/installateur` (sans connexion) envoie le seul fichier `Installer-Deniz-Voyages-Gestion-<version>.exe` du dossier.
  `status` ajoute `version`.

### Export Excel
Ajouter : Candidatures, Dépenses, Clôtures, Tâches ; colonnes Destination, Accompagnants, Centre visa, N° dossier visa, Résultat visa ;
dans Versements : Type, Annulé le, Motif.

## Electron
- L'installateur se copie lui-même pendant l'installation dans `resources\installateur\` (macro `customInstall`, `$EXEPATH`), une seule version gardée.
- `preload` ajoute : `majVerifier()`, `majInstaller()`, `onMajProgres(cb)`, `enregistrerPdf(html, nom, sousDossier)`, `ouvrirFichier(chemin)`, `montrerFichier(chemin)`, `imprimerPdf(html)`.
- `majInstaller` n'accepte aucune adresse : il télécharge depuis le PC principal de la configuration, vérifie taille et sha256, puis lance
  l'installateur (Windows demande l'autorisation) et ferme l'app. Jamais de lancement sans clic de l'utilisateur.
- `enregistrerPdf` range dans `Documents\Deniz Voyages\<sousDossier>\<année>\` sans fenêtre ; `sousDossier` parmi `Reçus`, `Devis`, `Checklists`, `Clôtures`.
  Ne jamais écraser (suffixe ` (2)`). `ouvrirFichier` et `montrerFichier` refusent tout chemin hors de ce dossier.
- L'interface vient du PC principal : un poste resté en 1.4 n'a pas ces fonctions. Tout doit marcher sans elles (`window.deniz?.…`).
- Hors version installée seulement : `DENIZ_PORT` change le port.

## Calculs de l'interface (`src/lib/`, fonctions pures)
- `calc.js` : appliquer la règle unique des versements, exclure les clients archivés des listes de travail, contrôler les passeports des accompagnants.
- `journee.js` : `maJournee(data, maintenant)` renvoie une seule liste triée `{ id, type, urgence: 'retard'|'aujourdhui'|'bientot', quand, titre, detail, client, proc, montant, devise }`.
  Types : `annulation`, `billet`, `fournisseur`, `rdv`, `tache`, `candidature`, `impaye`, `documents`, `passeport`, `depart`, `cloture`.
- `agenda.js` : `evenements(data, debut, fin)` : rendez-vous, départs, retours, limites d'annulation et d'émission, échéances fournisseurs, dates limites de candidature, tâches.
- `stats.js` : `statistiques(data, annee)` : encaissé, vendu et marge par mois (et l'année d'avant), par service, par destination, par agent ; taux d'acceptation des visas
  (`visa.resultat`, sinon statut Accepté ou Refusé d'une procédure de visa) avec l'effectif ; `benefice(data, ym)` = encaissé − remboursé − fournisseurs − dépenses,
  puis les retraits affichés à part. DA et € toujours séparés, jamais additionnés ni convertis.
