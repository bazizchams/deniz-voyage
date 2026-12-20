// Caisse : la clôture du jour (par compte), le mois (entrées, sorties, retraits, clôtures) et les dépenses de l'agence.
// Adresse : #/caisse (aujourd'hui), #/caisse/AAAA-MM-JJ (un autre jour), #/caisse/mois, #/caisse/depenses.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useData, go } from '../lib/store.jsx';
import { get } from '../lib/api.js';
import { isAdmin, scopeData, caisse, userName } from '../lib/calc.js';
import { money, num, todayISO, dateLongue, majuscule, normalize } from '../lib/format.js';
import { Document, TalonsTete, Talons, Talon, Sceau, Rosace } from '../components/visa.jsx';
import { RetraitForm, DepenseForm, RecurrenteForm } from '../components/CaisseForms.jsx';
import { decalerMois, decalerJour, ddmmyy, cleLigne, texteEcart, moisLong } from './caisse/commun.js';
import * as Jour from './caisse/Jour.jsx';
import * as Mois from './caisse/Mois.jsx';
import * as Depenses from './caisse/Depenses.jsx';
import '../css/caisse.css';

const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const plat = (s) => normalize(s).toUpperCase().replace(/[^A-Z0-9]+/g, '<').replace(/^<|<$/g, '');
const lire = (k, d) => { try { return sessionStorage.getItem(k) || d; } catch { return d; } };

export default function Caisse({ route }) {
  const { data, user } = useData();
  const admin = isAdmin(user);
  const onglet = route[0] === 'mois' || route[0] === 'depenses' ? route[0] : 'jour';
  const date = JOUR.test(route[0] || '') ? route[0] : todayISO();
  const [compteChoisi, setCompteChoisi] = useState(() => (admin ? lire('deniz.caisse.compte', user.id) : user.id));
  const [ym, setYmBrut] = useState(() => lire('deniz.caisse.mois', todayISO().slice(0, 7)));
  const [fenetre, setFenetre] = useState(null);
  const ouvrir = (type, extra = {}) => {
    if (type === 'jour') { choisir(extra.compte); go(`caisse/${extra.date}`); return; }
    setFenetre({ type, ...extra });
  };
  const setYm = (n) => setYmBrut((m) => { const v = decalerMois(m, n); sessionStorage.setItem('deniz.caisse.mois', v); return v; });
  const choisir = (id) => { setCompteChoisi(id); if (admin) sessionStorage.setItem('deniz.caisse.compte', id); };

  // Comptes : l'administrateur voit toute l'équipe (et « Toute l'agence » pour le mois et les dépenses), un agent se voit lui-même.
  const comptes = useMemo(() => (admin
    ? data.users.filter((u) => u.actif !== false || (data.clotures || []).some((c) => c.userId === u.id))
    : data.users.filter((u) => u.id === user.id)), [admin, data, user.id]);
  const tous = admin && onglet !== 'jour' && compteChoisi === 'all';
  const compte = onglet === 'jour' && compteChoisi === 'all' ? user.id : comptes.some((u) => u.id === compteChoisi) || compteChoisi === 'all' ? compteChoisi : user.id;
  const nom = compte === 'all' ? 'l\'agence' : userName(data, compte) || 'compte supprimé';

  // Clôture du jour, demandée au serveur pour chaque compte affiché (l'attendu est toujours calculé là-bas).
  const [etats, setEtats] = useState({});
  const [tour, setTour] = useState(0);
  const recharger = useCallback(() => setTour((t) => t + 1), []);
  useEffect(() => {
    if (onglet !== 'jour') return undefined;
    let fini = false;
    Promise.all(comptes.map((u) => get(`cloture?date=${date}&userId=${u.id}`).then((r) => [u.id, r]).catch((e) => [u.id, { erreur: e.message }])))
      .then((l) => { if (!fini) setEtats(Object.fromEntries(l)); });
    return () => { fini = true; };
  }, [onglet, date, comptes, data.rev, tour]);

  const etatJour = (id) => {
    const e = etats[id];
    if (!e || e.date !== date) return { sous: '' };
    if (e.erreur) return { sous: e.erreur, ton: 'rouge' };
    if (e.cloture) return e.modifieDepuis ? { sous: 'Fermée, chiffres changés depuis', ton: 'rouge' } : { sous: `Fermée, ${texteEcart(e.cloture, money)}`, ton: e.cloture.lignes.some((l) => num(l.ecart) < 0) ? 'rouge' : '' };
    const bouge = e.lignes.some((l) => l.encaisse || l.rembourse || l.fournisseurs || l.retraits || l.depenses);
    if (date > todayISO()) return { sous: 'Jour à venir' };
    return bouge ? { sous: date < todayISO() ? 'Pas fermée' : 'À fermer', ton: date < todayISO() ? 'rouge' : 'ambre' } : { sous: 'Aucun mouvement' };
  };
  const vueDe = useCallback((id) => scopeData(data, id), [data]);
  const sousMois = (id) => {
    const v = vueDe(id);
    if (onglet === 'depenses') { const n = (v.depenses || []).filter((x) => String(x.date).startsWith(ym)).length; return n ? `${n} dépense${n > 1 ? 's' : ''}` : 'Aucune dépense'; }
    const s = caisse(v, ym).solde;
    return `Reste ${money(s.DA, 'DA')}${s['€'] ? ` et ${money(s['€'], '€')}` : ''}`;
  };

  const navMois = <Mois.NavMois ym={ym} setYm={setYm} max={todayISO().slice(0, 7)} />;
  const talons = (
    <>
      <TalonsTete titre={onglet === 'jour' ? 'Caisse du jour' : onglet === 'mois' ? 'Caisse du mois' : 'Dépenses'} sous={onglet === 'jour' ? majuscule(dateLongue(date)) : majuscule(moisLong(ym))}>
        {onglet === 'jour' && (
          <div className="ca-jours">
            <button type="button" className="bouton petit" onClick={() => go(`caisse/${decalerJour(date, -1)}`)}>Veille</button>
            {date !== todayISO() && <button type="button" className="bouton petit" onClick={() => go('caisse')}>Aujourd'hui</button>}
            {date < todayISO() && <button type="button" className="bouton petit" onClick={() => go(`caisse/${decalerJour(date, 1)}`)}>Lendemain</button>}
          </div>
        )}
        {onglet !== 'jour' && navMois}
      </TalonsTete>
      <Talons label="Comptes">
        {admin && onglet !== 'jour' ? <Talon sceau={<Rosace cle="agence" lobes={8} />} ton="agent" titre="Toute l'agence" sous={sousMois('all')} actif={compte === 'all'} onClick={() => choisir('all')} dataId="all" /> : null}
        {comptes.map((u) => {
          const e = onglet === 'jour' ? etatJour(u.id) : { sous: sousMois(u.id) };
          return <Talon key={u.id} dataId={u.id} sceau={<Sceau userId={u.id} />} titre={u.id === user.id ? `${u.nom} (moi)` : u.nom} sous={e.sous} ton={`agent${e.ton ? ` ton-${e.ton}` : ''}`} actif={u.id === compte} onClick={() => choisir(u.id)} />;
        })}
      </Talons>
    </>
  );
  const moiEtat = onglet === 'jour' ? etatJour(compte) : null;
  const onglets = [
    { id: 'jour', nom: 'Clôture', sous: onglet === 'jour' ? (moiEtat.sous.startsWith('Fermée') ? 'fermée' : moiEtat.sous === 'À fermer' || moiEtat.sous === 'Pas fermée' ? 'à fermer' : '') : '', ton: onglet === 'jour' && moiEtat.ton === 'rouge' ? 'rouge' : '' },
    { id: 'mois', nom: 'Le mois', sous: moisLong(ym).replace(/ \d+$/, '') },
    { id: 'depenses', nom: 'Dépenses', sous: '' },
  ];
  const cadre = { ecran: 'caisse', talons, onglets, onglet, onOnglet: (id) => go(`caisse/${id === 'jour' ? '' : id}`), cle: `${onglet}${compte}${onglet === 'jour' ? date : ym}` };
    const qui = compte === 'all' ? 'Toute l\'agence' : compte === user.id ? 'Vos comptes' : `Comptes de ${nom}`;

  let page;
  if (onglet === 'jour') {
    const e = etats[compte];
    page = e && e.date === date && !e.erreur
      ? <JourDoc key={`${compte}${date}${e.cloture?.updatedAt || e.cloture?.createdAt || ''}`} cadre={cadre} compte={compte} nom={nom} date={date} etat={e} ouvrir={ouvrir} recharger={recharger} />
      : <Document {...cadre} ligne={['CAISSE', plat(nom), ddmmyy(date)]} gauche={<p className="second">{e?.erreur || 'Calcul de la caisse…'}</p>} droite={null} />;
  } else {
    const vue = vueDe(compte);
    const P = onglet === 'mois' ? Mois : Depenses;
    const c = caisse(vue, ym);
    page = <Document {...cadre} ligne={onglet === 'mois' ? ['CAISSE', plat(compte === 'all' ? 'AGENCE' : nom), ym.replace('-', ''), 'RESTE', String(Math.round(c.solde.DA)), 'DA'] : ['DEPENSES', plat(compte === 'all' ? 'AGENCE' : nom), ym.replace('-', ''), String(Math.round(c.depenses.DA)), 'DA']}
      gauche={<P.Gauche vue={vue} ym={ym} qui={qui} tous={compte === 'all'} ouvrir={ouvrir} />}
      droite={<P.Droite vue={vue} ym={ym} tous={compte === 'all'} ouvrir={ouvrir} />} />;
  }

  const fermer = () => setFenetre(null);
  return (
    <>
      {page}
      {fenetre?.type === 'retrait' && <RetraitForm retrait={fenetre.retrait} compte={compte} onClose={fermer} />}
      {fenetre?.type === 'depense' && <DepenseForm depense={fenetre.depense} initial={fenetre.initial} compte={compte} onClose={fermer} />}
      {fenetre?.type === 'recurrente' && <RecurrenteForm recurrente={fenetre.recurrente} onClose={fermer} />}
    </>
  );
}

// Le document du jour garde ce qu'on a compté tant qu'on reste sur ce compte et ce jour.
function JourDoc({ cadre, compte, nom, date, etat, ouvrir, recharger }) {
  const [saisie, setSaisie] = useState(() => {
    const c = etat.cloture;
    const comptes = {};
    for (const l of etat.lignes) {
      const avant = c?.lignes.find((x) => cleLigne(x) === cleLigne(l));
      comptes[cleLigne(l)] = avant ? String(avant.compte) : '';
    }
    const fond = c ? c.fond : etat.fondPropose;
    return { comptes, fond: { DA: String(num(fond?.DA)), '€': String(num(fond?.['€'])) }, note: c?.note || '' };
  });
  return (
    <Document {...cadre} ligne={['CAISSE', plat(nom), ddmmyy(date), 'FOND', String(Math.round(num(saisie.fond.DA))), 'DA']}
      gauche={<Jour.Gauche compte={compte} nom={nom} etat={etat} saisie={saisie} setSaisie={setSaisie} />}
      droite={<Jour.Droite compte={compte} nom={nom} date={date} etat={etat} saisie={saisie} setSaisie={setSaisie} ouvrir={ouvrir} recharger={recharger} />} />
  );
}
