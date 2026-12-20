import { useMemo, useState } from 'react';
import { CalendarClock, FileWarning, Wallet, IdCard, HandCoins, Ticket, MessageCircle, Check, ShieldAlert, TrendingUp, TrendingDown } from 'lucide-react';
import { useData, useView, useAction, go } from '../lib/store.jsx';
import { WhatsAppModal } from '../components/WhatsApp.jsx';
import { PaymentForm } from '../components/forms.jsx';
import { CancellationBanner, useMinute } from '../components/Alerts.jsx';
import { useEnter, CountUp } from '../lib/motion.jsx';
import { relances, globalStats, monthlyCash, byService, procTotals, isAdmin, scopeData, userName, passportAlerts, supplierAlerts, emissions, controles, countdown, fmtDeadline } from '../lib/calc.js';
import { money, amount, fullName, fmtDate, todayISO, monthLabel } from '../lib/format.js';
import { Avatar, Empty, ICON, STATUS_COLORS } from '../components/ui.jsx';

const greet = () => (new Date().getHours() < 18 ? 'Bonjour' : 'Bonsoir');
const longDate = () => { const s = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); return s.charAt(0).toUpperCase() + s.slice(1); };
const short = (n) => (n >= 1e6 ? `${amount(n / 1e6)} M` : n >= 1e4 ? `${amount(Math.round(n / 1000))} k` : amount(n));

const plusDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const TAB_EMPTY = {
  impayes: 'Tous les clients ont payé récemment ou sont soldés.',
  rdv: 'Aucun rendez-vous prévu dans les 7 prochains jours.',
  bloques: 'Aucun dossier bloqué pour un document manquant.',
  passeports: 'Aucun passeport proche de la limite des 6 mois.',
  fournisseurs: 'Aucun fournisseur à payer dans les 7 prochains jours.',
  billets: 'Aucun billet à émettre dans les 7 prochains jours.',
};
const WA_MODELE = { impayes: 'impaye', rdv: 'rdv', bloques: 'documents', passeports: 'passeport' };

function Relances({ r }) {
  const { update } = useData();
  const run = useAction();
  const now = useMinute();
  const [modal, setModal] = useState(null);
  const [showAll, setShowAll] = useState(false);
  const first = r.passeports.some((x) => x.info.state !== 'bientot') ? 'passeports'
    : r.billets.some((x) => x.heures <= 24) ? 'billets'
      : r.fournisseurs.some((x) => x.jours <= 0) ? 'fournisseurs'
        : ['impayes', 'rdv', 'bloques', 'billets', 'fournisseurs', 'passeports'].find((k) => r[k].length) || 'impayes';
  const [tab, setTab] = useState(first);
  const tabs = [
    ['impayes', `Impayés depuis ${r.delai} j.`, r.impayes.length, 'b-danger', Wallet],
    ['rdv', 'Rendez-vous sous 7 j.', r.rdv.length, 'b-sea', CalendarClock],
    ['bloques', 'Documents manquants', r.bloques.length, 'b-warn', FileWarning],
    ['billets', 'Billets à émettre', r.billets.length, 'b-danger', Ticket],
    ['fournisseurs', 'Fournisseurs à payer', r.fournisseurs.length, 'b-warn', HandCoins],
    ['passeports', 'Passeports', r.passeports.length, 'b-danger', IdCard],
  ];
  const items = r[tab];
  const total = tabs.reduce((s, x) => s + x[2], 0);
  const stop = (e) => e.stopPropagation();
  return (
    <section className="panel" data-enter>
      <div className="panel-head">
        <h2>À relancer</h2>
        <span className="muted small">{total ? `${total} au total` : 'rien en attente'}</span>
      </div>
      <div className="relance-tabs" role="tablist">
        {tabs.map(([k, label, n, tone, Icon]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`pill ${tab === k ? tone : ''}${n === 0 ? ' is-zero' : ''}`} onClick={() => { setTab(k); setShowAll(false); }}>
            <Icon {...ICON} size={15} />{label}{n > 0 && <b>{n}</b>}
          </button>
        ))}
      </div>
      {items.length === 0 ? (
        <Empty title="Rien à relancer ici" text={TAB_EMPTY[tab]} />
      ) : (
        <ul className="relance-list">
          {(showAll ? items : items.slice(0, 8)).map((it) => {
            const c = it.client;
            const key = tab === 'impayes' || tab === 'passeports' ? c?.id : it.proc.id;
            return (
              <li key={key} data-row data-id={key} tabIndex={0} onClick={() => go(`clients/${c?.id}`)} onKeyDown={(e) => e.key === 'Enter' && e.target === e.currentTarget && go(`clients/${c?.id}`)}>
                <Avatar name={fullName(c)} />
                <div style={{ minWidth: 0 }}>
                  <div className="who">{fullName(c)}</div>
                  <div className="what">
                    {tab === 'impayes' && (it.aVerse ? `Dernier versement il y a ${it.jours} jours` : `Aucun versement depuis ${it.jours} jours`)}
                    {tab === 'impayes' && it.contact && ` · relancé le ${fmtDate(it.contact)}`}
                    {tab === 'rdv' && `${it.proc.nom} · ${fmtDate(it.proc.dateRdv)}`}
                    {tab === 'bloques' && it.proc.nom}
                    {tab === 'passeports' && it.info.label}
                    {tab === 'fournisseurs' && `${it.proc.nom}${it.proc.fournisseur ? ` · ${it.proc.fournisseur}` : ''} · avant le ${fmtDate(it.proc.fournisseurAvant)}`}
                    {tab === 'billets' && `${[it.proc.pnr && `PNR ${it.proc.pnr}`, it.proc.compagnie].filter(Boolean).join(' · ') || it.proc.nom} · avant le ${fmtDeadline(it.date)}`}
                  </div>
                </div>
                <div className="end">
                  {tab === 'impayes' && (
                    <>
                      {it.totals.DA.reste > 0 && <div className="num owe">{money(it.totals.DA.reste, 'DA')}</div>}
                      {it.totals['€'].reste > 0 && <div className="num owe">{money(it.totals['€'].reste, '€')}</div>}
                    </>
                  )}
                  {tab === 'rdv' && <span className="badge b-sea">{it.jours === 0 ? "Aujourd'hui" : it.jours === 1 ? 'Demain' : `Dans ${it.jours} jours`}</span>}
                  {tab === 'bloques' && <span className="badge b-warn">Depuis {Math.max(0, it.jours)} jour{Math.max(0, it.jours) > 1 ? 's' : ''}</span>}
                  {tab === 'fournisseurs' && (
                    <>
                      <div className="num owe">{money(it.t.reste, it.proc.devise)}</div>
                      <span className={`badge ${it.jours <= 2 ? 'b-danger' : 'b-warn'}`}>{it.jours < 0 ? `En retard de ${-it.jours} j` : it.jours === 0 ? "Aujourd'hui" : `Dans ${it.jours} j`}</span>
                    </>
                  )}
                  {tab === 'billets' && <span className={`badge ${it.heures <= 24 ? 'b-danger' : 'b-warn'}`}>{it.heures < 0 ? 'Dépassée' : countdown(it.heures)}</span>}
                  {tab === 'passeports' && <span className={`badge ${it.info.state === 'bientot' ? 'b-warn' : 'b-danger'}`}>{{ bientot: 'Bientôt', refuse: 'Non accepté', expire: 'Expiré' }[it.info.state]}</span>}
                </div>
                <div className="row-actions" onClick={stop} onKeyDown={stop}>
                  {WA_MODELE[tab] && (c?.telephone || c?.whatsapp) && (
                    <button className="icon-btn wa" title="Message WhatsApp" aria-label={`Message WhatsApp à ${fullName(c)}`} onClick={() => setModal({ type: 'wa', client: c, modele: WA_MODELE[tab] })}><MessageCircle {...ICON} /></button>
                  )}
                  {tab === 'impayes' && (
                    <>
                      <button className="icon-btn" title="Encaisser" aria-label={`Encaisser pour ${fullName(c)}`} onClick={() => setModal({ type: 'pay', client: c })}><Wallet {...ICON} /></button>
                      <button className="btn btn-sm" title="Noter « relancé » : le client revient dans la liste dans 3 jours"
                        onClick={() => run(() => update('clients', c.id, { dernierContact: todayISO(), relanceApres: plusDays(3) }), `${fullName(c)} relancé, de retour dans 3 jours`)}><Check {...ICON} size={14} />Relancé</button>
                    </>
                  )}
                  {tab === 'billets' && <button className="btn btn-sm" onClick={() => run(() => update('procedures', it.proc.id, { emisLe: todayISO() }), 'Billet marqué émis')}><Check {...ICON} size={14} />Émis</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {items.length > 8 && (
        <div className="relance-more"><button className="btn btn-sm btn-ghost" onClick={() => setShowAll((s) => !s)}>{showAll ? 'Afficher moins' : `Voir les ${items.length} dossiers`}</button></div>
      )}
      {modal?.type === 'wa' && <WhatsAppModal client={modal.client} modeleId={modal.modele} relance onClose={() => setModal(null)} />}
      {modal?.type === 'pay' && <PaymentForm client={modal.client} onClose={() => setModal(null)} />}
      {void now}
    </section>
  );
}

// Contrôles automatiques : ce qui cloche dans les chiffres (administrateur).
function Controles({ list }) {
  const [open, setOpen] = useState(false);
  if (!list.length) return null;
  return (
    <section className="panel controls" data-enter>
      <div className="panel-head">
        <ShieldAlert {...ICON} className="warn-ink" />
        <h2>Contrôles</h2>
        <span className="muted small">{list.length} point{list.length > 1 ? 's' : ''} à vérifier</span>
        <div className="actions"><button className="btn btn-sm btn-ghost" onClick={() => setOpen((o) => !o)}>{open ? 'Masquer' : 'Voir'}</button></div>
      </div>
      {open && (
        <ul className="control-list">
          {list.map((x, i) => <li key={i} className={x.tone}><a href={`#/${x.link}`}>{x.text}</a></li>)}
        </ul>
      )}
    </section>
  );
}
// Comparaison des comptes, visible seulement par l'administrateur en vue « Toute l'agence ».
function TeamTable({ all }) {
  const { setScope } = useData();
  const ym = todayISO().slice(0, 7);
  const rows = all.users.filter((u) => u.actif !== false || all.clients.some((c) => c.ownerId === u.id)).map((u) => {
    const d = scopeData(all, u.id);
    const s = globalStats(d);
    const mois = { DA: 0, '€': 0 };
    d.paiements.filter((v) => v.date?.startsWith(ym)).forEach((v) => { mois[v.devise === '€' ? '€' : 'DA'] += Number(v.montant) || 0; });
    const enCours = d.procedures.filter((p) => !['Terminé', 'Annulé', 'Refusé', 'Accepté'].includes(p.statut)).length;
    const marge = (s.DA.marge || 0);
    return { u, clients: d.clients.length, enCours, mois, s, marge, hasMarge: !!(s.DA.avecCout || s['€'].avecCout), margeEur: s['€'].marge || 0 };
  });
  return (
    <section className="panel" data-enter>
      <div className="panel-head"><h2>Par agent</h2><span className="muted small">Cliquez sur un nom pour voir exactement ce qu'il voit.</span></div>
      <div className="table-wrap">
        <table className="table">
          <thead><tr><th>Agent</th><th className="right">Clients</th><th className="right">Dossiers en cours</th><th className="right">Encaissé ce mois-ci</th><th className="right">Reste à encaisser</th><th className="right">Marge</th></tr></thead>
          <tbody>
            {rows.map((x) => (
              <tr key={x.u.id} className="click" data-row tabIndex={0} onClick={() => setScope(x.u.id)} onKeyDown={(e) => e.key === 'Enter' && setScope(x.u.id)}>
                <td><div style={{ display: 'flex', alignItems: 'center', gap: 10 }}><Avatar name={x.u.nom} /><span className="strong">{x.u.nom}</span><span className="muted small">{x.u.role === 'admin' ? 'admin' : x.u.catalogue !== x.u.id ? `services de ${userName(all, x.u.catalogue)}` : 'son catalogue'}</span></div></td>
                <td className="right num">{x.clients}</td>
                <td className="right num">{x.enCours}</td>
                <td className="right num strong"><div className="totals-line"><span>{money(x.mois.DA, 'DA')}</span>{x.mois['€'] > 0 && <span>{money(x.mois['€'], '€')}</span>}</div></td>
                <td className="right num"><div className="totals-line"><span>{money(x.s.DA.reste, 'DA')}</span>{x.s['€'].reste > 0 && <span>{money(x.s['€'].reste, '€')}</span>}</div></td>
                <td className="right num">{x.hasMarge ? <div className="totals-line"><span>{money(x.marge, 'DA')}</span>{x.margeEur ? <span>{money(x.margeEur, '€')}</span> : null}</div> : <span className="muted">—</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function Dashboard() {
  const { user, scope, data: all } = useData();
  const data = useView();
  const admin = isAdmin(user);
  const scopeName = admin && scope !== 'all' ? userName(all, scope) : '';
  const [cur, setCur] = useState('DA');
  const r = useMemo(() => ({ ...relances(data), passeports: passportAlerts(data), fournisseurs: supplierAlerts(data), billets: emissions(data).filter((x) => x.heures <= 24 * 7) }), [data]);
  const ctrl = useMemo(() => (admin ? controles(data) : []), [data, admin]);
  const s = useMemo(() => globalStats(data), [data]);
  const months = useMemo(() => monthlyCash(data, 6), [data]);
  const services = useMemo(() => byService(data).slice(0, 7), [data]);
  const ym = todayISO().slice(0, 7);
  const thisMonth = months.find((m) => m.ym === ym) || { DA: 0, '€': 0 };
  const nbVersements = data.paiements.filter((v) => v.date?.startsWith(ym)).length;
  const enCours = data.procedures.filter((p) => !['Terminé', 'Annulé', 'Refusé', 'Accepté'].includes(p.statut)).length;
  const deposes = data.procedures.filter((p) => p.statut === 'Déposé').length;
  const clientsDebiteurs = data.clients.filter((c) => data.procedures.some((p) => p.clientId === c.id && procTotals(p, data.paiements).reste > 0)).length;
  const max = Math.max(1, ...months.map((m) => m[cur]));
  const allStatuts = [...new Set([...Object.values(all.settings.statutsParCatalogue || {}).flat(), ...(all.settings.statuts || []), ...data.procedures.map((p) => p.statut)])];
  const statusCounts = allStatuts.map((st) => [st, data.procedures.filter((p) => p.statut === st).length]).filter(([, n]) => n > 0);
  const totalProcs = data.procedures.length || 1;
  const maxSvc = Math.max(1, ...services.map((x) => x.count));
  const recent = [...data.paiements].sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt)).slice(0, 6);
  const ref = useEnter([scope]);
  const nRel = r.impayes.length + r.rdv.length + r.bloques.length + r.passeports.length + r.fournisseurs.length + r.billets.length;
  const prevYm = (() => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; })();
  const lastMonth = months.find((m) => m.ym === prevYm) || { DA: 0, '€': 0 };
  const dayOfMonth = new Date().getDate();
  const daysInPrev = new Date(new Date().getFullYear(), new Date().getMonth(), 0).getDate();
  // Comparaison à la même date du mois précédent (au prorata des jours).
  const pace = lastMonth.DA > 0 ? Math.round(((thisMonth.DA - (lastMonth.DA * Math.min(dayOfMonth, daysInPrev)) / daysInPrev) / ((lastMonth.DA * Math.min(dayOfMonth, daysInPrev)) / daysInPrev)) * 100) : null;

  return (
    <div className="page" ref={ref}>
      <div className="page-head" data-enter>
        <div>
          <h1>{scopeName ? `Vue de ${scopeName}` : `${greet()} ${user.nom}`}</h1>
          <div className="sub">{longDate()}{nRel > 0 ? `, ${nRel} ${nRel > 1 ? 'dossiers attendent' : 'dossier attend'} votre action.` : ', aucun dossier à relancer.'}</div>
        </div>
      </div>

      <CancellationBanner />

      <div className="ledger ticket-edge" data-enter>
        <div className="l-main">
          <div className="l-label">Encaissé ce mois-ci</div>
          <div className="l-value num"><CountUp value={thisMonth.DA} format={(v) => money(v, 'DA')} /></div>
          <div className="l-sub">
            {thisMonth['€'] > 0 ? `et ${money(thisMonth['€'], '€')}, ` : ''}{nbVersements} versement{nbVersements > 1 ? 's' : ''}
            {pace != null && (
              <span className={`l-delta ${pace >= 0 ? 'up' : 'down'}`} title={`Comparé au mois dernier à la même date (${money(lastMonth.DA, 'DA')} sur tout le mois)`}>
                {pace >= 0 ? <TrendingUp {...ICON} size={14} /> : <TrendingDown {...ICON} size={14} />}{pace >= 0 ? '+' : ''}{pace} % vs le mois dernier
              </span>
            )}
          </div>
        </div>
        <div className={s.DA.reste ? '' : 'is-zero'}>
          <div className="l-label">Reste à encaisser</div>
          <div className="l-value danger num"><CountUp value={s.DA.reste} format={(v) => money(v, 'DA')} /></div>
          <div className="l-sub">{clientsDebiteurs ? `chez ${clientsDebiteurs} client${clientsDebiteurs > 1 ? 's' : ''}` : 'tous les clients sont à jour'}</div>
        </div>
        <div className={s['€'].reste ? '' : 'is-zero'}>
          <div className="l-label">Reste à encaisser en euros</div>
          <div className="l-value gold num"><CountUp value={s['€'].reste} format={(v) => money(v, '€')} /></div>
          <div className="l-sub">{s['€'].paye ? `${money(s['€'].paye, '€')} déjà encaissés` : 'aucune vente en euros en attente'}</div>
        </div>
        <div className={enCours ? '' : 'is-zero'}>
          <div className="l-label">Dossiers en cours</div>
          <div className="l-value num"><CountUp value={enCours} /></div>
          <div className="l-sub">dont {deposes} déposé{deposes > 1 ? 's' : ''}, {data.clients.length} clients au total</div>
        </div>
      </div>

      <Controles list={ctrl} />

      {admin && scope === 'all' && all.users.length > 1 && <TeamTable all={all} />}

      {data.clients.length === 0 && (
        <section className="panel welcome" data-enter>
          <div>
            <h2>Commencez par ajouter votre premier client</h2>
            <p className="muted" style={{ margin: '6px 0 0' }}>Ajoutez-lui ensuite ses procédures et ses versements : le tableau de bord se remplit tout seul.</p>
          </div>
        </section>
      )}

      <div className="dash">
        <div className="dash-col">
          <Relances r={r} />
          <section className="panel" data-enter>
            <div className="panel-head"><h2>Derniers versements</h2></div>
            {recent.length === 0 ? <Empty title="Aucun versement pour l'instant" /> : (
              <table className="table">
                <tbody>
                  {recent.map((v) => {
                    const c = data.clients.find((x) => x.id === v.clientId);
                    const p = data.procedures.find((x) => x.id === v.procedureId);
                    return (
                      <tr key={v.id} className="click" data-row data-id={v.id} onClick={() => go(`clients/${v.clientId}`)}>
                        <td style={{ width: 1 }}><Avatar name={fullName(c)} /></td>
                        <td><div className="stack"><span className="strong">{fullName(c)}</span><span className="muted small">{p?.nom}</span></div></td>
                        <td className="muted small nowrap">{fmtDate(v.date)} · {v.mode}</td>
                        <td className="right num strong" style={{ color: 'var(--ok)' }}>+ {money(v.montant, v.devise)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        </div>

        <div className="dash-col">
          <section className="panel" data-enter>
            <div className="panel-head">
              <h2>Encaissements des 6 derniers mois</h2>
              <div className="actions">
                <div className="seg" role="group" aria-label="Devise du graphique">
                  {['DA', '€'].map((d) => <button key={d} aria-pressed={cur === d} onClick={() => setCur(d)}>{d}</button>)}
                </div>
              </div>
            </div>
            <div className="panel-body">
              {months.filter((m) => m[cur] > 0).length <= 1 && (
                <p className="muted small chart-note">{months.some((m) => m[cur] > 0) ? `Premier mois avec des encaissements en ${cur} : le graphique se remplira au fil des mois.` : `Aucun encaissement en ${cur} sur les 6 derniers mois.`}</p>
              )}
              <div className="bars" role="img" aria-label={`Encaissements en ${cur} : ${months.map((m) => `${monthLabel(m.ym)} ${money(m[cur], cur)}`).join(', ')}`}>
                {months.map((m) => (
                  <div className="bar-col" key={m.ym} title={money(m[cur], cur)}>
                    <div className="bar-track">
                      <div className="bar-val num">{m[cur] ? short(m[cur]) : ''}</div>
                      <div data-grow className={`bar${m.ym === ym ? ' current' : ''}${m[cur] ? '' : ' bar-zero'}`} style={{ height: `calc(${(m[cur] / max) * 100}% - 22px)` }} />
                    </div>
                    <div className="bar-lab">{m.ym === ym ? 'ce mois-ci' : monthLabel(m.ym)}</div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="panel" data-enter>
            <div className="panel-head"><h2>Dossiers par statut</h2><span className="muted small">{data.procedures.length} procédures</span></div>
            <div className="panel-body">
              {statusCounts.length === 0 ? <div className="muted">Aucune procédure enregistrée.</div> : (
                <>
                  <div className="statusbar" data-grow-x>
                    {statusCounts.map(([st, n]) => <span key={st} title={`${st} : ${n}`} style={{ width: `${(n / totalProcs) * 100}%`, background: STATUS_COLORS[st] || '#9fb0bf' }} />)}
                  </div>
                  <div className="legend">
                    {statusCounts.map(([st, n]) => <span key={st}><i style={{ background: STATUS_COLORS[st] || '#9fb0bf' }} />{st} <b>{n}</b></span>)}
                  </div>
                </>
              )}
            </div>
          </section>

          <section className="panel" data-enter>
            <div className="panel-head"><h2>Services les plus vendus</h2></div>
            <div className="panel-body">
              {services.length === 0 ? <div className="muted">Les services apparaîtront ici dès la première vente.</div> : services.map((x) => (
                <div className="hbar" key={x.nom}>
                  <div className="strong" style={{ minWidth: 0 }}>{x.nom}</div>
                  <div className="hbar-track"><div data-grow-x className="hbar-fill" style={{ width: `${(x.count / maxSvc) * 100}%`, background: x['€'] > 0 && !x.DA ? 'var(--gold)' : undefined }} /></div>
                  <div className="num muted" title={[x.DA && money(x.DA, 'DA'), x['€'] && money(x['€'], '€')].filter(Boolean).join(' + ')}>{x.count}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
