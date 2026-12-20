// Un accompagnant du voyage (le client lui-même n'est pas dans la liste) : identité, passeport, documents à fournir.
import { useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { Modal, Field, Case, ICON, Confirm } from './ui.jsx';
import { useData, useAction } from '../lib/store.jsx';
import { fullName, todayISO } from '../lib/format.js';
import { passportInfo } from '../lib/calc.js';

const LIENS = ['Conjoint', 'Conjointe', 'Fils', 'Fille', 'Père', 'Mère', 'Frère', 'Sœur', 'Ami', 'Collègue'];

export function VoyageurForm({ proc, client, voyageur, onClose }) {
  const { update } = useData();
  const run = useAction();
  const [avant] = useState(proc);
  const [v, setV] = useState(() => ({ nom: client?.nom || '', prenom: '', lien: '', dateNaissance: '', nationalite: '', passeport: '', passeportDelivrance: '', passeportExpiration: '', documents: [], ...voyageur }));
  const [doc, setDoc] = useState('');
  const [occupe, setOccupe] = useState(false);
  const [retirer, setRetirer] = useState(false);
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const pass = passportInfo(v, proc.dateDepart ? new Date(`${proc.dateDepart}T12:00`) : new Date());
  const liste = proc.voyageurs || [];

  const ecrire = async (nouvelle, message) => {
    setOccupe(true);
    const corps = { voyageurs: nouvelle };
    const n = Number(proc.nbVoyageurs) || 0;
    if (n && n < 1 + nouvelle.length) corps.nbVoyageurs = 1 + nouvelle.length;
    const r = await run(() => update('procedures', proc.id, corps, avant), message);
    setOccupe(false);
    if (r) onClose(r);
    return r;
  };
  const enregistrer = (e) => {
    e?.preventDefault();
    if (!String(v.nom).trim() && !String(v.prenom).trim()) return run(async () => { throw new Error('Indiquez au moins le nom ou le prénom.'); });
    const documents = doc.trim() ? [...v.documents, { label: doc.trim(), fait: false, le: '' }] : v.documents;
    const fiche = { ...v, documents };
    const nouvelle = voyageur ? liste.map((x) => (x.id === voyageur.id ? fiche : x)) : [...liste, fiche];
    if (nouvelle.length > 40) return run(async () => { throw new Error('40 accompagnants au maximum par procédure.'); });
    return ecrire(nouvelle, voyageur ? `${fullName(v)} modifié` : `${fullName(v)} ajouté au voyage`);
  };

  return (
    <>
      <Modal title={voyageur ? `Modifier ${fullName(voyageur)}` : 'Ajouter un accompagnant'} subtitle={`${proc.nom}, avec ${fullName(client)}`} onClose={() => onClose()}
        footer={<>
          {voyageur && <span className="a-gauche"><button type="button" className="lien rouge" onClick={() => setRetirer(true)}>Retirer du voyage</button></span>}
          <button type="button" className="bouton" onClick={() => onClose()}>Annuler</button>
          <button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer}>{voyageur ? 'Enregistrer' : 'Ajouter'}</button>
        </>}>
        <form onSubmit={enregistrer}>
          <div className="grille-2">
            <Field label="Nom"><input value={v.nom} onChange={set('nom')} onBlur={() => setV((x) => ({ ...x, nom: String(x.nom).toUpperCase() }))} /></Field>
            <Field label="Prénom"><input value={v.prenom} onChange={set('prenom')} data-autofocus /></Field>
            <Field label="Lien avec le client"><input value={v.lien} onChange={set('lien')} list="liste-liens" placeholder="Fille" /></Field>
            <Field label="Date de naissance"><input type="date" value={v.dateNaissance} max={todayISO()} onChange={set('dateNaissance')} /></Field>
            <Field label="Nationalité"><input value={v.nationalite} onChange={set('nationalite')} placeholder="Algérienne" /></Field>
            <Field label="Numéro de passeport"><input value={v.passeport} onChange={set('passeport')} autoComplete="off" /></Field>
            <Field label="Délivré le"><input type="date" value={v.passeportDelivrance} onChange={set('passeportDelivrance')} /></Field>
            <Field label="Expire le" error={pass && ['refuse', 'expire'].includes(pass.state) ? (proc.dateDepart ? `${pass.label} au départ.` : pass.label) : undefined}><input type="date" value={v.passeportExpiration} onChange={set('passeportExpiration')} /></Field>
          </div>
          <datalist id="liste-liens">{LIENS.map((l) => <option key={l} value={l} />)}</datalist>
          <div className="bloc">
            <h3>Documents à fournir</h3>
            {!v.documents.length && <p className="second">Aucun document demandé pour cette personne.</p>}
            {v.documents.map((d, i) => (
              <div key={i} className="section-titre">
                <Case checked={d.fait} onChange={(fait) => setV((x) => ({ ...x, documents: x.documents.map((y, j) => (j === i ? { ...y, fait, le: fait ? todayISO() : '' } : y)) }))}>{d.label}</Case>
                <button type="button" className="bouton-icone danger" data-dirties aria-label={`Retirer ${d.label}`} onClick={() => setV((x) => ({ ...x, documents: x.documents.filter((_, j) => j !== i) }))}><Trash2 {...ICON} size={18} /></button>
              </div>
            ))}
            <Field label="Ajouter un document" hint="Appuyez sur Entrée pour l'ajouter à la liste.">
              <span className="avec-bouton">
                <input value={doc} onChange={(e) => setDoc(e.target.value)} placeholder="Photo d'identité" onKeyDown={(e) => { if (e.key === 'Enter' && doc.trim()) { e.preventDefault(); setV((x) => ({ ...x, documents: [...x.documents, { label: doc.trim(), fait: false, le: '' }] })); setDoc(''); } }} />
                <button type="button" className="bouton-icone" aria-label="Ajouter le document" disabled={!doc.trim()} onClick={() => { setV((x) => ({ ...x, documents: [...x.documents, { label: doc.trim(), fait: false, le: '' }] })); setDoc(''); }}><Plus {...ICON} size={18} /></button>
              </span>
            </Field>
          </div>
          <button type="submit" hidden />
        </form>
      </Modal>
      {retirer && <Confirm title={`Retirer ${fullName(voyageur)} du voyage ?`} text="Ses informations et ses documents seront retirés de cette procédure." confirmLabel="Retirer"
        onClose={() => setRetirer(false)} onConfirm={() => ecrire(liste.filter((x) => x.id !== voyageur.id), `${fullName(voyageur)} retiré du voyage`)} />}
    </>
  );
}
