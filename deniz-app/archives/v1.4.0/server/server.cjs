// Serveur local de Deniz Voyages Gestion.
// Il garde les données dans un fichier JSON, sert l'interface et l'API REST
// aux 4 postes de l'agence sur le réseau local.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const os = require('os');
const dgram = require('dgram');
const { SERVICES, STATUTS } = require('./seed.cjs');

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

const now = () => new Date().toISOString();
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
// Statuts utilisés par les calculs : ils ne peuvent pas être renommés ni supprimés.
const PROTECTED_STATUTS = ['Annulé', 'Documents manquants'];
// Statuts proposés par défaut pour le catalogue d'un nouvel agent (billetterie, hôtel…).
const AGENT_STATUTS = ['Nouveau', 'Réservé', 'En cours', 'Émis', 'Payé au fournisseur', 'Terminé', 'Documents manquants', 'Annulé'];
const withProtected = (list) => { const l = [...list]; for (const s of PROTECTED_STATUTS) if (!l.includes(s)) l.push(s); return l; };
// Messages WhatsApp prêts à envoyer (modifiables dans Paramètres). Variables entre accolades.
const MODELES = [
  { id: 'impaye', titre: 'Reste à payer', texte: 'Bonjour {prenom}, ici {agence}. Il reste {reste} à régler pour votre dossier {service}. Vous pouvez passer à l\'agence quand vous voulez. Merci !' },
  { id: 'rdv', titre: 'Rappel de rendez-vous', texte: 'Bonjour {prenom}, ici {agence}. Rappel : votre rendez-vous pour {service} est le {date_rdv}. Pensez à apporter votre passeport et vos documents.' },
  { id: 'documents', titre: 'Documents manquants', texte: 'Bonjour {prenom}, ici {agence}. Pour avancer votre dossier {service}, il nous manque : {documents}. Merci de nous les apporter rapidement.' },
  { id: 'passeport', titre: 'Passeport à renouveler', texte: 'Bonjour {prenom}, ici {agence}. Votre passeport expire le {expiration_passeport} : il doit encore être valable 6 mois pour voyager. Pensez à le renouveler.' },
  { id: 'pret', titre: 'Dossier prêt', texte: 'Bonjour {prenom}, ici {agence}. Bonne nouvelle : votre dossier {service} est prêt. Vous pouvez passer à l\'agence.' },
  { id: 'libre', titre: 'Message libre', texte: 'Bonjour {prenom}, ici {agence}. ' },
];

// Met à niveau les données de la version 1 (un seul catalogue, pas de propriétaires).
function migrate(db) {
  db.sessions = db.sessions || {};
  db.retraits = Array.isArray(db.retraits) ? db.retraits : [];
  db.settings.alertesHeures = Array.isArray(db.settings.alertesHeures) ? db.settings.alertesHeures : [48, 24, 3];
  db.settings.statutsParCatalogue = db.settings.statutsParCatalogue || {};
  if (!Array.isArray(db.settings.modeles)) db.settings.modeles = MODELES.map((m) => ({ ...m }));
  const admin = db.users.find((u) => u.admin || u.role === 'admin') || db.users[0];
  for (const u of db.users) {
    if (!u.role) u.role = u === admin || u.admin ? 'admin' : 'agent';
    if (u.role === 'admin') u.admin = true;
    if (!u.catalogue) u.catalogue = u.role === 'admin' || !admin ? u.id : admin.id;
  }
  if (admin) {
    for (const s of db.services) if (!s.ownerId) s.ownerId = admin.id;
    for (const cl of db.clients) if (!cl.ownerId) cl.ownerId = admin.id;
    if (!db.settings.statutsParCatalogue[admin.id]) db.settings.statutsParCatalogue[admin.id] = withProtected(db.settings.statuts || []);
  }
  for (const [k, list] of Object.entries(db.settings.statutsParCatalogue)) db.settings.statutsParCatalogue[k] = withProtected(list);
  // Sessions de plus de 60 jours : supprimées.
  const limit = Date.now() - 60 * 86400000;
  for (const [t, s] of Object.entries(db.sessions)) if (!s || s.at < limit || !db.users.some((u) => u.id === s.userId)) delete db.sessions[t];
  db.schema = 2;
  return db;
}
const uid = () => crypto.randomBytes(8).toString('hex');
const num = (v) => {
  const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const str = (v) => (v == null ? '' : String(v).trim());
// 0555 12 34 56, +213 555 12 34 56 et 00213555123456 donnent la même clé : les 9 derniers chiffres.
const phoneKey = (v) => String(v || '').replace(/\D/g, '').slice(-9);

function hashPin(pin, salt = crypto.randomBytes(16).toString('hex')) {
  const hash = crypto.scryptSync(String(pin), salt, 32).toString('hex');
  return { salt, hash };
}
function checkPin(pin, user) {
  const { hash } = hashPin(pin, user.salt);
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), Buffer.from(user.pinHash, 'hex'));
}

// ---------- Calculs (mêmes règles que l'interface) ----------
function procTotals(p, paiements) {
  const paye = paiements.filter((x) => x.procedureId === p.id).reduce((s, x) => s + num(x.montant), 0);
  const brut = num(p.prix);
  const remise = num(p.remise);
  const du = p.statut === 'Annulé' ? paye : Math.max(0, brut - remise);
  return { brut, remise, du, paye, reste: du - paye };
}

// ---------- Stockage ----------
function emptyDb() {
  return {
    schema: 1,
    rev: 1,
    counters: { client: 0, recu: {} },
    users: [],
    services: SERVICES.map(([categorie, nom, prix, devise, details], i) => ({
      id: uid(), categorie, nom, prix, devise, details, actif: true, ordre: i, createdAt: now(),
    })),
    clients: [],
    procedures: [],
    paiements: [],
    journal: [],
    settings: {
      agence: { nom: 'Deniz Voyages', adresse: '', telephone: '', email: '', rc: '', nif: '' },
      statuts: STATUTS.slice(),
      delaiRelance: 15,
      backupDir: '',
      backupKeep: 30,
    },
  };
}

function createStore(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'donnees.json');
  let db;
  let recovered = '';
  if (fs.existsSync(file)) {
    try {
      db = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      // Fichier abîmé : on le met de côté et on repart de la sauvegarde la plus récente.
      const broken = file.replace(/\.json$/, `-abime-${Date.now()}.json`);
      try { fs.copyFileSync(file, broken); } catch {}
      const dir = path.join(dataDir, 'sauvegardes');
      const list = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /^sauvegarde-.*\.json$/.test(f)).sort().reverse() : [];
      for (const f of list) {
        try { db = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')); recovered = f; break; } catch {}
      }
      if (!db) throw new Error(`Le fichier de données est illisible et aucune sauvegarde valide n'a été trouvée. Une copie est dans ${broken}.`);
    }
  } else {
    db = emptyDb();
  }
  for (const s of PROTECTED_STATUTS) if (!db.settings.statuts.includes(s)) db.settings.statuts.push(s);
  migrate(db);
  function write() {
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    for (let i = 0; ; i++) {
      try { fs.renameSync(tmp, file); return; } catch (e) {
        if (i >= 6 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
        sleepSync(120 * (i + 1));
      }
    }
  }
  function save() {
    db.rev += 1;
    write();
  }
  // Exécute une modification : si l'écriture sur disque échoue, la mémoire revient à l'état d'avant.
  function transact(fn) {
    const snapshot = JSON.stringify(db);
    try {
      const out = fn(db);
      save();
      return out;
    } catch (e) {
      db = JSON.parse(snapshot);
      migrate(db);
      if (e.status) throw e;
      const err = new Error(`Les données n'ont pas pu être enregistrées sur le PC principal (${e.code || e.message}). Réessayez dans quelques secondes.`);
      err.status = 503;
      throw err;
    }
  }
  if (!fs.existsSync(file) || recovered) save();
  return { get db() { return db; }, save, transact, file, dataDir, recovered };
}

// ---------- Sauvegardes ----------
function backupDirOf(store) {
  return store.db.settings.backupDir || path.join(store.dataDir, 'sauvegardes');
}
function runBackup(store, force = false) {
  const dir = backupDirOf(store);
  fs.mkdirSync(dir, { recursive: true });
  const name = `sauvegarde-${today()}.json`;
  const target = path.join(dir, name);
  if (!force && fs.existsSync(target)) return { skipped: true, file: target };
  fs.copyFileSync(store.file, target);
  const keep = Math.max(1, num(store.db.settings.backupKeep) || 30);
  const files = fs.readdirSync(dir).filter((f) => /^sauvegarde-\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort();
  files.slice(0, Math.max(0, files.length - keep)).forEach((f) => fs.unlinkSync(path.join(dir, f)));
  return { skipped: false, file: target };
}

// ---------- Champs autorisés ----------
const FIELDS = {
  clients: ['dateInscription', 'nom', 'prenom', 'dateNaissance', 'telephone', 'whatsapp', 'email', 'mdpEmail',
    'passeport', 'passeportDelivrance', 'passeportExpiration', 'nationalite', 'sexe', 'ville', 'niveauEtudes', 'paysVise', 'remarques', 'comptes', 'ownerId', 'dernierContact', 'relanceApres'],
  procedures: ['clientId', 'serviceId', 'nom', 'categorie', 'prix', 'devise', 'remise', 'statut', 'dateAjout',
    'dateRdv', 'notes', 'coutFournisseur', 'dateDepart', 'dateRetour', 'nbVoyageurs', 'annulerAvant', 'annulerNote', 'annulationEtat', 'checklist',
    'fournisseur', 'fournisseurAvant', 'reglementsFournisseur', 'pnr', 'compagnie', 'vol', 'numeroBillet', 'limiteEmission', 'emisLe'],
  paiements: ['procedureId', 'montant', 'date', 'mode', 'note'],
  // Argent qu'un membre de l'équipe prend pour lui dans la caisse (avance, salaire, dépense personnelle).
  retraits: ['userId', 'montant', 'devise', 'date', 'mode', 'note'],
  services: ['categorie', 'nom', 'prix', 'devise', 'details', 'actif', 'ordre', 'prixLibre', 'ownerId', 'checklist', 'avecFournisseur', 'fournisseurDefaut'],
  users: ['nom', 'pin', 'actif', 'role', 'catalogue'],
};

function pick(col, body) {
  if (!isObj(body)) throw httpError(400, 'Les données envoyées ne sont pas valides.');
  const out = {};
  for (const k of FIELDS[col]) if (k in body) out[k] = body[k];
  return out;
}

function clean(col, o, existing) {
  if (col === 'clients') {
    for (const k of Object.keys(o)) if (k !== 'comptes') o[k] = str(o[k]);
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
    if ('devise' in o && !['DA', '€'].includes(o.devise)) throw httpError(400, 'La devise doit être DA ou €.');
    if ((o.prix ?? 0) < 0 || (o.remise ?? 0) < 0) throw httpError(400, 'Le prix et la remise ne peuvent pas être négatifs.');
    if ('coutFournisseur' in o) o.coutFournisseur = str(o.coutFournisseur) === '' ? '' : num(o.coutFournisseur);
    if ((o.coutFournisseur || 0) < 0) throw httpError(400, 'Le coût fournisseur ne peut pas être négatif.');
    if ('fournisseur' in o) o.fournisseur = str(o.fournisseur).slice(0, 120);
    for (const k of ['pnr', 'compagnie', 'vol', 'numeroBillet']) if (k in o) o[k] = str(o[k]).slice(0, 80);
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
    if ('checklist' in o) {
      o.checklist = (Array.isArray(o.checklist) ? o.checklist : []).filter(isObj).slice(0, 80)
        .map((x) => ({ label: str(x.label).slice(0, 200), fait: !!x.fait, le: x.fait ? str(x.le) || today() : '' }))
        .filter((x) => x.label);
    }
    if ('nbVoyageurs' in o) o.nbVoyageurs = str(o.nbVoyageurs) === '' ? '' : Math.max(1, Math.round(num(o.nbVoyageurs)));
    if ('annulationEtat' in o && !['', 'annule', 'garde'].includes(o.annulationEtat)) throw httpError(400, 'État d\'annulation inconnu.');
    if (o.annulerAvant && !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(o.annulerAvant)) throw httpError(400, 'La date limite d\'annulation n\'est pas valide.');
    if ('prix' in o && !existing.id && o.prixLibreVide) delete o.prixLibreVide;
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
    if ('devise' in o && !['DA', '€'].includes(o.devise)) throw httpError(400, 'La devise doit être DA ou €.');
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
    if ('devise' in o && !['DA', '€'].includes(o.devise)) throw httpError(400, 'La devise doit être DA ou €.');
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
  return o;
}

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

const publicUser = (u) => ({ id: u.id, nom: u.nom, actif: u.actif !== false, admin: u.role === 'admin', role: u.role || 'agent', catalogue: u.catalogue || u.id, createdAt: u.createdAt });
const isAdmin = (u) => u?.role === 'admin';
const clientLabel = (c) => [c?.nom, c?.prenom].filter(Boolean).join(' ') || 'client';
const fmt = (n, d) => `${Math.round(num(n)).toLocaleString('fr-FR').replace(/ | /g, ' ')} ${d}`;

// ---------- Serveur HTTP ----------
function startServer({ dataDir, staticDir, port = 5170, host = '0.0.0.0' }) {
  const store = createStore(dataDir);
  // Sessions gardées dans les données : un redémarrage du PC principal ne déconnecte plus les postes.
  const sessions = {
    get: (t) => store.db.sessions[t]?.userId,
    set: (t, userId) => { store.db.sessions[t] = { userId, at: Date.now() }; },
    delete: (t) => { delete store.db.sessions[t]; },
    *[Symbol.iterator]() { for (const [t, s] of Object.entries(store.db.sessions)) yield [t, s.userId]; },
  };
  const attempts = new Map(); // utilisateur|IP -> essais ratés

  try { runBackup(store); } catch (e) { console.error('Sauvegarde impossible :', e.message); }
  const backupTimer = setInterval(() => {
    try { runBackup(store); } catch (e) { console.error('Sauvegarde impossible :', e.message); }
    }, 60 * 60 * 1000);

  function log(user, action, details = '') {
    store.db.journal.unshift({ id: uid(), date: now(), userId: user?.id || '', userNom: user?.nom || 'Système', action, details });
    if (store.db.journal.length > 5000) store.db.journal.length = 5000;
  }

  function send(res, status, data, headers = {}) {
    const body = typeof data === 'string' || Buffer.isBuffer(data) ? data : JSON.stringify(data);
    res.writeHead(status, {
      'Content-Type': typeof data === 'object' && !Buffer.isBuffer(data) ? 'application/json; charset=utf-8' : 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
      ...headers,
    });
    res.end(body);
  }

  function readBody(req, max = 5 * 1024 * 1024) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > max) { reject(httpError(413, 'Requête trop volumineuse.')); req.destroy(); return; }
        chunks.push(c);
      });
      req.on('end', () => {
        if (!chunks.length) return resolve({});
        try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(httpError(400, 'Les données n\'ont pas pu être lues. Réessayez.')); }
      });
      req.on('error', reject);
    });
  }

  function authUser(req, url) {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : url.searchParams.get('t');
    const userId = token && sessions.get(token);
    const user = userId && store.db.users.find((u) => u.id === userId && u.actif !== false);
    if (!user) throw httpError(401, 'Votre session a expiré. Reconnectez-vous.');
    return user;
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
    if (rel === '/') rel = '/index.html';
    const file = path.normalize(path.join(staticDir, rel));
    if (!file.startsWith(path.normalize(staticDir) + path.sep)) return send(res, 403, 'Interdit');
    let target = file;
    if (!fs.existsSync(target) || fs.statSync(target).isDirectory()) target = path.join(staticDir, 'index.html');
    const ext = path.extname(target).toLowerCase();
    res.writeHead(200, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': ext === '.html' ? 'no-store' : rel.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    fs.createReadStream(target).pipe(res);
  }

  function describe(col, item) {
    const db = store.db; // lu à chaque appel (la transaction peut remplacer l'objet)
    if (col === 'clients') return `${clientLabel(item)} (${item.numero})`;
    if (col === 'procedures') return `${item.nom} pour ${clientLabel(db.clients.find((c) => c.id === item.clientId))}`;
    if (col === 'paiements') {
      const c = db.clients.find((x) => x.id === item.clientId);
      return `${fmt(item.montant, item.devise)} de ${clientLabel(c)} (reçu ${item.recu})`;
    }
    if (col === 'services') return `${item.nom} : ${fmt(item.prix, item.devise)}`;
    if (col === 'users') return item.nom;
    if (col === 'retraits') return `${fmt(item.montant, item.devise)} pris par ${db.users.find((u) => u.id === item.userId)?.nom || '?'}${item.note ? ` (${item.note})` : ''}`;
    return '';
  }
  const NOUNS = {
    clients: ['Client ajouté', 'Client modifié', 'Client supprimé'],
    procedures: ['Procédure ajoutée', 'Procédure modifiée', 'Procédure supprimée'],
    paiements: ['Versement enregistré', 'Versement modifié', 'Versement supprimé'],
    services: ['Service ajouté', 'Service modifié', 'Service supprimé'],
    users: ['Utilisateur ajouté', 'Utilisateur modifié', 'Utilisateur supprimé'],
    retraits: ['Retrait de caisse', 'Retrait de caisse modifié', 'Retrait de caisse supprimé'],
  };
  // Argent déjà encaissé ou retiré : un agent ne peut le modifier ou le supprimer que dans les 24 h.
  const DAY = 24 * 3600 * 1000;
  const tooOld = (it) => Date.now() - Date.parse(it.createdAt || 0) > DAY;
  function lockMoney(col, item, user, action) {
    if (isAdmin(user)) return;
    const db = store.db;
    const msg = (what) => httpError(403, `${what} a plus de 24 h : seul l'administrateur peut le ${action === 'delete' ? 'supprimer' : 'modifier'}.`);
    if ((col === 'paiements' || col === 'retraits') && tooOld(item)) throw msg(col === 'paiements' ? `Le versement ${item.recu}` : 'Ce retrait de caisse');
    if (action === 'delete' && col === 'procedures' && db.paiements.some((p) => p.procedureId === item.id && tooOld(p))) {
      throw httpError(403, 'Cette procédure a des versements de plus de 24 h : seul l\'administrateur peut la supprimer. Passez-la plutôt en « Annulé ».');
    }
    if (action === 'delete' && col === 'clients' && db.paiements.some((p) => p.clientId === item.id && tooOld(p))) {
      throw httpError(403, 'Ce client a des versements de plus de 24 h : seul l\'administrateur peut le supprimer.');
    }
  }

  const deny = () => httpError(403, 'Cette action est réservée à l\'administrateur.');
  const catalogueOf = (userId) => store.db.users.find((u) => u.id === userId)?.catalogue || userId;
  const statutsFor = (catId) => store.db.settings.statutsParCatalogue[catId] || withProtected(AGENT_STATUTS);
  function clientOf(user, clientId) {
    const cl = store.db.clients.find((x) => x.id === clientId);
    if (!cl || (!isAdmin(user) && cl.ownerId !== user.id)) throw httpError(404, 'Client introuvable.');
    return cl;
  }
  // Vérifie qu'un utilisateur peut toucher un élément existant.
  function guard(col, item, user) {
    if (isAdmin(user)) return;
    const db = store.db;
    if (col === 'users') { if (item.id !== user.id) throw deny(); return; }
    if (col === 'services') { if (item.ownerId !== user.id || user.catalogue !== user.id) throw httpError(403, 'Vous ne pouvez modifier que votre propre catalogue.'); return; }
    if (col === 'clients') { if (item.ownerId !== user.id) throw httpError(404, 'Client introuvable.'); return; }
    if (col === 'procedures' || col === 'paiements') clientOf(user, item.clientId);
    if (col === 'retraits' && item.userId !== user.id) throw httpError(404, 'Retrait introuvable.');
    void db;
  }

  function create(col, body, user) {
    const db = store.db; // lu à chaque appel (la transaction peut remplacer l'objet)
    if (col === 'users' && !isAdmin(user)) throw deny();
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
    const item = { id: uid(), ...o, createdAt: now(), createdBy: user.nom };
    if (col === 'clients') {
      db.counters.client += 1;
      item.numero = `DV-${String(db.counters.client).padStart(4, '0')}`;
      item.dateInscription = item.dateInscription || today();
      item.comptes = item.comptes || [];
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
    }
    if (col === 'paiements') {
      const proc = db.procedures.find((p) => p.id === item.procedureId);
      if (!proc) throw httpError(400, 'Choisissez la procédure concernée par ce versement.');
      clientOf(user, proc.clientId);
      item.clientId = proc.clientId;
      item.devise = proc.devise;
      item.date = item.date || today();
      item.mode = item.mode || 'Espèces';
      const year = item.date.slice(0, 4);
      db.counters.recu[year] = (db.counters.recu[year] || 0) + 1;
      item.recu = `R-${year}-${String(db.counters.recu[year]).padStart(4, '0')}`;
    }
    if (col === 'retraits') {
      item.userId = isAdmin(user) && db.users.some((u) => u.id === item.userId) ? item.userId : user.id;
      item.devise = item.devise || 'DA';
      item.date = item.date || today();
      item.mode = item.mode || 'Espèces';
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
    store.transact((d) => {
      if (col === 'users' && item.catalogue === item.id && !d.settings.statutsParCatalogue[item.id]) d.settings.statutsParCatalogue[item.id] = withProtected(AGENT_STATUTS);
      d[col].push(item);
      log(user, NOUNS[col][0], describe(col, item));
    });
    return col === 'users' ? publicUser(item) : item;
  }

  function update(col, id, body, user) {
    const db = store.db; // lu à chaque appel (la transaction peut remplacer l'objet)
    const item = db[col].find((x) => x.id === id);
    if (!item) throw httpError(404, 'Cette fiche n\'existe plus : un collègue l\'a peut-être supprimée.');
    guard(col, item, user);
    lockMoney(col, item, user, 'update');
    const patch = pick(col, body);
    if (col === 'procedures') delete patch.clientId;
    if (col === 'paiements') delete patch.procedureId;
    if (!isAdmin(user)) { delete patch.ownerId; delete patch.role; delete patch.catalogue; if (col === 'users') { delete patch.nom; delete patch.actif; } if (col === 'retraits') delete patch.userId; }
    if (col === 'retraits' && 'userId' in patch && !db.users.some((u) => u.id === patch.userId)) delete patch.userId;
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
    const before = { ...item };
    // Règlements fournisseur : on note qui a saisi chaque nouveau règlement.
    const oldRegl = new Set((item.reglementsFournisseur || []).map((x) => x.id));
    const newRegl = col === 'procedures' && o.reglementsFournisseur ? o.reglementsFournisseur.filter((x) => !oldRegl.has(x.id)) : [];
    newRegl.forEach((x) => { x.par = user.nom; });
    if (col === 'procedures' && o.reglementsFournisseur) {
      const prev = new Map((item.reglementsFournisseur || []).map((x) => [x.id, x]));
      o.reglementsFournisseur.forEach((x) => { if (prev.has(x.id)) x.par = prev.get(x.id).par || x.par; });
    }
    const result = store.transact((d) => {
      const it = d[col].find((x) => x.id === id);
      Object.assign(it, o, { updatedAt: now(), updatedBy: user.nom });
      if (col === 'procedures' && 'annulationEtat' in patch) { it.annulationPar = patch.annulationPar; it.annulationLe = patch.annulationLe; }
      if (col === 'users') { it.admin = it.role === 'admin'; if (it.catalogue === it.id && !d.settings.statutsParCatalogue[it.id]) d.settings.statutsParCatalogue[it.id] = withProtected(AGENT_STATUTS); }
      if (col === 'users' && !d.users.some((u) => u.role === 'admin' && u.actif !== false)) throw httpError(400, 'Il doit rester au moins un administrateur actif.');
      if (col === 'users' && it.actif === false && d.users.filter((u) => u.actif !== false).length === 0) {
        throw httpError(400, 'Il doit rester au moins un utilisateur actif.');
      }
      // La devise d'une procédure s'applique aussi à ses versements.
      if (col === 'procedures' && before.devise !== it.devise) {
        d.paiements.forEach((v) => { if (v.procedureId === it.id) v.devise = it.devise; });
      }
      let details = describe(col, it);
      if (col === 'procedures' && before.statut !== it.statut) details += ` : statut « ${before.statut} » → « ${it.statut} »`;
      if (col === 'procedures' && before.annulationEtat !== it.annulationEtat && it.annulationEtat) details += it.annulationEtat === 'annule' ? ' : réservation annulée à temps' : ' : réservation gardée';
      if (col === 'procedures' && !before.emisLe && it.emisLe) details += ` : billet émis${it.pnr ? ` (PNR ${it.pnr})` : ''}`;
      if (col === 'clients' && before.dernierContact !== it.dernierContact && it.dernierContact) details += ' : client relancé';
      if (newRegl.length) details += ` : règlement fournisseur${it.fournisseur ? ` (${it.fournisseur})` : ''} de ${newRegl.map((x) => `${x.montant} ${it.devise}`).join(' + ')}`;
      log(user, NOUNS[col][1], details);
      return it;
    });
    return col === 'users' ? publicUser(result) : result;
  }

  function remove(col, id, user) {
    const db = store.db; // lu à chaque appel (la transaction peut remplacer l'objet)
    const item = db[col].find((x) => x.id === id);
    if (!item) throw httpError(404, 'Cette fiche n\'existe plus.');
    if (col === 'users' && !isAdmin(user)) throw deny();
    guard(col, item, user);
    lockMoney(col, item, user, 'delete');
    if (col === 'users') {
      if (store.db.clients.some((x) => x.ownerId === id)) throw httpError(400, 'Ce compte a encore des clients. Désactivez-le, ou attribuez ses clients à un autre compte avant de le supprimer.');
      if (store.db.users.some((u) => u.id !== id && u.catalogue === id)) throw httpError(400, 'Un autre compte vend les services de ce compte. Changez d\'abord son catalogue.');
      if (db.users.length <= 1) throw httpError(400, 'Impossible de supprimer le dernier utilisateur.');
      if (item.id === user.id) throw httpError(400, 'Vous ne pouvez pas supprimer votre propre compte.');
      for (const [t, u] of sessions) if (u === id) sessions.delete(t);
    }
    const details = describe(col, item);
    store.transact((d) => {
      d[col] = d[col].filter((x) => x.id !== id);
      if (col === 'clients') {
        const scan = scanFile(item.scanPasseport);
        if (scan) try { fs.unlinkSync(scan); } catch {}
        const procIds = new Set(d.procedures.filter((p) => p.clientId === id).map((p) => p.id));
        d.procedures = d.procedures.filter((p) => p.clientId !== id);
        d.paiements = d.paiements.filter((p) => !procIds.has(p.procedureId));
      }
      if (col === 'procedures') d.paiements = d.paiements.filter((p) => p.procedureId !== id);
      log(user, NOUNS[col][2], details);
    });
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
    return {
      rev: db.rev,
      clients,
      procedures: db.procedures.filter((x) => ids.has(x.clientId)),
      paiements: db.paiements.filter((x) => ids.has(x.clientId)),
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
  function scanFile(name) {
    const f = path.join(scansDir, path.basename(String(name || '')));
    return f.startsWith(scansDir + path.sep) && fs.existsSync(f) ? f : null;
  }

  async function exportExcel(db) {
    const ExcelJS = require('exceljs');
    const wb = new ExcelJS.Workbook();
    wb.creator = 'Deniz Voyages Gestion';
    const head = (ws) => {
      ws.getRow(1).font = { bold: true, color: { argb: 'FFFFFFFF' } };
      ws.getRow(1).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF123A57' } };
      ws.views = [{ state: 'frozen', ySplit: 1 }];
    };
    const totalsFor = (clientId) => {
      const t = { DA: { du: 0, paye: 0, reste: 0 }, '€': { du: 0, paye: 0, reste: 0 } };
      for (const p of db.procedures.filter((x) => x.clientId === clientId)) {
        const r = procTotals(p, db.paiements);
        const b = t[p.devise] || t.DA;
        b.du += r.du; b.paye += r.paye; b.reste += r.reste;
      }
      return t;
    };

    const wc = wb.addWorksheet('Clients');
    wc.columns = [
      ['N°', 'numero', 10], ['Inscription', 'dateInscription', 12], ['Nom', 'nom', 18], ['Prénom', 'prenom', 16],
      ['Naissance', 'dateNaissance', 12], ['Téléphone', 'telephone', 15], ['WhatsApp', 'whatsapp', 15],
      ['Email', 'email', 26], ['Mot de passe email', 'mdpEmail', 18], ['Comptes plateformes', 'comptes', 40],
      ['Passeport', 'passeport', 14], ['Passeport délivré le', 'passeportDelivrance', 14], ['Passeport expire le', 'passeportExpiration', 14], ['Ville / wilaya', 'ville', 14], ["Niveau d'études", 'niveauEtudes', 16],
      ['Pays visé', 'paysVise', 14], ['Procédures', 'procs', 40], ['Total DA', 'duDA', 12], ['Payé DA', 'payeDA', 12],
      ['Reste DA', 'resteDA', 12], ['Total €', 'duEUR', 10], ['Payé €', 'payeEUR', 10], ['Reste €', 'resteEUR', 10],
      ['Remarques', 'remarques', 30], ['Agent', 'agent', 14],
    ].map(([header, key, width]) => ({ header, key, width }));
    for (const c of db.clients) {
      const t = totalsFor(c.id);
      wc.addRow({
        ...c,
        comptes: (c.comptes || []).map((a) => `${a.plateforme} : ${a.identifiant} / ${a.motDePasse}`).join('\n'),
        procs: db.procedures.filter((p) => p.clientId === c.id).map((p) => `${p.nom} (${p.statut})`).join('\n'),
        duDA: t.DA.du, payeDA: t.DA.paye, resteDA: t.DA.reste,
        duEUR: t['€'].du, payeEUR: t['€'].paye, resteEUR: t['€'].reste,
        agent: db.users.find((u) => u.id === c.ownerId)?.nom || '',
      });
    }
    head(wc);

    const wp = wb.addWorksheet('Procédures');
    wp.columns = [
      ['Client', 'client', 24], ['N° client', 'numero', 10], ['Procédure', 'nom', 34], ['Catégorie', 'categorie', 16],
      ['Ajoutée le', 'dateAjout', 12], ['Statut', 'statut', 18], ['Rendez-vous', 'dateRdv', 12], ['Prix', 'prix', 12],
      ['Remise', 'remise', 10], ['Total dû', 'du', 12], ['Payé', 'paye', 12], ['Reste', 'reste', 12], ['Devise', 'devise', 8],
      ['Fournisseur', 'fournisseur', 20], ['Coût fournisseur', 'coutFournisseur', 14], ['Payé au fournisseur', 'payeFourn', 14],
      ['Reste fournisseur', 'resteFourn', 14], ['Payer fournisseur avant', 'fournisseurAvant', 14],
      ['Marge', 'marge', 12], ['Départ', 'dateDepart', 12], ['Retour', 'dateRetour', 12],
      ['Voyageurs', 'nbVoyageurs', 10], ['À annuler avant', 'annulerAvant', 16],
      ['PNR', 'pnr', 10], ['Compagnie', 'compagnie', 16], ['Vol', 'vol', 12], ['N° de billet', 'numeroBillet', 16],
      ['Émettre avant', 'limiteEmissionTxt', 16], ['Émis le', 'emisLe', 12], ['Notes', 'notes', 30],
    ].map(([header, key, width]) => ({ header, key, width }));
    for (const p of db.procedures) {
      const c = db.clients.find((x) => x.id === p.clientId);
      const t = procTotals(p, db.paiements);
      const sansCout = p.coutFournisseur === '' || p.coutFournisseur == null;
      const payeFourn = (p.reglementsFournisseur || []).reduce((s, x) => s + num(x.montant), 0);
      wp.addRow({ ...p, ...t, client: clientLabel(c), numero: c?.numero, marge: sansCout || p.statut === 'Annulé' ? '' : t.du - num(p.coutFournisseur), annulerAvant: (p.annulerAvant || '').replace('T', ' '), limiteEmissionTxt: (p.limiteEmission || '').replace('T', ' '),
        payeFourn: payeFourn || '', resteFourn: sansCout ? '' : p.statut === 'Annulé' ? 0 : Math.max(0, num(p.coutFournisseur) - payeFourn) });
    }
    head(wp);

    const wf = wb.addWorksheet('Règlements fournisseurs');
    wf.columns = [
      ['Date', 'date', 12], ['Fournisseur', 'fournisseur', 22], ['Client', 'client', 24], ['Procédure', 'proc', 34],
      ['Montant', 'montant', 12], ['Devise', 'devise', 8], ['Mode', 'mode', 14], ['Saisi par', 'par', 14], ['Note', 'note', 30],
    ].map(([header, key, width]) => ({ header, key, width }));
    for (const p of db.procedures) {
      const c = db.clients.find((x) => x.id === p.clientId);
      for (const r of p.reglementsFournisseur || []) wf.addRow({ ...r, fournisseur: p.fournisseur, client: clientLabel(c), proc: p.nom, devise: p.devise });
    }
    head(wf);

    const wr = wb.addWorksheet('Retraits de caisse');
    wr.columns = [
      ['Date', 'date', 12], ['Pris par', 'qui', 18], ['Montant', 'montant', 12], ['Devise', 'devise', 8], ['Mode', 'mode', 14],
      ['Note', 'note', 34], ['Saisi par', 'createdBy', 14],
    ].map(([header, key, width]) => ({ header, key, width }));
    for (const r of (db.retraits || []).slice().sort((a, b) => a.date.localeCompare(b.date))) {
      wr.addRow({ ...r, qui: db.users.find((u) => u.id === r.userId)?.nom || '' });
    }
    head(wr);

    const wv = wb.addWorksheet('Versements');
    wv.columns = [
      ['Reçu', 'recu', 14], ['Date', 'date', 12], ['Client', 'client', 24], ['Procédure', 'proc', 34],
      ['Montant', 'montant', 12], ['Devise', 'devise', 8], ['Mode', 'mode', 14], ['Saisi par', 'createdBy', 14], ['Note', 'note', 30],
    ].map(([header, key, width]) => ({ header, key, width }));
    for (const v of db.paiements) {
      const c = db.clients.find((x) => x.id === v.clientId);
      const p = db.procedures.find((x) => x.id === v.procedureId);
      wv.addRow({ ...v, client: clientLabel(c), proc: p?.nom });
    }
    head(wv);

    const ws = wb.addWorksheet('Services');
    ws.columns = [
      ['Catégorie', 'categorie', 18], ['Service', 'nom', 40], ['Prix', 'prix', 12], ['Devise', 'devise', 8],
      ['Détails', 'details', 50], ['Actif', 'actifTxt', 8], ['Catalogue de', 'owner', 14],
    ].map(([header, key, width]) => ({ header, key, width }));
    for (const s of db.services) ws.addRow({ ...s, prix: s.prixLibre ? 'Prix libre' : s.prix, actifTxt: s.actif === false ? 'Non' : 'Oui', owner: db.users.find((u) => u.id === s.ownerId)?.nom || '' });
    head(ws);

    return wb.xlsx.writeBuffer();
  }

  async function handleApi(req, res, url) {
    const db = store.db; // lu à chaque appel (la transaction peut remplacer l'objet)
    const parts = url.pathname.replace(/^\/api\/?/, '').split('/').filter(Boolean);
    const m = req.method;

    if (parts[0] === 'status' && m === 'GET') {
      return send(res, 200, {
        app: 'deniz-voyages-gestion',
        needsSetup: db.users.length === 0,
        agence: db.settings.agence.nom,
        users: db.users.filter((u) => u.actif !== false).map((u) => ({ id: u.id, nom: u.nom })),
      });
    }
    if (parts[0] === 'setup' && m === 'POST') {
      const body = await readBody(req);
      if (store.db.users.length) throw httpError(400, 'Le compte administrateur existe déjà.');
      const o = clean('users', { nom: body.nom, pin: body.pin }, {});
      const user = { id: uid(), ...o, admin: true, role: 'admin', actif: true, createdAt: now() };
      user.catalogue = user.id;
      db.users.push(user);
      migrate(db);
      log(user, 'Compte administrateur créé', user.nom);
      store.save();
      const token = crypto.randomBytes(24).toString('hex');
      sessions.set(token, user.id);
      return send(res, 200, { token, user: publicUser(user) });
    }
    if (parts[0] === 'login' && m === 'POST') {
      const body = await readBody(req);
      const user = db.users.find((u) => u.id === body?.userId && u.actif !== false);
      const key = `${body?.userId}|${req.socket.remoteAddress}`;
      const lock = attempts.get(key);
      if (lock && lock.until > Date.now()) {
        throw httpError(429, `Trop d'essais. Réessayez dans ${Math.ceil((lock.until - Date.now()) / 1000)} secondes.`);
      }
      if (!user || !checkPin(str(body?.pin), user)) {
        const a = attempts.get(key) || { n: 0, until: 0 };
        a.n += 1;
        if (a.n >= 5) { a.until = Date.now() + 60000 * Math.min(10, a.n - 4); }
        attempts.set(key, a);
        if (user) { log(user, 'Code PIN incorrect', `depuis ${req.socket.remoteAddress}`); try { store.save(); } catch {} }
        throw httpError(401, a.n >= 5 ? 'Code PIN incorrect. Accès bloqué 1 minute.' : 'Code PIN incorrect.');
      }
      attempts.delete(key);
      const token = crypto.randomBytes(24).toString('hex');
      sessions.set(token, user.id);
      log(user, 'Connexion', '');
      store.save();
      return send(res, 200, { token, user: publicUser(user) });
    }

    const user = authUser(req, url);

    if (parts[0] === 'logout' && m === 'POST') {
      for (const [t, u] of sessions) if (u === user.id && req.headers.authorization === `Bearer ${t}`) sessions.delete(t);
      return send(res, 200, { ok: true });
    }
    if (parts[0] === 'me' && m === 'GET') return send(res, 200, publicUser(user));
    if (parts[0] === 'rev' && m === 'GET') return send(res, 200, { rev: db.rev });
    if (parts[0] === 'all' && m === 'GET') {
      const v = viewFor(user);
      return send(res, 200, {
        rev: db.rev,
        services: v.services,
        clients: v.clients,
        procedures: v.procedures,
        paiements: v.paiements,
        retraits: v.retraits || [],
        settings: v.settings,
        users: v.users.map((u) => (isAdmin(user) || u.id === user.id ? publicUser(u) : { id: u.id, nom: u.nom, role: u.role || 'agent', catalogue: u.catalogue || u.id, actif: u.actif !== false })),
      });
    }
    // Pages réservées à l'administrateur.
    if (['journal', 'settings', 'server-info', 'backup'].includes(parts[0]) && !isAdmin(user)) throw deny();
    if (parts[0] === 'journal' && m === 'GET') {
      const limit = Math.min(5000, num(url.searchParams.get('limit')) || 500);
      return send(res, 200, db.journal.slice(0, limit));
    }
    if (parts[0] === 'settings' && m === 'PUT') {
      const body = await readBody(req);
      if (!isObj(body)) throw httpError(400, 'Les données envoyées ne sont pas valides.');
      if ('agence' in body && !isObj(body.agence)) throw httpError(400, 'Les informations de l\'agence ne sont pas valides.');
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
      store.save();
      return send(res, 200, s);
    }
    if (parts[0] === 'server-info' && m === 'GET') {
      const dir = backupDirOf(store);
      let backups = [];
      try { backups = fs.readdirSync(dir).filter((f) => f.startsWith('sauvegarde-')).sort().reverse(); } catch {}
      return send(res, 200, {
        addresses: lanAddresses(), port, dataFile: store.file, backupDir: dir, backups, hostname: os.hostname(),
      });
    }
    if (parts[0] === 'backup' && m === 'POST') {
      const r = runBackup(store, true);
      log(user, 'Sauvegarde manuelle', r.file);
      store.save();
      return send(res, 200, r);
    }
    if (parts[0] === 'export.xlsx' && m === 'GET') {
      const buf = await exportExcel(viewFor(user));
      log(user, 'Export Excel', '');
      store.save();
      return send(res, 200, Buffer.from(buf), {
        'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'Content-Disposition': `attachment; filename="deniz-voyages-export-${today()}.xlsx"`,
      });
    }

    if (parts[0] === 'clients' && parts[2] === 'scan') {
      const cl = clientOf(user, parts[1]);
      if (m === 'GET') {
        const f = scanFile(cl.scanPasseport);
        if (!f) throw httpError(404, 'Aucun scan de passeport pour ce client.');
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' });
        return fs.createReadStream(f).pipe(res);
      }
      if (m === 'POST') {
        const body = await readBody(req, 15 * 1024 * 1024);
        const mt = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(String(body?.image || ''));
        if (!mt) throw httpError(400, 'Le scan doit être une image JPG ou PNG.');
        fs.mkdirSync(scansDir, { recursive: true });
        const name = `${cl.id}-${Date.now()}.jpg`;
        fs.writeFileSync(path.join(scansDir, name), Buffer.from(mt[2], 'base64'));
        const old = scanFile(cl.scanPasseport);
        store.transact((d) => {
          const it = d.clients.find((x) => x.id === cl.id);
          it.scanPasseport = name;
          log(user, 'Scan du passeport ajouté', clientLabel(it));
        });
        if (old) try { fs.unlinkSync(old); } catch {}
        return send(res, 200, { ok: true, scanPasseport: name });
      }
      if (m === 'DELETE') {
        const old = scanFile(cl.scanPasseport);
        store.transact((d) => { const it = d.clients.find((x) => x.id === cl.id); it.scanPasseport = ''; log(user, 'Scan du passeport supprimé', clientLabel(it)); });
        if (old) try { fs.unlinkSync(old); } catch {}
        return send(res, 200, { ok: true });
      }
    }

    // Doublons : même téléphone (9 derniers chiffres) ou même passeport, dans toute l'agence.
    // Un agent voit le nom seulement pour ses propres clients ; pour les autres, le numéro et l'agent.
    if (parts[0] === 'doublons' && m === 'GET') {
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

    const col = parts[0];
    if (FIELDS[col]) {
      if (m === 'POST' && parts.length === 1) return send(res, 200, create(col, await readBody(req), user));
      if (m === 'PUT' && parts[1]) return send(res, 200, update(col, parts[1], await readBody(req), user));
      if (m === 'DELETE' && parts[1]) return send(res, 200, remove(col, parts[1], user));
    }
    throw httpError(404, 'Action inconnue.');
  }

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    try {
      if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
      return serveStatic(req, res, url);
    } catch (e) {
      const status = e.status || 500;
      if (status === 500) console.error(e);
      send(res, status, { error: status === 500 ? `Erreur du serveur : ${e.message}` : e.message });
    }
  });

  // Découverte automatique : les postes secondaires envoient « DENIZ_DISCOVER » en broadcast.
  let udp;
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

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      resolve({
        port,
        store,
        close: () => { clearInterval(backupTimer); try { udp && udp.close(); } catch {} server.close(); },
      });
    });
  });
}

module.exports = { startServer, DISCOVERY_PORT };
