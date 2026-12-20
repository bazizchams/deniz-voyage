import { useMemo, useState } from 'react';
import { Trash2, FileDown, UserCheck } from 'lucide-react';
import { useData, useView, useAction, go } from '../lib/store.jsx';
import { catalogueOf, isAdmin, catalogGroups } from '../lib/calc.js';
import { useEnter } from '../lib/motion.jsx';
import { money, num, fullName } from '../lib/format.js';
import { devisHtml, savePdf } from '../lib/pdf.js';
import { Field, ICON, Empty } from '../components/ui.jsx';

export default function Devis() {
  const { data, user, scope, create } = useData();
  const view = useView();
  const run = useAction();
  const [lines, setLines] = useState([]);
  const [pick, setPick] = useState('');
  const [remise, setRemise] = useState(0);
  const [clientId, setClientId] = useState('');
  const chosen = data.clients.find((c) => c.id === clientId);
  // Catalogue : celui de l'agent du client choisi, sinon celui de la vue en cours.
  const baseCat = catalogueOf(data, chosen ? chosen.ownerId : isAdmin(user) && scope !== 'all' ? scope : user.id);
  const owner = chosen ? chosen.ownerId : isAdmin(user) && scope !== 'all' ? scope : user.id;
  const groups = catalogGroups(data, owner).map((g) => ({ ...g, services: g.services.filter((s) => s.actif !== false) })).filter((g) => g.services.length);
  const active = groups.flatMap((g) => g.services);
  void baseCat;
  const [clientName, setClientName] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useEnter([]);

  const add = (id) => {
    const s = data.services.find((x) => x.id === id);
    if (!s) return;
    setLines((l) => [...l, { key: Math.random().toString(36).slice(2), serviceId: s.id, nom: s.nom, categorie: s.categorie, details: s.details, prix: s.prixLibre ? '' : s.prix, devise: s.devise, qte: 1 }]);
    setPick('');
  };
  const setLine = (key, k, v) => setLines((l) => l.map((x) => (x.key === key ? { ...x, [k]: v } : x)));

  const sub = useMemo(() => {
    const t = { DA: 0, '€': 0 };
    lines.forEach((x) => { t[x.devise] += num(x.prix) * (num(x.qte) || 1); });
    return t;
  }, [lines]);
  const r = Math.min(1, Math.max(0, num(remise) / 100));
  const client = data.clients.find((c) => c.id === clientId);
  const forName = client ? fullName(client) : clientName;

  const download = () => run(async () => {
    const html = await devisHtml({ lines, remisePct: remise, clientName: forName, data, user });
    const res = await savePdf(html, `Devis-${(forName || 'client').replace(/\s+/g, '-')}.pdf`);
    return res?.canceled ? null : res;
  });

  const convert = async () => {
    if (!client) return;
    const vide = lines.find((x) => !(num(x.prix) > 0) && data.services.find((s) => s.id === x.serviceId)?.prixLibre);
    if (vide) return run(async () => { throw new Error(`Indiquez le prix de « ${vide.nom} » (service à prix libre).`); });
    const autre = lines.find((x) => !active.some((s) => s.id === x.serviceId));
    if (autre) return run(async () => { throw new Error(`« ${autre.nom} » ne fait pas partie du catalogue de ce client. Retirez-le du devis.`); });
    setBusy(true);
    const ok = await run(async () => {
      for (const x of lines) {
        for (let i = 0; i < Math.max(1, num(x.qte)); i++) {
          await create('procedures', { clientId: client.id, serviceId: x.serviceId, nom: x.nom, categorie: x.categorie, prix: x.prix, devise: x.devise, remise: Math.round(num(x.prix) * r) });
        }
      }
      return true;
    }, 'Procédures ajoutées à la fiche du client');
    setBusy(false);
    if (ok) go(`clients/${client.id}`);
  };

  return (
    <div className="page" ref={ref}>
      <div className="page-head" data-enter>
        <div><h1>Devis</h1><div className="sub">Composez un devis, téléchargez-le en PDF ou ajoutez directement les procédures à un client.</div></div>
      </div>
      <div className="devis-layout">
        <section className="panel" data-enter>
          <div className="panel-head"><h2>Procédures</h2></div>
          <div className="toolbar">
            <select className="select" style={{ maxWidth: 460 }} value={pick} onChange={(e) => add(e.target.value)} aria-label="Ajouter un service au devis">
              <option value="">Ajouter un service…</option>
              {groups.flatMap((g) => [...new Set(g.services.map((s) => s.categorie || 'Autres'))].map((c) => (
                <optgroup key={`${g.ownerId}-${c}`} label={`${g.label} · ${c}`}>
                  {g.services.filter((s) => (s.categorie || 'Autres') === c).map((s) => <option key={s.id} value={s.id}>{s.nom} · {s.prixLibre ? 'prix libre' : money(s.prix, s.devise)}</option>)}
                </optgroup>
              )))}
            </select>
          </div>
          {lines.length === 0 ? <div className="devis-empty"><span className="ticket-art" aria-hidden="true"><FileDown {...ICON} size={26} /></span><Empty title="Le devis est vide" text="Choisissez un service dans la liste ci-dessus : Campus France, visa, billet… Le total se calcule tout seul." /></div> : (
            <table className="table devis-lines">
              <thead><tr><th>Service</th><th style={{ width: 90 }}>Qté</th><th style={{ width: 160 }}>Prix unitaire</th><th className="right">Total</th><th /></tr></thead>
              <tbody>
                {lines.map((x) => (
                  <tr key={x.key} data-row>
                    <td><div className="stack"><span className="strong">{x.nom}</span><span className="muted small">{x.details}</span></div></td>
                    <td><input className="input num" type="number" min="1" value={x.qte} onChange={(e) => setLine(x.key, 'qte', e.target.value)} aria-label={`Quantité pour ${x.nom}`} /></td>
                    <td><div style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input className="input num" inputMode="decimal" value={x.prix} onChange={(e) => setLine(x.key, 'prix', e.target.value)} aria-label={`Prix pour ${x.nom}`} /><span className="muted strong">{x.devise}</span></div></td>
                    <td className="right num strong">{money(num(x.prix) * (num(x.qte) || 1), x.devise)}</td>
                    <td className="actions-cell"><button className="icon-btn danger" aria-label={`Retirer ${x.nom}`} onClick={() => setLines((l) => l.filter((y) => y.key !== x.key))}><Trash2 {...ICON} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </section>

        <aside className="panel devis-side" data-enter>
          <div className="panel-head"><h2>Récapitulatif</h2></div>
          <div className="panel-body" style={{ display: 'grid', gap: 14 }}>
            <Field label="Client existant">
              <select className="select" value={clientId} onChange={(e) => setClientId(e.target.value)}>
                <option value="">Aucun (nouveau prospect)</option>
                {[...view.clients].sort((a, b) => fullName(a).localeCompare(fullName(b), 'fr')).map((c) => <option key={c.id} value={c.id}>{fullName(c)} · {c.numero}</option>)}
              </select>
            </Field>
            {!clientId && <Field label="Nom du prospect"><input className="input" value={clientName} onChange={(e) => setClientName(e.target.value)} placeholder="Facultatif" /></Field>}
            <Field label="Remise (%)"><input className="input num" type="number" min="0" max="100" value={remise} onChange={(e) => setRemise(e.target.value)} /></Field>
            <div className="devis-total">
              {['DA', '€'].filter((d) => sub[d] > 0).map((d) => (
                <div key={d} className="devis-total-block">
                  <span className="muted">Sous-total</span><span className="num right">{money(sub[d], d)}</span>
                  {r > 0 && <><span className="muted">Remise {num(remise)} %</span><span className="num right">− {money(sub[d] * r, d)}</span></>}
                  <span className="strong">Total à payer</span><span className="num right big">{money(sub[d] * (1 - r), d)}</span>
                </div>
              ))}
              {sub.DA === 0 && sub['€'] === 0 && <div className="devis-total-block is-zero"><span className="strong">Total à payer</span><span className="num right big">0 DA</span></div>}
            </div>
            <button className="btn btn-primary" disabled={!lines.length} onClick={download}><FileDown {...ICON} />Télécharger le devis PDF</button>
            <button className="btn" disabled={!lines.length || !client || busy} onClick={convert} title={!client ? 'Choisissez d\'abord un client existant' : ''}>
              <UserCheck {...ICON} />Ajouter ces procédures au client
            </button>
            {lines.length > 0 && !client && <div className="muted small">Pour ajouter ces procédures, choisissez un client existant ou créez-le avec « Nouveau client ».</div>}
          </div>
        </aside>
      </div>
    </div>
  );
}
