// Fiche d'un service du catalogue : nom, catégorie, prix (ou prix libre), devise, fournisseur, détails.
// Les documents à fournir se règlent sur la page droite de l'écran Services.
import { useState } from 'react';
import { Modal, Field, Choix, Case } from './ui.jsx';
import { useData, useAction } from '../lib/store.jsx';
import { serviceHasSupplier, supplierNames } from '../lib/calc.js';
import { pluriel } from '../lib/format.js';

const DEVISES = [['DA', 'Dinars (DA)'], ['€', 'Euros (€)']];

export function ServiceForm({ service, ownerId, onClose }) {
  const { data, create, update } = useData();
  const run = useAction();
  const [avant] = useState(service);
  const [f, setF] = useState(() => ({ categorie: '', nom: '', prix: '', devise: 'DA', details: '', actif: true, prixLibre: false, ownerId, checklist: [], ...service }));
  const [occupe, setOccupe] = useState(false);
  const cats = [...new Set(data.services.filter((s) => s.ownerId === f.ownerId).map((s) => s.categorie).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
  const vendus = service ? data.procedures.filter((p) => p.serviceId === service.id).length : 0;
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const enregistrer = async () => {
    if (!f.nom.trim()) return run(async () => { throw new Error('Donnez un nom au service.'); });
    const corps = { ...f, nom: f.nom.trim(), categorie: f.categorie.trim(), prix: f.prixLibre ? '' : f.prix };
    for (const k of ['id', 'createdAt', 'updatedAt', 'createdById']) delete corps[k];
    setOccupe(true);
    const r = await run(() => (service ? update('services', service.id, corps, avant) : create('services', corps)), service ? 'Service modifié' : 'Service ajouté au catalogue');
    setOccupe(false);
    if (r) onClose(r);
  };
  return (
    <Modal wide title={service ? `Modifier : ${service.nom}` : 'Nouveau service'}
      subtitle={service ? (vendus ? `Déjà vendu ${pluriel(vendus, 'fois', 'fois')}. Les clients déjà inscrits gardent leur prix.` : 'Pas encore vendu.') : 'Il apparaîtra dans la liste quand vous ajoutez une procédure ou composez un devis.'}
      onClose={() => onClose()}
      footer={<>
        <button type="button" className="bouton" onClick={() => onClose()}>Annuler</button>
        <button type="button" className="bouton plein" disabled={occupe} onClick={enregistrer}>{service ? 'Enregistrer' : 'Ajouter le service'}</button>
      </>}>
      <div className="grille-2">
        <Field label="Nom du service"><input value={f.nom} onChange={set('nom')} placeholder="Visa Espagne" /></Field>
        <Field label="Catégorie" hint="Une catégorie existante ou une nouvelle.">
          <input list="services-categories" value={f.categorie} onChange={set('categorie')} />
          <datalist id="services-categories">{cats.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field label={`Prix (${f.devise})`} hint={f.prixLibre ? 'Le prix sera tapé à chaque vente.' : undefined}>
          <input className="nombre" inputMode="decimal" value={f.prixLibre ? '' : f.prix} onChange={set('prix')} disabled={f.prixLibre} placeholder={f.prixLibre ? 'Prix libre' : ''} />
        </Field>
        <div className="champ"><span>Prix</span><Case checked={f.prixLibre} onChange={(v) => setF((x) => ({ ...x, prixLibre: v }))}>Prix libre (billet, hôtel…)</Case></div>
      </div>
      <Choix label="Devise" value={f.devise} onChange={(v) => setF((x) => ({ ...x, devise: v }))} options={DEVISES} />
      <div className="grille-2" style={{ marginTop: 12 }}>
        <div className="champ"><span>Vente</span><Case checked={f.actif !== false} onChange={(v) => setF((x) => ({ ...x, actif: v }))}>Proposé à la vente</Case></div>
        <div className="champ"><span>Fournisseur</span><Case checked={serviceHasSupplier(f)} onChange={(v) => setF((x) => ({ ...x, avecFournisseur: v }))}>Un fournisseur est à payer (billet, hôtel, assurance…)</Case></div>
      </div>
      {serviceHasSupplier(f) && (
        <Field label="Fournisseur habituel" hint="Facultatif : prérempli à chaque vente, modifiable.">
          <input list="services-fournisseurs" value={f.fournisseurDefaut || ''} onChange={set('fournisseurDefaut')} placeholder="Air Algérie" />
          <datalist id="services-fournisseurs">{supplierNames(data).map((n) => <option key={n} value={n} />)}</datalist>
        </Field>
      )}
      <Field label="Détails et conditions"><textarea value={f.details || ''} onChange={set('details')} placeholder="50 % au début, 50 % à la réception du visa" /></Field>
    </Modal>
  );
}
