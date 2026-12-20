// Dépenses de l'agence pour un mois, par catégorie, et les dépenses qui reviennent chaque mois (administrateur).
import { useData } from '../../lib/store.jsx';
import { deviseDe, userName, isAdmin, CURRENCIES } from '../../lib/calc.js';
import { money, fmtDate, num, majuscule } from '../../lib/format.js';
import { Section, TitrePage } from '../../components/visa.jsx';
import { modifiable } from '../../components/CaisseForms.jsx';
import { moisLong, jourDuMois } from './commun.js';

const somme = (liste) => {
  const t = { DA: 0, '€': 0 };
  for (const x of liste) t[deviseDe(x)] += num(x.montant);
  return CURRENCIES.filter((d) => t[d]).map((d) => money(t[d], d)).join(' et ') || money(0, 'DA');
};

export function Gauche({ vue, ym, qui, tous, ouvrir }) {
  const { data, user } = useData();
  const liste = (vue.depenses || []).filter((x) => String(x.date).startsWith(ym)).sort((a, b) => `${b.date}${b.createdAt}`.localeCompare(`${a.date}${a.createdAt}`));
  return (
    <>
      <TitrePage sous={qui}>{majuscule(moisLong(ym))}</TitrePage>
      <div className="ca-total">
        <div><p>Total du mois</p><p className="cle">{somme(liste)}</p></div>
        <button type="button" className="bouton plein grand" onClick={() => ouvrir('depense')}>Noter une dépense</button>
      </div>
      {!liste.length ? <p className="second" style={{ marginTop: 18 }}>Aucune dépense ce mois-ci. Loyer, fournitures, publicité : notez ce qui sort pour l'agence, le bénéfice réel en tiendra compte.</p> : (
        <table className="table ca-liste" style={{ marginTop: 14 }}>
          <thead><tr><th>Date</th><th>Dépense</th><th>Montant</th></tr></thead>
          <tbody>
            {liste.map((x) => {
              const ok = modifiable(x, user);
              return (
                <tr key={x.id} data-id={x.id} className={ok ? 'cliquable' : ''} onClick={ok ? () => ouvrir('depense', { depense: x }) : undefined}>
                  <td>{fmtDate(x.date)}</td>
                  <td><b>{x.libelle}</b><small>{[x.categorie, x.mode, tous && userName(data, x.userId)].filter(Boolean).join(', ')}</small></td>
                  <td><b>{money(x.montant, deviseDe(x))}</b>{ok && <small><button type="button" className="lien" onClick={(e) => { e.stopPropagation(); ouvrir('depense', { depense: x }); }}>Modifier</button></small>}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </>
  );
}

export function Droite({ vue, ym, ouvrir }) {
  const { data, user } = useData();
  const admin = isAdmin(user);
  const liste = (vue.depenses || []).filter((x) => String(x.date).startsWith(ym));
  const parCat = {};
  for (const x of liste) (parCat[x.categorie || 'Autre'] ||= []).push(x);
  const cats = Object.entries(parCat).sort((a, b) => b[1].reduce((s, x) => s + num(x.montant), 0) - a[1].reduce((s, x) => s + num(x.montant), 0));
  const recurrentes = (data.recurrentes || []).slice().sort((a, b) => (b.actif !== false) - (a.actif !== false) || a.jour - b.jour);
  // Une dépense récurrente est « saisie » ce mois-ci si une dépense la cite, quel que soit le compte.
  const saisie = (r) => (data.depenses || []).find((x) => x.recurrenteId === r.id && String(x.date).startsWith(ym));
  return (
    <>
      <Section titre="Par catégorie">
        {!cats.length ? <p className="second">Rien à classer ce mois-ci.</p> : (
          <table className="table" style={{ marginTop: 6 }}><tbody>{cats.map(([c, l]) => <tr key={c}><td><b>{c}</b><small>{l.length > 1 ? `${l.length} dépenses` : l[0].libelle}</small></td><td style={{ textAlign: 'right' }}><b>{somme(l)}</b></td></tr>)}</tbody></table>
        )}
      </Section>
      {admin && (
        <Section titre="Chaque mois" action={<button type="button" className="lien" onClick={() => ouvrir('recurrente')}>Ajouter</button>}>
          {!recurrentes.length ? <p className="second">Loyer, internet, électricité : ajoutez les dépenses qui reviennent. Chaque mois, il suffira d'un clic pour les saisir.</p> : (
            <ul className="ca-mvts">
              {recurrentes.map((r) => {
                const fait = saisie(r);
                const arret = r.actif === false;
                return (
                  <li key={r.id} className={`ca-mvt${arret ? ' ca-arret' : ''}`} data-id={r.id}>
                    <button type="button" className="ca-mvt-bouton" onClick={() => ouvrir('recurrente', { recurrente: r })}>
                      <b>{r.libelle}</b><span>{arret ? 'Arrêtée' : `Le ${r.jour} du mois, ${money(r.montant, deviseDe(r))}`}</span>
                    </button>
                    {arret ? null : fait ? <span className="vert ca-montant">Saisie le {fmtDate(fait.date)}</span>
                      : <button type="button" className="bouton petit" onClick={() => ouvrir('depense', { initial: { libelle: r.libelle, categorie: r.categorie, montant: r.montant, devise: r.devise, mode: r.mode, recurrenteId: r.id, date: jourDuMois(ym, r.jour) } })}>Saisir</button>}
                  </li>
                );
              })}
            </ul>
          )}
        </Section>
      )}
    </>
  );
}
