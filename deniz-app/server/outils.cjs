// Petites fonctions partagées par tous les modules du serveur.
const crypto = require('crypto');
const fs = require('fs');

const now = () => new Date().toISOString();
const p2 = (n) => String(n).padStart(2, '0');
const jourLocal = (d) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
const today = () => jourLocal(new Date());
// 2026-12-19-104005 : sert aux noms de fichiers.
const horodatage = (d = new Date()) => `${jourLocal(d)}-${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`;
const sleepSync = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const uid = () => crypto.randomBytes(8).toString('hex');
const num = (v) => {
  const n = Number(String(v ?? '').replace(/\s/g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : 0;
};
const str = (v) => (v == null ? '' : String(v).trim());
// Arrondi au centime : 0,1 + 0,2 doit donner 0,3.
const r2 = (n) => { const x = Math.round((n + Number.EPSILON) * 100) / 100; return x === 0 ? 0 : x; };

function httpError(status, message, extra) {
  const e = new Error(message);
  e.status = status;
  if (extra) e.extra = extra;
  return e;
}
// Comme num(), mais refuse ce qui n'est pas un nombre au lieu de compter 0.
function nombre(v, message) {
  const s = typeof v === 'number' || typeof v === 'string' ? String(v).replace(/\s/g, '').replace(',', '.') : '';
  if (s === '' || !Number.isFinite(Number(s))) throw httpError(400, message);
  return r2(Number(s));
}
// Vraie date du calendrier au format AAAA-MM-JJ (le 31 février est refusé).
function jourOk(v) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3];
}
const deviseDe = (v) => (v === '€' ? '€' : 'DA');
// 0555 12 34 56, +213 555 12 34 56 et 00213555123456 donnent la même clé : les 9 derniers chiffres.
const phoneKey = (v) => String(v || '').replace(/\D/g, '').slice(-9);
const clientLabel = (c) => [c?.nom, c?.prenom].filter(Boolean).join(' ') || 'client';
const fmt = (n, d) => `${(Math.round(num(n) * 100) / 100).toLocaleString('fr-FR').replace(/[\u202f\u00a0]/g, ' ')} ${d}`;

// Un antivirus ou l'explorateur peut tenir le fichier un court instant : on réessaie.
function renommer(de, vers) {
  for (let i = 0; ; i++) {
    try { fs.renameSync(de, vers); return; } catch (e) {
      if (i >= 6 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      sleepSync(120 * (i + 1));
    }
  }
}
// Écrit d'abord à côté, force l'écriture sur le disque, puis remplace : jamais de fichier à moitié écrit.
function ecrireAtomique(file, data) {
  const tmp = `${file}.tmp`;
  try {
    const fd = fs.openSync(tmp, 'w');
    try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    renommer(tmp, file);
  } catch (e) {
    try { fs.unlinkSync(tmp); } catch {}
    throw e;
  }
}

module.exports = { now, today, jourLocal, horodatage, sleepSync, isObj, uid, num, str, r2, httpError, nombre, jourOk, deviseDe, phoneKey, clientLabel, fmt, renommer, ecrireAtomique };
