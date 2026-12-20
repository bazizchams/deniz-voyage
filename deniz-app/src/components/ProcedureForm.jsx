// Ajouter ou modifier une procédure. Reprend la 1.4 (service, prix, remise, statut, fournisseur, billet, voyage) et ajoute la destination.
import { useMemo, useState } from 'react';
import { Modal, Field, Choix } from './ui.jsx';
import { PAYS } from './ClientForm.jsx';
import { useData, useAction } from '../lib/store.jsx';
import { money, todayISO, num, fullName } from '../lib/format.js';
import { statutsForClient, catalogGroups, hasSupplier, serviceHasSupplier, supplierNames, isTicket } from '../lib/calc.js';

const COMPAGNIES = ['Air Algérie', 'Turkish Airlines', 'Air France', 'Transavia', 'Vueling', 'Tassili Airlines', 'Saudia', 'Qatar Airways', 'Emirates'];

export function ProcedureForm({ client, procedure, onClose, onSaved }) {
  const { data, create, update } = useData();
  const run = useAction();
  const statuts = statutsForClient(data, client);
  const [avant] = useState(procedure);
  // Ses propres services d'abord, puis ceux des autres comptes.
  const groupes = useMemo(() => catalogGroups(data, client.ownerId).map((g) => ({
    ...g, services: g.services.filter((s) => s.actif !== false || s.id === procedure?.serviceId),
  })).filter((g) => g.services.length), [data, client, procedure]);
  const [f, setF] = useState(() => (procedure ? { ...procedure } : {
    serviceId: '', nom: '', categorie: '', prix: '', devise: 'DA', remise: 0, statut: statuts[0], dateAjout: todayISO(), dateRdv: '', notes: '', destination: '',
    coutFournisseur: '', fournisseur: '', fournisseurAvant: '', dateDepart: '', dateRetour: '', nbVoyageurs: '', annulerAvant: '', annulerNote: '',
    pnr: '', compagnie: '', vol: '', numeroBillet: '', limiteEmission: '', emisLe: '',
  }));
  const service = data.services.find((s) => s.id === f.serviceId);
  const [billet, setBillet] = useState(() => !!(procedure && (procedure.pnr || procedure.limiteEmission || procedure.numeroBillet || isTicket(procedure))));
  const [voyage, setVoyage] = useState(() => !!(procedure && (procedure.dateDepart || procedure.dateRetour || procedure.nbVoyageurs || procedure.annulerAvant)));
  const [fournisseur, setFournisseur] = useState(() => !!(procedure && (hasSupplier(procedure) || serviceHasSupplier(service))));
  const [nombre, setNombre] = useState(1);
  const [occupe, setOccupe] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const accompagnants = (procedure?.voyageurs || []).length;

  const choisirService = (id) => {
    const s = data.services.find((x) => x.id === id);
    setF((x) => ({ ...x, serviceId: id, nom: s?.nom || '', categorie: s?.categorie || '', prix: s?.prixLibre ? '' : s?.prix ?? '', devise: s?.devise || 'DA', fournisseur: x.fournisseur || s?.fournisseurDefaut || '' }));
    if (serviceHasSupplier(s)) setFournisseur(true);
    if (isTicket(s)) setBillet(true);
  };
  const net = Math.max(0, num(f.prix) - num(f.remise));

  const enregistrer = async (e) => {
    e?.preventDefault();
    if (!f.nom) return run(async () => { throw new Error('Choisissez un service dans la liste.'); });
    if (service?.prixLibre && !(num(f.prix) > 0)) return run(async () => { throw new Error('Ce service est à prix libre : indiquez le prix de cette vente.'); });
    setOccupe(true);
    const corps = { ...f, clientId: client.id };
    // Checklist, règlements, accompagnants et visa ont leur propre fenêtre : on ne renvoie pas une copie peut-être périmée.
    for (const k of ['checklist', 'reglementsFournisseur', 'voyageurs', 'visa', 'id', 'createdAt', 'updatedAt', 'createdById']) delete corps[k];
    if (procedure && procedure.annulerAvant !== f.annulerAvant && f.annulerAvant) corps.annulationEtat = '';
    if (procedure) for (const k of Object.keys(corps)) if (JSON.stringify(corps[k]) === JSON.stringify(avant[k]) && k !== 'clientId') delete corps[k];
    const r = await run(async () => {
      if (procedure) return update('procedures', procedure.id, corps, avant);
      let derniere;
      for (let i = 0; i < Math.max(1, Math.min(10, num(nombre))); i++) derniere = await create('procedures', corps);
      return derniere;
    }, procedure ? 'Procédure modifiée' : nombre > 1 ? `${nombre} procédures ajoutées` : 'Procédure ajoutée');
    setOccupe(false);
    if (r) { onSaved?.(r); onClose(); }
  };

  return (
    <Modal wide title={procedure ? 'Modifier la procédure' : 'Ajouter une procédure'} subtitle={`Pour ${fullName(client)}`} onClose={onClose}
      footer={<>
        <span className="a-gauche second">Prix net : <b className="nb" style={{ color: 'var(--encre)' }}>{money(net * (procedure ? 1 : Math.max(1, num(nombre))), f.devise)}</b></span>
        <button type="button" className="bouton" onClick={onClose}>Annuler</button>
        <button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer}>{procedure ? 'Enregistrer' : 'Ajouter'}</button>
      </>}>
      <form onSubmit={enregistrer}>
        <div className="grille-2">
          <Field label="Service" className="sur-tout" hint={service?.details}>
            <select value={f.serviceId || ''} onChange={(e) => choisirService(e.target.value)} disabled={!!procedure}>
              <option value="">Choisir un service…</option>
              {groupes.flatMap((g) => [...new Set(g.services.map((s) => s.categorie || 'Autres'))].map((c) => (
                <optgroup key={`${g.ownerId}-${c}`} label={`${g.label}, ${c}`}>
                  {g.services.filter((s) => (s.categorie || 'Autres') === c).map((s) => <option key={s.id} value={s.id}>{s.nom}, {s.prixLibre ? `prix libre (${s.devise})` : money(s.prix, s.devise)}</option>)}
                </optgroup>
              )))}
            </select>
          </Field>
          <Field label={service?.prixLibre ? 'Prix de la vente' : 'Prix'} hint={service?.prixLibre ? 'Prix libre : tapez le montant de cette vente.' : 'Modifiable pour un cas particulier.'}>
            <input className="nombre" inputMode="decimal" value={f.prix} onChange={set('prix')} />
          </Field>
          <Choix label="Devise" value={f.devise} onChange={(d) => setF((x) => ({ ...x, devise: d }))} options={[['DA', 'Dinars'], ['€', 'Euros']]} />
          <Field label={`Remise (${f.devise})`}><input className="nombre" inputMode="decimal" value={f.remise} onChange={set('remise')} /></Field>
          {!procedure
            ? <Field label="Nombre" hint="Pour ajouter le même service plusieurs fois."><input className="nombre" type="number" min="1" max="10" value={nombre} onChange={(e) => setNombre(e.target.value)} /></Field>
            : <Field label="Statut"><select value={f.statut} onChange={set('statut')}>{[...new Set([...statuts, f.statut].filter(Boolean))].map((s) => <option key={s}>{s}</option>)}</select></Field>}
          {!procedure && <Field label="Statut"><select value={f.statut} onChange={set('statut')}>{statuts.map((s) => <option key={s}>{s}</option>)}</select></Field>}
          <Field label="Destination" hint="Pays ou ville : elle colore le dossier."><input value={f.destination || ''} onChange={set('destination')} list="liste-pays" maxLength={80} placeholder="Paris" /></Field>
          <Field label="Date du rendez-vous" hint="Apparaît dans Ma journée."><input type="date" value={f.dateRdv || ''} onChange={set('dateRdv')} /></Field>
        </div>

        <div className="actions">
          <button type="button" className="bouton petit" aria-pressed={fournisseur} onClick={() => setFournisseur((m) => !m)}>Fournisseur à payer</button>
          <button type="button" className="bouton petit" aria-pressed={billet} onClick={() => setBillet((m) => !m)}>Billet : PNR et émission</button>
          <button type="button" className="bouton petit" aria-pressed={voyage} onClick={() => setVoyage((m) => !m)}>Dates du voyage et annulation</button>
        </div>

        {fournisseur && (
          <div className="bloc grille-2">
            <Field label="Fournisseur" hint="Compagnie, hôtel, assureur, agence partenaire…">
              <input list="liste-fournisseurs" value={f.fournisseur || ''} onChange={set('fournisseur')} placeholder="Air Algérie" />
              <datalist id="liste-fournisseurs">{supplierNames(data).map((n) => <option key={n} value={n} />)}</datalist>
            </Field>
            <Field label={`Coût fournisseur (${f.devise})`} hint={f.coutFournisseur !== '' && f.coutFournisseur != null ? `Marge : ${money(net - num(f.coutFournisseur), f.devise)}` : 'Ce que l\'agence paie pour ce dossier.'}>
              <input className="nombre" inputMode="decimal" value={f.coutFournisseur ?? ''} onChange={set('coutFournisseur')} />
            </Field>
            <Field label="À payer au fournisseur avant le"><input type="date" value={f.fournisseurAvant || ''} onChange={set('fournisseurAvant')} /></Field>
            <p className="second" style={{ alignSelf: 'center' }}>Les règlements au fournisseur s'enregistrent ensuite depuis le dossier ou la page Fournisseurs.</p>
          </div>
        )}
        {billet && (
          <div className="bloc grille-3">
            <Field label="PNR (référence)"><input value={f.pnr || ''} onChange={(e) => setF((x) => ({ ...x, pnr: e.target.value.toUpperCase() }))} placeholder="X7K2LM" maxLength={12} /></Field>
            <Field label="Compagnie">
              <input list="liste-compagnies" value={f.compagnie || ''} onChange={set('compagnie')} placeholder="Air Algérie" />
              <datalist id="liste-compagnies">{[...new Set([...COMPAGNIES, ...data.procedures.map((p) => p.compagnie).filter(Boolean)])].map((n) => <option key={n} value={n} />)}</datalist>
            </Field>
            <Field label="Vol"><input value={f.vol || ''} onChange={set('vol')} placeholder="AH 1006 Alger, Paris" /></Field>
            <Field label="À émettre avant le" className="sur-2" hint="Sinon la réservation saute. Rappel dans Ma journée."><input type="datetime-local" value={f.limiteEmission || ''} onChange={set('limiteEmission')} /></Field>
            <Field label="Émis le"><input type="date" value={f.emisLe || ''} onChange={set('emisLe')} /></Field>
            <Field label="Numéro de billet" className="sur-tout"><input value={f.numeroBillet || ''} onChange={set('numeroBillet')} placeholder="124 2345678901" /></Field>
          </div>
        )}
        {voyage && (
          <div className="bloc grille-2">
            <Field label="Nombre de voyageurs" hint={accompagnants ? `Au moins ${1 + accompagnants} : le client et ses ${accompagnants} accompagnants.` : 'Le client compris.'}>
              <input className="nombre" type="number" min={1 + accompagnants} value={f.nbVoyageurs ?? ''} onChange={set('nbVoyageurs')} />
            </Field>
            <div />
            <Field label="Départ"><input type="date" value={f.dateDepart || ''} onChange={set('dateDepart')} /></Field>
            <Field label="Retour"><input type="date" value={f.dateRetour || ''} onChange={set('dateRetour')} /></Field>
            <Field label="À annuler avant le" hint="Date et heure limites. Rappels 48 h, 24 h et 3 h avant."><input type="datetime-local" value={f.annulerAvant || ''} onChange={set('annulerAvant')} /></Field>
            <Field label="Note d'annulation" hint="Annulation gratuite sur Booking, option du billet…"><input value={f.annulerNote || ''} onChange={set('annulerNote')} /></Field>
            {procedure?.annulationEtat && (
              <p className="sur-tout second">Rappel clos : {procedure.annulationEtat === 'annule' ? 'réservation annulée' : 'réservation gardée'}{procedure.annulationPar ? ` par ${procedure.annulationPar}` : ''}.{' '}
                <button type="button" className="lien" onClick={() => setF((x) => ({ ...x, annulationEtat: '' }))}>Relancer le rappel</button></p>
            )}
          </div>
        )}
        <Field label="Notes"><textarea value={f.notes || ''} onChange={set('notes')} /></Field>
        <datalist id="liste-pays">{PAYS.map((p) => <option key={p} value={p} />)}</datalist>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}
