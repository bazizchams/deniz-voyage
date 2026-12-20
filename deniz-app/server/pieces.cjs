// Pièces jointes : vérification des fichiers reçus et accès aux fichiers du disque.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { httpError } = require('./outils.cjs');

const TAILLE_MAX = 10 * 1024 * 1024;
const debut = (...octets) => (b) => octets.every((o, i) => b[i] === o);
const OLE = debut(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
const office = (dossier) => (b) => debut(0x50, 0x4b, 0x03, 0x04)(b) && b.includes('[Content_Types].xml') && b.includes(dossier);
const OOXML = 'application/vnd.openxmlformats-officedocument.';
// Extension → type envoyé au navigateur et contrôle du contenu réel.
const TYPES = {
  pdf: { mime: 'application/pdf', ok: (b) => b.subarray(0, 5).toString('latin1') === '%PDF-' },
  jpg: { mime: 'image/jpeg', ok: debut(0xff, 0xd8, 0xff) },
  png: { mime: 'image/png', ok: debut(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) },
  webp: { mime: 'image/webp', ok: (b) => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' },
  doc: { mime: 'application/msword', ok: OLE },
  xls: { mime: 'application/vnd.ms-excel', ok: OLE },
  docx: { mime: `${OOXML}wordprocessingml.document`, ok: office('word/') },
  xlsx: { mime: `${OOXML}spreadsheetml.sheet`, ok: office('xl/') },
};
const EN_LIGNE = ['pdf', 'jpg', 'png', 'webp'];
const NOM_PIECE = /^[a-f0-9]{32}\.(pdf|jpg|png|webp|doc|xls|docx|xlsx)$/;
const NOM_SCAN = /^[\w-]{1,80}\.jpg$/;

const extensionDe = (nom) => { const e = path.extname(nom).slice(1).toLowerCase(); return e === 'jpeg' ? 'jpg' : e; };
// Nom affiché : sans dossier, sans caractère interdit par Windows ni caractère invisible.
function nettoyerNom(nom) {
  const brut = String(nom || '').split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069<>:"|?*]/g, '').trim();
  const ext = path.extname(brut).slice(0, 10);
  return `${path.basename(brut, path.extname(brut)).slice(0, 120).trim()}${ext}`;
}
// Vérifie l'extension ET les premiers octets. Renvoie { nom, type }.
function verifierPiece(nomRecu, contenu) {
  const nom = nettoyerNom(nomRecu);
  const type = extensionDe(nom);
  if (!nom || !TYPES[type]) throw httpError(400, 'Ce type de fichier n\'est pas accepté. Types possibles : PDF, JPG, PNG, WEBP, Word et Excel.');
  if (!contenu.length) throw httpError(400, 'Ce fichier est vide.');
  if (!TYPES[type].ok(contenu)) throw httpError(400, `Le contenu du fichier ne correspond pas à un vrai fichier ${type.toUpperCase()}. Ouvrez-le, enregistrez-le de nouveau, puis réessayez.`);
  return { nom, type };
}
// Nouveau nom choisi par l'utilisateur : l'extension d'origine est toujours gardée.
function renommerPiece(nomRecu, type) {
  const nom = nettoyerNom(nomRecu);
  const base = extensionDe(nom) === type ? nom : nom && `${nom}.${type}`;
  if (!base || base.startsWith('.')) throw httpError(400, 'Donnez un nom au fichier.');
  return base;
}
const nomFichier = (type) => `${crypto.randomBytes(16).toString('hex')}.${type}`;

// Chemin d'un fichier du dossier, seulement si son nom a la forme attendue et s'il existe.
function cheminSur(dossier, nom, forme) {
  if (typeof nom !== 'string' || !forme.test(nom)) return null;
  const f = path.join(dossier, nom);
  try { return fs.lstatSync(f).isFile() ? f : null; } catch { return null; }
}
// En-tête de téléchargement, avec un nom accentué lisible par tous les navigateurs.
function disposition(type, nom) {
  const ascii = nom.normalize('NFD').replace(/[^\x20-\x7e]/g, '').replace(/["\\]/g, '') || `fichier.${type}`;
  const utf8 = encodeURIComponent(nom).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return `${EN_LIGNE.includes(type) ? 'inline' : 'attachment'}; filename="${ascii}"; filename*=UTF-8''${utf8}`;
}

module.exports = { TAILLE_MAX, TYPES, NOM_PIECE, NOM_SCAN, verifierPiece, renommerPiece, nomFichier, cheminSur, disposition };
