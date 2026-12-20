// Fenêtres de la caisse : argent pris pour soi (retrait), dépense de l'agence, dépense qui revient chaque mois.
// Un agent ne modifie un retrait ou une dépense que pendant 24 h ; le serveur a le dernier mot.
import { useState } from 'react';
import { Modal, Field, Choix, Confirm, Case } from './ui.jsx';
import { useData, useAction } from '../lib/store.jsx';
import { money, todayISO, num } from '../lib/format.js';
import { isAdmin, MODES_PAIEMENT, CATEGORIES_DEPENSE } from '../lib/calc.js';

const MOTIFS = ['Avance sur salaire', 'Salaire', 'Dépense personnelle', 'Transport', 'Repas', 'Achat pour l\'agence'];
const DEVISES = [['DA', 'Dinars (DA)'], ['€', 'Euros (€)']];

// Encore modifiable par cette personne ? (24 h pour un agent, toujours pour l'administrateur)
export const modifiable = (x, user) => isAdmin(user) || !x.createdAt || Date.now() - new Date(x.createdAt).getTime() < 864e5;

function ChoixCompte({ value, onChange }) {
  const { data, user } = useData();
  if (!isAdmin(user)) return <p className="second">Noté au nom de <b>{user.nom}</b>.</p>;
  return (
    <Field label="Pour le compte de">
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {data.users.filter((u) => u.actif !== false || u.id === value).map((u) => <option key={u.id} value={u.id}>{u.id === user.id ? `${u.nom} (moi)` : u.nom}</option>)}
      </select>
    </Field>
  );
}

function Supprimer({ titre, texte, col, id, onClose }) {
  const { remove } = useData();
  const run = useAction();
  return <Confirm title={titre} text={`${texte} La suppression est notée dans le journal.`} onClose={() => onClose()}
    onConfirm={async () => { const r = await run(() => remove(col, id), 'Supprimé'); if (r) onClose(r); return r; }} />;
}

export function RetraitForm({ retrait, compte, onClose }) {
  const { user, create, update } = useData();
  const run = useAction();
  const [avant] = useState(retrait);
  const [f, setF] = useState(() => (retrait ? { ...retrait } : { userId: compte && compte !== 'all' ? compte : user.id, montant: '', devise: 'DA', date: todayISO(), mode: 'Espèces', note: '' }));
  const [occupe, setOccupe] = useState(false);
  const [suppr, setSuppr] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const enregistrer = async (e) => {
    e?.preventDefault();
    if (!(num(f.montant) > 0)) return run(async () => { throw new Error('Indiquez le montant pris dans la caisse.'); });
    setOccupe(true);
    const corps = { userId: f.userId, montant: f.montant, devise: f.devise, date: f.date, mode: f.mode, note: f.note };
    const r = await run(() => (retrait ? update('retraits', retrait.id, corps, avant) : create('retraits', corps)), retrait ? 'Retrait modifié' : `Retrait de ${money(num(f.montant), f.devise)} noté`);
    setOccupe(false);
    if (r) onClose(r);
  };
  return (
    <>
      <Modal title={retrait ? 'Modifier le retrait' : 'Argent pris dans la caisse'} subtitle="Avance, salaire, dépense personnelle : chacun note ce qu'il prend pour lui." onClose={() => onClose()}
        footer={<>
          {retrait && <span className="a-gauche"><button type="button" className="lien rouge" onClick={() => setSuppr(true)}>Supprimer</button></span>}
          <button type="button" className="bouton" onClick={() => onClose()}>Annuler</button>
          <button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer}>{retrait ? 'Enregistrer' : 'Noter le retrait'}</button>
        </>}>
        <form onSubmit={enregistrer}>
          <ChoixCompte value={f.userId} onChange={(v) => setF((x) => ({ ...x, userId: v }))} />
          <Field label={`Montant (${f.devise})`} className="montant"><input inputMode="decimal" value={f.montant} onChange={set('montant')} data-autofocus="select" /></Field>
          <Choix label="Devise" value={f.devise} onChange={(v) => setF((x) => ({ ...x, devise: v }))} options={DEVISES} />
          <div className="grille-2">
            <Field label="Date"><input type="date" value={f.date} max={todayISO()} onChange={set('date')} /></Field>
            <Field label="Sorti de"><select value={f.mode} onChange={set('mode')}>{MODES_PAIEMENT.map((m) => <option key={m}>{m}</option>)}</select></Field>
          </div>
          <Field label="Pour quoi" hint="Facultatif, mais utile pour les comptes de fin de mois.">
            <input list="motifs-retrait" value={f.note} onChange={set('note')} placeholder="Exemple : avance sur salaire" maxLength={300} />
            <datalist id="motifs-retrait">{MOTIFS.map((m) => <option key={m} value={m} />)}</datalist>
          </Field>
          <button type="submit" hidden />
        </form>
      </Modal>
      {suppr && <Supprimer titre="Supprimer ce retrait ?" texte={`${money(retrait.montant, retrait.devise)}${retrait.note ? `, ${retrait.note}` : ''}.`} col="retraits" id={retrait.id} onClose={(r) => (r ? onClose(r) : setSuppr(false))} />}
    </>
  );
}

// depense : à modifier ; initial : valeurs de départ (une dépense récurrente à saisir pour ce mois).
export function DepenseForm({ depense, initial, compte, onClose }) {
  const { user, create, update } = useData();
  const run = useAction();
  const [avant] = useState(depense);
  const [f, setF] = useState(() => (depense ? { ...depense } : { libelle: '', categorie: 'Fournitures', montant: '', devise: 'DA', date: todayISO(), mode: 'Espèces', note: '', userId: compte && compte !== 'all' ? compte : user.id, recurrenteId: '', ...initial }));
  const [occupe, setOccupe] = useState(false);
  const [suppr, setSuppr] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const enregistrer = async (e) => {
    e?.preventDefault();
    if (!String(f.libelle).trim()) return run(async () => { throw new Error('Indiquez à quoi correspond cette dépense.'); });
    if (!(num(f.montant) > 0)) return run(async () => { throw new Error('Indiquez le montant de la dépense.'); });
    setOccupe(true);
    const corps = { libelle: f.libelle, categorie: f.categorie, montant: f.montant, devise: f.devise, date: f.date, mode: f.mode, note: f.note, userId: f.userId };
    if (!depense && f.recurrenteId) corps.recurrenteId = f.recurrenteId;
    const r = await run(() => (depense ? update('depenses', depense.id, corps, avant) : create('depenses', corps)), depense ? 'Dépense modifiée' : `Dépense de ${money(num(f.montant), f.devise)} notée`);
    setOccupe(false);
    if (r) onClose(r);
  };
  return (
    <>
      <Modal title={depense ? 'Modifier la dépense' : 'Dépense de l\'agence'} subtitle="Loyer, fournitures, publicité : l'argent qui sort pour faire tourner l'agence." onClose={() => onClose()}
        footer={<>
          {depense && <span className="a-gauche"><button type="button" className="lien rouge" onClick={() => setSuppr(true)}>Supprimer</button></span>}
          <button type="button" className="bouton" onClick={() => onClose()}>Annuler</button>
          <button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer}>{depense ? 'Enregistrer' : 'Noter la dépense'}</button>
        </>}>
        <form onSubmit={enregistrer}>
          <Field label="À quoi correspond-elle"><input value={f.libelle} onChange={set('libelle')} placeholder="Exemple : encre pour l'imprimante" maxLength={160} data-autofocus={f.libelle ? undefined : 'select'} /></Field>
          <Field label={`Montant (${f.devise})`} className="montant"><input inputMode="decimal" value={f.montant} onChange={set('montant')} data-autofocus={f.libelle ? 'select' : undefined} /></Field>
          <Choix label="Devise" value={f.devise} onChange={(v) => setF((x) => ({ ...x, devise: v }))} options={DEVISES} />
          <div className="grille-2">
            <Field label="Catégorie"><select value={f.categorie} onChange={set('categorie')}>{CATEGORIES_DEPENSE.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Payée en"><select value={f.mode} onChange={set('mode')}>{MODES_PAIEMENT.map((m) => <option key={m}>{m}</option>)}</select></Field>
            <Field label="Date"><input type="date" value={f.date} max={todayISO()} onChange={set('date')} /></Field>
            <div><ChoixCompte value={f.userId} onChange={(v) => setF((x) => ({ ...x, userId: v }))} /></div>
          </div>
          <Field label="Note" hint="Facultatif."><textarea value={f.note} onChange={set('note')} maxLength={1000} /></Field>
          <button type="submit" hidden />
        </form>
      </Modal>
      {suppr && <Supprimer titre="Supprimer cette dépense ?" texte={`${depense.libelle} : ${money(depense.montant, depense.devise)}.`} col="depenses" id={depense.id} onClose={(r) => (r ? onClose(r) : setSuppr(false))} />}
    </>
  );
}

// Administrateur seulement : le loyer, l'internet… L'application propose de la saisir chaque mois, sans jamais le faire seule.
export function RecurrenteForm({ recurrente, onClose }) {
  const { create, update } = useData();
  const run = useAction();
  const [avant] = useState(recurrente);
  const [f, setF] = useState(() => (recurrente ? { ...recurrente } : { libelle: '', categorie: 'Loyer', montant: '', devise: 'DA', jour: 1, mode: 'Espèces', actif: true }));
  const [occupe, setOccupe] = useState(false);
  const [suppr, setSuppr] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const enregistrer = async (e) => {
    e?.preventDefault();
    if (!String(f.libelle).trim()) return run(async () => { throw new Error('Indiquez à quoi correspond cette dépense.'); });
    if (!(num(f.montant) > 0)) return run(async () => { throw new Error('Indiquez le montant de la dépense.'); });
    setOccupe(true);
    const corps = { libelle: f.libelle, categorie: f.categorie, montant: f.montant, devise: f.devise, jour: Number(f.jour), mode: f.mode, actif: f.actif };
    const r = await run(() => (recurrente ? update('recurrentes', recurrente.id, corps, avant) : create('recurrentes', corps)), recurrente ? 'Dépense du mois modifiée' : 'Dépense du mois ajoutée');
    setOccupe(false);
    if (r) onClose(r);
  };
  return (
    <>
      <Modal title={recurrente ? 'Modifier la dépense du mois' : 'Dépense qui revient chaque mois'} subtitle="Chaque mois, la caisse vous propose de la saisir. Rien n'est noté sans votre clic." onClose={() => onClose()}
        footer={<>
          {recurrente && <span className="a-gauche"><button type="button" className="lien rouge" onClick={() => setSuppr(true)}>Supprimer</button></span>}
          <button type="button" className="bouton" onClick={() => onClose()}>Annuler</button>
          <button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer}>{recurrente ? 'Enregistrer' : 'Ajouter'}</button>
        </>}>
        <form onSubmit={enregistrer}>
          <Field label="À quoi correspond-elle"><input value={f.libelle} onChange={set('libelle')} placeholder="Exemple : loyer du local" maxLength={160} /></Field>
          <Field label={`Montant (${f.devise})`} className="montant"><input inputMode="decimal" value={f.montant} onChange={set('montant')} /></Field>
          <Choix label="Devise" value={f.devise} onChange={(v) => setF((x) => ({ ...x, devise: v }))} options={DEVISES} />
          <div className="grille-2">
            <Field label="Catégorie"><select value={f.categorie} onChange={set('categorie')}>{CATEGORIES_DEPENSE.map((c) => <option key={c}>{c}</option>)}</select></Field>
            <Field label="Payée en"><select value={f.mode} onChange={set('mode')}>{MODES_PAIEMENT.map((m) => <option key={m}>{m}</option>)}</select></Field>
            <Field label="Jour du mois" hint="De 1 à 31. Un 31 tombe le dernier jour des mois courts."><input type="number" min="1" max="31" value={f.jour} onChange={set('jour')} /></Field>
          </div>
          {recurrente && <Case checked={f.actif} onChange={(v) => setF((x) => ({ ...x, actif: v }))}>Toujours en cours (décochez si elle s'arrête)</Case>}
          <button type="submit" hidden />
        </form>
      </Modal>
      {suppr && <Supprimer titre="Supprimer cette dépense du mois ?" texte={`${recurrente.libelle}. Les dépenses déjà saisies restent.`} col="recurrentes" id={recurrente.id} onClose={(r) => (r ? onClose(r) : setSuppr(false))} />}
    </>
  );
}
