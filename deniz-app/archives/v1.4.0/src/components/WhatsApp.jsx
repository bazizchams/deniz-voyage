import { useMemo, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Modal, Field, ICON } from './ui.jsx';
import { useData, useAction } from '../lib/store.jsx';
import { clientTotals, procTotals, passportInfo } from '../lib/calc.js';
import { money, fmtDate, todayISO } from '../lib/format.js';

// Numéro au format international pour WhatsApp (0555… → 213555…).
export function waNumber(num) {
  let d = String(num || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = '213' + d.slice(1);
  return d;
}
const plusDays = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

// Remplace {prenom}, {reste}, {service}… par les données du client.
export function fillTemplate(texte, client, data) {
  const t = clientTotals(client.id, data);
  const procs = data.procedures.filter((p) => p.clientId === client.id && p.statut !== 'Annulé');
  const open = procs.find((p) => procTotals(p, data.paiements).reste > 0) || procs[procs.length - 1];
  const rdv = procs.filter((p) => p.dateRdv && p.dateRdv >= todayISO()).sort((a, b) => a.dateRdv.localeCompare(b.dateRdv))[0];
  const manque = procs.flatMap((p) => (p.checklist || []).filter((x) => !x.fait).map((x) => x.label));
  const reste = [t.DA.reste > 0 && money(t.DA.reste, 'DA'), t['€'].reste > 0 && money(t['€'].reste, '€')].filter(Boolean).join(' et ') || '0 DA';
  const vars = {
    prenom: client.prenom || client.nom || '',
    nom: client.nom || '',
    agence: data.settings.agence?.nom || 'Deniz Voyages',
    telephone_agence: data.settings.agence?.telephone || '',
    reste,
    service: (rdv || open)?.nom || 'votre dossier',
    date_rdv: rdv ? fmtDate(rdv.dateRdv) : '(date à confirmer)',
    documents: manque.length ? manque.join(', ') : '(liste à préciser)',
    expiration_passeport: client.passeportExpiration ? fmtDate(client.passeportExpiration) : '',
  };
  return texte.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}

// Choisir un message prêt, le relire, l'ouvrir dans WhatsApp et noter la relance.
export function WhatsAppModal({ client, modeleId, relance = false, onClose }) {
  const { data, update } = useData();
  const run = useAction();
  const modeles = data.settings.modeles || [];
  const guess = useMemo(() => {
    if (modeleId) return modeleId;
    const t = clientTotals(client.id, data);
    if (t.DA.reste > 0 || t['€'].reste > 0) return 'impaye';
    const pi = passportInfo(client);
    if (pi && pi.state !== 'ok') return 'passeport';
    return 'libre';
  }, [client, data, modeleId]);
  const [id, setId] = useState(() => (modeles.some((m) => m.id === guess) ? guess : modeles[0]?.id || ''));
  const [texte, setTexte] = useState(() => fillTemplate(modeles.find((m) => m.id === id)?.texte || '', client, data));
  const [marquer, setMarquer] = useState(relance);
  const numero = waNumber(client.whatsapp || client.telephone);

  const pick = (v) => { setId(v); setTexte(fillTemplate(modeles.find((m) => m.id === v)?.texte || '', client, data)); };
  const send = async () => {
    window.open(`https://wa.me/${numero}?text=${encodeURIComponent(texte)}`, '_blank');
    const r = await run(() => update('clients', client.id, { dernierContact: todayISO(), ...(marquer ? { relanceApres: plusDays(3) } : {}) }), marquer ? 'Message ouvert dans WhatsApp, prochaine relance dans 3 jours' : 'Message ouvert dans WhatsApp');
    if (r) onClose();
  };

  return (
    <Modal
      title={`WhatsApp à ${[client.prenom, client.nom].filter(Boolean).join(' ')}`}
      subtitle={numero ? `+${numero}${client.dernierContact ? ` · dernier contact le ${fmtDate(client.dernierContact)}` : ''}` : 'Aucun numéro enregistré pour ce client'}
      onClose={onClose}
      footer={<>
        <label className="check left"><input type="checkbox" checked={marquer} onChange={(e) => setMarquer(e.target.checked)} />Noter « relancé », revenir dans 3 jours</label>
        <button className="btn" onClick={onClose}>Annuler</button>
        <button className="btn btn-primary" disabled={!numero || !texte.trim()} onClick={send}><MessageCircle {...ICON} />Ouvrir WhatsApp</button>
      </>}
    >
      <Field label="Message">
        <select className="select" value={id} onChange={(e) => pick(e.target.value)}>
          {modeles.map((m) => <option key={m.id} value={m.id}>{m.titre}</option>)}
        </select>
      </Field>
      <Field label="Texte envoyé" hint="Vous pouvez le modifier avant de l'ouvrir dans WhatsApp. Les modèles se changent dans Paramètres.">
        <textarea className="textarea wa-text" data-autofocus value={texte} onChange={(e) => setTexte(e.target.value)} rows={6} />
      </Field>
    </Modal>
  );
}
