// Mise à jour des postes : le PC principal propose l'installateur de sa propre version.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function creerMaj({ version, installateurDir }) {
  // Un seul fichier possible, dont le nom est construit ici : aucune adresse ne vient du poste.
  const nom = /^\d+\.\d+\.\d+[\w.-]*$/.test(version || '') ? `Installer-Deniz-Voyages-Gestion-${version}.exe` : '';
  function fichier() {
    if (!nom || !installateurDir) return null;
    const f = path.join(installateurDir, nom);
    try { const st = fs.lstatSync(f); return st.isFile() && st.size > 0 ? { chemin: f, taille: st.size, mtimeMs: st.mtimeMs } : null; } catch { return null; }
  }
  let calcul = { cle: '', promesse: null };
  function empreinte(f) {
    const cle = `${f.taille}|${f.mtimeMs}`;
    if (calcul.cle !== cle) {
      const promesse = new Promise((resolve, reject) => {
        const h = crypto.createHash('sha256');
        fs.createReadStream(f.chemin).on('error', reject).on('data', (c) => h.update(c)).on('end', () => resolve(h.digest('hex')));
      });
      promesse.catch(() => { calcul = { cle: '', promesse: null }; });
      calcul = { cle, promesse };
    }
    return calcul.promesse;
  }
  async function info() {
    const f = fichier();
    if (!f) return { version, disponible: false, taille: 0, sha256: '' };
    try { return { version, disponible: true, taille: f.taille, sha256: await empreinte(f) }; } catch { return { version, disponible: false, taille: 0, sha256: '' }; }
  }
  return { info, fichier, nom };
}

module.exports = { creerMaj };
