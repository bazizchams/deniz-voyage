// Une tâche : quoi, quand, pour qui. Un agent ne se donne des tâches qu'à lui-même ; l'administrateur en donne à tous.
import { useState } from 'react';
import { Modal, Field, Case, Confirm } from './ui.jsx';
import { useData, useAction } from '../lib/store.jsx';
import { todayISO, fullName } from '../lib/format.js';
import { isAdmin } from '../lib/calc.js';

export function TacheForm({ tache, initial, onClose }) {
  const { data, user, create, update, remove } = useData();
  const run = useAction();
  const admin = isAdmin(user);
  const [avant] = useState(tache);
  const [f, setF] = useState(() => ({ titre: '', date: todayISO(), heure: '', clientId: '', procedureId: '', userId: user.id, fait: false, note: '', ...initial, ...tache }));
  const [occupe, setOccupe] = useState(false);
  const [suppr, setSuppr] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const clients = data.clients.filter((c) => !c.archive || c.id === f.clientId).sort((a, b) => fullName(a).localeCompare(fullName(b)));
  const procs = data.procedures.filter((p) => p.clientId === f.clientId);
  const enregistrer = async (e) => {
    e?.preventDefault();
    if (!String(f.titre).trim()) return run(async () => { throw new Error('Écrivez ce qu\'il faut faire.'); });
    setOccupe(true);
    const corps = { titre: f.titre, date: f.date, heure: f.heure, clientId: f.clientId, procedureId: f.procedureId, userId: f.userId, note: f.note, fait: f.fait };
    const r = await run(() => (tache ? update('taches', tache.id, corps, avant) : create('taches', corps)), tache ? 'Tâche modifiée' : 'Tâche ajoutée');
    setOccupe(false);
    if (r) onClose(r);
  };
  return (
    <>
      <Modal title={tache ? 'Modifier la tâche' : 'Nouvelle tâche'} onClose={() => onClose()}
        footer={<>
          {tache && <span className="a-gauche"><button type="button" className="lien rouge" onClick={() => setSuppr(true)}>Supprimer</button></span>}
          <button type="button" className="bouton" onClick={() => onClose()}>Annuler</button>
          <button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer}>{tache ? 'Enregistrer' : 'Ajouter'}</button>
        </>}>
        <form onSubmit={enregistrer}>
          <Field label="À faire"><input value={f.titre} onChange={set('titre')} placeholder="Rappeler Mme SAIDI pour le relevé de notes" maxLength={200} /></Field>
          <div className="grille-2">
            <Field label="Jour"><input type="date" value={f.date} onChange={set('date')} /></Field>
            <Field label="Heure" hint="Facultatif."><input type="time" value={f.heure} onChange={set('heure')} /></Field>
            <Field label="Client" hint="Facultatif.">
              <select value={f.clientId} onChange={(e) => setF((x) => ({ ...x, clientId: e.target.value, procedureId: '' }))}>
                <option value="">Aucun</option>{clients.map((c) => <option key={c.id} value={c.id}>{fullName(c)}</option>)}
              </select>
            </Field>
            {procs.length > 0 ? (
              <Field label="Procédure"><select value={f.procedureId} onChange={set('procedureId')}><option value="">Aucune</option>{procs.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}</select></Field>
            ) : <div />}
            {admin && (
              <Field label="Pour" className="sur-tout">
                <select value={f.userId} onChange={set('userId')}>{data.users.filter((u) => u.actif !== false || u.id === f.userId).map((u) => <option key={u.id} value={u.id}>{u.id === user.id ? `${u.nom} (moi)` : u.nom}</option>)}</select>
              </Field>
            )}
            <Field label="Note" className="sur-tout"><textarea value={f.note} onChange={set('note')} /></Field>
          </div>
          {tache && <Case checked={f.fait} onChange={(v) => setF((x) => ({ ...x, fait: v }))}>Faite{tache.faitLe ? `, le ${new Date(tache.faitLe).toLocaleDateString('fr-FR')} par ${tache.faitPar}` : ''}</Case>}
          <button type="submit" hidden />
        </form>
      </Modal>
      {suppr && <Confirm title="Supprimer cette tâche ?" text={f.titre} onClose={() => setSuppr(false)}
        onConfirm={async () => { const r = await run(() => remove('taches', tache.id), 'Tâche supprimée'); if (r) onClose(r); return r; }} />}
    </>
  );
}
