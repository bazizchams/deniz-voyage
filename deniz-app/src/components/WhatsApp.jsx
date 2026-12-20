// Choisir un message prêt, le relire, l'ouvrir dans WhatsApp et noter le contact.
// Pour un client (client, proc) ou pour une personne de la liste d'attente (inscription, offre).
import { useMemo, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Modal, Field, Case, ICON } from './ui.jsx';
import { useData, useAction } from '../lib/store.jsx';
import { clientTotals, procTotals, passportInfo } from '../lib/calc.js';
import { documentsManquants } from '../lib/journee.js';
import { money, fmtDate, todayISO } from '../lib/format.js';

// Numéro au format international pour WhatsApp (0555… → 213555…).
export function waNumber(numero) {
  let d = String(numero || '').replace(/\D/g, '');
  if (!d) return '';
  if (d.startsWith('00')) d = d.slice(2);
  else if (d.startsWith('0')) d = `213${d.slice(1)}`;
  return d;
}
const dansJours = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

// Remplace {prenom}, {reste}, {service}, {offre}… par les données réelles.
export function remplir(texte, { client, proc, inscription, offre }, data) {
  const vars = { agence: data.settings.agence?.nom || 'Deniz Voyages', telephone_agence: data.settings.agence?.telephone || '' };
  if (client) {
    const t = clientTotals(client.id, data);
    const procs = data.procedures.filter((p) => p.clientId === client.id && p.statut !== 'Annulé');
    const ouverte = proc || procs.find((p) => procTotals(p, data.paiements).reste > 0) || procs[procs.length - 1];
    const rdv = (proc?.dateRdv ? [proc] : procs.filter((p) => p.dateRdv && p.dateRdv >= todayISO()).sort((a, b) => a.dateRdv.localeCompare(b.dateRdv)))[0];
    const manque = (proc ? [proc] : procs).flatMap((p) => documentsManquants(p));
    Object.assign(vars, {
      prenom: client.prenom || client.nom || '', nom: client.nom || '',
      reste: [t.DA.reste > 0 && money(t.DA.reste, 'DA'), t['€'].reste > 0 && money(t['€'].reste, '€')].filter(Boolean).join(' et ') || '0 DA',
      service: (rdv || ouverte)?.nom || 'votre dossier',
      date_rdv: rdv?.dateRdv ? fmtDate(rdv.dateRdv) : '(date à confirmer)',
      documents: manque.length ? manque.join(', ') : '(liste à préciser)',
      expiration_passeport: client.passeportExpiration ? fmtDate(client.passeportExpiration) : '',
    });
  } else if (inscription) {
    Object.assign(vars, { prenom: inscription.prenom || inscription.nom || '', nom: inscription.nom || '' });
  }
  if (offre) Object.assign(vars, { offre: offre.nom, periode: offre.periode || '', prix_offre: offre.prix ? money(offre.prix, offre.devise) : '' });
  return String(texte || '').replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m));
}

export function WhatsApp({ client, proc, inscription, offre, modele, onClose, onEnvoye }) {
  const { data, update } = useData();
  const run = useAction();
  const modeles = data.settings.modeles || [];
  const devine = useMemo(() => {
    if (modele) return modele;
    if (offre) return 'disponible';
    if (!client) return 'libre';
    const t = clientTotals(client.id, data);
    if (t.DA.reste > 0 || t['€'].reste > 0) return 'impaye';
    const pi = passportInfo(client);
    return pi && pi.state !== 'ok' ? 'passeport' : 'libre';
  }, [client, data, modele, offre]);
  const sujet = { client, proc, inscription, offre };
  const [id, setId] = useState(() => (modeles.some((m) => m.id === devine) ? devine : modeles[0]?.id || ''));
  const [texte, setTexte] = useState(() => remplir(modeles.find((m) => m.id === id)?.texte || '', sujet, data));
  const [relance, setRelance] = useState(!!client && devine === 'impaye');
  const telephone = client ? client.whatsapp || client.telephone : inscription?.telephone;
  const numero = waNumber(telephone);
  const nom = client ? [client.prenom, client.nom] : [inscription?.prenom, inscription?.nom];

  const choisir = (v) => { setId(v); setTexte(remplir(modeles.find((m) => m.id === v)?.texte || '', sujet, data)); };
  const ouvrir = async () => {
    window.open(`https://wa.me/${numero}?text=${encodeURIComponent(texte)}`, '_blank');
    if (client) {
      const r = await run(() => update('clients', client.id, { dernierContact: todayISO(), ...(relance ? { relanceApres: dansJours(3) } : {}) }), relance ? 'Message ouvert dans WhatsApp. Prochaine relance dans 3 jours.' : 'Message ouvert dans WhatsApp');
      if (!r) return;
    }
    onEnvoye?.();
    onClose();
  };
  return (
    <Modal title={`WhatsApp à ${nom.filter(Boolean).join(' ')}`}
      subtitle={numero ? `+${numero}${client?.dernierContact ? `, dernier contact le ${fmtDate(client.dernierContact)}` : ''}` : 'Aucun numéro enregistré'} onClose={onClose}
      footer={<>
        {client && <span className="a-gauche"><Case checked={relance} onChange={setRelance}>Noter « relancé », revenir dans 3 jours</Case></span>}
        <button type="button" className="bouton" onClick={onClose}>Annuler</button>
        <button type="button" className="bouton plein" disabled={!numero || !texte.trim()} onClick={ouvrir}><MessageCircle {...ICON} />Ouvrir WhatsApp</button>
      </>}>
      {!numero && <div className="alerte rouge"><div>Ajoutez un numéro de téléphone pour envoyer un message.</div></div>}
      <Field label="Message">
        <select value={id} onChange={(e) => choisir(e.target.value)}>{modeles.map((m) => <option key={m.id} value={m.id}>{m.titre}</option>)}</select>
      </Field>
      <Field label="Texte envoyé" hint="Modifiable avant l'envoi. Les modèles se changent dans Paramètres.">
        <textarea data-autofocus value={texte} onChange={(e) => setTexte(e.target.value)} rows={7} />
      </Field>
    </Modal>
  );
}
