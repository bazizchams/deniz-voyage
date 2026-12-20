# Deniz Voyages Gestion 2.0 : brief de direction artistique

## Le client et l'usage
Deniz Voyages, agence de voyages et de visas à Béjaïa (Algérie). « Deniz » veut dire « mer » en turc. Services : visas, études à l'étranger
(Campus France, Canada, Belgique, Italie), billets, hôtels, bientôt groupes Omra. 4 personnes, 3 PC Windows, l'app est ouverte 8 heures par jour au
comptoir, souvent avec le client en face. Le propriétaire a demandé une **refonte complète**, « le plus beau design que tu puisses faire » ; il aime le design
audacieux et le mouvement soigné. Il ne veut pas d'un tableau de bord générique.

La 1.4 (à dépasser, pas à retoucher) : `apercu/e2e/admin-accueil-light.png`, `admin-clients-light.png`, `agent-modal-versement.png`.
Barre de gauche, cartes blanches arrondies, bleu et or, polices Manrope et Bricolage Grotesque. Changer la structure, pas seulement les couleurs.

## Ce qui ne bouge pas
- Le logo (`public/logo.png`), jamais redessiné ni recoloré. Il est bleu et doré, avec un halo : prévoir une place où il est beau, en clair et en sombre.
- Lisibilité d'abord : texte courant 14 px minimum, contraste AA, chiffres à largeur fixe, focus clavier visible, mouvement réduit respecté.
- Fenêtre type 1440 × 900, minimum 1100 × 700, zoom Windows 125 % fréquent. Aucun texte coupé ni superposé.
- Tout hors ligne : polices et images embarquées, aucun CDN.
- Pas de logo d'ambassade, de Campus France, de TLS ou de VFS. Leur nom en texte, oui. Pas d'emoji.
- L'argent et les urgences se lisent en moins de 2 secondes. Dinars et euros jamais additionnés.
- Mouvement : réponse aux gestes de 120 à 200 ms, un seul moment orchestré par écran, rien en boucle, jamais d'attente avant de taper.

## À livrer par chaque équipe
Dossier `apercu/v2/<direction>/` :
1. `index.html` autonome (HTML, CSS et JS simples, polices dans le dossier), écrans par `#journee`, `#dossier`, `#caisse`, `#commande`, `#connexion`,
   thème sombre avec `?theme=dark`. La navigation, les onglets et la palette Ctrl+K marchent vraiment. GSAP permis (`node_modules/gsap/dist/gsap.min.js`, à copier).
2. `DIRECTION.md` : l'idée en 3 phrases, couleurs nommées (clair et sombre), polices et rôles, grille, composants (bouton, champ, tableau, statut, fenêtre, notification),
   règles de mouvement, et ce qu'on s'interdit. Une autre équipe devra construire toute l'app à partir de ce fichier.
3. Captures dans `captures/` : les 5 écrans en clair, `journee` et `dossier` en sombre, à 1440 × 900, plus `journee` à 1100 × 700.

Capture d'écran (depuis `deniz-app`, hors bac à sable) :
`npx electron scripts/v2-shot.cjs apercu/v2/<direction>/index.html apercu/v2/<direction>/captures journee dossier caisse commande connexion journee@dark dossier@dark journee@1100x700`

Polices : paquets `@fontsource-variable/*` ou `@fontsource/*`, récupérés avec `npm pack` dans un dossier temporaire (pas de `npm install` dans `deniz-app`), puis seuls les `.woff2` utiles
(latin et latin-ext) copiés dans la maquette. Vérifier que la licence est libre.

Méthode : plan court, critique du plan (« est-ce que je ferais pareil pour n'importe quelle app ? »), construction, captures, regarder CHAQUE capture, corriger, au moins 3 tours.

## Contenu commun (fictif, le même pour toutes les directions)
Aujourd'hui : samedi 19 décembre 2026, 10 h 40. Connecté : Amine, administrateur. Équipe : Amine, Sonia, Karim, Nadia.

**Ma journée** (`#journee`), 9 éléments :
1. Retard : payer le fournisseur Air Algérie, billet de BENALI Yasmine, 42 000 DA, était dû hier.
2. Aujourd'hui 14 h 00 : émettre le billet PNR QX7R2L, Turkish Airlines, MEZIANI Ilyes.
3. Aujourd'hui 15 h 30 : rendez-vous visa France chez TLS, famille HAMDI (4 personnes).
4. Aujourd'hui 18 h 00 : annuler l'hôtel Istanbul de KHELIFI Rayan, sinon 180 € de frais.
5. Aujourd'hui : rappeler Mme SAIDI pour le relevé de notes (tâche).
6. Aujourd'hui : fermer la caisse.
7. Demain : date limite de candidature, Université de Lille, Master Informatique, ZERROUKI Sarah.
8. Dans 3 jours : 2 documents manquants, visa Italie, AMRANI Lina.
9. Impayé depuis 41 jours : BOUDJEMAA Walid, reste 28 500 DA.

Chiffres : encaissé aujourd'hui 88 700 DA et 450 €. Encaissé en décembre 1 284 500 DA et 3 120 €, bénéfice réel de décembre 412 300 DA. Reste à encaisser 538 000 DA et 1 240 €.
6 derniers mois en DA : 702 000, 815 500, 934 000, 1 102 000, 1 190 500, 1 284 500.
7 prochains jours : lun. 21 départ KHELIFI pour Istanbul ; mar. 22 RDV visa Italie AMRANI ; mer. 23 fournisseur Booking 310 € ; ven. 25 départ BOUDJEMAA pour Bruxelles.

**Dossier** (`#dossier`) : HAMDI Amel, DV-0042, 0555 12 34 56, Béjaïa vers Paris, du 14 au 28 février 2027, agent Sonia.
- Voyageurs : HAMDI Amel (cliente, passeport jusqu'en 09/2031), HAMDI Samir (conjoint, 03/2030), HAMDI Lyna (fille, 12 ans, passeport expire le 02/06/2027 : moins de 6 mois au départ, non accepté), HAMDI Adam (fils, 8 ans, 11/2029).
- Visa France, centre TLS, dossier n° ALG-26-118204. Rendez-vous obtenu le 2 décembre, rendez-vous aujourd'hui 15 h 30 ; puis biométrie, passeports déposés, décision, passeports rendus.
- Documents 9 sur 12. Manquants : relevé bancaire de Samir, attestation de travail, photo de Lyna.
- Pièces jointes : Réservation-hotel.pdf (312 Ko), Assurance-famille.pdf (188 Ko), Passeport-Lyna.jpg (1,4 Mo).
- Procédures : Visa France famille 96 000 DA, Billets Alger-Paris 4 personnes 248 000 DA (fournisseur Air Algérie 221 000 DA, marge 27 000 DA).
- Argent : total 344 000 DA, payé 260 000 DA, reste 84 000 DA. Reçus : R-2026-0318 du 2 décembre 100 000 DA espèces ; R-2026-0334 du 10 décembre 160 000 DA BaridiMob ; R-2026-0321 de 60 000 DA annulé (erreur de montant).
- Actions : encaisser, ajouter une procédure, WhatsApp, modifier.

**Caisse** (`#caisse`), clôture du jour de Sonia : fond de caisse 10 000 DA.
| Mode | Attendu | Compté | Écart |
|---|---|---|---|
| Espèces DA (fond compris) | 47 000 DA | 46 500 DA | −500 DA |
| Espèces € | 450 € | 450 € | 0 |
| BaridiMob / CCP | 26 000 DA | 26 000 DA | 0 |
| Virement | 0 DA | 0 DA | 0 |
Mouvements du jour : 4 versements, 1 retrait (Sonia, transport, 1 500 DA), 1 dépense (encre imprimante, 3 200 DA).
Équipe : Karim a fermé, écart 0 ; Nadia n'a pas encore fermé.

**Commande** (`#commande`) : palette ouverte avec « encaisser ham » tapé. Résultats : Encaisser HAMDI Amel (reste 84 000 DA) ; Encaisser HAMMOUCHE Reda (reste 12 000 DA) ; puis Ouvrir la fiche, Nouvelle procédure.

**Connexion** (`#connexion`) : logo, choix de la personne, code PIN à 4 chiffres. C'est l'écran où l'on peut être le plus spectaculaire.
