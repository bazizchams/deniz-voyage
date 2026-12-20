import { useEffect, useMemo, useState } from 'react';
import { useData, go } from '../lib/store.jsx';
import { annulations, countdown, fmtDeadline, isAdmin, userName, passportAlerts, supplierAlerts, emissions } from '../lib/calc.js';
import { fullName, money } from '../lib/format.js';

// Re-rend le composant chaque minute (comptes à rebours).
export function useMinute() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30000);
    return () => clearInterval(t);
  }, []);
  return now;
}

// Notifications Windows 48 h, 24 h et 3 h avant (réglable), puis une fois la date dépassée.
// L'administrateur est prévenu pour toute l'agence, chaque agent pour ses propres réservations.
export function useCancellationNotifications() {
  const { data, user } = useData();
  const now = useMinute();
  useEffect(() => {
    if (!data || !('Notification' in window)) return;
    if (Notification.permission === 'default') Notification.requestPermission().catch(() => {});
    if (Notification.permission !== 'granted') return;
    const hours = (data.settings.alertesHeures || [48, 24, 3]).slice().sort((a, b) => a - b);
    const key = `deniz.notif.${user.id}`;
    let sent;
    try { sent = JSON.parse(localStorage.getItem(key) || '{}'); } catch { sent = {}; }
    let changed = false;
    for (const a of annulations(data, now)) {
      // Seuil atteint le plus proche (3 h avant 24 h avant 48 h), ou « dépassée ».
      const step = a.heures < 0 ? 'depassee' : hours.find((h) => a.heures <= h);
      if (step == null) continue;
      const id = `${a.proc.id}|${a.proc.annulerAvant}|${step}`;
      if (sent[id]) continue;
      sent[id] = Date.now();
      changed = true;
      const who = isAdmin(user) && a.client?.ownerId !== user.id ? ` (${userName(data, a.client?.ownerId)})` : '';
      const n = new Notification(a.heures < 0 ? 'Date d\'annulation dépassée' : `À annuler ${countdown(a.heures)}`, {
        body: `${a.proc.nom} pour ${fullName(a.client)}${who}\nAvant le ${fmtDeadline(a.date)}${a.proc.annulerNote ? ` · ${a.proc.annulerNote}` : ''}`,
        tag: id,
        requireInteraction: a.heures < 6,
      });
      n.onclick = () => {
        window.deniz?.showWindow?.();
        window.focus();
        go(`clients/${a.client?.id}`);
      };
    }
    // Passeports : prévenir dès qu'il reste moins de 7 mois, puis à moins de 6 mois (non accepté), puis à l'expiration.
    for (const a of passportAlerts(data, now)) {
      const id = `passeport|${a.client.id}|${a.client.passeportExpiration}|${a.info.state}`;
      if (sent[id]) continue;
      sent[id] = Date.now();
      changed = true;
      const who = isAdmin(user) && a.client.ownerId !== user.id ? ` (${userName(data, a.client.ownerId)})` : '';
      const title = { bientot: 'Passeport bientôt non accepté', refuse: 'Passeport non accepté (moins de 6 mois)', expire: 'Passeport expiré' }[a.info.state];
      const n = new Notification(title, { body: `${fullName(a.client)}${who}\n${a.info.label}`, tag: id });
      n.onclick = () => { window.deniz?.showWindow?.(); window.focus(); go(`clients/${a.client.id}`); };
    }
    // Billets à émettre : mêmes seuils que les annulations (48 h, 24 h, 3 h), puis une fois la date dépassée.
    for (const a of emissions(data, now)) {
      const step = a.heures < 0 ? 'depassee' : hours.find((h) => a.heures <= h);
      if (step == null) continue;
      const id = `emission|${a.proc.id}|${a.proc.limiteEmission}|${step}`;
      if (sent[id]) continue;
      sent[id] = Date.now();
      changed = true;
      const who = isAdmin(user) && a.client?.ownerId !== user.id ? ` (${userName(data, a.client?.ownerId)})` : '';
      const n = new Notification(a.heures < 0 ? 'Billet : date d\'émission dépassée' : `Billet à émettre ${countdown(a.heures)}`, {
        body: `${[a.proc.pnr && `PNR ${a.proc.pnr}`, a.proc.compagnie].filter(Boolean).join(' · ') || a.proc.nom} pour ${fullName(a.client)}${who}\nAvant le ${fmtDeadline(a.date)}`,
        tag: id,
        requireInteraction: a.heures < 6,
      });
      n.onclick = () => { window.deniz?.showWindow?.(); window.focus(); go(`clients/${a.client?.id}`); };
    }
    // Fournisseurs : prévenir 2 jours avant la date limite de paiement, le jour même, puis en cas de retard.
    for (const a of supplierAlerts(data)) {
      const step = a.jours < 0 ? 'retard' : a.jours === 0 ? 'jour' : a.jours <= 2 ? 'j2' : null;
      if (!step) continue;
      const id = `fournisseur|${a.proc.id}|${a.proc.fournisseurAvant}|${step}`;
      if (sent[id]) continue;
      sent[id] = Date.now();
      changed = true;
      const who = isAdmin(user) && a.client?.ownerId !== user.id ? ` (${userName(data, a.client?.ownerId)})` : '';
      const title = { retard: 'Fournisseur à payer : en retard', jour: 'Fournisseur à payer aujourd\'hui', j2: `Fournisseur à payer dans ${a.jours} jour${a.jours > 1 ? 's' : ''}` }[step];
      const n = new Notification(title, { body: `${a.proc.fournisseur || 'Fournisseur'} · ${money(a.t.reste, a.proc.devise)}\n${a.proc.nom} pour ${fullName(a.client)}${who}`, tag: id });
      n.onclick = () => { window.deniz?.showWindow?.(); window.focus(); go(`clients/${a.client?.id}`); };
    }
    if (changed) {
      // On garde 60 jours d'historique.
      const limit = Date.now() - 60 * 86400000;
      for (const k of Object.keys(sent)) if (sent[k] < limit) delete sent[k];
      localStorage.setItem(key, JSON.stringify(sent));
    }
  }, [data, user, now]);
}

export function useCancellationCount() {
  const { data } = useData();
  const now = useMinute();
  return useMemo(() => {
    if (!data) return { total: 0, urgent: 0 };
    const list = [...annulations(data, now), ...emissions(data, now)];
    return { total: list.length, urgent: list.filter((a) => a.heures <= 48).length };
  }, [data, now]);
}
