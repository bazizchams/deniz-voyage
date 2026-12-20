# Direction « Visa »

## L'idée
L'app est un document de voyage ouvert sur le comptoir : une couverture aubergine, une liste de talons détachables à gauche, une double page cousue à droite.
Les guilloches sont calculées et portent une information : la forme dit quel agent, la couleur dit quelle destination, le tissage est propre au dossier.
Chaque étape franchie est un tampon encré, daté et signé ; chaque étape à venir est déjà là, en contour vide.

Fichiers de référence : `style.css` (tous les jetons en tête), `guilloche.js` (dessins), `app.js` (écrans et gestes).

## Couleurs
| Nom | Variable | Clair | Sombre (lampe UV) | Rôle |
|---|---|---|---|---|
| Couverture aubergine | `--couverture` | `#34203f` | `#130e22` | fond de la fenêtre, connexion |
| Couverture claire | `--couverture-2` | `#49315a` | `#271d3d` | onglets inactifs |
| Rose irisé | `--rose` | `#f4e0ea` | `#2c1c40` | début du papier, ligne choisie |
| Glace | `--glace` | `#e7e9f6` | `#1f1e42` | milieu du papier |
| Céladon | `--celadon` | `#d8eee6` | `#17303b` | fin du papier, onglet de page actif |
| Talon | `--talon` | `#e4e7f0` | `#1c1834` | liste de gauche |
| Zone | `--zone` | `#f3f4fa` | `#1c1834` | zone de lecture, palette, champs |
| Encre | `--encre` | `#27183a` | `#f1ecfa` | texte |
| Encre légère | `--encre-2` | `#564968` | `#bdb2d3` | texte secondaire |
| Violet tampon | `--tampon` | `#5b2378` | `#d9b8ff` | action principale, sélection, focus, tampons de l'agence |
| Carmin | `--rouge` | `#ac1135` | `#ff9db1` | retard, reste à payer, refus, écart. Rien d'autre |
| Vert de contrôle | `--vert` | `#0b604d` | `#82e9cd` | fait, payé, juste |
| Iris a, b, c | `--iris-*` | `#cf5f98` `#5568c4` `#21947b` | `#ff74c4` `#7f9dff` `#4fefcd` | guilloches seulement, jamais du texte |

Le papier est un dégradé à 112° rose, glace, céladon, sur toute la double page. Un seul dégradé par document.
Contraste calculé sur le fond le moins favorable : encre 13,1, encre légère 6,6, carmin 5,8, vert 6,0 en clair ; 11,9, 6,9, 7,0 et 9,5 en sombre. Le calcul ne compte pas les lignes de guilloche.

Destinations (`.p-*`) : France bleu, Italie vert, Turquie turquoise, Belgique ocre, Canada rose, agence violet vers vert.

## Polices (hors ligne, licence OFL, dans `polices/`)
- **Deniz Gravure** : titres, montants clés, tampons. C'est Faculty Glyphic, renommée, dont le zéro a perdu son losange intérieur pour qu'un 0 ne se lise jamais 8. Une seule graisse : jamais de faux gras, jamais sous 20 px hors tampon. Proportionnelle, sauf la première ligne du relevé.
- **Radio Canada** (300 à 700, largeur 75 à 100) : tout le reste. Chiffres à largeur fixe partout, `I` et `l` distincts. Largeur 86 % sous 1280 px.
- **Azeret Mono** : zone de lecture et saisie de la palette. Nulle part ailleurs.

Tailles : montant clé 64 ou 50, nom 42, titre de page 34, titre de liste 27, section 21, texte 15, secondaire 14 (minimum).

## Grille
- Haut 84 px : logo 80 px sur la couverture, sections en onglets de papier, date, thème, personne. Bas 56 px : zone de lecture.
- Corps : talons 340 px, double page en deux moitiés égales, onglets de pages 104 px à droite (dossier seulement). Marge de page 30 px.
- Sous 1280 px : talons 312 px (280 sur un dossier), marge 22, onglets 92, date cachée. Sous 780 px de haut : haut 72, zone 52, lignes resserrées.
- Page gauche : qui ou quoi. Page droite : où ça en est (argent, étapes, reste à faire). Chaque page défile seule ; la fenêtre ne défile jamais.
- Tout est aligné à gauche, les nombres à droite. Arrondi : 12 px aux coins extérieurs du livret, 0 à la couture, 5 px aux boutons.

## Composants
- **Talon** : date ou rosace à gauche, deux lignes de texte. Choisi : fond rose et barre violette de 5 px. Bord droit perforé.
- **Bouton** : 42 px, 50 px pour l'action de la page. Un seul bouton plein par page. Les autres : contour. Les petits gestes : lien souligné.
- **Champ** : libellé au-dessus, fond zone, trait bas de 2 px ; focus : cadre violet complet.
- **Tableau** : filets de 1 px entre les lignes, pas de colonnes ni de zébrures, en-tête 14 px sans majuscules. Dinars et euros dans deux colonnes, jamais additionnés.
- **Statut** : pastille et mot. Jamais la couleur seule.
- **Alerte** : fond carmin léger, barre carmin de 4 px, raison écrite en toutes lettres.
- **Tampon** : six formes (coin, rect, ovale, rond, hexa, arche), une par étape et toujours la même. À venir : pointillé fin. En cours : pointillé épais et lien « Tamponner ». Fait : encre, date, agent, inclinaison de 3 à 6°. Toujours un libellé lisible dessous.
- **Case à tampon** : en bas de page, contient l'action principale et l'endroit où le tampon va tomber.
- **Rosace** : lobes par agent (Amine 8, Sonia 6, Karim 4, Nadia 3). Toujours à côté du nom. Pour un nouvel agent : 5, 7 puis 10 lobes.
- **Ruban** : jauge (part tissée = fait, pointillé = reste), six mois (la hauteur au centre du maillon est le montant exact, départ à zéro), caisse (les deux moitiés ne se raccordent que si l'écart est nul ; leur décalage signale l'écart, il n'en donne pas la mesure).
- **Numéro perforé** : le numéro DV en tête de dossier, une seule fois par écran.
- **Zone de lecture** : recherche à gauche, résumé de ce qui est ouvert à droite (un clic copie). `Ctrl K` ouvre la palette qui monte du bas : saisie, ligne « ce que j'ai compris », résultats.
- **Fenêtre** : 560 px, même papier, montant en 44 px présélectionné, effet annoncé avant de valider (« il restera… »).
- **Notification** : s'imprime dans la zone de lecture, 5 s, avec « Annuler » quand c'est possible. Ne recouvre jamais le document.

## Mouvement
- Ouvrir un écran ou un autre dossier : la page droite pivote sur la couture, 380 ms. C'est le seul moment orchestré.
- Changer d'onglet ou de ligne : fondu 150 ms. Palette et fenêtre : 150 à 160 ms.
- Tampon : tombe de 1,55 à 1 en 190 ms, sans rebond visible.
- Connexion : chaque chiffre du code met une couronne en place (180 ms) ; au quatrième, le volet s'ouvre.
- Rien en boucle. L'état change tout de suite, l'animation suit : on peut taper pendant. `prefers-reduced-motion` coupe tout.

## Pour construire l'app
- Guilloches en SVG, mises en cache par motif et par taille. Ne pas redessiner le fond à chaque frappe. Pas de canvas : il a fait planter Electron dans l'outil de capture.
- Le filtre d'encrage (`#encrage`) ne sert qu'aux tampons : il coûte cher, ne pas l'appliquer à une liste.
- Les longues listes gardent la rosace simple (`finesse: 1`).

## On s'interdit
- Armoiries, emblèmes, logos d'organismes publics, ou tout ce qui ferait croire à un vrai visa ou passeport.
- Le papier crème, les dégradés sur les boutons, les cartes blanches flottantes, les ombres hors fenêtre et palette.
- Une guilloche sous un montant, ou plus marquée que celle des marges.
- Un tampon pour une action non faite, ou un tampon comme seul porteur d'une information.
- Les majuscules espacées hors tampon et zone de lecture, la police à chasse fixe hors zone de lecture, les emoji.
- Recolorer ou redessiner le logo.
