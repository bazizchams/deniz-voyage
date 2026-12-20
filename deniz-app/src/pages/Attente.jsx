// Liste d'attente : les offres pas encore disponibles en talons ; à gauche l'offre et ses inscrits dans l'ordre,
// à droite la personne choisie et le rappel. Premier inscrit, premier servi.
// Adresse : #/attente/OFFRE/INSCRIPTION.
import { useMemo, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useData, useAction, go } from '../lib/store.jsx';
import { post } from '../lib/api.js';
import { listeAttente, aRappeler } from '../lib/journee.js';
import { isAdmin, userName } from '../lib/calc.js';
import { money, num, fmtDate, fmtDateTime, fullName, normalize, pluriel, todayISO } from '../lib/format.js';
import { Document, TalonsTete, Talons, TalonGroupe, Talon, Rosace, Fiche, Section, Jauge, CaseTampon, TitrePage, Statut } from '../components/visa.jsx';
import { Empty, Confirm, Menu, ICON } from '../components/ui.jsx';
import { OffreForm, InscriptionForm, ConvertirForm } from '../components/AttenteForms.jsx';
import { WhatsApp } from '../components/WhatsApp.jsx';
import '../css/attente.css';

const PAR_PAGE = 60;
const ETATS = { disponible: ['Ouverte', 'vert'], attente: ['En attente', 'ambre'], fermee: ['Fermée', ''] };
const ORDRE = { disponible: 0, attente: 1, fermee: 2 };
const REPONSE = { interesse: 'Intéressé', injoignable: 'Injoignable', refuse: 'Refuse' };
const plat = (s) => normalize(s).toUpperCase().replace(/[^A-Z0-9]+/g, '<').replace(/^<|<$/g, '');
const nomDe = (x) => fullName(x.client || x);

// Où en est une inscription, en quelques mots.
function etatInscription(x, offre) {
  const i = x.inscription;
  if (i.procedureId) return ['Procédure créée', 'vert'];
  if (i.reponse === 'refuse') return ['Ne veut plus', 'second'];
  if (i.reponse === 'interesse') return ['Intéressé, procédure à créer', 'ambre'];
  if (offre.etat !== 'disponible') return ['Inscrit', ''];
  if (i.reponse === 'injoignable' && i.rappelerLe > todayISO()) return [`Injoignable, rappeler le ${fmtDate(i.rappelerLe)}`, 'second'];
  return [i.reponse === 'injoignable' ? 'Injoignable, à rappeler' : 'À rappeler', 'rouge'];
}

export default function Attente({ route }) {
  const { data, user, update, remove, envoyer } = useData();
  const run = useAction();
  const admin = isAdmin(user);
  const [offreId, inscriptionId] = route;
  const [fenetre, setFenetre] = useState(null);
  const [nombre, setNombre] = useState(PAR_PAGE);
  const ouvrir = (type, extra = {}) => setFenetre({ type, ...extra });

  const offres = useMemo(() => (data.offres || []).slice().sort((a, b) => ORDRE[a.etat] - ORDRE[b.etat] || String(b.createdAt).localeCompare(String(a.createdAt))), [data.offres]);
  const offre = offres.find((o) => o.id === offreId) || offres[0] || null;
  const liste = useMemo(() => (offre ? listeAttente(data, offre.id) : []), [data, offre]);
  const rappels = useMemo(() => (offre ? aRappeler(data, offre.id) : []), [data, offre]);
  const choisie = liste.find((x) => x.inscription.id === inscriptionId) || rappels[0] || liste.find((x) => !x.inscription.procedureId && x.inscription.reponse !== 'refuse') || liste[0] || null;
  const peutGerer = offre && (admin || offre.createdById === user.id);
  const aller = (o, i) => go(`attente/${o?.id || ''}${i ? `/${i.id}` : ''}`);

  const talons = (
    <>
      <TalonsTete titre="Liste d'attente" sous="Premier inscrit, premier servi" action={<button type="button" className="lien" onClick={() => ouvrir('offre')}>Nouvelle offre</button>} />
      <Talons label="Offres">
        {offres.flatMap((o, k) => {
          const mes = (data.inscriptions || []).filter((i) => i.offreId === o.id);
          const n = o.etat === 'disponible' ? aRappeler(data, o.id).length : 0;
          const sous = o.etat === 'disponible' ? (n ? `${pluriel(n, 'personne')} à rappeler` : `Ouverte, ${pluriel(o.inscrits ?? mes.length, 'inscrit')}`)
            : o.etat === 'attente' ? [pluriel(o.personnes ?? mes.length, 'personne'), o.periode].filter(Boolean).join(', ') : 'Fermée';
          const groupe = k === 0 || offres[k - 1].etat !== o.etat ? [<TalonGroupe key={`g${o.etat}`}>{{ disponible: 'Ouvertes', attente: 'En attente', fermee: 'Fermées' }[o.etat]}</TalonGroupe>] : [];
          return [...groupe, <Talon key={o.id} dataId={o.id} sceau={<Rosace cle={o.id} lobes={7} />} titre={o.nom} sous={sous} ton={`agent${o.etat === 'fermee' ? ' fait' : n ? ' ton-rouge' : ''}`} actif={o.id === offre?.id} onClick={() => aller(o)} />];
        })}
      </Talons>
    </>
  );

  if (!offre) {
    return (
      <>
        <Document ecran="attente" talons={talons} ligne={['ATTENTE']} large={<Empty title="Aucune offre en attente" text="Un voyage pas encore disponible, comme une Omra après le Ramadan ? Créez l'offre, inscrivez les personnes intéressées, et l'application vous dira qui rappeler à l'ouverture, dans l'ordre." action={<button type="button" className="bouton plein grand" onClick={() => ouvrir('offre')}>Créer une offre</button>} />} />
        {fenetre?.type === 'offre' && <OffreForm onClose={(r) => { setFenetre(null); if (r?.id) aller(r); }} />}
      </>
    );
  }

  // ---------- Page gauche : l'offre et ses inscrits ----------
  const [etatNom, etatTon] = ETATS[offre.etat] || ETATS.attente;
  const places = num(offre.places);
  const personnes = num(offre.personnes ?? liste.reduce((s, x) => s + x.personnes, 0));
  const autres = Math.max(0, num(offre.inscrits ?? liste.length) - liste.length);
  const changerEtat = (etat, ok) => run(() => update('offres', offre.id, { etat }, offre), ok);
  const coupure = places ? liste.findIndex((x) => x.cumul != null && x.cumul > places) : -1;
  const gauche = (
    <>
      <TitrePage>{offre.nom}</TitrePage>
      <p className="at-sous"><Statut ton={etatTon}>{etatNom}</Statut><span>{[offre.periode, offre.dateEstimee && `vers le ${fmtDate(offre.dateEstimee)}`, offre.prix !== '' && offre.prix != null && `${money(offre.prix, offre.devise)} par personne`].filter(Boolean).join(', ') || 'Date et prix à préciser'}</span></p>
      {offre.description && <p style={{ marginTop: 10 }}>{offre.description}</p>}
      <div className="at-places">
        {places ? <><Jauge part={personnes / places} label={`${personnes} personnes sur ${places} places`} /><div className="bornes"><span><b>{pluriel(personnes, 'personne')}</b> inscrite{personnes > 1 ? 's' : ''}</span><span>sur <b>{places} places</b></span></div></>
          : <p><b>{pluriel(personnes, 'personne')}</b> inscrite{personnes > 1 ? 's' : ''}, nombre de places non fixé.</p>}
      </div>
      {offre.etat === 'disponible' && offre.disponibleLe && <p className="second">Ouverte le {fmtDate(offre.disponibleLe.slice(0, 10))} par {offre.disponiblePar}.</p>}
      <div className="actions" style={{ marginTop: 14 }}>
        {offre.etat !== 'fermee' && <button type="button" className={`bouton${offre.etat === 'disponible' ? ' plein' : ''}`} onClick={() => ouvrir('inscrire')}>Inscrire quelqu'un</button>}
        {peutGerer && offre.etat === 'attente' && <button type="button" className="bouton plein" onClick={() => ouvrir('ouvrir')}>L'offre est disponible</button>}
        {peutGerer && (
          <Menu className="bouton-icone" label={`Actions sur ${offre.nom}`} bouton={<MoreHorizontal {...ICON} />} items={[
            { nom: 'Modifier l\'offre', onClick: () => ouvrir('offre', { offre }) },
            offre.etat === 'disponible' && { nom: 'Remettre en attente', onClick: () => changerEtat('attente', 'Offre remise en attente') },
            offre.etat !== 'fermee' && { nom: 'Fermer l\'offre (plus d\'inscription)', onClick: () => ouvrir('fermer') },
            offre.etat === 'fermee' && { nom: 'Rouvrir en attente', onClick: () => changerEtat('attente', 'Offre rouverte') },
            { nom: 'Supprimer l\'offre', danger: true, onClick: () => ouvrir('supprimerOffre') },
          ].filter(Boolean)} />
        )}
      </div>
      <Section titre={pluriel(liste.length, 'inscrit')} sous={autres ? `et ${pluriel(autres, 'autre inscription')} suivie${autres > 1 ? 's' : ''} par vos collègues` : undefined}>
        {!liste.length ? <p className="second">Personne n'est encore inscrit. Notez chaque personne intéressée : à l'ouverture, vous les rappellerez dans l'ordre.</p> : (
          <ol className="at-liste">
            {liste.slice(0, nombre).flatMap((x, k) => {
              const [texte, ton] = etatInscription(x, offre);
              const ligne = (
                <li key={x.inscription.id} data-id={x.inscription.id}>
                  <button type="button" className="at-inscrit" aria-current={x.inscription.id === choisie?.inscription.id || undefined} onClick={() => aller(offre, x.inscription)}>
                    <span className="at-rang">{x.rang ?? '–'}</span>
                    <span className="at-qui"><b>{nomDe(x)}</b><span>{[x.telephone, x.personnes > 1 ? `${x.personnes} personnes` : '1 personne', admin && userName(data, x.inscription.userId)].filter(Boolean).join(', ')}</span></span>
                    <span className={`at-etat ${ton}`}>{texte}</span>
                  </button>
                </li>
              );
              return k === coupure ? [<li key="coupure" className="at-coupure">Places complètes : la suite est en liste de réserve</li>, ligne] : [ligne];
            })}
          </ol>
        )}
        {liste.length > nombre && <button type="button" className="lien" style={{ marginTop: 10 }} onClick={() => setNombre((n) => n + PAR_PAGE)}>Afficher {Math.min(PAR_PAGE, liste.length - nombre)} de plus</button>}
      </Section>
    </>
  );

  // ---------- Page droite : la personne choisie ----------
  let droite;
  if (!choisie) {
    droite = <Empty title="Personne à rappeler" text={offre.etat === 'fermee' ? 'Cette offre est fermée.' : 'Inscrivez la première personne intéressée.'} />;
  } else {
    const i = choisie.inscription;
    const [texte, ton] = etatInscription(choisie, offre);
    const nom = nomDe(choisie);
    // « Intéressé » : on reste sur la personne pour créer sa procédure. Sinon on passe à la suivante.
    const repondre = async (reponse, ok) => {
      const r = await run(() => envoyer(() => post(`inscriptions/${i.id}/rappel`, { reponse })), ok);
      if (r) aller(offre, reponse === 'interesse' ? i : null);
    };
    const ouverte = offre.etat === 'disponible';
    const fait = !!i.procedureId || i.reponse === 'refuse' || (i.reponse === 'interesse');
    const tampon = i.procedureId ? { forme: 'ovale', haut: 'LISTE D\'ATTENTE', mil: 'CONVERTI' } : i.reponse === 'refuse' ? { forme: 'rond', haut: 'RAPPEL', mil: 'REFUSE' } : { forme: 'rond', haut: 'RAPPEL', mil: 'INTÉRESSÉ' };
    const dansPlaces = choisie.dansPlaces == null ? null : choisie.dansPlaces ? 'Dans les places' : 'En liste de réserve';
    droite = (
      <>
        <div className="at-tete">
          <div><p className="second">Rang</p><p className="at-numero">{choisie.rang ?? '–'}</p></div>
          <div style={{ minWidth: 0 }}><h2 className="titre-page">{nom}</h2><p className={ton}>{texte}</p></div>
        </div>
        <Fiche lignes={[
          ['Téléphone', choisie.telephone || 'Aucun numéro'],
          ['Voyageurs', pluriel(choisie.personnes, 'personne')],
          ['Inscrit le', fmtDate(i.date)],
          ['Suivi par', userName(data, i.userId)],
          ['Place', dansPlaces],
          ['Client', choisie.client ? choisie.client.numero || 'Oui' : 'Pas encore client'],
        ]} />
        {i.note && <p style={{ marginTop: 10, whiteSpace: 'pre-wrap' }}>{i.note}</p>}
        <div className="actions" style={{ marginTop: 14 }}>
          <button type="button" className="bouton" onClick={() => ouvrir('whatsapp', { choisie })}>WhatsApp</button>
          {choisie.client && <button type="button" className="bouton" onClick={() => go(`clients/${choisie.client.id}/voyage${i.procedureId ? `/${i.procedureId}` : ''}`)}>Ouvrir le dossier</button>}
          <Menu className="bouton-icone" label={`Actions sur l'inscription de ${nom}`} bouton={<MoreHorizontal {...ICON} />} items={[
            { nom: 'Modifier l\'inscription', onClick: () => ouvrir('inscription', { inscription: i }) },
            !i.procedureId && { nom: 'Retirer de la liste', danger: true, onClick: () => ouvrir('retirer', { choisie }) },
          ].filter(Boolean)} />
        </div>
        {(i.rappels || []).length > 0 && (
          <Section titre="Rappels">
            <ul className="mvt">{i.rappels.slice().reverse().map((r) => <li key={r.le}><b>{REPONSE[r.reponse] || r.reponse}</b><span className="second">{fmtDateTime(r.le)}, par {r.par}</span></li>)}</ul>
          </Section>
        )}
        <CaseTampon fait={fait} tampon={tampon} alerte={ouverte && !fait && ton === 'rouge'}
          aide={i.procedureId ? 'Procédure créée : le suivi continue dans le dossier.'
            : !ouverte ? (offre.etat === 'fermee' ? 'Offre fermée.' : 'Les rappels commencent quand l\'offre devient disponible.')
              : i.reponse === 'interesse' ? 'Intéressé : créez la procédure pour réserver sa place et encaisser.'
                : i.reponse === 'refuse' ? 'Ne veut plus partir. Si la personne change d\'avis, notez-le.'
                  : 'Appelez ou écrivez, puis notez la réponse.'}>
          {i.procedureId ? <button type="button" className="bouton" onClick={() => go(`clients/${i.clientId}/voyage/${i.procedureId}`)}>Ouvrir la procédure</button>
            : !ouverte ? null
              : i.reponse === 'interesse' ? <button type="button" className="bouton plein grand" onClick={() => ouvrir('convertir', { choisie })}>Créer la procédure</button>
                : i.reponse === 'refuse' ? <button type="button" className="bouton" onClick={() => repondre('interesse', 'Noté : intéressé')}>Il est de nouveau intéressé</button>
                  : <>
                    <button type="button" className="bouton plein" onClick={() => repondre('interesse', 'Noté : intéressé')}>Intéressé</button>
                    <button type="button" className="bouton" onClick={() => repondre('injoignable', 'Noté : à rappeler demain')}>Injoignable</button>
                    <button type="button" className="bouton" onClick={() => repondre('refuse', 'Noté : ne veut plus')}>Refuse</button>
                  </>}
        </CaseTampon>
      </>
    );
  }

  const fermer = () => setFenetre(null);
  const f = fenetre;
  return (
    <>
      <Document ecran="attente" talons={talons} cle={offre.id} gauche={gauche} droite={droite}
        ligne={['ATTENTE', plat(offre.nom), `${personnes}<PERS`, ...(places ? [`${places}<PLACES`] : []), plat(etatNom)]} />
      {f?.type === 'offre' && <OffreForm offre={f.offre} onClose={(r) => { fermer(); if (r?.id && !f.offre) aller(r); }} />}
      {f?.type === 'inscrire' && <InscriptionForm offre={offre} onClose={(r) => { fermer(); if (r?.id) aller(offre, r); }} />}
      {f?.type === 'inscription' && <InscriptionForm offre={offre} inscription={f.inscription} onClose={fermer} />}
      {f?.type === 'convertir' && <ConvertirForm offre={offre} inscription={f.choisie.inscription} nom={nomDe(f.choisie)} onClose={fermer} />}
      {f?.type === 'whatsapp' && <WhatsApp client={f.choisie.client} inscription={f.choisie.client ? undefined : f.choisie.inscription} offre={offre} onClose={fermer} />}
      {f?.type === 'ouvrir' && <Confirm title="L'offre est disponible ?" danger={false} confirmLabel="Ouvrir l'offre"
        text={`${offre.nom} passe en « Ouverte ». ${liste.length ? `${pluriel(liste.length, 'personne')} à rappeler apparaissent dans Ma journée, dans l'ordre d'inscription.` : 'Personne n\'est encore inscrit.'}`}
        onClose={fermer} onConfirm={() => changerEtat('disponible', 'Offre ouverte : rappelez les inscrits dans l\'ordre')} />}
      {f?.type === 'fermer' && <Confirm title="Fermer l'offre ?" danger={false} confirmLabel="Fermer l'offre" text="Plus personne ne pourra s'inscrire. Les inscriptions et les procédures déjà créées restent." onClose={fermer} onConfirm={() => changerEtat('fermee', 'Offre fermée')} />}
      {f?.type === 'supprimerOffre' && <Confirm title="Supprimer l'offre ?" text={num(offre.inscrits) ? `Il reste ${pluriel(num(offre.inscrits), 'inscrit')} : la suppression sera refusée. Fermez plutôt l'offre.` : `${offre.nom}. La suppression est notée dans le journal.`}
        onClose={fermer} onConfirm={async () => { const r = await run(() => remove('offres', offre.id), 'Offre supprimée'); if (r) go('attente'); return r; }} />}
      {f?.type === 'retirer' && <Confirm title="Retirer de la liste ?" text={`${nomDe(f.choisie)} perd son rang. Si la personne ne veut simplement plus partir, notez plutôt « Refuse » : elle reste dans l'historique.`} confirmLabel="Retirer"
        onClose={fermer} onConfirm={async () => { const r = await run(() => remove('inscriptions', f.choisie.inscription.id), 'Inscription retirée'); if (r) aller(offre); return r; }} />}
    </>
  );
}
