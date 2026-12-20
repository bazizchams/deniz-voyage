import { num, todayISO, daysBetween } from './format.js';

export const CURRENCIES = ['DA', '€'];

// Une procédure annulée ne doit plus rien : on garde seulement ce qui a été versé.
export function procTotals(p, paiements) {
  const paye = paiements.filter((x) => x.procedureId === p.id).reduce((s, x) => s + num(x.montant), 0);
  const brut = num(p.prix);
  const remise = num(p.remise);
  const du = p.statut === 'Annulé' ? paye : Math.max(0, brut - remise);
  const hasCout = p.coutFournisseur !== '' && p.coutFournisseur != null && p.statut !== 'Annulé';
  const cout = hasCout ? num(p.coutFournisseur) : 0;
  return { brut, remise, du, paye, reste: du - paye, cout, marge: hasCout ? du - cout : null };
}

const zero = () => ({ brut: 0, remise: 0, du: 0, paye: 0, reste: 0, count: 0 });

export function clientTotals(clientId, data) {
  const t = { DA: zero(), '€': zero() };
  for (const p of data.procedures) {
    if (p.clientId !== clientId) continue;
    const r = procTotals(p, data.paiements);
    const b = t[p.devise] || t.DA;
    b.brut += r.brut; b.remise += r.remise; b.du += r.du; b.paye += r.paye; b.reste += r.reste; b.count += 1;
  }
  return t;
}

// Chaque devise est jugée à part : un trop-perçu en DA ne compense pas une dette en euros.
export function payState(totals) {
  if (totals.DA.count + totals['€'].count === 0) return 'Aucune procédure';
  if (totals.DA.reste <= 0 && totals['€'].reste <= 0) return 'Soldé';
  if (totals.DA.paye > 0 || totals['€'].paye > 0) return 'Partiel';
  return 'Non payé';
}

export function lastPaymentDate(clientId, data) {
  let last = '';
  for (const v of data.paiements) if (v.clientId === clientId && v.date > last) last = v.date;
  return last;
}

export function relances(data) {
  const today = todayISO();
  const delai = num(data.settings?.delaiRelance) || 15;
  const impayes = [];
  for (const c of data.clients) {
    // Client déjà relancé : il revient dans la liste à la date choisie (3 jours plus tard par défaut).
    if (c.relanceApres && c.relanceApres > today) continue;
    const t = clientTotals(c.id, data);
    if (t.DA.reste <= 0 && t['€'].reste <= 0) continue;
    const procs = data.procedures.filter((p) => p.clientId === c.id && procTotals(p, data.paiements).reste > 0);
    // Référence : le plus récent entre le dernier versement et la plus ancienne procédure encore due.
    const last = lastPaymentDate(c.id, data);
    const oldestDue = procs.map((p) => p.dateAjout).filter(Boolean).sort()[0] || '';
    const ref = [last, oldestDue].filter(Boolean).sort().pop() || c.dateInscription;
    const jours = ref ? daysBetween(ref, today) : 0;
    if (jours >= delai) impayes.push({ client: c, totals: t, jours, depuis: ref, aVerse: !!lastPaymentDate(c.id, data), contact: c.dernierContact || '' });
  }
  impayes.sort((a, b) => b.jours - a.jours);

  const rdv = data.procedures
    .filter((p) => p.dateRdv && p.dateRdv >= today && daysBetween(today, p.dateRdv) <= 7 && p.statut !== 'Annulé')
    .map((p) => ({ proc: p, client: data.clients.find((c) => c.id === p.clientId), jours: daysBetween(today, p.dateRdv) }))
    .sort((a, b) => a.proc.dateRdv.localeCompare(b.proc.dateRdv));

  const bloques = data.procedures
    .filter((p) => p.statut === 'Documents manquants')
    .map((p) => ({ proc: p, client: data.clients.find((c) => c.id === p.clientId), jours: daysBetween(p.updatedAt?.slice(0, 10) || p.dateAjout, today) }))
    .sort((a, b) => b.jours - a.jours);

  return { impayes, rdv, bloques, delai };
}

export function globalStats(data) {
  const s = { DA: zero(), '€': zero() };
  for (const p of data.procedures) {
    const r = procTotals(p, data.paiements);
    const b = s[p.devise] || s.DA;
    b.brut += r.brut; b.remise += r.remise; b.du += r.du; b.paye += r.paye; b.reste += Math.max(0, r.reste); b.count += 1;
    if (r.marge != null) { b.marge = (b.marge || 0) + r.marge; b.avecCout = (b.avecCout || 0) + 1; }
  }
  return s;
}

export function monthlyCash(data, months = 6) {
  const out = [];
  const d = new Date();
  d.setDate(1);
  for (let i = months - 1; i >= 0; i--) {
    const x = new Date(d.getFullYear(), d.getMonth() - i, 1);
    out.push({ ym: `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`, DA: 0, '€': 0 });
  }
  const idx = new Map(out.map((o, i) => [o.ym, i]));
  for (const v of data.paiements) {
    const i = idx.get(String(v.date).slice(0, 7));
    if (i != null) out[i][v.devise === '€' ? '€' : 'DA'] += num(v.montant);
  }
  return out;
}

export function byService(data) {
  const map = new Map();
  for (const p of data.procedures) {
    const key = p.nom;
    if (!map.has(key)) map.set(key, { nom: p.nom, categorie: p.categorie, count: 0, DA: 0, '€': 0 });
    const m = map.get(key);
    const r = procTotals(p, data.paiements);
    m.count += 1;
    m[p.devise === '€' ? '€' : 'DA'] += r.du;
  }
  return [...map.values()].sort((a, b) => b.count - a.count || b.DA - a.DA);
}

// ---------- Version 2 : comptes et catalogues ----------
export const isAdmin = (user) => user?.role === 'admin';
export const userName = (data, id) => data.users.find((u) => u.id === id)?.nom || '';
export const catalogueOf = (data, userId) => data.users.find((u) => u.id === userId)?.catalogue || userId;
export function statutsFor(data, catId) {
  return data.settings.statutsParCatalogue?.[catId] || data.settings.statuts || [];
}
// Statuts d'une procédure : ceux du catalogue de l'agent propriétaire du client.
export function statutsForClient(data, client) {
  return statutsFor(data, catalogueOf(data, client?.ownerId));
}
export function servicesForClient(data, client) {
  const cat = catalogueOf(data, client?.ownerId);
  return data.services.filter((s) => s.ownerId === cat);
}
// Tous les catalogues, celui de l'agent du client en premier : on peut vendre le service d'un autre compte.
export function catalogGroups(data, ownerId) {
  const mine = catalogueOf(data, ownerId);
  const owners = [...new Set(data.services.map((s) => s.ownerId))].sort((a, b) => (a === mine ? -1 : b === mine ? 1 : 0));
  return owners.map((o) => ({
    ownerId: o,
    label: o === mine ? (o === ownerId ? 'Mes services' : `Services de ${userName(data, o) || 'l\'agence'}`) : `Services de ${userName(data, o) || 'un autre compte'}`,
    services: data.services.filter((s) => s.ownerId === o),
  })).filter((g) => g.services.length);
}
// Données limitées à un agent (vue « Un agent » de l'administrateur).
export function scopeData(data, ownerId) {
  if (!ownerId || ownerId === 'all') return data;
  const clients = data.clients.filter((c) => c.ownerId === ownerId);
  const ids = new Set(clients.map((c) => c.id));
  const cat = catalogueOf(data, ownerId);
  return {
    ...data,
    clients,
    procedures: data.procedures.filter((p) => ids.has(p.clientId)),
    paiements: data.paiements.filter((v) => ids.has(v.clientId)),
    services: data.services.filter((s) => s.ownerId === cat),
    retraits: (data.retraits || []).filter((x) => x.userId === ownerId),
  };
}

// ---------- Rappels d'annulation ----------
export function deadlineDate(p) {
  if (!p.annulerAvant) return null;
  const s = p.annulerAvant.length === 10 ? `${p.annulerAvant}T23:59` : p.annulerAvant;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d;
}
export function annulations(data, now = new Date()) {
  return data.procedures
    .filter((p) => p.annulerAvant && !p.annulationEtat && p.statut !== 'Annulé')
    .map((p) => {
      const d = deadlineDate(p);
      return { proc: p, client: data.clients.find((c) => c.id === p.clientId), date: d, heures: d ? (d - now) / 3600000 : Infinity };
    })
    .filter((x) => x.date)
    .sort((a, b) => a.date - b.date);
}
export function countdown(heures) {
  if (heures < 0) {
    const h = -heures;
    return h < 1 ? `dépassée de ${Math.max(1, Math.round(h * 60))} min` : h < 48 ? `dépassée de ${Math.round(h)} h` : `dépassée de ${Math.round(h / 24)} jours`;
  }
  if (heures < 1) return `dans ${Math.max(1, Math.round(heures * 60))} min`;
  if (heures < 48) { const t = Math.round(heures * 60); const h = Math.floor(t / 60); const m = t % 60; return `dans ${h} h${m ? ` ${String(m).padStart(2, '0')}` : ''}`; }
  return `dans ${Math.round(heures / 24)} jours`;
}
export const fmtDeadline = (d) => d.toLocaleString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
// ---------- Fournisseurs (billets, hôtels, assurances…) ----------
// Un service « avec fournisseur » ouvre directement la partie Fournisseur de la procédure.
export const serviceHasSupplier = (s) => !!s && (s.avecFournisseur ?? (!!s.prixLibre || /billet|h[ôo]tel|assurance|r[ée]servation|vol\b/i.test(`${s.nom} ${s.categorie}`)));
export const hasSupplier = (p) => !!p.fournisseur || (p.coutFournisseur !== '' && p.coutFournisseur != null) || (p.reglementsFournisseur || []).length > 0;
export function supplierTotals(p) {
  const cout = p.coutFournisseur === '' || p.coutFournisseur == null ? 0 : num(p.coutFournisseur);
  const paye = (p.reglementsFournisseur || []).reduce((s, x) => s + num(x.montant), 0);
  // Une procédure annulée n'a plus rien à payer au fournisseur ; ce qui a été réglé reste affiché.
  const reste = p.statut === 'Annulé' ? 0 : Math.max(0, cout - paye);
  return { cout, paye, reste, solde: cout > 0 && reste === 0 };
}
export function supplierDue(p, today = todayISO()) {
  if (!p.fournisseurAvant) return null;
  return daysBetween(today, p.fournisseurAvant);
}
// Liste des procédures avec un fournisseur, et ce qu'il reste à lui payer.
export function supplierRows(data) {
  const today = todayISO();
  return data.procedures.filter(hasSupplier).map((p) => ({
    proc: p,
    client: data.clients.find((c) => c.id === p.clientId),
    t: supplierTotals(p),
    jours: supplierDue(p, today),
  }));
}
// Relance : fournisseur pas encore payé et date limite dans 7 jours ou dépassée.
export function supplierAlerts(data) {
  return supplierRows(data)
    .filter((x) => x.t.reste > 0 && x.jours != null && x.jours <= 7)
    .sort((a, b) => a.jours - b.jours);
}
export function supplierSummary(rows) {
  const map = new Map();
  for (const r of rows) {
    const key = (r.proc.fournisseur || '').trim() || 'Sans nom';
    if (!map.has(key)) map.set(key, { nom: key, count: 0, DA: { cout: 0, paye: 0, reste: 0 }, '€': { cout: 0, paye: 0, reste: 0 } });
    const m = map.get(key);
    const b = m[r.proc.devise === '€' ? '€' : 'DA'];
    m.count += 1; b.cout += r.proc.statut === 'Annulé' ? 0 : r.t.cout; b.paye += r.t.paye; b.reste += r.t.reste;
  }
  return [...map.values()].sort((a, b) => (b.DA.reste + b['€'].reste * 250) - (a.DA.reste + a['€'].reste * 250) || a.nom.localeCompare(b.nom, 'fr'));
}
export const supplierNames = (data) => [...new Set([
  ...data.procedures.map((p) => (p.fournisseur || '').trim()),
  ...data.services.map((s) => (s.fournisseurDefaut || '').trim()),
].filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));

// ---------- Téléphones ----------
// 0555 12 34 56, +213 555 12 34 56 et 00213 555… : mêmes 9 derniers chiffres.
export const phoneKey = (v) => String(v || '').replace(/\D/g, '').slice(-9);
export function phoneMatches(client, query) {
  const q = String(query || '').replace(/\D/g, '').replace(/^(00213|213)/, '').replace(/^0/, '');
  if (q.length < 3) return false;
  return [client.telephone, client.whatsapp].some((x) => phoneKey(x).includes(q) || String(x || '').replace(/\D/g, '').includes(q));
}

// ---------- Billets d'avion ----------
export const isTicket = (x) => !!x && /billet|\bvol\b|a[ée]rien|avion/i.test(`${x.nom || ''} ${x.categorie || ''}`);
export function emissionDate(p) {
  if (!p.limiteEmission) return null;
  const d = new Date(p.limiteEmission.length === 10 ? `${p.limiteEmission}T23:59` : p.limiteEmission);
  return Number.isNaN(d.getTime()) ? null : d;
}
// Billets réservés mais pas encore émis, avec leur date limite d'émission.
export function emissions(data, now = new Date()) {
  return data.procedures
    .filter((p) => p.limiteEmission && !p.emisLe && p.statut !== 'Annulé')
    .map((p) => { const d = emissionDate(p); return { proc: p, client: data.clients.find((c) => c.id === p.clientId), date: d, heures: d ? (d - now) / 3600000 : Infinity }; })
    .filter((x) => x.date)
    .sort((a, b) => a.date - b.date);
}

// ---------- Contrôles automatiques (administrateur) ----------
export function controles(data) {
  const out = [];
  // Reçus manquants : un numéro absent dans la suite R-AAAA-0001, 0002… veut dire qu'un versement a été supprimé.
  const byYear = {};
  for (const v of data.paiements) {
    const m = /^R-(\d{4})-(\d+)$/.exec(v.recu || '');
    if (m) (byYear[m[1]] = byYear[m[1]] || new Set()).add(Number(m[2]));
  }
  for (const [y, set] of Object.entries(byYear)) {
    const max = Math.max(...set);
    const manque = [];
    for (let i = 1; i <= max; i++) if (!set.has(i)) manque.push(`R-${y}-${String(i).padStart(4, '0')}`);
    if (manque.length) out.push({ kind: 'recus', tone: 'warn', text: `${manque.length} reçu${manque.length > 1 ? 's' : ''} manquant${manque.length > 1 ? 's' : ''} en ${y} (versement supprimé) : ${manque.slice(0, 6).join(', ')}${manque.length > 6 ? '…' : ''}`, link: 'journal' });
  }
  for (const p of data.procedures) {
    if (p.statut === 'Annulé') continue;
    const t = procTotals(p, data.paiements);
    const c = data.clients.find((x) => x.id === p.clientId);
    if (t.marge != null && t.marge < 0) out.push({ kind: 'marge', tone: 'danger', text: `Marge négative : ${p.nom} pour ${[c?.prenom, c?.nom].filter(Boolean).join(' ')} (coût fournisseur supérieur au prix)`, link: `clients/${p.clientId}` });
    if (t.reste < 0) out.push({ kind: 'trop', tone: 'warn', text: `Trop-perçu : ${p.nom} pour ${[c?.prenom, c?.nom].filter(Boolean).join(' ')} (payé plus que le prix)`, link: `clients/${p.clientId}` });
  }
  const ids = new Set(data.procedures.map((p) => p.id));
  const orphelins = data.paiements.filter((v) => !ids.has(v.procedureId));
  if (orphelins.length) out.push({ kind: 'orphelins', tone: 'danger', text: `${orphelins.length} versement${orphelins.length > 1 ? 's' : ''} sans procédure : ${orphelins.slice(0, 4).map((v) => v.recu).join(', ')}`, link: 'journal' });
  return out;
}

// ---------- Caisse : encaissements, fournisseurs payés et retraits ----------
export function caisse(data, ym) {
  const inMonth = (d) => !ym || String(d || '').startsWith(ym);
  const z = () => ({ DA: 0, '€': 0 });
  const r = { encaisse: z(), parMode: {}, fournisseurs: z(), retraits: z(), parUser: {}, solde: z() };
  for (const v of data.paiements) {
    if (!inMonth(v.date)) continue;
    const d = v.devise === '€' ? '€' : 'DA';
    r.encaisse[d] += num(v.montant);
    (r.parMode[v.mode || 'Autre'] = r.parMode[v.mode || 'Autre'] || z())[d] += num(v.montant);
  }
  for (const p of data.procedures) {
    for (const x of p.reglementsFournisseur || []) if (inMonth(x.date)) r.fournisseurs[p.devise === '€' ? '€' : 'DA'] += num(x.montant);
  }
  for (const x of data.retraits || []) {
    if (!inMonth(x.date)) continue;
    const d = x.devise === '€' ? '€' : 'DA';
    r.retraits[d] += num(x.montant);
    (r.parUser[x.userId] = r.parUser[x.userId] || z())[d] += num(x.montant);
  }
  for (const d of ['DA', '€']) r.solde[d] = r.encaisse[d] - r.fournisseurs[d] - r.retraits[d];
  return r;
}

// ---------- Passeports ----------
// Un passeport doit encore être valable au moins 6 mois : en dessous il n'est pas accepté.
// On prévient dès qu'il approche de cette limite (moins de 7 mois).
export function addMonths(d, n) { const x = new Date(d); x.setMonth(x.getMonth() + n); return x; }
export function passportInfo(client, now = new Date()) {
  if (!client?.passeportExpiration) return null;
  const exp = new Date(`${client.passeportExpiration}T23:59`);
  if (Number.isNaN(exp.getTime())) return null;
  const limite = addMonths(exp, -6); // date à partir de laquelle il n'est plus accepté
  const jours = Math.floor((exp - now) / 86400000);
  const joursAvantLimite = Math.floor((limite - now) / 86400000);
  let state = 'ok';
  if (jours < 0) state = 'expire';
  else if (now >= limite) state = 'refuse';
  else if (now >= addMonths(exp, -7)) state = 'bientot';
  const mois = Math.max(0, Math.round((jours / 30.44) * 10) / 10);
  const labels = {
    ok: `Valable jusqu'au ${exp.toLocaleDateString('fr-FR')}`,
    bientot: `Plus que ${mois.toLocaleString('fr-FR')} mois : il ne sera plus accepté dans ${joursAvantLimite} jour${joursAvantLimite > 1 ? 's' : ''}`,
    refuse: `Moins de 6 mois de validité (${mois.toLocaleString('fr-FR')} mois) : passeport non accepté`,
    expire: 'Passeport expiré',
  };
  return { exp, limite, jours, joursAvantLimite, mois, state, label: labels[state] };
}
export function passportAlerts(data, now = new Date()) {
  const order = { expire: 0, refuse: 1, bientot: 2 };
  return data.clients
    .map((c) => ({ client: c, info: passportInfo(c, now) }))
    .filter((x) => x.info && x.info.state !== 'ok')
    .sort((a, b) => order[a.info.state] - order[b.info.state] || a.info.exp - b.info.exp);
}