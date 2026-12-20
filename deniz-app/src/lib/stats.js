// Statistiques d'une année. Fonctions pures. Dinars et euros toujours séparés, jamais additionnés ni convertis.
import { num, normalize } from './format.js';
import { procTotals, valeurPaiement, caisse, deviseDe, r2, userName, CURRENCIES } from './calc.js';

const vide = () => ({ encaisse: 0, vendu: 0, marge: 0 });
const deux = () => ({ DA: vide(), '€': vide() });
const p2 = (n) => String(n).padStart(2, '0');
const plus = (o, k, n) => { o[k] = r2(o[k] + n); };

// Encaissé : date du versement, remboursements déduits. Vendu et marge : date d'ajout de la procédure.
// La marge ne compte que les procédures dont le coût fournisseur est connu.
function moisDe(data, annee) {
  const mois = Array.from({ length: 12 }, (_, i) => ({ ym: `${annee}-${p2(i + 1)}`, ...deux() }));
  const total = deux();
  const trouver = (d) => (String(d || '').startsWith(`${annee}-`) ? mois[Number(String(d).slice(5, 7)) - 1] : null);
  for (const v of data.paiements) {
    const m = trouver(v.date);
    if (m) for (const x of [m, total]) plus(x[deviseDe(v)], 'encaisse', valeurPaiement(v));
  }
  for (const p of data.procedures) {
    const m = trouver(p.dateAjout);
    if (!m) continue;
    const t = procTotals(p, data.paiements);
    for (const x of [m, total]) { plus(x[deviseDe(p)], 'vendu', t.du); plus(x[deviseDe(p)], 'marge', t.marge || 0); }
  }
  return { annee: Number(annee), mois, total };
}

// Regroupe par une clé : { cle, nom, nombre, DA: {…}, '€': {…} }, les plus vendus d'abord.
function groupes(data, annee, cleDe, nomDe) {
  const map = new Map();
  const groupe = (p) => {
    const cle = cleDe(p);
    if (!map.has(cle)) map.set(cle, { cle, nom: nomDe(p), nombre: 0, ...deux() });
    return map.get(cle);
  };
  const procs = new Map(data.procedures.map((p) => [p.id, p]));
  for (const p of data.procedures) {
    if (!String(p.dateAjout || '').startsWith(`${annee}-`)) continue;
    const g = groupe(p);
    const t = procTotals(p, data.paiements);
    if (p.statut !== 'Annulé') g.nombre += 1;
    plus(g[deviseDe(p)], 'vendu', t.du);
    plus(g[deviseDe(p)], 'marge', t.marge || 0);
  }
  for (const v of data.paiements) {
    const p = procs.get(v.procedureId);
    if (p && String(v.date || '').startsWith(`${annee}-`)) plus(groupe(p)[deviseDe(v)], 'encaisse', valeurPaiement(v));
  }
  return [...map.values()].sort((a, b) => b.nombre - a.nombre || b.DA.vendu - a.DA.vendu || b['€'].vendu - a['€'].vendu || a.nom.localeCompare(b.nom, 'fr'));
}

// Résultat d'un visa : celui noté dans le dossier, sinon le statut d'une procédure de visa. null si pas encore de réponse.
export function resultatVisa(p) {
  if (p.visa?.resultat) return p.visa.resultat;
  if (!p.visa && !/\bvisas?\b/i.test(`${p.nom || ''} ${p.categorie || ''}`)) return null;
  return { 'Accepté': 'accepte', 'Refusé': 'refuse' }[p.statut] || null;
}
// taux : pourcentage arrondi, ou null sans aucune réponse. effectif : nombre de réponses (à toujours afficher avec le taux).
function tauxVisas(data, annee) {
  const compter = () => ({ acceptes: 0, refuses: 0, effectif: 0, taux: null });
  const global = compter();
  const parDestination = new Map();
  for (const p of data.procedures) {
    const r = resultatVisa(p);
    if (!r || !String(p.visa?.dates?.decision || p.dateAjout || '').startsWith(`${annee}-`)) continue;
    const nom = (p.destination || '').trim() || p.nom;
    const cle = normalize(nom);
    if (!parDestination.has(cle)) parDestination.set(cle, { cle, nom, ...compter() });
    for (const x of [global, parDestination.get(cle)]) {
      x[r === 'accepte' ? 'acceptes' : 'refuses'] += 1;
      x.effectif += 1;
      x.taux = Math.round((x.acceptes / x.effectif) * 100);
    }
  }
  return { ...global, parDestination: [...parDestination.values()].sort((a, b) => b.effectif - a.effectif || a.nom.localeCompare(b.nom, 'fr')) };
}

export function statistiques(data, annee) {
  const an = Number(annee);
  const clients = new Map(data.clients.map((c) => [c.id, c]));
  const agent = (p) => clients.get(p.clientId)?.ownerId || '';
  return {
    ...moisDe(data, an),
    precedente: moisDe(data, an - 1),
    parService: groupes(data, an, (p) => normalize((p.nom || '').trim()), (p) => (p.nom || '').trim() || 'Sans nom'),
    parDestination: groupes(data, an, (p) => normalize((p.destination || '').trim()), (p) => (p.destination || '').trim() || 'Sans destination'),
    parAgent: groupes(data, an, agent, (p) => userName(data, agent(p)) || 'Compte supprimé'),
    visas: tauxVisas(data, an),
  };
}

// Bénéfice réel d'un mois (ou de tout, sans ym) : encaissé − remboursé − fournisseurs − dépenses.
// Les retraits sont donnés à part : ils ne diminuent pas le bénéfice.
export function benefice(data, ym) {
  const c = caisse(data, ym);
  return Object.fromEntries(CURRENCIES.map((d) => [d, {
    encaisse: c.encaisse[d], rembourse: c.rembourse[d], fournisseurs: c.fournisseurs[d], depenses: c.depenses[d],
    benefice: r2(num(c.encaisse[d]) - c.rembourse[d] - c.fournisseurs[d] - c.depenses[d]),
    retraits: c.retraits[d],
  }]));
}
