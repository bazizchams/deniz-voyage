// Agenda : tout ce qui a une date, entre deux jours compris. Fonction pure.
import { num } from './format.js';
import { supplierTotals, deviseDe, jourISO, userName } from './calc.js';

const ORDRE = ['rdv', 'depart', 'retour', 'annulation', 'billet', 'fournisseur', 'candidature', 'tache'];
const jourDe = (d) => (d instanceof Date ? jourISO(d) : String(d || '').slice(0, 10));

// Renvoie { id, type, date, heure, titre, detail, client, proc, fait, montant, devise }, trié par date puis heure.
// debut et fin : 'AAAA-MM-JJ' ou objet Date. fait : déjà traité (tâche faite, billet émis, fournisseur payé…).
export function evenements(data, debut, fin) {
  const de = jourDe(debut);
  const a = jourDe(fin);
  const out = [];
  const clients = new Map(data.clients.map((c) => [c.id, c]));
  const procs = new Map(data.procedures.map((p) => [p.id, p]));
  const ajouter = (quand, x) => {
    const date = jourDe(quand);
    if (!date || date < de || date > a) return;
    out.push({ date, heure: String(quand).length > 10 ? String(quand).slice(11, 16) : '', detail: '', client: null, proc: null, fait: false, montant: null, devise: '', ...x });
  };
  for (const proc of data.procedures) {
    const client = clients.get(proc.clientId);
    if (!client || client.archive || proc.statut === 'Annulé') continue;
    const b = { client, proc };
    ajouter(proc.dateRdv, { ...b, id: `rdv-${proc.id}`, type: 'rdv', titre: 'Rendez-vous', detail: [proc.nom, proc.visa?.centre].filter(Boolean).join(' · ') });
    ajouter(proc.dateDepart, { ...b, id: `depart-${proc.id}`, type: 'depart', titre: proc.destination ? `Départ pour ${proc.destination}` : 'Départ', detail: [proc.nom, proc.compagnie, proc.vol].filter(Boolean).join(' · ') });
    ajouter(proc.dateRetour, { ...b, id: `retour-${proc.id}`, type: 'retour', titre: proc.destination ? `Retour de ${proc.destination}` : 'Retour', detail: proc.nom });
    ajouter(proc.annulerAvant, { ...b, id: `annulation-${proc.id}`, type: 'annulation', titre: 'Limite d\'annulation', detail: [proc.nom, proc.annulerNote].filter(Boolean).join(' · '), fait: !!proc.annulationEtat });
    ajouter(proc.limiteEmission, { ...b, id: `billet-${proc.id}`, type: 'billet', titre: 'Limite d\'émission du billet', detail: [proc.pnr && `PNR ${proc.pnr}`, proc.compagnie || proc.nom].filter(Boolean).join(' · '), fait: !!proc.emisLe });
    const t = supplierTotals(proc);
    if (proc.fournisseurAvant && num(t.cout) > 0) {
      ajouter(proc.fournisseurAvant, { ...b, id: `fournisseur-${proc.id}`, type: 'fournisseur', titre: `Payer ${proc.fournisseur || 'le fournisseur'}`, detail: proc.nom, fait: t.reste <= 0, montant: t.reste > 0 ? t.reste : t.cout, devise: deviseDe(proc) });
    }
  }
  for (const c of data.candidatures || []) {
    const client = clients.get(c.clientId);
    if (!client || client.archive) continue;
    ajouter(c.dateLimite, { id: `candidature-${c.id}`, type: 'candidature', titre: 'Date limite de candidature', detail: [c.ecole, c.formation].filter(Boolean).join(' · '), client, proc: procs.get(c.procedureId) || null, fait: c.statut !== 'À préparer' });
  }
  for (const t of data.taches || []) {
    const client = clients.get(t.clientId) || null;
    if (!t.date || client?.archive) continue;
    const pour = t.userId !== data.moi && userName(data, t.userId);
    ajouter(t.heure ? `${t.date}T${t.heure}` : t.date, { id: `tache-${t.id}`, type: 'tache', titre: t.titre, detail: [t.note, pour && `Pour ${pour}`].filter(Boolean).join(' · '), client, proc: procs.get(t.procedureId) || null, fait: !!t.fait });
  }
  // Dans une journée : d'abord ce qui a une heure, puis le reste.
  return out.sort((x, y) => x.date.localeCompare(y.date) || (x.heure || '99').localeCompare(y.heure || '99') || ORDRE.indexOf(x.type) - ORDRE.indexOf(y.type) || x.id.localeCompare(y.id));
}
