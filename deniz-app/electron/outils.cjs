'use strict';
// Outils sans dépendance à Electron : testables avec Node seul.
// Versions, téléchargement vérifié, noms de fichiers sûrs, contrôle des chemins autorisés.
const fs = require('fs');
const path = require('path');
const http = require('http');
const crypto = require('crypto');

const SOUS_DOSSIERS = ['Reçus', 'Devis', 'Checklists', 'Clôtures'];
const NOMS_RESERVES = /^(con|prn|aux|nul|clock\$|conin\$|conout\$|com[0-9¹²³]|lpt[0-9¹²³])$/i;
const LONGUEUR_NOM_MAX = 100; // sans l'extension
const HOTE_VALIDE = /^[A-Za-z0-9]([A-Za-z0-9.-]{0,251}[A-Za-z0-9])?$/;

/* ───────────── Versions ───────────── */

function analyserVersion(v) {
  const m = /^\s*v?(\d{1,6})\.(\d{1,6})\.(\d{1,6})(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?\s*$/.exec(String(v ?? ''));
  if (!m) return null;
  return { nombres: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] || '' };
}

// -1 si a < b, 0 si égales, 1 si a > b, null si l'une des deux n'est pas une version valide.
function comparerVersions(a, b) {
  const x = analyserVersion(a);
  const y = analyserVersion(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) {
    if (x.nombres[i] !== y.nombres[i]) return x.nombres[i] < y.nombres[i] ? -1 : 1;
  }
  if (x.pre === y.pre) return 0;
  if (!x.pre) return 1; // 2.0.0 est plus récente que 2.0.0-beta
  if (!y.pre) return -1;
  return x.pre < y.pre ? -1 : 1;
}

// Vrai seulement si la version distante est strictement plus récente que la locale.
function estPlusRecente(distante, locale) {
  return comparerVersions(distante, locale) === 1;
}

// Forme sûre pour fabriquer un nom de fichier : « 2.0.0 » seulement.
function versionPourNomDeFichier(v) {
  const a = analyserVersion(v);
  if (!a || a.pre) return null;
  return a.nombres.join('.');
}

/* ───────────── Noms de fichiers ───────────── */

// Nettoie un nom venant de l'interface : renvoie un nom de fichier .pdf valide sous Windows.
function nettoyerNomPdf(nom, defaut = 'document') {
  let s = String(nom ?? '').normalize('NFC');
  s = s
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '') // caractères invisibles ou qui inversent le texte
    .replace(/[<>:"/\\|?*]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();
  s = s.replace(/\.pdf$/i, '');
  s = s.replace(/^[.\s-]+/, '').replace(/[.\s]+$/, '');
  s = s.replace(/-{2,}/g, '-');
  if (!s) s = defaut;
  // Longueur : on compte les points de code, sans couper un caractère en deux.
  const lettres = Array.from(s);
  if (lettres.length > LONGUEUR_NOM_MAX) s = lettres.slice(0, LONGUEUR_NOM_MAX).join('');
  s = s.replace(/[.\s]+$/, '');
  if (!s) s = defaut;
  // Windows réserve CON, NUL, COM1… même avec une extension (« CON.txt »).
  if (NOMS_RESERVES.test(s.split('.')[0].trim())) s = `_${s}`;
  return `${s}.pdf`;
}

function sousDossierAutorise(nom) {
  const n = String(nom ?? '').normalize('NFC');
  return SOUS_DOSSIERS.includes(n) ? n : null;
}

// Écrit sans jamais écraser : « nom.pdf », puis « nom (2).pdf », « nom (3).pdf »…
// Le drapeau « wx » rend le choix atomique : pas de course entre deux enregistrements.
function ecrireSansEcraser(dossier, nomFichier, donnees) {
  fs.mkdirSync(dossier, { recursive: true });
  const ext = path.extname(nomFichier);
  const base = nomFichier.slice(0, nomFichier.length - ext.length);
  for (let n = 1; n <= 999; n++) {
    const nomEssai = n === 1 ? `${base}${ext}` : `${base} (${n})${ext}`;
    const complet = path.join(dossier, nomEssai);
    try {
      fs.writeFileSync(complet, donnees, { flag: 'wx' });
      return complet;
    } catch (e) {
      if (e.code === 'EEXIST') continue;
      throw e;
    }
  }
  throw new Error('Trop de fichiers portent déjà ce nom.');
}

/* ───────────── Chemins autorisés ───────────── */

function vraiChemin(p) {
  try { return fs.realpathSync.native(p); } catch { return null; }
}

function estSousLaRacine(racine, cible) {
  const rel = path.relative(racine, cible);
  if (!rel || path.isAbsolute(rel)) return false;
  return rel !== '..' && !rel.startsWith(`..${path.sep}`);
}

// Renvoie le chemin réel du fichier s'il est bien dans `racine` (liens et jonctions suivis), sinon null.
// `extensions` : liste facultative d'extensions permises, par exemple ['.pdf'].
function cheminAutorise(racine, chemin, { extensions = null, fichierExistant = true } = {}) {
  if (typeof chemin !== 'string' || !chemin || chemin.length > 1024 || chemin.includes('\0')) return null;
  if (!path.isAbsolute(chemin)) return null;
  const r = path.resolve(racine);
  const c = path.resolve(chemin);
  if (!estSousLaRacine(r, c)) return null;
  if (extensions && !extensions.includes(path.extname(c).toLowerCase())) return null;
  if (!fichierExistant) return c;
  const reelC = vraiChemin(c);
  const reelR = vraiChemin(r);
  if (!reelC || !reelR) return null;
  if (!estSousLaRacine(reelR, reelC)) return null;
  try { if (!fs.statSync(reelC).isFile()) return null; } catch { return null; }
  return reelC;
}

/* ───────────── Réseau : lecture JSON et téléchargement vérifié ───────────── */

function hoteValide(h) {
  return typeof h === 'string' && HOTE_VALIDE.test(h);
}

function lireJson({ hote, port, chemin, delai = 5000, tailleMax = 65536 }) {
  return new Promise((resolve, reject) => {
    if (!hoteValide(hote)) return reject(new Error('Adresse du PC principal invalide.'));
    const req = http.get({ host: hote, port, path: chemin, timeout: delai, headers: { Accept: 'application/json' } }, (res) => {
      if (res.statusCode !== 200) {
        res.resume();
        const e = new Error(`Réponse ${res.statusCode}`);
        e.statut = res.statusCode;
        return reject(e);
      }
      let corps = '';
      let total = 0;
      res.setEncoding('utf8');
      res.on('data', (c) => {
        total += c.length;
        if (total > tailleMax) { req.destroy(); return reject(new Error('Réponse trop longue.')); }
        corps += c;
      });
      res.on('end', () => { try { resolve(JSON.parse(corps)); } catch { reject(new Error('Réponse illisible.')); } });
      res.on('error', reject);
    });
    req.on('timeout', () => { req.destroy(); const e = new Error('Délai dépassé.'); e.code = 'ETIMEDOUT'; reject(e); });
    req.on('error', reject);
  });
}

function hashFichier(chemin) {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash('sha256');
    let taille = 0;
    const s = fs.createReadStream(chemin);
    s.on('data', (c) => { taille += c.length; h.update(c); });
    s.on('error', reject);
    s.on('end', () => resolve({ taille, sha256: h.digest('hex') }));
  });
}

// Télécharge un fichier depuis le PC principal, vérifie la taille puis le sha256.
// Écrit d'abord dans « <destination>.partiel », renomme seulement si tout est bon,
// efface le partiel dans tous les autres cas. Aucune redirection n'est suivie.
function telechargerVerifie({ hote, port, chemin, destination, tailleAttendue, sha256Attendu, onProgres, delai = 20000 }) {
  return new Promise((resolve, reject) => {
    if (!hoteValide(hote)) return reject(new Error('Adresse du PC principal invalide.'));
    if (!Number.isSafeInteger(tailleAttendue) || tailleAttendue <= 0) return reject(new Error("La taille annoncée de l'installateur est invalide."));
    if (typeof sha256Attendu !== 'string' || !/^[0-9a-f]{64}$/i.test(sha256Attendu)) return reject(new Error("L'empreinte annoncée de l'installateur est invalide."));
    const attendu = sha256Attendu.toLowerCase();
    const partiel = `${destination}.partiel`;
    let termine = false;
    let ws = null;
    let req = null;
    let derniere = -1;

    const echec = (message) => {
      if (termine) return;
      termine = true;
      try { req && req.destroy(); } catch {}
      const finir = () => {
        try { fs.unlinkSync(partiel); } catch {}
        reject(new Error(message));
      };
      if (ws) { ws.destroy(); ws.once('close', finir); setTimeout(finir, 300).unref?.(); } else finir();
    };

    try {
      fs.mkdirSync(path.dirname(destination), { recursive: true });
      try { fs.unlinkSync(partiel); } catch {}
      ws = fs.createWriteStream(partiel, { flags: 'wx' });
    } catch (e) { return reject(new Error(`Impossible de préparer le téléchargement : ${e.message}`)); }
    ws.on('error', (e) => echec(`Impossible d'écrire le fichier téléchargé : ${e.message}`));

    req = http.get({ host: hote, port, path: chemin, timeout: delai, headers: { Accept: 'application/octet-stream' } }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return echec(`Le PC principal a refusé d'envoyer l'installateur (réponse ${res.statusCode}).`); }
      const annonce = res.headers['content-length'];
      if (annonce !== undefined && Number(annonce) !== tailleAttendue) { res.resume(); return echec("La taille de l'installateur ne correspond pas à ce que le PC principal annonçait."); }
      const hash = crypto.createHash('sha256');
      let recu = 0;
      res.on('data', (morceau) => {
        if (termine) return;
        recu += morceau.length;
        if (recu > tailleAttendue) return echec("L'installateur reçu est plus gros que prévu : téléchargement arrêté.");
        hash.update(morceau);
        ws.write(morceau);
        if (onProgres) {
          const pct = Math.floor((recu / tailleAttendue) * 100);
          if (pct !== derniere) { derniere = pct; try { onProgres(recu, tailleAttendue, pct); } catch {} }
        }
      });
      res.on('error', (e) => echec(`Le téléchargement a été interrompu : ${e.message}`));
      res.on('aborted', () => echec('Le téléchargement a été interrompu.'));
      res.on('end', () => {
        if (termine) return;
        if (recu !== tailleAttendue) return echec("L'installateur reçu est incomplet.");
        const empreinte = hash.digest('hex');
        if (empreinte !== attendu) return echec("L'installateur reçu est abîmé (empreinte différente) : il n'est pas utilisé.");
        ws.end(() => {
          if (termine) return;
          try {
            try { fs.unlinkSync(destination); } catch {}
            fs.renameSync(partiel, destination);
          } catch (e) { return echec(`Impossible d'enregistrer l'installateur : ${e.message}`); }
          termine = true;
          resolve({ chemin: destination, taille: recu, sha256: empreinte });
        });
      });
    });
    req.on('timeout', () => echec('Le PC principal ne répond plus pendant le téléchargement.'));
    req.on('error', (e) => echec(`Le PC principal est injoignable : ${e.message}`));
  });
}

module.exports = {
  SOUS_DOSSIERS,
  analyserVersion,
  comparerVersions,
  estPlusRecente,
  versionPourNomDeFichier,
  nettoyerNomPdf,
  sousDossierAutorise,
  ecrireSansEcraser,
  cheminAutorise,
  hoteValide,
  lireJson,
  hashFichier,
  telechargerVerifie,
};
