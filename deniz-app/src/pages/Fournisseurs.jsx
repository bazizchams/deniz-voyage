// Fournisseurs : en talons les fournisseurs (et « Tous »), à gauche ce qu'on leur doit dossier par dossier,
// à droite le dossier choisi, ses règlements et le tampon « payé ».
// Adresse : #/fournisseurs/FOURNISSEUR/PROCEDURE (FOURNISSEUR encodé, « tous » pour l'ensemble).
import { useEffect, useMemo, useState } from 'react';
import { useData, useView, go } from '../lib/store.jsx';
import { supplierRows, supplierSummary, isAdmin, userName, deviseDe } from '../lib/calc.js';
import { money, amount, num, fmtDate, fullName, normalize, pluriel, todayISO } from '../lib/format.js';
import { Document, TalonsTete, Talons, TalonGroupe, Talon, Rosace, Fiche, Section, Jauge, CaseTampon, TitrePage, Statut, dateTampon } from '../components/visa.jsx';
import { Search } from 'lucide-react';
import { Empty, ICON } from '../components/ui.jsx';
import { SupplierForm } from '../components/SupplierForm.jsx';
import '../css/fournisseurs.css';

const TOUS = 'tous';
const SANS = 'Sans nom';
const VUES = [['apayer', 'À payer'], ['payes', 'Payés'], ['tous', 'Tous']];
const plat = (s) => normalize(s).toUpperCase().replace(/[^A-Z0-9]+/g, '<').replace(/^<|<$/g, '');
const cleDe = (r) => (r.proc.fournisseur || '').trim() || SANS;
const vide = () => ({ DA: 0, '€': 0 });
const lireVue = () => { try { return sessionStorage.getItem('deniz.fourn.vue') || 'apayer'; } catch { return 'apayer'; } };

// Échéance en quelques mots, avec sa couleur.
function echeance(r) {
  if (r.proc.statut === 'Annulé') return ['Procédure annulée', 'second'];
  if (!r.t.cout) return ['Coût à renseigner', 'ambre'];
  if (r.t.reste <= 0) return ['Payé', 'vert'];
  const j = r.jours;
  if (j == null) return ['Sans date limite', 'second'];
  if (j < 0) return [`En retard de ${pluriel(-j, 'jour')}`, 'rouge'];
  if (j === 0) return ['À payer aujourd\'hui', 'rouge'];
  if (j <= 7) return [`Dans ${pluriel(j, 'jour')}`, 'ambre'];
  return [`Avant le ${fmtDate(r.proc.fournisseurAvant)}`, ''];
}

// Totaux d'un ensemble de dossiers, par devise.
function totaux(rows, ym) {
  return rows.reduce((s, r) => {
    const d = deviseDe(r.proc) === '€' ? '€' : 'DA';
    if (r.proc.statut !== 'Annulé') s.cout[d] += r.t.cout;
    s.paye[d] += r.t.paye;
    s.reste[d] += r.t.reste;
    s.mois[d] += (r.proc.reglementsFournisseur || []).filter((x) => String(x.date || '').startsWith(ym)).reduce((a, x) => a + num(x.montant), 0);
    if (r.t.reste > 0) s.ouverts += 1;
    if (r.t.reste > 0 && r.jours != null && r.jours < 0) s.retard += 1;
    if (r.t.reste > 0 && r.jours != null && r.jours >= 0 && r.jours <= 7) s.bientot += 1;
    return s;
  }, { cout: vide(), paye: vide(), reste: vide(), mois: vide(), ouverts: 0, retard: 0, bientot: 0 });
}

const deuxDevises = (v, ton, def = 'DA') => {
  const ds = ['DA', '€'].filter((d) => v[d] > 0);
  if (!ds.length) return <span className={ton ? 'second' : ''}>{money(0, def)}</span>;
  return ds.map((d, k) => <span key={d} className={ton}>{k ? ' et ' : ''}{money(v[d], d)}</span>);
};

export default function Fournisseurs({ route }) {
  const { user, scope, data: tout } = useData();
  const data = useView();
  const admin = isAdmin(user);
  const voirAgent = admin && scope === 'all' && tout.users.length > 1;
  const [cleRoute = TOUS, procId] = route;
  const cle = (() => { try { return decodeURIComponent(cleRoute); } catch { return cleRoute; } })();
  const [vue, setVue] = useState(lireVue);
  const [q, setQ] = useState('');
  const [fenetre, setFenetre] = useState(null);
  useEffect(() => { try { sessionStorage.setItem('deniz.fourn.vue', vue); } catch { /* rien */ } }, [vue]);

  const ym = todayISO().slice(0, 7);
  const rows = useMemo(() => supplierRows(data), [data]);
  const resume = useMemo(() => supplierSummary(rows), [rows]);
  const tot = useMemo(() => totaux(rows, ym), [rows, ym]);
  const parFourn = useMemo(() => {
    const m = new Map();
    for (const r of rows) { const k = cleDe(r); if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
    return m;
  }, [rows]);

  const aller = (k, p) => go(`fournisseurs/${encodeURIComponent(k || TOUS)}${p ? `/${p}` : ''}`);
  const fourn = cle !== TOUS && parFourn.has(cle) ? cle : TOUS;
  const siens = fourn === TOUS ? rows : parFourn.get(fourn);
  const t = fourn === TOUS ? tot : totaux(siens, ym);

  const n = normalize(q.trim());
  const liste = siens.filter((r) => {
    if (vue === 'apayer' && !(r.t.reste > 0 || (!r.t.cout && r.proc.statut !== 'Annulé'))) return false;
    if (vue === 'payes' && !r.t.solde) return false;
    if (n && !normalize([r.proc.fournisseur, r.proc.nom, fullName(r.client), r.client?.numero].join(' ')).includes(n)) return false;
    return true;
  }).sort((a, b) => (a.t.reste > 0 ? 0 : 1) - (b.t.reste > 0 ? 0 : 1) || (a.jours ?? 9999) - (b.jours ?? 9999) || String(b.proc.dateAjout || '').localeCompare(String(a.proc.dateAjout || '')));
  const choisi = siens.find((r) => r.proc.id === procId) || liste[0] || null;

  // ---------- Talons ----------
  const talonsFourn = resume.filter((s) => !n || normalize(s.nom).includes(n) || (parFourn.get(s.nom) || []).some((r) => normalize([r.proc.nom, fullName(r.client), r.client?.numero].join(' ')).includes(n)));
  const aPayer = talonsFourn.filter((s) => s.DA.reste > 0 || s['€'].reste > 0);
  const regles = talonsFourn.filter((s) => !(s.DA.reste > 0 || s['€'].reste > 0));
  const talonFourn = (s) => {
    const rs = parFourn.get(s.nom) || [];
    const retard = rs.some((r) => r.t.reste > 0 && r.jours != null && r.jours < 0);
    const bientot = rs.some((r) => r.t.reste > 0 && r.jours != null && r.jours <= 7);
    const reste = ['DA', '€'].filter((d) => s[d].reste > 0).map((d) => money(s[d].reste, d)).join(' et ');
    const sous = reste ? `${reste} à payer${retard ? ', en retard' : ''}` : `${pluriel(s.count, 'dossier')}, tout est payé`;
    return <Talon key={s.nom} dataId={s.nom} sceau={<Rosace cle={`f${s.nom}`} lobes={9} />} titre={s.nom === SANS ? 'Fournisseur non précisé' : s.nom} sous={sous}
      ton={`agent${!reste ? ' fait' : retard ? ' ton-rouge' : bientot ? ' ton-ambre' : ''}`} actif={fourn === s.nom} onClick={() => aller(s.nom)} />;
  };
  const talons = (
    <>
      <TalonsTete titre="Fournisseurs" sous={tot.ouverts ? `${pluriel(tot.ouverts, 'dossier')} à régler${tot.retard ? `, dont ${tot.retard} en retard` : ''}` : 'Aucun fournisseur à payer'}>
        {rows.length > 0 && <label className="recherche"><Search {...ICON} /><input type="search" placeholder="Fournisseur, client, service…" aria-label="Chercher un fournisseur ou un dossier" value={q} onChange={(e) => setQ(e.target.value)} /></label>}
      </TalonsTete>
      <Talons label="Fournisseurs">
        <Talon dataId={TOUS} sceau={<Rosace cle="agence" lobes={8} />} titre="Tous les fournisseurs" ton={`agent${tot.retard ? ' ton-rouge' : ''}`}
          sous={tot.ouverts ? ['DA', '€'].filter((d) => tot.reste[d] > 0).map((d) => money(tot.reste[d], d)).join(' et ') + ' à payer' : rows.length ? 'Tout est payé' : 'Aucun pour l\'instant'} actif={fourn === TOUS} onClick={() => aller(TOUS)} />
        {aPayer.length > 0 && <TalonGroupe>À payer</TalonGroupe>}
        {aPayer.map(talonFourn)}
        {regles.length > 0 && <TalonGroupe>Payés</TalonGroupe>}
        {regles.map(talonFourn)}
        {n && !talonsFourn.length && <li className="second fo-rien">Aucun fournisseur ne correspond.</li>}
      </Talons>
    </>
  );

  if (!rows.length) {
    return (
      <Document ecran="fournisseurs" talons={talons} ligne={['FOURNISSEURS']} large={
        <Empty title="Aucun fournisseur enregistré"
          text="Dans un dossier, ouvrez la page Argent et choisissez « Fournisseur et règlements » sur une procédure (billet, hôtel, assurance…) : indiquez le fournisseur, le coût et la date limite. Les règlements que vous lui faites s'enregistrent au même endroit et tout se retrouve ici."
          action={<button type="button" className="bouton plein grand" onClick={() => go('clients')}>Ouvrir les dossiers</button>} />
      } />
    );
  }

  // ---------- Page gauche ----------
  const nomFourn = fourn === TOUS ? 'Tous les fournisseurs' : fourn === SANS ? 'Fournisseur non précisé' : fourn;
  const dPrincipale = t.cout.DA > 0 || !t.cout['€'] ? 'DA' : '€';
  const autre = dPrincipale === 'DA' && (t.cout['€'] > 0 || t.reste['€'] > 0) ? '€' : null;
  const resteP = t.reste[dPrincipale];
  const gauche = (
    <>
      <TitrePage sous={[pluriel(siens.length, 'dossier'), t.retard && `${t.retard} en retard`, t.bientot && `${t.bientot} à payer dans la semaine`].filter(Boolean).join(', ')}>{nomFourn}</TitrePage>
      <section className="argent fo-argent">
        <div><p>Reste à payer</p><p className={`cle ${resteP > 0 ? 'rouge' : 'vert'}`}>{money(resteP, dPrincipale)}</p></div>
        {resteP <= 0 && !(autre && t.reste[autre] > 0) && <span className="statut plein vert">Tout est payé</span>}
        <Jauge part={t.cout[dPrincipale] ? t.paye[dPrincipale] / t.cout[dPrincipale] : 1} label={`${money(t.paye[dPrincipale], dPrincipale)} payés sur ${money(t.cout[dPrincipale], dPrincipale)}`} />
        <div className="bornes"><span><b>{money(t.paye[dPrincipale], dPrincipale)}</b> payés</span><span>sur <b>{money(t.cout[dPrincipale], dPrincipale)}</b></span></div>
        {autre && <p style={{ gridColumn: '1 / -1' }}>En euros : <b className={t.reste[autre] > 0 ? 'rouge' : ''}>{t.reste[autre] > 0 ? `reste ${money(t.reste[autre], autre)}` : 'tout est payé'}</b>, {money(t.paye[autre], autre)} payés sur {money(t.cout[autre], autre)}</p>}
        <p className="second" style={{ gridColumn: '1 / -1' }}>Payé ce mois-ci : {deuxDevises(t.mois, '', dPrincipale)}</p>
      </section>
      <Section titre="Dossiers" sous={vue === 'apayer' ? 'À payer, le plus urgent en premier' : vue === 'payes' ? 'Fournisseurs payés' : 'Tous les dossiers'}
        action={<div className="fo-vues" role="group" aria-label="Afficher">{VUES.map(([k, l]) => <button key={k} type="button" className="lien" aria-pressed={vue === k} onClick={() => setVue(k)}>{l}</button>)}</div>}>
        {!liste.length ? <p className="second" style={{ marginTop: 10 }}>{n ? 'Aucun dossier ne correspond à la recherche.' : vue === 'apayer' ? 'Rien à régler pour le moment.' : vue === 'payes' ? 'Aucun fournisseur encore payé en entier.' : 'Aucun dossier.'}</p> : (
          <table className="table fo-table">
            <thead><tr><th>Dossier</th><th>Échéance</th><th>Reste</th></tr></thead>
            <tbody>
              {liste.map((r) => {
                const [texte, ton] = echeance(r);
                const d = deviseDe(r.proc);
                return (
                  <tr key={r.proc.id} data-id={r.proc.id} className={`cliquable${r.proc.statut === 'Annulé' ? ' annule' : ''}`} aria-current={r.proc.id === choisi?.proc.id || undefined}
                    tabIndex={0} onClick={() => aller(fourn, r.proc.id)} onKeyDown={(e) => { if (e.key === 'Enter') aller(fourn, r.proc.id); }}>
                    <td><b>{fullName(r.client)}</b><small>{[r.proc.nom, fourn === TOUS && (r.proc.fournisseur || 'fournisseur à préciser'), voirAgent && userName(tout, r.client?.ownerId)].filter(Boolean).join(', ')}</small></td>
                    <td className={ton}>{texte}</td>
                    <td className={r.t.reste > 0 ? 'rouge' : 'second'}><b>{r.t.cout ? money(r.t.reste, d) : '—'}</b></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Section>
      {fourn === TOUS && resume.length > 0 && (
        <Section titre="Par fournisseur">
          <table className="table fo-table fo-resume">
            <thead><tr><th>Fournisseur</th><th>Dossiers</th><th>Payé</th><th>Reste</th></tr></thead>
            <tbody>
              {resume.map((s) => (
                <tr key={s.nom} className="cliquable" tabIndex={0} onClick={() => aller(s.nom)} onKeyDown={(e) => { if (e.key === 'Enter') aller(s.nom); }}>
                  <td><b>{s.nom === SANS ? 'Non précisé' : s.nom}</b></td>
                  <td>{s.count}</td>
                  <td>{deuxDevises({ DA: s.DA.paye, '€': s['€'].paye }, 'vert')}</td>
                  <td><b>{deuxDevises({ DA: s.DA.reste, '€': s['€'].reste }, 'rouge')}</b></td>
                </tr>
              ))}
              {resume.length > 1 && <tr><td>Total</td><td>{rows.length}</td><td>{deuxDevises(tot.paye, 'vert')}</td><td><b>{deuxDevises(tot.reste, 'rouge')}</b></td></tr>}
            </tbody>
          </table>
        </Section>
      )}
    </>
  );

  // ---------- Page droite : le dossier choisi ----------
  let droite;
  if (!choisi) {
    droite = <Empty title="Aucun dossier" text={vue === 'apayer' ? 'Rien à régler chez ce fournisseur.' : 'Changez le filtre pour voir les autres dossiers.'} />;
  } else {
    const { proc: p, client: c, t: tp } = choisi;
    const d = deviseDe(p);
    const vente = Math.max(0, num(p.prix) - num(p.remise));
    const [texte, ton] = echeance(choisi);
    const regs = (p.reglementsFournisseur || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const dernier = regs[0];
    const annule = p.statut === 'Annulé';
    droite = (
      <>
        <p className="second">{p.fournisseur || 'Fournisseur à préciser'}</p>
        <h2 className="titre-page fo-titre">{p.nom}</h2>
        <p className="fo-etat"><Statut ton={ton === 'second' ? '' : ton}>{texte}</Statut>{p.statut && <span className="second">Statut : {p.statut}</span>}</p>
        <Fiche lignes={[
          ['Client', <>{fullName(c)}{c?.numero && <span className="second fo-num"> · {c.numero}</span>}</>],
          ['Suivi par', admin && c ? userName(tout, c.ownerId) : null],
          ['Vendu au client', money(vente, d)],
          ['Coût fournisseur', tp.cout ? money(tp.cout, d) : 'À renseigner'],
          ['Marge', tp.cout ? <span className={vente - tp.cout < 0 ? 'rouge' : ''}>{money(vente - tp.cout, d)}</span> : null],
          ['À payer avant le', p.fournisseurAvant ? fmtDate(p.fournisseurAvant) : 'Pas de date'],
          ['Déjà payé', <span className={tp.paye > 0 ? 'vert' : ''}>{money(tp.paye, d)}</span>],
          ['Reste', <b className={tp.reste > 0 ? 'rouge' : ''}>{money(tp.reste, d)}</b>],
        ]} />
        <div className="actions" style={{ marginTop: 14 }}>
          {c && <button type="button" className="bouton" onClick={() => go(`clients/${c.id}/argent`)}>Ouvrir le dossier</button>}
          <button type="button" className="bouton" onClick={() => setFenetre(choisi)}>Modifier le fournisseur</button>
        </div>
        <Section titre="Règlements au fournisseur">
          {!regs.length ? <p className="second">Aucun règlement pour l'instant.</p> : (
            <ul className="mvt">{regs.map((x, k) => (
              <li key={x.id || k}><div><b>{fmtDate(x.date)}</b><small>{[x.mode, x.note, x.par && `par ${x.par}`].filter(Boolean).join(', ')}</small></div><span className="m">{money(x.montant, d)}</span></li>
            ))}</ul>
          )}
        </Section>
        <CaseTampon fait={tp.solde} alerte={!tp.solde && ton === 'rouge'}
          tampon={{ forme: 'rect', haut: (p.fournisseur || 'Fournisseur').toLocaleUpperCase('fr-FR').slice(0, 18), mil: 'PAYÉ', bas: dateTampon(dernier?.date) }}
          aide={annule ? 'Procédure annulée : plus rien à payer au fournisseur. Les règlements déjà faits restent affichés.'
            : tp.solde ? `Fournisseur payé en entier${dernier ? ` le ${fmtDate(dernier.date)}` : ''}.`
              : !tp.cout ? 'Indiquez ce que l\'agence paie à ce fournisseur pour suivre le reste.'
                : `Il reste ${money(tp.reste, d)} à payer${p.fournisseurAvant ? ` avant le ${fmtDate(p.fournisseurAvant)}` : ''}. Le règlement sort de votre caisse du jour.`}>
          {!annule && !tp.solde && <button type="button" className="bouton plein grand" onClick={() => setFenetre(choisi)}>{tp.cout ? 'Payer le fournisseur' : 'Renseigner le coût'}</button>}
        </CaseTampon>
      </>
    );
  }

  const ligne = ['FOURNISSEURS', plat(nomFourn), ...['DA', '€'].filter((x) => t.reste[x] > 0).map((x) => `RESTE<${amount(t.reste[x]).replace(/\D/g, '')}<${x === '€' ? 'EUR' : 'DA'}`)];
  return (
    <>
      <Document ecran="fournisseurs" talons={talons} cle={`${fourn}${choisi?.proc.id || ''}`} gauche={gauche} droite={droite} ligne={ligne} />
      {fenetre && <SupplierForm proc={fenetre.proc} client={fenetre.client} onClose={() => setFenetre(null)} />}
    </>
  );
}
