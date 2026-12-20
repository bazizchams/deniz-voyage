// Ma journée : à gauche tout ce qu'il y a à faire, du plus urgent au moins urgent ; au milieu la chose choisie et son geste ;
// à droite l'argent du jour et les 7 prochains jours. Une chose faite garde sa ligne avec son tampon jusqu'au soir.
import { useEffect, useMemo, useState } from 'react';
import { useData, useView, useAction, go } from '../lib/store.jsx';
import { maJournee } from '../lib/journee.js';
import { evenements } from '../lib/agenda.js';
import { benefice } from '../lib/stats.js';
import { caisse, globalStats, monthlyCash, jourISO, CURRENCIES } from '../lib/calc.js';
import { money, amount, fullName, dateLongue, dateCourte, heure, majuscule, daysBetween, fmtDate, pluriel } from '../lib/format.js';
import { useMinute } from '../components/Alerts.jsx';
import { Document, TalonsTete, Talons, TalonGroupe, Talon, Rosace, Fiche, CaseTampon, Maillons, Section, dateTampon, paysClient } from '../components/visa.jsx';
import { lobesDe } from '../lib/guilloche.js';
import { Empty } from '../components/ui.jsx';
import { PaymentForm } from '../components/PaymentForm.jsx';
import { SupplierForm } from '../components/SupplierForm.jsx';
import { VisaForm } from '../components/VisaForm.jsx';
import { ClientForm } from '../components/ClientForm.jsx';
import { TacheForm } from '../components/TacheForm.jsx';
import { WhatsApp } from '../components/WhatsApp.jsx';

const plusJours = (jour, n) => { const [y, m, d] = jour.split('-').map(Number); return jourISO(new Date(y, m - 1, d + n)); };
const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const MOIS_COURT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

// Le geste de chaque type : ce que fait le bouton principal, le tampon qui tombe, et comment l'enlever.
// faire(x) renvoie { col, id, corps, avant } (écriture directe), ou { fenetre } (une fenêtre de saisie), ou { aller } (une page).
const GESTES = {
  annulation: { geste: 'Réservation annulée', tampon: { forme: 'coin', haut: 'RÉSERVATION', mil: 'ANNULÉE' }, aide: 'Annulez chez le fournisseur avant l\'heure limite, puis posez le tampon. Si le client garde la réservation, dites-le.', alerte: true,
    faire: (x) => ({ col: 'procedures', id: x.proc.id, corps: { annulationEtat: 'annule' }, avant: { annulationEtat: '' } }) },
  billet: { geste: 'Billet émis', tampon: { forme: 'rect', haut: 'BILLET', mil: 'ÉMIS' }, aide: 'Émettez le billet chez la compagnie avant la limite, puis posez le tampon.', alerte: true,
    faire: (x, jour) => ({ col: 'procedures', id: x.proc.id, corps: { emisLe: jour }, avant: { emisLe: '' } }) },
  fournisseur: { geste: 'Marquer comme payé', tampon: { forme: 'ovale', haut: 'FOURNISSEUR', mil: 'PAYÉ' }, aide: 'Posez le tampon quand le fournisseur est réglé.', faire: () => ({ fenetre: 'fournisseur' }) },
  rdv: { geste: 'Noter le rendez-vous', tampon: { forme: 'arche', haut: 'RENDEZ-VOUS', mil: 'NOTÉ' }, aide: 'Après le rendez-vous, notez les dates du visa : le suivi avance tout seul.', faire: () => ({ fenetre: 'visa' }) },
  tache: { geste: 'Marquer comme fait', tampon: { forme: 'rond', haut: 'TÂCHE', mil: 'FAITE' }, aide: 'Posez le tampon quand c\'est fait.',
    faire: (x) => ({ col: 'taches', id: x.id.slice(6), corps: { fait: true }, avant: { fait: false } }) },
  candidature: { geste: 'Candidature envoyée', tampon: { forme: 'hexa', haut: 'CANDIDATURE', mil: 'ENVOYÉE' }, aide: 'Envoyez la candidature avant la date limite, puis posez le tampon.',
    faire: (x) => ({ col: 'candidatures', id: x.id.slice(12), corps: { statut: 'Envoyée' }, avant: { statut: 'À préparer' } }) },
  impaye: { geste: 'Encaisser', tampon: { forme: 'rect', haut: 'VERSEMENT', mil: 'REÇU' }, aide: 'Encaissez, ou notez la relance : le client revient dans la liste dans 3 jours.', faire: () => ({ fenetre: 'encaisser' }) },
  passeport: { geste: 'Mettre à jour le passeport', tampon: { forme: 'coin', haut: 'PASSEPORT', mil: 'À JOUR' }, aide: 'Quand le client apporte son nouveau passeport, saisissez-le dans sa fiche.', faire: (x) => (x.id.split('-').length > 2 ? { aller: `clients/${x.client.id}/voyage` } : { fenetre: 'client' }) },
  depart: { geste: 'Souhaiter bon voyage', tampon: { forme: 'arche', haut: 'BON', mil: 'VOYAGE' }, aide: 'Un message la veille rassure le client : heure du vol, documents à emporter.', faire: () => ({ fenetre: 'whatsapp' }) },
  documents: { geste: 'Cocher les documents', aide: 'Cochez les pièces reçues dans le dossier.', faire: (x) => ({ aller: `clients/${x.client.id}/documents` }) },
  attente: { geste: 'Ouvrir la liste d\'attente', aide: 'Rappelez les inscrits dans l\'ordre : premier inscrit, premier servi.', faire: (x) => ({ aller: `attente/${x.offre?.id || ''}` }) },
  cloture: { geste: 'Fermer la caisse', aide: 'Comptez les espèces et notez les écarts avant de partir.', faire: (x, jour) => ({ aller: x.quand && x.quand !== jour ? `caisse/${x.quand}` : 'caisse' }) },
};

// Texte court du talon, à gauche : l'heure, le jour, ou depuis combien de temps.
function quandCourt(x, jour) {
  if (x.type === 'impaye') { const n = /(\d+)\s+jour/.exec(x.detail); return n ? `${n[1]} jours` : 'Impayé'; }
  if (!x.quand) return x.urgence === 'aujourdhui' ? 'Ce jour' : 'Sans date';
  const n = daysBetween(jour, x.quand.slice(0, 10));
  if (x.type === 'cloture' && n === 0) return 'Ce soir';
  if (n === 0) return x.quand.length > 10 ? heure(x.quand) : 'Ce jour';
  if (n === -1) return 'Hier';
  if (n === 1) return 'Demain';
  return n < 0 ? `${-n} jours` : `${n} jours`;
}
// La phrase d'état au-dessus du titre.
function etatLong(x, jour) {
  if (x.type === 'impaye') return x.detail.split(',')[0];
  if (!x.quand) return x.urgence === 'aujourdhui' ? 'À faire aujourd\'hui' : 'Sans date';
  const n = daysBetween(jour, x.quand.slice(0, 10));
  const h = x.quand.length > 10 ? ` à ${heure(x.quand)}` : '';
  if (x.urgence === 'retard') return n >= 0 ? `En retard depuis ${heure(x.quand)}` : n === -1 ? 'En retard d\'un jour' : `En retard de ${-n} jours`;
  if (n === 0) return `Aujourd'hui${h}`;
  if (n === 1) return `Demain${h}`;
  return `Dans ${n} jours, ${dateLongue(x.quand)}${h}`;
}
const SOUS = { fournisseur: 'à régler au fournisseur', impaye: 'reste à payer', annulation: 'heure limite pour annuler sans frais', billet: 'heure limite d\'émission', rdv: 'heure du rendez-vous', depart: 'jour du départ', candidature: 'date limite de candidature' };
// La grande valeur de la page : un montant, une heure ou un jour.
function cle(x, jour) {
  if (x.montant != null) return money(x.montant, x.devise || 'DA');
  if (x.quand && x.quand.length > 10) return heure(x.quand);
  if (x.quand && SOUS[x.type]) { const n = daysBetween(jour, x.quand.slice(0, 10)); return n === 0 ? 'Aujourd\'hui' : n === 1 ? 'Demain' : majuscule(dateCourte(x.quand)); }
  return '';
}

function ficheDe(x, data) {
  const p = x.proc;
  const l = [];
  if (x.client) l.push(['Client', fullName(x.client)]);
  if (p) l.push(['Pour', p.nom]);
  if (x.type === 'billet') l.push(['PNR', p.pnr], ['Compagnie', p.compagnie]);
  if (x.type === 'rdv') l.push(['Centre', p.visa?.centre], ['Personnes', (Number(p.nbVoyageurs) || 1 + (p.voyageurs || []).length) > 1 ? String(Number(p.nbVoyageurs) || 1 + (p.voyageurs || []).length) : '']);
  if (x.type === 'fournisseur') l.push(['Fournisseur', p.fournisseur]);
  if (x.type === 'annulation') l.push(['Note', p.annulerNote]);
  if (x.type === 'depart') l.push(['Vol', [p.compagnie, p.vol].filter(Boolean).join(' ')], ['Retour', p.dateRetour ? fmtDate(p.dateRetour) : '']);
  if (x.type === 'impaye' && x.client?.dernierContact) l.push(['Dernière relance', fmtDate(x.client.dernierContact)]);
  if (x.type === 'attente') l.push(['Offre', x.offre?.nom], ['Période', x.offre?.periode]);
  if (x.urgence === 'retard' && x.quand) l.push(['Était dû', majuscule(dateLongue(x.quand))]);
  if (!['impaye', 'attente', 'rdv', 'billet', 'depart', 'annulation'].includes(x.type) && x.detail && !p) l.push(['Détail', x.detail]);
  if (x.type === 'documents' || x.type === 'tache' || x.type === 'passeport' || x.type === 'candidature') l.push(['Détail', x.detail.replace(`${p?.nom || ''} · `, '')]);
  const agent = x.client && data.users.find((u) => u.id === x.client.ownerId);
  if (agent && agent.id !== data.moi) l.push(['Agent', agent.nom]);
  return l;
}

// Ce qui a été fait aujourd'hui sur ce poste : gardé jusqu'à minuit pour que le tampon reste visible.
const cleFaits = (userId, jour) => `deniz.faits.${userId}.${jour}`;
function lireFaits(userId, jour) {
  try {
    // Les jours passés n'ont plus rien à montrer : on les efface.
    for (const k of Object.keys(localStorage)) if (k.startsWith(`deniz.faits.${userId}.`) && k !== cleFaits(userId, jour)) localStorage.removeItem(k);
    return JSON.parse(localStorage.getItem(cleFaits(userId, jour)) || '{}');
  } catch { return {}; }
}

export default function Journee({ route }) {
  const { data: tout, user, update } = useData();
  const data = useView();
  const run = useAction();
  const maintenant = useMinute();
  const jour = jourISO(maintenant);
  const [faits, setFaits] = useState(() => lireFaits(user.id, jour));
  const [fenetre, setFenetre] = useState(null);
  const [tache, setTache] = useState(null);
  useEffect(() => { setFaits(lireFaits(user.id, jour)); }, [user.id, jour]);
  const garder = (f) => { setFaits(f); try { localStorage.setItem(cleFaits(user.id, jour), JSON.stringify(f)); } catch { /* plein */ } };

  const liste = useMemo(() => maJournee(data, maintenant), [data, maintenant]);
  // Une chose faite revient de l'instantané, avec son client et sa procédure d'aujourd'hui.
  const clients = useMemo(() => new Map(data.clients.map((c) => [c.id, c])), [data]);
  const procs = useMemo(() => new Map(data.procedures.map((p) => [p.id, p])), [data]);
  const elements = useMemo(() => {
    const ids = new Set(liste.map((x) => x.id));
    const anciens = Object.values(faits).filter((f) => !ids.has(f.x.id)).map((f) => ({ ...f.x, client: clients.get(f.x.clientId) || null, proc: procs.get(f.x.procId) || null, offre: (data.offres || []).find((o) => o.id === f.x.offreId) }));
    return [...liste, ...anciens];
  }, [liste, faits, clients, procs, data]);
  const estFait = (x) => !!faits[x.id];
  const aFaire = elements.filter((x) => !estFait(x));
  const enRetard = aFaire.filter((x) => x.urgence === 'retard').length;
  const choisi = elements.find((x) => x.id === route[0]) || aFaire[0] || elements[0] || null;

  const noter = (x, defaire) => garder({ ...faits, [x.id]: { x: { id: x.id, type: x.type, urgence: x.urgence, quand: x.quand, titre: x.titre, detail: x.detail, montant: x.montant, devise: x.devise, clientId: x.client?.id, procId: x.proc?.id, offreId: x.offre?.id }, par: user.nom, a: heure(new Date().toTimeString()), defaire } });
  const enlever = async (x) => {
    const f = faits[x.id];
    if (f?.defaire) { const r = await run(() => update(f.defaire.col, f.defaire.id, f.defaire.corps), 'Tampon enlevé'); if (!r) return; }
    const reste = { ...faits };
    delete reste[x.id];
    garder(reste);
  };
  const geste = async (x) => {
    const g = GESTES[x.type];
    const a = g.faire(x, jour);
    if (a.aller) return go(a.aller);
    if (a.fenetre) return setFenetre({ type: a.fenetre, x });
    const r = await run(() => update(a.col, a.id, a.corps, a.avant), `${g.tampon.haut[0]}${g.tampon.haut.slice(1).toLowerCase()} ${g.tampon.mil.toLowerCase()}`);
    if (r) noter(x, { col: a.col, id: a.id, corps: a.avant });
  };
  const garderResa = async (x) => {
    const r = await run(() => update('procedures', x.proc.id, { annulationEtat: 'garde' }, { annulationEtat: '' }), 'Réservation gardée');
    if (r) noter(x, { col: 'procedures', id: x.proc.id, corps: { annulationEtat: '' } });
  };
  const relance = async (x) => {
    const c = x.client;
    const avant = { dernierContact: c.dernierContact || '', relanceApres: c.relanceApres || '' };
    const r = await run(() => update('clients', c.id, { dernierContact: jour, relanceApres: plusJours(jour, 3) }, avant), `${fullName(c)} relancé, de retour dans 3 jours`);
    if (r) noter(x, { col: 'clients', id: c.id, corps: avant });
  };
  // Fenêtre fermée après un enregistrement : la chose est faite.
  const fermer = (r) => { if (r && fenetre?.x && !['whatsapp-seul'].includes(fenetre.type)) noter(fenetre.x, null); setFenetre(null); };

  // Page droite : l'argent et la semaine qui vient.
  const argent = useMemo(() => {
    const ym = jour.slice(0, 7);
    return { jour: caisse(data, jour).encaisse, mois: caisse(data, ym).encaisse, reste: globalStats(data), benef: benefice(data, ym), mois6: monthlyCash(data, 6) };
  }, [data, jour]);
  const semaine = useMemo(() => evenements(data, plusJours(jour, 1), plusJours(jour, 7)).filter((e) => !e.fait), [data, jour]);
  const moisNom = MOIS[Number(jour.slice(5, 7)) - 1];
  const euros = argent.jour['€'] || argent.mois['€'] || argent.reste['€'].reste || argent.benef['€'].benefice;

  const groupes = [['retard', 'En retard'], ['aujourdhui', 'Aujourd\'hui'], ['bientot', 'Ensuite']];
  const proprietaire = choisi?.client ? lobesDe(tout.users, choisi.client.ownerId) : lobesDe(tout.users, data.moi || user.id);
  const pays = choisi?.client ? paysClient(data, choisi.client) : 'agence';
  const g = choisi && GESTES[choisi.type];
  const f = choisi && faits[choisi.id];
  const fait = !!f;
  const [yy, mm, dd] = jour.split('-');
  const qui = data.moi && data.moi !== user.id ? tout.users.find((u) => u.id === data.moi)?.nom : user.nom;

  const talons = (
    <>
      <TalonsTete titre={majuscule(dateLongue(jour))}
        sous={aFaire.length ? <>{pluriel(aFaire.length, 'chose')} à faire{enRetard > 0 && <>, <b className="rouge">{enRetard} en retard</b></>}</> : 'Tout est fait'}
      ><button type="button" className="lien" onClick={() => setTache({})}>Ajouter une tâche</button></TalonsTete>
      {elements.length > 0 && (
        <Talons label="À faire">
          {groupes.map(([u, nom]) => {
            const ici = elements.filter((x) => x.urgence === u);
            if (!ici.length) return null;
            return [
              <TalonGroupe key={u}>{nom}</TalonGroupe>,
              ...ici.map((x) => (
                <Talon key={x.id} dataId={x.id} actif={choisi?.id === x.id} ton={estFait(x) ? 'fait' : x.urgence === 'retard' ? 'retard' : ''}
                  quand={estFait(x) ? 'Fait' : quandCourt(x, jour)}
                  titre={x.type === 'impaye' ? `Impayé de ${money(x.montant, x.devise)}` : x.titre}
                  sous={[x.client && fullName(x.client), x.type === 'impaye' ? '' : x.detail.split(' · ').filter((s) => s !== x.proc?.nom || !x.client).slice(0, 2).join(', ')].filter(Boolean).join(', ')}
                  onClick={() => go(`journee/${x.id}`)} />
              )),
            ];
          })}
        </Talons>
      )}
    </>
  );

  const gauche = !choisi ? (
    <Empty title="Rien à faire pour l'instant" text="Les rendez-vous, billets, fournisseurs, impayés et tâches apparaissent ici dès qu'ils approchent." action={<button type="button" className="bouton" onClick={() => setTache({})}>Ajouter une tâche</button>} />
  ) : (
    <article className={`vignette p-${pays}`}>
      <span className="seau"><Rosace cle={choisi.id} lobes={proprietaire} pays={pays} taille={236} finesse={3} /></span>
      <p className={`etat statut plein ${fait ? 'vert' : choisi.urgence === 'retard' || choisi.type === 'impaye' ? 'rouge' : ''}`}>{fait ? 'Fait aujourd\'hui' : etatLong(choisi, jour)}</p>
      <h2>{choisi.titre}</h2>
      {cle(choisi, jour) && <div><p className={`cle ${choisi.urgence === 'retard' && !fait ? 'rouge' : ''}`}>{cle(choisi, jour)}</p>{SOUS[choisi.type] && <p>{SOUS[choisi.type]}</p>}</div>}
      <Fiche lignes={ficheDe(choisi, data)} />
      <div className="actions">
        {choisi.client && <button type="button" className="bouton" onClick={() => go(`clients/${choisi.client.id}`)}>Ouvrir le dossier</button>}
        {choisi.client && (choisi.client.telephone || choisi.client.whatsapp) && <button type="button" className="bouton" onClick={() => setFenetre({ type: 'whatsapp-seul', x: choisi })}>WhatsApp</button>}
        {!fait && choisi.type === 'annulation' && <button type="button" className="bouton" onClick={() => garderResa(choisi)}>Le client garde la réservation</button>}
        {!fait && choisi.type === 'impaye' && <button type="button" className="bouton" onClick={() => relance(choisi)}>Relancé</button>}
        {choisi.type === 'tache' && !fait && <button type="button" className="bouton" onClick={() => setTache({ id: choisi.id.slice(6) })}>Modifier la tâche</button>}
      </div>
      {g.tampon ? (
        <CaseTampon pays={pays} fait={fait} alerte={g.alerte && !fait && choisi.urgence !== 'bientot'}
          tampon={{ ...g.tampon, ...(choisi.type === 'annulation' && procs.get(choisi.proc?.id)?.annulationEtat === 'garde' ? { haut: 'RÉSERVATION', mil: 'GARDÉE' } : {}), ...(choisi.type === 'impaye' && f && f.defaire ? { haut: 'CLIENT', mil: 'RELANCÉ' } : {}), bas: `${dateTampon(jour, false)} ${(f?.par || user.nom).toUpperCase()}` }}
          aide={fait ? `Tamponné par ${f.par} à ${f.a}.` : g.aide}>
          {fait ? (f.defaire || choisi.type === 'tache' ? <button type="button" className="lien" onClick={() => enlever(choisi)}>Enlever le tampon</button> : <button type="button" className="lien" onClick={() => enlever(choisi)}>Remettre dans la liste</button>)
            : <button type="button" className="bouton plein grand" onClick={() => geste(choisi)}>{g.geste}</button>}
        </CaseTampon>
      ) : (
        <div className="case-tampon sans-tampon">
          <p>{g.aide}</p>
          <div className="actions"><button type="button" className="bouton plein grand" onClick={() => geste(choisi)}>{g.geste}</button></div>
        </div>
      )}
    </article>
  );

  const droite = (
    <>
      <section>
        <table className="releve">
          <caption className="sr">Argent, dinars et euros séparés</caption>
          <thead><tr><th /><th>Dinars</th>{euros ? <th>Euros</th> : null}</tr></thead>
          <tbody>
            <tr className="fort"><th scope="row">Encaissé aujourd'hui</th><td>{money(argent.jour.DA, 'DA')}</td>{euros ? <td>{money(argent.jour['€'], '€')}</td> : null}</tr>
            <tr><th scope="row">Reste à encaisser</th><td>{money(argent.reste.DA.reste, 'DA')}</td>{euros ? <td>{money(argent.reste['€'].reste, '€')}</td> : null}</tr>
            <tr><th scope="row">Encaissé en {moisNom}</th><td>{money(argent.mois.DA, 'DA')}</td>{euros ? <td>{money(argent.mois['€'], '€')}</td> : null}</tr>
            <tr><th scope="row">Bénéfice réel de {moisNom}</th>
              {CURRENCIES.filter((d) => d === 'DA' || euros).map((d) => { const b = argent.benef[d].benefice; return <td key={d} className={b > 0 ? 'vert' : b < 0 ? 'rouge' : ''}>{d === '€' && !b ? '' : money(b, d)}</td>; })}</tr>
          </tbody>
        </table>
      </section>
      <Section titre="Encaissé sur 6 mois" sous="en milliers de DA">
        {argent.mois6.some((m) => m.DA > 0) ? <>
          <div style={{ marginTop: 10 }}><Maillons valeurs={argent.mois6.map((m) => Math.max(0, m.DA))} /></div>
          <div className="mois" style={{ marginTop: 6 }}>
            {argent.mois6.map((m, i) => <span key={m.ym} className={i === 5 ? 'actuel' : ''} title={money(m.DA, 'DA')}><b>{amount(Math.round(m.DA / 100) / 10)}</b>{MOIS_COURT[Number(m.ym.slice(5)) - 1]}</span>)}
          </div>
        </> : <p className="second">Aucun encaissement sur les 6 derniers mois : la courbe se dessinera au premier versement.</p>}
      </Section>
      <Section titre="7 prochains jours">
        {semaine.length ? (
          <ul className="sept">
            {semaine.slice(0, 8).map((e) => (
              <li key={e.id} data-id={e.id}>
                <span>{dateCourte(e.date).replace(/ \S+$/, '')}</span>
                <span>{e.titre}{e.client ? `, ${e.client.nom}` : ''}{e.heure ? ` à ${heure(e.heure)}` : ''}</span>
                {e.montant ? <b>{money(e.montant, e.devise)}</b> : <span />}
              </li>
            ))}
            {semaine.length > 8 && <li><span /><span className="second">et {pluriel(semaine.length - 8, 'autre chose', 'autres choses')}</span><span /></li>}
          </ul>
        ) : <p className="second">Rien de prévu dans les 7 prochains jours.</p>}
      </Section>
    </>
  );

  return (
    <>
      <Document ecran="journee" cle={choisi?.id || 'vide'} pays={pays} talons={talons} gauche={gauche} droite={droite}
        ligne={[`${dd}${mm}${yy.slice(2)}`, (qui || '').toUpperCase(), `${aFaire.length}<A<FAIRE`, enRetard ? `${enRetard}<EN<RETARD` : '']}
        copie={choisi ? [choisi.titre, choisi.client && fullName(choisi.client), choisi.montant != null && money(choisi.montant, choisi.devise)].filter(Boolean).join(', ') : ''} />
      {fenetre?.type === 'encaisser' && <PaymentForm client={fenetre.x.client} onClose={fermer} />}
      {fenetre?.type === 'fournisseur' && <SupplierForm proc={fenetre.x.proc} client={fenetre.x.client} onClose={fermer} />}
      {fenetre?.type === 'visa' && <VisaForm proc={fenetre.x.proc} client={fenetre.x.client} onClose={fermer} />}
      {fenetre?.type === 'client' && <ClientForm client={fenetre.x.client} onClose={() => setFenetre(null)} onSaved={() => noter(fenetre.x, null)} />}
      {fenetre?.type === 'whatsapp' && <WhatsApp client={fenetre.x.client} proc={fenetre.x.proc} onClose={() => setFenetre(null)} onEnvoye={() => noter(fenetre.x, null)} />}
      {fenetre?.type === 'whatsapp-seul' && <WhatsApp client={fenetre.x.client} proc={fenetre.x.proc} modele={fenetre.x.type === 'impaye' ? 'impaye' : fenetre.x.type === 'passeport' ? 'passeport' : undefined} onClose={() => setFenetre(null)} />}
      {tache && <TacheForm tache={tache.id ? (data.taches || []).find((t) => t.id === tache.id) : undefined} initial={{ date: jour }} onClose={() => setTache(null)} />}
    </>
  );
}
