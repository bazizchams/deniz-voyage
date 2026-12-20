import { useEffect, useMemo, useState } from 'react';
import { Search, HandCoins } from 'lucide-react';
import { useData, useView, go } from '../lib/store.jsx';
import { useEnter } from '../lib/motion.jsx';
import { supplierRows, supplierSummary, isAdmin, userName } from '../lib/calc.js';
import { money, fullName, fmtDate, normalize, todayISO, num } from '../lib/format.js';
import { Empty, ICON, Currency } from '../components/ui.jsx';
import { SupplierModal } from '../components/Supplier.jsx';

const Both = ({ v, tone }) => (
  <div className="stack" style={{ alignItems: 'flex-end' }}>
    {(v.DA || !v['€']) && <span className="num strong" style={tone && v.DA ? { color: tone } : undefined}>{money(v.DA, 'DA')}</span>}
    {v['€'] > 0 && <span className="num strong" style={tone ? { color: tone } : undefined}>{money(v['€'], '€')}</span>}
  </div>
);

function dueLabel(j) {
  if (j == null) return <span className="muted">—</span>;
  if (j < 0) return <span className="due late">En retard de {-j} j</span>;
  if (j === 0) return <span className="due late">Aujourd'hui</span>;
  if (j <= 7) return <span className="due soon">Dans {j} j</span>;
  return <span className="due muted">Dans {j} j</span>;
}

export default function Fournisseurs() {
  const { user, scope, data: all } = useData();
  const data = useView();
  const showAgent = isAdmin(user) && scope === 'all' && all.users.length > 1;
  const saved = (() => { try { return JSON.parse(sessionStorage.getItem('deniz.fourn.filtres') || '{}'); } catch { return {}; } })();
  const [q, setQ] = useState(saved.q || '');
  const [vue, setVue] = useState(saved.vue || 'apayer');
  useEffect(() => { sessionStorage.setItem('deniz.fourn.filtres', JSON.stringify({ q, vue })); }, [q, vue]);
  const [modal, setModal] = useState(null);
  const ref = useEnter([]);

  const rows = useMemo(() => supplierRows(data), [data]);
  const summary = useMemo(() => supplierSummary(rows), [rows]);
  const ym = todayISO().slice(0, 7);
  const tot = rows.reduce((s, r) => {
    const d = r.proc.devise === '€' ? '€' : 'DA';
    s.reste[d] += r.t.reste;
    s.mois[d] += (r.proc.reglementsFournisseur || []).filter((x) => x.date?.startsWith(ym)).reduce((a, x) => a + num(x.montant), 0);
    if (r.t.reste > 0) s.ouverts += 1;
    if (r.t.reste > 0 && r.jours != null && r.jours < 0) s.retard += 1;
    return s;
  }, { reste: { DA: 0, '€': 0 }, mois: { DA: 0, '€': 0 }, ouverts: 0, retard: 0 });

  const list = useMemo(() => {
    const n = normalize(q.trim());
    return rows.filter((r) => {
      if (vue === 'apayer' && !(r.t.reste > 0 || (!r.t.cout && r.proc.statut !== 'Annulé'))) return false;
      if (vue === 'payes' && !r.t.solde) return false;
      if (n && !normalize([r.proc.fournisseur, r.proc.nom, fullName(r.client), r.client?.numero].join(' ')).includes(n)) return false;
      return true;
    }).sort((a, b) => (a.jours ?? 9999) - (b.jours ?? 9999) || (b.proc.dateAjout || '').localeCompare(a.proc.dateAjout || ''));
  }, [rows, q, vue]);

  return (
    <div className="page" ref={ref}>
      <div className="page-head" data-enter>
        <div>
          <h1>Fournisseurs</h1>
          <div className="sub">
            {tot.ouverts ? <>Il reste <b className="num" style={{ color: 'var(--danger)' }}>{money(tot.reste.DA, 'DA')}</b>{tot.reste['€'] > 0 && <> et <b className="num" style={{ color: 'var(--danger)' }}>{money(tot.reste['€'], '€')}</b></>} à payer sur {tot.ouverts} dossier{tot.ouverts > 1 ? 's' : ''}{tot.retard ? `, dont ${tot.retard} en retard` : ''}.</> : 'Aucun fournisseur à payer pour l\'instant.'}
          </div>
        </div>
      </div>

      <div className="ledger" data-enter>
        <div><div className="l-label">À payer aux fournisseurs</div><div className="l-value danger num">{money(tot.reste.DA, 'DA')}</div><div className="l-sub">{tot.ouverts} dossier{tot.ouverts > 1 ? 's' : ''} à régler{tot.retard ? `, ${tot.retard} en retard` : ''}</div></div>
        <div><div className="l-label">À payer en euros</div><div className="l-value gold num">{money(tot.reste['€'], '€')}</div><div className="l-sub">{tot.reste['€'] > 0 ? 'billets ou hôtels payés en euros' : 'aucun fournisseur en euros'}</div></div>
        <div><div className="l-label">Payé ce mois-ci</div><div className="l-value num">{money(tot.mois.DA, 'DA')}</div><div className="l-sub">{tot.mois['€'] > 0 ? `et ${money(tot.mois['€'], '€')}` : 'aux fournisseurs'}</div></div>
        <div><div className="l-label">Fournisseurs</div><div className="l-value num">{summary.filter((s) => s.nom !== 'Sans nom').length}</div><div className="l-sub">{rows.length} dossier{rows.length > 1 ? 's' : ''} suivi{rows.length > 1 ? 's' : ''}</div></div>
      </div>

      {rows.length === 0 ? (
        <section className="panel" data-enter>
          <Empty title="Aucun fournisseur enregistré"
            text="Ouvrez la fiche d'un client et cliquez sur « Fournisseur à payer ? » sous sa procédure (billet, hôtel, assurance…) : indiquez le fournisseur, le coût et la date limite. Les règlements que vous lui faites s'enregistrent au même endroit et tout se retrouve ici." />
        </section>
      ) : (
        <div className="page-stack">
          <section className="panel" data-enter>
            <div className="toolbar">
              <div className="search">
                <Search {...ICON} size={17} />
                <input className="input" placeholder="Fournisseur, client, service…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filtrer" />
              </div>
              <div className="seg" role="group" aria-label="Afficher">
                {[['apayer', 'À payer'], ['payes', 'Payés'], ['tous', 'Tous']].map(([k, l]) => <button key={k} aria-pressed={vue === k} onClick={() => setVue(k)}>{l}</button>)}
              </div>
            </div>
            {list.length === 0 ? <Empty title={vue === 'apayer' ? 'Tous les fournisseurs sont payés' : 'Aucun dossier ne correspond'} text={vue === 'apayer' ? 'Rien à régler pour le moment.' : 'Modifiez la recherche ou le filtre.'} /> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Client</th>{showAgent && <th>Agent</th>}<th>Service</th><th>Fournisseur</th><th>À payer avant</th><th className="right">Coût</th><th className="right">Payé</th><th className="right">Reste</th><th /></tr></thead>
                  <tbody>
                    {list.map(({ proc: p, client: c, t, jours }) => (
                      <tr key={p.id} data-row data-id={p.id} className={t.reste > 0 && jours != null && jours < 0 ? 'row-late' : undefined}>
                        <td><button className="link-btn strong" onClick={() => go(`clients/${c?.id}`)}>{fullName(c)}</button><div className="muted small">{c?.numero}</div></td>
                        {showAgent && <td className="muted">{userName(all, c?.ownerId)}</td>}
                        <td><span className="strong">{p.nom}</span> <Currency devise={p.devise} />{p.statut === 'Annulé' && <div className="muted small">Annulé</div>}</td>
                        <td>{p.fournisseur || <span className="muted">À préciser</span>}</td>
                        <td>{t.reste > 0 ? <>{dueLabel(jours)}{p.fournisseurAvant && <div className="muted small">{fmtDate(p.fournisseurAvant)}</div>}</> : <span className="muted">—</span>}</td>
                        <td className="right num">{t.cout ? money(t.cout, p.devise) : <span className="muted">à renseigner</span>}</td>
                        <td className="right num" style={{ color: t.paye ? 'var(--ok)' : undefined }}>{money(t.paye, p.devise)}</td>
                        <td className="right num strong" style={{ color: t.reste > 0 ? 'var(--danger)' : 'var(--muted)' }}>{money(t.reste, p.devise)}</td>
                        <td className="actions-cell">
                          <button className={`btn btn-sm ${t.reste > 0 ? 'btn-gold' : ''}`} onClick={() => setModal(p.id)}><HandCoins {...ICON} size={16} />{t.reste > 0 ? 'Payer' : 'Voir'}</button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel" data-enter>
            <div className="panel-head"><h2>Par fournisseur</h2></div>
            <div className="table-wrap">
              <table className="table">
                <thead><tr><th>Fournisseur</th><th className="right">Dossiers</th><th className="right">Coût total</th><th className="right">Payé</th><th className="right">Reste à payer</th></tr></thead>
                <tbody>
                  {summary.map((s) => (
                    <tr key={s.nom} className="click" data-row tabIndex={0} onClick={() => { setQ(s.nom === 'Sans nom' ? '' : s.nom); setVue('tous'); }}>
                      <td className="strong">{s.nom === 'Sans nom' ? <span className="muted">Fournisseur non précisé</span> : s.nom}</td>
                      <td className="right num">{s.count}</td>
                      <td className="right"><Both v={{ DA: s.DA.cout, '€': s['€'].cout }} /></td>
                      <td className="right"><Both v={{ DA: s.DA.paye, '€': s['€'].paye }} tone="var(--ok)" /></td>
                      <td className="right"><Both v={{ DA: s.DA.reste, '€': s['€'].reste }} tone="var(--danger)" /></td>
                    </tr>
                  ))}
                </tbody>
                {summary.length > 1 && (() => {
                  const sum = summary.reduce((a, s) => { for (const k of ['cout', 'paye', 'reste']) for (const d of ['DA', '€']) a[k][d] += s[d][k]; a.count += s.count; return a; },
                    { count: 0, cout: { DA: 0, '€': 0 }, paye: { DA: 0, '€': 0 }, reste: { DA: 0, '€': 0 } });
                  return (
                    <tfoot>
                      <tr>
                        <td className="strong">Total</td>
                        <td className="right num strong">{sum.count}</td>
                        <td className="right"><Both v={sum.cout} /></td>
                        <td className="right"><Both v={sum.paye} tone="var(--ok)" /></td>
                        <td className="right"><Both v={sum.reste} tone="var(--danger)" /></td>
                      </tr>
                    </tfoot>
                  );
                })()}
              </table>
            </div>
          </section>
        </div>
      )}

      {modal && (() => {
        const p = data.procedures.find((x) => x.id === modal);
        const c = p && data.clients.find((x) => x.id === p.clientId);
        return p && c ? <SupplierModal client={c} procedure={p} onClose={() => setModal(null)} /> : null;
      })()}
    </div>
  );
}
