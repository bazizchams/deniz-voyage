// Sauvegardes : copie du jour, clé USB et restauration.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { lireBase, migrate } = require('./donnees.cjs');
const { NOM_PIECE, NOM_SCAN, cheminSur } = require('./pieces.cjs');
const { now, today, jourLocal, horodatage, isObj, uid, num, str, httpError, ecrireAtomique } = require('./outils.cjs');

const DOSSIER_CLE = 'Deniz Voyages Sauvegarde';
const REPERE = 'deniz-voyages-cle.json';
const DU_JOUR = /^sauvegarde-\d{4}-\d{2}-\d{2}\.json$/;
const SAUVEGARDE = /^(sauvegarde-\d{4}-\d{2}-\d{2}(-avant-\d{6})?|avant-2\.0-\d{4}-\d{2}-\d{2}(-\d+)?|avant-restauration-\d{4}-\d{2}-\d{2}-\d{6}(-\d+)?)\.json$/;
const SOUS_DOSSIERS = { scans: NOM_SCAN, pieces: NOM_PIECE };

// Lecteurs Windows présents (D:, E:…). Les lettres A et B (anciennes disquettes) sont ignorées.
function lecteursWindows() {
  const out = [];
  for (let c = 67; c <= 90; c++) { const l = `${String.fromCharCode(c)}:\\`; try { if (fs.existsSync(l)) out.push(l); } catch {} }
  return out;
}

function creerSauvegardes({ store, lecteurs = lecteursWindows, log }) {
  const dossierLocal = () => store.db.settings.backupDir || store.localDir;
  const memeChemin = (a, b) => path.resolve(a).toLowerCase() === path.resolve(b).toLowerCase();

  // ---------- Lecture d'une sauvegarde (gardée en mémoire tant que le fichier ne change pas) ----------
  const cache = new Map();
  function resume(fichier) {
    const st = fs.statSync(fichier);
    const cle = `${fichier}|${st.mtimeMs}|${st.size}`;
    if (!cache.has(cle)) {
      if (cache.size > 300) cache.clear();
      let r = { clients: 0, versements: 0, lisible: false };
      try {
        const d = lireBase(fs.readFileSync(fichier, 'utf8'), true);
        r = { clients: d.clients.length, versements: d.paiements.filter((x) => x.type !== 'remboursement').length, lisible: true };
      } catch {}
      cache.set(cle, r);
    }
    return { date: st.mtime.toISOString(), taille: st.size, ...cache.get(cle) };
  }

  // Dépose une sauvegarde du jour. Si celle déjà présente contient plus de clients ou de versements
  // (nouveau PC branché sur l'ancienne clé, base restaurée…), elle est gardée sous un autre nom.
  function deposer(dossier, texte) {
    const cible = path.join(dossier, `sauvegarde-${today()}.json`);
    if (fs.existsSync(cible)) {
      const avant = resume(cible);
      const versements = store.db.paiements.filter((x) => x.type !== 'remboursement').length;
      if (avant.clients > store.db.clients.length || avant.versements > versements) {
        fs.renameSync(cible, cible.replace(/\.json$/, `-avant-${horodatage().slice(-6)}.json`));
      }
    }
    ecrireAtomique(cible, texte);
    const garder = Math.max(1, num(store.db.settings.backupKeep) || 30);
    const files = fs.readdirSync(dossier).filter((f) => DU_JOUR.test(f)).sort();
    files.slice(0, Math.max(0, files.length - garder)).forEach((f) => { try { fs.unlinkSync(path.join(dossier, f)); } catch {} });
    return cible;
  }

  // Scans et pièces jointes : seulement les nouveaux fichiers. Un fichier supprimé de l'application reste dans la sauvegarde.
  async function copierFichiers(versDossier) {
    let copies = 0;
    for (const [sous, forme] of Object.entries(SOUS_DOSSIERS)) {
      const de = path.join(store.dataDir, sous);
      const vers = path.join(versDossier, sous);
      if (!fs.existsSync(de) || memeChemin(de, vers)) continue;
      const noms = (await fs.promises.readdir(de)).filter((f) => forme.test(f));
      if (noms.length) await fs.promises.mkdir(vers, { recursive: true });
      for (const nom of noms) {
        const a = path.join(de, nom);
        const b = path.join(vers, nom);
        const sa = await fs.promises.stat(a).catch(() => null);
        if (!sa || !sa.isFile()) continue; // supprimé entre-temps
        const sb = await fs.promises.stat(b).catch(() => null);
        if (sb && sb.size === sa.size) continue;
        const tmp = `${b}.tmp`;
        try {
          await fs.promises.copyFile(a, tmp);
          await fs.promises.rename(tmp, b);
          copies += 1;
        } catch (e) {
          await fs.promises.unlink(tmp).catch(() => {});
          if (!fs.existsSync(a)) continue;
          throw e;
        }
      }
    }
    return copies;
  }

  // ---------- Sauvegarde du jour ----------
  let fichiersEnCours = Promise.resolve();
  // Une seule copie de fichiers à la fois.
  function copierFichiersLocaux() {
    const dossier = dossierLocal();
    fichiersEnCours = fichiersEnCours.catch(() => {}).then(() => copierFichiers(dossier));
    fichiersEnCours.catch((e) => console.error('Copie des scans et pièces jointes impossible :', e.message));
    return fichiersEnCours;
  }
  function runBackup(force = false) {
    const dossier = dossierLocal();
    fs.mkdirSync(dossier, { recursive: true });
    const cible = path.join(dossier, `sauvegarde-${today()}.json`);
    const skipped = !force && fs.existsSync(cible);
    if (!skipped) deposer(dossier, fs.readFileSync(store.file, 'utf8'));
    // Les fichiers sont copiés en arrière-plan : le serveur continue de répondre aux postes.
    return { skipped, file: cible, fichiers: copierFichiersLocaux() };
  }

  // ---------- Clé USB ----------
  const racineDonnees = path.parse(path.resolve(store.dataDir)).root.toLowerCase();
  const estLettre = (l) => /^[A-Z]:\\$/i.test(l);
  const lecteursPossibles = () => lecteurs().filter((l) => !(estLettre(l) && l.toLowerCase() === racineDonnees));
  const lireRepere = (racine) => {
    try { const r = JSON.parse(fs.readFileSync(path.join(racine, DOSSIER_CLE, REPERE), 'utf8')); return isObj(r) && /^[a-f0-9]{16,64}$/.test(r.id) ? r.id : ''; } catch { return ''; }
  };
  // La clé est reconnue par son repère : sa lettre peut changer d'un branchement à l'autre.
  function trouverCle() {
    const id = store.db.settings.cleUsb?.id;
    if (!id) return null;
    const racine = lecteursPossibles().find((l) => lireRepere(l) === id);
    return racine ? { racine, dossier: path.join(racine, DOSSIER_CLE) } : null;
  }
  function infoCle() {
    const c = store.db.settings.cleUsb;
    const jours = c?.derniere ? Math.max(0, Math.round((new Date(`${today()}T12:00`) - new Date(`${jourLocal(new Date(c.derniere))}T12:00`)) / 86400000)) : null;
    return { configuree: !!c, branchee: !!trouverCle(), derniere: c?.derniere || '', joursDepuis: jours };
  }
  function disques() {
    const id = store.db.settings.cleUsb?.id;
    return lecteursPossibles().map((l) => {
      let libre = 0; let total = 0;
      try { const s = fs.statfsSync(l); libre = Number(s.bavail) * Number(s.bsize); total = Number(s.blocks) * Number(s.bsize); } catch {}
      const repere = lireRepere(l);
      return { lecteur: l, libre, total, sauvegardePresente: !!repere, configuree: !!repere && repere === id };
    });
  }
  const erreurCle = (e) => (e.status ? e : httpError(503, e.code === 'ENOSPC'
    ? 'La clé USB est pleine : libérez de la place, puis réessayez.'
    : `La copie sur la clé USB a échoué (${e.code || e.message}). Vérifiez qu'elle est bien branchée, puis réessayez.`));

  let copieEnCours = null;
  function copierSurCle(user) {
    if (!copieEnCours) copieEnCours = faireCopie(user).catch((e) => { throw erreurCle(e); }).finally(() => { copieEnCours = null; });
    return copieEnCours;
  }
  async function faireCopie(user) {
    const id = store.db.settings.cleUsb?.id;
    if (!id) throw httpError(400, 'Aucune clé USB n\'est configurée. Choisissez-en une dans Paramètres.');
    const cle = trouverCle();
    if (!cle) throw httpError(400, 'La clé USB de sauvegarde n\'est pas branchée sur le PC principal.');
    // Les connexions en cours ne sortent pas sur la clé.
    const fichier = deposer(cle.dossier, JSON.stringify({ ...store.db, sessions: {} }));
    const fichiers = await copierFichiers(cle.dossier);
    store.transact((d) => {
      if (d.settings.cleUsb?.id === id) d.settings.cleUsb.derniere = now();
      log(user, 'Copie sur la clé USB', path.basename(fichier));
    });
    return { ok: true, fichier: path.basename(fichier), fichiers, ...infoCle() };
  }
  // Copie automatique : une fois par jour, dès que la clé est branchée.
  async function copieAutomatique() {
    const c = store.db.settings.cleUsb;
    if (!c || (c.derniere && jourLocal(new Date(c.derniere)) === today()) || !trouverCle()) return false;
    await copierSurCle(null);
    return true;
  }
  async function configurerCle(lecteur, user) {
    const racine = lecteursPossibles().find((l) => l === lecteur || (estLettre(l) && l.slice(0, 2).toLowerCase() === str(lecteur).slice(0, 2).toLowerCase() && str(lecteur).length <= 3));
    if (!racine) throw httpError(400, 'Cette clé n\'est pas branchée sur le PC principal. Branchez-la, puis actualisez la liste.');
    const dossier = path.join(racine, DOSSIER_CLE);
    // Clé déjà utilisée (par exemple par l'ancien PC) : on garde son identifiant et ses sauvegardes.
    let id = lireRepere(racine);
    if (!id) {
      id = crypto.randomBytes(16).toString('hex');
      try {
        fs.mkdirSync(dossier, { recursive: true });
        ecrireAtomique(path.join(dossier, REPERE), JSON.stringify({ app: 'deniz-voyages-gestion', id, creeLe: now() }));
      } catch (e) { throw httpError(400, `Impossible d'écrire sur ${racine} (${e.code || e.message}). La clé est peut-être protégée ou pleine.`); }
    }
    store.transact((d) => {
      const avant = d.settings.cleUsb;
      d.settings.cleUsb = { id, derniere: avant?.id === id ? avant.derniere : '', configureeLe: now() };
      log(user, 'Clé USB de sauvegarde choisie', racine);
    });
    return copierSurCle(user);
  }
  function oublierCle(user) {
    store.transact((d) => { d.settings.cleUsb = null; log(user, 'Clé USB de sauvegarde oubliée', 'les fichiers déjà copiés restent sur la clé'); });
    return infoCle();
  }

  // ---------- Liste et restauration ----------
  // nom → chemin. Les noms viennent du disque : un nom reçu d'un poste sert seulement de clé dans cette liste.
  function fichiersDe(source) {
    const dossiers = source === 'cle' ? [trouverCle()?.dossier] : [dossierLocal(), store.localDir];
    const out = new Map();
    for (const d of dossiers.filter(Boolean)) {
      let noms = [];
      try { noms = fs.readdirSync(d, { withFileTypes: true }).filter((f) => f.isFile() && SAUVEGARDE.test(f.name)).map((f) => f.name); } catch {}
      for (const n of noms) if (!out.has(n)) out.set(n, path.join(d, n));
    }
    return out;
  }
  function lister() {
    const out = [];
    for (const source of ['locale', 'cle']) {
      for (const [fichier, chemin] of fichiersDe(source)) { try { out.push({ source, fichier, ...resume(chemin) }); } catch {} }
    }
    return out.sort((a, b) => b.date.localeCompare(a.date) || b.fichier.localeCompare(a.fichier));
  }

  const plusGrand = (a = {}, b = {}) => Object.fromEntries([...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => [k, Math.max(num(a[k]), num(b[k]))]));
  let restaurationEnCours = false;
  async function restaurer({ source, fichier, user, jeton }) {
    if (restaurationEnCours) throw httpError(409, 'Une restauration est déjà en cours.');
    restaurationEnCours = true;
    try { return await faireRestauration({ source, fichier, user, jeton }); } finally { restaurationEnCours = false; }
  }
  async function faireRestauration({ source, fichier, user, jeton }) {
    if (!['locale', 'cle'].includes(source)) throw httpError(400, 'Choisissez une sauvegarde dans la liste.');
    if (source === 'cle' && !trouverCle()) throw httpError(400, 'La clé USB de sauvegarde n\'est pas branchée sur le PC principal.');
    const chemin = typeof fichier === 'string' ? fichiersDe(source).get(fichier) : null;
    if (!chemin) throw httpError(404, 'Cette sauvegarde est introuvable. Actualisez la liste, puis choisissez-en une.');

    // 1. Le fichier est lu, vérifié et mis à niveau en mémoire. Rien n'est encore changé.
    let texte;
    try { texte = fs.readFileSync(chemin, 'utf8'); } catch (e) { throw httpError(400, `Cette sauvegarde ne peut pas être lue (${e.code || e.message}). Vos données actuelles n'ont pas changé.`); }
    const nouvelle = migrate(lireBase(texte, true));
    if (!nouvelle.users.some((u) => u.role === 'admin' && u.actif !== false && u.pinHash && u.salt)) throw httpError(400, 'Cette sauvegarde ne contient aucun compte administrateur. Choisissez-en une autre.');

    // 2. Les fichiers manquants sont remis d'abord : s'il n'y a plus de place, on s'arrête ici sans rien changer.
    const remis = [];
    let manquants = 0;
    const origines = [...new Set([path.dirname(chemin), dossierLocal(), store.localDir, trouverCle()?.dossier].filter(Boolean))];
    const voulus = [
      ...nouvelle.clients.filter((c) => c.scanPasseport).map((c) => ['scans', c.scanPasseport]),
      ...nouvelle.pieces.filter(isObj).map((p) => ['pieces', p.fichier]),
    ];
    try {
      for (const [sous, nom] of voulus) {
        const forme = SOUS_DOSSIERS[sous];
        const ici = path.join(store.dataDir, sous);
        if (cheminSur(ici, nom, forme)) continue;
        const trouve = origines.map((d) => cheminSur(path.join(d, sous), nom, forme)).find(Boolean);
        if (!trouve) { manquants += 1; continue; }
        await fs.promises.mkdir(ici, { recursive: true });
        const cible = path.join(ici, nom);
        await fs.promises.copyFile(trouve, `${cible}.tmp`);
        await fs.promises.rename(`${cible}.tmp`, cible);
        remis.push(cible);
      }
      // Les fichiers actuels rejoignent la sauvegarde, pour pouvoir revenir en arrière.
      await copierFichiersLocaux();

      // 3. À partir d'ici tout se fait d'une traite : aucun autre poste ne peut écrire entre la copie et le remplacement.
      for (const [sous, nom] of voulus) {
        // Pièce supprimée par un collègue pendant les copies ci-dessus : remise en place.
        const ici = path.join(store.dataDir, sous);
        const trouve = !cheminSur(ici, nom, SOUS_DOSSIERS[sous]) && origines.map((d) => cheminSur(path.join(d, sous), nom, SOUS_DOSSIERS[sous])).find(Boolean);
        if (trouve) { fs.copyFileSync(trouve, path.join(ici, nom)); remis.push(path.join(ici, nom)); }
      }
      const actuelle = store.db;
      const etat = JSON.stringify(actuelle);
      fs.mkdirSync(store.localDir, { recursive: true });
      let copie;
      for (let i = 1; !copie || fs.existsSync(path.join(store.localDir, copie)); i++) copie = `avant-restauration-${horodatage()}${i > 1 ? `-${i}` : ''}.json`;
      try {
        ecrireAtomique(path.join(store.localDir, copie), etat);
        if (fs.readFileSync(path.join(store.localDir, copie), 'utf8') !== etat) throw new Error('copie incomplète');
      } catch (e) { throw httpError(503, `La copie de sécurité de l'état actuel n'a pas pu être faite (${e.code || e.message}). Rien n'a été restauré.`); }

      // Les numéros de client et de reçu ne reculent jamais : un reçu déjà remis à un client garde son numéro pour lui seul.
      nouvelle.counters.client = Math.max(num(nouvelle.counters.client), num(actuelle.counters.client));
      nouvelle.counters.recu = plusGrand(nouvelle.counters.recu, actuelle.counters.recu);
      nouvelle.counters.remboursement = plusGrand(nouvelle.counters.remboursement, actuelle.counters.remboursement);
      // Réglages propres à ce PC : on garde ceux d'ici.
      nouvelle.settings.backupDir = actuelle.settings.backupDir || '';
      nouvelle.settings.cleUsb = actuelle.settings.cleUsb ? { ...actuelle.settings.cleUsb } : null;
      nouvelle.rev = Math.max(num(nouvelle.rev), num(actuelle.rev));

      // Session de l'administrateur : même compte, sinon compte administrateur du même prénom (PC réinstallé),
      // sinon son compte actuel est ajouté pour qu'il ne reste pas enfermé dehors.
      const actif = (u) => u.role === 'admin' && u.actif !== false && u.pinHash;
      const moi = actuelle.users.find((u) => u.id === user.id);
      let compte = nouvelle.users.find((u) => u.id === moi.id && actif(u))
        || nouvelle.users.find((u) => str(u.nom).toLowerCase() === str(moi.nom).toLowerCase() && actif(u));
      if (!compte && !nouvelle.users.some((u) => u.id === moi.id)) {
        const pris = nouvelle.users.some((u) => str(u.nom).toLowerCase() === str(moi.nom).toLowerCase());
        compte = { ...moi, nom: pris ? `${moi.nom} (administrateur)` : moi.nom };
        nouvelle.users.push(compte);
        migrate(nouvelle);
      }
      nouvelle.sessions = compte && jeton ? { [jeton]: { userId: compte.id, at: Date.now() } } : {};
      nouvelle.journal.unshift({ id: uid(), date: now(), userId: compte?.id || '', userNom: moi.nom, action: 'Sauvegarde restaurée',
        details: `${fichier}${source === 'cle' ? ' (clé USB)' : ''}. L'état d'avant est gardé dans ${copie}` });
      store.remplacer(nouvelle);
      return { ok: true, copie, fichiersRemis: remis.length, fichiersManquants: manquants, sessionGardee: !!compte, compte: compte ? { id: compte.id, nom: compte.nom } : null };
    } catch (e) {
      for (const f of remis) try { fs.unlinkSync(f); } catch {}
      if (e.status) throw e;
      throw httpError(503, `La restauration n'a pas pu se faire (${e.code || e.message}). Vos données actuelles n'ont pas changé.`);
    }
  }

  return { dossierLocal, runBackup, disques, configurerCle, oublierCle, copierSurCle, copieAutomatique, infoCle, lister, restaurer, attendre: () => Promise.allSettled([fichiersEnCours, copieEnCours]) };
}

module.exports = { creerSauvegardes, DOSSIER_CLE, REPERE };
