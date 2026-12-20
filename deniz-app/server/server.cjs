// Serveur local de Deniz Voyages Gestion.
// Il garde les données dans un fichier JSON, sert l'interface et l'API REST
// aux postes de l'agence sur le réseau local.
//   outils.cjs       petites fonctions partagées
//   donnees.cjs      fichier de données, mise à niveau, écriture sans risque
//   champs.cjs       champs acceptés et vérifiés, codes PIN
//   calculs.cjs      règles d'argent, clôture de caisse
//   pieces.cjs       pièces jointes
//   sauvegardes.cjs  copie du jour, clé USB, restauration
//   maj.cjs          installateur proposé aux autres postes
//   export.cjs       export Excel
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const dgram = require('dgram');
const { PROTECTED_STATUTS, AGENT_STATUTS, withProtected, migrate, createStore } = require('./donnees.cjs');
const { REPONSES, FIELDS, pick, clean, checkPin } = require('./champs.cjs');
const { MODES, rangsAttente, totalRembourse, cleLigne, lignesCloture, fondPropose, clotureModifiee } = require('./calculs.cjs');
const { TAILLE_MAX, TYPES, NOM_PIECE, NOM_SCAN, verifierPiece, renommerPiece, nomFichier, cheminSur, disposition } = require('./pieces.cjs');
const { creerSauvegardes } = require('./sauvegardes.cjs');
const { creerMaj } = require('./maj.cjs');
const { exportExcel } = require('./export.cjs');
const { now, today, isObj, uid, num, str, r2, httpError, nombre, jourOk, jourLocal, phoneKey, clientLabel, fmt } = require('./outils.cjs');

const DISCOVERY_PORT = 5171;
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
};

const publicUser = (u) => ({ id: u.id, nom: u.nom, actif: u.actif !== false, admin: u.role === 'admin', role: u.role || 'agent', catalogue: u.catalogue || u.id, createdAt: u.createdAt });
const isAdmin = (u) => u?.role === 'admin';
const versionInstallee = () => { try { return require('../package.json').version || ''; } catch { return ''; } };

// Forme comparable d'une valeur : ordre des champs sans importance, vide = absent, "15000" = 15000.
function canon(v) {
  if (Array.isArray(v)) return `[${v.map(canon).join(',')}]`;
  if (isObj(v)) return `{${Object.keys(v).sort().map((k) => [k, canon(v[k])]).filter(([, x]) => x !== '""').map(([k, x]) => `${k}:${x}`).join(',')}}`;
  return v == null || v === false ? '""' : JSON.stringify(String(v));
}
const egal = (a, b) => canon(a) === canon(b);

// ---------- Serveur HTTP ----------
// lecteurs : fonction qui donne les lecteurs du PC (les tests y mettent un dossier temporaire).
function startServer({ dataDir, staticDir, port = 5170, host = '0.0.0.0', version = versionInstallee(), installateurDir = '', decouverte = true, lecteurs }) {
  const store = createStore(dataDir);
  // Sessions gardées dans les données : un redémarrage du PC principal ne déconnecte plus les postes.
  const sessions = {
    get: (t) => (Object.prototype.hasOwnProperty.call(store.db.sessions, t) ? store.db.sessions[t]?.userId : undefined),
    set: (t, userId) => { store.db.sessions[t] = { userId, at: Date.now() }; },
    delete: (t) => { delete store.db.sessions[t]; },
    *[Symbol.iterator]() { for (const [t, s] of Object.entries(store.db.sessions)) yield [t, s.userId]; },
  };
  const attempts = new Map(); // utilisateur|IP -> essais ratés
  const maj = creerMaj({ version, installateurDir });

  function log(user, action, details = '') {
    store.db.journal.unshift({ id: uid(), date: now(), userId: user?.id || '', userNom: user?.nom || 'Système', action, details });
    if (store.db.journal.length > 5000) store.db.journal.length = 5000;
  }

  const sauvegardes = creerSauvegardes({ store, lecteurs, log });
  const sauvegardeDuJour = () => { try { sauvegardes.runBackup(); } catch (e) { console.error('Sauvegarde impossible :', e.message); } };
  const copieCle = () => { sauvegardes.copieAutomatique().catch((e) => console.error('Copie sur la clé USB impossible :', e.message)); };
  sauvegardeDuJour();
  copieCle();
  const backupTimer = setInterval(sauvegardeDuJour, 60 * 60 * 1000);
  const cleTimer = setInterval(copieCle, 2 * 60 * 1000); // la clé peut n'être branchée que quelques minutes

  function send(res, status, data, headers = {}) {
    const body = typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data);
    res.writeHead(status, {
      'Content-Type': typeof data === 'object' && !Buffer.isBuffer(data) ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    });
    res.end(body);
  }
  // Envoie un fichier du disque sans le charger en mémoire.
  function envoyerFichier(res, chemin, headers) {
    const flux = fs.createReadStream(chemin);
    flux.on('error', () => { if (!res.headersSent) send(res, 404, { error: 'Ce fichier n\'est plus sur le PC principal.' }); else res.destroy(); });
    flux.on('open', () => { res.writeHead(200, headers); flux.pipe(res); });
    res.on('close', () => flux.destroy());
  }

  function lireBrut(req, max, message) {
    return new Promise((resolve, reject) => {
      let size = 0;
      let chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size <= max) { chunks.push(c); return; }
        // Trop gros : on laisse finir l'envoi sans rien garder, pour que le poste reçoive le message d'erreur.
        chunks = [];
        if (size > max * 4) { reject(httpError(413, message)); req.destroy(); }
      });
      req.on('end', () => (size > max ? reject(httpError(413, message)) : resolve(Buffer.concat(chunks))));
      req.on('error', reject);
      req.on('close', () => { if (!req.complete) reject(httpError(400, 'L\'envoi a été interrompu. Réessayez.')); });
    });
  }
  async function readBody(req, max = 5 * 1024 * 1024) {
    const brut = await lireBrut(req, max, 'Requête trop volumineuse.');
    if (!brut.length) return {};
    try { return JSON.parse(brut.toString('utf8')); } catch { throw httpError(400, 'Les données n\'ont pas pu être lues. Réessayez.'); }
  }

  const jetonDe = (req, url) => { const h = req.headers.authorization || ''; return h.startsWith('Bearer ') ? h.slice(7) : url.searchParams.get('t'); };
  function authUser(req, url) {
    const token = jetonDe(req, url);
    const userId = token && sessions.get(token);
    const user = userId && store.db.users.find((u) => u.id === userId && u.actif !== false);
    if (!user) throw httpError(401, 'Votre session a expiré. Reconnectez-vous.');
    return user;
  }
  // Vérifie un code PIN. Après 5 erreurs, l'accès est bloqué (connexion et restauration partagent le même compteur).
  function verifierPin(user, userId, pin, req, refus = 401) {
    const key = `${userId}|${req.socket.remoteAddress}`;
    const lock = attempts.get(key);
    if (lock && lock.until > Date.now()) {
      throw httpError(429, `Trop d'essais. Réessayez dans ${Math.ceil((lock.until - Date.now()) / 1000)} secondes.`);
    }
    if (!user || !checkPin(str(pin), user)) {
      const a = attempts.get(key) || { n: 0, until: 0 };
      a.n += 1;
      if (a.n >= 5) { a.until = Date.now() + 60000 * Math.min(10, a.n - 4); }
      attempts.set(key, a);
      if (user) { try { store.transact(() => log(user, 'Code PIN incorrect', `depuis ${req.socket.remoteAddress}`)); } catch {} }
      throw httpError(refus, a.n >= 5 ? 'Code PIN incorrect. Accès bloqué 1 minute.' : 'Code PIN incorrect.');
    }
    attempts.delete(key);
  }

  function lanAddresses() {
    const out = [];
    for (const list of Object.values(os.networkInterfaces())) {
      for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
    }
    return out;
  }

  function serveStatic(req, res, url) {
    if (!staticDir) return send(res, 404, 'Introuvable');
    let rel;
    try { rel = decodeURIComponent(url.pathname); } catch { return send(res, 400, 'Adresse invalide'); }
    if (rel.includes('\0')) return send(res, 400, 'Adresse invalide');
    if (rel === '/') rel = '/index.html';
    const file = path.normalize(path.join(staticDir, rel));
    if (!file.startsWith(path.normalize(staticDir) + path.sep)) return send(res, 403, 'Interdit');
    let target = file;
    if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) target = path.join(staticDir, 'index.html');
    const ext = path.extname(target).toLowerCase();
    envoyerFichier(res, target, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-store' : rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
  }

  const nomUser = (id) => store.db.users.find((u) => u.id === id)?.nom || '?';
  function describe(col, item) {
    const db = store.db; // lu à chaque appel (la transaction peut remplacer l'objet)
    const client = (id) => clientLabel(db.clients.find((c) => c.id === id));
    if (col === 'clients') return `${clientLabel(item)} (${item.numero})`;
    if (col === 'procedures') return `${item.nom} pour ${client(item.clientId)}`;
    if (col === 'paiements') return `${fmt(item.montant, item.devise)} ${item.type === 'remboursement' ? 'rendus à' : 'de'} ${client(item.clientId)} (reçu ${item.recu})`;
    if (col === 'services') return `${item.nom} : ${fmt(item.prix, item.devise)}`;
    if (col === 'users') return item.nom;
    if (col === 'retraits') return `${fmt(item.montant, item.devise)} pris par ${nomUser(item.userId)}${item.note ? ` (${item.note})` : ''}`;
    if (col === 'candidatures') return `${item.ecole}${item.formation ? `, ${item.formation}` : ''} pour ${client(item.clientId)} (${item.statut})`;
    if (col === 'taches') return `${item.titre}${item.clientId ? ` · ${client(item.clientId)}` : ''} · pour ${nomUser(item.userId)}`;
    if (col === 'depenses') return `${item.libelle} : ${fmt(item.montant, item.devise)} (${item.categorie}), payée par ${nomUser(item.userId)}`;
    if (col === 'recurrentes') return `${item.libelle} : ${fmt(item.montant, item.devise)}, le ${item.jour} du mois`;
    if (col === 'pieces') return `${item.nom} pour ${client(item.clientId)}`;
    if (col === 'offres') return `${item.nom}${item.periode ? ` (${item.periode})` : ''}`;
    if (col === 'inscriptions') return `${item.clientId ? client(item.clientId) : clientLabel(item)}, ${item.personnes} personne${item.personnes > 1 ? 's' : ''}, sur « ${db.offres.find((x) => x.id === item.offreId)?.nom || '?'} »`;
    return '';
  }
  const NOUNS = {
    clients: ['Client ajouté', 'Client modifié', 'Client supprimé'],
    procedures: ['Procédure ajoutée', 'Procédure modifiée', 'Procédure supprimée'],
    paiements: ['Versement enregistré', 'Versement modifié', 'Versement supprimé'],
    services: ['Service ajouté', 'Service modifié', 'Service supprimé'],
    users: ['Utilisateur ajouté', 'Utilisateur modifié', 'Utilisateur supprimé'],
    retraits: ['Retrait de caisse', 'Retrait de caisse modifié', 'Retrait de caisse supprimé'],
    candidatures: ['Candidature ajoutée', 'Candidature modifiée', 'Candidature supprimée'],
    taches: ['Tâche ajoutée', 'Tâche modifiée', 'Tâche supprimée'],
    depenses: ['Dépense enregistrée', 'Dépense modifiée', 'Dépense supprimée'],
    recurrentes: ['Dépense récurrente ajoutée', 'Dépense récurrente modifiée', 'Dépense récurrente supprimée'],
    offres: ['Offre ajoutée', 'Offre modifiée', 'Offre supprimée'],
    inscriptions: ['Inscription en liste d\'attente', 'Inscription modifiée', 'Inscription supprimée'],
    pieces: ['Pièce jointe ajoutée', 'Pièce jointe modifiée', 'Pièce jointe supprimée'],
  };
  // Argent déjà encaissé, retiré ou dépensé : un agent ne peut le corriger que dans les 24 h.
  const DAY = 24 * 3600 * 1000;
  const tooOld = (it) => Date.now() - Date.parse(it.createdAt || 0) > DAY;
  function lockMoney(col, item, user, verbe) {
    if (isAdmin(user) || !['paiements', 'retraits', 'depenses'].includes(col) || !tooOld(item)) return;
    const quoi = { paiements: `Le reçu ${item.recu}`, retraits: 'Ce retrait de caisse', depenses: 'Cette dépense' }[col];
    throw httpError(403, `${quoi} a plus de 24 h : seul l'administrateur peut ${col === 'depenses' ? 'la' : 'le'} ${verbe}.`);
  }

  const deny = () => httpError(403, 'Cette action est réservée à l\'administrateur.');
  const catalogueOf = (userId) => store.db.users.find((u) => u.id === userId)?.catalogue || userId;
  const statutsFor = (catId) => store.db.settings.statutsParCatalogue[catId] || withProtected(AGENT_STATUTS);
  function clientOf(user, clientId) {
    const cl = store.db.clients.find((x) => x.id === clientId);
    if (!cl || (!isAdmin(user) && cl.ownerId !== user.id)) throw httpError(404, 'Client introuvable.');
    return cl;
  }
  // La procédure indiquée doit être une procédure de ce client.
  function verifierProcedure(clientId, procedureId) {
    if (procedureId && !store.db.procedures.some((p) => p.id === procedureId && p.clientId === clientId)) throw httpError(400, 'Cette procédure n\'appartient pas à ce client.');
  }
  const voitTache = (user, t) => isAdmin(user) || t.userId === user.id || (!!t.createdById && t.createdById === user.id);
  // Une personne pas encore cliente suit l'agent qui l'a inscrite ; un client suit son agent.
  const voitInscription = (user, i) => isAdmin(user) || (i.userId === user.id && (!i.clientId || store.db.clients.some((c) => c.id === i.clientId && c.ownerId === user.id)));
  // Vérifie qu'un utilisateur peut toucher un élément existant.
  function guard(col, item, user) {
    if (isAdmin(user)) return;
    if (col === 'users') { if (item.id !== user.id) throw deny(); return; }
    if (col === 'recurrentes') throw deny();
    if (col === 'services') { if (item.ownerId !== user.id || user.catalogue !== user.id) throw httpError(403, 'Vous ne pouvez modifier que votre propre catalogue.'); return; }
    if (col === 'clients') { if (item.ownerId !== user.id) throw httpError(404, 'Client introuvable.'); return; }
    if (['procedures', 'paiements', 'candidatures', 'pieces'].includes(col)) clientOf(user, item.clientId);
    if (col === 'retraits' && item.userId !== user.id) throw httpError(404, 'Retrait introuvable.');
    if (col === 'depenses' && item.userId !== user.id) throw httpError(404, 'Dépense introuvable.');
    if (col === 'offres' && item.createdById !== user.id) throw httpError(403, 'Seuls la personne qui a créé cette offre et l\'administrateur peuvent la modifier.');
    if (col === 'inscriptions' && !voitInscription(user, item)) throw httpError(404, 'Inscription introuvable.');
    if (col === 'taches' && !voitTache(user, item)) throw httpError(404, 'Tâche introuvable.');
  }
  const trouver = (col, id) => {
    const item = store.db[col].find((x) => x.id === id);
    if (!item) throw httpError(404, 'Cette fiche n\'existe plus : un collègue l\'a peut-être supprimée.');
    return item;
  };
  const auteur = (user) => ({ createdAt: now(), createdBy: user.nom, createdById: user.id });

  // Vérifie et complète un nouvel élément, sans rien enregistrer.
  function preparer(col, body, user) {
    const db = store.db; // lu à chaque appel (la transaction peut remplacer l'objet)
    if (['users', 'recurrentes'].includes(col) && !isAdmin(user)) throw deny();
    if (col === 'pieces') throw httpError(400, 'Envoyez le fichier lui-même pour ajouter une pièce jointe.');
    const o = clean(col, pick(col, body), {});
    if (col === 'clients') o.ownerId = isAdmin(user) && db.users.some((u) => u.id === o.ownerId) ? o.ownerId : user.id;
    if (col === 'services') {
      if (!isAdmin(user) && user.catalogue !== user.id) throw httpError(403, 'Vous vendez le catalogue d\'un autre compte : demandez à l\'administrateur d\'y ajouter le service.');
      o.ownerId = isAdmin(user) && db.users.some((u) => u.id === o.ownerId) ? catalogueOf(o.ownerId) : user.id;
    }
    if (col === 'users') {
      o.role = o.role === 'admin' ? 'admin' : 'agent';
      if (db.users.some((u) => u.nom.toLowerCase() === o.nom.toLowerCase())) throw httpError(400, `Un compte s'appelle déjà « ${o.nom} ». Choisissez un autre prénom (par exemple avec l'initiale du nom).`);
    }
    const item = { id: uid(), ...o, ...auteur(user) };
    if (col === 'clients') {
      item.dateInscription = item.dateInscription || today();
      item.comptes = item.comptes || [];
      item.archive = !!item.archive;
    }
    if (col === 'procedures') {
      const client = clientOf(user, item.clientId);
      const service = db.services.find((s) => s.id === item.serviceId);
      if (item.serviceId && !service) throw httpError(400, 'Ce service n\'existe plus.');
      if (service) {
        item.nom = item.nom || service.nom;
        item.categorie = item.categorie || service.categorie;
        if (!('prix' in o)) item.prix = service.prix;
        if (!('checklist' in o) && Array.isArray(service.checklist)) item.checklist = service.checklist.map((label) => ({ label, fait: false, le: '' }));
        if (service.prixLibre && !(num(o.prix) > 0)) throw httpError(400, 'Ce service est à prix libre : indiquez le prix de la vente.');
        item.devise = item.devise || service.devise;
        if (!item.fournisseur && service.fournisseurDefaut) item.fournisseur = service.fournisseurDefaut;
      }
      (item.reglementsFournisseur || []).forEach((x) => { x.par = user.nom; });
      if (!item.nom) throw httpError(400, 'Choisissez un service.');
      item.devise = item.devise || 'DA';
      item.remise = item.remise || 0;
      item.statut = item.statut || statutsFor(catalogueOf(client.ownerId))[0] || 'Nouveau';
      item.annulationEtat = item.annulationEtat || '';
      item.dateAjout = item.dateAjout || today();
      item.destination = item.destination || '';
      item.voyageurs = item.voyageurs || [];
      item.visa = item.visa || null;
    }
    if (col === 'paiements') {
      const proc = db.procedures.find((p) => p.id === item.procedureId);
      if (!proc) throw httpError(400, 'Choisissez la procédure concernée par ce versement.');
      clientOf(user, proc.clientId);
      item.type = 'versement';
      item.clientId = proc.clientId;
      item.devise = proc.devise;
      item.date = item.date || today();
      item.mode = item.mode || 'Espèces';
    }
    if (col === 'retraits' || col === 'depenses') {
      item.userId = isAdmin(user) && db.users.some((u) => u.id === item.userId) ? item.userId : user.id;
      item.devise = item.devise || 'DA';
      item.date = item.date || today();
      item.mode = item.mode || 'Espèces';
    }
    if (col === 'depenses') {
      item.categorie = item.categorie || 'Autre';
      item.recurrenteId = isAdmin(user) ? item.recurrenteId || '' : '';
      if (item.recurrenteId && !db.recurrentes.some((r) => r.id === item.recurrenteId)) throw httpError(400, 'Cette dépense récurrente n\'existe plus.');
    }
    if (col === 'recurrentes') {
      item.categorie = item.categorie || 'Autre';
      item.devise = item.devise || 'DA';
      item.mode = item.mode || 'Espèces';
      item.actif = item.actif !== false;
    }
    if (col === 'candidatures') {
      clientOf(user, item.clientId);
      item.procedureId = item.procedureId || '';
      verifierProcedure(item.clientId, item.procedureId);
      item.statut = item.statut || 'À préparer';
    }
    if (col === 'taches') {
      for (const k of ['date', 'heure', 'clientId', 'procedureId', 'note']) item[k] = item[k] || '';
      verifierTache(item, {}, user);
      item.fait = !!item.fait;
      item.faitLe = item.fait ? now() : '';
      item.faitPar = item.fait ? user.nom : '';
    }
    if (col === 'offres') {
      for (const k of ['description', 'periode', 'dateEstimee', 'serviceId', 'prix', 'places']) item[k] = item[k] || '';
      if (item.serviceId && !db.services.some((s) => s.id === item.serviceId)) throw httpError(400, 'Ce service n\'existe plus.');
      item.devise = item.devise || 'DA';
      item.etat = item.etat || 'attente';
      item.disponibleLe = item.etat === 'disponible' ? now() : '';
      item.disponiblePar = item.etat === 'disponible' ? user.nom : '';
    }
    if (col === 'inscriptions') {
      const offre = db.offres.find((x) => x.id === item.offreId);
      if (!offre) throw httpError(400, 'Choisissez une offre de la liste d\'attente.');
      if (offre.etat === 'fermee') throw httpError(400, `« ${offre.nom} » est fermée : on ne peut plus y inscrire personne.`);
      for (const k of ['clientId', 'nom', 'prenom', 'telephone', 'note', 'reponse', 'rappelerLe']) item[k] = item[k] || '';
      item.date = item.date || today();
      verifierInscription(item, user);
      item.rappels = [];
      item.procedureId = '';
    }
    if (col === 'services') {
      item.actif = item.actif !== false;
      item.devise = item.devise || 'DA';
      item.ordre = db.services.length;
    }
    if (col === 'users') {
      item.actif = item.actif !== false;
      item.admin = item.role === 'admin';
      if (!item.catalogue || !db.users.some((u) => u.id === item.catalogue)) item.catalogue = item.id;
    }
    return item;
  }
  // Enregistre un élément préparé. À appeler dans une transaction.
  function inserer(d, col, item, user) {
    if (col === 'users' && item.catalogue === item.id && !d.settings.statutsParCatalogue[item.id]) d.settings.statutsParCatalogue[item.id] = withProtected(AGENT_STATUTS);
    if (col === 'clients') { d.counters.client += 1; item.numero = `DV-${String(d.counters.client).padStart(4, '0')}`; }
    if (col === 'paiements') item.recu = numeroSuivant(d.counters.recu, 'R', item.date);
    d[col].push(item);
    log(user, NOUNS[col][0], describe(col, item));
    return item;
  }
  function create(col, body, user) {
    const item = preparer(col, body, user);
    store.transact((d) => inserer(d, col, item, user));
    return col === 'users' ? publicUser(item) : item;
  }
  // Numéro de reçu suivant pour l'année. À appeler dans une transaction : un échec d'écriture rend le numéro.
  function numeroSuivant(compteur, prefixe, date) {
    const year = date.slice(0, 4);
    compteur[year] = (compteur[year] || 0) + 1;
    return `${prefixe}-${year}-${String(compteur[year]).padStart(4, '0')}`;
  }

  // ---------- Liste d'attente ----------
  // Agent responsable et doublon d'une inscription. Modifie i.
  function verifierInscription(i, user) {
    const db = store.db;
    if (i.clientId) i.userId = clientOf(user, i.clientId).ownerId;
    else if (!isAdmin(user)) i.userId = user.id;
    else if (!i.userId) i.userId = user.id;
    if (!db.users.some((u) => u.id === i.userId)) throw httpError(400, 'Choisissez une personne de l\'équipe.');
    const numeros = (x) => { const c = x.clientId ? db.clients.find((y) => y.id === x.clientId) : x; return [c?.telephone, c?.whatsapp].map(phoneKey).filter((k) => k.length >= 8); };
    const miens = numeros(i);
    const deja = db.inscriptions.find((x) => x.id !== i.id && x.offreId === i.offreId && ((i.clientId && x.clientId === i.clientId) || numeros(x).some((k) => miens.includes(k))));
    if (!deja) return;
    throw httpError(409, voitInscription(user, deja)
      ? `${deja.clientId ? clientLabel(db.clients.find((c) => c.id === deja.clientId)) : clientLabel(deja)} est déjà sur cette liste d'attente avec ce numéro. Modifiez plutôt son inscription.`
      : 'Ce numéro est déjà sur cette liste d\'attente, inscrit par un autre membre de l\'équipe.');
  }
  function rappelerInscription(id, body, user) {
    const item = trouver('inscriptions', id);
    guard('inscriptions', item, user);
    if (!isObj(body) || !REPONSES.includes(body.reponse)) throw httpError(400, 'Indiquez la réponse : intéressé, injoignable ou refusé.');
    if (item.procedureId) throw httpError(400, 'Cette personne a déjà une procédure : il n\'y a plus à la rappeler.');
    // Noter « intéressé » avant l'ouverture ferait oublier la personne le jour où l'offre est disponible.
    if (store.db.offres.find((x) => x.id === item.offreId)?.etat === 'attente') throw httpError(400, 'Cette offre n\'est pas encore disponible : les rappels commencent à son ouverture.');
    let rappelerLe = '';
    if (body.reponse === 'injoignable') {
      const demain = new Date(); demain.setDate(demain.getDate() + 1);
      rappelerLe = str(body.rappelerLe) || jourLocal(demain);
      if (!jourOk(rappelerLe) || rappelerLe < today()) throw httpError(400, 'La date du prochain rappel n\'est pas valide.');
    }
    return store.transact((d) => {
      const it = d.inscriptions.find((x) => x.id === id);
      it.rappels.push({ le: now(), par: user.nom, reponse: body.reponse });
      Object.assign(it, { reponse: body.reponse, rappelerLe, updatedAt: now(), updatedBy: user.nom });
      log(user, 'Rappel de la liste d\'attente', `${describe('inscriptions', it)} : ${{ interesse: 'intéressé', injoignable: `injoignable, à rappeler le ${rappelerLe}`, refuse: 'refusé' }[body.reponse]}`);
      return it;
    });
  }
  // Inscription → client (créé ou retrouvé) + procédure, en une seule transaction : tout est enregistré, ou rien.
  function convertirInscription(id, body, user) {
    if (!isObj(body)) throw httpError(400, 'Les données envoyées ne sont pas valides.');
    const item = trouver('inscriptions', id);
    guard('inscriptions', item, user);
    if (item.procedureId) throw httpError(400, 'Cette inscription a déjà été transformée en procédure.');
    const offre = store.db.offres.find((x) => x.id === item.offreId);
    const serviceId = str(body.serviceId) || offre?.serviceId || '';
    const service = store.db.services.find((s) => s.id === serviceId);
    if (serviceId && !service) throw httpError(400, 'Ce service n\'existe plus. Choisissez-en un autre.');
    let { prix } = body;
    let devise = str(body.devise);
    if (prix == null || str(prix) === '') {
      // Le prix d'une offre peut être par personne ou pour le groupe : à plusieurs, on ne devine pas.
      if (item.personnes > 1) throw httpError(400, `Indiquez le prix total pour les ${item.personnes} personnes.`);
      prix = offre?.prix || (service && !service.prixLibre ? service.prix : '');
      devise = devise || (offre?.prix ? offre.devise : service?.devise) || 'DA';
      if (prix === '') throw httpError(400, 'Indiquez le prix de la procédure.');
    }
    prix = nombre(prix, 'Le prix n\'est pas un nombre valide.');
    devise = devise || offre?.devise || 'DA';
    const ownerId = isAdmin(user) ? str(body.ownerId) || item.userId : user.id;
    if (!store.db.users.some((u) => u.id === ownerId)) throw httpError(400, 'Choisissez une personne de l\'équipe.');
    return store.transact((d) => {
      const it = d.inscriptions.find((x) => x.id === id);
      let client = it.clientId ? clientOf(user, it.clientId) : null;
      if (!client) {
        const cle = phoneKey(it.telephone);
        const memes = d.clients.filter((c) => c.ownerId === ownerId && [c.telephone, c.whatsapp].some((x) => phoneKey(x) === cle));
        client = memes.find((c) => c.nom === it.nom && str(c.prenom).toLowerCase() === it.prenom.toLowerCase()) || memes[0] || null;
      }
      const clientCree = !client;
      if (!client) client = inserer(d, 'clients', preparer('clients', { nom: it.nom, prenom: it.prenom, telephone: it.telephone, ownerId }, user), user);
      if (client.archive) { client.archive = false; client.updatedAt = now(); client.updatedBy = user.nom; }
      const procedure = inserer(d, 'procedures', preparer('procedures', {
        clientId: client.id, serviceId, ...(service ? {} : { nom: offre?.nom }), prix, devise, nbVoyageurs: it.personnes, notes: [`Liste d'attente : ${offre?.nom || ''}`, it.note].filter(Boolean).join('\n'),
      }, user), user);
      Object.assign(it, { clientId: client.id, userId: client.ownerId, nom: '', prenom: '', telephone: '', procedureId: procedure.id, reponse: 'interesse', rappelerLe: '', updatedAt: now(), updatedBy: user.nom });
      log(user, 'Inscription transformée en procédure', describe('inscriptions', it));
      return { inscription: it, client, procedure, clientCree };
    });
  }
  // Offres avec les totaux de l'agence (sans nom), et inscriptions visibles avec leur vrai rang.
  function vueAttente(user) {
    const db = store.db;
    const rangs = new Map();
    const offres = db.offres.map((o) => {
      const siens = db.inscriptions.filter((i) => i.offreId === o.id);
      for (const [k, v] of rangsAttente(siens, o.id)) rangs.set(k, v);
      return { ...o, inscrits: siens.length, personnes: siens.reduce((s, i) => s + i.personnes, 0) };
    });
    return { offres, inscriptions: db.inscriptions.filter((i) => voitInscription(user, i)).map((i) => ({ ...i, ...rangs.get(i.id) })) };
  }

  // Personne chargée, client et procédure d'une tâche. Modifie t.
  function verifierTache(t, avant, user) {
    const db = store.db;
    if (!t.userId) t.userId = avant.userId || user.id;
    if (t.userId !== avant.userId) {
      if (!isAdmin(user) && t.userId !== user.id) throw httpError(403, 'Vous ne pouvez donner une tâche qu\'à vous-même. L\'administrateur peut en donner à tout le monde.');
      if (!db.users.some((u) => u.id === t.userId)) throw httpError(400, 'Choisissez une personne de l\'équipe.');
    }
    if ((t.clientId || '') === (avant.clientId || '') && (t.procedureId || '') === (avant.procedureId || '')) return;
    // Client changé sans nouvelle procédure : l'ancienne procédure ne s'applique plus.
    if (avant.id && t.clientId !== avant.clientId && t.procedureId === avant.procedureId) t.procedureId = '';
    if (t.procedureId && !t.clientId) t.clientId = db.procedures.find((p) => p.id === t.procedureId)?.clientId || '?';
    if (t.clientId) clientOf(user, t.clientId);
    verifierProcedure(t.clientId, t.procedureId);
  }

  // Quelqu'un d'autre a changé les mêmes champs pendant la saisie : on n'écrase rien.
  function verifierConflit(base, item, o) {
    if (!isObj(base)) return;
    const champs = Object.keys(o).filter((k) => Object.prototype.hasOwnProperty.call(base, k) && !egal(item[k], base[k]) && !egal(item[k], o[k]));
    if (!champs.length) return;
    const par = item.updatedBy || item.createdBy || 'Un collègue';
    throw httpError(409, `${par} a modifié cette fiche pendant votre saisie. Vérifiez les nouvelles valeurs, puis enregistrez de nouveau.`,
      { conflit: { par, le: item.updatedAt || item.createdAt || '', champs } });
  }

  function update(col, id, body, user) {
    const db = store.db; // lu à chaque appel (la transaction peut remplacer l'objet)
    const item = trouver(col, id);
    guard(col, item, user);
    if (col === 'paiements' && item.annule) throw httpError(400, `Le reçu ${item.recu} est annulé : il ne peut plus être modifié.`);
    lockMoney(col, item, user, 'modifier');
    const patch = pick(col, body);
    if (col === 'procedures' || col === 'candidatures') delete patch.clientId;
    if (col === 'inscriptions') { delete patch.offreId; if (!isAdmin(user)) delete patch.userId; }
    if (col === 'paiements') delete patch.procedureId;
    if (!isAdmin(user)) {
      delete patch.ownerId; delete patch.role; delete patch.catalogue;
      if (col === 'users') { delete patch.nom; delete patch.actif; }
      if (col === 'retraits' || col === 'depenses') delete patch.userId;
      if (col === 'depenses') delete patch.recurrenteId;
    }
    if ((col === 'retraits' || col === 'depenses') && 'userId' in patch && !db.users.some((u) => u.id === patch.userId)) delete patch.userId;
    if (col === 'clients' && 'ownerId' in patch && !db.users.some((u) => u.id === patch.ownerId)) delete patch.ownerId;
    if (col === 'users' && item.id === user.id && patch.role && patch.role !== 'admin') throw httpError(400, 'Vous ne pouvez pas retirer vos propres droits d\'administrateur.');
    if (col === 'users' && patch.nom && db.users.some((u) => u.id !== id && u.nom.toLowerCase() === String(patch.nom).trim().toLowerCase())) {
      throw httpError(400, `Un compte s'appelle déjà « ${String(patch.nom).trim()} ».`);
    }
    if (col === 'users' && 'catalogue' in patch) {
      const cat = str(patch.catalogue) || id;
      const target = db.users.find((u) => u.id === cat);
      if (!target || (cat !== id && (target.catalogue || target.id) !== target.id)) throw httpError(400, 'Ce compte ne peut pas servir de catalogue : il vend lui-même les services d\'un autre.');
      if (cat !== id && db.users.some((u) => u.id !== id && u.catalogue === id)) throw httpError(400, 'D\'autres comptes vendent les services de ce compte : changez d\'abord leur catalogue.');
      patch.catalogue = cat;
    }
    // Rappel d'annulation : on ignore une valeur inchangée, puis « Annulé » passe la procédure en statut Annulé.
    if (col === 'procedures' && 'annulationEtat' in patch && patch.annulationEtat === (item.annulationEtat || '')) delete patch.annulationEtat;
    if (col === 'procedures' && patch.annulationEtat === 'annule') patch.statut = 'Annulé';
    if (col === 'procedures' && patch.annulationEtat === '' && item.annulationEtat === 'annule' && (patch.statut === undefined || patch.statut === 'Annulé')) {
      const cl = db.clients.find((x) => x.id === item.clientId);
      patch.statut = statutsFor(catalogueOf(cl?.ownerId)).find((s) => s !== 'Annulé') || 'Nouveau';
    }
    if (col === 'procedures' && 'annulationEtat' in patch) { patch.annulationPar = user.nom; patch.annulationLe = now(); }
    const o = clean(col, patch, item);
    if (col === 'paiements' && 'montant' in o) verifierMontantRecu(item, o.montant);
    if (col === 'depenses' && o.recurrenteId && o.recurrenteId !== item.recurrenteId && !db.recurrentes.some((r) => r.id === o.recurrenteId)) throw httpError(400, 'Cette dépense récurrente n\'existe plus.');
    if (col === 'candidatures' && 'procedureId' in o && o.procedureId !== item.procedureId) verifierProcedure(item.clientId, o.procedureId);
    if (col === 'pieces') {
      if ('nom' in o) o.nom = renommerPiece(o.nom, item.type);
      if ('procedureId' in o && o.procedureId !== item.procedureId) verifierProcedure(item.clientId, o.procedureId);
    }
    if (col === 'offres') {
      if (o.serviceId && o.serviceId !== item.serviceId && !db.services.some((s) => s.id === o.serviceId)) throw httpError(400, 'Ce service n\'existe plus.');
      if ('etat' in o && o.etat !== item.etat) {
        if (o.etat === 'disponible') { o.disponibleLe = now(); o.disponiblePar = user.nom; }
        if (o.etat === 'attente') { o.disponibleLe = ''; o.disponiblePar = ''; }
      }
    }
    if (col === 'inscriptions') {
      const i = { ...item, ...o };
      if (item.procedureId && i.clientId !== item.clientId) throw httpError(400, 'Cette inscription a déjà été transformée en procédure : son client ne change plus.');
      if (['clientId', 'telephone', 'userId'].some((k) => i[k] !== item[k])) { verifierInscription(i, user); o.userId = i.userId; }
    }
    if (col === 'taches') {
      const t = { ...item, ...o };
      verifierTache(t, item, user);
      for (const k of ['userId', 'clientId', 'procedureId']) if (k in o || t[k] !== item[k]) o[k] = t[k];
      if ('fait' in o && o.fait !== item.fait) { o.faitLe = o.fait ? now() : ''; o.faitPar = o.fait ? user.nom : ''; }
    }
    verifierConflit(body._base, item, o);
    const before = { ...item };
    // Règlements fournisseur : on note qui a saisi chaque nouveau règlement, et ce qui est retiré ou corrigé.
    const prev = new Map((item.reglementsFournisseur || []).map((x) => [x.id, x]));
    const regl = col === 'procedures' && o.reglementsFournisseur ? o.reglementsFournisseur : null;
    const newRegl = regl ? regl.filter((x) => !prev.has(x.id)) : [];
    newRegl.forEach((x) => { x.par = user.nom; });
    if (regl) regl.forEach((x) => { if (prev.has(x.id)) x.par = prev.get(x.id).par || x.par; });
    const oteRegl = regl ? [...prev.values()].filter((x) => !regl.some((y) => y.id === x.id)) : [];
    const changeRegl = regl ? regl.filter((x) => prev.has(x.id) && (num(prev.get(x.id).montant) !== x.montant || prev.get(x.id).date !== x.date)) : [];
    const result = store.transact((d) => {
      const it = d[col].find((x) => x.id === id);
      Object.assign(it, o, { updatedAt: now(), updatedBy: user.nom });
      if (col === 'procedures' && 'annulationEtat' in patch) { it.annulationPar = patch.annulationPar; it.annulationLe = patch.annulationLe; }
      if (col === 'users') { it.admin = it.role === 'admin'; if (it.catalogue === it.id && !d.settings.statutsParCatalogue[it.id]) d.settings.statutsParCatalogue[it.id] = withProtected(AGENT_STATUTS); }
      if (col === 'users' && !d.users.some((u) => u.role === 'admin' && u.actif !== false)) throw httpError(400, 'Il doit rester au moins un administrateur actif.');
      if (col === 'users' && it.actif === false && d.users.filter((u) => u.actif !== false).length === 0) {
        throw httpError(400, 'Il doit rester au moins un utilisateur actif.');
      }
      // Client confié à un autre agent : ses inscriptions en liste d'attente le suivent.
      if (col === 'clients' && before.ownerId !== it.ownerId) d.inscriptions.forEach((i) => { if (i.clientId === it.id) i.userId = it.ownerId; });
      // La devise d'une procédure s'applique aussi à ses versements (sauf les reçus annulés, qui ne bougent plus).
      if (col === 'procedures' && before.devise !== it.devise) {
        d.paiements.forEach((v) => { if (v.procedureId === it.id && !v.annule) v.devise = it.devise; });
      }
      let details = describe(col, it);
      if (col === 'procedures' && before.statut !== it.statut) details += ` : statut « ${before.statut} » → « ${it.statut} »`;
      if (col === 'procedures' && before.annulationEtat !== it.annulationEtat && it.annulationEtat) details += it.annulationEtat === 'annule' ? ' : réservation annulée à temps' : ' : réservation gardée';
      if (col === 'procedures' && !before.emisLe && it.emisLe) details += ` : billet émis${it.pnr ? ` (PNR ${it.pnr})` : ''}`;
      if (col === 'procedures' && (before.visa?.resultat || '') !== (it.visa?.resultat || '')) details += ` : visa ${{ accepte: 'accepté', refuse: 'refusé' }[it.visa?.resultat] || 'sans résultat'}`;
      if (col === 'procedures' && before.devise !== it.devise) details += ` : devise ${before.devise} → ${it.devise}`;
      if (col === 'clients' && before.dernierContact !== it.dernierContact && it.dernierContact) details += ' : client relancé';
      if (col === 'clients' && before.archive !== it.archive) details += it.archive ? ' : archivé' : ' : remis dans la liste';
      if (['paiements', 'retraits', 'depenses'].includes(col) && num(before.montant) !== num(it.montant)) details += ` : ${fmt(before.montant, before.devise)} → ${fmt(it.montant, it.devise)}`;
      if (col === 'candidatures' && before.statut !== it.statut) details += ` : statut « ${before.statut} » → « ${it.statut} »`;
      if (col === 'offres' && before.etat !== it.etat) details += ` : ${{ attente: 'remise en attente', disponible: 'maintenant disponible', fermee: 'fermée' }[it.etat]}`;
      if (col === 'inscriptions' && before.date !== it.date) details += ` : date d'inscription ${before.date} → ${it.date}`;
      if (col === 'taches' && before.fait !== it.fait) details += it.fait ? ' : faite' : ' : à refaire';
      if (newRegl.length) details += ` : règlement fournisseur${it.fournisseur ? ` (${it.fournisseur})` : ''} de ${newRegl.map((x) => `${x.montant} ${it.devise}`).join(' + ')}`;
      if (changeRegl.length) details += ` : règlement fournisseur corrigé (${changeRegl.map((x) => `${prev.get(x.id).montant} → ${x.montant} ${it.devise}`).join(', ')})`;
      if (oteRegl.length) details += ` : règlement fournisseur supprimé (${oteRegl.map((x) => `${x.montant} ${it.devise} du ${x.date}`).join(', ')})`;
      log(user, col === 'paiements' && it.type === 'remboursement' ? 'Remboursement modifié' : NOUNS[col][1], details);
      return it;
    });
    return col === 'users' ? publicUser(result) : result;
  }

  // ---------- Versements : montant, annulation, remboursement ----------
  // Un reçu ne descend pas sous ce qui a déjà été remboursé, et les remboursements ne dépassent jamais le reçu.
  function verifierMontantRecu(item, montant) {
    const db = store.db;
    if (item.type === 'remboursement') {
      const origine = db.paiements.find((x) => x.id === item.remboursementDe);
      const reste = r2(num(origine?.montant) - totalRembourse(db, item.remboursementDe, item.id));
      if (r2(montant) > reste) throw httpError(400, `Ce remboursement ne peut pas dépasser ${fmt(reste, item.devise)} : c'est ce qui reste sur le reçu ${origine?.recu || ''}.`);
      return;
    }
    const rendu = totalRembourse(db, item.id);
    if (r2(montant) < rendu) throw httpError(400, `${fmt(rendu, item.devise)} ont déjà été remboursés sur le reçu ${item.recu} : son montant ne peut pas être plus petit.`);
  }
  function annulerPaiement(id, body, user) {
    const item = trouver('paiements', id);
    guard('paiements', item, user);
    if (item.annule) throw httpError(400, `Le reçu ${item.recu} est déjà annulé.`);
    lockMoney('paiements', item, user, 'annuler');
    const motif = str(isObj(body) && typeof body.motif === 'string' ? body.motif : '').slice(0, 300);
    if (!motif) throw httpError(400, 'Indiquez pourquoi ce reçu est annulé.');
    if (totalRembourse(store.db, id) > 0) throw httpError(400, `Le reçu ${item.recu} a déjà été remboursé. Annulez d'abord le remboursement.`);
    return store.transact((d) => {
      const it = d.paiements.find((x) => x.id === id);
      it.annule = { le: now(), par: user.nom, motif };
      it.updatedAt = now(); it.updatedBy = user.nom;
      log(user, it.type === 'remboursement' ? 'Remboursement annulé' : 'Versement annulé', `${describe('paiements', it)} : ${motif}`);
      return it;
    });
  }
  function rembourserPaiement(id, body, user) {
    const item = trouver('paiements', id);
    guard('paiements', item, user);
    if (item.type === 'remboursement') throw httpError(400, 'Un remboursement ne peut pas être remboursé. Annulez-le s\'il est faux.');
    if (item.annule) throw httpError(400, `Le reçu ${item.recu} est annulé : il n'y a rien à rembourser.`);
    const o = clean('paiements', pick('paiements', body), {});
    o.montant = r2(o.montant);
    if (!(o.montant > 0)) throw httpError(400, 'Le montant du remboursement doit être supérieur à 0.');
    const reste = r2(num(item.montant) - totalRembourse(store.db, id));
    if (o.montant > reste) throw httpError(400, reste > 0 ? `Vous pouvez rembourser ${fmt(reste, item.devise)} au maximum sur le reçu ${item.recu}.` : `Le reçu ${item.recu} est déjà entièrement remboursé.`);
    const r = {
      id: uid(), type: 'remboursement', remboursementDe: id, procedureId: item.procedureId, clientId: item.clientId, devise: item.devise,
      montant: o.montant, date: o.date || today(), mode: o.mode || item.mode || 'Espèces', note: o.note || '', ...auteur(user),
    };
    store.transact((d) => {
      r.recu = numeroSuivant(d.counters.remboursement, 'RB', r.date);
      d.paiements.push(r);
      log(user, 'Remboursement enregistré', `${describe('paiements', r)}, sur le reçu ${item.recu}`);
    });
    return r;
  }

  function remove(col, id, user) {
    const db = store.db; // lu à chaque appel (la transaction peut remplacer l'objet)
    const item = db[col].find((x) => x.id === id);
    if (!item) throw httpError(404, 'Cette fiche n\'existe plus.');
    if (col === 'users' && !isAdmin(user)) throw deny();
    guard(col, item, user);
    if (col === 'paiements') throw httpError(400, `Un reçu ne s'efface pas : annulez le reçu ${item.recu} en indiquant le motif. Il restera visible, mais ne comptera plus.`);
    lockMoney(col, item, user, 'supprimer');
    const procIds = new Set(col === 'clients' ? db.procedures.filter((p) => p.clientId === id).map((p) => p.id) : col === 'procedures' ? [id] : []);
    if (col === 'clients' || col === 'procedures') {
      const conseil = col === 'clients' ? 'Archivez-le : il sort des listes de travail et garde son historique.' : 'Passez-la plutôt en « Annulé ».';
      const sujet = col === 'clients' ? 'Ce client' : 'Cette procédure';
      if (db.paiements.some((v) => procIds.has(v.procedureId) || (col === 'clients' && v.clientId === id))) throw httpError(400, `${sujet} a des versements : la suppression est impossible. ${conseil}`);
      // Même prudence pour l'argent déjà donné à un fournisseur : l'effacer fausserait la caisse.
      if (db.procedures.some((p) => procIds.has(p.id) && (p.reglementsFournisseur || []).length)) throw httpError(400, `${sujet} a des règlements au fournisseur : la suppression est impossible. ${conseil}`);
    }
    if (col === 'offres' && db.inscriptions.some((i) => i.offreId === id)) throw httpError(400, 'Des personnes sont inscrites sur cette offre : la suppression est impossible. Fermez-la plutôt.');
    if (col === 'users') {
      if (db.clients.some((x) => x.ownerId === id)) throw httpError(400, 'Ce compte a encore des clients. Désactivez-le, ou attribuez ses clients à un autre compte avant de le supprimer.');
      if (db.users.some((u) => u.id !== id && u.catalogue === id)) throw httpError(400, 'Un autre compte vend les services de ce compte. Changez d\'abord son catalogue.');
      if (db.users.length <= 1) throw httpError(400, 'Impossible de supprimer le dernier utilisateur.');
      if (item.id === user.id) throw httpError(400, 'Vous ne pouvez pas supprimer votre propre compte.');
      if (db.depenses.some((x) => x.userId === id) || db.clotures.some((x) => x.userId === id)) throw httpError(400, 'Ce compte a des dépenses ou des clôtures de caisse. Désactivez-le plutôt : ses chiffres restent lisibles.');
    }
    const details = describe(col, item);
    const fichiers = col === 'pieces' ? [cheminSur(piecesDir, item.fichier, NOM_PIECE)] : [];
    store.transact((d) => {
      d[col] = d[col].filter((x) => x.id !== id);
      if (col === 'users') {
        for (const [t, s] of Object.entries(d.sessions)) if (s.userId === id) delete d.sessions[t];
        d.taches.forEach((t) => { if (t.userId === id) t.userId = user.id; }); // ses tâches reviennent à l'administrateur
        d.inscriptions.forEach((i) => { if (i.userId === id) i.userId = user.id; }); // et les personnes qu'il a inscrites
      }
      if (col === 'clients') {
        fichiers.push(cheminSur(scansDir, item.scanPasseport, NOM_SCAN));
        d.procedures = d.procedures.filter((p) => p.clientId !== id);
        d.inscriptions = d.inscriptions.filter((i) => i.clientId !== id);
      }
      if (col === 'clients' || col === 'procedures') {
        const lie = (x) => (col === 'clients' && x.clientId === id) || procIds.has(x.procedureId);
        for (const p of d.pieces) if (lie(p)) fichiers.push(cheminSur(piecesDir, p.fichier, NOM_PIECE));
        // Procédure supprimée : la personne reste sur la liste d'attente et peut être convertie de nouveau.
        d.inscriptions.forEach((i) => { if (procIds.has(i.procedureId)) i.procedureId = ''; });
        for (const k of ['candidatures', 'taches', 'pieces']) d[k] = d[k].filter((x) => !lie(x));
      }
      log(user, NOUNS[col][2], details);
    });
    // Les fichiers ne sont effacés qu'une fois la base bien enregistrée.
    for (const f of fichiers.filter(Boolean)) try { fs.unlinkSync(f); } catch {}
    return { ok: true };
  }

  // Ce qu'un utilisateur a le droit de voir. L'administrateur voit tout.
  function viewFor(user) {
    const db = store.db;
    if (isAdmin(user)) return db;
    const clients = db.clients.filter((x) => x.ownerId === user.id);
    const ids = new Set(clients.map((x) => x.id));
    const cat = user.catalogue || user.id;
    const owner = db.users.find((u) => u.id === cat);
    const duClient = (x) => ids.has(x.clientId);
    return {
      rev: db.rev,
      clients,
      procedures: db.procedures.filter(duClient),
      paiements: db.paiements.filter(duClient),
      candidatures: db.candidatures.filter(duClient),
      pieces: db.pieces.filter(duClient),
      taches: db.taches.filter((x) => voitTache(user, x)),
      depenses: db.depenses.filter((x) => x.userId === user.id),
      clotures: db.clotures.filter((x) => x.userId === user.id),
      recurrentes: [],
      // Les services de tous les catalogues sont utilisables par tout le monde (pas les chiffres).
      services: db.services,
      users: db.users.filter((u) => u.id === user.id || db.services.some((s) => s.ownerId === u.id) || u.id === owner?.id),
      settings: {
        agence: db.settings.agence,
        delaiRelance: db.settings.delaiRelance,
        alertesHeures: db.settings.alertesHeures,
        statutsParCatalogue: { [cat]: statutsFor(cat) },
        statuts: statutsFor(cat),
        modeles: db.settings.modeles,
      },
      retraits: (db.retraits || []).filter((x) => x.userId === user.id),
    };
  }

  const scansDir = path.join(store.dataDir, 'scans');
  const piecesDir = path.join(store.dataDir, 'pieces');

  // ---------- Pièces jointes ----------
  async function recevoirPiece(req, url, user) {
    const clientId = str(req.headers['x-client']);
    const procedureId = str(req.headers['x-procedure']);
    let nomRecu;
    try { nomRecu = decodeURIComponent(str(req.headers['x-nom'])); } catch { throw httpError(400, 'Le nom du fichier n\'a pas pu être lu.'); }
    clientOf(user, clientId);
    verifierProcedure(clientId, procedureId);
    const contenu = await lireBrut(req, TAILLE_MAX, 'Ce fichier dépasse 10 Mo. Réduisez-le, puis réessayez.');
    // L'envoi peut durer : on revérifie que la personne et le client sont toujours là.
    const u = authUser(req, url);
    clientOf(u, clientId);
    verifierProcedure(clientId, procedureId);
    const { nom, type } = verifierPiece(nomRecu, contenu);
    const item = { id: uid(), clientId, procedureId, nom, type, taille: contenu.length, fichier: nomFichier(type), ...auteur(u) };
    const chemin = path.join(piecesDir, item.fichier);
    try {
      fs.mkdirSync(piecesDir, { recursive: true });
      fs.writeFileSync(chemin, contenu, { flag: 'wx' });
      store.transact((d) => { d.pieces.push(item); log(u, NOUNS.pieces[0], describe('pieces', item)); });
    } catch (e) {
      try { fs.unlinkSync(chemin); } catch {}
      if (e.status) throw e;
      throw httpError(503, `Le fichier n'a pas pu être enregistré sur le PC principal (${e.code || e.message}). Vérifiez l'espace libre, puis réessayez.`);
    }
    return item;
  }
  function envoyerPiece(res, id, user) {
    const item = store.db.pieces.find((x) => x.id === id);
    if (!item) throw httpError(404, 'Cette pièce jointe n\'existe plus.');
    guard('pieces', item, user);
    const f = cheminSur(piecesDir, item.fichier, NOM_PIECE);
    if (!f || !TYPES[item.type]) throw httpError(404, 'Ce fichier n\'est plus sur le PC principal.');
    return envoyerFichier(res, f, {
      'Content-Type': TYPES[item.type].mime, 'Content-Length': fs.statSync(f).size, 'Content-Disposition': disposition(item.type, item.nom),
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
    });
  }

  // ---------- Clôture de caisse ----------
  function compteCloture(user, demande) {
    const userId = str(demande) || user.id;
    if (userId !== user.id && !isAdmin(user)) throw deny();
    if (!store.db.users.some((u) => u.id === userId)) throw httpError(404, 'Ce compte n\'existe plus.');
    return userId;
  }
  function voirCloture(user, url) {
    const userId = compteCloture(user, url.searchParams.get('userId'));
    const date = str(url.searchParams.get('date')) || today();
    if (!jourOk(date)) throw httpError(400, 'La date de la clôture n\'est pas valide.');
    const lignes = lignesCloture(store.db, date, userId);
    const cloture = store.db.clotures.find((c) => c.userId === userId && c.date === date) || null;
    return { date, userId, lignes, fondPropose: fondPropose(store.db, date, userId), cloture, modifieDepuis: !!cloture && clotureModifiee(cloture, lignes) };
  }
  function cloturer(body, user) {
    if (!isObj(body)) throw httpError(400, 'Les données envoyées ne sont pas valides.');
    const userId = compteCloture(user, body.userId);
    const date = str(body.date) || today();
    if (!jourOk(date)) throw httpError(400, 'La date de la clôture n\'est pas valide.');
    if (date > today()) throw httpError(400, 'Impossible de fermer la caisse d\'un jour à venir.');
    const fond = {};
    for (const d of ['DA', '€']) {
      const v = isObj(body.fond) ? body.fond[d] : 0;
      fond[d] = v == null || v === '' ? 0 : nombre(v, 'Le fond de caisse n\'est pas un nombre valide.');
      if (fond[d] < 0) throw httpError(400, 'Le fond de caisse ne peut pas être négatif.');
    }
    // Montants comptés envoyés par le poste. L'attendu, lui, est toujours recalculé ici.
    const comptes = new Map();
    for (const l of Array.isArray(body.lignes) ? body.lignes : []) {
      if (!isObj(l) || !MODES.includes(l.mode) || !['DA', '€'].includes(l.devise)) throw httpError(400, 'Une ligne de la clôture a un mode de paiement ou une devise inconnus.');
      if (comptes.has(cleLigne(l))) throw httpError(400, `La ligne ${l.mode} (${l.devise}) est envoyée deux fois.`);
      if (l.compte == null || l.compte === '') continue;
      const compte = nombre(l.compte, `Le montant compté pour ${l.mode} (${l.devise}) n'est pas un nombre valide.`);
      if (compte < 0 && l.mode === 'Espèces') throw httpError(400, 'Les espèces comptées ne peuvent pas être négatives.');
      comptes.set(cleLigne(l), compte);
    }
    const lignes = lignesCloture(store.db, date, userId);
    for (const k of comptes.keys()) {
      const [mode, devise] = k.split('|');
      if (!lignes.some((l) => cleLigne(l) === k)) lignes.push({ mode, devise, encaisse: 0, rembourse: 0, fournisseurs: 0, retraits: 0, depenses: 0, attendu: 0 });
    }
    for (const l of lignes) {
      l.fond = l.mode === 'Espèces' ? fond[l.devise] : 0;
      const total = r2(l.attendu + l.fond);
      // Un montant attendu mais pas compté n'est jamais inventé : on le demande.
      if (!comptes.has(cleLigne(l)) && total !== 0) throw httpError(400, `Indiquez le montant compté pour ${l.mode} (${l.devise}) : ${fmt(total, l.devise)} attendus.`);
      l.compte = comptes.get(cleLigne(l)) ?? 0;
      l.ecart = r2(l.compte - total);
    }
    const note = str(body.note).slice(0, 1000);
    const ecarts = (c) => c.lignes.filter((l) => l.ecart !== 0).map((l) => `${l.mode} ${l.ecart > 0 ? '+' : ''}${fmt(l.ecart, l.devise)}`).join(', ') || 'aucun écart';
    return store.transact((d) => {
      const avant = d.clotures.find((c) => c.userId === userId && c.date === date);
      const texteAvant = avant ? ecarts(avant) : '';
      const c = avant || { id: uid(), date, userId, ...auteur(user) };
      Object.assign(c, { fond, lignes, note });
      if (avant) { c.updatedAt = now(); c.updatedBy = user.nom; } else d.clotures.push(c);
      log(user, avant ? 'Clôture de caisse refaite' : 'Clôture de caisse', `${nomUser(userId)}, ${date} : ${ecarts(c)}${avant ? ` (avant : ${texteAvant})` : ''}`);
      return c;
    });
  }

  function changerReglages(body, user) {
    if (!isObj(body)) throw httpError(400, 'Les données envoyées ne sont pas valides.');
    if ('agence' in body && !isObj(body.agence)) throw httpError(400, 'Les informations de l\'agence ne sont pas valides.');
    return store.transact((db) => {
      const s = db.settings;
      if (body.agence) for (const k of Object.keys(s.agence)) if (k in body.agence) s.agence[k] = str(body.agence[k]);
      if (Array.isArray(body.statuts)) {
        const list = [...new Set(body.statuts.filter((x) => typeof x === 'string').map(str).filter(Boolean))];
        for (const p of PROTECTED_STATUTS) if (!list.includes(p)) list.push(p);
        if (!list.length) throw httpError(400, 'Gardez au moins un statut.');
        s.statuts = list;
      }
      if (isObj(body.statutsParCatalogue)) {
        for (const [cat, raw] of Object.entries(body.statutsParCatalogue)) {
          if (!db.users.some((u) => u.id === cat) || !Array.isArray(raw)) continue;
          const list = withProtected([...new Set(raw.filter((x) => typeof x === 'string').map(str).filter(Boolean))]);
          s.statutsParCatalogue[cat] = list;
          const admin = db.users.find((u) => u.role === 'admin');
          if (admin && cat === admin.catalogue) s.statuts = list;
        }
      }
      if (Array.isArray(body.alertesHeures)) {
        const h = [...new Set(body.alertesHeures.map((x) => Math.round(num(x))).filter((x) => x > 0 && x <= 24 * 30))].sort((a, b) => b - a);
        s.alertesHeures = h.length ? h : [48, 24, 3];
      }
      if ('delaiRelance' in body) s.delaiRelance = Math.max(1, Math.round(num(body.delaiRelance)) || 15);
      if ('backupDir' in body) {
        const dir = str(body.backupDir);
        if (dir) {
          try { fs.mkdirSync(dir, { recursive: true }); fs.accessSync(dir, fs.constants.W_OK); }
          catch { throw httpError(400, `Le dossier « ${dir} » n'est pas accessible en écriture sur le PC principal.`); }
        }
        s.backupDir = dir;
      }
      if ('backupKeep' in body) s.backupKeep = Math.max(1, Math.round(num(body.backupKeep)) || 30);
      if (Array.isArray(body.modeles)) {
        s.modeles = body.modeles.filter(isObj).slice(0, 40)
          .map((x) => ({ id: str(x.id) || uid(), titre: str(x.titre).slice(0, 80), texte: str(x.texte).slice(0, 2000) }))
          .filter((x) => x.titre && x.texte);
      }
      log(user, 'Paramètres modifiés', '');
      return s;
    });
  }

  // Pages réservées à l'administrateur.
  const RESERVE = ['journal', 'settings', 'server-info', 'backup', 'disques', 'cle-usb', 'sauvegardes', 'restaurer', 'recurrentes'];

  // Toujours relire store.db après une attente ou une écriture : la transaction peut remplacer l'objet.
  async function handleApi(req, res, url) {
    const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
    const m = req.method;

    if (parts[0] === 'status' && m === 'GET') {
      const db = store.db;
      return send(res, 200, {
        app: 'deniz-voyages-gestion',
        version,
        needsSetup: db.users.length === 0,
        agence: db.settings.agence.nom,
        users: db.users.filter((u) => u.actif !== false).map((u) => ({ id: u.id, nom: u.nom })),
      });
    }
    if (parts[0] === 'mise-a-jour' && m === 'GET' && parts.length === 1) return send(res, 200, await maj.info());
    if (parts[0] === 'mise-a-jour' && m === 'GET' && parts[1] === 'installateur' && parts.length === 2) {
      const f = maj.fichier();
      if (!f) throw httpError(404, 'L\'installateur n\'est pas disponible sur le PC principal.');
      return envoyerFichier(res, f.chemin, {
        'Content-Type': 'application/octet-stream', 'Content-Length': f.taille, 'Content-Disposition': `attachment; filename="${maj.nom}"`,
        'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store',
      });
    }
    if (parts[0] === 'setup' && m === 'POST') {
      const body = await readBody(req);
      if (store.db.users.length) throw httpError(400, 'Le compte administrateur existe déjà.');
      if (!isObj(body)) throw httpError(400, 'Les données envoyées ne sont pas valides.');
      const o = clean('users', { nom: body.nom, pin: body.pin }, {});
      const user = { id: uid(), ...o, admin: true, role: 'admin', actif: true, createdAt: now() };
      user.catalogue = user.id;
      user.createdById = user.id;
      const token = crypto.randomBytes(24).toString('hex');
      store.transact((d) => {
        d.users.push(user);
        migrate(d);
        sessions.set(token, user.id);
        log(user, 'Compte administrateur créé', user.nom);
      });
      return send(res, 200, { token, user: publicUser(user) });
    }
    if (parts[0] === 'login' && m === 'POST') {
      const body = await readBody(req);
      const user = store.db.users.find((u) => u.id === body?.userId && u.actif !== false);
      verifierPin(user, user ? user.id : '?', body?.pin, req);
      const token = crypto.randomBytes(24).toString('hex');
      store.transact(() => { sessions.set(token, user.id); log(user, 'Connexion', ''); });
      return send(res, 200, { token, user: publicUser(user) });
    }

    let user = authUser(req, url);
    const reserve = RESERVE.includes(parts[0]);
    // Lit le corps, puis revérifie la session : elle a pu changer pendant l'envoi (restauration, compte désactivé).
    const corps = async (max) => {
      const b = await readBody(req, max);
      user = authUser(req, url);
      if (reserve && !isAdmin(user)) throw deny();
      return b;
    };

    if (parts[0] === 'logout' && m === 'POST') {
      for (const [t, u] of sessions) if (u === user.id && req.headers.authorization === `Bearer ${t}`) sessions.delete(t);
      return send(res, 200, { ok: true });
    }
    if (parts[0] === 'me' && m === 'GET') return send(res, 200, publicUser(user));
    if (parts[0] === 'rev' && m === 'GET') return send(res, 200, { rev: store.db.rev });
    if (parts[0] === 'all' && m === 'GET') {
      const v = viewFor(user);
      return send(res, 200, {
        rev: store.db.rev,
        moi: user.id, // compte connecté : « Ma journée » s'en sert pour la clôture de caisse
        services: v.services,
        clients: v.clients,
        procedures: v.procedures,
        paiements: v.paiements,
        retraits: v.retraits || [],
        candidatures: v.candidatures,
        taches: v.taches,
        depenses: v.depenses,
        recurrentes: v.recurrentes,
        clotures: v.clotures,
        pieces: v.pieces,
        ...vueAttente(user),
        settings: v.settings,
        users: v.users.map((u) => (isAdmin(user) || u.id === user.id ? publicUser(u) : { id: u.id, nom: u.nom, role: u.role || 'agent', catalogue: u.catalogue || u.id, actif: u.actif !== false })),
      });
    }
    if (reserve && !isAdmin(user)) throw deny();
    if (parts[0] === 'journal' && m === 'GET') {
      const limit = Math.min(5000, num(url.searchParams.get('limit')) || 500);
      return send(res, 200, store.db.journal.slice(0, limit));
    }
    if (parts[0] === 'settings' && m === 'PUT') return send(res, 200, changerReglages(await corps(), user));
    if (parts[0] === 'server-info' && m === 'GET') {
      const dir = sauvegardes.dossierLocal();
      let backups = [];
      try { backups = fs.readdirSync(dir).filter((f) => /^sauvegarde-.*\.json$/.test(f)).sort().reverse(); } catch {}
      return send(res, 200, {
        addresses: lanAddresses(), port, version, dataFile: store.file, backupDir: dir, backups, hostname: os.hostname(), cleUsb: sauvegardes.infoCle(),
      });
    }
    if (parts[0] === 'backup' && m === 'POST') {
      const r = sauvegardes.runBackup(true);
      store.transact(() => log(user, 'Sauvegarde manuelle', r.file));
      const fichiers = await r.fichiers;
      return send(res, 200, { skipped: r.skipped, file: r.file, fichiers });
    }
    if (parts[0] === 'disques' && m === 'GET') return send(res, 200, sauvegardes.disques());
    if (parts[0] === 'cle-usb') {
      if (m === 'POST' && parts.length === 1) { const b = await corps(); return send(res, 200, await sauvegardes.configurerCle(str(b?.lecteur), user)); }
      if (m === 'POST' && parts[1] === 'copier') return send(res, 200, await sauvegardes.copierSurCle(user));
      if (m === 'DELETE' && parts.length === 1) return send(res, 200, sauvegardes.oublierCle(user));
    }
    if (parts[0] === 'sauvegardes' && m === 'GET') return send(res, 200, sauvegardes.lister());
    if (parts[0] === 'restaurer' && m === 'POST') {
      const b = await corps();
      if (!isObj(b)) throw httpError(400, 'Les données envoyées ne sont pas valides.');
      verifierPin(user, user.id, b.pin, req, 403); // 403 et non 401 : se tromper ici ne déconnecte pas
      return send(res, 200, await sauvegardes.restaurer({ source: b.source, fichier: b.fichier, user, jeton: jetonDe(req, url) }));
    }
    if (parts[0] === 'export.xlsx' && m === 'GET') {
      const buf = await exportExcel({ ...viewFor(user), ...vueAttente(user) });
      store.transact(() => log(user, 'Export Excel', ''));
      return send(res, 200, Buffer.from(buf), {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="deniz-voyages-export-${today()}.xlsx"`,
      });
    }
    if (parts[0] === 'cloture' && m === 'GET') return send(res, 200, voirCloture(user, url));
    if (parts[0] === 'clotures' && m === 'POST' && parts.length === 1) return send(res, 200, cloturer(await corps(), user));

    if (parts[0] === 'clients' && parts[2] === 'scan') {
      const id = clientOf(user, parts[1]).id;
      if (m === 'GET') {
        const f = cheminSur(scansDir, store.db.clients.find((x) => x.id === id).scanPasseport, NOM_SCAN);
        if (!f) throw httpError(404, 'Aucun scan de passeport pour ce client.');
        return envoyerFichier(res, f, { 'Content-Type': 'image/jpeg', 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' });
      }
      if (m === 'POST') {
        const body = await corps(15 * 1024 * 1024);
        const mt = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(String(body?.image || ''));
        if (!mt) throw httpError(400, 'Le scan doit être une image JPG ou PNG.');
        const old = cheminSur(scansDir, clientOf(user, id).scanPasseport, NOM_SCAN);
        const name = `${id}-${Date.now()}.jpg`;
        const chemin = path.join(scansDir, name);
        fs.mkdirSync(scansDir, { recursive: true });
        try {
          fs.writeFileSync(chemin, Buffer.from(mt[2], 'base64'));
          store.transact((d) => {
            const it = d.clients.find((x) => x.id === id);
            it.scanPasseport = name;
            log(user, 'Scan du passeport ajouté', clientLabel(it));
          });
        } catch (e) { try { fs.unlinkSync(chemin); } catch {} throw e; }
        if (old && old !== chemin) try { fs.unlinkSync(old); } catch {}
        return send(res, 200, { ok: true, scanPasseport: name });
      }
      if (m === 'DELETE') {
        const old = cheminSur(scansDir, clientOf(user, id).scanPasseport, NOM_SCAN);
        store.transact((d) => { const it = d.clients.find((x) => x.id === id); it.scanPasseport = ''; log(user, 'Scan du passeport supprimé', clientLabel(it)); });
        if (old) try { fs.unlinkSync(old); } catch {}
        return send(res, 200, { ok: true });
      }
    }

    // Doublons : même téléphone (9 derniers chiffres) ou même passeport, dans toute l'agence.
    // Un agent voit le nom seulement pour ses propres clients ; pour les autres, le numéro et l'agent.
    if (parts[0] === 'doublons' && m === 'GET') {
      const db = store.db;
      const tel = phoneKey(url.searchParams.get('tel'));
      const pass = str(url.searchParams.get('passeport')).toUpperCase().replace(/\s/g, '');
      const exclude = str(url.searchParams.get('exclude'));
      const found = db.clients.filter((c) => c.id !== exclude && (
        (tel.length >= 8 && [c.telephone, c.whatsapp].some((x) => phoneKey(x) === tel))
        || (pass.length >= 5 && str(c.passeport).toUpperCase().replace(/\s/g, '') === pass)));
      return send(res, 200, found.slice(0, 5).map((c) => {
        const mine = isAdmin(user) || c.ownerId === user.id;
        return { id: mine ? c.id : '', numero: c.numero, nom: mine ? clientLabel(c) : '', agent: db.users.find((u) => u.id === c.ownerId)?.nom || '',
          par: [c.telephone, c.whatsapp].some((x) => tel.length >= 8 && phoneKey(x) === tel) ? 'téléphone' : 'passeport' };
      }));
    }

    if (parts[0] === 'pieces') {
      if (m === 'POST' && parts.length === 1) return send(res, 200, await recevoirPiece(req, url, user));
      if (m === 'GET' && parts[2] === 'fichier' && parts.length === 3) return envoyerPiece(res, parts[1], user);
    }
    if (parts[0] === 'paiements' && m === 'POST' && parts.length === 3) {
      if (parts[2] === 'annuler') return send(res, 200, annulerPaiement(parts[1], await corps(), user));
      if (parts[2] === 'rembourser') return send(res, 200, rembourserPaiement(parts[1], await corps(), user));
    }

    if (parts[0] === 'inscriptions' && m === 'POST' && parts.length === 3) {
      if (parts[2] === 'rappel') return send(res, 200, rappelerInscription(parts[1], await corps(), user));
      if (parts[2] === 'convertir') return send(res, 200, convertirInscription(parts[1], await corps(), user));
    }

    const col = parts[0];
    if (Object.prototype.hasOwnProperty.call(FIELDS, col)) {
      if (m === 'POST' && parts.length === 1) return send(res, 200, create(col, await corps(), user));
      if (m === 'PUT' && parts[1]) return send(res, 200, update(col, parts[1], await corps(), user));
      if (m === 'DELETE' && parts[1]) return send(res, 200, remove(col, parts[1], user));
    }
    throw httpError(404, 'Action inconnue.');
  }

  const server = http.createServer(async (req, res) => {
    try {
      let url;
      try { url = new URL(req.url, 'http://localhost'); } catch { throw httpError(400, 'Adresse invalide.'); }
      if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
      return serveStatic(req, res, url);
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      if (res.headersSent || res.destroyed) return res.destroy();
      return send(res, status, { error: status === 500 ? `Erreur du serveur : ${e.message}` : e.message, ...(e.extra || {}) });
    }
  });

  // Découverte automatique : les postes secondaires envoient « DENIZ_DISCOVER » en broadcast.
  // Coupée pour les serveurs de test, qu'un vrai poste de l'agence ne doit jamais trouver.
  let udp;
  if (decouverte && process.env.DENIZ_SANS_DECOUVERTE !== '1') {
    try {
      udp = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      udp.on('message', (msg, rinfo) => {
        if (msg.toString() === 'DENIZ_DISCOVER') {
          const reply = Buffer.from(JSON.stringify({ app: 'deniz-voyages-gestion', port, hostname: os.hostname() }));
          udp.send(reply, rinfo.port, rinfo.address);
        }
      });
      udp.on('error', () => {});
      udp.bind(DISCOVERY_PORT);
    } catch {}
  }

  const fermer = () => {
    clearInterval(backupTimer);
    clearInterval(cleTimer);
    try { udp && udp.close(); } catch {}
    server.close();
    server.closeIdleConnections?.();
  };
  return new Promise((resolve, reject) => {
    server.once('error', (e) => { fermer(); reject(e); });
    server.listen(port, host, () => {
      resolve({ port, store, sauvegardes, close: fermer });
    });
  });
}

module.exports = { startServer, DISCOVERY_PORT };
