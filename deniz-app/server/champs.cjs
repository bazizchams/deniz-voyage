// Champs acceptés pour chaque collection, et leur vérification.
const crypto = require('crypto');
const { today, isObj, uid, num, str, r2, httpError, nombre, jourOk, phoneKey } = require('./outils.cjs');

const STATUTS_CANDIDATURE = ['À préparer', 'Envoyée', 'Admis', 'Liste d\'attente', 'Refusé', 'Acompte payé'];
const CATEGORIES_DEPENSE = ['Loyer', 'Salaires', 'Publicité', 'Internet et téléphone', 'Électricité et eau', 'Fournitures', 'Transport', 'Impôts et taxes', 'Autre'];
const ETATS_OFFRE = ['attente', 'disponible', 'fermee'];
const REPONSES = ['interesse', 'injoignable', 'refuse'];
const VISA_DATES = ['rdv', 'biometrie', 'depot', 'decision', 'rendu'];

const FIELDS = {
  clients: ['dateInscription', 'nom', 'prenom', 'dateNaissance', 'telephone', 'whatsapp', 'email', 'mdpEmail',
    'passeport', 'passeportDelivrance', 'passeportExpiration', 'nationalite', 'sexe', 'ville', 'niveauEtudes', 'paysVise', 'remarques', 'comptes', 'ownerId', 'dernierContact', 'relanceApres', 'archive'],
  procedures: ['clientId', 'serviceId', 'nom', 'categorie', 'prix', 'devise', 'remise', 'statut', 'dateAjout',
    'dateRdv', 'notes', 'coutFournisseur', 'dateDepart', 'dateRetour', 'nbVoyageurs', 'annulerAvant', 'annulerNote', 'annulationEtat', 'checklist',
    'fournisseur', 'fournisseurAvant', 'reglementsFournisseur', 'pnr', 'compagnie', 'vol', 'numeroBillet', 'limiteEmission', 'emisLe',
    'destination', 'voyageurs', 'visa'],
  paiements: ['procedureId', 'montant', 'date', 'mode', 'note'],
  // Argent qu'un membre de l'équipe prend pour lui dans la caisse (avance, salaire, dépense personnelle).
  retraits: ['userId', 'montant', 'devise', 'date', 'mode', 'note'],
  services: ['categorie', 'nom', 'prix', 'devise', 'details', 'actif', 'ordre', 'prixLibre', 'ownerId', 'checklist', 'avecFournisseur', 'fournisseurDefaut'],
  users: ['nom', 'pin', 'actif', 'role', 'catalogue'],
  candidatures: ['clientId', 'procedureId', 'ecole', 'formation', 'pays', 'ville', 'dateLimite', 'statut', 'dateReponse', 'note'],
  taches: ['titre', 'date', 'heure', 'clientId', 'procedureId', 'userId', 'fait', 'note'],
  depenses: ['libelle', 'categorie', 'montant', 'devise', 'date', 'mode', 'note', 'userId', 'recurrenteId'],
  recurrentes: ['libelle', 'categorie', 'montant', 'devise', 'jour', 'mode', 'actif'],
  pieces: ['nom', 'procedureId'],
  offres: ['nom', 'description', 'periode', 'dateEstimee', 'serviceId', 'prix', 'devise', 'places', 'etat'],
  inscriptions: ['offreId', 'clientId', 'nom', 'prenom', 'telephone', 'personnes', 'date', 'note', 'reponse', 'rappelerLe', 'userId'],
};

function pick(col, body) {
  if (!isObj(body)) throw httpError(400, 'Les données envoyées ne sont pas valides.');
  const out = {};
  for (const k of FIELDS[col]) if (k in body) out[k] = body[k];
  return out;
}

function hashPin(pin, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(pin), salt, 32).toString('hex');
  return { salt, hash };
}
function checkPin(pin, user) {
  const { hash } = hashPin(pin, user.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.pinHash, 'hex'));
}

const textes = (o, tailles) => { for (const [k, n] of Object.entries(tailles)) if (k in o) o[k] = str(o[k]).slice(0, n); };
const dates = (o, champs, message) => { for (const k of champs) if (k in o) { o[k] = str(o[k]); if (o[k] && !jourOk(o[k])) throw httpError(400, message); } };
const devise = (o) => { if ('devise' in o && !['DA', '€'].includes(o.devise)) throw httpError(400, 'La devise doit être DA ou €.'); };
const checklist = (v) => (Array.isArray(v) ? v : []).filter(isObj).slice(0, 80)
  .map((x) => ({ label: str(x.label).slice(0, 200), fait: !!x.fait, le: x.fait ? str(x.le).slice(0, 30) || today() : '' }))
  .filter((x) => x.label);

// Accompagnants d'un voyage. Le client lui-même n'est pas dans la liste.
function nettoyerVoyageurs(liste) {
  if (liste != null && !Array.isArray(liste)) throw httpError(400, 'La liste des accompagnants n\'est pas valide.');
  if ((liste || []).length > 40) throw httpError(400, '40 accompagnants au maximum par procédure. Créez une deuxième procédure pour les autres.');
  const vus = new Set();
  return (liste || []).filter(isObj).map((x) => {
    const v = { id: str(x.id).slice(0, 32) };
    for (const [k, n] of Object.entries({ nom: 80, prenom: 80, lien: 60, dateNaissance: 10, nationalite: 60, passeport: 40, passeportDelivrance: 10, passeportExpiration: 10 })) v[k] = str(x[k]).slice(0, n);
    v.nom = v.nom.toUpperCase();
    v.documents = checklist(x.documents);
    if (!v.id || vus.has(v.id)) v.id = uid();
    vus.add(v.id);
    return v;
  }).filter((v) => {
    // Ligne ajoutée puis laissée vide : ignorée.
    if (!['nom', 'prenom', 'lien', 'dateNaissance', 'nationalite', 'passeport', 'passeportDelivrance', 'passeportExpiration'].some((k) => v[k])) return false;
    if (!v.nom && !v.prenom) throw httpError(400, 'Indiquez au moins le nom ou le prénom de chaque accompagnant.');
    const qui = [v.prenom, v.nom].filter(Boolean).join(' ');
    for (const k of ['dateNaissance', 'passeportDelivrance', 'passeportExpiration']) if (v[k] && !jourOk(v[k])) throw httpError(400, `Une des dates de ${qui} n'est pas valide.`);
    if (v.passeportDelivrance && v.passeportExpiration && v.passeportExpiration <= v.passeportDelivrance) {
      throw httpError(400, `La date d'expiration du passeport de ${qui} doit être après sa date de délivrance.`);
    }
    return true;
  });
}

function nettoyerVisa(v) {
  if (v == null || v === '') return null;
  if (!isObj(v)) throw httpError(400, 'Les informations du visa ne sont pas valides.');
  const out = { centre: str(v.centre).slice(0, 80), numero: str(v.numero).slice(0, 60), dates: {}, resultat: str(v.resultat) };
  for (const k of VISA_DATES) {
    out.dates[k] = str(isObj(v.dates) ? v.dates[k] : '');
    if (out.dates[k] && !jourOk(out.dates[k])) throw httpError(400, 'Une des dates du visa n\'est pas valide.');
  }
  if (!['', 'accepte', 'refuse'].includes(out.resultat)) throw httpError(400, 'Le résultat du visa doit être accepté ou refusé.');
  return out;
}

function clean(col, o, existing) {
  if (col === 'clients') {
    for (const k of Object.keys(o)) if (k !== 'comptes' && k !== 'archive') o[k] = str(o[k]);
    if ('archive' in o) o.archive = o.archive === true || o.archive === 'true';
    if ('sexe' in o && !['', 'M', 'F'].includes(o.sexe)) o.sexe = '';
    if ('nom' in o) o.nom = o.nom.toUpperCase();
    if ('comptes' in o) {
      o.comptes = (Array.isArray(o.comptes) ? o.comptes : [])
        .filter(isObj)
        .map((c) => ({ plateforme: str(c.plateforme), identifiant: str(c.identifiant), motDePasse: str(c.motDePasse) }))
        .filter((c) => c.plateforme || c.identifiant || c.motDePasse);
    }
    const merged = { ...existing, ...o };
    if (!merged.nom && !merged.prenom) throw httpError(400, 'Indiquez au moins le nom ou le prénom du client.');
    for (const k of ['passeportDelivrance', 'passeportExpiration', 'dateNaissance', 'dateInscription', 'dernierContact', 'relanceApres']) {
      if (o[k] && !/^\d{4}-\d{2}-\d{2}$/.test(o[k])) throw httpError(400, 'Une des dates du client n\'est pas valide.');
    }
    if (merged.passeportDelivrance && merged.passeportExpiration && merged.passeportExpiration <= merged.passeportDelivrance) {
      throw httpError(400, 'La date d\'expiration du passeport doit être après sa date de délivrance.');
    }
  }
  if (col === 'procedures') {
    if ('prix' in o) o.prix = num(o.prix);
    if ('remise' in o) o.remise = num(o.remise);
    for (const k of ['nom', 'categorie', 'statut', 'dateAjout', 'dateRdv', 'notes', 'devise', 'dateDepart', 'dateRetour', 'annulerAvant', 'annulerNote', 'annulationEtat']) if (k in o) o[k] = str(o[k]);
    devise(o);
    if ((o.prix ?? 0) < 0 || (o.remise ?? 0) < 0) throw httpError(400, 'Le prix et la remise ne peuvent pas être négatifs.');
    if ('coutFournisseur' in o) o.coutFournisseur = str(o.coutFournisseur) === '' ? '' : num(o.coutFournisseur);
    if ((o.coutFournisseur || 0) < 0) throw httpError(400, 'Le coût fournisseur ne peut pas être négatif.');
    textes(o, { fournisseur: 120, pnr: 80, compagnie: 80, vol: 80, numeroBillet: 80, destination: 80 });
    if ('pnr' in o) o.pnr = o.pnr.toUpperCase();
    for (const k of ['limiteEmission', 'emisLe']) if (k in o) o[k] = str(o[k]);
    if (o.limiteEmission && !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(o.limiteEmission)) throw httpError(400, 'La date limite d\'émission du billet n\'est pas valide.');
    if (o.emisLe && !/^\d{4}-\d{2}-\d{2}$/.test(o.emisLe)) throw httpError(400, 'La date d\'émission du billet n\'est pas valide.');
    if ('fournisseurAvant' in o) {
      o.fournisseurAvant = str(o.fournisseurAvant);
      if (o.fournisseurAvant && !/^\d{4}-\d{2}-\d{2}$/.test(o.fournisseurAvant)) throw httpError(400, 'La date limite de paiement du fournisseur n\'est pas valide.');
    }
    if ('reglementsFournisseur' in o) {
      o.reglementsFournisseur = (Array.isArray(o.reglementsFournisseur) ? o.reglementsFournisseur : []).filter(isObj).slice(0, 100).map((x) => {
        const r = { id: str(x.id) || uid(), montant: num(x.montant), date: str(x.date) || today(), mode: str(x.mode).slice(0, 60), note: str(x.note).slice(0, 300), par: str(x.par).slice(0, 60) };
        if (!(r.montant > 0)) throw httpError(400, 'Le montant d\'un règlement au fournisseur doit être supérieur à 0.');
        if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) throw httpError(400, 'La date d\'un règlement au fournisseur n\'est pas valide.');
        return r;
      });
    }
    if ('checklist' in o) o.checklist = checklist(o.checklist);
    if ('nbVoyageurs' in o) o.nbVoyageurs = str(o.nbVoyageurs) === '' ? '' : Math.max(1, Math.round(num(o.nbVoyageurs)));
    if ('voyageurs' in o) o.voyageurs = nettoyerVoyageurs(o.voyageurs);
    // Le nombre de voyageurs ne descend jamais sous le client + ses accompagnants.
    if ('voyageurs' in o || 'nbVoyageurs' in o) {
      const acc = (o.voyageurs || existing.voyageurs || []).length;
      const nb = 'nbVoyageurs' in o ? o.nbVoyageurs : existing.nbVoyageurs;
      if (acc && num(nb) < 1 + acc) o.nbVoyageurs = 1 + acc;
    }
    if ('visa' in o) o.visa = nettoyerVisa(o.visa);
    if ('annulationEtat' in o && !['', 'annule', 'garde'].includes(o.annulationEtat)) throw httpError(400, 'État d\'annulation inconnu.');
    if (o.annulerAvant && !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(o.annulerAvant)) throw httpError(400, 'La date limite d\'annulation n\'est pas valide.');
  }
  if (col === 'paiements') {
    if ('montant' in o || !existing.id) o.montant = num(o.montant);
    if (o.montant <= 0) throw httpError(400, 'Le montant du versement doit être supérieur à 0.');
    for (const k of ['date', 'mode', 'note']) if (k in o) o[k] = str(o[k]);
    if (o.date && !/^\d{4}-\d{2}-\d{2}$/.test(o.date)) throw httpError(400, 'La date du versement n\'est pas valide.');
  }
  if (col === 'retraits') {
    if ('montant' in o || !existing.id) o.montant = num(o.montant);
    if (o.montant <= 0) throw httpError(400, 'Le montant retiré doit être supérieur à 0.');
    for (const k of ['userId', 'devise', 'date', 'mode', 'note']) if (k in o) o[k] = str(o[k]);
    if ('note' in o) o.note = o.note.slice(0, 300);
    devise(o);
    if (o.date && !/^\d{4}-\d{2}-\d{2}$/.test(o.date)) throw httpError(400, 'La date du retrait n\'est pas valide.');
  }
  if (col === 'services') {
    if ('prix' in o) o.prix = num(o.prix);
    if ('prixLibre' in o) o.prixLibre = !!o.prixLibre;
    if ('avecFournisseur' in o) o.avecFournisseur = !!o.avecFournisseur;
    if ('fournisseurDefaut' in o) o.fournisseurDefaut = str(o.fournisseurDefaut).slice(0, 120);
    if ('checklist' in o) o.checklist = (Array.isArray(o.checklist) ? o.checklist : []).map((x) => str(typeof x === 'string' ? x : x?.label).slice(0, 200)).filter(Boolean).slice(0, 80);
    if (o.prixLibre) o.prix = 0;
    for (const k of ['categorie', 'nom', 'details', 'devise']) if (k in o) o[k] = str(o[k]);
    devise(o);
    if ('actif' in o) o.actif = !!o.actif;
    const merged = { ...existing, ...o };
    if (!merged.nom) throw httpError(400, 'Le nom du service est obligatoire.');
  }
  if (col === 'users') {
    if ('nom' in o) o.nom = str(o.nom);
    if ('role' in o && !['admin', 'agent'].includes(o.role)) throw httpError(400, 'Rôle inconnu.');
    if ('catalogue' in o) o.catalogue = str(o.catalogue);
    if ('actif' in o) o.actif = !!o.actif;
    if ('pin' in o) {
      const pin = str(o.pin);
      delete o.pin;
      if (pin) {
        if (!/^\d{4,8}$/.test(pin)) throw httpError(400, 'Le code PIN doit contenir de 4 à 8 chiffres.');
        const { salt, hash } = hashPin(pin);
        o.salt = salt;
        o.pinHash = hash;
      }
    }
    const merged = { ...existing, ...o };
    if (!merged.nom) throw httpError(400, "Indiquez le prénom de l'utilisateur.");
    if (!merged.pinHash) throw httpError(400, 'Choisissez un code PIN.');
  }
  if (col === 'candidatures') {
    textes(o, { clientId: 40, procedureId: 40, ecole: 160, formation: 160, pays: 80, ville: 80, statut: 40, note: 2000 });
    dates(o, ['dateLimite', 'dateReponse'], 'Une des dates de la candidature n\'est pas valide.');
    if ('statut' in o && !STATUTS_CANDIDATURE.includes(o.statut)) throw httpError(400, `Le statut d'une candidature doit être : ${STATUTS_CANDIDATURE.join(', ')}.`);
    if (!{ ...existing, ...o }.ecole) throw httpError(400, 'Indiquez l\'école ou l\'université.');
  }
  if (col === 'taches') {
    textes(o, { titre: 200, heure: 5, clientId: 40, procedureId: 40, userId: 40, note: 2000 });
    dates(o, ['date'], 'La date de la tâche n\'est pas valide.');
    if (o.heure && !/^([01]\d|2[0-3]):[0-5]\d$/.test(o.heure)) throw httpError(400, 'L\'heure de la tâche n\'est pas valide (exemple : 14:30).');
    if ('fait' in o) o.fait = o.fait === true || o.fait === 'true';
    if (!{ ...existing, ...o }.titre) throw httpError(400, 'Écrivez ce qu\'il faut faire.');
  }
  if (col === 'depenses' || col === 'recurrentes') {
    if ('montant' in o || !existing.id) o.montant = r2(num(o.montant));
    if (o.montant <= 0) throw httpError(400, 'Le montant de la dépense doit être supérieur à 0.');
    textes(o, { libelle: 160, categorie: 40, devise: 4, mode: 60, note: 1000, userId: 40, recurrenteId: 40 });
    devise(o);
    dates(o, ['date'], 'La date de la dépense n\'est pas valide.');
    if ('categorie' in o && !CATEGORIES_DEPENSE.includes(o.categorie)) throw httpError(400, `Choisissez une catégorie : ${CATEGORIES_DEPENSE.join(', ')}.`);
    if ('actif' in o) o.actif = !(o.actif === false || o.actif === 'false');
    if ('jour' in o || (col === 'recurrentes' && !existing.id)) {
      o.jour = num(o.jour);
      if (!Number.isInteger(o.jour) || o.jour < 1 || o.jour > 31) throw httpError(400, 'Le jour du mois doit être entre 1 et 31.');
    }
    if (!{ ...existing, ...o }.libelle) throw httpError(400, 'Indiquez à quoi correspond cette dépense.');
  }
  if (col === 'offres') {
    textes(o, { nom: 160, description: 2000, periode: 120, serviceId: 40 });
    dates(o, ['dateEstimee'], 'La date estimée n\'est pas valide.');
    devise(o);
    for (const [k, quoi] of [['prix', 'Le prix'], ['places', 'Le nombre de places']]) {
      if (!(k in o)) continue;
      if (o[k] == null || str(o[k]) === '') { o[k] = ''; continue; }
      o[k] = nombre(o[k], `${quoi} n'est pas un nombre valide.`);
      if (!(o[k] > 0) || (k === 'places' && !Number.isInteger(o[k]))) throw httpError(400, `${quoi} doit être ${k === 'places' ? 'un nombre entier ' : ''}supérieur à 0, ou vide.`);
    }
    if ('etat' in o && !ETATS_OFFRE.includes(o.etat)) throw httpError(400, 'Une offre est en attente, disponible ou fermée.');
    if (!{ ...existing, ...o }.nom) throw httpError(400, 'Donnez un nom à l\'offre.');
  }
  if (col === 'inscriptions') {
    textes(o, { offreId: 40, clientId: 40, nom: 80, prenom: 80, telephone: 40, note: 2000, reponse: 20, userId: 40 });
    if ('nom' in o) o.nom = o.nom.toUpperCase();
    dates(o, ['date', 'rappelerLe'], 'Une des dates de l\'inscription n\'est pas valide.');
    if ('reponse' in o && !['', ...REPONSES].includes(o.reponse)) throw httpError(400, 'La réponse doit être : intéressé, injoignable ou refusé.');
    if ('personnes' in o || !existing.id) {
      o.personnes = o.personnes == null || str(o.personnes) === '' ? 1 : nombre(o.personnes, 'Le nombre de personnes n\'est pas valide.');
      if (!Number.isInteger(o.personnes) || o.personnes < 1 || o.personnes > 999) throw httpError(400, 'Indiquez au moins 1 personne.');
    }
    const m = { ...existing, ...o };
    if (m.clientId) { o.nom = ''; o.prenom = ''; o.telephone = ''; } // lus dans la fiche du client
    else if (!m.nom || phoneKey(m.telephone).length < 8) throw httpError(400, 'Indiquez le nom et un numéro de téléphone complet.');
  }
  if (col === 'pieces') textes(o, { procedureId: 40 }); // le nom est vérifié avec le type du fichier
  return o;
}

module.exports = { REPONSES, FIELDS, STATUTS_CANDIDATURE, CATEGORIES_DEPENSE, pick, clean, hashPin, checkPin };
