// Encaisser un versement, le modifier, annuler un reçu, rembourser.
// Le montant est en grand et déjà sélectionné ; l'effet est annoncé avant de valider (« il restera… »).
import { useState } from 'react';
import { Modal, Field, Choix, Case } from './ui.jsx';
import { useData, useAction, useToast } from '../lib/store.jsx';
import { money, todayISO, num, fullName, fmtDate } from '../lib/format.js';
import { procTotals, MODES_PAIEMENT, resteRemboursable, totalRembourse, deviseDe } from '../lib/calc.js';
import { post } from '../lib/api.js';
import { receiptHtml, rangerPdf } from '../lib/pdf.js';

const nomFichier = (r, client) => `Recu-${r.recu}-${String(client?.nom || 'client').replace(/\s+/g, '-')}.pdf`;
// Le reçu se range tout seul dans Documents\Deniz Voyages\Reçus. Une erreur ici n'annule jamais le versement.
export async function rangerRecu(paiement, client, user, toast) {
  try {
    const frais = await (await fetch('/api/all', { headers: { Authorization: `Bearer ${localStorage.getItem('deniz.token')}` } })).json();
    const chemin = await rangerPdf({ html: await receiptHtml({ paiement, data: frais, user }), nom: nomFichier(paiement, client), dossier: 'Reçus' });
    return chemin;
  } catch (e) {
    toast(`Le versement est enregistré, mais le reçu PDF n'a pas pu être créé (${e.message}). Réessayez depuis la liste des reçus.`, 'error');
    return null;
  }
}

export function PaymentForm({ client, procedureId, paiement, onClose }) {
  const { data, create, update, user } = useData();
  const run = useAction();
  const toast = useToast();
  const procs = data.procedures.filter((p) => p.clientId === client.id);
  const resteDe = (id) => { const p = procs.find((x) => x.id === id); return p ? procTotals(p, data.paiements).reste : 0; };
  const ouverte = procs.find((p) => p.statut !== 'Annulé' && resteDe(p.id) > 0);
  const debut = paiement?.procedureId || procedureId || ouverte?.id || procs[0]?.id || '';
  const [avant] = useState(paiement);
  const [f, setF] = useState(() => (paiement ? { ...paiement } : { procedureId: debut, montant: Math.max(0, resteDe(debut)) || '', date: todayISO(), mode: localStorage.getItem('deniz.lastMode') || 'Espèces', note: '' }));
  const [recu, setRecu] = useState(!paiement);
  const [occupe, setOccupe] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const proc = procs.find((p) => p.id === f.procedureId);
  const devise = proc?.devise || 'DA';
  const reste = proc ? resteDe(proc.id) + (paiement ? num(paiement.montant) : 0) : 0;
  const apres = reste - num(f.montant);

  const enregistrer = async (e) => {
    e?.preventDefault();
    if (!(num(f.montant) > 0)) return run(async () => { throw new Error('Indiquez le montant versé.'); });
    setOccupe(true);
    localStorage.setItem('deniz.lastMode', f.mode);
    const corps = paiement ? { montant: f.montant, date: f.date, mode: f.mode, note: f.note } : f;
    const r = await run(() => (paiement ? update('paiements', paiement.id, corps, avant) : create('paiements', corps)),
      (x) => (paiement ? `Reçu ${x.recu} modifié` : `${money(num(f.montant), devise)} encaissés, ${f.mode}. Reste ${money(Math.max(0, apres), devise)}.`));
    setOccupe(false);
    if (!r) return;
    onClose(r);
    if (recu && !paiement) rangerRecu(r, client, user, toast);
  };

  if (!procs.length) {
    return (
      <Modal title="Encaisser" onClose={() => onClose()} footer={<button type="button" className="bouton" onClick={() => onClose()}>Fermer</button>}>
        <p>Ajoutez d'abord une procédure à ce client : chaque versement est rattaché à une procédure.</p>
      </Modal>
    );
  }
  return (
    <Modal title={paiement ? `Modifier le reçu ${paiement.recu}` : 'Encaisser'} subtitle={`De ${fullName(client)}`} onClose={() => onClose()}
      footer={<>
        {!paiement && <span className="a-gauche"><Case checked={recu} onChange={setRecu}>Ranger le reçu en PDF</Case></span>}
        <button type="button" className="bouton" onClick={() => onClose()}>Annuler</button>
        <button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer}>{paiement ? 'Enregistrer' : 'Encaisser'}</button>
      </>}>
      <form onSubmit={enregistrer}>
        {procs.length > 1 || paiement ? (
          <Field label="Pour la procédure">
            <select value={f.procedureId} disabled={!!paiement} onChange={(e) => { const id = e.target.value; setF((x) => ({ ...x, procedureId: id, montant: Math.max(0, resteDe(id)) || '' })); }}>
              {procs.map((p) => <option key={p.id} value={p.id}>{p.nom}, reste {money(procTotals(p, data.paiements).reste, p.devise)}</option>)}
            </select>
          </Field>
        ) : <p className="second">Pour {proc?.nom}</p>}
        <Field label={`Montant (${devise})`} className="montant">
          <input className="nombre" inputMode="decimal" value={f.montant} onChange={set('montant')} data-autofocus="select" />
        </Field>
        <Choix label="Mode de paiement" value={f.mode} onChange={(m) => setF((x) => ({ ...x, mode: m }))} options={MODES_PAIEMENT} />
        <div className="grille-2">
          <Field label="Date"><input type="date" value={f.date} max={todayISO()} onChange={set('date')} /></Field>
          <Field label="Note"><input value={f.note || ''} onChange={set('note')} placeholder="Facultatif" /></Field>
        </div>
        {proc && (apres < 0 && reste >= 0 ? (
          <div className="alerte ambre"><div>Ce montant dépasse de <b>{money(-apres, devise)}</b> le reste à payer ({money(Math.max(0, reste), devise)}). Vérifiez la somme : un trop-perçu sera enregistré.</div></div>
        ) : (
          <p className="effet">Après ce versement, il restera <b className={apres > 0 ? 'rouge' : 'vert'}>{money(Math.max(0, apres), devise)}</b> à payer{apres <= 0 ? ' : la procédure sera soldée.' : '.'}</p>
        ))}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export function AnnulerRecu({ paiement, onClose }) {
  const { envoyer } = useData();
  const run = useAction();
  const [motif, setMotif] = useState('');
  const [occupe, setOccupe] = useState(false);
  const remb = paiement.type === 'remboursement';
  const valider = async () => {
    if (!motif.trim()) return run(async () => { throw new Error('Écrivez pourquoi le reçu est annulé : cela reste au Journal.'); });
    setOccupe(true);
    const r = await run(() => envoyer(() => post(`paiements/${paiement.id}/annuler`, { motif: motif.trim() })), `Reçu ${paiement.recu} annulé`);
    setOccupe(false);
    if (r) onClose(r);
  };
  return (
    <Modal title={`Annuler le reçu ${paiement.recu}`} subtitle={`${money(paiement.montant, deviseDe(paiement))} du ${fmtDate(paiement.date)}`} onClose={() => onClose()}
      footer={<>
        <button type="button" className="bouton" onClick={() => onClose()}>Garder le reçu</button>
        <button type="button" className="bouton plein danger" disabled={occupe} onClick={valider}>Annuler le reçu</button>
      </>}>
      <p>Le reçu reste visible, barré, avec son numéro. {remb ? 'Le remboursement ne compte plus : le montant redevient payé.' : 'Son montant ne compte plus dans ce qui est payé ni dans la caisse.'} Rien n'est effacé.</p>
      <Field label="Pourquoi ?" hint="Exemple : erreur de montant, versement en double."><input value={motif} onChange={(e) => setMotif(e.target.value)} maxLength={200} /></Field>
    </Modal>
  );
}

export function Rembourser({ paiement, client, onClose }) {
  const { data, envoyer, user } = useData();
  const run = useAction();
  const toast = useToast();
  const devise = deviseDe(paiement);
  const max = resteRemboursable(paiement, data.paiements);
  const deja = totalRembourse(paiement.id, data.paiements);
  const [f, setF] = useState({ montant: max || '', date: todayISO(), mode: paiement.mode || 'Espèces', note: '' });
  const [recu, setRecu] = useState(true);
  const [occupe, setOccupe] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const valider = async () => {
    if (!(num(f.montant) > 0)) return run(async () => { throw new Error('Indiquez le montant rendu au client.'); });
    if (num(f.montant) > max) return run(async () => { throw new Error(`On ne peut pas rendre plus que ${money(max, devise)} sur ce reçu.`); });
    setOccupe(true);
    const r = await run(() => envoyer(() => post(`paiements/${paiement.id}/rembourser`, { ...f, montant: num(f.montant) })), (x) => `Remboursement ${x.recu} : ${money(num(f.montant), devise)} rendus`);
    setOccupe(false);
    if (!r) return;
    onClose(r);
    if (recu) rangerRecu(r, client, user, toast);
  };
  return (
    <Modal title={`Rembourser sur le reçu ${paiement.recu}`} subtitle={`${fullName(client)}, reçu de ${money(paiement.montant, devise)}${deja ? `, déjà rendu ${money(deja, devise)}` : ''}`} onClose={() => onClose()}
      footer={<>
        <span className="a-gauche"><Case checked={recu} onChange={setRecu}>Ranger le reçu de remboursement en PDF</Case></span>
        <button type="button" className="bouton" onClick={() => onClose()}>Annuler</button>
        <button type="button" className="bouton plein" disabled={occupe || max <= 0} onClick={valider}>Rembourser</button>
      </>}>
      <Field label={`Montant rendu (${devise})`} className="montant" hint={`${money(max, devise)} au plus.`}>
        <input className="nombre" inputMode="decimal" value={f.montant} onChange={set('montant')} data-autofocus="select" />
      </Field>
      <Choix label="Rendu en" value={f.mode} onChange={(m) => setF((x) => ({ ...x, mode: m }))} options={MODES_PAIEMENT} />
      <div className="grille-2">
        <Field label="Date"><input type="date" value={f.date} max={todayISO()} onChange={set('date')} /></Field>
        <Field label="Note"><input value={f.note} onChange={set('note')} placeholder="Visa refusé, trop payé…" /></Field>
      </div>
      <p className="effet">Un reçu de remboursement numéroté RB est créé. Le payé du dossier baisse de <b>{money(num(f.montant), devise)}</b>, et la caisse {f.mode === 'Espèces' ? 'des espèces' : `en ${f.mode}`} aussi.</p>
    </Modal>
  );
}
