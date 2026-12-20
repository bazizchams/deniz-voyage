// Candidature d'études : école, formation, pays, date limite, statut.
import { useState } from 'react';
import { Modal, Field, Confirm } from './ui.jsx';
import { useData, useAction } from '../lib/store.jsx';
import { fullName } from '../lib/format.js';
import { STATUTS_CANDIDATURE } from '../lib/calc.js';
import { PAYS } from './ClientForm.jsx';

export function CandidatureForm({ client, candidature, onClose }) {
  const { data, create, update, remove } = useData();
  const run = useAction();
  const [avant] = useState(candidature);
  const procs = data.procedures.filter((p) => p.clientId === client.id);
  const [f, setF] = useState(() => ({ ecole: '', formation: '', pays: client.paysVise || '', ville: '', dateLimite: '', statut: STATUTS_CANDIDATURE[0], dateReponse: '', note: '', procedureId: procs.find((p) => /[ée]tud|campus|inscri/i.test(p.nom))?.id || '', ...candidature }));
  const [occupe, setOccupe] = useState(false);
  const [suppr, setSuppr] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const enregistrer = async (e) => {
    e?.preventDefault();
    if (!String(f.ecole).trim()) return run(async () => { throw new Error('Indiquez l\'école ou l\'université.'); });
    setOccupe(true);
    const corps = { ...f, clientId: client.id };
    const r = await run(() => (candidature ? update('candidatures', candidature.id, corps, avant) : create('candidatures', corps)), candidature ? 'Candidature modifiée' : 'Candidature ajoutée');
    setOccupe(false);
    if (r) onClose(r);
  };
  return (
    <>
      <Modal wide title={candidature ? 'Modifier la candidature' : 'Nouvelle candidature'} subtitle={fullName(client)} onClose={() => onClose()}
        footer={<>
          {candidature && <span className="a-gauche"><button type="button" className="lien rouge" onClick={() => setSuppr(true)}>Supprimer</button></span>}
          <button type="button" className="bouton" onClick={() => onClose()}>Annuler</button>
          <button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer}>{candidature ? 'Enregistrer' : 'Ajouter'}</button>
        </>}>
        <form onSubmit={enregistrer}>
          <div className="grille-2">
            <Field label="École ou université"><input value={f.ecole} onChange={set('ecole')} placeholder="Université de Lille" /></Field>
            <Field label="Formation"><input value={f.formation} onChange={set('formation')} placeholder="Master Informatique" /></Field>
            <Field label="Pays"><input value={f.pays} onChange={set('pays')} list="liste-pays-c" /></Field>
            <Field label="Ville"><input value={f.ville} onChange={set('ville')} /></Field>
            <Field label="Date limite" hint="Rappel dans Ma journée."><input type="date" value={f.dateLimite} onChange={set('dateLimite')} /></Field>
            <Field label="Statut"><select value={f.statut} onChange={set('statut')}>{STATUTS_CANDIDATURE.map((s) => <option key={s}>{s}</option>)}</select></Field>
            {f.statut !== 'À préparer' && f.statut !== 'Envoyée' && <Field label="Réponse reçue le"><input type="date" value={f.dateReponse} onChange={set('dateReponse')} /></Field>}
            {procs.length > 0 && (
              <Field label="Liée à la procédure">
                <select value={f.procedureId} onChange={set('procedureId')}><option value="">Aucune</option>{procs.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}</select>
              </Field>
            )}
            <Field label="Note" className="sur-tout"><textarea value={f.note} onChange={set('note')} /></Field>
          </div>
          <datalist id="liste-pays-c">{PAYS.map((p) => <option key={p} value={p} />)}</datalist>
          <button type="submit" hidden />
        </form>
      </Modal>
      {suppr && <Confirm title="Supprimer cette candidature ?" text={`${f.ecole}${f.formation ? `, ${f.formation}` : ''}. Cette action ne s'annule pas.`} onClose={() => setSuppr(false)}
        onConfirm={async () => { const r = await run(() => remove('candidatures', candidature.id), 'Candidature supprimée'); if (r) onClose(r); return r; }} />}
    </>
  );
}
