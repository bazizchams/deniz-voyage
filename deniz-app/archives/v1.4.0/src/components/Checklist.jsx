import { useState } from 'react';
import { Plus, Trash2, Printer, CheckCircle2, Circle } from 'lucide-react';
import { Modal, ICON } from './ui.jsx';
import { useData, useAction } from '../lib/store.jsx';
import { fullName, fmtDate, todayISO } from '../lib/format.js';
import { checklistHtml, savePdf } from '../lib/pdf.js';

export const checklistCount = (p) => {
  const list = p.checklist || [];
  return { total: list.length, faits: list.filter((x) => x.fait).length };
};

// Liste des documents d'une procédure : on coche ce qui est fourni, on voit ce qui manque, on imprime.
export function ChecklistModal({ client, procedure, onClose }) {
  const { data, update, user } = useData();
  const run = useAction();
  const [list, setList] = useState(() => (procedure.checklist || []).map((x) => ({ ...x })));
  const [item, setItem] = useState('');
  const [busy, setBusy] = useState(false);
  const faits = list.filter((x) => x.fait).length;
  const manque = list.length - faits;

  const toggle = (i) => setList((l) => l.map((x, j) => (j === i ? { ...x, fait: !x.fait, le: !x.fait ? todayISO() : '' } : x)));
  const add = () => { const t = item.trim(); if (!t) return; setList((l) => [...l, { label: t, fait: false, le: '' }]); setItem(''); };
  const save = async (close = true) => {
    setBusy(true);
    const r = await run(() => update('procedures', procedure.id, { checklist: list }), 'Checklist enregistrée');
    setBusy(false);
    if (r && close) onClose();
    return r;
  };
  const print = async (mode) => {
    const saved = await save(false);
    if (!saved) return;
    await run(async () => {
      const html = await checklistHtml({ client, procedure: { ...procedure, checklist: list }, mode, data, user });
      const res = await savePdf(html, `Checklist-${mode === 'client' ? 'client' : 'agence'}-${(client.nom || 'client').replace(/\s+/g, '-')}-${procedure.nom.replace(/[^\p{L}\p{N}]+/gu, '-')}.pdf`);
      return res?.canceled ? null : res;
    });
  };

  return (
    <Modal
      wide
      title={`Documents : ${procedure.nom}`}
      subtitle={`${fullName(client)} · ${list.length ? `${faits} sur ${list.length} fournis${manque ? `, ${manque} manquant${manque > 1 ? 's' : ''}` : ', dossier complet'}` : 'aucun document dans la liste'}`}
      onClose={onClose}
      footer={<>
        <div className="left" style={{ display: 'flex', gap: 8 }}>
          <button className="btn" disabled={!list.length || busy} onClick={() => print('client')}><Printer {...ICON} />Imprimer pour le client</button>
          <button className="btn" disabled={!list.length || busy} onClick={() => print('agence')}><Printer {...ICON} />Imprimer pour l'agence</button>
        </div>
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn btn-primary" disabled={busy} onClick={() => save()}>Enregistrer</button>
      </>}
    >
      {list.length > 0 && (
        <div className="progress" aria-hidden="true"><span style={{ width: `${(faits / list.length) * 100}%` }} /></div>
      )}
      {list.length === 0 && (
        <p className="muted" style={{ margin: 0 }}>
          Ce service n'a pas encore de liste de documents. Ajoutez-les ici pour ce client, ou une fois pour toutes dans Services → Modifier le service → Documents à fournir.
        </p>
      )}
      <ul className="checklist">
        {list.map((x, i) => (
          <li key={i} className={x.fait ? 'done' : ''}>
            <button data-dirties className="check-toggle" onClick={() => toggle(i)} aria-pressed={x.fait} aria-label={`${x.label} : ${x.fait ? 'fourni' : 'manquant'}`}>
              {x.fait ? <CheckCircle2 {...ICON} size={22} /> : <Circle {...ICON} size={22} />}
            </button>
            <span data-dirties className="check-label" onClick={() => toggle(i)}>{x.label}</span>
            <span className={`badge ${x.fait ? 'b-ok' : 'b-warn'}`}>{x.fait ? `Fourni${x.le ? ` le ${fmtDate(x.le)}` : ''}` : 'Manquant'}</span>
            <button data-dirties className="icon-btn danger" aria-label={`Retirer ${x.label}`} onClick={() => setList((l) => l.filter((_, j) => j !== i))}><Trash2 {...ICON} /></button>
          </li>
        ))}
      </ul>
      <div className="check-add">
        <input className="input" placeholder="Ajouter un document pour ce client (exemple : relevé de notes du bac)" value={item} onChange={(e) => setItem(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
        <button data-dirties className="btn" onClick={add}><Plus {...ICON} />Ajouter</button>
      </div>
    </Modal>
  );
}

// Éditeur de la liste type d'un service (Services → Modifier).
export function ChecklistEditor({ value, onChange }) {
  const [item, setItem] = useState('');
  const list = value || [];
  const add = () => { const t = item.trim(); if (!t) return; onChange([...list, t]); setItem(''); };
  const move = (i, d) => { const c = [...list]; const [x] = c.splice(i, 1); c.splice(i + d, 0, x); onChange(c); };
  return (
    <div className="checklist-editor">
      {list.length === 0 && <div className="muted small">Aucun document. Chaque nouvelle procédure de ce service reprendra cette liste, à cocher pour chaque client.</div>}
      <ol>
        {list.map((x, i) => (
          <li key={i}>
            <input className="input" value={x} onChange={(e) => onChange(list.map((y, j) => (j === i ? e.target.value : y)))} aria-label={`Document ${i + 1}`} />
            <button type="button" className="icon-btn" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Monter">↑</button>
            <button type="button" className="icon-btn" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label="Descendre">↓</button>
            <button type="button" className="icon-btn danger" onClick={() => onChange(list.filter((_, j) => j !== i))} aria-label="Retirer"><Trash2 {...ICON} /></button>
          </li>
        ))}
      </ol>
      <div className="check-add">
        <input className="input" placeholder="Exemple : passeport valable plus de 6 mois" value={item} onChange={(e) => setItem(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), add())} />
        <button type="button" className="btn btn-sm" onClick={add}><Plus {...ICON} size={16} />Ajouter</button>
      </div>
    </div>
  );
}
