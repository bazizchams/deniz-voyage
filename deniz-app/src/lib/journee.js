// « Ma journée » : une seule liste de ce qu'il y a à faire, du plus urgent au moins urgent.
// Fonction pure : tout vient de data (réponse de /api/all, ou scopeData pour la vue d'un agent) et de maintenant.
import { num, fmtDate, daysBetween } from './format.js';
import { relances, annulations, emissions, supplierAlerts, passportAlerts, CURRENCIES, deviseDe, jourISO, userName } from './calc.js';

const URGENCES = { retard: 0, aujourdhui: 1, bientot: 2 };
const ORDRE = ['annulation', 'billet', 'fournisseur', 'rdv', 'attente', 'candidature', 'tache', 'documents', 'passeport', 'depart', 'impaye', 'cloture'];
const JOURS = 7; // au-delà, ce n'est pas encore « bientôt »
const JOURS_CANDIDATURE = 14;
const FERMES = ['Annulé', 'Terminé', 'Refusé'];

const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? 's' : ''}`;
// 'AAAA-MM-JJ' ou 'AAAA-MM-JJTHH:MM' → instant ; une date sans heure vaut jusqu'à la fin du jour.
const instant = (quand) => new Date(quand.length === 10 ? `${quand}T23:59:59` : quand);

// Argent bougé par un compte ce jour-là : il y a alors une caisse à fermer.
function aBouge(data, userId, date) {
  const siens = new Set(data.clients.filter((c) => c.ownerId === userId).map((c) => c.id));
  return data.paiements.some((v) => !v.annule && v.date === date && siens.has(v.clientId))
    || data.procedures.some((p) => siens.has(p.clientId) && (p.reglementsFournisseur || []).some((x) => x.date === date))
    || [...(data.retraits || []), ...(data.depenses || [])].some((x) => x.userId === userId && x.date === date);
}

// Documents pas encore reçus : ceux du client et ceux des accompagnants.
export function documentsManquants(p) {
  const liste = (p.checklist || []).filter((x) => !x.fait).map((x) => x.label);
  for (const v of p.voyageurs || []) for (const x of v.documents || []) if (!x.fait) liste.push(`${x.label} (${v.prenom || v.nom})`);
  return liste;
}

// ---------- Liste d'attente ----------
// Inscrits d'une offre, premier inscrit premier servi : { inscription, client, nom, prenom, telephone, personnes, rang, cumul, dansPlaces }.
// rang et cumul viennent du serveur (toute l'agence) : un agent voit la vraie place de ses inscrits, pas leur ordre entre eux.
// Une personne qui a refusé garde sa ligne mais n'a plus de rang. dansPlaces est null si le nombre de places est inconnu.
export function listeAttente(data, offreId) {
  const places = num((data.offres || []).find((o) => o.id === offreId)?.places);
  const clients = new Map(data.clients.map((c) => [c.id, c]));
  let rang = 0;
  let cumul = 0;
  return (data.inscriptions || []).filter((i) => i.offreId === offreId)
    .sort((a, b) => a.date.localeCompare(b.date) || String(a.createdAt || '').localeCompare(String(b.createdAt || '')))
    .map((i) => {
      const client = clients.get(i.clientId) || null;
      const qui = client || i;
      const personnes = num(i.personnes) || 1;
      const base = { inscription: i, client, nom: qui.nom || '', prenom: qui.prenom || '', telephone: qui.telephone || qui.whatsapp || '', personnes };
      if (i.reponse === 'refuse') return { ...base, rang: null, cumul: null, dansPlaces: false };
      rang = i.rang ?? rang + 1;
      cumul = i.cumul ?? cumul + personnes;
      return { ...base, rang, cumul, dansPlaces: places ? cumul <= places : null };
    });
}
// Personnes à rappeler d'une offre disponible, dans l'ordre. Une personne injoignable revient à sa date de rappel.
export function aRappeler(data, offreId, maintenant = new Date()) {
  const jour = jourISO(maintenant);
  if ((data.offres || []).find((o) => o.id === offreId)?.etat !== 'disponible') return [];
  return listeAttente(data, offreId).filter(({ inscription: i, client }) => !i.procedureId && !['interesse', 'refuse'].includes(i.reponse) && (!i.rappelerLe || i.rappelerLe <= jour) && !client?.archive);
}

// Renvoie { id, type, urgence, quand, titre, detail, client, proc, montant, devise }.
// quand : 'AAAA-MM-JJ', 'AAAA-MM-JJTHH:MM' ou '' (sans date). montant est null quand il n'y en a pas.
export function maJournee(data, maintenant = new Date()) {
  const jour = jourISO(maintenant);
  const out = [];
  const clients = new Map(data.clients.map((c) => [c.id, c]));
  const procs = new Map(data.procedures.map((p) => [p.id, p]));
  const dans = (quand) => daysBetween(jour, quand.slice(0, 10));
  const urgenceDe = (quand) => (!quand ? 'bientot' : instant(quand) < maintenant ? 'retard' : quand.slice(0, 10) === jour ? 'aujourdhui' : 'bientot');
  const ajouter = (x) => out.push({ quand: '', detail: '', client: null, proc: null, montant: null, devise: '', urgence: urgenceDe(x.quand), ...x });

  for (const a of annulations(data, maintenant)) {
    if (dans(a.proc.annulerAvant) > JOURS) continue;
    ajouter({ id: `annulation-${a.proc.id}`, type: 'annulation', quand: a.proc.annulerAvant, titre: `Annuler ou garder : ${a.proc.nom}`, detail: a.proc.annulerNote || '', client: a.client, proc: a.proc });
  }
  for (const a of emissions(data, maintenant)) {
    if (dans(a.proc.limiteEmission) > JOURS) continue;
    ajouter({ id: `billet-${a.proc.id}`, type: 'billet', quand: a.proc.limiteEmission, titre: 'Émettre le billet', detail: [a.proc.pnr && `PNR ${a.proc.pnr}`, a.proc.compagnie || a.proc.nom].filter(Boolean).join(' · '), client: a.client, proc: a.proc });
  }
  for (const a of supplierAlerts(data, maintenant)) {
    ajouter({ id: `fournisseur-${a.proc.id}`, type: 'fournisseur', quand: a.proc.fournisseurAvant, titre: `Payer ${a.proc.fournisseur || 'le fournisseur'}`, detail: a.proc.nom, client: a.client, proc: a.proc, montant: a.t.reste, devise: deviseDe(a.proc) });
  }
  const { impayes, rdv } = relances(data, maintenant);
  for (const a of rdv) {
    const nb = num(a.proc.nbVoyageurs) || 1 + (a.proc.voyageurs || []).length;
    ajouter({ id: `rdv-${a.proc.id}`, type: 'rdv', quand: a.proc.dateRdv, titre: 'Rendez-vous', detail: [a.proc.nom, a.proc.visa?.centre, nb > 1 && `${nb} personnes`].filter(Boolean).join(' · '), client: a.client, proc: a.proc });
  }
  for (const t of data.taches || []) {
    const client = clients.get(t.clientId) || null;
    if (t.fait || client?.archive) continue;
    const quand = t.date ? (t.heure ? `${t.date}T${t.heure}` : t.date) : '';
    if (quand && dans(quand) > JOURS) continue;
    const pour = t.userId !== data.moi && userName(data, t.userId);
    // Une tâche sans date est à faire dès que possible : elle reste dans la liste du jour.
    ajouter({ id: `tache-${t.id}`, type: 'tache', quand, ...(quand ? {} : { urgence: 'aujourdhui' }), titre: t.titre, detail: [t.note, pour && `Pour ${pour}`].filter(Boolean).join(' · '), client, proc: procs.get(t.procedureId) || null });
  }
  for (const o of data.offres || []) {
    const n = aRappeler(data, o.id, maintenant).length;
    if (n) ajouter({ id: `attente-${o.id}`, type: 'attente', urgence: 'aujourdhui', titre: `${o.nom} est ouverte : ${pluriel(n, 'personne')} à rappeler`, detail: o.periode || '', offre: o });
    const responsable = o.createdById === data.moi || data.users.find((u) => u.id === data.moi)?.role === 'admin';
    if (o.etat === 'attente' && o.dateEstimee && o.dateEstimee <= jour && responsable) {
      ajouter({ id: `attente-verifier-${o.id}`, type: 'attente', urgence: 'aujourdhui', titre: `${o.nom} : vérifier si elle est disponible`, detail: `Date estimée : ${fmtDate(o.dateEstimee)}`, offre: o });
    }
  }
  for (const c of data.candidatures || []) {
    const client = clients.get(c.clientId);
    if (c.statut !== 'À préparer' || !c.dateLimite || !client || client.archive || dans(c.dateLimite) > JOURS_CANDIDATURE) continue;
    ajouter({ id: `candidature-${c.id}`, type: 'candidature', quand: c.dateLimite, titre: 'Envoyer la candidature', detail: [c.ecole, c.formation].filter(Boolean).join(' · '), client, proc: procs.get(c.procedureId) || null });
  }
  for (const p of data.procedures) {
    const client = clients.get(p.clientId);
    if (!client || client.archive || FERMES.includes(p.statut)) continue;
    // Documents : dossier bloqué, ou rendez-vous proche avec des pièces qui manquent.
    const manque = documentsManquants(p);
    const proche = p.dateRdv && p.dateRdv >= jour && dans(p.dateRdv) <= JOURS;
    if (p.statut === 'Documents manquants' || (proche && manque.length)) {
      ajouter({ id: `documents-${p.id}`, type: 'documents', quand: p.dateRdv >= jour ? p.dateRdv : '', titre: manque.length ? `${pluriel(manque.length, 'document')} ${manque.length > 1 ? 'manquants' : 'manquant'}` : 'Documents manquants', detail: [p.nom, manque.slice(0, 4).join(', ') + (manque.length > 4 ? '…' : '')].filter(Boolean).join(' · '), client, proc: p });
    }
  }
  for (const p of data.procedures) {
    const client = clients.get(p.clientId);
    if (!client || client.archive || p.statut === 'Annulé' || !p.dateDepart || p.dateDepart < jour || dans(p.dateDepart) > JOURS) continue;
    ajouter({ id: `depart-${p.id}`, type: 'depart', quand: p.dateDepart, titre: p.destination ? `Départ pour ${p.destination}` : 'Départ', detail: [p.nom, p.compagnie, p.vol].filter(Boolean).join(' · '), client, proc: p });
  }
  for (const a of passportAlerts(data, maintenant)) {
    // Seulement les clients avec un dossier en cours : un vieux client n'encombre pas la journée.
    const enCours = data.procedures.filter((p) => p.clientId === a.client.id && !FERMES.includes(p.statut));
    if (!a.proc && !enCours.length) continue;
    const echeance = (a.proc ? [a.proc] : enCours).flatMap((p) => [p.dateRdv, p.dateDepart]).filter((d) => d && d >= jour).sort()[0] || '';
    const urgent = a.info.state !== 'bientot' && echeance && dans(echeance) <= JOURS;
    const v = a.voyageur;
    ajouter({ id: `passeport-${v ? `${a.proc.id}-${v.id}` : a.client.id}`, type: 'passeport', quand: echeance, urgence: urgent ? 'aujourdhui' : 'bientot',
      titre: v ? `Passeport de ${[v.prenom, v.nom].filter(Boolean).join(' ')}` : 'Passeport à renouveler', detail: a.info.label, client: a.client, proc: a.proc || enCours[0] });
  }
  for (const a of impayes) {
    for (const d of CURRENCIES) {
      if (a.totals[d].reste <= 0) continue;
      ajouter({ id: `impaye-${a.client.id}-${d}`, type: 'impaye', titre: 'Reste à payer', detail: `Impayé depuis ${pluriel(a.jours, 'jour')}${a.contact ? `, relancé le ${fmtDate(a.contact)}` : ''}`, client: a.client, montant: a.totals[d].reste, devise: d });
    }
  }
  // Caisse du compte affiché : celle d'aujourd'hui, et la dernière oubliée si ce compte a l'habitude de la fermer.
  if (data.moi) {
    const faites = new Set((data.clotures || []).filter((c) => c.userId === data.moi).map((c) => c.date));
    if (!faites.has(jour) && (faites.size || aBouge(data, data.moi, jour))) ajouter({ id: `cloture-${jour}`, type: 'cloture', quand: jour, titre: 'Fermer la caisse', detail: 'Compter les espèces et noter les écarts' });
    for (let i = 1; faites.size && i <= JOURS; i++) {
      const d = jourISO(new Date(maintenant.getFullYear(), maintenant.getMonth(), maintenant.getDate() - i));
      if (faites.has(d)) break;
      if (aBouge(data, data.moi, d)) { ajouter({ id: `cloture-${d}`, type: 'cloture', quand: d, titre: `Fermer la caisse du ${fmtDate(d)}`, detail: 'Cette journée n\'a pas été fermée' }); break; }
    }
  }

  // Dans un même groupe : par heure, les dates sans heure en fin de journée, puis ce qui n'a pas de date.
  const cle = (x) => (x.quand ? (x.quand.length === 10 ? `${x.quand}T24` : x.quand) : '9999');
  return out.sort((a, b) => URGENCES[a.urgence] - URGENCES[b.urgence] || cle(a).localeCompare(cle(b)) || ORDRE.indexOf(a.type) - ORDRE.indexOf(b.type) || (b.montant || 0) - (a.montant || 0) || a.id.localeCompare(b.id));
}
