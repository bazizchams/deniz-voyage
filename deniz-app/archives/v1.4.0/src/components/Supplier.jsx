import { useState } from 'react';
import { HandCoins, Trash2 } from 'lucide-react';
import { Modal, Field, ICON } from './ui.jsx';
import { useData, useAction } from '../lib/store.jsx';
import { supplierTotals, supplierNames, supplierDue, hasSupplier, serviceHasSupplier } from '../lib/calc.js';
import { money, num, fullName, fmtDate, todayISO } from '../lib/format.js';
import { MODES } from './forms.jsx';

// Texte court du fournisseur d'une procédure (puce de la fiche client, page Fournisseurs).
export function supplierChip(p, service) {
  if (!hasSupplier(p)) return serviceHasSupplier(service) ? { tone: 'empty', text: 'Fournisseur : à renseigner' } : null;
  const t = supplierTotals(p);
  const who = p.fournisseur ? ` ${p.fournisseur}` : '';
  if (!t.cout) return { tone: 'empty', text: `Fournisseur${who} : coût à renseigner` };
  if (t.reste <= 0) return { tone: 'complete', text: `Fournisseur${who} payé (${money(t.paye, p.devise)})` };
  const j = supplierDue(p);
  const quand = j == null ? '' : j < 0 ? `, en retard de ${-j} jour${-j > 1 ? 's' : ''}` : j === 0 ? ", à payer aujourd'hui" : ` avant le ${fmtDate(p.fournisseurAvant)}`;
  return { tone: j != null && j <= 2 ? 'late' : 'missing', text: `Fournisseur${who} : ${money(t.reste, p.devise)} à payer${quand}` };
}

// Fournisseur d'une procédure : qui, combien, avant quand, et les règlements déjà faits.
export function SupplierModal({ client, procedure, onClose }) {
  const { data, update } = useData();
  const run = useAction();
  const [f, setF] = useState(() => ({
    fournisseur: procedure.fournisseur || data.services.find((s) => s.id === procedure.serviceId)?.fournisseurDefaut || '',
    coutFournisseur: procedure.coutFournisseur ?? '',
    fournisseurAvant: procedure.fournisseurAvant || '',
  }));
  const [list, setList] = useState(() => (procedure.reglementsFournisseur || []).map((x) => ({ ...x })));
  const [r, setR] = useState({ montant: '', date: todayISO(), mode: 'Espèces', note: '' });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const setRg = (k) => (e) => setR((x) => ({ ...x, [k]: e.target.value }));
  const t = supplierTotals({ ...procedure, ...f, reglementsFournisseur: list });
  const pending = num(r.montant) > 0;
  const resteApres = Math.max(0, t.reste - (pending ? num(r.montant) : 0));
  const names = supplierNames(data);
  const devise = procedure.devise;

  const save = async () => {
    const reglements = pending ? [...list, { ...r, montant: num(r.montant) }] : list;
    setBusy(true);
    const res = await run(() => update('procedures', procedure.id, { ...f, reglementsFournisseur: reglements }),
      pending ? `Règlement de ${money(num(r.montant), devise)} enregistré` : 'Fournisseur enregistré');
    setBusy(false);
    if (res) onClose();
  };

  return (
    <Modal
      wide
      title={`Fournisseur : ${procedure.nom}`}
      subtitle={`${fullName(client)} · prix de vente ${money(Math.max(0, num(procedure.prix) - num(procedure.remise)), devise)}`}
      onClose={onClose}
      footer={<>
        <span className="left muted small">
          {t.cout > 0 ? <>Reste à payer au fournisseur : <b className="num" style={{ color: resteApres > 0 ? 'var(--danger)' : 'var(--ok)' }}>{money(resteApres, devise)}</b></> : 'Indiquez le coût pour suivre ce qu\'il reste à payer.'}
        </span>
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn btn-primary" disabled={busy} onClick={save}>{pending ? 'Enregistrer le règlement' : 'Enregistrer'}</button>
      </>}
    >
      <div className="grid-2">
        <Field label="Fournisseur" hint="Compagnie aérienne, hôtel, assureur, agence partenaire…">
          <input className="input" list="fournisseurs-list" value={f.fournisseur} onChange={set('fournisseur')} placeholder="Exemple : Air Algérie" />
          <datalist id="fournisseurs-list">{names.map((n) => <option key={n} value={n} />)}</datalist>
        </Field>
        <Field label={`Coût fournisseur (${devise})`} hint={f.coutFournisseur !== '' ? `Marge : ${money(Math.max(0, num(procedure.prix) - num(procedure.remise)) - num(f.coutFournisseur), devise)}` : 'Ce que l\'agence doit payer pour ce dossier.'}>
          <input className="input num" inputMode="decimal" value={f.coutFournisseur} onChange={set('coutFournisseur')} />
        </Field>
        <Field label="À payer avant le" hint="Facultatif : le dossier apparaît dans « À relancer » 7 jours avant.">
          <input className="input" type="date" value={f.fournisseurAvant} onChange={set('fournisseurAvant')} />
        </Field>
        <div className="supplier-sum">
          <div><span className="muted small">Coût</span><b className="num">{money(t.cout, devise)}</b></div>
          <div><span className="muted small">Déjà payé</span><b className="num" style={{ color: 'var(--ok)' }}>{money(t.paye, devise)}</b></div>
          <div><span className="muted small">Reste</span><b className="num" style={{ color: t.reste > 0 ? 'var(--danger)' : 'var(--muted)' }}>{money(t.reste, devise)}</b></div>
        </div>
      </div>

      <h3 className="sub-title">Règlements au fournisseur</h3>
      {list.length === 0 ? <p className="muted small" style={{ margin: '0 0 10px' }}>Aucun règlement pour l'instant.</p> : (
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Date</th><th>Mode</th><th>Note</th><th>Saisi par</th><th className="right">Montant</th><th /></tr></thead>
            <tbody>
              {list.map((x, i) => (
                <tr key={x.id || i}>
                  <td className="num">{fmtDate(x.date)}</td>
                  <td>{x.mode}</td>
                  <td className="muted">{x.note}</td>
                  <td className="muted">{x.par}</td>
                  <td className="right num strong">{money(x.montant, devise)}</td>
                  <td className="actions-cell"><button data-dirties className="icon-btn danger" aria-label={`Retirer le règlement du ${fmtDate(x.date)}`} title="Retirer" onClick={() => setList((l) => l.filter((_, j) => j !== i))}><Trash2 {...ICON} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="supplier-add">
        <Field label={`Montant payé (${devise})`}>
          <input className="input num" inputMode="decimal" value={r.montant} onChange={setRg('montant')} placeholder={t.reste > 0 ? `Reste ${money(t.reste, devise)}` : 'Montant'} />
        </Field>
        <Field label="Date"><input className="input" type="date" value={r.date} onChange={setRg('date')} /></Field>
        <Field label="Mode">
          <select className="select" value={r.mode} onChange={setRg('mode')}>{MODES.map((m) => <option key={m}>{m}</option>)}</select>
        </Field>
        <Field label="Note"><input className="input" value={r.note} onChange={setRg('note')} placeholder="Exemple : PNR, n° de facture" /></Field>
        {t.reste > 0 && (
          <button type="button" className="btn btn-sm" onClick={() => setR((x) => ({ ...x, montant: String(t.reste) }))}><HandCoins {...ICON} size={16} />Tout le reste</button>
        )}
      </div>
    </Modal>
  );
}
