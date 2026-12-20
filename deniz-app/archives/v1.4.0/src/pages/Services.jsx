import { useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Search } from 'lucide-react';
import { useData, useAction } from '../lib/store.jsx';
import { isAdmin, userName, serviceHasSupplier, supplierNames } from '../lib/calc.js';
import { useEnter } from '../lib/motion.jsx';
import { money, normalize } from '../lib/format.js';
import { Modal, Field, Confirm, Empty, ICON } from '../components/ui.jsx';
import { ChecklistEditor } from '../components/Checklist.jsx';

function ServiceForm({ service, ownerId, onClose }) {
  const { data, create, update } = useData();
  const run = useAction();
  const [f, setF] = useState(() => ({ categorie: '', nom: '', prix: '', devise: 'DA', details: '', actif: true, prixLibre: false, ownerId, checklist: [], ...service }));
  const [busy, setBusy] = useState(false);
  const cats = [...new Set(data.services.filter((s) => s.ownerId === f.ownerId).map((s) => s.categorie).filter(Boolean))];
  const used = service ? data.procedures.filter((p) => p.serviceId === service.id).length : 0;
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const submit = async (e) => {
    e?.preventDefault();
    setBusy(true);
    const r = await run(() => (service ? update('services', service.id, f) : create('services', f)), service ? 'Service modifié' : 'Service ajouté');
    setBusy(false);
    if (r) onClose();
  };
  return (
    <Modal wide title={service ? 'Modifier le service' : 'Nouveau service'}
      subtitle={service && used ? `Déjà vendu ${used} fois. Les clients déjà inscrits gardent leur prix.` : 'Il apparaîtra dans la liste quand vous ajoutez une procédure.'}
      onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Annuler</button><button className="btn btn-primary" disabled={busy} onClick={submit}>{service ? 'Enregistrer' : 'Ajouter le service'}</button></>}>
      <form onSubmit={(e) => e.preventDefault()} className="grid-2">
        <Field label="Nom du service" className="span-2"><input className="input" value={f.nom} onChange={set('nom')} placeholder="Exemple : Visa Espagne" /></Field>
        <Field label="Catégorie" hint="Choisissez une catégorie existante ou tapez-en une nouvelle.">
          <input className="input" list="cats" value={f.categorie} onChange={set('categorie')} />
          <datalist id="cats">{cats.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field label="Prix" hint={f.prixLibre ? 'Le prix sera tapé à chaque vente.' : undefined}>
          <input className="input num" inputMode="decimal" value={f.prixLibre ? '' : f.prix} onChange={set('prix')} disabled={f.prixLibre} placeholder={f.prixLibre ? 'Prix libre' : ''} />
          <label className="check" style={{ marginTop: 6 }}><input type="checkbox" checked={!!f.prixLibre} onChange={(e) => setF((x) => ({ ...x, prixLibre: e.target.checked }))} />Prix libre (billet, hôtel…)</label>
        </Field>
        <Field label="Devise">
          <div className="seg" role="group" aria-label="Devise">
            {['DA', '€'].map((d) => <button type="button" key={d} aria-pressed={f.devise === d} onClick={() => setF((x) => ({ ...x, devise: d }))}>{d === 'DA' ? 'Dinars (DA)' : 'Euros (€)'}</button>)}
          </div>
        </Field>
        <Field label="Proposé à la vente">
          <label className="check"><input type="checkbox" checked={f.actif !== false} onChange={(e) => setF((x) => ({ ...x, actif: e.target.checked }))} />En vente</label>
        </Field>
        <div className="field">
          <span>Fournisseur à payer</span>
          <label className="check"><input type="checkbox" checked={serviceHasSupplier(f)} onChange={(e) => setF((x) => ({ ...x, avecFournisseur: e.target.checked }))} />Ce service a un fournisseur à payer (billet, hôtel, assurance…)</label>
          <em className="hint" style={{ fontStyle: 'normal' }}>La partie Fournisseur s'ouvre toute seule quand on vend ce service.</em>
        </div>
        {serviceHasSupplier(f) && (
          <Field label="Fournisseur habituel" hint="Facultatif : prérempli à chaque vente, modifiable.">
            <input className="input" list="svc-fournisseurs" value={f.fournisseurDefaut || ''} onChange={set('fournisseurDefaut')} placeholder="Exemple : Air Algérie" />
            <datalist id="svc-fournisseurs">{supplierNames(data).map((n) => <option key={n} value={n} />)}</datalist>
          </Field>
        )}
        <div className="span-2 field">
          <span>Documents à fournir (checklist)</span>
          <ChecklistEditor value={f.checklist} onChange={(checklist) => setF((x) => ({ ...x, checklist }))} />
        </div>
        <Field label="Détails / conditions" className="span-2"><textarea className="textarea" value={f.details} onChange={set('details')} placeholder="Exemple : 50 % au début, 50 % à la réception du visa" /></Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

export default function Services() {
  const { data, user, scope, remove, update } = useData();
  const run = useAction();
  const admin = isAdmin(user);
  const [q, setQ] = useState('');
  const [modal, setModal] = useState(null);
  // Catalogues : un par compte qui vend ses propres services.
  const owners = data.users.filter((u) => (u.catalogue || u.id) === u.id && (admin || u.id === user.id || data.services.some((s) => s.ownerId === u.id)));
  const scoped = admin && scope !== 'all' ? data.users.find((u) => u.id === scope)?.catalogue || scope : null;
  const [tab, setTab] = useState(() => scoped || user.catalogue || user.id);
  const catId = tab;
  const canEdit = admin || catId === user.id;
  const usage = useMemo(() => data.procedures.reduce((m, p) => ((m[p.serviceId] = (m[p.serviceId] || 0) + 1), m), {}), [data.procedures]);
  const n = normalize(q);
  const list = data.services.filter((s) => s.ownerId === catId && (!n || normalize(`${s.nom} ${s.categorie} ${s.details}`).includes(n)));
  const sellers = data.users.filter((u) => (u.catalogue || u.id) === catId && u.id !== catId).map((u) => u.nom);
  const cats = [...new Set(list.map((s) => s.categorie || 'Autres'))];
  const ref = useEnter([]);

  return (
    <div className="page" ref={ref}>
      <div className="page-head" data-enter>
        <div>
          <h1>{admin ? 'Services' : catId === user.id ? 'Mes services' : `Services de ${userName(data, catId)}`}</h1>
          <div className="sub">
            {data.services.filter((s) => s.ownerId === catId && s.actif !== false).length} services proposés{sellers.length ? `, vendus aussi par ${sellers.join(', ')}` : ''}. Un changement de prix ne touche pas les clients déjà inscrits.
          </div>
        </div>
        {canEdit && <div className="actions"><button className="btn btn-primary" onClick={() => setModal({ type: 'edit' })}><Plus {...ICON} />Nouveau service</button></div>}
      </div>
      {owners.length > 1 && (
        <div className="tabs" role="tablist" data-enter>
          {owners.map((u) => <button key={u.id} role="tab" aria-selected={tab === u.id} onClick={() => setTab(u.id)}>{u.id === user.id ? 'Mon catalogue' : `Catalogue de ${u.nom}`}</button>)}
        </div>
      )}
      {!canEdit && <div className="note-box" data-enter>Catalogue de {userName(data, catId)} : vous pouvez vendre ces services à vos clients. Seul {userName(data, catId)} (ou l'administrateur) peut les modifier.</div>}
      <section className="panel" data-enter>
        <div className="toolbar">
          <div className="search"><Search {...ICON} size={17} /><input className="input" placeholder="Chercher un service…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher un service" /></div>
        </div>
        {list.length === 0 ? <Empty title={q ? 'Aucun service trouvé' : 'Ce catalogue est vide'} text={!q && canEdit ? 'Ajoutez vos services avec « Nouveau service ». Pour un billet ou un hôtel, cochez « Prix libre ».' : undefined} /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Service</th><th>Détails</th><th className="right">Prix</th><th className="right">Vendus</th><th>État</th><th /></tr></thead>
              <tbody>
                {cats.map((c) => [
                  <tr key={`c-${c}`} className="cat-head"><td colSpan={6}>{c}</td></tr>,
                  ...list.filter((s) => (s.categorie || 'Autres') === c).map((s) => (
                    <tr key={s.id} data-row data-id={s.id} className={`hover-actions${s.actif === false ? ' is-off' : ''}`}>
                      <td className="strong">{s.nom}{(s.checklist || []).length > 0 && <div className="muted small" style={{ fontWeight: 500 }}>{s.checklist.length} document{s.checklist.length > 1 ? 's' : ''} à fournir</div>}</td>
                      <td className="muted small" style={{ maxWidth: 380 }}>{s.details || '—'}</td>
                      <td className="right num strong">{s.prixLibre ? <span className="muted">Prix libre ({s.devise})</span> : money(s.prix, s.devise)}</td>
                      <td className="right num">{usage[s.id] || 0}</td>
                      <td>
                        <button disabled={!canEdit} aria-pressed={s.actif !== false} className={`state-toggle${s.actif === false ? ' off' : ''}`} onClick={() => run(() => update('services', s.id, { actif: s.actif === false }), s.actif === false ? 'Service remis en vente' : 'Service retiré de la vente')}
                          title={s.actif === false ? 'Remettre en vente' : 'Retirer de la vente'}>
                          <i aria-hidden="true" />{s.actif === false ? 'Retiré' : 'En vente'}
                        </button>
                      </td>
                      <td className="actions-cell">{canEdit && <>
                        <button className="icon-btn" aria-label={`Modifier ${s.nom}`} title="Modifier" onClick={() => setModal({ type: 'edit', service: s })}><Pencil {...ICON} /></button>
                        <button className="icon-btn danger" aria-label={`Supprimer ${s.nom}`} title="Supprimer" onClick={() => setModal({ type: 'delete', service: s })}><Trash2 {...ICON} /></button>
                      </>}</td>
                    </tr>
                  )),
                ])}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {modal?.type === 'edit' && <ServiceForm service={modal.service} ownerId={catId} onClose={() => setModal(null)} />}
      {modal?.type === 'delete' && (usage[modal.service.id] ? (
        <Confirm title={`Retirer « ${modal.service.nom} » de la vente ?`} danger={false} confirmLabel="Retirer de la vente"
          text={`Ce service a déjà été vendu ${usage[modal.service.id]} fois : il reste dans les fiches clients mais n'apparaîtra plus dans la liste.`}
          onClose={() => setModal(null)} onConfirm={() => run(() => update('services', modal.service.id, { actif: false }), 'Service retiré de la vente')} />
      ) : (
        <Confirm title={`Supprimer « ${modal.service.nom} » ?`} text="Ce service n'a jamais été vendu. Il disparaîtra du catalogue."
          onClose={() => setModal(null)} onConfirm={() => run(() => remove('services', modal.service.id), 'Service supprimé')} />
      ))}
    </div>
  );
}

