// Export Excel. Reçoit les données déjà limitées à ce que l'utilisateur a le droit de voir.
const { num, r2, clientLabel } = require('./outils.cjs');
const { procTotals, valeurPaiement } = require('./calculs.cjs');

async function exportExcel(db) {
  const ExcelJS = require('exceljs');
  const wb = new ExcelJS.Workbook();
  wb.creator = 'Deniz Voyages Gestion';
  const feuille = (nom, colonnes) => {
    const ws = wb.addWorksheet(nom);
    ws.columns = colonnes.map(([header, key, width]) => ({ header, key, width }));
    return ws;
  };
  const head = (ws) => {
    ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
    ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF123A57' } };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
  };
  const client = (id) => db.clients.find((x) => x.id === id);
  const nomClient = (id) => (id ? clientLabel(client(id)) : '');
  const nomProc = (id) => db.procedures.find((x) => x.id === id)?.nom || '';
  const nomUser = (id) => db.users.find((u) => u.id === id)?.nom || '';
  const parDate = (list) => (list || []).slice().sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
  const jourHeure = (iso) => {
    if (!iso) return '';
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  };
  const totalsFor = (clientId) => {
    const t = { DA: { du: 0, paye: 0, reste: 0 }, '€': { du: 0, paye: 0, reste: 0 } };
    for (const p of db.procedures.filter((x) => x.clientId === clientId)) {
      const r = procTotals(p, db.paiements);
      const b = t[p.devise] || t.DA;
      b.du = r2(b.du + r.du); b.paye = r2(b.paye + r.paye); b.reste = r2(b.reste + r.reste);
    }
    return t;
  };

  const wc = feuille('Clients', [
    ['N°', 'numero', 10], ['Inscription', 'dateInscription', 12], ['Nom', 'nom', 18], ['Prénom', 'prenom', 16],
    ['Naissance', 'dateNaissance', 12], ['Téléphone', 'telephone', 15], ['WhatsApp', 'whatsapp', 15],
    ['Email', 'email', 26], ['Mot de passe email', 'mdpEmail', 18], ['Comptes plateformes', 'comptes', 40],
    ['Passeport', 'passeport', 14], ['Passeport délivré le', 'passeportDelivrance', 14], ['Passeport expire le', 'passeportExpiration', 14], ['Ville / wilaya', 'ville', 14], ["Niveau d'études", 'niveauEtudes', 16],
    ['Pays visé', 'paysVise', 14], ['Procédures', 'procs', 40], ['Total DA', 'duDA', 12], ['Payé DA', 'payeDA', 12],
    ['Reste DA', 'resteDA', 12], ['Total €', 'duEUR', 10], ['Payé €', 'payeEUR', 10], ['Reste €', 'resteEUR', 10],
    ['Remarques', 'remarques', 30], ['Agent', 'agent', 14],
  ]);
  for (const c of db.clients) {
    const t = totalsFor(c.id);
    wc.addRow({
      ...c,
      comptes: (c.comptes || []).map((a) => `${a.plateforme} : ${a.identifiant} / ${a.motDePasse}`).join('\n'),
      procs: db.procedures.filter((p) => p.clientId === c.id).map((p) => `${p.nom} (${p.statut})`).join('\n'),
      duDA: t.DA.du, payeDA: t.DA.paye, resteDA: t.DA.reste,
      duEUR: t['€'].du, payeEUR: t['€'].paye, resteEUR: t['€'].reste,
      agent: nomUser(c.ownerId),
    });
  }
  head(wc);

  const wp = feuille('Procédures', [
    ['Client', 'client', 24], ['N° client', 'numero', 10], ['Procédure', 'nom', 34], ['Catégorie', 'categorie', 16],
    ['Destination', 'destination', 18],
    ['Ajoutée le', 'dateAjout', 12], ['Statut', 'statut', 18], ['Rendez-vous', 'dateRdv', 12], ['Prix', 'prix', 12],
    ['Remise', 'remise', 10], ['Total dû', 'du', 12], ['Payé', 'paye', 12], ['Reste', 'reste', 12], ['Devise', 'devise', 8],
    ['Fournisseur', 'fournisseur', 20], ['Coût fournisseur', 'coutFournisseur', 14], ['Payé au fournisseur', 'payeFourn', 14],
    ['Reste fournisseur', 'resteFourn', 14], ['Payer fournisseur avant', 'fournisseurAvant', 14],
    ['Marge', 'marge', 12], ['Départ', 'dateDepart', 12], ['Retour', 'dateRetour', 12],
    ['Voyageurs', 'nbVoyageurs', 10], ['Accompagnants', 'accompagnants', 34], ['À annuler avant', 'annulerAvant', 16],
    ['Centre visa', 'centreVisa', 16], ['N° dossier visa', 'numeroVisa', 18], ['Résultat visa', 'resultatVisa', 12],
    ['PNR', 'pnr', 10], ['Compagnie', 'compagnie', 16], ['Vol', 'vol', 12], ['N° de billet', 'numeroBillet', 16],
    ['Émettre avant', 'limiteEmissionTxt', 16], ['Émis le', 'emisLe', 12], ['Notes', 'notes', 30],
  ]);
  for (const p of db.procedures) {
    const c = client(p.clientId);
    const t = procTotals(p, db.paiements);
    const sansCout = p.coutFournisseur === '' || p.coutFournisseur == null;
    const payeFourn = r2((p.reglementsFournisseur || []).reduce((s, x) => s + num(x.montant), 0));
    wp.addRow({ ...p, ...t, client: clientLabel(c), numero: c?.numero, marge: sansCout || p.statut === 'Annulé' ? '' : r2(t.du - num(p.coutFournisseur)), annulerAvant: (p.annulerAvant || '').replace('T', ' '), limiteEmissionTxt: (p.limiteEmission || '').replace('T', ' '),
      payeFourn: payeFourn || '', resteFourn: sansCout ? '' : p.statut === 'Annulé' ? 0 : Math.max(0, r2(num(p.coutFournisseur) - payeFourn)),
      accompagnants: (p.voyageurs || []).map((v) => `${[v.nom, v.prenom].filter(Boolean).join(' ')}${v.lien ? ` (${v.lien})` : ''}`).join('\n'),
      centreVisa: p.visa?.centre || '', numeroVisa: p.visa?.numero || '', resultatVisa: { accepte: 'Accepté', refuse: 'Refusé' }[p.visa?.resultat] || '' });
  }
  head(wp);

  const wf = feuille('Règlements fournisseurs', [
    ['Date', 'date', 12], ['Fournisseur', 'fournisseur', 22], ['Client', 'client', 24], ['Procédure', 'proc', 34],
    ['Montant', 'montant', 12], ['Devise', 'devise', 8], ['Mode', 'mode', 14], ['Saisi par', 'par', 14], ['Note', 'note', 30],
  ]);
  for (const p of db.procedures) {
    for (const r of p.reglementsFournisseur || []) wf.addRow({ ...r, fournisseur: p.fournisseur, client: nomClient(p.clientId), proc: p.nom, devise: p.devise });
  }
  head(wf);

  const wr = feuille('Retraits de caisse', [
    ['Date', 'date', 12], ['Pris par', 'qui', 18], ['Montant', 'montant', 12], ['Devise', 'devise', 8], ['Mode', 'mode', 14],
    ['Note', 'note', 34], ['Saisi par', 'createdBy', 14],
  ]);
  for (const r of parDate(db.retraits)) wr.addRow({ ...r, qui: nomUser(r.userId) });
  head(wr);

  const wd = feuille('Dépenses', [
    ['Date', 'date', 12], ['Libellé', 'libelle', 30], ['Catégorie', 'categorie', 20], ['Montant', 'montant', 12], ['Devise', 'devise', 8],
    ['Mode', 'mode', 14], ['Payée par', 'qui', 14], ['Note', 'note', 34], ['Saisi par', 'createdBy', 14],
  ]);
  for (const r of parDate(db.depenses)) wd.addRow({ ...r, qui: nomUser(r.userId) });
  head(wd);

  // « Montant » suit la règle de calcul (annulé = 0, remboursement en négatif) : la somme de la colonne est juste.
  const wv = feuille('Versements', [
    ['Reçu', 'recu', 14], ['Date', 'date', 12], ['Type', 'typeTxt', 16], ['Client', 'client', 24], ['Procédure', 'proc', 34],
    ['Montant', 'valeur', 12], ['Devise', 'devise', 8], ['Mode', 'mode', 14], ['Montant du reçu', 'montant', 14],
    ['Annulé le', 'annuleLe', 16], ['Motif', 'motif', 30], ['Saisi par', 'createdBy', 14], ['Note', 'note', 30],
  ]);
  for (const v of db.paiements) {
    wv.addRow({ ...v, valeur: valeurPaiement(v), typeTxt: v.type === 'remboursement' ? 'Remboursement' : 'Versement',
      annuleLe: jourHeure(v.annule?.le), motif: v.annule?.motif || '', client: nomClient(v.clientId), proc: nomProc(v.procedureId) });
  }
  head(wv);

  const wk = feuille('Clôtures', [
    ['Date', 'date', 12], ['Compte', 'qui', 14], ['Mode', 'mode', 18], ['Devise', 'devise', 8], ['Fond de caisse', 'fond', 12],
    ['Encaissé', 'encaisse', 12], ['Remboursé', 'rembourse', 12], ['Fournisseurs', 'fournisseurs', 12], ['Retraits', 'retraits', 12], ['Dépenses', 'depenses', 12],
    ['Attendu (fond compris)', 'attenduFond', 16], ['Compté', 'compte', 12], ['Écart', 'ecart', 10], ['Note', 'note', 30], ['Clôturé par', 'par', 14],
  ]);
  for (const c of parDate(db.clotures)) {
    for (const l of c.lignes) wk.addRow({ ...l, date: c.date, qui: nomUser(c.userId), attenduFond: r2(l.attendu + num(l.fond)), note: c.note, par: c.updatedBy || c.createdBy });
  }
  head(wk);

  const wa = feuille('Candidatures', [
    ['Client', 'client', 24], ['École', 'ecole', 30], ['Formation', 'formation', 30], ['Pays', 'pays', 14], ['Ville', 'ville', 14],
    ['Date limite', 'dateLimite', 12], ['Statut', 'statut', 16], ['Réponse le', 'dateReponse', 12], ['Procédure', 'proc', 30], ['Note', 'note', 34], ['Saisi par', 'createdBy', 14],
  ]);
  for (const a of (db.candidatures || [])) wa.addRow({ ...a, client: nomClient(a.clientId), proc: nomProc(a.procedureId) });
  head(wa);

  // Une tâche peut viser un client d'un autre agent (donnée par l'administrateur) : son nom n'apparaît alors pas.
  const wt = feuille('Tâches', [
    ['Date', 'date', 12], ['Heure', 'heure', 8], ['Tâche', 'titre', 40], ['Client', 'client', 24], ['Procédure', 'proc', 30],
    ['Pour', 'qui', 14], ['Faite', 'faitTxt', 8], ['Faite le', 'faitLeTxt', 16], ['Faite par', 'faitPar', 14], ['Note', 'note', 34], ['Donnée par', 'createdBy', 14],
  ]);
  for (const t of parDate(db.taches)) {
    wt.addRow({ ...t, client: client(t.clientId) ? nomClient(t.clientId) : '', proc: nomProc(t.procedureId), qui: nomUser(t.userId), faitTxt: t.fait ? 'Oui' : 'Non', faitLeTxt: jourHeure(t.faitLe) });
  }
  head(wt);

  const wi = feuille('Liste d\'attente', [
    ['Offre', 'offre', 30], ['Période', 'periode', 20], ['État', 'etat', 12], ['Rang', 'rang', 8], ['Places cumulées', 'cumul', 14], ['Places', 'places', 8],
    ['Nom', 'qui', 26], ['Téléphone', 'tel', 16], ['Personnes', 'personnes', 10], ['Inscrit le', 'date', 12], ['Agent', 'agent', 14],
    ['Réponse', 'reponseTxt', 14], ['Rappeler le', 'rappelerLe', 12], ['Rappels', 'nbRappels', 10], ['Procédure', 'proc', 30], ['Note', 'note', 34],
  ]);
  for (const o of db.offres || []) {
    const siens = (db.inscriptions || []).filter((i) => i.offreId === o.id).sort((a, b) => a.date.localeCompare(b.date) || String(a.createdAt).localeCompare(String(b.createdAt)));
    for (const i of siens) {
      const c = i.clientId ? client(i.clientId) : i;
      wi.addRow({ ...i, offre: o.nom, periode: o.periode, etat: { attente: 'En attente', disponible: 'Disponible', fermee: 'Fermée' }[o.etat], places: o.places,
        qui: clientLabel(c), tel: c?.telephone || c?.whatsapp || '', agent: nomUser(i.userId), nbRappels: (i.rappels || []).length, proc: nomProc(i.procedureId),
        reponseTxt: { interesse: 'Intéressé', injoignable: 'Injoignable', refuse: 'Refusé' }[i.reponse] || '' });
    }
  }
  head(wi);

  const ws = feuille('Services', [
    ['Catégorie', 'categorie', 18], ['Service', 'nom', 40], ['Prix', 'prix', 12], ['Devise', 'devise', 8],
    ['Détails', 'details', 50], ['Actif', 'actifTxt', 8], ['Catalogue de', 'owner', 14],
  ]);
  for (const s of db.services) ws.addRow({ ...s, prix: s.prixLibre ? 'Prix libre' : s.prix, actifTxt: s.actif === false ? 'Non' : 'Oui', owner: nomUser(s.ownerId) });
  head(ws);

  return wb.xlsx.writeBuffer();
}

module.exports = { exportExcel };
