// Dossiers : la liste des clients en talons, et le dossier du client choisi sur la double page.
// Adresse : #/clients/ID/onglet/PROCEDURE ou #/clients/ID/onglet/action (encaisser, procedure, whatsapp, modifier : ouvre la fenêtre).
import { useEffect, useMemo, useState } from 'react';
import { Search } from 'lucide-react';
import { useData, useView, useAction, go } from '../lib/store.jsx';
import { maJournee } from '../lib/journee.js';
import { clientTotals, isAdmin, phoneMatches } from '../lib/calc.js';
import { money, fullName, normalize } from '../lib/format.js';
import { getToken } from '../lib/api.js';
import { Document, TalonsTete, Talons, Talon, RosaceClient, paysClient } from '../components/visa.jsx';
import { Empty, ICON, Modal, Confirm } from '../components/ui.jsx';
import { ClientForm } from '../components/ClientForm.jsx';
import { ProcedureForm } from '../components/ProcedureForm.jsx';
import { PaymentForm, AnnulerRecu, Rembourser } from '../components/PaymentForm.jsx';
import { SupplierForm } from '../components/SupplierForm.jsx';
import { VoyageurForm } from '../components/VoyageurForm.jsx';
import { VisaForm } from '../components/VisaForm.jsx';
import { CandidatureForm } from '../components/CandidatureForm.jsx';
import { TacheForm } from '../components/TacheForm.jsx';
import { WhatsApp } from '../components/WhatsApp.jsx';
import { FERMES, documentsDe, nbVoyageurs, texteVoyageurs, resteCourt } from './dossier/commun.jsx';
import * as Voyage from './dossier/Voyage.jsx';
import * as Documents from './dossier/Documents.jsx';
import * as Argent from './dossier/Argent.jsx';
import * as Etudes from './dossier/Etudes.jsx';
import * as FicheClient from './dossier/Fiche.jsx';
import '../css/dossiers.css';

const ACTIONS = ['encaisser', 'procedure', 'whatsapp', 'modifier'];
const PAR_PAGE = 60;
const ETUDES = /campus|[ée]tude|universit|admission|inscription|master|licence/i;
const plat = (s) => normalize(s).toUpperCase().replace(/[^A-Z0-9]+/g, '<').replace(/^<|<$/g, '');
const ddmmyy = (iso) => (iso ? `${iso.slice(8, 10)}${iso.slice(5, 7)}${iso.slice(2, 4)}` : '');

// Ce qu'on dit d'un client sous son nom : la chose la plus urgente du jour, sinon ce qu'il doit, sinon où en est son dossier.
function sujets(data) {
  const m = new Map();
  for (const x of maJournee(data)) if (x.client && !m.has(x.client.id)) m.set(x.client.id, x.type === 'impaye' ? '' : x.titre.replace(/^Annuler ou garder : /, 'Annuler '));
  return m;
}

export default function Dossiers({ route, nouveauClient }) {
  const { data: tout, user } = useData();
  const data = useView();
  const run = useAction();
  const admin = isAdmin(user);
  const [id, ongletAdresse, extra] = route;

  // Liste : recherche et filtre gardés pendant la session, pour retrouver sa place en revenant.
  const garde = (() => { try { return JSON.parse(sessionStorage.getItem('deniz.dossiers') || '{}'); } catch { return {}; } })();
  const [q, setQ] = useState(garde.q || '');
  const [filtre, setFiltre] = useState(garde.filtre || 'tous');
  const [nombre, setNombre] = useState(PAR_PAGE);
  useEffect(() => { sessionStorage.setItem('deniz.dossiers', JSON.stringify({ q, filtre })); }, [q, filtre]);

  const urgences = useMemo(() => sujets(data), [data]);
  const lignes = useMemo(() => data.clients.map((c) => {
    const t = clientTotals(c.id, data);
    const procs = data.procedures.filter((p) => p.clientId === c.id);
    const reste = t.DA.reste > 0 ? money(t.DA.reste, 'DA') : t['€'].reste > 0 ? money(t['€'].reste, '€') : '';
    const enCours = procs.filter((p) => !FERMES.includes(p.statut)).pop() || procs[procs.length - 1];
    const sujet = c.archive ? 'Archivé' : urgences.get(c.id) || (reste ? `Reste ${reste}` : enCours ? `${enCours.nom}, ${enCours.statut.toLowerCase()}` : 'Aucune procédure');
    return { c, t, reste, sujet };
  }).sort((a, b) => (b.c.dateInscription || '').localeCompare(a.c.dateInscription || '') || String(b.c.numero).localeCompare(String(a.c.numero))), [data, urgences]);

  const trouves = useMemo(() => {
    const n = normalize(q.trim());
    const chiffres = q.replace(/\D/g, '');
    return lignes.filter(({ c, t }) => {
      if (n) {
        const texte = normalize([c.nom, c.prenom, `${c.prenom} ${c.nom}`, c.email, c.numero, c.passeport, c.ville, c.paysVise].join(' '));
        if (!texte.includes(n) && !(chiffres.length >= 3 && phoneMatches(c, q))) return false;
        return true; // une recherche trouve aussi les archivés
      }
      if (filtre === 'archives') return c.archive;
      if (c.archive) return false;
      if (filtre === 'reste') return t.DA.reste > 0 || t['€'].reste > 0;
      return true;
    });
  }, [lignes, q, filtre]);

  const client = data.clients.find((c) => c.id === id) || (!id ? trouves[0]?.c : null);
  const procs = useMemo(() => (client ? data.procedures.filter((p) => p.clientId === client.id).sort((a, b) => (a.dateAjout + (a.createdAt || '')).localeCompare(b.dateAjout + (b.createdAt || ''))) : []), [client, data]);
  const proc = procs.find((p) => p.id === extra) || procs.filter((p) => !FERMES.includes(p.statut)).pop() || procs[procs.length - 1] || null;
  const totals = useMemo(() => (client ? clientTotals(client.id, data) : null), [client, data]);
  const etudes = !!client && ((data.candidatures || []).some((x) => x.clientId === client.id) || procs.some((p) => ETUDES.test(`${p.nom} ${p.categorie || ''}`)));
  const onglet = ['voyage', 'documents', 'argent', 'etudes', 'fiche'].includes(ongletAdresse) && (ongletAdresse !== 'etudes' || etudes) ? ongletAdresse : 'voyage';
  const adresse = (o = onglet, p = proc) => `clients/${client.id}/${o}${p && procs.length > 1 ? `/${p.id}` : ''}`;

  // Fenêtres ouvertes depuis la page, la palette (adresse) ou un raccourci clavier.
  const [fen, setFen] = useState(null);
  const ouvrir = (type, extras = {}) => setFen({ type, ...extras });
  const fermer = () => setFen(null);
  useEffect(() => {
    if (!client || !ACTIONS.includes(extra)) return;
    ouvrir({ encaisser: 'paiement', procedure: 'procedure', whatsapp: 'whatsapp', modifier: 'client' }[extra]);
    window.location.replace(`#/clients/${client.id}/${onglet}`);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client?.id, extra]);
  // Derniers dossiers ouverts : proposés par la recherche quand elle est vide.
  useEffect(() => {
    if (!client) return;
    try { localStorage.setItem('deniz.recent', JSON.stringify([client.id, ...JSON.parse(localStorage.getItem('deniz.recent') || '[]').filter((x) => x !== client.id)].slice(0, 6))); } catch { /* plein */ }
  }, [client?.id]);
  // Raccourcis du dossier : P procédure, V versement, W WhatsApp, M modifier.
  useEffect(() => {
    if (!client) return undefined;
    const on = (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || document.querySelector('.voile')) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
      const t = { p: 'procedure', v: 'paiement', w: 'whatsapp', m: 'client' }[e.key.toLowerCase()];
      if (t) { e.preventDefault(); ouvrir(t); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, [client?.id]);

  const filtres = [['tous', 'Tous'], ['reste', 'Reste à payer'], ['archives', 'Archivés']];
  const talons = (
    <>
      <TalonsTete titre="Dossiers" action={<button type="button" className="lien" onClick={() => nouveauClient(q.trim() && !/\d{3}/.test(q) ? { nom: q.trim().toUpperCase() } : {})}>Nouveau client</button>}>
        <label className="recherche"><Search {...ICON} /><input type="search" placeholder="Nom, téléphone, passeport, DV-…" aria-label="Chercher un client" value={q} onChange={(e) => { setQ(e.target.value); setNombre(PAR_PAGE); }} /></label>
        {!q.trim() && <div className="filtres" role="group" aria-label="Montrer">{filtres.map(([k, l]) => <button type="button" key={k} aria-pressed={filtre === k} onClick={() => { setFiltre(k); setNombre(PAR_PAGE); }}>{l}</button>)}</div>}
      </TalonsTete>
      {data.clients.length === 0 ? <Empty title="Aucun client" text="Ajoutez le premier client de l'agence." />
        : !trouves.length ? <Empty title={q.trim() ? 'Aucun client trouvé' : filtre === 'archives' ? 'Aucun client archivé' : 'Tout le monde a payé'} text={q.trim() ? 'Vérifiez l\'orthographe ou cherchez par téléphone. Vous pouvez aussi l\'ajouter.' : ''}
          action={q.trim() && !/\d{3}/.test(q) ? <button type="button" className="bouton" onClick={() => nouveauClient({ nom: q.trim().toUpperCase() })}>Ajouter {q.trim().toUpperCase()}</button> : null} />
        : (
          <Talons label="Clients">
            {trouves.slice(0, nombre).map(({ c, sujet, reste }) => (
              <Talon key={c.id} dataId={c.id} sceau={<RosaceClient client={c} taille={42} />} actif={client?.id === c.id}
                titre={fullName(c)} sous={sujet} ton={c.archive ? 'fait' : ''} onClick={() => go(`clients/${c.id}/${onglet}`)} title={reste ? `Reste ${reste}` : undefined} />
            ))}
            {trouves.length > nombre && <li className="plus-talons"><button type="button" className="lien" onClick={() => setNombre((n) => n + PAR_PAGE)}>Afficher {Math.min(PAR_PAGE, trouves.length - nombre)} de plus, sur {trouves.length - nombre}</button></li>}
          </Talons>
        )}
    </>
  );

  if (!client) {
    const vide = data.clients.length === 0
      ? <Empty title="Aucun client pour l'instant" text="Ajoutez votre premier client, puis ses procédures et ses versements : le dossier se remplit au fil du travail." action={<button type="button" className="bouton plein grand" onClick={() => nouveauClient({})}>Ajouter un client</button>} />
      : id ? <Empty title="Ce client n'existe plus" text="Il a peut-être été supprimé par un collègue, ou il appartient à un autre agent." action={<button type="button" className="bouton" onClick={() => go('clients')}>Revenir aux dossiers</button>} />
        : <Empty title="Choisissez un client" text="Cliquez sur un nom à gauche, ou cherchez-le." />;
    return <Document ecran="dossiers" talons={talons} gauche={vide} droite={null} ligne={['DOSSIERS', `${data.clients.length}<CLIENTS`]} />;
  }

  const docs = proc ? documentsDe(proc) : [];
  const docsFaits = docs.filter((x) => x.fait).length;
  const nbCand = (data.candidatures || []).filter((x) => x.clientId === client.id).length;
  const onglets = [
    { id: 'voyage', nom: 'Voyage', sous: proc ? texteVoyageurs(nbVoyageurs(proc)) : 'aucune procédure' },
    { id: 'documents', nom: 'Documents', sous: docs.length ? `${docsFaits} sur ${docs.length}` : '', ton: docsFaits < docs.length ? 'rouge' : '' },
    { id: 'argent', nom: 'Argent', sous: resteCourt(totals), ton: totals.DA.reste > 0 || totals['€'].reste > 0 ? 'rouge' : '' },
    etudes && { id: 'etudes', nom: 'Études', sous: nbCand ? `${nbCand} candidature${nbCand > 1 ? 's' : ''}` : '' },
    { id: 'fiche', nom: 'Fiche', sous: 'comptes' },
  ].filter(Boolean);
  const pays = paysClient(data, client);
  const props = { client, procs, proc, totals, ouvrir, admin, pays, choisirProc: (p) => go(adresse(onglet, p)), allerA: (o) => go(adresse(o)) };
  const Page = { voyage: Voyage, documents: Documents, argent: Argent, etudes: Etudes, fiche: FicheClient }[onglet];
  const gauche = <Page.Gauche key={`g${client.id}`} {...props} />;
  const droite = <Page.Droite key={`d${client.id}`} {...props} />;
  const reste = totals.DA.reste > 0 ? `RESTE<${Math.round(totals.DA.reste)}<DA` : totals['€'].reste > 0 ? `RESTE<${Math.round(totals['€'].reste)}<EUR` : 'SOLDE';

  return (
    <>
      <Document ecran="dossiers" cle={client.id} pays={pays} talons={talons} gauche={gauche} droite={droite}
        onglets={onglets} onglet={onglet} onOnglet={(o) => go(adresse(o))}
        ligne={[plat(client.numero), plat(client.nom), plat(client.prenom), proc?.destination || client.ville ? `${plat(client.ville || 'ALGERIE')}<${plat(proc?.destination || client.paysVise || '')}` : '', proc?.dateDepart ? `${ddmmyy(proc.dateDepart)}<${ddmmyy(proc.dateRetour)}` : '', reste]}
        copie={[fullName(client), client.numero, client.telephone].filter(Boolean).join(', ')} />
      <Fenetres fen={fen} fermer={fermer} client={client} proc={proc} run={run} tout={tout} onglet={onglet} />
    </>
  );
}

// Toutes les fenêtres du dossier. Les procédures et versements sont relus à jour au moment de l'ouverture.
function Fenetres({ fen, fermer, client, proc, run, onglet }) {
  const { data, remove, update } = useData();
  if (!fen) return null;
  const p = (fen.proc && data.procedures.find((x) => x.id === fen.proc.id)) || fen.proc || proc;
  switch (fen.type) {
    case 'client': return <ClientForm client={client} onClose={fermer} />;
    case 'procedure': return <ProcedureForm client={client} procedure={fen.proc} onClose={fermer} onSaved={(np) => { if (!fen.proc && np?.id) go(`clients/${client.id}/voyage/${np.id}`); }} />;
    case 'paiement': return <PaymentForm client={client} procedureId={fen.procedureId} paiement={fen.paiement} onClose={fermer} />;
    case 'annuler': return <AnnulerRecu paiement={fen.paiement} onClose={fermer} />;
    case 'rembourser': return <Rembourser paiement={fen.paiement} client={client} onClose={fermer} />;
    case 'fournisseur': return <SupplierForm proc={p} client={client} onClose={fermer} />;
    case 'voyageur': return <VoyageurForm proc={p} client={client} voyageur={fen.voyageur} onClose={fermer} />;
    case 'visa': return <VisaForm proc={p} client={client} onClose={fermer} />;
    case 'candidature': return <CandidatureForm client={client} candidature={fen.candidature} onClose={fermer} />;
    case 'tache': return <TacheForm tache={fen.tache} initial={{ clientId: client.id, procedureId: proc?.id || '' }} onClose={fermer} />;
    case 'whatsapp': return <WhatsApp client={client} proc={fen.proc || proc} modele={fen.modele} onClose={fermer} />;
    case 'scan': return (
      <Modal wide title={`Passeport de ${fullName(client)}`} subtitle={client.passeport ? `N° ${client.passeport}` : undefined} onClose={fermer} footer={<button type="button" className="bouton" onClick={fermer}>Fermer</button>}>
        <img className="do-scan" src={`/api/clients/${client.id}/scan?t=${encodeURIComponent(getToken())}&v=${client.scanPasseport}`} alt={`Scan du passeport de ${fullName(client)}`} />
      </Modal>
    );
    case 'archiver': return (
      <Confirm danger={false} title={client.archive ? `Remettre ${fullName(client)} dans les dossiers ?` : `Archiver ${fullName(client)} ?`} confirmLabel={client.archive ? 'Désarchiver' : 'Archiver'}
        text={client.archive ? 'Il revient dans la liste, les relances et Ma journée.' : 'Il garde ses chiffres et ses reçus, mais sort de la liste, des relances et de Ma journée. Vous le retrouvez avec la recherche ou le filtre Archivés.'}
        onClose={fermer} onConfirm={() => run(() => update('clients', client.id, { archive: !client.archive }, { archive: !!client.archive }), client.archive ? 'Client remis dans les dossiers' : 'Client archivé')} />
    );
    case 'supprimerClient': {
      const nbVersements = data.paiements.filter((v) => v.clientId === client.id).length;
      if (nbVersements) return <Confirm danger={false} title="Suppression impossible" confirmLabel="Archiver" text={`${fullName(client)} a ${nbVersements} reçu${nbVersements > 1 ? 's' : ''} : un client avec des versements ne se supprime pas. Archivez-le : il sort des listes mais garde ses chiffres.`} onClose={fermer} onConfirm={() => run(() => update('clients', client.id, { archive: true }, { archive: false }), 'Client archivé')} />;
      return <Confirm title={`Supprimer ${fullName(client)} ?`} text="Ses procédures, candidatures, tâches et pièces jointes seront aussi supprimées. Une copie reste dans la sauvegarde du jour." onClose={fermer}
        onConfirm={async () => { const r = await run(() => remove('clients', client.id), 'Client supprimé'); if (r) go('clients'); return !!r; }} />;
    }
    case 'supprimerProc': {
      const n = data.paiements.filter((v) => v.procedureId === p.id).length;
      if (n) return <Confirm danger={false} title="Suppression impossible" confirmLabel="Passer en Annulé" text={`« ${p.nom} » a ${n} reçu${n > 1 ? 's' : ''}. Passez-la plutôt en « Annulé » : elle sort du reste à payer et garde son historique.`} onClose={fermer} onConfirm={() => run(() => update('procedures', p.id, { statut: 'Annulé' }, { statut: p.statut }), 'Procédure annulée')} />;
      return <Confirm title={`Supprimer « ${p.nom} » ?`} text="Ses candidatures, tâches et pièces jointes seront aussi supprimées." onClose={fermer}
        onConfirm={async () => { const r = await run(() => remove('procedures', p.id), 'Procédure supprimée'); if (r) go(`clients/${client.id}/${onglet}`); return !!r; }} />;
    }
    default: return null;
  }
}
