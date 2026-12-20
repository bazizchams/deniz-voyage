// Clôture du jour : ce qui est attendu par mode de paiement, ce qu'on a compté, l'écart, puis le tampon.
// La journée n'est jamais verrouillée : on peut refaire la clôture si un chiffre change ensuite.
import { useState } from 'react';
import { useData, useAction, useToast } from '../../lib/store.jsx';
import { post } from '../../lib/api.js';
import { valeurPaiement, deviseDe, isAdmin, userName } from '../../lib/calc.js';
import { money, num, todayISO, fmtDateTime, fullName, pluriel } from '../../lib/format.js';
import { clotureHtml, rangerPdf } from '../../lib/pdf.js';
import { Section, Raccord, CaseTampon, dateTampon, TitrePage } from '../../components/visa.jsx';
import { modifiable } from '../../components/CaisseForms.jsx';
import { Menu } from '../../components/ui.jsx';
import { attenduAvecFond, cleLigne } from './commun.js';

const signe = (v, d) => `${v > 0 ? '+' : ''}${money(v, d)}`;
const nomMode = (l) => (l.mode === 'Virement bancaire' ? 'Virement' : l.mode) + (l.mode === 'Espèces' ? ` ${l.devise}` : l.devise === '€' ? ' (€)' : '');

function Verdict({ manquants, ecarts }) {
  if (manquants) return <><p className="verdict second">À compter</p><p className="second">{pluriel(manquants, 'ligne')} à compter avant de fermer la caisse.</p></>;
  const faux = Object.entries(ecarts).filter(([, v]) => v);
  if (!faux.length) return <p className="verdict vert">La caisse tombe juste</p>;
  return (
    <p className={`verdict ${faux.some(([, v]) => v < 0) ? 'rouge' : 'ambre'}`}>
      {faux.map(([d, v], i) => <span key={d}>{i > 0 ? ' et ' : ''}{v < 0 ? (i ? `${money(-v, d)} manquent` : `Il manque ${money(-v, d)}`) : `${money(v, d)} en trop`}</span>)}
    </p>
  );
}

export function Gauche({ compte, nom, etat, saisie, setSaisie }) {
  const { lignes } = etat;
  const { fond, comptes } = saisie;
  const setFond = (d) => (e) => setSaisie((s) => ({ ...s, fond: { ...s.fond, [d]: e.target.value } }));
  const setCompte = (k) => (e) => setSaisie((s) => ({ ...s, comptes: { ...s.comptes, [k]: e.target.value } }));
  const calc = lignes.map((l) => {
    const attendu = attenduAvecFond(l, fond);
    const v = comptes[cleLigne(l)];
    return { l, attendu, compte: v, ecart: v === '' || v == null ? null : num(v) - attendu };
  });
  const manquants = calc.filter((x) => x.ecart == null && x.attendu !== 0).length;
  const ecarts = { DA: 0, '€': 0 };
  for (const x of calc) if (x.ecart) ecarts[x.l.devise] += x.ecart;
  const euros = num(fond['€']) || lignes.some((l) => l.devise === '€' && l.mode !== 'Espèces') || calc.some((x) => x.l.devise === '€' && (x.attendu || x.compte));
  return (
    <>
      <TitrePage sous={etat.cloture ? `Fermée ${fmtDateTime(etat.cloture.updatedAt || etat.cloture.createdAt)} par ${etat.cloture.updatedBy || etat.cloture.createdBy}` : 'Comptez ce qu\'il y a dans la caisse et sur chaque compte.'}>Caisse de {nom}</TitrePage>
      <div className="ca-fond">
        <label className="champ"><span>Fond de caisse (DA)</span><input className="compte" inputMode="decimal" value={fond.DA} onChange={setFond('DA')} /></label>
        {euros ? <label className="champ"><span>Fond de caisse (€)</span><input className="compte" inputMode="decimal" value={fond['€']} onChange={setFond('€')} /></label> : null}
        <p className="second">Les espèces laissées dans la caisse pour rendre la monnaie. Proposé : ce qui a été compté à la dernière clôture.</p>
      </div>
      <table className="table ca-table">
        <thead><tr><th>Mode</th><th>Attendu</th><th>Compté</th><th>Écart</th></tr></thead>
        <tbody>
          {calc.map(({ l, attendu, compte: v, ecart }) => (
            <tr key={cleLigne(l)}>
              <td><b>{nomMode(l)}</b>{l.mode === 'Espèces' && num(fond[l.devise]) ? <small>fond compris</small> : null}</td>
              <td>{money(attendu, l.devise)}</td>
              <td><input className={`compte${ecart ? ' faux' : ''}`} inputMode="decimal" aria-label={`Compté en ${nomMode(l)}`} value={v ?? ''} placeholder={attendu ? '' : '0'} onChange={setCompte(cleLigne(l))} /></td>
              <td className={ecart < 0 ? 'rouge' : ecart > 0 ? 'ambre' : 'second'}><b>{ecart == null ? '' : ecart ? signe(ecart, l.devise) : '0'}</b></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="ca-verdict" data-compte={compte}>
        <Verdict manquants={manquants} ecarts={ecarts} />
        {!manquants && <><Raccord ecart={ecarts.DA || ecarts['€']} /><div className="bornes"><span>Attendu</span><span>Compté</span></div></>}
      </div>
    </>
  );
}

// Les mouvements du jour pour ce compte : versements, remboursements, fournisseurs, retraits, dépenses.
function mouvements(data, compte, date) {
  const siens = new Set(data.clients.filter((c) => c.ownerId === compte).map((c) => c.id));
  const client = (id) => data.clients.find((c) => c.id === id);
  const versements = data.paiements.filter((v) => siens.has(v.clientId) && v.date === date && valeurPaiement(v) > 0);
  const rendus = data.paiements.filter((v) => siens.has(v.clientId) && v.date === date && valeurPaiement(v) < 0);
  const fournisseurs = [];
  for (const p of data.procedures) if (siens.has(p.clientId)) for (const x of p.reglementsFournisseur || []) if (x.date === date) fournisseurs.push({ ...x, devise: deviseDe(p), proc: p });
  return {
    versements, rendus, fournisseurs, client,
    retraits: (data.retraits || []).filter((x) => x.userId === compte && x.date === date),
    depenses: (data.depenses || []).filter((x) => x.userId === compte && x.date === date),
  };
}
const totaux = (liste, f = (x) => num(x.montant)) => {
  const t = {};
  for (const x of liste) t[deviseDe(x)] = (t[deviseDe(x)] || 0) + f(x);
  return Object.entries(t).map(([d, v]) => money(v, d)).join(' et ');
};

export function Droite({ compte, nom, date, etat, saisie, setSaisie, ouvrir, recharger }) {
  const { data, user, envoyer } = useData();
  const run = useAction();
  const toast = useToast();
  const [occupe, setOccupe] = useState(false);
  const m = mouvements(data, compte, date);
  const peutNoter = compte === user.id || isAdmin(user);
  const futur = date > todayISO();
  const cloture = etat.cloture;
  const fait = !!cloture && !etat.modifieDepuis;

  const fermer = async () => {
    setOccupe(true);
    const corps = {
      date, userId: compte, note: saisie.note,
      fond: { DA: num(saisie.fond.DA), '€': num(saisie.fond['€']) },
      lignes: etat.lignes.filter((l) => saisie.comptes[cleLigne(l)] !== '' && saisie.comptes[cleLigne(l)] != null).map((l) => ({ mode: l.mode, devise: l.devise, compte: num(saisie.comptes[cleLigne(l)]) })),
    };
    const r = await run(() => envoyer(() => post('clotures', corps)), cloture ? 'Clôture refaite' : `Caisse de ${nom} fermée`);
    setOccupe(false);
    if (r) recharger();
  };
  const pdf = async () => {
    const r = await run(async () => rangerPdf({ html: await clotureHtml({ cloture, nom, data }), nom: `Cloture-${date}-${nom}.pdf`, dossier: 'Clôtures' }));
    if (r?.chemin || typeof r === 'string') toast(`Feuille rangée : ${r.chemin || r}`);
  };

  const ligne = (titre, detail, montant, onClick, cle) => (
    <li className="ca-mvt" key={cle || titre} data-id={cle}>
      {onClick ? <button type="button" className="ca-mvt-bouton" onClick={onClick}><b>{titre}</b><span>{detail}</span></button> : <div><b>{titre}</b><span>{detail}</span></div>}
      <b className="ca-montant">{montant}</b>
    </li>
  );
  const vide = !m.versements.length && !m.rendus.length && !m.fournisseurs.length && !m.retraits.length && !m.depenses.length;
  const noms = (l) => [...new Set(l.map((v) => fullName(m.client(v.clientId))))].slice(0, 3).join(', ') + (l.length > 3 ? '…' : '');

  return (
    <>
      <Section titre="Mouvements du jour" action={peutNoter && !futur && <Menu className="lien" cote="droite" label="Noter un mouvement" bouton="Noter" items={[{ nom: 'Argent pris dans la caisse', onClick: () => ouvrir('retrait') }, { nom: 'Dépense de l\'agence', onClick: () => ouvrir('depense') }]} />}>
        {vide ? <p className="second">Aucun mouvement noté ce jour-là pour {compte === user.id ? 'vous' : nom}. Les versements, retraits et dépenses apparaîtront ici.</p> : (
          <ul className="ca-mvts">
            {m.versements.length > 0 && ligne(pluriel(m.versements.length, 'versement'), noms(m.versements), `+${totaux(m.versements)}`)}
            {m.rendus.length > 0 && ligne(pluriel(m.rendus.length, 'remboursement'), noms(m.rendus), `−${totaux(m.rendus)}`)}
            {m.fournisseurs.length > 0 && ligne(`${pluriel(m.fournisseurs.length, 'règlement')} fournisseur`, [...new Set(m.fournisseurs.map((x) => x.proc.fournisseur || x.proc.nom))].join(', '), `−${totaux(m.fournisseurs)}`)}
            {m.retraits.map((x) => ligne('Retrait', [userName(data, x.userId), x.note].filter(Boolean).join(', '), `−${money(x.montant, deviseDe(x))}`, modifiable(x, user) ? () => ouvrir('retrait', { retrait: x }) : null, x.id))}
            {m.depenses.map((x) => ligne('Dépense', x.libelle, `−${money(x.montant, deviseDe(x))}`, modifiable(x, user) ? () => ouvrir('depense', { depense: x }) : null, x.id))}
          </ul>
        )}
      </Section>
      <label className="champ ca-note"><span>Raison de l'écart</span><textarea value={saisie.note} onChange={(e) => setSaisie((s) => ({ ...s, note: e.target.value }))} placeholder="Par exemple : monnaie rendue en trop" maxLength={1000} /></label>
      <CaseTampon fait={fait} alerte={etat.modifieDepuis || futur}
        tampon={{ forme: 'rect', haut: 'CAISSE FERMÉE', mil: dateTampon(date, false), bas: nom.toUpperCase() }}
        aide={futur ? 'Ce jour n\'est pas encore arrivé : la caisse se ferme le soir même.'
          : etat.modifieDepuis ? 'Des chiffres ont changé depuis la clôture. Recomptez, puis refaites-la.'
            : cloture ? 'Caisse fermée. Si un chiffre change, vous pourrez refaire la clôture.'
              : 'Comptez chaque ligne, puis fermez la caisse. Le tampon garde la trace des écarts.'}>
        {cloture && !etat.modifieDepuis
          ? <><button type="button" className="bouton" disabled={occupe} onClick={fermer}>Refaire la clôture</button><button type="button" className="lien" onClick={pdf}>Ranger en PDF</button></>
          : <button type="button" className="bouton plein grand" disabled={occupe || futur} onClick={fermer}>{cloture ? 'Refaire la clôture' : 'Fermer la caisse'}</button>}
      </CaseTampon>
    </>
  );
}
