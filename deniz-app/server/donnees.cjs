// Le fichier de données : lecture, mise à niveau, écriture sans risque.
const fs = require('fs');
const path = require('path');
const { SERVICES, STATUTS } = require('./seed.cjs');
const { now, today, isObj, uid, httpError, ecrireAtomique, sleepSync } = require('./outils.cjs');

const SCHEMA = 3;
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
  { id: 'disponible', titre: 'Offre disponible', texte: 'Bonjour {prenom}, ici {agence}. Bonne nouvelle : {offre} est maintenant disponible. Êtes-vous toujours intéressé(e) ? Répondez-nous vite, les places sont limitées.' },
  { id: 'libre', titre: 'Message libre', texte: 'Bonjour {prenom}, ici {agence}. ' },
];
// Collections ajoutées en 2.0.
const COLLECTIONS_V2 = ['candidatures', 'taches', 'depenses', 'recurrentes', 'clotures', 'pieces', 'offres', 'inscriptions'];

// Met à niveau les données des versions 1.x. Ne fait qu'ajouter ce qui manque : deux passages donnent le même résultat.
function migrate(db) {
  db.sessions = isObj(db.sessions) ? db.sessions : {};
  db.journal = Array.isArray(db.journal) ? db.journal : [];
  db.retraits = Array.isArray(db.retraits) ? db.retraits : [];
  for (const col of COLLECTIONS_V2) db[col] = Array.isArray(db[col]) ? db[col] : [];
  db.counters = isObj(db.counters) ? db.counters : {};
  db.counters.client = db.counters.client || 0;
  for (const k of ['recu', 'remboursement']) if (!isObj(db.counters[k])) db.counters[k] = {};
  db.settings.statuts = withProtected(Array.isArray(db.settings.statuts) ? db.settings.statuts : []);
  db.settings.alertesHeures = Array.isArray(db.settings.alertesHeures) ? db.settings.alertesHeures : [48, 24, 3];
  db.settings.statutsParCatalogue = db.settings.statutsParCatalogue || {};
  // Modèle ajouté en 2.0 : proposé une seule fois. S'il est modifié ou supprimé ensuite, on n'y revient plus.
  const ajoutes = Array.isArray(db.settings.modelesAjoutes) ? db.settings.modelesAjoutes : [];
  if (!Array.isArray(db.settings.modeles)) db.settings.modeles = MODELES.map((m) => ({ ...m }));
  else if (!ajoutes.includes('disponible') && !db.settings.modeles.some((m) => m.id === 'disponible')) db.settings.modeles.push({ ...MODELES.find((m) => m.id === 'disponible') });
  db.settings.modelesAjoutes = ajoutes.includes('disponible') ? ajoutes : [...ajoutes, 'disponible'];
  if (!isObj(db.settings.cleUsb)) db.settings.cleUsb = null;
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
  for (const c of db.clients) if (typeof c.archive !== 'boolean') c.archive = false;
  for (const p of db.procedures) {
    if (typeof p.destination !== 'string') p.destination = '';
    if (!Array.isArray(p.voyageurs)) p.voyageurs = [];
    if (!isObj(p.visa)) p.visa = null;
  }
  for (const v of db.paiements) if (!v.type) v.type = 'versement';
  // Sessions de plus de 60 jours : supprimées.
  const limit = Date.now() - 60 * 86400000;
  for (const [t, s] of Object.entries(db.sessions)) if (!s || s.at < limit || !db.users.some((u) => u.id === s.userId)) delete db.sessions[t];
  db.schema = SCHEMA;
  return db;
}

function emptyDb() {
  return {
    schema: 1,
    rev: 1,
    counters: { client: 0, recu: {}, remboursement: {} },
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

// Lit le texte d'une base et vérifie qu'elle a bien la forme attendue. Lance une erreur sinon.
// strict : contrôle aussi chaque élément (fichier choisi pour une restauration). Au démarrage on reste tolérant :
// un élément bizarre ne doit pas faire repartir l'agence d'une sauvegarde plus ancienne.
function lireBase(texte, strict = false) {
  let db;
  try { db = JSON.parse(String(texte).replace(/^\uFEFF/, '')); } catch { throw httpError(400, 'Ce fichier est abîmé : il ne peut pas être lu.'); }
  const bon = isObj(db) && isObj(db.settings)
    && ['users', 'services', 'clients', 'procedures', 'paiements'].every((k) => Array.isArray(db[k]) && (!strict || db[k].every((x) => isObj(x) && typeof x.id === 'string' && x.id)));
  if (!bon) throw httpError(400, 'Ce fichier n\'est pas une sauvegarde complète de Deniz Voyages Gestion.');
  if (Number(db.schema) > SCHEMA) {
    const e = httpError(400, 'Ces données viennent d\'une version plus récente de l\'application. Installez d\'abord la dernière version sur ce PC.');
    e.tropRecent = true;
    throw e;
  }
  return db;
}

// Lecture du fichier principal : un verrou passager (antivirus) ne doit jamais passer pour un fichier abîmé.
function lireFichier(file) {
  for (let i = 0; ; i++) {
    try { return fs.readFileSync(file, 'utf8'); } catch (e) {
      if (i >= 6 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      sleepSync(120 * (i + 1));
    }
  }
}

function createStore(dataDir) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, 'donnees.json');
  const localDir = path.join(dataDir, 'sauvegardes');
  let db;
  let recovered = '';
  let source = ''; // texte d'origine, avant mise à niveau
  if (fs.existsSync(file)) {
    const texte = lireFichier(file);
    try {
      db = lireBase(texte);
      source = texte;
    } catch (err) {
      if (err.tropRecent) throw err;
      // Fichier abîmé : on le met de côté et on repart de la sauvegarde la plus récente.
      const broken = file.replace(/\.json$/, `-abime-${Date.now()}.json`);
      try { fs.copyFileSync(file, broken); } catch {}
      const list = fs.existsSync(localDir) ? fs.readdirSync(localDir).filter((f) => /^sauvegarde-.*\.json$/.test(f)).sort().reverse() : [];
      for (const f of list) {
        try { source = fs.readFileSync(path.join(localDir, f), 'utf8'); db = lireBase(source); recovered = f; break; } catch { db = undefined; }
      }
      if (!db) throw new Error(`Le fichier de données est illisible et aucune sauvegarde valide n'a été trouvée. Une copie est dans ${broken}.`);
    }
  } else {
    db = emptyDb();
  }
  // Première ouverture d'une base 1.x en 2.0 : l'original est mis de côté avant tout changement.
  const aMigrer = !!source && !(Number(db.schema) >= SCHEMA);
  if (aMigrer) {
    fs.mkdirSync(localDir, { recursive: true });
    for (let i = 1; ; i++) {
      const cible = path.join(localDir, `avant-2.0-${today()}${i > 1 ? `-${i}` : ''}.json`);
      if (fs.existsSync(cible)) {
        if (fs.readFileSync(cible, 'utf8') === source) break;
        continue;
      }
      try { ecrireAtomique(cible, source); } catch (e) {
        throw new Error(`La copie de sécurité avant la mise à jour n'a pas pu être faite (${e.code || e.message}). Vos données n'ont pas été modifiées. Vérifiez l'espace libre du disque, puis rouvrez l'application.`);
      }
      break;
    }
  }
  migrate(db);
  const write = () => ecrireAtomique(file, JSON.stringify(db));
  function save() {
    db.rev += 1;
    write();
  }
  const echec = (e) => httpError(503, `Les données n'ont pas pu être enregistrées sur le PC principal (${e.code || e.message}). Réessayez dans quelques secondes.`);
  // Exécute une modification : si l'écriture sur disque échoue, la mémoire revient à l'état d'avant.
  // Attention : l'objet db est alors remplacé. Toujours relire store.db, ne jamais garder une référence.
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
      throw echec(e);
    }
  }
  // Remplace toute la base (restauration) : soit la nouvelle est écrite en entier, soit rien ne change.
  function remplacer(nouvelle) {
    const ancienne = db;
    db = nouvelle;
    try { save(); } catch (e) { db = ancienne; throw echec(e); }
  }
  if (!fs.existsSync(file) || recovered || aMigrer) save();
  return { get db() { return db; }, save, transact, remplacer, file, dataDir, localDir, recovered };
}

module.exports = { SCHEMA, PROTECTED_STATUTS, AGENT_STATUTS, withProtected, migrate, emptyDb, lireBase, createStore };
