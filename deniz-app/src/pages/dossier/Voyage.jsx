// Page « Voyage » du dossier : qui part, où, quand, la procédure en cours, puis l'argent, le visa et les documents qui manquent.
import { MoreHorizontal } from 'lucide-react';
import { useData, useAction } from '../../lib/store.jsx';
import { statutsForClient, userName, deadlineDate, countdown, emissionDate, passportInfo } from '../../lib/calc.js';
import { fullName, fmtDate, todayISO, heure, majuscule, dateLongue } from '../../lib/format.js';
import { Perfore, RosaceClient, Rosace, Fiche, Alerte, Section, Tampon, dateTampon } from '../../components/visa.jsx';
import { ICON, Menu, StatusBadge } from '../../components/ui.jsx';
import { useMinute } from '../../components/Alerts.jsx';
import { resumeFournisseur } from '../../components/SupplierForm.jsx';
import { lobesDe } from '../../lib/guilloche.js';
import { BlocArgent, periode, moisAn, ageDe, passeportAuDepart, documentsDe, corpsDocument, nbVoyageurs, texteVoyageurs } from './commun.jsx';

const ETATS_PASSEPORT = { refuse: 'moins de 6 mois au départ', expire: 'passeport expiré' };

// Une personne du voyage : le client en premier, puis les accompagnants.
function Voyageur({ personne, lien, proc, onClick, lobes }) {
  const info = personne.passeportExpiration ? passeportAuDepart(personne, proc) : null;
  const refus = info && ETATS_PASSEPORT[info.state];
  const age = ageDe(personne.dateNaissance);
  const contenu = (
    <>
      <Rosace cle={personne.id || personne.nom} lobes={lobes} taille={38} />
      <span><b>{fullName(personne)}</b><small>{[lien, age !== '' && age < 18 ? `${age} ans` : ''].filter(Boolean).join(', ')}</small></span>
      <span className={`fin ${refus ? 'rouge' : ''}`}>{!personne.passeportExpiration ? <small>passeport à saisir</small> : refus ? fmtDate(personne.passeportExpiration) : moisAn(personne.passeportExpiration)}</span>
      {refus && <span className="motif">Non accepté, {refus}</span>}
      {!refus && info?.state === 'bientot' && <span className="motif ambre">{info.label}</span>}
    </>
  );
  return <li className={`voyageur ${refus ? 'refuse' : ''}`}>{onClick ? <button type="button" className="do-voyageur" onClick={onClick}>{contenu}</button> : contenu}</li>;
}

// Les étapes du visa en tampons : posés (encre), celui du jour (à tamponner), ceux à venir (contour).
function EtapesVisa({ proc, pays, ouvrir }) {
  const { update } = useData();
  const run = useAction();
  const jour = todayISO();
  const v = proc.visa || { centre: '', numero: '', resultat: '', dates: {} };
  const d = v.dates || {};
  const centre = (v.centre || '').toUpperCase().slice(0, 12);
  const etapes = [
    { k: 'rdv', nom: 'Rendez-vous obtenu', forme: 'coin', haut: 'OBTENU LE', date: d.rdv, bas: centre ? `RDV ${centre}` : '', rot: -6 },
    { k: 'jour', nom: 'Rendez-vous', forme: 'rond', haut: centre || 'RDV', date: proc.dateRdv, rot: 5 },
    { k: 'biometrie', nom: 'Biométrie', forme: 'ovale', haut: 'BIOMÉTRIE', date: d.biometrie, rot: -4 },
    { k: 'depot', nom: 'Passeports déposés', forme: 'hexa', haut: 'DÉPOSÉS', date: d.depot, rot: 3 },
    { k: 'decision', nom: v.resultat === 'refuse' ? 'Visa refusé' : v.resultat === 'accepte' ? 'Visa accordé' : 'Décision', forme: 'rect', haut: v.resultat === 'refuse' ? 'REFUSÉ' : v.resultat === 'accepte' ? 'ACCORDÉ' : 'DÉCISION', date: d.decision, rot: -5 },
    { k: 'rendu', nom: 'Passeports rendus', forme: 'arche', haut: 'RENDUS', date: d.rendu, rot: 4 },
  ];
  const suite = ['biometrie', 'depot', 'decision', 'rendu'].some((k) => d[k]);
  const fait = (e) => (e.k === 'jour' ? !!proc.dateRdv && (proc.dateRdv.slice(0, 10) < jour || suite) : !!e.date);
  const courant = etapes.findIndex((e) => !fait(e));
  // Le jour du rendez-vous, le tampon pose aussi la biométrie : elle se fait au rendez-vous dans les centres.
  const tamponner = (e) => {
    if (e.k === 'decision' || (e.k === 'jour' && (!proc.dateRdv || proc.dateRdv.slice(0, 10) > jour))) return ouvrir('visa', { proc });
    const k = e.k === 'jour' ? 'biometrie' : e.k;
    return run(() => update('procedures', proc.id, { visa: { ...v, dates: { ...d, [k]: jour } } }, { visa: proc.visa }), e.k === 'jour' ? 'Rendez-vous et biométrie notés' : `${e.nom} : noté aujourd'hui`);
  };
  return (
    <ol className={`visa p-${pays}`} style={{ marginTop: 12, '--encre-tampon': 'var(--pays-a)' }}>
      {etapes.map((e, i) => {
        if (fait(e)) {
          const date = e.k === 'jour' ? proc.dateRdv : e.date;
          return <li key={e.k} className="etape"><div className="place"><Tampon forme={e.forme} haut={e.k === 'rdv' ? e.haut : e.haut} mil={e.forme === 'rond' ? dateTampon(date, false) : dateTampon(date)} bas={e.bas || ''} rot={e.rot} encre /></div><span className={e.k === 'decision' && v.resultat === 'refuse' ? 'rouge' : ''}>{e.nom}</span></li>;
        }
        if (i === courant) {
          const aujourdhui = e.k === 'jour' && proc.dateRdv?.slice(0, 10) === jour;
          const plusTard = e.k === 'jour' && proc.dateRdv && !aujourdhui;
          return (
            <li key={e.k} className="etape jour">
              <button type="button" className="geste" onClick={() => tamponner(e)} title={plusTard || e.k === 'decision' || (e.k === 'jour' && !proc.dateRdv) ? 'Modifier le visa' : 'Poser le tampon'}>
                <span className="place"><Tampon forme={e.forme} sur={aujourdhui ? 'Aujourd\'hui' : plusTard ? majuscule(dateLongue(proc.dateRdv).split(' ').slice(0, 1)[0]) : ''} mil={e.k === 'jour' && proc.dateRdv ? (proc.dateRdv.length > 10 ? heure(proc.dateRdv) : dateTampon(proc.dateRdv, false)) : 'À faire'} /></span>
                <b>{e.nom}</b><span className="lien">{plusTard ? fmtDate(proc.dateRdv) : e.k === 'jour' && !proc.dateRdv ? 'Fixer la date' : e.k === 'decision' ? 'Noter la décision' : 'Tamponner'}</span>
              </button>
            </li>
          );
        }
        return <li key={e.k} className="etape a-venir"><div className="place"><Tampon forme={e.forme} /></div><span>{e.nom}</span></li>;
      })}
    </ol>
  );
}

// Les documents qui manquent, à cocher sans ouvrir de fenêtre.
export function Manquants({ proc, allerA, seul }) {
  const { update } = useData();
  const run = useAction();
  const docs = documentsDe(proc);
  const manque = docs.filter((x) => !x.fait);
  const cocher = (x, fait) => run(() => update('procedures', proc.id, corpsDocument(proc, x, fait, todayISO()), x.voyageurId ? { voyageurs: proc.voyageurs } : { checklist: proc.checklist }), fait ? `${x.label} reçu` : `${x.label} à recevoir`);
  if (!docs.length) return <Section titre="Documents" action={<button type="button" className="lien" onClick={() => allerA('documents')}>Faire la liste</button>}><p className="second">Aucune liste de documents pour cette procédure.</p></Section>;
  return (
    <section className="manque">
      <div className="section-titre"><h2>{manque.length ? `${manque.length} document${manque.length > 1 ? 's' : ''} à recevoir` : 'Dossier complet'}</h2>{!seul && <button type="button" className="lien" onClick={() => allerA('documents')}>{docs.length - manque.length} sur {docs.length}</button>}</div>
      <ul style={{ marginTop: 4 }}>
        {manque.slice(0, 8).map((x) => <li key={`${x.voyageurId}-${x.index}`}><label><input type="checkbox" checked={false} onChange={() => cocher(x, true)} /><span>{x.label}{x.qui ? ` de ${x.qui}` : ''}</span></label></li>)}
        {manque.length > 8 && <li><button type="button" className="lien" onClick={() => allerA('documents')}>et {manque.length - 8} autres</button></li>}
      </ul>
    </section>
  );
}

// La procédure choisie : statut, dates, billet, annulation, fournisseur.
function ProcedureCourante({ client, proc, ouvrir }) {
  const { data, update } = useData();
  const run = useAction();
  const now = useMinute();
  const statuts = [...new Set([...statutsForClient(data, client), proc.statut].filter(Boolean))];
  const service = data.services.find((s) => s.id === proc.serviceId);
  const four = resumeFournisseur(proc, service);
  const emission = emissionDate(proc);
  const limite = deadlineDate(proc);
  const lignes = [];
  if (proc.dateRdv) lignes.push(<p key="rdv">Rendez-vous {proc.dateRdv.slice(0, 10) === todayISO() ? 'aujourd\'hui' : `le ${fmtDate(proc.dateRdv)}`}{proc.dateRdv.length > 10 ? ` à ${heure(proc.dateRdv)}` : ''}</p>);
  if (proc.pnr || proc.limiteEmission || proc.numeroBillet) {
    const info = [proc.pnr && `PNR ${proc.pnr}`, proc.compagnie, proc.vol].filter(Boolean).join(', ') || 'Billet';
    if (proc.emisLe || !emission || proc.statut === 'Annulé') lignes.push(<p key="billet">{info}{proc.emisLe ? `, émis le ${fmtDate(proc.emisLe)}` : ''}{proc.numeroBillet ? `, n° ${proc.numeroBillet}` : ''}</p>);
    else {
      const h = (emission - now) / 3600000;
      lignes.push(<div key="billet" className="do-ligne"><p className={h < 48 ? 'rouge' : ''}>{info} : {h < 0 ? 'date d\'émission dépassée' : `à émettre avant ${heure(proc.limiteEmission) || ''} le ${fmtDate(proc.limiteEmission)} (${countdown(h)})`}</p>
        <button type="button" className="bouton petit" onClick={() => run(() => update('procedures', proc.id, { emisLe: todayISO() }, { emisLe: '' }), 'Billet marqué émis')}>Billet émis</button></div>);
    }
  }
  if (limite) {
    if (proc.annulationEtat || proc.statut === 'Annulé') lignes.push(<p key="annul" className="second">{proc.annulationEtat === 'garde' ? 'Réservation gardée' : proc.annulationEtat === 'annule' ? 'Réservation annulée à temps' : 'Procédure annulée'}{proc.annulationPar ? ` par ${proc.annulationPar}` : ''}</p>);
    else {
      const h = (limite - now) / 3600000;
      lignes.push(<div key="annul" className="do-ligne"><p className={h < 48 ? 'rouge' : ''}>{h < 0 ? 'Date d\'annulation dépassée' : `À annuler avant le ${fmtDate(proc.annulerAvant)}${proc.annulerAvant.length > 10 ? ` à ${heure(proc.annulerAvant)}` : ''} (${countdown(h)})`}{proc.annulerNote ? `, ${proc.annulerNote}` : ''}</p>
        <span className="actions"><button type="button" className="bouton petit" onClick={() => run(() => update('procedures', proc.id, { annulationEtat: 'annule' }, { annulationEtat: '' }), 'Réservation annulée')}>Annulée</button><button type="button" className="bouton petit" onClick={() => run(() => update('procedures', proc.id, { annulationEtat: 'garde' }, { annulationEtat: '' }), 'Réservation gardée')}>Gardée</button></span></div>);
    }
  }
  if (four) lignes.push(<p key="four"><button type="button" className={`lien ${four.ton}`} onClick={() => ouvrir('fournisseur', { proc })}>{four.texte}</button></p>);
  return (
    <section className="do-proc">
      <div className="section-titre">
        <h2>{proc.nom}</h2>
        <Menu cote="droite" className="bouton-icone" label={`Actions sur ${proc.nom}`} bouton={<MoreHorizontal {...ICON} />} items={[
          { nom: 'Modifier la procédure', onClick: () => ouvrir('procedure', { proc }) },
          { nom: 'Fournisseur et règlements', onClick: () => ouvrir('fournisseur', { proc }) },
          { nom: 'Suivi du visa', onClick: () => ouvrir('visa', { proc }) },
          { nom: 'Ajouter un voyageur', onClick: () => ouvrir('voyageur', { proc }) },
          { nom: 'Ajouter une tâche', onClick: () => ouvrir('tache') },
          null,
          { nom: 'Supprimer la procédure', danger: true, onClick: () => ouvrir('supprimerProc', { proc }) },
        ]} />
      </div>
      <label className="do-statut"><span className="sr">Statut de {proc.nom}</span>
        <StatusBadge statut={proc.statut} />
        <select value={proc.statut} onChange={(e) => { const s = e.target.value; run(() => update('procedures', proc.id, { statut: s }, { statut: proc.statut }), `Statut : ${s}`); }}>
          {statuts.map((s) => <option key={s}>{s}</option>)}
        </select>
      </label>
      {lignes}
      {proc.notes && <p className="second">{proc.notes}</p>}
    </section>
  );
}

export function Gauche({ client, procs, proc, ouvrir, admin, choisirProc }) {
  const { data } = useData();
  const lobes = lobesDe(data.users, client.ownerId);
  const dest = proc?.destination || client.paysVise;
  const trajet = [dest && `De ${client.ville || 'Algérie'} à ${dest}`, proc?.dateDepart && periode(proc.dateDepart, proc.dateRetour)].filter(Boolean).join(', ');
  const pass = passportInfo(client);
  const voyageurs = proc?.voyageurs || [];
  const nb = proc ? nbVoyageurs(proc) : 1;
  const lien = client.sexe === 'F' ? 'Cliente' : 'Client';
  return (
    <>
      <header className="identite">
        <div>
          {client.numero && <Perfore texte={client.numero} />}
          <h1>{fullName(client)}</h1>
          {trajet && <p className="trajet">{trajet}</p>}
        </div>
        <RosaceClient client={client} taille={178} finesse={2} />
      </header>
      {client.archive && <Alerte ton="ambre" action={<button type="button" className="bouton petit" onClick={() => ouvrir('archiver')}>Désarchiver</button>}>Client archivé : il n'apparaît plus dans les listes de travail.</Alerte>}
      <Fiche lignes={[
        ['Téléphone', client.telephone],
        client.whatsapp && client.whatsapp !== client.telephone ? ['WhatsApp', client.whatsapp] : ['Inscrit le', fmtDate(client.dateInscription)],
        admin ? ['Agent', userName(data, client.ownerId)] : ['Dossier', client.numero],
        pass && pass.state !== 'ok' ? ['Passeport', <span key="p" className={pass.state === 'bientot' ? 'ambre' : 'rouge'}>{pass.label}</span>] : ['', ''],
      ]} />
      <div className="actions">
        <button type="button" className="bouton" onClick={() => ouvrir('procedure')} title="Raccourci : P">Ajouter une procédure</button>
        {(client.telephone || client.whatsapp) && <button type="button" className="bouton" onClick={() => ouvrir('whatsapp')} title="Raccourci : W">WhatsApp</button>}
        <button type="button" className="bouton" onClick={() => ouvrir('client')} title="Raccourci : M">Modifier</button>
        <Menu className="bouton-icone" label="Autres actions" bouton={<MoreHorizontal {...ICON} />} items={[
          { nom: 'Ajouter une tâche', onClick: () => ouvrir('tache') },
          { nom: 'Ajouter une candidature', onClick: () => ouvrir('candidature') },
          client.scanPasseport && { nom: 'Voir le scan du passeport', onClick: () => ouvrir('scan') },
          null,
          { nom: client.archive ? 'Désarchiver' : 'Archiver le client', onClick: () => ouvrir('archiver') },
          { nom: 'Supprimer le client', danger: true, onClick: () => ouvrir('supprimerClient') },
        ]} />
      </div>
      {procs.length > 1 && (
        <Section titre={`${procs.length} procédures`}>
          <ul className="do-procs">
            {procs.map((p) => (
              <li key={p.id} data-id={p.id}><button type="button" aria-current={p.id === proc?.id || undefined} onClick={() => choisirProc(p)}>
                <span>{p.nom}</span><StatusBadge statut={p.statut} />
              </button></li>
            ))}
          </ul>
        </Section>
      )}
      {proc ? <ProcedureCourante client={client} proc={proc} ouvrir={ouvrir} />
        : <Section titre="Aucune procédure"><p className="second">Ajoutez la première procédure : visa, billet, Campus France, hôtel…</p></Section>}
      {proc && (
        <Section titre={texteVoyageurs(nb)} action={<button type="button" className="lien" onClick={() => ouvrir('voyageur', { proc })}>Ajouter un voyageur</button>}>
          <p className="second" style={{ marginTop: 2 }}>{proc.dateDepart && proc.dateDepart > todayISO() ? `Passeports contrôlés pour le départ du ${fmtDate(proc.dateDepart)}` : 'Passeports contrôlés à la date du jour : ajoutez la date de départ pour un contrôle exact'}</p>
          <ul style={{ marginTop: 4 }}>
            <Voyageur personne={client} lien={lien} proc={proc} lobes={lobes} onClick={() => ouvrir('client')} />
            {voyageurs.map((v) => <Voyageur key={v.id} personne={v} lien={v.lien} proc={proc} lobes={lobes} onClick={() => ouvrir('voyageur', { proc, voyageur: v })} />)}
          </ul>
          {nb > 1 + voyageurs.length && <p className="second" style={{ marginTop: 8 }}>{nb - 1 - voyageurs.length} voyageur{nb - 1 - voyageurs.length > 1 ? 's' : ''} sans fiche : ajoutez-les pour contrôler leur passeport.</p>}
        </Section>
      )}
    </>
  );
}

export function Droite({ totals, proc, ouvrir, pays, allerA }) {
  const visa = proc && (proc.visa || /visa/i.test(`${proc.nom} ${proc.categorie || ''}`));
  const v = proc?.visa;
  return (
    <>
      <BlocArgent totals={totals} action={<button type="button" className="bouton plein grand" onClick={() => ouvrir('paiement', { procedureId: proc?.id })} title="Raccourci : V">Encaisser</button>} />
      {visa && <>
        <hr className="filet" />
        <section>
          <div className="section-titre">
            <h2>{/visa/i.test(proc.nom) ? proc.nom.replace(/ famille$/i, '') : `Visa${proc.destination ? ` ${proc.destination}` : ''}`}</h2>
            <button type="button" className="lien" onClick={() => ouvrir('visa', { proc })}>{v?.centre || v?.numero ? <>{[v.centre, v.numero && 'dossier '].filter(Boolean).join(', ')}{v.numero && <b className="nb">{v.numero}</b>}</> : 'Centre et numéro'}</button>
          </div>
          <EtapesVisa proc={proc} pays={pays} ouvrir={ouvrir} />
        </section>
      </>}
      {proc && <><hr className="filet" /><Manquants proc={proc} allerA={allerA} /></>}
    </>
  );
}
