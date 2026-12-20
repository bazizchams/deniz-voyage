import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Wallet, Pencil, Trash2, MessageCircle, Plane, Receipt, Phone, Mail, ArrowLeft, BellRing, X as XIcon, Check, ClipboardList, IdCard, Image as ImageIcon, HandCoins } from 'lucide-react';
import { ChecklistModal, checklistCount } from '../components/Checklist.jsx';
import { SupplierModal, supplierChip } from '../components/Supplier.jsx';
import { getToken } from '../lib/api.js';
import { useData, useAction, go } from '../lib/store.jsx';
import { useEnter, gsap, reducedMotion, stamp, pop, CountUp } from '../lib/motion.jsx';
import { clientTotals, payState, procTotals, isAdmin, userName, statutsForClient, deadlineDate, countdown, fmtDeadline, passportInfo, emissionDate } from '../lib/calc.js';
import { WhatsAppModal } from '../components/WhatsApp.jsx';
import { Ticket } from 'lucide-react';
import { useMinute } from '../components/Alerts.jsx';
import { money, fullName, fmtDate, todayISO, daysBetween } from '../lib/format.js';
import { receiptHtml, savePdf } from '../lib/pdf.js';
import { Confirm, Empty, ICON, Secret, CopyButton, Currency, StatusBadge, statusTone, Modal } from '../components/ui.jsx';
import { ClientForm, ProcedureForm, PaymentForm } from '../components/forms.jsx';

function waLink(num) {
  let d = String(num || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = '213' + d.slice(1);
  return `https://wa.me/${d}`;
}

function Stub({ totals, state }) {
  const plane = useRef(null);
  const bar = useRef(null);
  const stampRef = useRef(null);
  const main = totals.DA.count || !totals['€'].count ? 'DA' : '€';
  const other = main === 'DA' ? '€' : 'DA';
  const t = totals[main];
  const pct = t.du > 0 ? Math.min(100, (t.paye / t.du) * 100) : state === 'Soldé' ? 100 : 0;
  const prevPct = useRef(null);
  const prevState = useRef(state);
  useEffect(() => {
    if (!bar.current || !plane.current) return;
    const first = prevPct.current == null;
    prevPct.current = pct;
    if (reducedMotion()) { bar.current.style.width = `${pct}%`; plane.current.style.left = `${pct}%`; return; }
    // À l'ouverture : l'avion décolle de 0. Après un versement : il avance depuis sa position actuelle.
    const tl = gsap.timeline({ delay: first ? 0.15 : 0 });
    tl.to(bar.current, { width: `${pct}%`, duration: first ? 0.8 : 0.6, ease: 'power3.out' }, 0)
      .to(plane.current, { left: `${pct}%`, duration: first ? 0.8 : 0.6, ease: 'power3.out' }, 0);
    return () => tl.kill();
  }, [pct]);
  // Le tampon « Soldé » se pose seulement quand le client vient d'être soldé, pas à chaque ouverture.
  useEffect(() => {
    if (state === 'Soldé' && prevState.current !== 'Soldé') stamp(stampRef.current);
    prevState.current = state;
  }, [state]);
  return (
    <aside className="pass-stub">
      <div>
        <div className="stub-label">Reste à payer</div>
        {state === 'Aucune procédure' ? <div className="stub-big num muted">—</div> : <div className={`stub-big num ${t.reste > 0 ? 'danger' : 'ok'}`}><CountUp value={t.reste} format={(v) => money(v, main)} /></div>}
        {totals[other].count > 0 && <div className={`num strong`} style={{ color: totals[other].reste > 0 ? 'var(--danger)' : 'var(--ok)', marginTop: 2 }}>+ {money(totals[other].reste, other)}</div>}
      </div>
      <div className="flight" aria-label={`${Math.round(pct)} % payé`}>
        <div className="progress"><span ref={bar} style={{ width: 0 }} /></div>
        <span className="flight-plane" ref={plane} style={{ left: 0 }}><Plane {...ICON} size={16} /></span>
      </div>
      <div className="stub-row"><span className="muted">Total des procédures</span><span className="num strong">{money(t.du, main)}</span></div>
      <div className="stub-row"><span className="muted">Déjà payé</span><span className="num strong" style={{ color: 'var(--ok)' }}>{money(t.paye, main)}</span></div>
      {t.remise > 0 && <div className="stub-row"><span className="muted">Remises accordées</span><span className="num strong">{money(t.remise, main)}</span></div>}
      {totals[other].count > 0 && <div className="stub-row"><span className="muted">En {other === '€' ? 'euros' : 'dinars'}</span><span className="num strong">{money(totals[other].paye, other)} / {money(totals[other].du, other)}</span></div>}
      <div className="barcode" aria-hidden="true" />
      {state === 'Soldé' && <div className="stamp" ref={stampRef}>Soldé</div>}
    </aside>
  );
}

function Timeline({ client, data }) {
  const today = todayISO();
  const procs = data.procedures.filter((p) => p.clientId === client.id);
  const upcoming = procs.filter((p) => p.dateRdv && !['Terminé', 'Annulé', 'Refusé'].includes(p.statut))
    .sort((a, b) => a.dateRdv.localeCompare(b.dateRdv));
  const history = [
    ...procs.map((p) => ({ date: p.dateAjout, at: p.createdAt, kind: 'proc', text: `${p.nom} ajoutée`, by: p.createdBy })),
    ...data.paiements.filter((v) => v.clientId === client.id).map((v) => ({ date: v.date, at: v.createdAt, kind: 'pay', text: `Versement de ${money(v.montant, v.devise)}`, sub: v.recu, by: v.createdBy })),
    { date: client.dateInscription, at: client.createdAt, kind: 'new', text: 'Inscription à l\'agence', by: client.createdBy },
  ].sort((a, b) => (b.date + b.at).localeCompare(a.date + a.at));
  return (
    <section className="panel" data-enter>
      <div className="panel-head"><h2>Activité</h2></div>
      <div className="panel-body timeline">
        {upcoming.length > 0 && (
          <>
            <h3 className="tl-group">Rendez-vous</h3>
            {upcoming.map((p) => {
              const d = daysBetween(today, p.dateRdv);
              return (
                <div key={p.id} className={`tl-item ${d < 0 ? 'late' : 'soon'}`}>
                  <span className="tl-dot" />
                  <div><div className="strong">{p.nom}</div><div className="muted small">{fmtDate(p.dateRdv)} · {d < 0 ? `passé depuis ${-d} jours` : d === 0 ? "aujourd'hui" : `dans ${d} jours`}</div></div>
                </div>
              );
            })}
          </>
        )}
        <h3 className="tl-group">Historique</h3>
        {history.slice(0, 12).map((h, i) => (
          <div key={i} className={`tl-item ${h.kind}`}>
            <span className="tl-dot" />
            <div><div className="strong">{h.text}</div><div className="muted small">{fmtDate(h.date)}{h.sub ? ` · ${h.sub}` : ''}{h.by ? ` · par ${h.by}` : ''}</div></div>
          </div>
        ))}
      </div>
    </section>
  );
}

export default function ClientDetail({ id }) {
  const { data, update, remove, user } = useData();
  const run = useAction();
  const client = data.clients.find((c) => c.id === id);
  const [modal, setModal] = useState(null);
  const totals = useMemo(() => (client ? clientTotals(client.id, data) : null), [client, data]);
  const ref = useEnter([id]);
  const now = useMinute();

  // Derniers clients consultés (proposés dans la recherche quand elle est vide).
  useEffect(() => {
    if (!id) return;
    try {
      const list = JSON.parse(localStorage.getItem('deniz.recent') || '[]').filter((x) => x !== id);
      localStorage.setItem('deniz.recent', JSON.stringify([id, ...list].slice(0, 6)));
    } catch {}
  }, [id]);
  // Raccourcis de la fiche : P procédure, V versement, W WhatsApp, M modifier.
  useEffect(() => {
    const on = (e) => {
      if (e.ctrlKey || e.altKey || e.metaKey || document.querySelector('.overlay')) return;
      if (/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '')) return;
      const k = e.key.toLowerCase();
      const type = { p: 'proc', v: 'pay', w: 'wa', m: 'edit' }[k];
      if (type) { e.preventDefault(); setModal({ type }); }
    };
    window.addEventListener('keydown', on);
    return () => window.removeEventListener('keydown', on);
  }, []);

  if (!client) {
    return <div className="page"><Empty title="Ce client n'existe plus" text="Il a peut-être été supprimé par un collègue." action={<button className="btn" onClick={() => go('clients')}><ArrowLeft {...ICON} />Retour aux clients</button>} /></div>;
  }

  const procs = data.procedures.filter((p) => p.clientId === client.id).sort((a, b) => (a.dateAjout + a.createdAt).localeCompare(b.dateAjout + b.createdAt));
  const pays = data.paiements.filter((v) => v.clientId === client.id).sort((a, b) => (b.date + b.createdAt).localeCompare(a.date + a.createdAt));
  const state = payState(totals);
  const wa = waLink(client.whatsapp || client.telephone);
  const statuts = statutsForClient(data, client);
  const pass = passportInfo(client, now);
  const withCost = procs.some((p) => p.coutFournisseur !== '' && p.coutFournisseur != null);

  const printReceipt = (v) => run(async () => {
    const html = await receiptHtml({ paiement: v, data, user });
    const r = await savePdf(html, `Recu-${v.recu}-${(client.nom || 'client').replace(/\s+/g, '-')}.pdf`);
    if (r?.canceled) return null;
    return r;
  });

  const accounts = [
    ...(client.email || client.mdpEmail ? [{ plateforme: 'Email', identifiant: client.email, motDePasse: client.mdpEmail }] : []),
    ...(client.comptes || []),
  ];

  return (
    <div className="page" ref={ref}>
      <section className="pass" data-enter>
        <div className="pass-main">
          <div className="pass-route">
            <span>{client.ville || 'Algérie'}</span>
            <span className="route-line" aria-hidden="true"><Plane {...ICON} size={15} className="plane" /></span>
            <span>{client.paysVise || 'Destination à préciser'}</span>
          </div>
          <div className="pass-name">{fullName(client)} <small>{client.numero}</small></div>
          {pass && pass.state !== 'ok' && <div className={`pass-alert ${pass.state}`}><IdCard {...ICON} size={16} />{pass.label}</div>}
          <dl className="pass-grid">
            <div><dt>Téléphone</dt><dd className="num">{client.telephone || '—'}</dd></div>
            <div><dt>Email</dt><dd>{client.email || '—'}</dd></div>
            <div><dt>Naissance</dt><dd className="num">{fmtDate(client.dateNaissance) || '—'}</dd></div>
            <div><dt>Inscription</dt><dd className="num">{fmtDate(client.dateInscription)}</dd></div>
            {isAdmin(user) && <div><dt>Client de</dt><dd>{userName(data, client.ownerId) || '—'}</dd></div>}
          </dl>
          <div className="pass-actions">
            <button className="btn btn-primary" onClick={() => setModal({ type: 'proc' })} title="Raccourci : P"><Plus {...ICON} />Ajouter une procédure</button>
            <button className="btn btn-gold" onClick={() => setModal({ type: 'pay' })} title="Raccourci : V"><Wallet {...ICON} />Enregistrer un versement</button>
            <button className="btn" onClick={() => setModal({ type: 'edit' })} title="Raccourci : M"><Pencil {...ICON} />Modifier</button>
            {wa && <button className="btn" onClick={() => setModal({ type: 'wa' })} title="Raccourci : W"><MessageCircle {...ICON} />WhatsApp</button>}
            <button className="icon-btn danger pass-delete" title="Supprimer le client" aria-label="Supprimer le client" onClick={() => setModal({ type: 'delete' })}><Trash2 {...ICON} /></button>
          </div>
        </div>
        <Stub totals={totals} state={state} />
      </section>

      <div className="detail">
        <div className="detail-main">
          <section className="panel" data-enter>
            <div className="panel-head">
              <h2>Procédures</h2><span className="badge plain">{procs.length}</span>
              <div className="actions"><button className="btn btn-sm" onClick={() => setModal({ type: 'proc' })}><Plus {...ICON} size={16} />Ajouter</button></div>
            </div>
            {procs.length === 0 ? (
              <Empty title="Aucune procédure" text="Ajoutez la première procédure de ce client : Campus France, visa, admission…" action={<button className="btn btn-primary" onClick={() => setModal({ type: 'proc' })}><Plus {...ICON} />Ajouter une procédure</button>} />
            ) : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Procédure</th><th>Statut</th><th>Rendez-vous</th><th className="right">Prix</th>{withCost && <th className="right">Marge</th>}<th className="right">Payé</th><th className="right">Reste</th><th /></tr></thead>
                  <tbody>
                    {procs.map((p) => {
                      const t = procTotals(p, data.paiements);
                      return (
                        <tr key={p.id} data-row data-id={p.id}>
                          <td>
                            <div className="stack">
                              <span className="strong">{p.nom} <Currency devise={p.devise} /></span>
                              <span className="muted small">{p.categorie}{p.categorie ? ' · ' : ''}ajoutée le {fmtDate(p.dateAjout)}{p.notes ? ` · ${p.notes}` : ''}</span>
                              {(() => {
                                const k = checklistCount(p);
                                return (
                                  <button className={`check-chip ${!k.total ? 'empty' : k.faits === k.total ? 'complete' : 'missing'}`} onClick={() => setModal({ type: 'checklist', procedure: p })}>
                                    <ClipboardList {...ICON} size={13} />
                                    {!k.total ? 'Documents : liste à remplir' : k.faits === k.total ? `Documents complets (${k.total})` : `Documents : ${k.faits}/${k.total}, ${k.total - k.faits} manquant${k.total - k.faits > 1 ? 's' : ''}`}
                                  </button>
                                );
                              })()}
                              {(() => {
                                const sc = supplierChip(p, data.services.find((s) => s.id === p.serviceId));
                                return (
                                  <button className={`check-chip ${sc ? sc.tone : 'ghost'}`} onClick={() => setModal({ type: 'supplier', procedure: p })}>
                                    <HandCoins {...ICON} size={13} />{sc ? sc.text : 'Fournisseur à payer ?'}
                                  </button>
                                );
                              })()}
                              {(p.pnr || p.limiteEmission || p.numeroBillet) && (() => {
                                const d = emissionDate(p);
                                const info = [p.pnr && `PNR ${p.pnr}`, p.compagnie, p.vol].filter(Boolean).join(' · ');
                                if (p.emisLe || !d || p.statut === 'Annulé') {
                                  return <span className="cancel-chip done"><Ticket {...ICON} size={13} />{info || 'Billet'}{p.emisLe ? ` · émis le ${fmtDate(p.emisLe)}` : ''}{p.numeroBillet ? ` · n° ${p.numeroBillet}` : ''}</span>;
                                }
                                const h = (d - now) / 3600000;
                                return (
                                  <span className="cancel-inline">
                                    <span className={`cancel-chip ticket ${h < 0 ? 'late' : h <= 48 ? 'soon' : ''}`}><Ticket {...ICON} size={13} />{info ? `${info} · ` : ''}{h < 0 ? 'date d\'émission dépassée' : `à émettre avant le ${fmtDeadline(d)} (${countdown(h)})`}</span>
                                    <button className="btn btn-sm" onClick={() => run(() => update('procedures', p.id, { emisLe: todayISO() }), 'Billet marqué émis')}><Check {...ICON} size={14} />Émis</button>
                                  </span>
                                );
                              })()}
                              {(p.dateDepart || p.dateRetour || p.nbVoyageurs) && (
                                <span className="muted small"><Plane {...ICON} size={13} style={{ verticalAlign: -2 }} /> {p.dateDepart ? fmtDate(p.dateDepart) : '?'}{p.dateRetour ? ` → ${fmtDate(p.dateRetour)}` : ''}{p.nbVoyageurs ? ` · ${p.nbVoyageurs} voyageur${p.nbVoyageurs > 1 ? 's' : ''}` : ''}</span>
                              )}
                              {p.annulerAvant && (() => {
                                const d = deadlineDate(p);
                                if (!d) return null;
                                if (p.annulationEtat || p.statut === 'Annulé') {
                                  const txt = p.annulationEtat === 'garde' ? 'Réservation gardée' : p.annulationEtat === 'annule' ? 'Annulée à temps' : 'Procédure annulée';
                                  return <span className="cancel-chip done">{txt}{p.annulationEtat && p.annulationPar ? ` par ${p.annulationPar}` : ''}</span>;
                                }
                                const h = (d - now) / 3600000;
                                return (
                                  <span className="cancel-inline">
                                    <span className={`cancel-chip ${h < 0 ? 'late' : h <= 48 ? 'soon' : ''}`}><BellRing {...ICON} size={13} />{h < 0 ? 'Date d\'annulation dépassée' : `À annuler avant le ${fmtDeadline(d)} (${countdown(h)})`}</span>
                                    <button className="btn btn-sm" onClick={() => run(() => update('procedures', p.id, { annulationEtat: 'annule' }), 'Réservation annulée')}><XIcon {...ICON} size={14} />Annulé</button>
                                    <button className="btn btn-sm btn-ghost" onClick={() => run(() => update('procedures', p.id, { annulationEtat: 'garde' }), 'Réservation gardée')}><Check {...ICON} size={14} />Gardé</button>
                                  </span>
                                );
                              })()}
                            </div>
                          </td>
                          <td>
                            <select className={`select status-select badge ${statusTone(p.statut)}`} value={p.statut} aria-label={`Statut de ${p.nom}`}
                              onChange={async (e) => { const el = e.target; const r = await run(() => update('procedures', p.id, { statut: el.value }), `Statut : ${el.value}`); if (r) pop(el); }}>
                              {[...new Set([...statuts, p.statut])].map((s) => <option key={s}>{s}</option>)}
                            </select>
                          </td>
                          <td className="num">{p.dateRdv ? fmtDate(p.dateRdv) : <span className="muted">—</span>}</td>
                          <td className="right num">
                            {money(t.du, p.devise)}
                            {t.remise > 0 && <div className="muted small">remise {money(t.remise, p.devise)}</div>}
                          </td>
                          {withCost && <td className="right num">{t.marge == null ? <span className="muted">—</span> : <span style={{ color: t.marge < 0 ? 'var(--danger)' : 'var(--ok)', fontWeight: 700 }}>{money(t.marge, p.devise)}</span>}</td>}
                          <td className="right num" style={{ fontWeight: 700 }}>{money(t.paye, p.devise)}</td>
                          <td className="right num" style={{ color: t.reste > 0 ? 'var(--danger)' : 'var(--muted)', fontWeight: 750 }}>{money(t.reste, p.devise)}</td>
                          <td className="actions-cell">
                            <button className="icon-btn" title="Enregistrer un versement" aria-label={`Enregistrer un versement pour ${p.nom}`} onClick={() => setModal({ type: 'pay', procedureId: p.id })}><Wallet {...ICON} /></button>
                            <button className="icon-btn" title="Modifier" aria-label={`Modifier ${p.nom}`} onClick={() => setModal({ type: 'proc', procedure: p })}><Pencil {...ICON} /></button>
                            <button className="icon-btn danger" title="Supprimer" aria-label={`Supprimer ${p.nom}`} onClick={() => setModal({ type: 'delproc', procedure: p })}><Trash2 {...ICON} /></button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          <section className="panel" data-enter>
            <div className="panel-head">
              <h2>Versements</h2><span className="badge plain">{pays.length}</span>
              <div className="actions"><button className="btn btn-sm" onClick={() => setModal({ type: 'pay' })}><Wallet {...ICON} size={16} />Enregistrer un versement</button></div>
            </div>
            {pays.length === 0 ? <Empty title="Aucun versement" text="Les versements de ce client apparaîtront ici avec leur reçu." /> : (
              <div className="table-wrap">
                <table className="table">
                  <thead><tr><th>Date</th><th>Reçu</th><th>Procédure</th><th>Mode</th><th>Saisi par</th><th className="right">Montant</th><th /></tr></thead>
                  <tbody>
                    {pays.map((v) => (
                      <tr key={v.id} data-row data-id={v.id}>
                        <td className="num">{fmtDate(v.date)}</td>
                        <td className="num muted">{v.recu}</td>
                        <td>{data.procedures.find((p) => p.id === v.procedureId)?.nom}{v.note && <div className="muted small">{v.note}</div>}</td>
                        <td>{v.mode}</td>
                        <td>{v.createdBy}</td>
                        <td className="right num strong">{money(v.montant, v.devise)}</td>
                        <td className="actions-cell">
                          <button className="btn btn-sm btn-ghost" onClick={() => printReceipt(v)}><Receipt {...ICON} size={16} />Reçu PDF</button>
                          <button className="icon-btn" aria-label="Modifier ce versement" title="Modifier" onClick={() => setModal({ type: 'pay', paiement: v })}><Pencil {...ICON} /></button>
                          <button className="icon-btn danger" aria-label="Supprimer ce versement" title="Supprimer" onClick={() => setModal({ type: 'delpay', paiement: v })}><Trash2 {...ICON} /></button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>

        <div className="detail-side">
          <section className="panel" data-enter>
            <div className="panel-head"><h2>Comptes et mots de passe</h2><div className="actions"><button className="btn btn-sm btn-ghost" onClick={() => setModal({ type: 'edit' })}><Pencil {...ICON} size={15} />Modifier</button></div></div>
            <div className="panel-body">
              {accounts.length === 0 ? <div className="muted">Aucun compte enregistré. Ajoutez l'email et les comptes Campus France, TLS ou VFS avec « Modifier ».</div> : accounts.map((a, i) => (
                <div className="account" key={i}>
                  <div className="account-head">{a.plateforme || 'Compte'}</div>
                  <div className="account-row"><span className="lab">Identifiant</span><span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>{a.identifiant || '—'}</span><CopyButton value={a.identifiant} label="Copier l'identifiant" /></div>
                  <div className="account-row"><span className="lab">Mot de passe</span><Secret value={a.motDePasse} /><span /></div>
                </div>
              ))}
            </div>
          </section>

          <section className="panel" data-enter>
            <div className="panel-head"><h2>Informations</h2></div>
            <div className="panel-body">
              <dl className="info-list">
                <dt>Téléphone</dt><dd className="num">{client.telephone ? <span className="inline-copy"><Phone {...ICON} size={14} />{client.telephone}<CopyButton value={client.telephone} label="Copier le téléphone" /></span> : '—'}</dd>
                <dt>WhatsApp</dt><dd className="num">{client.whatsapp || (client.telephone ? 'Même numéro' : '—')}</dd>
                <dt>Email</dt><dd>{client.email ? <span className="inline-copy"><Mail {...ICON} size={14} />{client.email}<CopyButton value={client.email} label="Copier l'email" /></span> : '—'}</dd>
                <dt>Passeport</dt><dd className="num">{client.passeport || '—'}{client.scanPasseport && <button className="btn btn-sm btn-ghost" style={{ marginLeft: 6 }} onClick={() => setModal({ type: 'scan' })}><ImageIcon {...ICON} size={14} />Voir le scan</button>}</dd>
                <dt>Délivré le</dt><dd className="num">{fmtDate(client.passeportDelivrance) || '—'}</dd>
                <dt>Expire le</dt><dd className="num">{client.passeportExpiration ? <span className={`pass-state ${pass?.state}`}>{fmtDate(client.passeportExpiration)}{pass?.state === 'ok' ? '' : ` · ${pass.state === 'bientot' ? 'bientôt moins de 6 mois' : pass.state === 'refuse' ? 'non accepté' : 'expiré'}`}</span> : '—'}</dd>
                {client.nationalite && <><dt>Nationalité</dt><dd>{client.nationalite}</dd></>}
                <dt>Ville / wilaya</dt><dd>{client.ville || '—'}</dd>
                <dt>Niveau d'études</dt><dd>{client.niveauEtudes || '—'}</dd>
                <dt>Pays visé</dt><dd>{client.paysVise || '—'}</dd>
                <dt>Remarques</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{client.remarques || '—'}</dd>
              </dl>
            </div>
          </section>

          <Timeline client={client} data={data} />
        </div>
      </div>

      {modal?.type === 'edit' && <ClientForm client={client} onClose={() => setModal(null)} />}
      {modal?.type === 'wa' && <WhatsAppModal client={client} onClose={() => setModal(null)} />}
      {modal?.type === 'supplier' && <SupplierModal client={client} procedure={data.procedures.find((x) => x.id === modal.procedure.id) || modal.procedure} onClose={() => setModal(null)} />}
      {modal?.type === 'checklist' &&<ChecklistModal client={client} procedure={data.procedures.find((x) => x.id === modal.procedure.id) || modal.procedure} onClose={() => setModal(null)} />}
      {modal?.type === 'scan' && (
        <Modal wide title={`Passeport de ${fullName(client)}`} subtitle={client.passeport ? `N° ${client.passeport}` : undefined} onClose={() => setModal(null)}
          footer={<button className="btn" onClick={() => setModal(null)}>Fermer</button>}>
          <img className="scan-view" src={`/api/clients/${client.id}/scan?t=${encodeURIComponent(getToken())}&v=${client.scanPasseport}`} alt={`Scan du passeport de ${fullName(client)}`} />
        </Modal>
      )}
      {modal?.type === 'proc' && <ProcedureForm client={client} procedure={modal.procedure} onClose={() => setModal(null)} />}
      {modal?.type === 'pay' && <PaymentForm client={client} procedureId={modal.procedureId} paiement={modal.paiement} onClose={() => setModal(null)} />}
      {modal?.type === 'delete' && (
        <Confirm title={`Supprimer ${fullName(client)} ?`}
          text={`${procs.length ? `Ses ${procs.length} procédure${procs.length > 1 ? 's' : ''}${pays.length ? ` et ${pays.length} versement${pays.length > 1 ? 's' : ''}` : ''} seront aussi supprimés. ` : ''}Une copie reste dans la sauvegarde du jour.`}
          onClose={() => setModal(null)}
          onConfirm={async () => { const r = await run(() => remove('clients', client.id), 'Client supprimé'); if (r) go('clients'); return !!r; }} />
      )}
      {modal?.type === 'delproc' && (
        <Confirm title={`Supprimer « ${modal.procedure.nom} » ?`}
          text="Les versements rattachés à cette procédure seront aussi supprimés. Pour un dossier abandonné, préférez le statut « Annulé »."
          onClose={() => setModal(null)}
          onConfirm={() => run(() => remove('procedures', modal.procedure.id), 'Procédure supprimée')} />
      )}
      {modal?.type === 'delpay' && (
        <Confirm title={`Supprimer le versement ${modal.paiement.recu} ?`}
          text={`${money(modal.paiement.montant, modal.paiement.devise)} du ${fmtDate(modal.paiement.date)}. Le reste à payer du client augmentera d'autant.`}
          onClose={() => setModal(null)}
          onConfirm={() => run(() => remove('paiements', modal.paiement.id), 'Versement supprimé')} />
      )}
    </div>
  );
}
