import { useMemo, useState } from 'react';
import { Banknote, Pencil, Trash2, ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import { useData, useView, useAction } from '../lib/store.jsx';
import { useEnter, CountUp } from '../lib/motion.jsx';
import { caisse, isAdmin, userName } from '../lib/calc.js';
import { money, fmtDate, todayISO, num } from '../lib/format.js';
import { Modal, Field, Confirm, Empty, ICON, Avatar } from '../components/ui.jsx';
import { MODES } from '../components/forms.jsx';

const MOTIFS = ['Avance sur salaire', 'Salaire', 'Dépense personnelle', 'Transport', 'Repas', 'Achat pour l\'agence'];
const monthLabel = (ym) => { const [y, m] = ym.split('-').map(Number); const s = new Date(y, m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }); return s.charAt(0).toUpperCase() + s.slice(1); };
const shiftMonth = (ym, n) => { const [y, m] = ym.split('-').map(Number); const d = new Date(y, m - 1 + n, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };

// Saisir l'argent qu'on prend pour soi dans la caisse.
function RetraitForm({ retrait, onClose }) {
  const { data, user, scope, create, update } = useData();
  const run = useAction();
  const admin = isAdmin(user);
  const [f, setF] = useState(() => retrait ? { ...retrait } : {
    userId: admin && scope && scope !== 'all' ? scope : user.id, montant: '', devise: 'DA', date: todayISO(), mode: 'Espèces', note: '',
  });
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const submit = async (e) => {
    e?.preventDefault();
    if (!(num(f.montant) > 0)) return run(async () => { throw new Error('Indiquez le montant pris dans la caisse.'); });
    setBusy(true);
    const r = await run(() => (retrait ? update('retraits', retrait.id, f) : create('retraits', f)), retrait ? 'Retrait modifié' : `Retrait de ${money(num(f.montant), f.devise)} noté`);
    setBusy(false);
    if (r) onClose();
  };
  return (
    <Modal
      title={retrait ? 'Modifier le retrait' : 'Argent pris dans la caisse'}
      subtitle="Avance, salaire, dépense personnelle : chacun note ce qu'il prend pour lui."
      onClose={onClose}
      footer={<>
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn btn-gold" disabled={busy} onClick={submit} title="Ctrl+Entrée">{retrait ? 'Enregistrer' : 'Noter le retrait'}</button>
      </>}
    >
      <form onSubmit={submit} className="grid-2">
        {admin ? (
          <Field label="Pris par" className="span-2">
            <select className="select" value={f.userId} onChange={set('userId')}>
              {data.users.filter((u) => u.actif !== false || u.id === f.userId).map((u) => <option key={u.id} value={u.id}>{u.id === user.id ? `${u.nom} (moi)` : u.nom}</option>)}
            </select>
          </Field>
        ) : <div className="span-2 muted small">Pris par <b>{user.nom}</b></div>}
        <Field label="Montant">
          <input className="input num amount-input" inputMode="decimal" value={f.montant} onChange={set('montant')} data-autofocus="select" />
        </Field>
        <Field label="Devise">
          <div className="seg" role="group" aria-label="Devise">
            {['DA', '€'].map((d) => <button type="button" key={d} aria-pressed={f.devise === d} onClick={() => setF((x) => ({ ...x, devise: d }))}>{d === 'DA' ? 'Dinars (DA)' : 'Euros (€)'}</button>)}
          </div>
        </Field>
        <Field label="Date"><input className="input" type="date" value={f.date} onChange={set('date')} /></Field>
        <Field label="Sorti de">
          <select className="select" value={f.mode} onChange={set('mode')}>{MODES.map((m) => <option key={m}>{m}</option>)}</select>
        </Field>
        <Field label="Pour quoi" className="span-2" hint="Facultatif, mais utile pour faire les comptes en fin de mois.">
          <input className="input" list="motifs" value={f.note} onChange={set('note')} placeholder="Exemple : avance sur salaire" />
          <datalist id="motifs">{MOTIFS.map((m) => <option key={m} value={m} />)}</datalist>
        </Field>
        <button type="submit" hidden />
      </form>
    </Modal>
  );
}

const Both = ({ v, sign = '' }) => (
  <>
    {money(v.DA, 'DA')}
    {v['€'] ? <span className="l-eur">{sign}{money(v['€'], '€')}</span> : null}
  </>
);

export default function Caisse() {
  const { user, scope, data: all, remove } = useData();
  const data = useView();
  const run = useAction();
  const admin = isAdmin(user);
  const [ym, setYm] = useState(todayISO().slice(0, 7));
  const [modal, setModal] = useState(null);
  const ref = useEnter([]);
  const c = useMemo(() => caisse(data, ym), [data, ym]);
  const retraits = (data.retraits || []).filter((x) => x.date?.startsWith(ym)).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  const showWho = admin && scope === 'all';
  const people = Object.entries(c.parUser).sort((a, b) => (b[1].DA + b[1]['€'] * 250) - (a[1].DA + a[1]['€'] * 250));
  const modes = Object.entries(c.parMode).sort((a, b) => b[1].DA - a[1].DA);
  const isCurrent = ym === todayISO().slice(0, 7);

  return (
    <div className="page" ref={ref}>
      <div className="page-head" data-enter>
        <div>
          <h1>Caisse</h1>
          <div className="sub">{admin && scope === 'all' ? 'Toute l\'agence' : admin ? `Vue de ${userName(all, scope)}` : 'Vos encaissements et l\'argent que vous avez pris'}, {monthLabel(ym).toLowerCase()}.</div>
        </div>
        <div className="actions">
          <div className="month-nav" role="group" aria-label="Mois">
            <button className="icon-btn" onClick={() => setYm((m) => shiftMonth(m, -1))} aria-label="Mois précédent"><ChevronLeft {...ICON} /></button>
            <b>{monthLabel(ym)}</b>
            <button className="icon-btn" onClick={() => setYm((m) => shiftMonth(m, 1))} disabled={isCurrent} aria-label="Mois suivant"><ChevronRight {...ICON} /></button>
          </div>
          <button className="btn btn-gold" onClick={() => setModal({ type: 'add' })}><Banknote {...ICON} />J'ai pris de l'argent</button>
        </div>
      </div>

      <div className="ledger ticket-edge" data-enter>
        <div><div className="l-label">Encaissé</div><div className="l-value num"><CountUp value={c.encaisse.DA} format={(v) => money(v, 'DA')} /></div><div className="l-sub">{c.encaisse['€'] ? `et ${money(c.encaisse['€'], '€')}, ` : ''}versements des clients</div></div>
        <div className={c.fournisseurs.DA || c.fournisseurs['€'] ? '' : 'is-zero'}><div className="l-label">Payé aux fournisseurs</div><div className="l-value num">− <CountUp value={c.fournisseurs.DA} format={(v) => money(v, 'DA')} /></div><div className="l-sub">{c.fournisseurs['€'] ? `et ${money(c.fournisseurs['€'], '€')}` : 'billets, hôtels…'}</div></div>
        <div className={c.retraits.DA || c.retraits['€'] ? '' : 'is-zero'}><div className="l-label">Pris dans la caisse</div><div className="l-value num gold">− <CountUp value={c.retraits.DA} format={(v) => money(v, 'DA')} /></div><div className="l-sub">{c.retraits['€'] ? `et ${money(c.retraits['€'], '€')}, ` : ''}{retraits.length} retrait{retraits.length > 1 ? 's' : ''}</div></div>
        <div><div className="l-label">Reste théorique</div><div className={`l-value num ${c.solde.DA < 0 ? 'danger' : ''}`}><CountUp value={c.solde.DA} format={(v) => money(v, 'DA')} /></div><div className="l-sub">{c.solde['€'] ? `et ${money(c.solde['€'], '€')}` : 'encaissé − fournisseurs − retraits'}</div></div>
      </div>

      <div className="dash">
        <div className="dash-col">
          <section className="panel" data-enter>
            <div className="panel-head">
              <h2>Argent pris dans la caisse</h2><span className="badge plain">{retraits.length}</span>
              <div className="actions"><button className="btn btn-sm" onClick={() => setModal({ type: 'add' })}><Plus {...ICON} size={16} />Noter un retrait</button></div>
            </div>
            {retraits.length === 0 ? (
              <Empty title="Aucun retrait ce mois-ci" text="Quand vous prenez de l'argent dans la caisse pour vous (avance, salaire, dépense), notez-le ici : les comptes du soir tomberont juste." />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Date</th>{showWho && <th>Pris par</th>}<th>Pour quoi</th><th>Sorti de</th><th className="right">Montant</th><th /></tr></thead>
                  <tbody>
                    {retraits.map((x) => (
                      <tr key={x.id} data-row data-id={x.id}>
                        <td className="num">{fmtDate(x.date)}</td>
                        {showWho && <td><span className="who-cell"><Avatar name={userName(all, x.userId)} size={26} />{userName(all, x.userId)}</span></td>}
                        <td>{x.note || <span className="muted">—</span>}{x.createdBy && x.createdBy !== userName(all, x.userId) && <div className="muted small">noté par {x.createdBy}</div>}</td>
                        <td className="muted">{x.mode}</td>
                        <td className="right num strong">{money(x.montant, x.devise)}</td>
                        <td className="actions-cell">
                          <button className="icon-btn" aria-label="Modifier ce retrait" title="Modifier" onClick={() => setModal({ type: 'edit', retrait: x })}><Pencil {...ICON} /></button>
                          <button className="icon-btn danger" aria-label="Supprimer ce retrait" title="Supprimer" onClick={() => setModal({ type: 'del', retrait: x })}><Trash2 {...ICON} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <div className="dash-col">
          {showWho && (
            <section className="panel" data-enter>
              <div className="panel-head"><h2>Par personne</h2><span className="muted small">{monthLabel(ym)}</span></div>
              {people.length === 0 ? <Empty title="Personne n'a rien pris ce mois-ci" /> : (
                <ul className="people-list">
                  {people.map(([uid, v]) => (
                    <li key={uid}>
                      <Avatar name={userName(all, uid)} />
                      <span className="strong">{userName(all, uid) || 'Compte supprimé'}</span>
                      <span className="num strong" style={{ marginLeft: 'auto' }}><Both v={v} sign=" + " /></span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}
          <section className="panel" data-enter>
            <div className="panel-head"><h2>Encaissé par mode</h2></div>
            {modes.length === 0 ? <Empty title="Aucun versement ce mois-ci" /> : (
              <table className="table">
                <tbody>
                  {modes.map(([m, v]) => (
                    <tr key={m}><td className="strong">{m}</td><td className="right num"><Both v={v} sign=" + " /></td></tr>
                  ))}
                </tbody>
              </table>
            )}
            <p className="muted small" style={{ margin: 0, padding: '10px 20px 16px' }}>
              Le reste théorique ne compte que ce qui est noté dans l'application : versements des clients, règlements aux fournisseurs et retraits. Un agent peut corriger un retrait pendant 24 h, ensuite seul l'administrateur le peut.
            </p>
          </section>
        </div>
      </div>

      {modal?.type === 'add' && <RetraitForm onClose={() => setModal(null)} />}
      {modal?.type === 'edit' && <RetraitForm retrait={modal.retrait} onClose={() => setModal(null)} />}
      {modal?.type === 'del' && (
        <Confirm title="Supprimer ce retrait ?" text={`${money(modal.retrait.montant, modal.retrait.devise)} du ${fmtDate(modal.retrait.date)}${modal.retrait.note ? ` (${modal.retrait.note})` : ''}. La suppression est notée dans le journal.`}
          onClose={() => setModal(null)} onConfirm={() => run(() => remove('retraits', modal.retrait.id), 'Retrait supprimé')} />
      )}
    </div>
  );
}
