// Chiffres : en talons les comptes (l'administrateur choisit qui il regarde), et quatre pages en onglets :
// le mois (encaissé, bénéfice réel), l'année (12 mois, services, destinations, visas), les dossiers (statuts, contrôles,
// clients qui doivent) et l'équipe (administrateur, toute l'agence). Dinars et euros jamais additionnés.
// Adresse : #/chiffres/ONGLET/PERIODE (mois : AAAA-MM, annee : AAAA).
import { useMemo } from 'react';
import { useData, useView, go } from '../lib/store.jsx';
import { globalStats, monthlyCash, procTotals, isAdmin, scopeData, userName, controles, caisse, deviseDe, clientTotals, CURRENCIES } from '../lib/calc.js';
import { statistiques, benefice } from '../lib/stats.js';
import { money, amount, num, fmtDate, fullName, pluriel, todayISO, majuscule } from '../lib/format.js';
import { Document, TalonsTete, Talons, Talon, Rosace, Sceau, Section, TitrePage, Maillons, Alerte } from '../components/visa.jsx';
import { Empty } from '../components/ui.jsx';
import { moisLong, decalerMois, MOIS } from './caisse/commun.js';
import '../css/chiffres.css';

const FINIS = ['Terminé', 'Annulé', 'Refusé', 'Accepté'];
const COURT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const milliers = (n) => amount(Math.round(num(n) / 100) / 10);
const deux = (v, cls) => {
  const ds = CURRENCIES.filter((d) => num(v[d]) !== 0);
  if (!ds.length) return <span className={cls}>{money(0, 'DA')}</span>;
  return ds.map((d, k) => <span key={d} className={cls}>{k ? <br /> : null}{money(v[d], d)}</span>);
};

export default function Chiffres({ route }) {
  const { data: tout, user, scope, setScope } = useData();
  const data = useView();
  const admin = isAdmin(user);
  const equipeVisible = admin && scope === 'all' && tout.users.length > 1;
  const auj = todayISO();
  const [ongletRoute, periode] = route;
  const onglet = ['mois', 'annee', 'dossiers', 'equipe'].includes(ongletRoute) && (ongletRoute !== 'equipe' || equipeVisible) ? ongletRoute : 'mois';
  const ym = onglet === 'mois' && /^\d{4}-\d{2}$/.test(periode || '') ? periode : auj.slice(0, 7);
  const an = onglet === 'annee' && /^\d{4}$/.test(periode || '') ? periode : auj.slice(0, 4);
  const qui = admin && scope !== 'all' ? userName(tout, scope) : admin ? 'Toute l\'agence' : user.nom;

  // ---------- Talons : les comptes ----------
  const comptes = admin ? tout.users.filter((u) => u.actif !== false || tout.clients.some((c) => c.ownerId === u.id)) : [];
  const encaisseMois = (d) => caisse(d, auj.slice(0, 7)).encaisse;
  const sousCompte = (d) => { const e = encaisseMois(d); return `${CURRENCIES.filter((x) => e[x] > 0).map((x) => money(e[x], x)).join(' et ') || money(0, 'DA')} ce mois-ci`; };
  const nav = onglet === 'mois'
    ? <div className="ch-nav"><button type="button" className="bouton" onClick={() => go(`chiffres/mois/${decalerMois(ym, -1)}`)}>Mois précédent</button>{ym < auj.slice(0, 7) && <button type="button" className="bouton" onClick={() => go(`chiffres/mois/${decalerMois(ym, 1)}`)}>Mois suivant</button>}</div>
    : onglet === 'annee'
      ? <div className="ch-nav"><button type="button" className="bouton" onClick={() => go(`chiffres/annee/${Number(an) - 1}`)}>Année {Number(an) - 1}</button>{an < auj.slice(0, 4) && <button type="button" className="bouton" onClick={() => go(`chiffres/annee/${Number(an) + 1}`)}>Année {Number(an) + 1}</button>}</div>
      : null;
  const talons = (
    <>
      <TalonsTete titre="Chiffres" sous={admin ? 'Choisissez qui vous regardez' : 'Vos dossiers et vos encaissements'}>{nav}</TalonsTete>
      <Talons label="Comptes">
        {admin ? (
          <>
            <Talon dataId="all" sceau={<Rosace cle="agence" lobes={8} />} ton="agent" titre="Toute l'agence" sous={sousCompte(tout)} actif={scope === 'all'} onClick={() => setScope('all')} />
            {comptes.map((u) => <Talon key={u.id} dataId={u.id} sceau={<Sceau userId={u.id} />} ton="agent" titre={u.id === user.id ? `${u.nom} (moi)` : u.nom} sous={sousCompte(scopeData(tout, u.id))} actif={scope === u.id} onClick={() => setScope(u.id)} />)}
          </>
        ) : <Talon dataId={user.id} sceau={<Sceau userId={user.id} />} ton="agent" titre={user.nom} sous={sousCompte(data)} actif />}
      </Talons>
    </>
  );

  const onglets = [
    { id: 'mois', nom: 'Le mois', sous: onglet === 'mois' ? MOIS[Number(ym.slice(5, 7)) - 1] : '' },
    { id: 'annee', nom: 'L\'année', sous: onglet === 'annee' ? an : '' },
    { id: 'dossiers', nom: 'Dossiers', sous: '' },
    ...(equipeVisible ? [{ id: 'equipe', nom: 'L\'équipe', sous: '' }] : []),
  ];
  const cadre = { ecran: 'chiffres', talons, onglets, onglet, onOnglet: (id) => go(`chiffres/${id}`), cle: `${onglet}${scope}${ym}${an}` };

  if (!data.clients.length && !data.paiements.length) {
    return <Document {...cadre} ligne={['CHIFFRES']} large={<Empty title="Pas encore de chiffres" text="Ajoutez un client, ses procédures et ses versements : les chiffres se remplissent tout seuls." action={<button type="button" className="bouton plein grand" onClick={() => go('clients')}>Ouvrir les dossiers</button>} />} />;
  }
  if (onglet === 'annee') return <Annee cadre={cadre} data={data} an={an} qui={qui} admin={admin} />;
  if (onglet === 'dossiers') return <Dossiers cadre={cadre} data={data} qui={qui} admin={admin} />;
  if (onglet === 'equipe') return <Equipe cadre={cadre} tout={tout} setScope={setScope} />;
  return <Mois cadre={cadre} data={data} ym={ym} qui={qui} admin={admin} />;
}

/* ---------------------------------------------------------------- Le mois */
function Mois({ cadre, data, ym, qui, admin }) {
  const auj = todayISO();
  const courant = ym === auj.slice(0, 7);
  const c = useMemo(() => caisse(data, ym), [data, ym]);
  const prec = useMemo(() => caisse(data, decalerMois(ym, -1)), [data, ym]);
  const b = useMemo(() => benefice(data, ym), [data, ym]);
  const jour = useMemo(() => caisse(data, auj).encaisse, [data, auj]);
  const s = useMemo(() => globalStats(data), [data]);
  const euros = c.encaisse['€'] > 0 || b['€'].benefice !== 0 || s['€'].reste > 0;
  const versements = data.paiements.filter((v) => String(v.date).startsWith(ym) && v.type !== 'remboursement' && !v.annule);
  // Rythme : comparé au mois précédent à la même date (au prorata des jours), ou au mois entier pour un mois passé.
  const jourDuMois = Number(auj.slice(8, 10));
  const [py, pm] = decalerMois(ym, -1).split('-').map(Number);
  const joursPrec = new Date(py, pm, 0).getDate();
  const ref = courant ? (prec.encaisse.DA * Math.min(jourDuMois, joursPrec)) / joursPrec : prec.encaisse.DA;
  const rythme = ref > 0 ? Math.round(((c.encaisse.DA - ref) / ref) * 100) : null;
  const debiteurs = data.clients.filter((x) => data.procedures.some((p) => p.clientId === x.id && procTotals(p, data.paiements).reste > 0)).length;
  const enCours = data.procedures.filter((p) => !FINIS.includes(p.statut)).length;
  const ventes = data.procedures.filter((p) => String(p.dateAjout || '').startsWith(ym));
  const vendu = ventes.reduce((m, p) => { const t = procTotals(p, data.paiements); m[deviseDe(p)] += t.du; if (t.marge != null) m.marge[deviseDe(p)] += t.marge; return m; }, { DA: 0, '€': 0, marge: { DA: 0, '€': 0 } });
  const parMode = Object.entries(c.parMode).sort((a, x) => x[1].DA - a[1].DA);
  const parService = Object.values(ventes.reduce((m, p) => { const k = p.nom || 'Sans nom'; (m[k] ||= { nom: k, n: 0, DA: 0, '€': 0 }); m[k].n += p.statut === 'Annulé' ? 0 : 1; m[k][deviseDe(p)] += procTotals(p, data.paiements).du; return m; }, {})).sort((a, x) => x.n - a.n || x.DA - a.DA).slice(0, 8);
  const cols = ['DA', ...(euros ? ['€'] : [])];
  const nomMois = majuscule(moisLong(ym));

  const gauche = (
    <>
      <TitrePage sous={qui}>{nomMois}</TitrePage>
      <section className="ch-grand">
        <p className="second">Encaissé {courant ? 'ce mois-ci' : `en ${MOIS[Number(ym.slice(5, 7)) - 1]}`}</p>
        <p className="cle">{money(c.encaisse.DA, 'DA')}</p>
        <p>{c.encaisse['€'] > 0 && <>et <b>{money(c.encaisse['€'], '€')}</b>, </>}{pluriel(versements.length, 'versement')}
          {rythme != null && <span className={`ch-rythme ${rythme >= 0 ? 'vert' : 'rouge'}`}>{rythme >= 0 ? '+' : '−'}{Math.abs(rythme)} % {courant ? 'par rapport au mois dernier à la même date' : 'par rapport au mois précédent'}</span>}
        </p>
        {courant && <p className="second">Aujourd'hui : {CURRENCIES.filter((d) => jour[d] > 0).map((d) => money(jour[d], d)).join(' et ') || money(0, 'DA')}</p>}
      </section>
      <Section titre="Bénéfice réel">
        <table className="releve ch-releve">
          <thead><tr><th /><th>Dinars</th>{euros && <th>Euros</th>}</tr></thead>
          <tbody>
            <tr><th scope="row">Encaissé</th>{cols.map((d) => <td key={d}>{money(b[d].encaisse, d)}</td>)}</tr>
            <tr><th scope="row">Remboursé</th>{cols.map((d) => <td key={d}>{b[d].rembourse ? `− ${money(b[d].rembourse, d)}` : '—'}</td>)}</tr>
            <tr><th scope="row">Fournisseurs payés</th>{cols.map((d) => <td key={d}>{b[d].fournisseurs ? `− ${money(b[d].fournisseurs, d)}` : '—'}</td>)}</tr>
            <tr><th scope="row">Dépenses</th>{cols.map((d) => <td key={d}>{b[d].depenses ? `− ${money(b[d].depenses, d)}` : '—'}</td>)}</tr>
            <tr className="fort"><th scope="row">Bénéfice réel</th>{cols.map((d) => <td key={d} className={b[d].benefice > 0 ? 'vert' : b[d].benefice < 0 ? 'rouge' : ''}>{money(b[d].benefice, d)}</td>)}</tr>
            <tr><th scope="row">Retraits</th>{cols.map((d) => <td key={d} className="second">{b[d].retraits ? money(b[d].retraits, d) : '—'}</td>)}</tr>
          </tbody>
        </table>
        <p className="second ch-note">Encaissé moins remboursé, fournisseurs payés et dépenses. Les retraits ne diminuent pas le bénéfice.</p>
      </Section>
      <Section titre="En ce moment" sous="Tous mois confondus">
        <table className="releve ch-releve">
          <tbody>
            <tr><th scope="row">Reste à encaisser</th>{cols.map((d) => <td key={d} className={s[d].reste > 0 ? 'rouge' : ''}>{money(s[d].reste, d)}</td>)}</tr>
            <tr><th scope="row">Clients qui doivent</th><td colSpan={cols.length}>{debiteurs}</td></tr>
            <tr><th scope="row">Dossiers en cours</th><td colSpan={cols.length}>{enCours}</td></tr>
          </tbody>
        </table>
        <button type="button" className="lien" style={{ marginTop: 10 }} onClick={() => go('chiffres/dossiers')}>Voir les clients qui doivent</button>
      </Section>
    </>
  );

  const droite = (
    <>
      <Section titre="Vendu ce mois-ci" sous={pluriel(ventes.length, 'procédure', 'procédures')}>
        <table className="releve ch-releve">
          <tbody>
            <tr><th scope="row">Vendu</th>{cols.map((d) => <td key={d}>{money(vendu[d], d)}</td>)}</tr>
            <tr><th scope="row">Marge connue</th>{cols.map((d) => <td key={d}>{money(vendu.marge[d], d)}</td>)}</tr>
          </tbody>
        </table>
        {parService.length > 0 && (
          <table className="table ch-table">
            <thead><tr><th>Service</th><th>Ventes</th><th>Montant</th></tr></thead>
            <tbody>{parService.map((x) => <tr key={x.nom}><td>{x.nom}</td><td>{x.n}</td><td>{deux(x)}</td></tr>)}</tbody>
          </table>
        )}
      </Section>
      <Section titre="Encaissé par mode de paiement">
        {!parMode.length ? <p className="second">Aucun versement ce mois-ci.</p> : (
          <table className="table ch-table">
            <tbody>{parMode.map(([m, v]) => <tr key={m}><td>{m}</td><td>{deux(v)}</td></tr>)}</tbody>
          </table>
        )}
      </Section>
      <Section titre="Derniers versements">
        {!versements.length ? <p className="second">Aucun versement.</p> : (
          <ul className="mvt">{versements.slice().sort((a, x) => String(x.date + x.createdAt).localeCompare(String(a.date + a.createdAt))).slice(0, 6).map((v) => {
            const cl = data.clients.find((x) => x.id === v.clientId);
            const p = data.procedures.find((x) => x.id === v.procedureId);
            return (
              <li key={v.id} data-id={v.id}>
                <div><button type="button" className="lien" onClick={() => cl && go(`clients/${cl.id}/argent`)}>{fullName(cl)}</button><small>{[fmtDate(v.date), v.mode, p?.nom, admin && cl && userName(data, cl.ownerId)].filter(Boolean).join(', ')}</small></div>
                <span className="m vert">+ {money(v.montant, deviseDe(v))}</span>
              </li>
            );
          })}</ul>
        )}
      </Section>
    </>
  );
  return <Document {...cadre} gauche={gauche} droite={droite} ligne={['CHIFFRES', ym.replace('-', ''), `${Math.round(c.encaisse.DA)}<DA`, ...(c.encaisse['€'] ? [`${Math.round(c.encaisse['€'])}<EUR`] : [])]} />;
}

/* ---------------------------------------------------------------- L'année */
function Annee({ cadre, data, an, qui }) {
  const st = useMemo(() => statistiques(data, an), [data, an]);
  const euros = st.total['€'].encaisse > 0 || st.total['€'].vendu > 0;
  const cols = ['DA', ...(euros ? ['€'] : [])];
  const evol = (d, k) => { const a = st.total[d][k]; const p = st.precedente.total[d][k]; return p > 0 ? Math.round(((a - p) / p) * 100) : null; };
  const e = evol('DA', 'encaisse');
  const courant = an === todayISO().slice(0, 4);
  const moisFin = courant ? Number(todayISO().slice(5, 7)) : 12;
  const gauche = (
    <>
      <TitrePage sous={qui}>Année {an}</TitrePage>
      <section className="ch-grand">
        <p className="second">Encaissé en {an}{courant ? ' (à ce jour)' : ''}</p>
        <p className="cle">{money(st.total.DA.encaisse, 'DA')}</p>
        <p>{st.total['€'].encaisse > 0 && <>et <b>{money(st.total['€'].encaisse, '€')}</b>. </>}
          {e != null && <span className={`ch-rythme ${e >= 0 ? 'vert' : 'rouge'}`}>{e >= 0 ? '+' : '−'}{Math.abs(e)} % par rapport à {Number(an) - 1}{courant ? ' (année entière)' : ''}</span>}
        </p>
      </section>
      <Section titre="Encaissé mois par mois" sous="en milliers de DA">
        {st.mois.some((m) => m.DA.encaisse > 0) ? <>
          <div style={{ marginTop: 10 }}><Maillons valeurs={st.mois.slice(0, moisFin).map((m) => Math.max(0, m.DA.encaisse))} /></div>
          <div className="ch-mois" style={{ gridTemplateColumns: `repeat(${moisFin}, 1fr)` }}>
            {st.mois.slice(0, moisFin).map((m, i) => <button type="button" key={m.ym} className={courant && i === moisFin - 1 ? 'actuel' : ''} title={money(m.DA.encaisse, 'DA')} onClick={() => go(`chiffres/mois/${m.ym}`)}><b>{milliers(m.DA.encaisse)}</b>{COURT[i]}</button>)}
          </div>
        </> : <p className="second">Aucun encaissement en dinars cette année.</p>}
      </Section>
      <Section titre="Totaux de l'année">
        <table className="releve ch-releve">
          <thead><tr><th /><th>{an}</th><th>{Number(an) - 1}</th></tr></thead>
          <tbody>
            {cols.flatMap((d) => [
              <tr key={`e${d}`}><th scope="row">Encaissé ({d})</th><td>{money(st.total[d].encaisse, d)}</td><td className="second">{money(st.precedente.total[d].encaisse, d)}</td></tr>,
              <tr key={`v${d}`}><th scope="row">Vendu ({d})</th><td>{money(st.total[d].vendu, d)}</td><td className="second">{money(st.precedente.total[d].vendu, d)}</td></tr>,
              <tr key={`m${d}`}><th scope="row">Marge connue ({d})</th><td>{money(st.total[d].marge, d)}</td><td className="second">{money(st.precedente.total[d].marge, d)}</td></tr>,
            ])}
          </tbody>
        </table>
      </Section>
    </>
  );
  const v = st.visas;
  const droite = (
    <>
      <Section titre="Services les plus vendus">
        {!st.parService.length ? <p className="second">Aucune vente cette année.</p> : (
          <table className="table ch-table">
            <thead><tr><th>Service</th><th>Ventes</th><th>Vendu</th></tr></thead>
            <tbody>{st.parService.slice(0, 8).map((x) => <tr key={x.cle}><td>{x.nom}</td><td>{x.nombre}</td><td>{deux({ DA: x.DA.vendu, '€': x['€'].vendu })}</td></tr>)}</tbody>
          </table>
        )}
      </Section>
      <Section titre="Destinations">
        {!st.parDestination.filter((x) => x.cle).length ? <p className="second">Aucune destination notée cette année.</p> : (
          <table className="table ch-table">
            <tbody>{st.parDestination.filter((x) => x.cle).slice(0, 6).map((x) => <tr key={x.cle}><td>{x.nom}</td><td>{pluriel(x.nombre, 'dossier')}</td><td>{deux({ DA: x.DA.vendu, '€': x['€'].vendu })}</td></tr>)}</tbody>
          </table>
        )}
      </Section>
      <Section titre="Visas" sous="Réponses reçues cette année">
        {!v.effectif ? <p className="second">Aucune réponse de visa notée cette année.</p> : (
          <>
            <p className="ch-taux"><span className="cle">{v.taux} %</span> acceptés, sur {pluriel(v.effectif, 'réponse')} ({v.acceptes} acceptés, {v.refuses} refusés)</p>
            <table className="table ch-table">
              <tbody>{v.parDestination.slice(0, 6).map((x) => <tr key={x.cle}><td>{x.nom}</td><td>{x.taux} %</td><td className="second">sur {x.effectif}</td></tr>)}</tbody>
            </table>
          </>
        )}
      </Section>
    </>
  );
  return <Document {...cadre} gauche={gauche} droite={droite} ligne={['CHIFFRES', an, `${Math.round(st.total.DA.encaisse)}<DA`]} />;
}

/* ---------------------------------------------------------------- Dossiers */
function Dossiers({ cadre, data, qui, admin }) {
  const total = data.procedures.length;
  const statuts = Object.entries(data.procedures.reduce((m, p) => { const k = p.statut || 'Sans statut'; m[k] = (m[k] || 0) + 1; return m; }, {})).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...statuts.map(([, n]) => n));
  const ctrl = admin ? controles(data) : [];
  const doivent = data.clients.map((c) => ({ c, t: clientTotals(c.id, data) })).filter((x) => CURRENCIES.some((d) => x.t[d]?.reste > 0))
    .sort((a, b) => (b.t.DA?.reste || 0) - (a.t.DA?.reste || 0) || (b.t['€']?.reste || 0) - (a.t['€']?.reste || 0));
  const enCours = data.procedures.filter((p) => !FINIS.includes(p.statut)).length;
  const gauche = (
    <>
      <TitrePage sous={qui}>Dossiers</TitrePage>
      <section className="ch-grand">
        <p className="second">Dossiers en cours</p>
        <p className="cle">{enCours}</p>
        <p>sur {pluriel(total, 'procédure')}, {pluriel(data.clients.length, 'client')}</p>
      </section>
      <Section titre="Par statut">
        {!statuts.length ? <p className="second">Aucune procédure.</p> : (
          <ul className="ch-barres">{statuts.map(([st, n]) => (
            <li key={st}><span>{st}</span><span className="ch-barre"><i style={{ width: `${(n / max) * 100}%` }} /></span><b>{n}</b></li>
          ))}</ul>
        )}
      </Section>
    </>
  );
  const droite = (
    <>
      {admin && (
        <Section titre="Contrôles" sous={ctrl.length ? `${pluriel(ctrl.length, 'point')} à vérifier` : 'Rien d\'anormal dans les chiffres'}>
          {ctrl.map((x, i) => <Alerte key={i} ton={x.tone === 'danger' ? 'rouge' : 'ambre'} action={<button type="button" className="lien" onClick={() => go(x.link === 'journal' ? 'parametres/journal' : x.link)}>Voir</button>}>{x.text}</Alerte>)}
        </Section>
      )}
      <Section titre="Clients qui doivent" sous={doivent.length ? pluriel(doivent.length, 'client') : undefined}>
        {!doivent.length ? <p className="second">Tous les clients sont à jour.</p> : (
          <table className="table ch-table">
            <tbody>{doivent.slice(0, 12).map(({ c, t }) => (
              <tr key={c.id} className="cliquable" tabIndex={0} onClick={() => go(`clients/${c.id}/argent`)} onKeyDown={(e) => { if (e.key === 'Enter') go(`clients/${c.id}/argent`); }}>
                <td><b>{fullName(c)}</b><small>{[c.numero, admin && userName(data, c.ownerId)].filter(Boolean).join(', ')}</small></td>
                <td>{deux({ DA: t.DA?.reste > 0 ? t.DA.reste : 0, '€': t['€']?.reste > 0 ? t['€'].reste : 0 }, 'rouge')}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
        {doivent.length > 12 && <p className="second" style={{ marginTop: 8 }}>et {pluriel(doivent.length - 12, 'autre client')}.</p>}
      </Section>
    </>
  );
  return <Document {...cadre} gauche={gauche} droite={droite} ligne={['CHIFFRES', 'DOSSIERS', `${enCours}<EN<COURS`]} />;
}

/* ---------------------------------------------------------------- L'équipe */
function Equipe({ cadre, tout, setScope }) {
  const ym = todayISO().slice(0, 7);
  const an = ym.slice(0, 4);
  const lignes = tout.users.filter((u) => u.actif !== false || tout.clients.some((c) => c.ownerId === u.id)).map((u) => {
    const d = scopeData(tout, u.id);
    const s = globalStats(d);
    const st = statistiques(d, an);
    return {
      u, clients: d.clients.length,
      enCours: d.procedures.filter((p) => !FINIS.includes(p.statut)).length,
      mois: caisse(d, ym).encaisse,
      reste: { DA: s.DA.reste, '€': s['€'].reste },
      marge: { DA: st.total.DA.marge, '€': st.total['€'].marge },
      benef: benefice(d, ym),
    };
  });
  const large = (
    <>
      <TitrePage sous={`Cliquez sur un nom pour voir exactement ce qu'il voit. Marge : année ${an}.`}>L'équipe</TitrePage>
      <table className="table ch-equipe">
        <thead><tr><th>Agent</th><th>Clients</th><th>En cours</th><th>Encaissé ce mois-ci</th><th>Bénéfice réel du mois</th><th>Reste à encaisser</th><th>Marge connue</th></tr></thead>
        <tbody>{lignes.map((x) => (
          <tr key={x.u.id} className="cliquable" tabIndex={0} onClick={() => { setScope(x.u.id); go('chiffres'); }} onKeyDown={(e) => { if (e.key === 'Enter') { setScope(x.u.id); go('chiffres'); } }}>
            <td><span className="ch-agent"><Sceau userId={x.u.id} taille={32} /><span><b>{x.u.nom}</b><small>{x.u.role === 'admin' ? 'administrateur' : x.u.catalogue && x.u.catalogue !== x.u.id ? `services de ${userName(tout, x.u.catalogue)}` : 'son catalogue'}{x.u.actif === false ? ', désactivé' : ''}</small></span></span></td>
            <td>{x.clients}</td>
            <td>{x.enCours}</td>
            <td><b>{deux(x.mois)}</b></td>
            <td>{deux({ DA: x.benef.DA.benefice, '€': x.benef['€'].benefice })}</td>
            <td>{deux(x.reste, 'rouge')}</td>
            <td>{deux(x.marge)}</td>
          </tr>
        ))}</tbody>
      </table>
    </>
  );
  return <Document {...cadre} large={large} ligne={['CHIFFRES', 'EQUIPE', `${lignes.length}<COMPTES`]} />;
}
