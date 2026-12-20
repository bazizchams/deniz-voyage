// Page « Argent » : ce que le client doit, procédure par procédure, puis ses reçus (annulés barrés, remboursements à part).
import { MoreHorizontal } from 'lucide-react';
import { useData, useToast } from '../../lib/store.jsx';
import { procTotals, isAdmin, resteRemboursable, totalRembourse, deviseDe, valeurPaiement } from '../../lib/calc.js';
import { money, fmtDate, dateLongue } from '../../lib/format.js';
import { Section } from '../../components/visa.jsx';
import { ICON, Menu } from '../../components/ui.jsx';
import { rangerRecu } from '../../components/PaymentForm.jsx';
import { resumeFournisseur } from '../../components/SupplierForm.jsx';
import { BlocArgent } from './commun.jsx';

const jourMois = (iso) => dateLongue(iso).replace(/^\S+ /, '');

export function Gauche({ procs, totals, ouvrir }) {
  const { data } = useData();
  const lignes = procs.map((p) => ({ p, t: procTotals(p, data.paiements), four: resumeFournisseur(p, data.services.find((s) => s.id === p.serviceId)) }));
  const devises = ['DA', '€'].filter((d) => lignes.some((x) => deviseDe(x.p) === d));
  return (
    <>
      <BlocArgent totals={totals} action={<button type="button" className="bouton plein grand" onClick={() => ouvrir('paiement')}>Encaisser</button>} />
      <hr className="filet" />
      <Section titre="Procédures" action={<button type="button" className="lien" onClick={() => ouvrir('procedure')}>Ajouter</button>}>
        {!procs.length ? <p className="second">Aucune procédure. Ajoutez-en une pour fixer le prix.</p> : (
          <table className="table" style={{ marginTop: 10 }}>
            <thead><tr><th>Procédure</th><th>Prix client</th><th>Reste</th><th><span className="sr">Actions</span></th></tr></thead>
            <tbody>
              {lignes.map(({ p, t, four }) => (
                <tr key={p.id} data-id={p.id} className={p.statut === 'Annulé' ? 'annule' : ''}>
                  <td>
                    <b>{p.nom}</b>
                    <small>{[p.statut, t.remise > 0 && `remise ${money(t.remise, deviseDe(p))}`, t.marge != null && `${p.fournisseur || 'fournisseur'} ${money(t.cout, deviseDe(p))}, marge ${money(t.marge, deviseDe(p))}`].filter(Boolean).join(', ')}</small>
                    {four && four.ton && <small className={four.ton}>{four.texte}</small>}
                  </td>
                  <td><b>{money(t.du, deviseDe(p))}</b></td>
                  <td className={t.reste > 0 ? 'rouge' : t.reste < 0 ? 'ambre' : 'second'}><b>{money(t.reste, deviseDe(p))}</b></td>
                  <td style={{ width: 1 }}>
                    <Menu cote="droite" className="bouton-icone" label={`Actions sur ${p.nom}`} bouton={<MoreHorizontal {...ICON} />} items={[
                      t.reste > 0 && { nom: 'Encaisser pour cette procédure', onClick: () => ouvrir('paiement', { procedureId: p.id }) },
                      { nom: 'Modifier le prix ou la remise', onClick: () => ouvrir('procedure', { proc: p }) },
                      { nom: 'Fournisseur et règlements', onClick: () => ouvrir('fournisseur', { proc: p }) },
                      null,
                      { nom: 'Supprimer la procédure', danger: true, onClick: () => ouvrir('supprimerProc', { proc: p }) },
                    ]} />
                  </td>
                </tr>
              ))}
              {devises.map((d) => {
                const t = totals[d];
                return <tr key={d}><td>Total{devises.length > 1 ? ` en ${d === '€' ? 'euros' : 'dinars'}` : ''}</td><td><b>{money(t.du, d)}</b></td><td className={t.reste > 0 ? 'rouge' : ''}><b>{money(t.reste, d)}</b></td><td /></tr>;
              })}
            </tbody>
          </table>
        )}
      </Section>
    </>
  );
}

export function Droite({ client, ouvrir }) {
  const { data, user } = useData();
  const toast = useToast();
  const admin = isAdmin(user);
  const recus = data.paiements.filter((v) => v.clientId === client.id).sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')));
  const nomProc = (id) => data.procedures.find((p) => p.id === id)?.nom || '';
  // Un agent ne touche à un reçu que pendant 24 h ; le serveur a le dernier mot.
  const recent = (v) => admin || (v.createdById === user.id && Date.now() - new Date(v.createdAt).getTime() < 86400000);
  const pdf = async (v) => { const r = await rangerRecu(v, client, user, toast); if (typeof r === 'string') toast(`Reçu ${v.recu} rangé dans Documents, Deniz Voyages, Reçus`); };
  return (
    <Section titre="Reçus" sous={recus.length ? `${recus.filter((v) => !v.annule && v.type !== 'remboursement').length} versement${recus.length > 1 ? 's' : ''}` : ''}>
      {!recus.length ? <p className="second" style={{ marginTop: 8 }}>Aucun versement pour l'instant. Chaque encaissement crée un reçu numéroté, rangé en PDF.</p> : (
        <table className="table" style={{ marginTop: 10 }}>
          <thead><tr><th>Reçu</th><th>Mode</th><th>Montant</th><th><span className="sr">Actions</span></th></tr></thead>
          <tbody>
            {recus.map((v) => {
              const rb = v.type === 'remboursement';
              const d = deviseDe(v);
              const rendu = !rb ? totalRembourse(v.id, data.paiements) : 0;
              const origine = rb && data.paiements.find((x) => x.id === v.remboursementDe);
              const detail = v.annule ? `Annulé${v.annule.motif ? `, ${v.annule.motif}` : ''}`
                : [jourMois(v.date), rb && origine ? `remboursement du ${origine.recu}` : nomProc(v.procedureId), rendu > 0 && `${money(rendu, d)} rendus`, v.createdBy && `par ${v.createdBy}`].filter(Boolean).join(', ');
              return (
                <tr key={v.id} data-id={v.id} className={v.annule ? 'annule' : ''}>
                  <td>{v.annule ? <s>{v.recu}</s> : <b>{v.recu}</b>}<small>{detail}</small>{v.note && !v.annule && <small>{v.note}</small>}</td>
                  <td>{v.annule ? '' : v.mode}</td>
                  <td>{v.annule ? <s>{money(v.montant, d)}</s> : <b className={rb ? 'rouge' : ''}>{money(valeurPaiement(v), d)}</b>}</td>
                  <td style={{ width: 1 }}>
                    <Menu cote="droite" className="bouton-icone" label={`Actions sur le reçu ${v.recu}`} bouton={<MoreHorizontal {...ICON} />} items={[
                      { nom: 'Ranger le reçu en PDF', onClick: () => pdf(v) },
                      !v.annule && !rb && recent(v) && { nom: 'Modifier', onClick: () => ouvrir('paiement', { paiement: v }) },
                      !v.annule && !rb && resteRemboursable(v, data.paiements) > 0 && { nom: 'Rembourser', onClick: () => ouvrir('rembourser', { paiement: v }) },
                      !v.annule && !rendu && recent(v) && { nom: rb ? 'Annuler ce remboursement' : 'Annuler le reçu', danger: true, onClick: () => ouvrir('annuler', { paiement: v }) },
                      v.annule && { texte: `Annulé le ${fmtDate(v.annule.le?.slice(0, 10))}${v.annule.par ? ` par ${v.annule.par}` : ''}` },
                    ]} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </Section>
  );
}
