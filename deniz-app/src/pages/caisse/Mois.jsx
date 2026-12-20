// Le mois : ce qui est entré, ce qui est sorti, ce qui devrait rester. Puis l'argent pris pour soi et les clôtures.
import { useData } from '../../lib/store.jsx';
import { caisse, deviseDe, userName, CURRENCIES } from '../../lib/calc.js';
import { money, fmtDate, num, majuscule } from '../../lib/format.js';
import { Section, TitrePage } from '../../components/visa.jsx';
import { modifiable } from '../../components/CaisseForms.jsx';
import { moisLong, texteEcart } from './commun.js';

export function NavMois({ ym, setYm, max }) {
  return (
    <span className="ca-jours">
      <button type="button" className="bouton petit" onClick={() => setYm(-1)} aria-label="Mois précédent">Mois précédent</button>
      <button type="button" className="bouton petit" onClick={() => setYm(1)} disabled={ym >= max} aria-label="Mois suivant">Mois suivant</button>
    </span>
  );
}

export function Gauche({ vue, ym, qui }) {
  const c = caisse(vue, ym);
  const devises = CURRENCIES.filter((d) => d === 'DA' || ['encaisse', 'rembourse', 'fournisseurs', 'depenses', 'retraits'].some((k) => c[k][d]));
  const ligne = (titre, k, moins) => (
    <tr key={k}><th>{titre}</th>{devises.map((d) => <td key={d} className={c[k][d] ? '' : 'second'}>{c[k][d] ? `${moins ? '−' : ''}${money(c[k][d], d)}` : '0'}</td>)}</tr>
  );
  const modes = Object.entries(c.parMode).sort((a, b) => b[1].DA - a[1].DA);
  return (
    <>
      <TitrePage sous={qui}>{majuscule(moisLong(ym))}</TitrePage>
      <table className="releve ca-releve">
        {devises.length > 1 && <thead><tr><th /><th>Dinars</th><th>Euros</th></tr></thead>}
        <tbody>
          {ligne('Encaissé', 'encaisse')}
          {ligne('Remboursé aux clients', 'rembourse', true)}
          {ligne('Payé aux fournisseurs', 'fournisseurs', true)}
          {ligne('Dépenses de l\'agence', 'depenses', true)}
          {ligne('Pris dans la caisse', 'retraits', true)}
          <tr className="fort"><th>Reste théorique</th>{devises.map((d) => <td key={d} className={c.solde[d] < 0 ? 'rouge' : ''}>{money(c.solde[d], d)}</td>)}</tr>
        </tbody>
      </table>
      <Section titre="Encaissé par mode">
        {!modes.length ? <p className="second">Aucun versement ce mois-ci.</p> : (
          <table className="table" style={{ marginTop: 6 }}>
            <tbody>{modes.map(([m, v]) => <tr key={m}><td><b>{m}</b></td><td style={{ textAlign: 'right' }}>{CURRENCIES.filter((d) => v[d]).map((d) => money(v[d], d)).join(' et ')}</td></tr>)}</tbody>
          </table>
        )}
      </Section>
      <p className="second ca-aide">Le reste théorique ne compte que ce qui est noté dans l'application : versements, remboursements, fournisseurs, dépenses et retraits. Un agent peut corriger un retrait ou une dépense pendant 24 h, ensuite seul l'administrateur le peut.</p>
    </>
  );
}

export function Droite({ vue, ym, tous, ouvrir }) {
  const { data, user } = useData();
  const retraits = (vue.retraits || []).filter((x) => String(x.date).startsWith(ym)).sort((a, b) => `${b.date}${b.createdAt}`.localeCompare(`${a.date}${a.createdAt}`));
  const clotures = (vue.clotures || []).filter((x) => String(x.date).startsWith(ym)).sort((a, b) => b.date.localeCompare(a.date));
  const parPersonne = {};
  for (const x of retraits) { const p = (parPersonne[x.userId] ||= { DA: 0, '€': 0 }); p[deviseDe(x)] += num(x.montant); }
  const total = (v) => CURRENCIES.filter((d) => v[d]).map((d) => money(v[d], d)).join(' et ');
  return (
    <>
      <Section titre="Argent pris dans la caisse" action={<button type="button" className="lien" onClick={() => ouvrir('retrait')}>Noter un retrait</button>}>
        {!retraits.length ? <p className="second">Aucun retrait ce mois-ci. Quand quelqu'un prend de l'argent pour lui (avance, salaire), il le note ici : les comptes du soir tombent juste.</p> : (
          <table className="table ca-liste" style={{ marginTop: 6 }}>
            <thead><tr><th>Date</th><th>Pour quoi</th><th>Montant</th></tr></thead>
            <tbody>
              {retraits.map((x) => {
                const ok = modifiable(x, user);
                return (
                  <tr key={x.id} data-id={x.id} className={ok ? 'cliquable' : ''} onClick={ok ? () => ouvrir('retrait', { retrait: x }) : undefined}>
                    <td>{fmtDate(x.date)}</td>
                    <td>{x.note || <span className="second">Sans motif</span>}<small>{[tous && userName(data, x.userId), x.mode].filter(Boolean).join(', ')}</small></td>
                    <td><b>{money(x.montant, deviseDe(x))}</b>{ok && <small><button type="button" className="lien" onClick={(e) => { e.stopPropagation(); ouvrir('retrait', { retrait: x }); }}>Modifier</button></small>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Section>
      {tous && Object.keys(parPersonne).length > 1 && (
        <Section titre="Par personne">
          <table className="table" style={{ marginTop: 6 }}><tbody>{Object.entries(parPersonne).map(([id, v]) => <tr key={id}><td><b>{userName(data, id) || 'Compte supprimé'}</b></td><td style={{ textAlign: 'right' }}>{total(v)}</td></tr>)}</tbody></table>
        </Section>
      )}
      <Section titre="Clôtures du mois">
        {!clotures.length ? <p className="second">Aucune caisse fermée ce mois-ci.</p> : (
          <ul className="ca-mvts">
            {clotures.map((c) => (
              <li key={c.id} className="ca-mvt">
                <button type="button" className="ca-mvt-bouton" onClick={() => ouvrir('jour', { date: c.date, compte: c.userId })}>
                  <b>{fmtDate(c.date)}{tous ? `, ${userName(data, c.userId)}` : ''}</b><span>{c.note || (c.updatedBy ? `refaite par ${c.updatedBy}` : `par ${c.createdBy}`)}</span>
                </button>
                <b className={`ca-montant ${c.lignes.some((l) => num(l.ecart) < 0) ? 'rouge' : c.lignes.some((l) => num(l.ecart)) ? 'ambre' : 'vert'}`}>{texteEcart(c, money).replace('écart ', '')}</b>
              </li>
            ))}
          </ul>
        )}
      </Section>
    </>
  );
}
