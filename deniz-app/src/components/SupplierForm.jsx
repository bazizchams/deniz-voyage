// Fournisseur d'une procédure : qui, combien, avant quand, et les règlements déjà faits.
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Modal, Field, Choix, ICON } from './ui.jsx';
import { useData, useAction } from '../lib/store.jsx';
import { supplierTotals, supplierNames, supplierDue, hasSupplier, serviceHasSupplier, MODES_PAIEMENT } from '../lib/calc.js';
import { money, num, fullName, fmtDate, todayISO } from '../lib/format.js';

// Texte court du fournisseur d'une procédure (dossier, page Fournisseurs). ton : '', 'rouge', 'vert', 'ambre'.
export function resumeFournisseur(p, service) {
  if (!hasSupplier(p)) return serviceHasSupplier(service) ? { ton: 'ambre', texte: 'Fournisseur à renseigner' } : null;
  const t = supplierTotals(p);
  const qui = p.fournisseur ? ` ${p.fournisseur}` : '';
  if (!t.cout) return { ton: 'ambre', texte: `Fournisseur${qui} : coût à renseigner` };
  if (t.reste <= 0) return { ton: 'vert', texte: `Fournisseur${qui} payé (${money(t.paye, p.devise)})` };
  const j = supplierDue(p);
  const quand = j == null ? '' : j < 0 ? `, en retard de ${-j} jour${-j > 1 ? 's' : ''}` : j === 0 ? ', à payer aujourd\'hui' : `, avant le ${fmtDate(p.fournisseurAvant)}`;
  return { ton: j != null && j <= 2 ? 'rouge' : '', texte: `Fournisseur${qui} : ${money(t.reste, p.devise)} à payer${quand}` };
}

export function SupplierForm({ proc, client, onClose }) {
  const { data, update } = useData();
  const run = useAction();
  const [avant] = useState(proc);
  const [f, setF] = useState(() => ({
    fournisseur: proc.fournisseur || data.services.find((s) => s.id === proc.serviceId)?.fournisseurDefaut || '',
    coutFournisseur: proc.coutFournisseur ?? '',
    fournisseurAvant: proc.fournisseurAvant || '',
  }));
  const [liste, setListe] = useState(() => (proc.reglementsFournisseur || []).map((x) => ({ ...x })));
  const [r, setR] = useState({ montant: '', date: todayISO(), mode: 'Espèces', note: '' });
  const [occupe, setOccupe] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const setRg = (k) => (e) => setR((x) => ({ ...x, [k]: e.target.value }));
  const t = supplierTotals({ ...proc, ...f, reglementsFournisseur: liste });
  const enAttente = num(r.montant) > 0;
  const resteApres = Math.max(0, t.reste - (enAttente ? num(r.montant) : 0));
  const devise = proc.devise;
  const vente = Math.max(0, num(proc.prix) - num(proc.remise));

  const enregistrer = async () => {
    const reglements = enAttente ? [...liste, { ...r, montant: num(r.montant) }] : liste;
    setOccupe(true);
    const res = await run(() => update('procedures', proc.id, { ...f, reglementsFournisseur: reglements }, avant),
      enAttente ? `Règlement de ${money(num(r.montant), devise)} enregistré. Reste au fournisseur : ${money(resteApres, devise)}.` : 'Fournisseur enregistré');
    setOccupe(false);
    if (res) onClose(res);
  };

  return (
    <Modal wide title={`Fournisseur : ${proc.nom}`} subtitle={`${fullName(client)}, vendu ${money(vente, devise)}`} onClose={() => onClose()}
      footer={<>
        <span className="a-gauche">{t.cout > 0 ? <>Il restera à payer au fournisseur : <b className={resteApres > 0 ? 'rouge' : 'vert'}>{money(resteApres, devise)}</b></> : <span className="second">Indiquez le coût pour suivre ce qu'il reste à payer.</span>}</span>
        <button type="button" className="bouton" onClick={() => onClose()}>Annuler</button>
        <button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer}>{enAttente ? 'Enregistrer le règlement' : 'Enregistrer'}</button>
      </>}>
      <div className="grille-3">
        <Field label="Fournisseur">
          <input list="fournisseurs-liste" value={f.fournisseur} onChange={set('fournisseur')} placeholder="Air Algérie" />
          <datalist id="fournisseurs-liste">{supplierNames(data).map((n) => <option key={n} value={n} />)}</datalist>
        </Field>
        <Field label={`Coût (${devise})`} hint={f.coutFournisseur !== '' ? `Marge : ${money(vente - num(f.coutFournisseur), devise)}` : 'Ce que l\'agence paie.'}>
          <input className="nombre" inputMode="decimal" value={f.coutFournisseur} onChange={set('coutFournisseur')} />
        </Field>
        <Field label="À payer avant le"><input type="date" value={f.fournisseurAvant} onChange={set('fournisseurAvant')} /></Field>
      </div>
      <table className="releve">
        <tbody>
          <tr><th>Coût</th><td>{money(t.cout, devise)}</td></tr>
          <tr><th>Déjà payé</th><td className="vert">{money(t.paye, devise)}</td></tr>
          <tr><th>Reste</th><td className={t.reste > 0 ? 'rouge' : ''}>{money(t.reste, devise)}</td></tr>
        </tbody>
      </table>
      <div className="bloc">
        <h3>Règlements au fournisseur</h3>
        {!liste.length ? <p className="second">Aucun règlement pour l'instant.</p> : (
          <table className="table">
            <thead><tr><th>Date</th><th className="g">Mode</th><th className="g">Note</th><th>Montant</th><th /></tr></thead>
            <tbody>
              {liste.map((x, i) => (
                <tr key={x.id || i}>
                  <td>{fmtDate(x.date)}{x.par && <small>par {x.par}</small>}</td>
                  <td className="g">{x.mode}</td>
                  <td className="texte second">{x.note}</td>
                  <td><b>{money(x.montant, devise)}</b></td>
                  <td><button type="button" data-dirties className="bouton-icone danger" aria-label={`Retirer le règlement du ${fmtDate(x.date)}`} title="Retirer" onClick={() => setListe((l) => l.filter((_, j) => j !== i))}><Trash2 {...ICON} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div className="grille-3">
          <Field label={`Nouveau règlement (${devise})`} hint={t.reste > 0 ? <button type="button" className="lien" onClick={() => setR((x) => ({ ...x, montant: String(t.reste) }))}>Tout le reste : {money(t.reste, devise)}</button> : undefined}>
            <input className="nombre" inputMode="decimal" value={r.montant} onChange={setRg('montant')} />
          </Field>
          <Field label="Date"><input type="date" value={r.date} onChange={setRg('date')} /></Field>
          <Field label="Note"><input value={r.note} onChange={setRg('note')} placeholder="N° de facture, PNR" /></Field>
        </div>
        <Choix label="Payé en" value={r.mode} onChange={(m) => setR((x) => ({ ...x, mode: m }))} options={MODES_PAIEMENT} />
      </div>
    </Modal>
  );
}
