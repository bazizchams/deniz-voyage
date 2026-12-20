// Suivi du visa d'une procédure : centre, numéro de dossier, dates des étapes, résultat.
// L'étape en cours se déduit des dates. Le résultat ne change pas le statut tout seul.
import { useState } from 'react';
import { Modal, Field, Choix } from './ui.jsx';
import { useData, useAction } from '../lib/store.jsx';
import { fullName } from '../lib/format.js';
import { VISA_ETAPES } from '../lib/calc.js';

const CENTRES = ['TLScontact', 'VFS Global', 'Capago', 'BLS', 'Consulat', 'Ambassade'];
const AIDES = { rdv: 'Le jour où le rendez-vous a été obtenu. Le jour du rendez-vous lui-même est la date de rendez-vous de la procédure.' };

export function VisaForm({ proc, client, onClose }) {
  const { update } = useData();
  const run = useAction();
  const [avant] = useState(proc);
  const [v, setV] = useState(() => ({ centre: '', numero: '', resultat: '', ...proc.visa, dates: { rdv: '', biometrie: '', depot: '', decision: '', rendu: '', ...proc.visa?.dates } }));
  const [dateRdv, setDateRdv] = useState(proc.dateRdv || '');
  const [occupe, setOccupe] = useState(false);
  const setDate = (k) => (e) => setV((x) => ({ ...x, dates: { ...x.dates, [k]: e.target.value } }));
  const ordre = VISA_ETAPES.map(([k]) => k);
  const desordre = ordre.some((k, i) => v.dates[k] && ordre.slice(0, i).some((a) => v.dates[a] && v.dates[a] > v.dates[k]));

  const enregistrer = async (e) => {
    e?.preventDefault();
    setOccupe(true);
    const corps = { visa: v };
    if (dateRdv !== (proc.dateRdv || '')) corps.dateRdv = dateRdv;
    const r = await run(() => update('procedures', proc.id, corps, avant), 'Visa enregistré');
    setOccupe(false);
    if (r) onClose(r);
  };
  return (
    <Modal title={`Visa : ${proc.nom}`} subtitle={fullName(client)} onClose={() => onClose()}
      footer={<>
        <button type="button" className="bouton" onClick={() => onClose()}>Annuler</button>
        <button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer}>Enregistrer</button>
      </>}>
      <form onSubmit={enregistrer}>
        <div className="grille-2">
          <Field label="Centre"><input value={v.centre} onChange={(e) => setV((x) => ({ ...x, centre: e.target.value }))} list="liste-centres" placeholder="TLScontact" /></Field>
          <Field label="Numéro de dossier"><input value={v.numero} onChange={(e) => setV((x) => ({ ...x, numero: e.target.value.toUpperCase() }))} placeholder="ALG-26-118204" /></Field>
          <Field label="Jour du rendez-vous" className="sur-tout" hint="Il apparaît dans Ma journée et l'agenda."><input type="date" value={dateRdv} onChange={(e) => setDateRdv(e.target.value)} /></Field>
          {VISA_ETAPES.map(([k, nom]) => <Field key={k} label={nom} hint={AIDES[k]}><input type="date" value={v.dates[k]} onChange={setDate(k)} /></Field>)}
        </div>
        <datalist id="liste-centres">{CENTRES.map((c) => <option key={c} value={c} />)}</datalist>
        {desordre && <div className="alerte ambre"><div>Les dates ne se suivent pas : une étape est datée avant la précédente. Vérifiez-les.</div></div>}
        <Choix label="Résultat" value={v.resultat} onChange={(r) => setV((x) => ({ ...x, resultat: r }))} options={[['', 'Pas encore'], ['accepte', 'Accepté'], ['refuse', 'Refusé']]} />
        {v.resultat && <p className="second">Le statut de la procédure ne change pas tout seul : changez-le aussi si besoin.</p>}
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
