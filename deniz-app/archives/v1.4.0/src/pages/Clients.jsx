import { useEffect, useMemo, useState } from 'react';
import { Search, Download, UserPlus, Wallet } from 'lucide-react';
import { useData, useView, go } from '../lib/store.jsx';
import { useEnter } from '../lib/motion.jsx';
import { clientTotals, payState, globalStats, isAdmin, userName, passportInfo, phoneMatches } from '../lib/calc.js';
import { money, fullName, fmtDate, normalize } from '../lib/format.js';
import { exportUrl } from '../lib/api.js';
import { PayBadge, Totals, Empty, ICON, Avatar } from '../components/ui.jsx';
import { ClientForm, PaymentForm } from '../components/forms.jsx';

const SORTS = {
  recent: (a, b) => (b.c.dateInscription || '').localeCompare(a.c.dateInscription || '') || b.c.numero.localeCompare(a.c.numero),
  nom: (a, b) => fullName(a.c).localeCompare(fullName(b.c), 'fr'),
  reste: (a, b) => (b.t.DA.reste + b.t['€'].reste * 250) - (a.t.DA.reste + a.t['€'].reste * 250),
};

export default function Clients() {
  const { user, scope, data: all } = useData();
  const data = useView();
  const showAgent = isAdmin(user) && scope === 'all' && all.users.length > 1;
  // Les filtres restent en place quand on revient d'une fiche client.
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem('deniz.clients.filtres') || '{}'); } catch { return {}; } })();
  const [q, setQ] = useState(saved.q || '');
  const [pay, setPay] = useState(saved.pay || 'tous');
  const [svc, setSvc] = useState(saved.svc || '');
  const [statut, setStatut] = useState(saved.statut || '');
  const [sort, setSort] = useState(saved.sort || 'recent');
  const [adding, setAdding] = useState(false);
  const [encaisser, setEncaisser] = useState(null);
  useEffect(() => { sessionStorage.setItem('deniz.clients.filtres', JSON.stringify({ q, pay, svc, statut, sort })); }, [q, pay, svc, statut, sort]);

  const rows = useMemo(() => data.clients.map((c) => {
    const t = clientTotals(c.id, data);
    const procs = data.procedures.filter((p) => p.clientId === c.id);
    return { c, t, procs, state: payState(t) };
  }), [data]);

  const filtered = useMemo(() => {
    const n = normalize(q.trim());
    const digits = q.replace(/\D/g, '');
    return rows.filter(({ c, procs, state }) => {
      if (n) {
        const hay = normalize([c.nom, c.prenom, `${c.prenom} ${c.nom}`, c.email, c.numero, c.passeport, c.ville, c.paysVise].join(' '));
        if (!hay.includes(n) && !(digits.length >= 3 && phoneMatches(c, q))) return false;
      }
      if (pay === 'reste' && !(state === 'Partiel' || state === 'Non payé')) return false;
      if (pay === 'solde' && state !== 'Soldé') return false;
      if (svc && !procs.some((p) => p.nom === svc)) return false;
      if (statut && !procs.some((p) => p.statut === statut)) return false;
      return true;
    }).sort(SORTS[sort]);
  }, [rows, q, pay, svc, statut, sort]);

  const s = globalStats(data);
  const svcNames = [...new Set(data.procedures.map((p) => p.nom))].sort((a, b) => a.localeCompare(b, 'fr'));
  const ref = useEnter([]);

  return (
    <div className="page" ref={ref}>
      <div className="page-head" data-enter>
        <div>
          <h1>Clients</h1>
          <div className="sub">
            {data.clients.length} client{data.clients.length > 1 ? 's' : ''}
            {(s.DA.reste > 0 || s['€'].reste > 0) && <>, il reste <b className="num" style={{ color: 'var(--danger)' }}>{money(s.DA.reste, 'DA')}</b>{s['€'].reste > 0 && <> et <b className="num" style={{ color: 'var(--danger)' }}>{money(s['€'].reste, '€')}</b></>} à encaisser</>}
          </div>
        </div>
        <div className="actions">
          <a className="btn" href={exportUrl()} download><Download {...ICON} />Exporter en Excel</a>
        </div>
      </div>

      <section className="panel" data-enter>
        <div className="toolbar">
          <div className="search">
            <Search {...ICON} size={17} />
            <input className="input" placeholder="Nom, téléphone, email, passeport, ville…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filtrer les clients" />
          </div>
          <div className="seg" role="group" aria-label="Paiement">
            {[['tous', 'Tous'], ['reste', 'Reste à payer'], ['solde', 'Soldés']].map(([k, l]) => <button key={k} aria-pressed={pay === k} onClick={() => setPay(k)}>{l}</button>)}
          </div>
          <select className="select" style={{ width: 230 }} value={svc} onChange={(e) => setSvc(e.target.value)} aria-label="Filtrer par procédure">
            <option value="">Toutes les procédures</option>
            {svcNames.map((n) => <option key={n}>{n}</option>)}
          </select>
          <select className="select" style={{ width: 190 }} value={statut} onChange={(e) => setStatut(e.target.value)} aria-label="Filtrer par statut">
            <option value="">Tous les statuts</option>
            {[...new Set(Object.values(all.settings.statutsParCatalogue || {}).flat().concat(all.settings.statuts || []))].map((n) => <option key={n}>{n}</option>)}
          </select>
          <select className="select" style={{ width: 190, marginLeft: 'auto' }} value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Trier">
            <option value="recent">Plus récents d'abord</option>
            <option value="nom">Par nom (A → Z)</option>
            <option value="reste">Plus gros reste à payer</option>
          </select>
        </div>

        {data.clients.length === 0 ? (
          <Empty title="Aucun client pour l'instant" text="Ajoutez votre premier client pour suivre ses procédures et ses paiements."
            action={<button className="btn btn-primary" onClick={() => setAdding(true)}><UserPlus {...ICON} />Ajouter un client</button>} />
        ) : filtered.length === 0 ? (
          <Empty title="Aucun client ne correspond" text="Modifiez la recherche ou les filtres." />
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Client</th>{showAgent && <th>Agent</th>}<th>Téléphone</th><th>Procédures</th>
                  <th className="right">Total</th><th className="right">Payé</th><th className="right">Reste</th><th>Paiement</th><th>Inscrit le</th><th />
                </tr>
              </thead>
              <tbody>
                {filtered.map(({ c, t, procs, state }) => {
                  const counts = procs.reduce((m, p) => ((m[p.nom] = (m[p.nom] || 0) + 1), m), {});
                  return (
                    <tr key={c.id} className="click" data-row data-id={c.id} tabIndex={0} onClick={() => go(`clients/${c.id}`)} onKeyDown={(e) => e.key === 'Enter' && go(`clients/${c.id}`)}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <Avatar name={fullName(c)} />
                          <div className="stack"><span className="strong">{fullName(c)} <span className="muted small" style={{ fontWeight: 600 }}>{c.numero}</span>{(() => { const pi = passportInfo(c); return pi && pi.state !== 'ok' ? <span className={`badge plain ${pi.state === 'bientot' ? 'b-warn' : 'b-danger'}`} style={{ marginLeft: 6 }} title={pi.label}>Passeport {{ bientot: 'bientôt', refuse: 'non accepté', expire: 'expiré' }[pi.state]}</span> : null; })()}</span>{c.email && <span className="muted small">{c.email}</span>}</div>
                        </div>
                      </td>
                      {showAgent && <td className="muted">{userName(all, c.ownerId)}</td>}
                      <td className="num">{c.telephone}</td>
                      <td style={{ maxWidth: 320 }}>
                        {Object.entries(counts).slice(0, 3).map(([n, k]) => <span key={n} className="chip" title={n}>{n}{k > 1 ? ` ×${k}` : ''}</span>)}
                        {Object.keys(counts).length > 3 && <span className="chip muted">+{Object.keys(counts).length - 3}</span>}
                        {procs.length === 0 && <span className="muted small">Aucune</span>}
                      </td>
                      <td className="right"><Totals totals={t} field="du" /></td>
                      <td className="right"><Totals totals={t} field="paye" /></td>
                      <td className="right"><Totals totals={t} field="reste" tone={state === 'Soldé' ? undefined : 'var(--danger)'} /></td>
                      <td>{procs.length ? <PayBadge state={state} /> : <span className="muted small">—</span>}</td>
                      <td className="muted num">{fmtDate(c.dateInscription)}</td>
                      <td className="actions-cell">
                        {state !== 'Soldé' && procs.length > 0 && (
                          <button className="icon-btn row-action" onClick={(e) => { e.stopPropagation(); setEncaisser(c); }} title="Encaisser (enregistrer un versement)" aria-label={`Encaisser pour ${fullName(c)}`}><Wallet {...ICON} /></button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {adding && <ClientForm onClose={() => setAdding(false)} onSaved={(c) => go(`clients/${c.id}`)} />}
      {encaisser && <PaymentForm client={encaisser} onClose={() => setEncaisser(null)} />}
    </div>
  );
}
