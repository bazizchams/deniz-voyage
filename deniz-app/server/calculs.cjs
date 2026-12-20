// Calculs d'argent du serveur. Mêmes règles que src/lib/calc.js : toute modification se fait des deux côtés.
const { num, r2, deviseDe } = require('./outils.cjs');

const MODES = ['Espèces', 'BaridiMob / CCP', 'Virement bancaire', 'Chèque', 'Carte', 'Autre'];

// Règle unique : un reçu annulé compte 0, un remboursement compte en négatif, un versement en positif.
function valeurPaiement(v) {
  if (v.annule) return 0;
  return v.type === 'remboursement' ? -num(v.montant) : num(v.montant);
}
// Total déjà remboursé sur un reçu (remboursements annulés exclus).
function totalRembourse(db, paiementId, sauf) {
  return r2(db.paiements.filter((x) => x.remboursementDe === paiementId && x.id !== sauf && !x.annule).reduce((s, x) => s + num(x.montant), 0));
}

function procTotals(p, paiements) {
  const paye = r2(paiements.filter((x) => x.procedureId === p.id).reduce((s, x) => s + valeurPaiement(x), 0));
  const brut = num(p.prix);
  const remise = num(p.remise);
  const du = p.statut === 'Annulé' ? paye : Math.max(0, r2(brut - remise));
  return { brut, remise, du, paye, reste: r2(du - paye) };
}

// ---------- Clôture de caisse ----------
const CHAMPS_LIGNE = ['encaisse', 'rembourse', 'fournisseurs', 'retraits', 'depenses', 'attendu'];
const cleLigne = (l) => `${l.mode}|${l.devise}`;

// Mouvements d'un compte pour un jour, par couple (mode, devise). Hors fond de caisse.
function lignesCloture(db, date, userId) {
  const lignes = new Map();
  const ligne = (mode, devise) => {
    const m = MODES.includes(mode) ? mode : 'Autre';
    const l = { mode: m, devise: deviseDe(devise), encaisse: 0, rembourse: 0, fournisseurs: 0, retraits: 0, depenses: 0, attendu: 0 };
    if (!lignes.has(cleLigne(l))) lignes.set(cleLigne(l), l);
    return lignes.get(cleLigne(l));
  };
  ligne('Espèces', 'DA');
  ligne('Espèces', '€');
  const siens = new Set(db.clients.filter((c) => c.ownerId === userId).map((c) => c.id));
  for (const v of db.paiements) {
    if (v.annule || v.date !== date || !siens.has(v.clientId)) continue;
    ligne(v.mode, v.devise)[v.type === 'remboursement' ? 'rembourse' : 'encaisse'] += num(v.montant);
  }
  for (const p of db.procedures) {
    if (!siens.has(p.clientId)) continue;
    for (const x of p.reglementsFournisseur || []) if (x.date === date) ligne(x.mode, p.devise).fournisseurs += num(x.montant);
  }
  for (const x of db.retraits || []) if (x.userId === userId && x.date === date) ligne(x.mode, x.devise).retraits += num(x.montant);
  for (const x of db.depenses || []) if (x.userId === userId && x.date === date) ligne(x.mode, x.devise).depenses += num(x.montant);
  const ordre = (l) => MODES.indexOf(l.mode) * 2 + (l.devise === '€' ? 1 : 0);
  return [...lignes.values()].sort((a, b) => ordre(a) - ordre(b)).map((l) => {
    for (const k of CHAMPS_LIGNE) l[k] = r2(l[k]);
    l.attendu = r2(l.encaisse - l.rembourse - l.fournisseurs - l.retraits - l.depenses);
    return l;
  });
}

// Espèces comptées à la dernière clôture avant ce jour.
function fondPropose(db, date, userId) {
  const prec = (db.clotures || []).filter((c) => c.userId === userId && c.date < date).sort((a, b) => b.date.localeCompare(a.date))[0];
  const compte = (devise) => num(prec?.lignes.find((l) => l.mode === 'Espèces' && l.devise === devise)?.compte);
  return { DA: compte('DA'), '€': compte('€') };
}

// Les chiffres du jour ont-ils changé depuis la photo prise à la clôture ?
function clotureModifiee(cloture, lignes) {
  const photo = new Map(cloture.lignes.map((l) => [cleLigne(l), l]));
  const direct = new Map(lignes.map((l) => [cleLigne(l), l]));
  return [...new Set([...photo.keys(), ...direct.keys()])].some((k) => CHAMPS_LIGNE.some((c) => r2(num(photo.get(k)?.[c])) !== r2(num(direct.get(k)?.[c]))));
}

// ---------- Liste d'attente ----------
// Premier inscrit, premier servi : par date d'inscription, puis ordre de saisie.
// Renvoie id → { rang, cumul } pour toute l'agence. Une personne qui a refusé ne prend plus de place (rang null).
function rangsAttente(inscriptions, offreId) {
  const out = new Map();
  let rang = 0;
  let cumul = 0;
  const liste = inscriptions.filter((i) => i.offreId === offreId).sort((a, b) => a.date.localeCompare(b.date) || String(a.createdAt).localeCompare(String(b.createdAt)));
  for (const i of liste) {
    if (i.reponse === 'refuse') { out.set(i.id, { rang: null, cumul: null }); continue; }
    rang += 1;
    cumul += num(i.personnes) || 1;
    out.set(i.id, { rang, cumul });
  }
  return out;
}

module.exports = { rangsAttente, MODES, valeurPaiement, totalRembourse, procTotals, cleLigne, lignesCloture, fondPropose, clotureModifiee };
