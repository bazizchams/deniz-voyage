# Construire un écran de la 2.0 (design « Visa »)

À lire avec `apercu/v2/visa/DIRECTION.md` (règles du design, font foi), les captures de `apercu/v2/visa/captures/`
et `docs/v2/CAHIER-TECHNIQUE.md` (données, routes). La 1.4 complète est dans `archives/v1.4.0/src/` : reprendre sa logique
et **ne perdre aucune fonction**, mais pas son apparence ni ses classes CSS.

## Règles du chantier
- Ne jamais toucher à l'application installée, au port 5170 ni à `%APPDATA%\Deniz Voyages Gestion`. Un vrai serveur tourne sur 5170 sur CE PC.
- Serveur de test partagé et interface déjà lancés par le chef : API 5195, interface http://localhost:5173 (recharge tout seul). Comptes Amine (admin), Sonia, Karim, Nadia, PIN 1234.
  Ne pas les arrêter. Ce serveur est partagé : on peut y ajouter et modifier, mais pas supprimer les données des autres ni restaurer une sauvegarde.
- Ce PC a peu de mémoire : jamais de serveur ou de Vite supplémentaire sans nécessité, une capture à la fois (le script fait la queue tout seul).
- N'écrire que dans ses propres fichiers. `visa.jsx`, `ui.jsx`, `app.css`, `visa.css`, `App.jsx`, `store.jsx`, `calc.js`, `journee.js` et le serveur sont communs :
  n'y corriger qu'un vrai bug bloquant, par un changement minimal, et le dire dans le rapport. Aucune nouvelle dépendance npm.
- Modifier les fichiers avec les outils Edit et Write (UTF-8 sans BOM), pas avec PowerShell. Pas de sous-agents. Rien ne s'ouvre sur le bureau de l'utilisateur.
- Données fictives. Aucun logo d'organisme public.

## Vérifier
`npx electron scripts/v2-capture.cjs <dossier de sortie dans %TEMP%> [--qui=Sonia] [--js=fichier.js] route route@dark route@1100x700`
(dans `deniz-app`, hors bac à sable : `dangerouslyDisableSandbox`). Le script signale débordements, textes coupés et erreurs ; avec `--js` il joue des clics et des saisies
(`await clic('Encaisser')`, `await saisir('.fenetre input', '5000')`). **Regarder les images** avec Read et corriger, au minimum : 1440×900 clair, sombre, 1100×700, une vue agent,
un cas vide et un cas chargé. Jouer chaque action importante en vrai, puis vérifier le résultat par l'API.

## Structure d'un écran
Chaque écran reçoit `route` (morceaux de l'adresse après la section : `#/clients/ID/argent` → `['ID', 'argent']`) et `nouveauClient(initial)`. On navigue avec `go('clients/ID/argent')` : l'état d'un écran qui mérite
d'être retrouvé (élément choisi, onglet) est dans l'adresse.

```jsx
<Document ecran="caisse" cle={agent.id} pays="agence"
  ligne={['CAISSE', 'SONIA', '191226']} copie="texte utile copié au clic"
  talons={<><TalonsTete titre="Caisse" sous="Samedi 19 décembre" action={<button className="lien">…</button>} /><Talons label="Comptes">…</Talons></>}
  gauche={…} droite={…} onglets={[{ id, nom, sous, ton: 'rouge' }]} onglet={id} onOnglet={(id) => go(`caisse/${id}`)} />
```
- Page gauche : qui ou quoi. Page droite : où ça en est. `large={…}` à la place de gauche et droite pour un tableau qui a besoin de toute la largeur. Les onglets (5 au plus) ont leur place au bord droit, 104 px.
- `cle` change quand on ouvre un autre document : la page pivote. Ne pas y mettre une valeur qui change à chaque frappe ou à chaque rechargement.
- Composants dans `components/visa.jsx` : `Document, TalonsTete, Talons, TalonGroupe, Talon, TitrePage, Section, Fiche, Alerte, Statut, Rosace, Sceau, RosaceClient, paysClient, Perfore, Tampon, dateTampon, CaseTampon, Jauge, Maillons, Raccord`.
- Dans `components/ui.jsx` : `Modal` (fenêtre, `wide`), `Field` (`label, hint, error`), `Choix`, `Case`, `Confirm`, `Menu`, `StatusBadge`, `PayBadge`, `Totals`, `CopyButton`, `copier`, `Secret`, `Empty`, `ICON` (icônes lucide-react).
- Classes utiles (`visa.css`, `app.css`) : `bouton` (`plein`, `grand`, `petit`, `danger`), `bouton-icone`, `lien`, `actions`, `champ`, `recherche`, `filtres` (boutons `aria-pressed`), `modes`, `case`, `grille-2`, `grille-3`, `sur-2`, `sur-tout`, `bloc`,
  `table` (`lignes` = cliquables ; `g` et `texte` pour aligner à gauche), `table-defile`, `releve`, `mvt`, `fiche`, `cle` (montant en grand dans `.argent`), `second`, `rouge`, `vert`, `ambre`, `nb`, `filet`.
- CSS propre à une équipe : un fichier `src/css/<équipe>.css` importé par l'écran, avec les variables de couleur (jamais de couleur en dur) et des classes préfixées.
- Un seul bouton `plein` par page. Texte 15 px, jamais moins de 14. Cibles de 40 px environ. Pas de majuscules espacées hors tampon, pas d'emoji, pas de tiret long, pas de ligne de points médians dans l'interface.
- Textes : français simple, verbes clairs (« Encaisser », « Fermer la caisse »), une erreur dit quoi faire, une liste vide dit par quoi commencer.
- Longues listes (500 clients) : rosace `finesse={1}`, et n'afficher que les 60 premiers avec « Afficher plus » ou un chargement au défilement.

## Données
- `useData()` : `data` (tout ce que le compte peut voir), `user`, `scope`, `create(col, corps)`, `update(col, id, corps, avant)`, `remove(col, id)`, `envoyer(() => post('paiements/ID/annuler', { motif }))`, `saveSettings`, `reload`. `useView()` : les mêmes données limitées à la vue choisie par l'admin. Les écrans utilisent `useView()` ; les listes de comptes et les catalogues viennent de `data`.
- `avant` = la fiche à l'ouverture de la fenêtre (gardée dans un `useState`, pas la version rafraîchie). N'envoyer que les champs réellement changés quand c'est possible. En cas de conflit, le message du serveur s'affiche tout seul dans la fenêtre ; `err.conflit` donne le détail.
- `const run = useAction()` : `await run(() => create(…), 'Client ajouté')` affiche le succès ou l'erreur et renvoie `null` en cas d'échec. `useToast()` pour un message seul, avec `{ annuler: () => … }` quand un retour en arrière est possible.
- Les données se rechargent toutes les 4 s si un collègue a changé quelque chose : ne jamais perdre une saisie en cours, ni la position dans une liste.
- Argent : `money(n, devise)` ; dinars et euros toujours séparés. Reçus : `valeurPaiement(v)` partout (annulé = 0, remboursement = négatif). Mettre `data-id={x.id}` sur les lignes (elles s'allument quand elles changent).
- Droits : `isAdmin(user)`. Un agent ne modifie ou n'annule un versement, un retrait ou une dépense que pendant 24 h : proposer l'action seulement si elle est possible, et laisser le serveur décider.
- Electron : `window.deniz?.…` peut manquer (navigateur, poste resté en 1.4). Toujours un repli.

## Fenêtres partagées (équipe Fenêtres), une par fichier dans `components/`
| Fichier | Export et propriétés |
|---|---|
| `ClientForm.jsx` | `ClientForm { client?, initial?, onClose, onSaved(client) }` |
| `ProcedureForm.jsx` | `ProcedureForm { client, procedure?, onClose, onSaved(procedure) }` |
| `PaymentForm.jsx` | `PaymentForm { client, procedureId?, paiement?, onClose }` ; `AnnulerRecu { paiement, onClose }` ; `Rembourser { paiement, client, onClose }` |
| `SupplierForm.jsx` | `SupplierForm { proc, client, onClose }` (coût, date limite, règlements) |
| `VoyageurForm.jsx` | `VoyageurForm { proc, client, voyageur?, onClose }` |
| `VisaForm.jsx` | `VisaForm { proc, client, onClose }` (centre, numéro, dates, résultat) |
| `CandidatureForm.jsx` | `CandidatureForm { client, candidature?, onClose }` |
| `TacheForm.jsx` | `TacheForm { tache?, initial?, onClose }` (`initial` : `{ clientId, procedureId, date }`) |
| `WhatsApp.jsx` | `WhatsApp { client?, proc?, inscription?, offre?, modele?, onClose, onEnvoye? }` |
| `../lib/pdf.js` | `receiptHtml`, `devisHtml`, `checklistHtml`, `clotureHtml`, `rangerPdf({ html, nom, dossier })` → range sans fenêtre et renvoie le chemin, `imprimer(html)`. |
