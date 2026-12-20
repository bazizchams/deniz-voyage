import { useEffect, useState } from 'react';
import { Search } from 'lucide-react';
import { useData } from '../lib/store.jsx';
import { useEnter } from '../lib/motion.jsx';
import { get } from '../lib/api.js';
import { fmtDateTime, normalize } from '../lib/format.js';
import { Avatar, Empty, ICON } from '../components/ui.jsx';

const TONE = (a) => (/supprim/i.test(a) ? 'b-danger' : /Versement/.test(a) ? 'b-ok' : /ajout|enregistr|créé/i.test(a) ? 'b-sea' : /Connexion/.test(a) ? '' : 'b-gold');

export default function Journal() {
  const { data } = useData();
  const [rows, setRows] = useState(null);
  const [who, setWho] = useState('');
  const [q, setQ] = useState('');
  const [hideLogins, setHideLogins] = useState(true);
  useEffect(() => { get('journal?limit=2000').then(setRows).catch(() => setRows([])); }, [data.rev]);
  const ref = useEnter([rows === null]);
  const n = normalize(q);
  const list = (rows || []).filter((r) => (!who || r.userNom === who) && (!hideLogins || r.action !== 'Connexion') && (!n || normalize(`${r.action} ${r.details}`).includes(n)));

  return (
    <div className="page" ref={ref}>
      <div className="page-head" data-enter>
        <div><h1>Journal</h1><div className="sub">Qui a fait quoi, et quand. Les 5 000 dernières actions sont gardées.</div></div>
      </div>
      <section className="panel" data-enter>
        <div className="toolbar">
          <div className="search"><Search {...ICON} size={17} /><input className="input" placeholder="Chercher un client, une action…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Chercher dans le journal" /></div>
          <select className="select" style={{ width: 200 }} value={who} onChange={(e) => setWho(e.target.value)} aria-label="Filtrer par utilisateur">
            <option value="">Toute l'équipe</option>
            {data.users.map((u) => <option key={u.id}>{u.nom}</option>)}
          </select>
          <label className="check"><input type="checkbox" checked={hideLogins} onChange={(e) => setHideLogins(e.target.checked)} />Masquer les connexions</label>
        </div>
        {rows === null ? <div className="empty">Chargement…</div> : list.length === 0 ? <Empty title="Aucune action trouvée" /> : (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Date</th><th>Utilisateur</th><th>Action</th><th>Détails</th></tr></thead>
              <tbody>
                {list.slice(0, 400).map((r) => (
                  <tr key={r.id} data-row>
                    <td className="num muted nowrap">{fmtDateTime(r.date)}</td>
                    <td><div style={{ display: 'flex', alignItems: 'center', gap: 8 }}><Avatar name={r.userNom} size={28} /><span className="strong">{r.userNom}</span></div></td>
                    <td><span className={`badge ${TONE(r.action)}`}>{r.action}</span></td>
                    <td>{r.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
